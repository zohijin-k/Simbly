package dev.simbly;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.*;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest(
  properties = {
    "simbly.security.enforced=true",
    "simbly.ops-token=test-monitor-token",
  }
)
@AutoConfigureMockMvc
@ActiveProfiles("test")
class SecurityAcceptanceTest {

  static EmbeddedPostgres postgres;

  static {
    try {
      postgres = EmbeddedPostgres.builder().setPort(0).start();
    } catch (Exception e) {
      throw new ExceptionInInitializerError(e);
    }
  }

  @DynamicPropertySource
  static void properties(DynamicPropertyRegistry r) {
    r.add("spring.datasource.url", () ->
      postgres.getJdbcUrl("postgres", "postgres")
    );
  }

  @AfterAll
  static void stop() throws Exception {
    postgres.close();
  }

  @Autowired
  MockMvc mvc;

  @Autowired
  ObjectMapper json;

  @Autowired
  org.springframework.jdbc.core.JdbcTemplate db;

  static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.OidcLoginRequestPostProcessor user(
    String name
  ) {
    return oidcLogin().idToken(t ->
      t.issuer("https://test-issuer.invalid").subject(name)
    );
  }

  JsonNode parsed(
    org.springframework.test.web.servlet.ResultActions r
  ) throws Exception {
    return json.readTree(r.andReturn().getResponse().getContentAsString());
  }

  ObjectNode body() {
    var b = json
      .createObjectNode()
      .put("schemaVersion", "1.0.0")
      .put("name", "private build");
    b.putArray("components");
    return b;
  }

  JsonNode create(String name) throws Exception {
    return parsed(
      mvc
        .perform(
          post("/api/v1/builds")
            .with(user(name))
            .with(csrf())
            .contentType("application/json")
            .content(body().toString())
        )
        .andExpect(status().isCreated())
    );
  }

  @Test
  void guestAndCrossAccountReadsWritesBranchesRestoreAreDenied() throws Exception {
    var b = create("alice");
    String id = b.path("build").path("id").asText(),
      r = b.path("revisions").get(0).path("id").asText(),
      branch = b.path("branches").get(0).path("id").asText();
    mvc.perform(get("/api/v1/builds/" + id)).andExpect(status().isNotFound());
    for (var path : List.of(
      "/api/v1/builds/" + id,
      "/api/v1/builds/" + id + "/revisions/" + r
    ))
      mvc.perform(get(path).with(user("bob"))).andExpect(status().isNotFound());
    mvc
      .perform(
        patch("/api/v1/builds/" + id + "/branches/" + branch)
          .with(user("bob"))
          .with(csrf())
          .contentType("application/json")
          .content("{\"name\":\"stolen\"}")
      )
      .andExpect(status().isNotFound());
    mvc
      .perform(
        post("/api/v1/builds/" + id + "/branches")
          .with(user("bob"))
          .with(csrf())
          .contentType("application/json")
          .content("{\"name\":\"stolen\",\"baseRevisionId\":\"" + r + "\"}")
      )
      .andExpect(status().isNotFound());
    var save = body();
    save.remove("name");
    save
      .put("branchId", branch)
      .put("expectedHead", r)
      .put("message", "unauthorized restore");
    mvc
      .perform(
        post("/api/v1/builds/" + id + "/revisions")
          .with(user("bob"))
          .with(csrf())
          .contentType("application/json")
          .content(save.toString())
      )
      .andExpect(status().isNotFound());
    mvc
      .perform(
        delete("/api/v1/builds/" + id)
          .with(user("bob"))
          .with(csrf())
      )
      .andExpect(status().isNotFound());
    var listed = parsed(
      mvc.perform(get("/api/v1/studio/builds").with(user("bob")))
    ).path("items");
    for (var item : listed)
      assertNotEquals(id, item.path("build").path("id").asText());
  }

  @Test
  void csrfLogoutExpiredSessionAndAdminDenied() throws Exception {
    mvc
      .perform(
        post("/api/v1/builds")
          .with(user("alice"))
          .contentType("application/json")
          .content(body().toString())
      )
      .andExpect(status().isForbidden());
    mvc
      .perform(get("/api/v1/admin/import").with(user("alice")))
      .andExpect(status().isForbidden());
    mvc
      .perform(post("/api/v1/auth/migrate").with(csrf()))
      .andExpect(status().isUnauthorized());
    var session = new MockHttpSession();
    mvc
      .perform(get("/api/v1/auth/session").session(session))
      .andExpect(jsonPath("$.authenticated").value(false));
    mvc
      .perform(
        post("/api/v1/auth/logout")
          .session(session)
          .with(user("alice"))
          .with(csrf())
      )
      .andExpect(status().isOk());
    assertTrue(session.isInvalid());
    mvc
      .perform(post("/api/v1/auth/migrate").with(csrf()))
      .andExpect(status().isUnauthorized());
  }

  @Test
  void guestMigrationUsesOnlyCurrentSessionAndIsIdempotent() throws Exception {
    var guest = new MockHttpSession();
    var other = new MockHttpSession();
    var a = parsed(
      mvc
        .perform(
          post("/api/v1/builds")
            .session(guest)
            .with(csrf())
            .contentType("application/json")
            .content(body().toString())
        )
        .andExpect(status().isCreated())
    );
    var b = parsed(
      mvc
        .perform(
          post("/api/v1/builds")
            .session(other)
            .with(csrf())
            .contentType("application/json")
            .content(body().toString())
        )
        .andExpect(status().isCreated())
    );
    mvc
      .perform(
        post("/api/v1/auth/migrate")
          .session(guest)
          .with(user("alice"))
          .with(csrf())
      )
      .andExpect(jsonPath("$.migrated").value(1));
    mvc
      .perform(
        post("/api/v1/auth/migrate")
          .session(guest)
          .with(user("alice"))
          .with(csrf())
      )
      .andExpect(jsonPath("$.migrated").value(0));
    mvc
      .perform(
        get("/api/v1/builds/" + a.path("build").path("id").asText()).with(
          user("alice")
        )
      )
      .andExpect(status().isOk());
    mvc
      .perform(
        get("/api/v1/builds/" + b.path("build").path("id").asText()).with(
          user("alice")
        )
      )
      .andExpect(status().isNotFound());
  }

  @Test
  void sharesPinOneRevisionRedactPrivateDataAndRevoke() throws Exception {
    var b = create("alice");
    String id = b.path("build").path("id").asText(),
      rid = b.path("revisions").get(0).path("id").asText();
    var share = parsed(
      mvc
        .perform(
          post("/api/v1/builds/" + id + "/shares")
            .with(user("alice"))
            .with(csrf())
            .contentType("application/json")
            .content("{\"revisionId\":\"" + rid + "\"}")
        )
        .andExpect(status().isOk())
    );
    String token = share.path("token").asText();
    mvc
      .perform(get("/api/v1/shared/" + token))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.revisionId").value(rid))
      .andExpect(jsonPath("$.workspaces").doesNotExist())
      .andExpect(jsonPath("$.evaluation").doesNotExist())
      .andExpect(jsonPath("$.branches").doesNotExist());
    String hash = BuildService.digest(token);
    mvc
      .perform(
        delete("/api/v1/builds/" + id + "/shares/" + hash)
          .with(user("bob"))
          .with(csrf())
      )
      .andExpect(status().isNotFound());
    mvc
      .perform(
        post("/api/v1/shared/" + token + "/duplicate")
          .with(csrf())
          .header("Idempotency-Key", "duplicate-once")
      )
      .andExpect(status().isOk());
    mvc
      .perform(
        delete("/api/v1/builds/" + id + "/shares/" + hash)
          .with(user("alice"))
          .with(csrf())
      )
      .andExpect(status().isOk());
    mvc
      .perform(get("/api/v1/shared/" + token))
      .andExpect(status().isNotFound());
    mvc
      .perform(
        get("/api/v1/builds/" + id + "/revisions/" + rid).with(user("alice"))
      )
      .andExpect(status().isOk());
  }

  @Test
  void idempotencyIsScopedAndInvalidJsonIsBounded() throws Exception {
    for (var who : List.of("alice", "bob"))
      mvc
        .perform(
          post("/api/v1/builds")
            .with(user(who))
            .with(csrf())
            .header("Idempotency-Key", "same-client-key")
            .contentType("application/json")
            .content(body().toString())
        )
        .andExpect(status().isCreated());
    mvc
      .perform(
        post("/api/v1/builds")
          .with(csrf())
          .contentType("application/json")
          .content("{\"name\":\"a\",\"name\":\"b\"}")
      )
      .andExpect(status().isBadRequest());
    mvc
      .perform(
        post("/api/v1/builds")
          .with(csrf())
          .contentType("application/json")
          .content("[".repeat(60) + "0" + "]".repeat(60))
      )
      .andExpect(status().isBadRequest());
    mvc
      .perform(
        post("/api/v1/builds")
          .with(csrf())
          .contentType("application/json")
          .content("x".repeat(262145))
      )
      .andExpect(status().isPayloadTooLarge());
    mvc
      .perform(
        post("/api/v1/builds")
          .with(csrf())
          .header("Origin", "https://evil.invalid")
          .contentType("application/json")
          .content(body().toString())
      )
      .andExpect(status().isForbidden());
  }

  @Test
  void optimizationQuotaAndCancellationNamespace() throws Exception {
    var guest = new MockHttpSession();
    for (int i = 0; i < 6; i++) mvc
      .perform(
        post("/api/v1/optimizations/" + UUID.randomUUID())
          .session(guest)
          .with(csrf())
          .contentType("application/json")
          .content("{}")
      )
      .andExpect(status().isBadRequest());
    mvc
      .perform(
        post("/api/v1/optimizations/" + UUID.randomUUID())
          .session(guest)
          .with(csrf())
          .contentType("application/json")
          .content("{}")
      )
      .andExpect(status().isTooManyRequests());
    mvc
      .perform(
        delete("/api/v1/optimizations/" + UUID.randomUUID())
          .with(user("bob"))
          .with(csrf())
      )
      .andExpect(jsonPath("$.cancelRequested").value(false));
  }

  @Test
  void readinessAndMetricsDoNotExposeSecrets() throws Exception {
    mvc
      .perform(get("/api/v1/health/ready"))
      .andExpect(status().isOk())
      .andExpect(content().json("{\"status\":\"ready\"}"));
    mvc.perform(get("/api/v1/ops/metrics")).andExpect(status().isForbidden());
    var metrics = mvc
      .perform(
        get("/api/v1/ops/metrics").header(
          "Authorization",
          "Bearer test-monitor-token"
        )
      )
      .andExpect(status().isOk())
      .andReturn()
      .getResponse()
      .getContentAsString();
    assertFalse(metrics.contains("test-monitor-token"));
    assertThrows(Exception.class, () -> ReleaseDataset.load(json));
  }

  @Test
  void backupRestoresIntoIndependentMigratedDatabaseAndRejectsCorruption() throws Exception {
    String database =
      "recovery_" + UUID.randomUUID().toString().replace("-", "");
    db.execute("CREATE DATABASE " + database);
    String target = postgres.getJdbcUrl("postgres", database);
    org.flywaydb.core.Flyway.configure()
      .dataSource(target, "postgres", "postgres")
      .locations("classpath:db/migration")
      .load()
      .migrate();
    var temp = java.nio.file.Files.createTempFile(
      Application.root().resolve(".runtime"),
      "phase6-backup-",
      ".json"
    );
    long start = System.nanoTime();
    try {
      var sourceUrl = postgres
        .getJdbcUrl("postgres", "postgres")
        .replace("jdbc:", "");
      var targetUrl = target.replace("jdbc:", "");
      assertEquals(0, recovery("backup", temp.toString(), sourceUrl));
      assertEquals(0, recovery("restore", temp.toString(), targetUrl));
      var restored = new org.springframework.jdbc.core.JdbcTemplate(
        new org.springframework.jdbc.datasource.DriverManagerDataSource(
          target,
          "postgres",
          "postgres"
        )
      );
      for (String table : List.of(
        "builds",
        "build_revisions",
        "component_versions",
        "build_shares",
        "component_owners",
        "data_sources",
        "component_skus",
        "component_specifications",
        "price_observations",
        "build_branches",
        "revision_components",
        "revision_workspaces",
        "catalog_imports",
        "optimization_quotas"
      )) {
        var expected = db.queryForList(
          "SELECT row_to_json(t)::text FROM " +
            table +
            " t ORDER BY row_to_json(t)::text",
          String.class
        );
        assertEquals(
          expected,
          restored.queryForList(
            "SELECT row_to_json(t)::text FROM " +
              table +
              " t ORDER BY row_to_json(t)::text",
            String.class
          )
        );
      }
      assertNotEquals(0, recovery("restore", temp.toString(), targetUrl));
      java.nio.file.Files.writeString(temp, "corrupt");
      assertNotEquals(0, recovery("restore", temp.toString(), targetUrl));
      java.nio.file.Files.createDirectories(
        Application.root().resolve("docs/testing/phase7")
      );
      java.nio.file.Files.writeString(
        Application.root().resolve("docs/testing/phase7/recovery.json"),
        json.writeValueAsString(
          Map.of(
            "environment",
            "two isolated databases on temporary PostgreSQL 17",
            "restoreVerified",
            true,
            "nonemptyRejected",
            true,
            "checksumCorruptionRejected",
            true,
            "durationMs",
            (System.nanoTime() - start) / 1000000.0,
            "rows",
            db.queryForObject(
              "SELECT count(*) FROM build_revisions",
              Long.class
            )
          )
        )
      );
    } finally {
      java.nio.file.Files.deleteIfExists(temp);
      java.nio.file.Files.deleteIfExists(
        java.nio.file.Path.of(temp + ".sha256")
      );
    }
  }

  int recovery(String action, String file, String url) throws Exception {
    var process = new ProcessBuilder(
      "node",
      "scripts/recovery.mjs",
      action,
      file
    ).directory(Application.root().toFile());
    process.environment().put("SIMBLY_RECOVERY_DATABASE_URL", url);
    process.redirectErrorStream(true);
    var child = process.start();
    String output = new String(
      child.getInputStream().readAllBytes(),
      java.nio.charset.StandardCharsets.UTF_8
    );
    assertTrue(child.waitFor(20, java.util.concurrent.TimeUnit.SECONDS));
    return child.exitValue();
  }

  @Autowired
  org.springframework.context.ApplicationContext context;

  @Test
  void conditionalSpringAdvisoriesHaveNoViewRenderingSurface() {
    assertTrue(
      context
        .getBeansOfType(
          org.springframework.web.servlet.view.xslt.XsltView.class
        )
        .isEmpty()
    );
    var mappings = context.getBean(
      "requestMappingHandlerMapping",
      org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping.class
    );
    for (var h : mappings.getHandlerMethods().values())
      if (h.getBeanType().getName().startsWith("dev.simbly")) {
        assertNotNull(
          org.springframework.core.annotation.AnnotationUtils.findAnnotation(
            h.getBeanType(),
            org.springframework.web.bind.annotation.RestController.class
          )
        );
        assertFalse(
          org.springframework.web.servlet.mvc.method.annotation.SseEmitter.class.isAssignableFrom(
            h.getMethod().getReturnType()
          )
        );
      }
  }

  @Autowired
  RequestBoundary boundary;

  @Test
  void requestRateLimitReturnsRetryAfterAndDoesNotGrowUnbounded() throws Exception {
    boundary.windows.clear();
    try {
      for (int i = 0; i < 240; i++) mvc
        .perform(get("/api/v1/health/live"))
        .andExpect(status().isOk());
      mvc
        .perform(get("/api/v1/health/live"))
        .andExpect(status().isTooManyRequests())
        .andExpect(header().string("Retry-After", "60"));
      assertTrue(boundary.windows.size() <= 1);
    } finally {
      boundary.windows.clear();
    }
  }

  @Test
  void failedMigrationRollsBackInIndependentDatabase() throws Exception {
    String database =
      "migration_" + UUID.randomUUID().toString().replace("-", "");
    db.execute("CREATE DATABASE " + database);
    String target = postgres.getJdbcUrl("postgres", database);
    org.flywaydb.core.Flyway.configure()
      .dataSource(target, "postgres", "postgres")
      .locations("classpath:db/migration")
      .load()
      .migrate();
    var temp = java.nio.file.Files.createTempDirectory(
      Application.root().resolve(".runtime"),
      "failed-migration-"
    );
    var migration = temp.resolve("V7__deliberate_test_failure.sql");
    java.nio.file.Files.writeString(
      migration,
      "CREATE TABLE transaction_probe(id int); SELECT missing_column FROM builds;"
    );
    try {
      assertThrows(org.flywaydb.core.api.FlywayException.class, () ->
        org.flywaydb.core.Flyway.configure()
          .dataSource(target, "postgres", "postgres")
          .locations("classpath:db/migration", "filesystem:" + temp)
          .load()
          .migrate()
      );
      var restored = new org.springframework.jdbc.core.JdbcTemplate(
        new org.springframework.jdbc.datasource.DriverManagerDataSource(
          target,
          "postgres",
          "postgres"
        )
      );
      assertNull(
        restored.queryForObject(
          "SELECT to_regclass('public.transaction_probe')::text",
          String.class
        )
      );
      assertEquals(
        0,
        restored.queryForObject(
          "SELECT count(*) FROM flyway_schema_history WHERE version='7' AND success",
          Integer.class
        )
      );
    } finally {
      java.nio.file.Files.delete(migration);
      java.nio.file.Files.delete(temp);
    }
  }

  @Test
  void userComponentsCannotBeReadAcrossAccountsOrClaimedFromUnownedLegacyRows() throws Exception {
    var cooler = parsed(
      mvc
        .perform(
          post("/api/v1/data/user-coolers")
            .with(user("alice"))
            .with(csrf())
            .contentType("application/json")
            .content(
              "{\"name\":\"Private cooler\",\"socket\":\"AM5\",\"heightMm\":\"160\"}"
            )
        )
        .andExpect(status().isOk())
    );
    String id = cooler.path("id").asText(),
      version = cooler.path("dataVersion").asText();
    mvc
      .perform(get("/api/v1/catalog/" + id).with(user("bob")))
      .andExpect(status().isNotFound());
    var listed = parsed(
      mvc.perform(
        get("/api/v1/catalog?category=Cooler&version=" + version).with(
          user("bob")
        )
      )
    );
    for (var c : listed.path("items"))
      assertNotEquals(id, c.path("id").asText());
    // Simulate a pre-Phase6 user component whose ownership metadata never existed.
    db.update("DELETE FROM component_owners WHERE component_id=?", id);
    mvc
      .perform(get("/api/v1/catalog/" + id).with(user("alice")))
      .andExpect(status().isNotFound());
    listed = parsed(
      mvc.perform(
        get("/api/v1/catalog/search?category=Cooler&version=" + version).with(
          user("alice")
        )
      )
    );
    for (var c : listed.path("items"))
      assertNotEquals(id, c.path("id").asText());
  }
}
