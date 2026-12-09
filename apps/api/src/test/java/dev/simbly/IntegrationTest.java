package dev.simbly;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.nio.file.Files;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.*;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class IntegrationTest {

  static EmbeddedPostgres postgres;

  static {
    try {
      postgres = EmbeddedPostgres.builder()
        .setPort(0)
        .setServerConfig("listen_addresses", "127.0.0.1")
        .start();
    } catch (Exception e) {
      throw new ExceptionInInitializerError(e);
    }
  }

  @DynamicPropertySource
  static void properties(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", () ->
      postgres.getJdbcUrl("postgres", "postgres")
    );
  }

  @AfterAll
  static void stop() throws Exception {
    postgres.close();
  }

  @Autowired
  org.springframework.jdbc.core.JdbcTemplate db;

  @Autowired
  EnginePort engine;

  @Autowired
  BuildService service;

  @Autowired
  ObjectMapper json;

  @Autowired
  MockMvc mvc;

  JsonNode components(String name) throws Exception {
    return json
      .readTree(
        Files.readString(
          Application.root().resolve("datasets/fixtures/hardware.json")
        )
      )
      .path("scenarios")
      .path(name);
  }

  ObjectNode createBody() throws Exception {
    var body = json
      .createObjectNode()
      .put("schemaVersion", "1.0.0")
      .put("name", "Integration " + UUID.randomUUID());
    body.set("components", components("valid"));
    return body;
  }

  ObjectNode saveBody(JsonNode build, String scenario) throws Exception {
    var branch = build.path("branches").get(0);
    var body = json
      .createObjectNode()
      .put("schemaVersion", "1.0.0")
      .put("branchId", branch.path("id").asText())
      .put("expectedHead", branch.path("headRevisionId").asText())
      .put("message", "integration save");
    body.set("components", components(scenario));
    return body;
  }

  @Test
  void migrationsAndIdempotentSeed() throws Exception {
    assertEquals(
      6,
      db.queryForObject(
        "SELECT count(*) FROM flyway_schema_history WHERE success",
        Integer.class
      )
    );
    service.seed();
    assertEquals(
      19,
      db.queryForObject(
        "SELECT count(*) FROM component_versions WHERE dataset_version='fixture-1.0.0'",
        Integer.class
      )
    );
    assertTrue(
      db
        .queryForObject("SELECT version()", String.class)
        .contains("PostgreSQL 17")
    );
  }

  @Test
  void apiCatalogPaginationAndErrors() throws Exception {
    mvc
      .perform(get("/api/v1/catalog?limit=2"))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items.length()").value(2))
      .andExpect(jsonPath("$.nextCursor").isString());
    mvc
      .perform(get("/api/v1/catalog?category=invalid"))
      .andExpect(status().isBadRequest())
      .andExpect(jsonPath("$.code").value("INVALID_FILTER"));
    mvc
      .perform(get("/api/v1/catalog/missing"))
      .andExpect(status().isNotFound());
    mvc
      .perform(get("/api/v1/builds/not-a-uuid"))
      .andExpect(status().isBadRequest());
    mvc
      .perform(get("/api/v1/builds/" + UUID.randomUUID()))
      .andExpect(status().isNotFound());
  }

  @Test
  void apiValidationAndUnknown() throws Exception {
    mvc
      .perform(
        post("/api/v1/builds").contentType("application/json").content("{}")
      )
      .andExpect(status().isBadRequest())
      .andExpect(jsonPath("$.fieldErrors[0].path").exists())
      .andExpect(jsonPath("$.requestId").isString());
    var body = json.createObjectNode().put("schemaVersion", "1.0.0");
    body.set("components", components("unknown"));
    mvc
      .perform(
        post("/api/v1/evaluations")
          .contentType("application/json")
          .content(body.toString())
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.compatibility.aggregateStatus").value("Unknown"));
  }

  @Test
  void savesRevisionAndRejectsStaleHead() throws Exception {
    var b = service.create(createBody(), null);
    String id = b.path("build").path("id").asText();
    var request = saveBody(b, "socketMismatch");
    var revision = service.save(id, request);
    assertEquals(
      "Incompatible",
      revision
        .path("evaluation")
        .path("compatibility")
        .path("aggregateStatus")
        .asText()
    );
    var conflict = assertThrows(ApiException.class, () ->
      service.save(id, request)
    );
    assertEquals(409, conflict.status);
    assertEquals(2, service.get(id).path("revisions").size());
  }

  @Test
  void immutableRevisionAndSnapshotTables() throws Exception {
    var b = service.create(createBody(), null);
    String id = b.path("build").path("id").asText(),
      revision = b.path("branches").get(0).path("headRevisionId").asText();
    var before = service.revision(id, revision).deepCopy();
    assertThrows(org.springframework.dao.DataAccessException.class, () ->
      db.update(
        "UPDATE build_revisions SET message='tampered' WHERE id=?",
        UUID.fromString(revision)
      )
    );
    assertThrows(org.springframework.dao.DataAccessException.class, () ->
      db.update(
        "DELETE FROM revision_components WHERE revision_id=?",
        UUID.fromString(revision)
      )
    );
    service.save(id, saveBody(b, "gpuLength"));
    assertEquals(before, service.revision(id, revision));
  }

  @Test
  void branchRemainsPinnedAfterBothBranchesChange() throws Exception {
    var b = service.create(createBody(), null);
    String id = b.path("build").path("id").asText(),
      base = b.path("branches").get(0).path("headRevisionId").asText();
    var branch = service.fork(
      id,
      json
        .createObjectNode()
        .put("baseRevisionId", base)
        .put("name", "GPU alternative")
    );
    var original = service.revision(id, base).deepCopy();
    service.save(id, saveBody(b, "ramGeneration"));
    var request = saveBody(b, "gpuLength").put(
      "branchId",
      branch.path("id").asText()
    );
    var alternative = service.save(id, request);
    assertEquals(original, service.revision(id, base));
    assertEquals(
      base,
      service
        .branch(id, branch.path("id").asText(), false)
        .path("baseRevisionId")
        .asText()
    );
    var diff = service.compare(id, base, alternative.path("id").asText());
    assertEquals("100000", diff.path("costDelta").asText());
    assertEquals("GPU", diff.path("replaced").get(0).path("slotKey").asText());
  }

  @Test
  void saveFailureRollsBackPartialRevisionAndHeadThenRetrySucceeds() throws Exception {
    var b = service.create(createBody(), null);
    String id = b.path("build").path("id").asText();
    var request = saveBody(b, "valid").put("name", "Atomic rename");
    String branch = request.path("branchId").asText(),
      head = request.path("expectedHead").asText();
    db.execute(
      "CREATE FUNCTION injected_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.slot_key='Memory' THEN RAISE EXCEPTION 'Injected integration failure'; END IF; RETURN NEW; END $$"
    );
    db.execute(
      "CREATE TRIGGER injected_failure BEFORE INSERT ON revision_components FOR EACH ROW EXECUTE FUNCTION injected_failure()"
    );
    try {
      assertThrows(org.springframework.dao.DataAccessException.class, () ->
        service.save(id, request)
      );
      assertEquals(1, service.get(id).path("revisions").size());
      assertEquals(
        b.path("build").path("name"),
        service.get(id).path("build").path("name")
      );
      assertEquals(
        head,
        service.branch(id, branch, false).path("headRevisionId").asText()
      );
      assertEquals(
        8,
        db.queryForObject(
          "SELECT count(*) FROM revision_components rc JOIN build_revisions r ON rc.revision_id=r.id WHERE r.build_id=?",
          Integer.class,
          UUID.fromString(id)
        )
      );
    } finally {
      db.execute("DROP TRIGGER injected_failure ON revision_components");
      db.execute("DROP FUNCTION injected_failure()");
    }
    service.save(id, request);
    assertEquals(2, service.get(id).path("revisions").size());
    assertEquals(
      "Atomic rename",
      service.get(id).path("build").path("name").asText()
    );
  }

  @Test
  void invalidReferenceAndCrossBuildBranchFailAtomically() throws Exception {
    var b = service.create(createBody(), null);
    var other = service.create(createBody(), null);
    String id = b.path("build").path("id").asText();
    var request = saveBody(b, "valid");
    ((ObjectNode) request.path("components").get(0)).put(
      "componentVersionId",
      "nonexistent"
    );
    assertEquals(
      422,
      assertThrows(ApiException.class, () -> service.save(id, request)).status
    );
    String foreign = other
      .path("branches")
      .get(0)
      .path("headRevisionId")
      .asText();
    assertEquals(
      404,
      assertThrows(ApiException.class, () ->
        service.fork(
          id,
          json
            .createObjectNode()
            .put("baseRevisionId", foreign)
            .put("name", "bad")
        )
      ).status
    );
    assertEquals(1, service.get(id).path("revisions").size());
    assertThrows(org.springframework.dao.DataAccessException.class, () ->
      db.update(
        "INSERT INTO component_specifications VALUES ('missing','x','{}'::jsonb)"
      )
    );
  }

  @Test
  void concurrentSameHeadAllowsExactlyOneWriter() throws Exception {
    var b = service.create(createBody(), null);
    String id = b.path("build").path("id").asText();
    var request = saveBody(b, "valid");
    try (var pool = Executors.newFixedThreadPool(2)) {
      var start = new CountDownLatch(1);
      Callable<Integer> operation = () -> {
        start.await();
        try {
          service.save(id, request);
          return 201;
        } catch (ApiException e) {
          return e.status;
        }
      };
      var a = pool.submit(operation);
      var c = pool.submit(operation);
      start.countDown();
      assertEquals(
        Set.of(201, 409),
        Set.of(a.get(20, TimeUnit.SECONDS), c.get(20, TimeUnit.SECONDS))
      );
    }
    assertEquals(2, service.get(id).path("revisions").size());
  }

  @Test
  void idempotentCreateAndConflict() throws Exception {
    var body = createBody();
    String key = UUID.randomUUID().toString();
    var first = service.create(body, key);
    assertEquals(
      first.path("build").path("id"),
      service.create(body, key).path("build").path("id")
    );
    body.put("name", "changed");
    assertEquals(
      409,
      assertThrows(ApiException.class, () -> service.create(body, key)).status
    );
  }

  @Test
  void javaTypescriptRoundtripPreservesLargeMoneyAndSpecStates() throws Exception {
    var snapshot = service.snapshot(components("valid"));
    ObjectNode gpu = (ObjectNode) snapshot.path("installations").get(1);
    ((ObjectNode) gpu.path("priceSnapshot")).put(
      "amountMinor",
      "9007199254740993"
    );
    ((ObjectNode) gpu.path("componentSnapshot").path("specs")).set(
      "lengthUm",
      json
        .createObjectNode()
        .put("state", "Unsupported")
        .put("reason", "test feature")
    );
    var evaluation = engine.evaluate(snapshot);
    assertEquals(
      "9007199255475993",
      evaluation.path("price").path("knownSubtotal").asText()
    );
    assertEquals(
      "Unknown",
      evaluation.path("compatibility").path("aggregateStatus").asText()
    );
    assertEquals(
      "Unsupported",
      gpu
        .path("componentSnapshot")
        .path("specs")
        .path("lengthUm")
        .path("state")
        .asText()
    );
  }

  @Test
  void developmentOriginBoundaryRejectsExternalWrite() throws Exception {
    mvc
      .perform(
        post("/api/v1/builds")
          .header("Origin", "https://outside.example")
          .contentType("application/json")
          .content(createBody().toString())
      )
      .andExpect(status().isForbidden())
      .andExpect(jsonPath("$.code").value("LOCAL_ACCESS_ONLY"));
  }

  @Test
  void branchOriginAndHistoricalCatalogVersionAreImmutable() throws Exception {
    var b = service.create(createBody(), null);
    String buildId = b.path("build").path("id").asText(),
      branchId = b.path("branches").get(0).path("id").asText(),
      base = b.path("branches").get(0).path("headRevisionId").asText();
    var original = service.revision(buildId, base).deepCopy();
    var next = service.save(buildId, saveBody(b, "gpuLength"));
    assertThrows(org.springframework.dao.DataAccessException.class, () ->
      db.update(
        "UPDATE build_branches SET base_revision_id=? WHERE id=?",
        UUID.fromString(next.path("id").asText()),
        UUID.fromString(branchId)
      )
    );
    var component = (ObjectNode) service.component("gpu-a@1").deepCopy();
    component.put("id", "gpu-a@2").put("dataVersion", "fixture-future");
    ((ObjectNode) component.path("specs").path("lengthUm")).put(
      "value",
      "999000"
    );
    db.update(
      "INSERT INTO component_versions VALUES (?,?,?,?,?::jsonb)",
      "gpu-a@2",
      "gpu-a",
      "fixture-future",
      component.path("sourceRef").asText(),
      component.toString()
    );
    assertEquals(original, service.revision(buildId, base));
  }

  @Autowired
  StudioService studio;

  @Test
  void studioSearchFiltersSortAndPagination() throws Exception {
    var filtered = studio.search(
      "Motherboard",
      "",
      "",
      "socket",
      "LAB-A",
      "",
      "",
      "price-asc",
      1,
      1
    );
    assertEquals(2, filtered.path("total").asInt());
    assertEquals(1, filtered.path("items").size());
    var second = studio.search(
      "Motherboard",
      "",
      "",
      "socket",
      "LAB-A",
      "",
      "",
      "price-asc",
      2,
      1
    );
    assertNotEquals(
      filtered.path("items").get(0).path("id"),
      second.path("items").get(0).path("id")
    );
    assertTrue(
      new java.math.BigInteger(
        filtered.path("items").get(0).path("price").path("amountMinor").asText()
      ).compareTo(
        new java.math.BigInteger(
          second.path("items").get(0).path("price").path("amountMinor").asText()
        )
      ) <= 0
    );
    assertEquals(
      0,
      studio
        .search("GPU", "no-such-product", "", "", "", "", "", "name", 1, 5)
        .path("total")
        .asInt()
    );
    mvc
      .perform(get("/api/v1/catalog/search?sort=invalid"))
      .andExpect(status().isBadRequest());
    mvc
      .perform(get("/api/v1/catalog/sources"))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$[0].dataClass").value("fixture"));
  }

  @Test
  void workspaceMetadataIsValidatedAndImmutable() throws Exception {
    var body = createBody();
    var workspace = json
      .createObjectNode()
      .put("budget", "1500000")
      .put("useCase", "Gaming");
    workspace.set("locked", json.createArrayNode().add("CPU"));
    body.set("workspace", workspace);
    var b = service.create(body, null);
    String buildId = b.path("build").path("id").asText();
    String head = b.path("branches").get(0).path("headRevisionId").asText();
    assertEquals(workspace, b.path("workspaces").path(head));
    assertThrows(org.springframework.dao.DataAccessException.class, () ->
      db.update(
        "UPDATE revision_workspaces SET payload='{}' WHERE revision_id=?",
        UUID.fromString(head)
      )
    );
    var request = saveBody(b, "unknown");
    var changed = workspace.deepCopy().put("budget", "2000000");
    request.set("workspace", changed);
    var revision = service.save(buildId, request);
    assertEquals(workspace, service.get(buildId).path("workspaces").path(head));
    assertEquals(
      changed,
      service.get(buildId).path("workspaces").path(revision.path("id").asText())
    );
    var invalid = createBody();
    invalid.set("workspace", workspace.deepCopy().put("budget", "-1"));
    int before = db.queryForObject(
      "SELECT count(*) FROM builds",
      Integer.class
    );
    assertThrows(ApiException.class, () -> service.create(invalid, null));
    assertEquals(
      before,
      db.queryForObject("SELECT count(*) FROM builds", Integer.class)
    );
  }

  @Test
  void archivalPreservesHistoryAndBlocksMutations() throws Exception {
    var b = service.create(createBody(), null);
    String buildId = b.path("build").path("id").asText();
    String main = b.path("branches").get(0).path("id").asText();
    String head = b.path("branches").get(0).path("headRevisionId").asText();
    var before = service.revision(buildId, head).deepCopy();
    assertThrows(ApiException.class, () -> studio.archive(buildId, main));
    var branch = service.fork(
      buildId,
      json
        .createObjectNode()
        .put("name", "experiment")
        .put("baseRevisionId", head)
    );
    String branchId = branch.path("id").asText();
    studio.rename(
      buildId,
      branchId,
      json.createObjectNode().put("name", "renamed experiment")
    );
    studio.archive(buildId, branchId);
    assertEquals(1, service.get(buildId).path("branches").size());
    var request = saveBody(b, "valid").put("branchId", branchId);
    assertThrows(ApiException.class, () -> service.save(buildId, request));
    studio.rename(
      buildId,
      null,
      json.createObjectNode().put("name", "Renamed build")
    );
    assertEquals(
      "Renamed build",
      service.get(buildId).path("build").path("name").asText()
    );
    studio.archive(buildId, null);
    assertFalse(
      java.util.stream.StreamSupport.stream(
        service.listBuilds("", 100).path("items").spliterator(),
        false
      ).anyMatch(x -> buildId.equals(x.path("id").asText()))
    );
    assertEquals(before, service.revision(buildId, head));
    assertThrows(ApiException.class, () ->
      service.save(buildId, saveBody(b, "valid"))
    );
  }

  @Test
  void crossBuildComparisonAndRestoreKeepHistoricalSnapshot() throws Exception {
    var a = service.create(createBody(), null);
    var bBody = createBody();
    bBody.set("components", components("gpuLength"));
    var b = service.create(bBody, null);
    String aId = a.path("build").path("id").asText(),
      bId = b.path("build").path("id").asText();
    String aHead = a.path("branches").get(0).path("headRevisionId").asText(),
      bHead = b.path("branches").get(0).path("headRevisionId").asText();
    var original = service.revision(aId, aHead).deepCopy();
    assertFalse(
      studio.compare(aId, aHead, bId, bHead).path("replaced").isEmpty()
    );
    service.save(aId, saveBody(a, "unknown"));
    var current = service.get(aId);
    var restore = saveBody(current, "valid");
    restore.put("message", "Restore " + aHead);
    var restored = service.save(aId, restore);
    assertNotEquals(aHead, restored.path("id").asText());
    assertEquals(original.path("snapshot"), restored.path("snapshot"));
    assertEquals(original, service.revision(aId, aHead));
  }

  @Autowired
  OptimizerService optimizer;

  ObjectNode optimizeBody(String policy) throws Exception {
    var body = json.createObjectNode();
    var requirements = body
      .putObject("requirements")
      .put("budget", "1200000")
      .put("minimumMemoryBytes", "17179869184")
      .put("minimumStorageBytes", "1000000000000");
    requirements.set("existing", components("valid"));
    requirements.putArray("locks").add(components("valid").get(1));
    body
      .putObject("options")
      .put("unknownPolicy", policy)
      .put("maxResults", 1)
      .putArray("objectives")
      .add("cost");
    return body;
  }

  @Test
  void optimizerUsesAuthoritativeCatalogAndPreservesLocksAndUnknown() throws Exception {
    var strict = optimizer.optimize(
      UUID.randomUUID().toString(),
      optimizeBody("strict")
    );
    assertEquals("InsufficientData", strict.path("status").asText());
    assertTrue(strict.path("candidates").isEmpty());
    var result = optimizer.optimize(
      UUID.randomUUID().toString(),
      optimizeBody("exploratory")
    );
    assertEquals("Optimal", result.path("status").asText());
    var candidate = result.path("candidates").get(0);
    assertTrue(candidate.path("provisional").asBoolean());
    assertFalse(candidate.path("compatibility").path("verified").asBoolean());
    assertTrue(
      new java.math.BigInteger(candidate.path("totalPrice").asText()).compareTo(
        new java.math.BigInteger("1200000")
      ) <= 0
    );
    assertTrue(
      java.util.stream.StreamSupport.stream(
        candidate.path("selections").spliterator(),
        false
      ).anyMatch(x -> x.path("componentVersionId").asText().equals("gpu-a@1"))
    );
    assertTrue(result.path("statistics").path("exploredNodes").asInt() > 0);
    mvc
      .perform(
        post("/api/v1/optimizations/" + UUID.randomUUID())
          .contentType("application/json")
          .content("{\"catalog\":{},\"requirements\":{},\"options\":{}}")
      )
      .andExpect(status().isBadRequest());
  }

  @Test
  void optimizerBranchIsAtomicAndDoesNotModifyOriginalRevision() throws Exception {
    var build = service.create(createBody(), null);
    var buildId = build.path("build").path("id").asText();
    var head = build.path("branches").get(0).path("headRevisionId").asText();
    var original = service.revision(buildId, head).deepCopy();
    var request = json
      .createObjectNode()
      .put("baseRevisionId", head)
      .put("name", "Optimizer experiment");
    request.set("components", components("psuWarning"));
    var saved = optimizer.branch(buildId, request);
    assertNotEquals(head, saved.path("id").asText());
    assertEquals(original, service.revision(buildId, head));
    assertEquals(head, saved.path("parentRevisionId").asText());
    assertEquals(2, service.get(buildId).path("branches").size());
    request.put("name", "Invalid optimizer branch");
    request
      .putArray("components")
      .addObject()
      .put("slotKey", "GPU")
      .put("componentVersionId", "missing")
      .put("quantity", 1);
    assertThrows(ApiException.class, () -> optimizer.branch(buildId, request));
    assertEquals(2, service.get(buildId).path("branches").size());
    assertEquals(original, service.revision(buildId, head));
  }

  @Test
  void optimizerLimitsInvalidObjectiveAndCompareUseEngine() throws Exception {
    var input = optimizeBody("exploratory");
    ((ObjectNode) input.path("options")).put("maxTimeMs", 0);
    assertEquals(
      "Timeout",
      optimizer
        .optimize(UUID.randomUUID().toString(), input)
        .path("status")
        .asText()
    );
    ((ObjectNode) input.path("options")).put("maxTimeMs", 3001);
    assertThrows(ApiException.class, () ->
      optimizer.optimize(UUID.randomUUID().toString(), input)
    );
    var compare = json.createObjectNode();
    compare.set("before", components("valid"));
    compare.set("after", components("gpuLength"));
    assertEquals(
      "100000",
      optimizer.compare(compare).path("costDelta").asText()
    );
    var invalid = optimizeBody("strict");
    ((ObjectNode) invalid.path("options")).putArray("objectives").add("fps");
    assertThrows(ApiException.class, () ->
      optimizer.optimize(UUID.randomUUID().toString(), invalid)
    );
  }

  @Test
  void optimizerCancellationReachesRunningChild() throws Exception {
    var problem = json.readTree(
      Files.readString(
        Application.root().resolve("datasets/synthetic/large.json")
      )
    );
    ((ObjectNode) problem.path("options"))
      .put("strategy", "exhaustive")
      .put("maxTimeMs", 3000);
    var searchId = UUID.randomUUID().toString();
    try (var executor = Executors.newSingleThreadExecutor()) {
      var future = executor.submit(() -> engine.optimize(searchId, problem));
      boolean requested = false;
      for (int i = 0; i < 100 && !requested; i++) {
        Thread.sleep(10);
        requested = engine.cancel(searchId);
      }
      assertTrue(requested);
      var result = future.get(5, TimeUnit.SECONDS);
      assertEquals("Cancelled", result.path("status").asText());
      assertFalse(result.path("optimality").path("guaranteed").asBoolean());
    }
    assertFalse(engine.cancel(searchId));
  }

  @Test
  void extendedInspectorPreservesIncompleteAndUnknown() throws Exception {
    var partial = json.createObjectNode();
    partial.set("components", components("incomplete"));
    var report = optimizer.validate(partial);
    assertFalse(report.path("verified").asBoolean());
    assertFalse(report.path("complete").asBoolean());
    assertTrue(
      java.util.stream.StreamSupport.stream(
        report.path("results").spliterator(),
        false
      ).anyMatch(x -> x.path("status").asText().equals("Incomplete"))
    );
    partial.set("components", components("valid"));
    var complete = optimizer.validate(partial);
    assertTrue(complete.path("complete").asBoolean());
    assertEquals("Unknown", complete.path("aggregateStatus").asText());
  }

  @Test
  void studioListsNewestBuildBeforeUuidPaginationLimit() throws Exception {
    for (int i = 0; i < 101; i++) service.create(createBody(), null);
    var newest = service.create(createBody(), null);
    var items = studio.summaries().path("items");
    assertEquals(
      newest.path("build").path("id"),
      items.get(0).path("build").path("id")
    );
    assertTrue(items.size() <= 100);
  }

  JsonNode realCatalog() throws Exception {
    var pointer = json.readTree(
      Files.readString(Application.root().resolve("datasets/real/current.json"))
    );
    return json.readTree(
      Files.readString(
        Application.root().resolve(
          "datasets/real/" + pointer.path("file").asText()
        )
      )
    );
  }

  ArrayNode realCpu(boolean price) throws Exception {
    var c = realCatalog().path("components").get(0);
    var a = json.createArrayNode();
    var selection = a
      .addObject()
      .put("slotKey", c.path("sku").path("category").asText())
      .put("componentVersionId", c.path("id").asText())
      .put("quantity", 1);
    if (price) selection
      .putObject("userPrice")
      .put("amountMinor", "300000")
      .put("observedAt", "2026-11-25T00:00:00Z");
    return a;
  }

  @Test
  void realCatalogIsSeparateAndSeedIsIdempotent() throws Exception {
    var c = realCatalog();
    String version = c.path("datasetVersion").asText();
    service.seed();
    service.seed();
    assertEquals(
      97,
      db.queryForObject(
        "SELECT count(*) FROM component_versions WHERE dataset_version=? AND source_id='pc-builder-ccby'",
        Integer.class,
        version
      )
    );
    mvc
      .perform(
        get("/api/v1/catalog/search?version=" + version + "&category=CPU")
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.dataClass").value("real"))
      .andExpect(jsonPath("$.items[0].isFixture").value(false));
    var mixed = json.createArrayNode();
    mixed.add(realCpu(false).get(0));
    mixed.add(components("valid").get(1));
    assertThrows(ApiException.class, () -> service.snapshot(mixed));
  }

  @Test
  void userPriceAndOwnershipPersistAsImmutableHistoricalEvidence() throws Exception {
    var choices = realCpu(true);
    ((ObjectNode) choices.get(0)).put("owned", true);
    var body = json
      .createObjectNode()
      .put("schemaVersion", "1.0.0")
      .put("name", "Real price test");
    body.set("components", choices);
    var b = service.create(body, null);
    String bid = b.path("build").path("id").asText(),
      rid = b.path("branches").get(0).path("headRevisionId").asText();
    var r = service.revision(bid, rid);
    assertEquals(
      "300000",
      r.path("evaluation").path("price").path("knownSubtotal").asText()
    );
    assertEquals(
      "0",
      r
        .path("evaluation")
        .path("additionalPurchase")
        .path("knownSubtotal")
        .asText()
    );
    assertEquals(
      "UserEntered",
      r
        .path("snapshot")
        .path("installations")
        .get(0)
        .path("priceSnapshot")
        .path("priceType")
        .asText()
    );
    assertTrue(r.path("snapshot").has("benchmarkDatasetVersion"));
    assertTrue(r.path("evaluation").has("performance"));
    assertEquals(r, service.revision(bid, rid));
    assertEquals(
      0,
      service
        .catalog(
          "CPU",
          realCatalog().path("datasetVersion").asText(),
          "",
          100,
          ""
        )
        .path("items")
        .findValues("priceType")
        .size()
    );
  }

  @Test
  void missingPriceIsUnknownAndInvalidUserPriceIsRejected() throws Exception {
    var noPrice = service.snapshot(realCpu(false));
    var e = engine.evaluate(noPrice);
    assertFalse(e.path("price").path("isComplete").asBoolean());
    assertFalse(e.path("additionalPurchase").path("isComplete").asBoolean());
    var choices = realCpu(true);
    ((ObjectNode) choices.get(0).get("userPrice")).put("amountMinor", "-1");
    assertThrows(ApiException.class, () -> service.snapshot(choices));
  }

  @Test
  void actualBlenderResultsAreVersionedAndGamingRemainsUnsupported() throws Exception {
    var e = engine.evaluate(service.snapshot(realCpu(false)));
    assertEquals(
      "Unsupported",
      e.path("performance").get(1).path("evidenceType").asText()
    );
    mvc
      .perform(get("/api/v1/data/metadata"))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.quality.report.accepted").value(97));
  }

  @Test
  void performanceOptimizationRejectsDifferentBenchmarkConditions() throws Exception {
    var bp = json.readTree(
      Files.readString(
        Application.root().resolve("datasets/benchmarks/current.json")
      )
    );
    var data = json.readTree(
      Files.readString(
        Application.root().resolve(
          "datasets/benchmarks/" + bp.path("file").asText()
        )
      )
    );
    JsonNode profile = null;
    for (var p : data.path("profiles"))
      if (DataApi.optimizationProfile(p)) {
        profile = p;
        break;
      }
    assertNotNull(profile);
    for (var patch : java.util.Map.ofEntries(
      java.util.Map.entry("workloadVersion", "5.0.0"),
      java.util.Map.entry("sceneChecksum", "different-scene"),
      java.util.Map.entry("operatingSystem", "Linux"),
      java.util.Map.entry("backend", "OPTIX"),
      java.util.Map.entry("scriptVersion", "3.1.2"),
      java.util.Map.entry("unit", "FPS"),
      java.util.Map.entry("driverVersion", "known-driver"),
      java.util.Map.entry("memoryConfiguration", "known-memory")
    ).entrySet()) {
      var altered = profile.deepCopy();
      ((ObjectNode) altered.path("conditions")).put(
        patch.getKey(),
        patch.getValue()
      );
      assertFalse(DataApi.optimizationProfile(altered), patch.getKey());
    }
    var altered = profile.deepCopy();
    ((ObjectNode) altered.path("conditions")).put("timeLimit", 60);
    assertFalse(DataApi.optimizationProfile(altered));
  }

  @Autowired
  DataApi dataApi;

  @Test
  void userCoolerRegistrationIsIdempotentAndExplicitlyUnverified() throws Exception {
    var input = json
      .createObjectNode()
      .put("name", "Test user cooler")
      .put("socket", "AM5")
      .put("heightMm", "165.5");
    var component = dataApi.cooler(input);
    assertEquals(
      "UserProvided",
      component.path("quality").path("dataKind").asText()
    );
    assertEquals(
      "165500",
      component.path("specs").path("heightUm").path("value").asText()
    );
    assertEquals(component, dataApi.cooler(input));
    mvc
      .perform(
        post("/api/v1/data/user-coolers")
          .contentType("application/json")
          .content(input.toString())
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.isFixture").value(false));
  }

  @Test
  void independentPricesForTheSameHardwareNeverConflictOrRewriteHistory() throws Exception {
    var body = json
      .createObjectNode()
      .put("schemaVersion", "1.0.0")
      .put("name", "Private quote history");
    body.set("components", realCpu(true));
    var first = service.create(body, null);
    String bid = first.path("build").path("id").asText(),
      rid = first.path("branches").get(0).path("headRevisionId").asText();
    var original = service.revision(bid, rid);
    var quotes = realCpu(true);
    ((ObjectNode) quotes.get(0).get("userPrice"))
      .put("amountMinor", "310000")
      .put("observedAt", "2026-11-25T00:01:00Z");
    body.set("components", quotes);
    var second = service.create(body, null);
    var revision = service.revision(
      second.path("build").path("id").asText(),
      second.path("branches").get(0).path("headRevisionId").asText()
    );
    assertEquals(
      "310000",
      revision.path("evaluation").path("price").path("knownSubtotal").asText()
    );
    assertEquals(original, service.revision(bid, rid));
  }
}
