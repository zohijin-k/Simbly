package dev.simbly;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Files;
import org.springframework.web.bind.annotation.*;

/** Read-only data metadata. Imports/corrections remain local CLI operations. */
@RestController
@RequestMapping("/api/v1/data")
class DataApi {

  /** One declared benchmark domain. Never rank profiles from different experiments. */
  static boolean optimizationProfile(JsonNode profile) {
    var c = profile.path("conditions");
    return (
      profile.path("sampleCount").asInt() >= 5 &&
      profile.path("workload").asText().equals("Blender CPU") &&
      profile.path("source").asText().equals("blender-open-data") &&
      c.path("deviceType").asText().equals("CPU") &&
      c.path("workloadVersion").asText().equals("4.3.0") &&
      c.path("scene").asText().equals("monster") &&
      c
        .path("sceneChecksum")
        .asText()
        .equals(
          "8ff812a02f720433de1403dab447be9541eecca71cc919224a7790d017c1b2ce"
        ) &&
      c.path("backend").asText().equals("CPU") &&
      c.path("operatingSystem").asText().equals("Windows") &&
      c.path("scriptVersion").asText().equals("3.1.1") &&
      c.path("metric").asText().equals("samples_per_minute") &&
      c.path("unit").asText().equals("samples/min") &&
      c.path("direction").asText().equals("higher") &&
      c.path("timeLimit").asDouble() == 30 &&
      (c.path("driverVersion").isNull() ||
        c.path("driverVersion").isMissingNode()) &&
      (c.path("memoryConfiguration").isNull() ||
        c.path("memoryConfiguration").isMissingNode())
    );
  }

  final ObjectMapper json;
  final BuildService builds;
  final EnginePort engine;
  final org.springframework.jdbc.core.JdbcTemplate db;

  DataApi(
    ObjectMapper json,
    BuildService builds,
    EnginePort engine,
    org.springframework.jdbc.core.JdbcTemplate db
  ) {
    this.db = db;
    this.json = json;
    this.builds = builds;
    this.engine = engine;
  }

  @GetMapping("/metadata")
  JsonNode metadata() throws Exception {
    var root = Application.root();
    var out = json.createObjectNode();
    out.set(
      "registry",
      json.readTree(
        Files.readString(root.resolve("datasets/source-registry.json"))
      )
    );
    var current = json.readTree(
      Files.readString(root.resolve("datasets/real/current.json"))
    );
    out.set("catalog", current);
    out.put("fixtureAvailable", builds.environmentFixtures());
    out.set(
      "release",
      json.readTree(
        Files.readString(root.resolve("datasets/production/current.json"))
      )
    );
    out.set(
      "quality",
      json.readTree(
        Files.readString(
          root.resolve(
            "datasets/real/" +
              current.path("version").asText() +
              ".manifest.json"
          )
        )
      )
    );
    out.set(
      "benchmark",
      json.readTree(
        Files.readString(root.resolve("datasets/benchmarks/current.json"))
      )
    );
    var benchmarkPointer = out.path("benchmark");
    var benchmarkData = json.readTree(
      Files.readString(
        root.resolve(
          "datasets/benchmarks/" + benchmarkPointer.path("file").asText()
        )
      )
    );
    out.set("performanceMetadata", benchmarkData.path("report"));
    var supported = out.putArray("supportedWorkloads");
    supported.add("Blender CPU");
    var covered = out.putArray("performanceHardwareIds");
    for (var profile : benchmarkData.path("profiles"))
      if (optimizationProfile(profile)) covered.add(
        profile.path("componentVersionId").asText()
      );
    return out;
  }

  @PostMapping("/user-coolers")
  @org.springframework.transaction.annotation.Transactional
  JsonNode cooler(@RequestBody JsonNode body) throws Exception {
    BuildService.fields(body, "name", "socket", "heightMm");
    String name = BuildService.text(body, "name", 100),
      socket = BuildService.text(body, "socket", 30),
      height = BuildService.text(body, "heightMm", 12);
    if (
      !height.matches("[1-9][0-9]{0,2}(\\.[0-9]{1,3})?")
    ) throw new ApiException(
      400,
      "INVALID_HEIGHT",
      "쿨러 높이를 mm로 입력하세요."
    );
    var version = json
      .readTree(
        Files.readString(
          Application.root().resolve("datasets/real/current.json")
        )
      )
      .path("version")
      .asText();
    var c = json
      .createObjectNode()
      .put("dataVersion", version)
      .put("sourceRef", "source-user-entered")
      .put("isFixture", false);
    var sku = c
      .putObject("sku")
      .put("category", "Cooler")
      .put("manufacturer", "User provided")
      .put("displayName", name)
      .put("chipFamilyId", "user-unresolved");
    var specs = c.putObject("specs");
    var sockets = specs.putObject("supportedSockets").put("state", "Known");
    sockets.putArray("value").add(socket);
    sockets.putArray("evidenceRefs").add("source-user-entered");
    var h = specs
      .putObject("heightUm")
      .put("state", "Known")
      .put(
        "value",
        new java.math.BigDecimal(height)
          .multiply(new java.math.BigDecimal(1000))
          .toBigIntegerExact()
          .toString()
      );
    h.putArray("evidenceRefs").add("source-user-entered");
    c.putObject("quality")
      .put("dataKind", "UserProvided")
      .put("verificationStatus", "Unverified")
      .put("sourceUrl", "User assertion; verify against your purchased SKU");
    String id =
      "user-cooler-" +
      BuildService.digest(builds.access().key() + "\0" + c.toString());
    sku.put("id", id).put("mpn", id);
    c.put("id", id + "@" + version);
    db.update(
      "INSERT INTO component_skus VALUES (?,?,?,?) ON CONFLICT DO NOTHING",
      id,
      "Cooler",
      "User provided",
      id
    );
    db.update(
      "INSERT INTO component_versions VALUES (?,?,?,?,?::jsonb) ON CONFLICT DO NOTHING",
      c.path("id").asText(),
      id,
      version,
      "source-user-entered",
      c.toString()
    );
    db.update(
      "INSERT INTO component_owners VALUES (?,?) ON CONFLICT DO NOTHING",
      c.path("id").asText(),
      builds.access().key()
    );
    return c;
  }

  @PostMapping("/performance")
  JsonNode performance(@RequestBody JsonNode body) {
    BuildService.fields(body, "components", "workload");
    var request = json.createObjectNode().put("operation", "performance");
    request.set("snapshot", builds.snapshot(body.get("components")));
    request.set("workload", body.path("workload"));
    return engine.run(request);
  }
}
