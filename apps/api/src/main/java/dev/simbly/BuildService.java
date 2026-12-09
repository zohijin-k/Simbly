package dev.simbly;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class BuildService {

  static final List<String> CATEGORIES = List.of(
    "CPU",
    "GPU",
    "Motherboard",
    "Memory",
    "Storage",
    "PSU",
    "Case",
    "Cooler"
  );
  static final String VERSION = "fixture-1.0.0";
  final JdbcTemplate db;
  final ObjectMapper json;
  final EnginePort engine;
  final OwnerAccess access;
  final org.springframework.core.env.Environment environment;

  BuildService(
    JdbcTemplate db,
    ObjectMapper json,
    EnginePort engine,
    OwnerAccess access,
    org.springframework.core.env.Environment environment
  ) {
    this.access = access;
    this.environment = environment;
    this.db = db;
    this.json = json;
    this.engine = engine;
  }

  boolean environmentFixtures() {
    return environment.getProperty(
      "simbly.fixtures.enabled",
      Boolean.class,
      environment.matchesProfiles("dev", "test")
    );
  }

  OwnerAccess access() {
    return access;
  }

  public void health() {
    db.queryForObject("SELECT 1", Integer.class);
  }

  JsonNode parse(String raw) {
    try {
      return json.readTree(raw);
    } catch (Exception e) {
      throw new IllegalStateException("Stored JSON invalid", e);
    }
  }

  static UUID id(String value) {
    try {
      return UUID.fromString(value);
    } catch (Exception e) {
      throw new ApiException(400, "INVALID_ID", "식별자 형식을 확인하세요.");
    }
  }

  static String text(JsonNode node, String field, int maximum) {
    JsonNode v = node.get(field);
    if (
      v == null ||
      !v.isTextual() ||
      v.asText().isBlank() ||
      v.asText().length() > maximum
    ) throw new ApiException(
      400,
      "INVALID_REQUEST",
      "필수 문자열을 확인하세요.",
      field
    );
    return v.asText().trim();
  }

  static void fields(JsonNode node, String... allowed) {
    if (node == null || !node.isObject()) throw new ApiException(
      400,
      "INVALID_REQUEST",
      "JSON 객체가 필요합니다."
    );
    Set<String> names = Set.of(allowed);
    node.fieldNames().forEachRemaining(k -> {
      if (!names.contains(k)) throw new ApiException(
        400,
        "UNKNOWN_FIELD",
        "지원하지 않는 필드입니다.",
        k
      );
    });
  }

  static void schema(JsonNode body) {
    if (
      !"1.0.0".equals(body.path("schemaVersion").asText())
    ) throw new ApiException(
      400,
      "SCHEMA_VERSION",
      "schemaVersion 1.0.0이 필요합니다.",
      "schemaVersion"
    );
  }

  ObjectNode snapshot(JsonNode selections) {
    if (
      selections == null || !selections.isArray() || selections.size() > 8
    ) throw new ApiException(
      400,
      "INVALID_SELECTION",
      "부품 목록을 확인하세요.",
      "components"
    );
    ArrayNode installations = json.createArrayNode();
    Set<String> slots = new HashSet<>();
    String selectedVersion = null;
    boolean real = false;
    for (JsonNode selection : selections) {
      fields(
        selection,
        "slotKey",
        "componentVersionId",
        "quantity",
        "userPrice",
        "owned"
      );
      String slot = text(selection, "slotKey", 30),
        componentId = text(selection, "componentVersionId", 200);
      var quantity = selection.get("quantity");
      if (
        !CATEGORIES.contains(slot) ||
        !slots.add(slot) ||
        quantity == null ||
        !quantity.isIntegralNumber() ||
        !quantity.canConvertToInt() ||
        quantity.intValue() < 1 ||
        quantity.intValue() > 1000
      ) throw new ApiException(
        400,
        "INVALID_SELECTION",
        "중복 분류 또는 잘못된 수량입니다.",
        "components"
      );
      if (
        quantity.intValue() != 1 && !Set.of("Memory", "Storage").contains(slot)
      ) throw new ApiException(
        422,
        "SINGLETON_QUANTITY",
        "이 분류는 하나만 선택할 수 있습니다."
      );
      var found = db.queryForList(
        "SELECT payload::text FROM component_versions WHERE id=?",
        String.class,
        componentId
      );
      if (found.isEmpty()) throw new ApiException(
        422,
        "INVALID_COMPONENT_REFERENCE",
        "존재하지 않는 부품입니다.",
        "components.componentVersionId"
      );
      access.requireComponent(componentId);
      JsonNode component = parse(found.getFirst());
      requireCatalog(component.path("dataVersion").asText());
      String cv = component.path("dataVersion").asText();
      if (
        selectedVersion != null && !selectedVersion.equals(cv)
      ) throw new ApiException(
        422,
        "MIXED_CATALOG",
        "서로 다른 카탈로그를 혼합할 수 없습니다."
      );
      selectedVersion = cv;
      real = !component.path("isFixture").asBoolean();
      if (
        !component.path("sku").path("category").asText().equals(slot)
      ) throw new ApiException(
        422,
        "CATEGORY_MISMATCH",
        "분류와 부품이 일치하지 않습니다."
      );
      var prices = db.queryForList(
        "SELECT payload::text FROM price_observations WHERE component_version_id=? AND dataset_version=? AND COALESCE(payload->>'priceType','') <> 'UserEntered'",
        String.class,
        componentId,
        selectedVersion
      );
      ObjectNode installation = json
        .createObjectNode()
        .put("id", "slot-" + slot)
        .put("slotKey", slot)
        .put("componentVersionId", componentId)
        .put("quantity", quantity.intValue());
      installation.set("componentSnapshot", component);
      installation.set(
        "priceSnapshot",
        prices.isEmpty() ? NullNode.instance : parse(prices.getFirst())
      );
      if (selection.has("owned")) {
        if (!selection.get("owned").isBoolean()) throw new ApiException(
          400,
          "INVALID_OWNED",
          "보유 여부를 확인하세요."
        );
        installation.set("owned", selection.get("owned"));
      }
      if (selection.has("userPrice")) {
        if (!real) throw new ApiException(
          422,
          "FIXTURE_PRICE",
          "실제 카탈로그에서 가격을 입력하세요."
        );
        var user = selection.get("userPrice");
        fields(user, "amountMinor", "observedAt");
        String amount = text(user, "amountMinor", 30),
          at = text(user, "observedAt", 50);
        if (!amount.matches("^(0|[1-9][0-9]{0,29})$")) throw new ApiException(
          400,
          "INVALID_PRICE",
          "0 이상의 원 단위 정수를 입력하세요."
        );
        try {
          Instant.parse(at);
        } catch (Exception e) {
          throw new ApiException(
            400,
            "INVALID_DATE",
            "가격 확인 시각을 확인하세요."
          );
        }
        var price = json
          .createObjectNode()
          .put("componentVersionId", componentId)
          .put("amountMinor", amount)
          .put("currency", "KRW")
          .put("sourceRef", "source-user-entered")
          .put("observedAt", at)
          .put("datasetVersion", selectedVersion)
          .put("isFixture", false)
          .put("taxScope", "user-unspecified")
          .put("shippingScope", "excluded")
          .put("priceType", "UserEntered")
          .put("availability", "Unknown");
        price.put("id", "user-price-" + digest(price.toString()));
        installation.set("priceSnapshot", price);
      }
      installations.add(installation);
    }
    if (selectedVersion == null && !environmentFixtures()) {
      try {
        selectedVersion = json
          .readTree(
            Files.readString(
              Application.root().resolve("datasets/real/current.json")
            )
          )
          .path("version")
          .asText();
        real = true;
      } catch (Exception e) {
        throw new ApiException(
          503,
          "CATALOG_UNAVAILABLE",
          "카탈로그를 읽을 수 없습니다."
        );
      }
    }
    ObjectNode snapshot = json
      .createObjectNode()
      .put("schemaVersion", "1.0.0")
      .put("dataClass", real ? "real" : "fixture")
      .put(
        "catalogVersion",
        selectedVersion == null ? VERSION : selectedVersion
      )
      .put(
        "priceDatasetVersion",
        selectedVersion == null ? VERSION : selectedVersion
      );
    if (real) try {
      snapshot.put(
        "benchmarkDatasetVersion",
        json
          .readTree(
            Files.readString(
              Application.root().resolve("datasets/benchmarks/current.json")
            )
          )
          .path("version")
          .asText()
      );
    } catch (Exception e) {
      throw new ApiException(
        503,
        "BENCHMARK_UNAVAILABLE",
        "벤치마크 버전을 확인할 수 없습니다."
      );
    }
    snapshot.set("installations", installations);
    return snapshot;
  }

  JsonNode component(String componentId) {
    access.requireComponent(componentId);
    var found = db.queryForList(
      "SELECT payload::text FROM component_versions WHERE id=?",
      String.class,
      componentId
    );
    if (found.isEmpty()) throw new ApiException(
      404,
      "NOT_FOUND",
      "부품을 찾을 수 없습니다."
    );
    var result = parse(found.getFirst());
    requireCatalog(result.path("dataVersion").asText());
    return result;
  }

  JsonNode catalog(
    String category,
    String version,
    String cursor,
    int limit,
    String query
  ) {
    String catalogVersion = version.isEmpty() ? VERSION : version;
    requireCatalog(catalogVersion);
    if (
      limit < 1 ||
      limit > 100 ||
      (!category.isEmpty() && !CATEGORIES.contains(category)) ||
      (!catalogVersion.equals(VERSION) &&
        !catalogVersion.startsWith("real-pc-")) ||
      query.length() > 100 ||
      cursor.length() > 200
    ) throw new ApiException(
      400,
      "INVALID_FILTER",
      "카탈로그 조회 조건을 확인하세요."
    );
    var rows = db.queryForList(
      "SELECT c.payload::text FROM component_versions c JOIN component_skus s ON s.id=c.sku_id WHERE c.dataset_version=? AND (?='' OR s.category=?) AND NOT EXISTS (SELECT 1 FROM component_owners o WHERE o.component_id=c.id AND o.owner_key<>?) AND c.id>? AND position(lower(?) in lower(c.payload->'sku'->>'displayName'))>0" +
        access.catalogBoundary("c") +
        " ORDER BY c.id LIMIT ?",
      String.class,
      catalogVersion,
      category,
      category,
      access.key(),
      cursor,
      query,
      limit + 1
    );
    var items = json.createArrayNode();
    for (String raw : rows.subList(0, Math.min(limit, rows.size()))) {
      ObjectNode item = (ObjectNode) parse(raw);
      var prices = db.queryForList(
        "SELECT payload::text FROM price_observations WHERE component_version_id=? AND dataset_version=? AND COALESCE(payload->>'priceType','') <> 'UserEntered'",
        String.class,
        item.path("id").asText(),
        catalogVersion
      );
      item.set(
        "price",
        prices.isEmpty() ? NullNode.instance : parse(prices.getFirst())
      );
      items.add(item);
    }
    ObjectNode result = json
      .createObjectNode()
      .put("dataClass", catalogVersion.equals(VERSION) ? "fixture" : "real")
      .put("datasetVersion", catalogVersion);
    result.set("items", items);
    result.set(
      "nextCursor",
      rows.size() > limit
        ? TextNode.valueOf(
            items
              .get(items.size() - 1)
              .path("id")
              .asText()
          )
        : NullNode.instance
    );
    return result;
  }

  JsonNode evaluate(JsonNode body) {
    fields(body, "schemaVersion", "components");
    schema(body);
    return engine.evaluate(snapshot(body.get("components")));
  }

  @Transactional
  public JsonNode create(JsonNode body, String idempotencyKey) {
    fields(body, "schemaVersion", "name", "components", "workspace");
    StudioService.validateWorkspace(body.get("workspace"));
    schema(body);
    String name = text(body, "name", 80);
    if (
      idempotencyKey != null &&
      (idempotencyKey.isBlank() || idempotencyKey.length() > 100)
    ) throw new ApiException(
      400,
      "INVALID_IDEMPOTENCY_KEY",
      "저장 요청 키를 확인하세요."
    );
    if (access.enforced && idempotencyKey != null) idempotencyKey = digest(
      access.key() + "\0" + idempotencyKey
    );
    if (
      access.enforced &&
      db.queryForObject(
        "SELECT count(*) FROM builds WHERE owner_key=? AND NOT archived",
        Long.class,
        access.key()
      ) >= 100
    ) throw new ApiException(
      429,
      "BUILD_QUOTA",
      "저장 견적은 100개까지 보관할 수 있습니다."
    );
    String requestHash = digest(body.toString());
    if (idempotencyKey != null) {
      // Serialize the same idempotency key before checking/inserting, including parallel first requests.
      db.queryForObject(
        "SELECT pg_advisory_xact_lock(hashtextextended(?,0))::text",
        String.class,
        idempotencyKey
      );
      var existing = db.queryForList(
        "SELECT id::text,request_hash FROM builds WHERE idempotency_key=?",
        idempotencyKey
      );
      if (!existing.isEmpty()) {
        if (
          !requestHash.equals(existing.getFirst().get("request_hash"))
        ) throw new ApiException(
          409,
          "IDEMPOTENCY_CONFLICT",
          "같은 저장 키의 내용이 다릅니다."
        );
        return get(existing.getFirst().get("id").toString());
      }
    }
    var snapshot = snapshot(body.get("components"));
    var evaluation = engine.evaluate(snapshot);
    UUID build = UUID.randomUUID(),
      branch = UUID.randomUUID(),
      revision = UUID.randomUUID();
    Instant now = Instant.now();
    db.update(
      "INSERT INTO builds (id,name,created_at,idempotency_key,request_hash,owner_key) VALUES (?,?,?,?,?,?)",
      build,
      name,
      java.sql.Timestamp.from(now),
      idempotencyKey,
      requestHash,
      access.key()
    );
    db.update(
      "INSERT INTO build_branches (id,build_id,name,base_revision_id,head_revision_id,created_at) VALUES (?,?,?,?,?,?)",
      branch,
      build,
      "main",
      revision,
      revision,
      java.sql.Timestamp.from(now)
    );
    insertRevision(
      build,
      branch,
      revision,
      null,
      "Initial revision",
      snapshot,
      evaluation,
      now
    );
    storeWorkspace(revision.toString(), body.get("workspace"));
    return get(build.toString());
  }

  private JsonNode build(String buildId) {
    access.requireBuild(buildId);
    var rows = db.queryForList(
      "SELECT json_build_object('id',id,'name',name,'createdAt',to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"'))::text FROM builds WHERE id=?",
      String.class,
      id(buildId)
    );
    if (rows.isEmpty()) throw new ApiException(
      404,
      "NOT_FOUND",
      "견적을 찾을 수 없습니다."
    );
    return parse(rows.getFirst());
  }

  JsonNode listBuilds(String cursor, int limit) {
    if (limit < 1 || limit > 100) throw new ApiException(
      400,
      "INVALID_FILTER",
      "페이지 크기를 확인하세요."
    );
    if (!cursor.isEmpty()) id(cursor);
    var rows = db.queryForList(
      "SELECT id::text FROM builds WHERE NOT archived AND owner_key=? AND id::text>? ORDER BY id::text LIMIT ?",
      String.class,
      access.key(),
      cursor,
      limit + 1
    );
    ObjectNode response = json.createObjectNode();
    var items = json.createArrayNode();
    rows
      .stream()
      .limit(limit)
      .forEach(x -> items.add(build(x)));
    response.set("items", items);
    response.set(
      "nextCursor",
      rows.size() > limit
        ? TextNode.valueOf(rows.get(limit - 1))
        : NullNode.instance
    );
    return response;
  }

  JsonNode get(String buildId) {
    ObjectNode response = json.createObjectNode();
    response.set("build", build(buildId));
    var branches = json.createArrayNode();
    db.queryForList(
      "SELECT id::text FROM build_branches WHERE build_id=? AND NOT archived ORDER BY created_at,id",
      String.class,
      id(buildId)
    ).forEach(x -> branches.add(branch(buildId, x, false)));
    var revisions = json.createArrayNode();
    db.queryForList(
      "SELECT id::text FROM build_revisions WHERE build_id=? ORDER BY created_at,id",
      String.class,
      id(buildId)
    ).forEach(x -> {
      var r = revision(buildId, x);
      revisions.add(
        json
          .createObjectNode()
          .put("id", x)
          .put("branchId", r.path("branchId").asText())
          .put("message", r.path("message").asText())
          .put("createdAt", r.path("createdAt").asText())
      );
    });
    response.set("branches", branches);
    response.set("revisions", revisions);
    var workspaces = json.createObjectNode();
    for (var r : revisions) {
      var rows = db.queryForList(
        "SELECT payload::text FROM revision_workspaces WHERE revision_id=?",
        String.class,
        id(r.path("id").asText())
      );
      if (!rows.isEmpty()) workspaces.set(
        r.path("id").asText(),
        parse(rows.getFirst())
      );
    }
    response.set("workspaces", workspaces);
    return response;
  }

  JsonNode branch(String buildId, String branchId, boolean lock) {
    access.requireBuild(buildId);
    var rows = db.queryForList(
      "SELECT id::text,build_id::text,name,base_revision_id::text,head_revision_id::text,created_at FROM build_branches WHERE build_id=? AND id=?" +
        (lock ? " FOR UPDATE" : ""),
      id(buildId),
      id(branchId)
    );
    if (rows.isEmpty()) throw new ApiException(
      404,
      "NOT_FOUND",
      "분기를 찾을 수 없습니다."
    );
    var r = rows.getFirst();
    return json
      .createObjectNode()
      .put("id", r.get("id").toString())
      .put("buildId", r.get("build_id").toString())
      .put("name", r.get("name").toString())
      .put("baseRevisionId", r.get("base_revision_id").toString())
      .put("headRevisionId", r.get("head_revision_id").toString())
      .put(
        "createdAt",
        ((java.sql.Timestamp) r.get("created_at")).toInstant().toString()
      );
  }

  JsonNode revision(String buildId, String revisionId) {
    access.requireBuild(buildId);
    var rows = db.queryForList(
      "SELECT * FROM build_revisions WHERE build_id=? AND id=?",
      id(buildId),
      id(revisionId)
    );
    if (rows.isEmpty()) throw new ApiException(
      404,
      "NOT_FOUND",
      "Revision을 찾을 수 없습니다."
    );
    var r = rows.getFirst();
    ObjectNode node = json
      .createObjectNode()
      .put("id", revisionId)
      .put("buildId", buildId)
      .put("branchId", r.get("branch_id").toString())
      .put(
        "createdAt",
        ((java.sql.Timestamp) r.get("created_at")).toInstant().toString()
      )
      .put("message", r.get("message").toString())
      .put("contentHash", r.get("content_hash").toString());
    node.set(
      "parentRevisionId",
      r.get("parent_revision_id") == null
        ? NullNode.instance
        : TextNode.valueOf(r.get("parent_revision_id").toString())
    );
    node.set("snapshot", parse(r.get("snapshot").toString()));
    node.set("evaluation", parse(r.get("evaluation").toString()));
    return node;
  }

  @Transactional
  public JsonNode save(String buildId, JsonNode body) {
    fields(
      body,
      "schemaVersion",
      "branchId",
      "expectedHead",
      "components",
      "message",
      "name",
      "workspace"
    );
    StudioService.validateWorkspace(body.get("workspace"));
    schema(body);
    requireActive(buildId, null);
    build(buildId);
    String branchId = text(body, "branchId", 36),
      expected = text(body, "expectedHead", 36),
      message = text(body, "message", 200);
    id(expected);
    var branch = branch(buildId, branchId, true);
    requireActive(buildId, branchId);
    if (
      !branch.path("headRevisionId").asText().equals(expected)
    ) throw new ApiException(
      409,
      "HEAD_CONFLICT",
      "다른 변경이 먼저 저장되었습니다. 현재 초안을 보존하고 최신 이력을 확인하세요."
    );
    var snapshot = snapshot(body.get("components"));
    var evaluation = engine.evaluate(snapshot);
    UUID revision = UUID.randomUUID();
    insertRevision(
      id(buildId),
      id(branchId),
      revision,
      id(expected),
      message,
      snapshot,
      evaluation,
      Instant.now()
    );
    int updated = db.update(
      "UPDATE build_branches SET head_revision_id=? WHERE id=? AND head_revision_id=?",
      revision,
      id(branchId),
      id(expected)
    );
    if (updated != 1) throw new ApiException(
      409,
      "HEAD_CONFLICT",
      "Revision 충돌이 발생했습니다."
    );
    storeWorkspace(revision.toString(), body.get("workspace"));
    if (body.has("name")) db.update(
      "UPDATE builds SET name=? WHERE id=?",
      text(body, "name", 80),
      id(buildId)
    );
    return revision(buildId, revision.toString());
  }

  @Transactional
  public JsonNode fork(String buildId, JsonNode body) {
    fields(body, "baseRevisionId", "name");
    requireActive(buildId, null);
    build(buildId);
    String base = text(body, "baseRevisionId", 36),
      name = text(body, "name", 80);
    revision(buildId, base);
    UUID branch = UUID.randomUUID();
    db.update(
      "INSERT INTO build_branches (id,build_id,name,base_revision_id,head_revision_id,created_at) VALUES (?,?,?,?,?,?)",
      branch,
      id(buildId),
      name,
      id(base),
      id(base),
      java.sql.Timestamp.from(Instant.now())
    );
    return branch(buildId, branch.toString(), false);
  }

  void insertRevision(
    UUID build,
    UUID branch,
    UUID revision,
    UUID parent,
    String message,
    JsonNode snapshot,
    JsonNode evaluation,
    Instant now
  ) {
    db.update(
      "INSERT INTO build_revisions VALUES (?,?,?,?,?,?,?,?::jsonb,?::jsonb)",
      revision,
      build,
      branch,
      parent,
      java.sql.Timestamp.from(now),
      message,
      evaluation.path("context").path("inputHash").asText(),
      snapshot.toString(),
      evaluation.toString()
    );
    for (var x : snapshot.path("installations")) {
      var p = x.path("priceSnapshot");
      if (
        p.isObject() && "UserEntered".equals(p.path("priceType").asText())
      ) insertOnce(
        "price_observations",
        p.path("id").asText(),
        p,
        "INSERT INTO price_observations VALUES (?,?,?,?,?,?::jsonb)",
        p.path("id").asText(),
        p.path("componentVersionId").asText(),
        p.path("datasetVersion").asText(),
        p.path("sourceRef").asText(),
        java.sql.Timestamp.from(Instant.parse(p.path("observedAt").asText())),
        p.toString()
      );
    }
    for (var x : snapshot.path("installations"))
      db.update(
        "INSERT INTO revision_components VALUES (?,?,?,?,?,?,?::jsonb,?::jsonb)",
        revision,
        x.path("slotKey").asText(),
        x.path("id").asText(),
        x.path("componentVersionId").asText(),
        x.path("priceSnapshot").isNull()
          ? null
          : x.path("priceSnapshot").path("id").asText(),
        x.path("quantity").intValue(),
        x.path("componentSnapshot").toString(),
        x.path("priceSnapshot").isNull()
          ? null
          : x.path("priceSnapshot").toString()
      );
  }

  JsonNode compare(String buildId, String base, String alternative) {
    return engine.diff(
      revision(buildId, base).path("snapshot"),
      revision(buildId, alternative).path("snapshot")
    );
  }

  void requireActive(String buildId, String branchId) {
    access.requireBuild(buildId);
    var rows = db.queryForList(
      "SELECT archived FROM builds WHERE id=? FOR UPDATE",
      Boolean.class,
      id(buildId)
    );
    if (rows.isEmpty()) throw new ApiException(
      404,
      "NOT_FOUND",
      "견적을 찾을 수 없습니다."
    );
    if (rows.getFirst()) throw new ApiException(
      409,
      "ARCHIVED_BUILD",
      "보관된 견적은 변경할 수 없습니다."
    );
    if (
      branchId != null &&
      Boolean.TRUE.equals(
        db.queryForObject(
          "SELECT archived FROM build_branches WHERE build_id=? AND id=?",
          Boolean.class,
          id(buildId),
          id(branchId)
        )
      )
    ) throw new ApiException(
      409,
      "ARCHIVED_BRANCH",
      "보관된 분기는 변경할 수 없습니다."
    );
  }

  void storeWorkspace(String revisionId, JsonNode workspace) {
    if (workspace != null) db.update(
      "INSERT INTO revision_workspaces VALUES (?,?::jsonb)",
      id(revisionId),
      workspace.toString()
    );
  }

  static String digest(String raw) {
    try {
      return HexFormat.of().formatHex(
        MessageDigest.getInstance("SHA-256").digest(
          raw.getBytes(java.nio.charset.StandardCharsets.UTF_8)
        )
      );
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  void requireCatalog(String version) {
    if (
      VERSION.equals(version) &&
      !environment.getProperty(
        "simbly.fixtures.enabled",
        Boolean.class,
        environment.matchesProfiles("dev", "test")
      )
    ) throw new ApiException(
      404,
      "CATALOG_UNAVAILABLE",
      "개발 데이터는 이 환경에서 제공하지 않습니다."
    );
  }

  @Transactional
  public void seed() throws Exception {
    if (!environment.matchesProfiles("dev", "test")) {
      if (
        environment.matchesProfiles("staging") &&
        environment.getProperty(
          "simbly.catalog.allow-internal",
          Boolean.class,
          false
        )
      ) {
        // Explicitly isolated staging evaluation only, never a public release.
      } else {
        var dataset = ReleaseDataset.load(json);
        seedDataset(dataset);
        return;
      }
    }
    var process = new ProcessBuilder("node", "scripts/validate-fixtures.mjs")
      .directory(Application.root().toFile())
      .inheritIO()
      .start();
    if (
      !process.waitFor(10, java.util.concurrent.TimeUnit.SECONDS) ||
      process.exitValue() != 0
    ) {
      process.destroyForcibly();
      throw new IllegalStateException(
        "Fixture validation failed; no seed applied"
      );
    }
    var dataset = json.readTree(
      Files.readString(
        Application.root().resolve("datasets/fixtures/hardware.json")
      )
    );
    if (
      environment.matchesProfiles("dev", "test") &&
      environment.getProperty("simbly.fixtures.enabled", Boolean.class, true)
    ) seedDataset(dataset);
    var verification = new ProcessBuilder("node", "scripts/verify-data.mjs")
      .directory(Application.root().toFile())
      .inheritIO()
      .start();
    if (
      !verification.waitFor(15, java.util.concurrent.TimeUnit.SECONDS) ||
      verification.exitValue() != 0
    ) {
      verification.destroyForcibly();
      throw new IllegalStateException("Real dataset verification failed");
    }
    var pointer = Application.root().resolve("datasets/real/current.json");
    if (Files.exists(pointer)) {
      var current = json.readTree(Files.readString(pointer));
      var file = current.path("file").asText();
      if (
        !file.matches("real-pc-[a-zA-Z0-9.-]+\\.json")
      ) throw new IllegalStateException("Invalid catalog path");
      var realDataset = (ObjectNode) json.readTree(
        Files.readString(pointer.getParent().resolve(file))
      );
      var source = json
        .createObjectNode()
        .put("id", "pc-builder-ccby")
        .put("title", "TechFuelHQ PC Builder Parts Dataset")
        .put("dataClass", "real")
        .put(
          "attribution",
          "TechFuelHQ PC Builder Parts Dataset (CC BY 4.0). https://techfuelhq.com/tools/pc-builder/ Normalized, subset; fields unverified."
        )
        .put("createdAt", "2026-11-25T00:00:00Z");
      source
        .putObject("rights")
        .put("store", true)
        .put("derive", true)
        .put("redistribute", true);
      realDataset.putArray("sources").add(source);
      seedDataset(realDataset);
      source
        .put("id", "source-user-entered")
        .put("title", "User-entered price")
        .put("attribution", "User assertion, no market verification");
      insertOnce(
        "data_sources",
        "source-user-entered",
        source,
        "INSERT INTO data_sources VALUES (?,?::jsonb)",
        "source-user-entered",
        source.toString()
      );
      db.update(
        "INSERT INTO catalog_imports(dataset_version,manifest) VALUES (?,?::jsonb) ON CONFLICT DO NOTHING",
        current.path("version").asText(),
        Files.readString(
          pointer
            .getParent()
            .resolve(current.path("version").asText() + ".manifest.json")
        )
      );
    }
  }

  void seedDataset(JsonNode dataset) {
    String datasetVersion = dataset.path("datasetVersion").asText();
    for (var source : dataset.path("sources"))
      insertOnce(
        "data_sources",
        source.path("id").asText(),
        source,
        "INSERT INTO data_sources VALUES (?,?::jsonb)",
        source.path("id").asText(),
        source.toString()
      );
    for (var c : dataset.path("components")) {
      var sku = c.path("sku");
      db.update(
        "INSERT INTO component_skus VALUES (?,?,?,?) ON CONFLICT DO NOTHING",
        sku.path("id").asText(),
        sku.path("category").asText(),
        sku.path("manufacturer").asText(),
        sku.path("mpn").asText()
      );
      insertOnce(
        "component_versions",
        c.path("id").asText(),
        c,
        "INSERT INTO component_versions VALUES (?,?,?,?,?::jsonb)",
        c.path("id").asText(),
        sku.path("id").asText(),
        datasetVersion,
        c.path("sourceRef").asText(),
        c.toString()
      );
      var names = c.path("specs").fields();
      while (names.hasNext()) {
        var entry = names.next();
        db.update(
          "INSERT INTO component_specifications VALUES (?,?,?::jsonb) ON CONFLICT DO NOTHING",
          c.path("id").asText(),
          entry.getKey(),
          entry.getValue().toString()
        );
      }
    }
    for (var p : dataset.path("prices"))
      insertOnce(
        "price_observations",
        p.path("id").asText(),
        p,
        "INSERT INTO price_observations VALUES (?,?,?,?,?,?::jsonb)",
        p.path("id").asText(),
        p.path("componentVersionId").asText(),
        datasetVersion,
        p.path("sourceRef").asText(),
        java.sql.Timestamp.from(Instant.parse(p.path("observedAt").asText())),
        p.toString()
      );
  }

  private void insertOnce(
    String table,
    String key,
    JsonNode payload,
    String sql,
    Object... args
  ) {
    // Insert first: concurrent identical observations must not race on a preflight SELECT.
    db.update(sql + " ON CONFLICT DO NOTHING", args);
    var rows = db.queryForList(
      "SELECT payload::text FROM " + table + " WHERE id=?",
      String.class,
      key
    );
    if (
      rows.isEmpty() || !parse(rows.getFirst()).equals(payload)
    ) throw new IllegalStateException("Immutable version differs: " + key);
  }
}
