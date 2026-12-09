package dev.simbly;

import java.nio.file.*;
import java.util.*;
import java.util.concurrent.atomic.*;
import org.springframework.core.env.Environment;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
class RuntimeStatus {

  final BuildService builds;
  static final LongAdder databaseProbeNanos = new LongAdder();
  final JdbcTemplate db;
  final Environment env;
  final com.fasterxml.jackson.databind.ObjectMapper json;

  RuntimeStatus(
    BuildService builds,
    JdbcTemplate db,
    Environment env,
    com.fasterxml.jackson.databind.ObjectMapper json
  ) {
    this.builds = builds;
    this.db = db;
    this.env = env;
    this.json = json;
  }

  @GetMapping("/health/live")
  Object live() {
    return Map.of("status", "alive");
  }

  @GetMapping("/health/ready")
  ResponseEntity<?> ready() {
    boolean ready = false;
    try {
      long dbStarted = System.nanoTime();
      boolean database = db.queryForObject("SELECT 1", Integer.class) == 1;
      databaseProbeNanos.add(System.nanoTime() - dbStarted);
      boolean migration =
        db.queryForObject(
          "SELECT count(*) FROM flyway_schema_history WHERE version='6' AND success",
          Long.class
        ) == 1;
      var pointer = json.readTree(
        Files.readString(
          Application.root().resolve("datasets/real/current.json")
        )
      );
      String version = pointer.path("version").asText();
      if (
        env.matchesProfiles("production") ||
        (env.matchesProfiles("staging") &&
          !env.getProperty(
            "simbly.catalog.allow-internal",
            Boolean.class,
            false
          ))
      ) version = ReleaseDataset.load(json).path("datasetVersion").asText();
      boolean dataset =
        db.queryForObject(
          "SELECT count(*) FROM component_versions WHERE dataset_version=?",
          Long.class,
          version
        ) > 0;
      boolean engine = Files.isRegularFile(
        Application.root().resolve(
          "packages/engine-reference/dist/engine-reference/src/cli.js"
        )
      );
      if (engine) builds.evaluate(
        json
          .createObjectNode()
          .put("schemaVersion", "1.0.0")
          .set("components", json.createArrayNode())
      );
      boolean auth =
        env.matchesProfiles("dev", "test") ||
        env.getProperty("simbly.oidc.enabled", Boolean.class, false);
      ready = database && migration && dataset && engine && auth;
    } catch (Exception ignored) {}
    return ResponseEntity.status(ready ? 200 : 503).body(
      Map.of("status", ready ? "ready" : "not-ready")
    );
  }

  @GetMapping("/ops/metrics")
  Object metrics(
    @RequestHeader(value = "Authorization", defaultValue = "") String token
  ) {
    String expected = env.getProperty("simbly.ops-token", "");
    if (
      expected.isBlank() ||
      !java.security.MessageDigest.isEqual(
        ("Bearer " + expected).getBytes(
          java.nio.charset.StandardCharsets.UTF_8
        ),
        token.getBytes(java.nio.charset.StandardCharsets.UTF_8)
      )
    ) throw new ApiException(
      403,
      "ACCESS_DENIED",
      "운영 접근 권한이 필요합니다."
    );
    return Map.of(
      "requests",
      RequestBoundary.requests.sum(),
      "errors",
      RequestBoundary.errors.sum(),
      "totalRequestNanos",
      RequestBoundary.nanos.sum(),
      "rateLimited",
      RequestBoundary.limited.sum(),
      "memoryUsedBytes",
      Runtime.getRuntime().totalMemory() - Runtime.getRuntime().freeMemory(),
      "engine",
      EnginePort.metrics(),
      "databaseProbeNanos",
      databaseProbeNanos.sum(),
      "oidcFailures",
      Security.authFailures.sum()
    );
  }
}
