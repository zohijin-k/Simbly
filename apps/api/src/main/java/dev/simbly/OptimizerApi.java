package dev.simbly;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
class OptimizerApi {

  final OptimizerService optimizer;
  final EnginePort engine;

  OptimizerApi(OptimizerService optimizer, EnginePort engine) {
    this.optimizer = optimizer;
    this.engine = engine;
  }

  @PostMapping("/optimizations/{searchId}")
  Object optimize(@PathVariable String searchId, @RequestBody JsonNode body) {
    return optimizer.optimize(searchId, body);
  }

  @DeleteMapping("/optimizations/{searchId}")
  Object cancel(@PathVariable String searchId) {
    return java.util.Map.of(
      "cancelRequested",
      engine.cancel(optimizer.searchKey(searchId))
    );
  }

  @PostMapping("/constraint-evaluations")
  Object validate(@RequestBody JsonNode body) {
    return optimizer.validate(body);
  }

  @PostMapping("/optimizer/compare")
  Object compare(@RequestBody JsonNode body) {
    return optimizer.compare(body);
  }

  @PostMapping("/builds/{buildId}/optimizer-branches")
  Object branch(@PathVariable String buildId, @RequestBody JsonNode body) {
    return optimizer.branch(buildId, body);
  }
}

@Service
class OptimizerService {

  final BuildService builds;
  final EnginePort engine;

  final com.fasterxml.jackson.databind.ObjectMapper json;
  final org.springframework.jdbc.core.JdbcTemplate db;

  OptimizerService(
    BuildService builds,
    EnginePort engine,
    com.fasterxml.jackson.databind.ObjectMapper json,
    org.springframework.jdbc.core.JdbcTemplate db
  ) {
    this.builds = builds;
    this.engine = engine;
    this.json = json;
    this.db = db;
  }

  void quota() {
    if (!builds.access().enforced) return;
    long minute = System.currentTimeMillis() / 60000;
    db.update("DELETE FROM optimization_quotas WHERE minute<?", minute - 2);
    int count = db.queryForObject(
      "INSERT INTO optimization_quotas VALUES (?,?,1) ON CONFLICT(owner_key,minute) DO UPDATE SET count=optimization_quotas.count+1 RETURNING count",
      Integer.class,
      builds.access().key(),
      minute
    );
    if (
      count > (builds.access().account() == null ? 6 : 20)
    ) throw new ApiException(
      429,
      "OPTIMIZATION_QUOTA",
      "이번 분의 탐색 한도에 도달했습니다."
    );
  }

  String searchKey(String searchId) {
    BuildService.id(searchId);
    return java.util.UUID.nameUUIDFromBytes(
      (builds.access().key() + ":" + searchId).getBytes(
        java.nio.charset.StandardCharsets.UTF_8
      )
    ).toString();
  }

  JsonNode optimize(String searchId, JsonNode body) {
    searchId = searchKey(searchId);
    quota();
    BuildService.fields(
      body,
      "requirements",
      "options",
      "catalogVersion",
      "priceSelections"
    );
    var r = body.path("requirements");
    BuildService.fields(
      r,
      "budget",
      "minimumMemoryBytes",
      "minimumStorageBytes",
      "requiredCategories",
      "locks",
      "excludedIds",
      "existing",
      "preferredManufacturers",
      "quantities",
      "graphics",
      "ownedIds"
    );
    // Validate user selections against authoritative DB versions, never client-supplied specs/prices.
    if (r.has("locks")) builds.snapshot(r.get("locks"));
    if (r.has("existing")) builds.snapshot(r.get("existing"));
    var options = body.path("options");
    BuildService.fields(
      options,
      "objectives",
      "unknownPolicy",
      "maxTimeMs",
      "maxNodes",
      "maxResults",
      "strategy",
      "variableOrdering"
    );
    var bounded = ((ObjectNode) options).deepCopy();
    for (var entry : java.util.Map.of(
      "maxTimeMs",
      3000,
      "maxNodes",
      100000,
      "maxResults",
      3
    ).entrySet()) {
      if (
        bounded.has(entry.getKey()) &&
        (!bounded.get(entry.getKey()).isNumber() ||
          bounded.get(entry.getKey()).asDouble() < 0 ||
          bounded.get(entry.getKey()).asDouble() > entry.getValue())
      ) throw new ApiException(400, "SEARCH_LIMIT", "탐색 제한을 확인하세요.");
      if (!bounded.has(entry.getKey())) bounded.put(
        entry.getKey(),
        entry.getValue()
      );
    }
    String version = body.path("catalogVersion").asText(BuildService.VERSION);
    if (
      !version.equals(BuildService.VERSION) &&
      !version.matches("real-pc-[a-zA-Z0-9.-]+")
    ) throw new ApiException(
      400,
      "INVALID_VERSION",
      "카탈로그 버전을 확인하세요."
    );
    builds.requireCatalog(version);
    var catalog = json
      .createObjectNode()
      .put("schemaVersion", "1.0.0")
      .put(
        "dataClass",
        version.equals(BuildService.VERSION) ? "fixture" : "real"
      )
      .put("datasetVersion", version);
    var components = json.createArrayNode();
    db.queryForList(
      "SELECT payload::text FROM component_versions WHERE dataset_version=? AND NOT EXISTS (SELECT 1 FROM component_owners o WHERE o.component_id=component_versions.id AND o.owner_key<>?)" +
        builds.access().catalogBoundary("component_versions") +
        " ORDER BY id",
      String.class,
      version,
      builds.access().key()
    ).forEach(raw -> components.add(builds.parse(raw)));
    var prices = json.createArrayNode();
    db.queryForList(
      "SELECT payload::text FROM price_observations WHERE dataset_version=? AND COALESCE(payload->>'priceType','') <> 'UserEntered' ORDER BY id",
      String.class,
      version
    ).forEach(raw -> prices.add(builds.parse(raw)));
    if (components.size() > 500) throw new ApiException(
      422,
      "CANDIDATE_LIMIT",
      "후보 부품 수가 제한을 초과했습니다."
    );
    if (!version.equals(BuildService.VERSION)) {
      if (!body.has("priceSelections")) throw new ApiException(
        422,
        "MISSING_PRICES",
        "최적화 후보의 가격을 입력하세요."
      );
      var selections = body.get("priceSelections");
      if (
        !selections.isArray() || selections.size() > 200
      ) throw new ApiException(
        400,
        "INVALID_PRICES",
        "가격 후보는 200개까지 입력하세요."
      );
      var quoteIds = new java.util.HashSet<String>();
      for (var selection : selections) {
        var priced = builds.snapshot(json.createArrayNode().add(selection));
        if (
          !version.equals(priced.path("catalogVersion").asText())
        ) throw new ApiException(
          422,
          "VERSION_MISMATCH",
          "가격 버전이 다릅니다."
        );
        for (var installation : priced.path("installations"))
          if (installation.path("priceSnapshot").isObject()) {
            if (
              !quoteIds.add(installation.path("componentVersionId").asText())
            ) throw new ApiException(
              400,
              "DUPLICATE_PRICE",
              "동일 부품의 가격 후보가 중복됩니다."
            );
            prices.add(installation.get("priceSnapshot"));
          }
      }
      // Search space is explicitly limited to user-priced candidates, never missing price = free.
      var pricedIds = new java.util.HashSet<String>();
      for (var p : prices) pricedIds.add(p.path("componentVersionId").asText());
      for (var field : java.util.List.of("locks", "existing"))
        for (var selection : r.path(field))
          pricedIds.add(selection.path("componentVersionId").asText());
      var filtered = json.createArrayNode();
      for (var c : components)
        if (pricedIds.contains(c.path("id").asText())) filtered.add(c);
      for (var category : BuildService.CATEGORIES) {
        boolean present = false;
        for (var c : filtered)
          if (
            category.equals(c.path("sku").path("category").asText())
          ) present = true;
        if (!present) for (var c : components)
          if (category.equals(c.path("sku").path("category").asText())) {
            filtered.add(c);
            break;
          }
      }
      components.removeAll();
      components.addAll(filtered);
      try {
        var benchmarkPointer = json.readTree(
          java.nio.file.Files.readString(
            Application.root().resolve("datasets/benchmarks/current.json")
          )
        );
        String benchmarkVersion = benchmarkPointer.path("version").asText();
        if (
          !benchmarkVersion.matches("blender-[a-zA-Z0-9.-]+")
        ) throw new IllegalStateException("Invalid benchmark version");
        var dataset = json.readTree(
          java.nio.file.Files.readString(
            Application.root().resolve(
              "datasets/benchmarks/" + benchmarkVersion + ".profiles.json"
            )
          )
        );
        var values = json.createObjectNode();
        for (var p : dataset.path("profiles"))
          if (
            pricedIds.contains(p.path("componentVersionId").asText()) &&
            DataApi.optimizationProfile(p)
          ) values.put(
            p.path("componentVersionId").asText(),
            Long.toString(Math.round(p.path("median").asDouble() * 1000))
          );
        catalog.set("performanceValues", values);
        catalog.put(
          "performanceContext",
          "Blender 4.3.0 monster CPU Windows script 3.1.1 stock threads; " +
            benchmarkVersion +
            " / " +
            dataset.path("report").path("model").asText() +
            "; milli samples/min"
        );
      } catch (java.io.IOException e) {
        throw new ApiException(
          503,
          "DATASET_UNAVAILABLE",
          "벤치마크를 읽을 수 없습니다."
        );
      }
    }
    catalog.set("components", components);
    catalog.set("prices", prices);
    var problem = json.createObjectNode();
    problem.set("catalog", catalog);
    problem.set("requirements", r);
    problem.set("options", bounded);
    return engine.optimize(searchId, problem);
  }

  JsonNode validate(JsonNode body) {
    BuildService.fields(body, "components", "budget");
    var request = json
      .createObjectNode()
      .put("operation", "evaluate_constraints")
      .put("partial", true);
    request.set("snapshot", builds.snapshot(body.get("components")));
    var requirements = request.putObject("requirements");
    if (
      body.has("budget") && !body.path("budget").asText().isEmpty()
    ) requirements.set("budget", body.get("budget"));
    return engine.run(request);
  }

  JsonNode compare(JsonNode body) {
    BuildService.fields(body, "before", "after");
    return engine.diff(
      builds.snapshot(body.get("before")),
      builds.snapshot(body.get("after"))
    );
  }

  @Transactional
  public JsonNode branch(String buildId, JsonNode body) {
    BuildService.fields(
      body,
      "baseRevisionId",
      "name",
      "components",
      "workspace"
    );
    var fork = json.createObjectNode();
    fork.set("baseRevisionId", body.get("baseRevisionId"));
    fork.set("name", body.get("name"));
    var branch = builds.fork(buildId, fork);
    var save = json
      .createObjectNode()
      .put("schemaVersion", "1.0.0")
      .put("branchId", branch.path("id").asText())
      .put("expectedHead", branch.path("headRevisionId").asText())
      .put(
        "message",
        "Optimizer candidate · supplied catalog/price scope; unknown conditions remain"
      );
    save.set("components", body.get("components"));
    if (body.has("workspace")) save.set("workspace", body.get("workspace"));
    return builds.save(buildId, save);
  }
}
