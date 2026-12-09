package dev.simbly;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Application projections and catalog queries. Compatibility always delegates to the core. */
@Service
public class StudioService {

  final BuildService builds;

  final org.springframework.jdbc.core.JdbcTemplate db;
  final com.fasterxml.jackson.databind.ObjectMapper json;
  final EnginePort engine;

  StudioService(
    BuildService builds,
    org.springframework.jdbc.core.JdbcTemplate db,
    com.fasterxml.jackson.databind.ObjectMapper json,
    EnginePort engine
  ) {
    this.builds = builds;
    this.db = db;
    this.json = json;
    this.engine = engine;
  }

  static void validateWorkspace(JsonNode node) {
    if (node == null) return;
    BuildService.fields(node, "budget", "useCase", "locked");
    String budget = node.path("budget").asText();
    if (
      !node.path("budget").isTextual() ||
      !budget.matches("^$|^[1-9][0-9]{0,29}$") ||
      !Set.of("General", "Gaming", "Creative", "Development").contains(
        node.path("useCase").asText()
      )
    ) throw new ApiException(
      400,
      "INVALID_WORKSPACE",
      "예산과 용도를 확인하세요."
    );
    var locked = node.path("locked");
    if (!locked.isArray() || locked.size() > 8) throw new ApiException(
      400,
      "INVALID_WORKSPACE",
      "잠금 목록을 확인하세요."
    );
    Set<String> seen = new HashSet<>();
    for (var slot : locked)
      if (
        !slot.isTextual() ||
        !BuildService.CATEGORIES.contains(slot.asText()) ||
        !seen.add(slot.asText())
      ) throw new ApiException(
        400,
        "INVALID_WORKSPACE",
        "잠금 분류를 확인하세요."
      );
  }

  JsonNode sources() {
    var items = json.createArrayNode();
    db.queryForList(
      "SELECT payload::text FROM data_sources ORDER BY payload->>'dataClass',id",
      String.class
    ).forEach(x -> items.add(builds.parse(x)));
    return items;
  }

  JsonNode search(
    String category,
    String q,
    String maker,
    String field,
    String value,
    String min,
    String max,
    String sort,
    int page,
    int pageSize
  ) {
    return search(
      category,
      q,
      maker,
      field,
      value,
      min,
      max,
      sort,
      page,
      pageSize,
      BuildService.VERSION
    );
  }

  JsonNode search(
    String category,
    String q,
    String maker,
    String field,
    String value,
    String min,
    String max,
    String sort,
    int page,
    int pageSize,
    String version
  ) {
    if (
      page < 1 ||
      pageSize < 1 ||
      pageSize > 50 ||
      q.length() > 100 ||
      maker.length() > 100 ||
      field.length() > 80 ||
      value.length() > 100 ||
      !Set.of("name", "price-asc", "price-desc").contains(sort) ||
      !min.matches("^$|^[0-9]{1,30}$") ||
      !max.matches("^$|^[0-9]{1,30}$")
    ) throw new ApiException(400, "INVALID_FILTER", "검색 조건을 확인하세요.");
    if (
      !category.isEmpty() && !BuildService.CATEGORIES.contains(category)
    ) throw new ApiException(400, "INVALID_FILTER", "분류를 확인하세요.");
    String catalogVersion = version.isEmpty() ? BuildService.VERSION : version;
    builds.requireCatalog(catalogVersion);
    if (
      !catalogVersion.equals(BuildService.VERSION) &&
      !catalogVersion.matches("real-pc-[a-zA-Z0-9.-]+")
    ) throw new ApiException(
      400,
      "INVALID_VERSION",
      "카탈로그 버전을 확인하세요."
    );
    String from =
      " FROM component_versions c JOIN component_skus s ON s.id=c.sku_id LEFT JOIN price_observations p ON p.component_version_id=c.id AND p.dataset_version=c.dataset_version AND COALESCE(p.payload->>'priceType','') <> 'UserEntered' WHERE c.dataset_version=? AND NOT EXISTS (SELECT 1 FROM component_owners o WHERE o.component_id=c.id AND o.owner_key<>?)";
    from += builds.access().catalogBoundary("c");
    List<Object> args = new ArrayList<>();
    args.add(catalogVersion);
    args.add(builds.access().key());
    if (!category.isEmpty()) {
      from += " AND s.category=?";
      args.add(category);
    }
    if (!q.isEmpty()) {
      from +=
        " AND position(lower(?) in lower(c.payload->'sku'->>'displayName'))>0";
      args.add(q);
    }
    if (!maker.isEmpty()) {
      from += " AND s.manufacturer=?";
      args.add(maker);
    }
    if (!field.isEmpty() && !value.isEmpty()) {
      from +=
        " AND c.payload->'specs'->?->>'state'='Known' AND (c.payload->'specs'->?->>'value'=? OR jsonb_exists(c.payload->'specs'->?->'value',?))";
      args.addAll(List.of(field, field, value, field, value));
    }
    if (!min.isEmpty()) {
      from += " AND (p.payload->>'amountMinor')::numeric>=?::numeric";
      args.add(min);
    }
    if (!max.isEmpty()) {
      from += " AND (p.payload->>'amountMinor')::numeric<=?::numeric";
      args.add(max);
    }
    long total = db.queryForObject(
      "SELECT count(*)" + from,
      Long.class,
      args.toArray()
    );
    String order = sort.equals("name")
      ? "c.payload->'sku'->>'displayName',c.id"
      : "(p.payload->>'amountMinor')::numeric " +
        (sort.equals("price-desc") ? "DESC" : "ASC") +
        " NULLS LAST,c.id";
    args.add(pageSize);
    args.add((long) (page - 1) * pageSize);
    var items = json.createArrayNode();
    db.query(
      "SELECT c.payload::text,p.payload::text" +
        from +
        " ORDER BY " +
        order +
        " LIMIT ? OFFSET ?",
      rs -> {
        ObjectNode item = (ObjectNode) builds.parse(rs.getString(1));
        item.set(
          "price",
          rs.getString(2) == null
            ? NullNode.instance
            : builds.parse(rs.getString(2))
        );
        items.add(item);
      },
      args.toArray()
    );
    var result = json
      .createObjectNode()
      .put("total", total)
      .put("page", page)
      .put("pageSize", pageSize)
      .put(
        "dataClass",
        catalogVersion.equals(BuildService.VERSION) ? "fixture" : "real"
      );
    result.set("items", items);
    return result;
  }

  JsonNode summaries() {
    var items = json.createArrayNode();
    // The cursor API is UUID-ordered. Studio must select recent builds before
    // applying its display limit, otherwise newly created builds can disappear.
    var recent = db.queryForList(
      "SELECT b.id::text FROM builds b JOIN (SELECT build_id,max(created_at) AS updated_at FROM build_revisions GROUP BY build_id) r ON r.build_id=b.id WHERE NOT b.archived AND b.owner_key=? ORDER BY r.updated_at DESC,b.id DESC LIMIT 100",
      String.class,
      builds.access().key()
    );
    for (var id : recent) {
      var data = builds.get(id);
      var b = data.path("build");
      var revisions = data.path("revisions");
      var latest = builds.revision(
        id,
        revisions
          .get(revisions.size() - 1)
          .path("id")
          .asText()
      );
      var item = json.createObjectNode();
      item.set("build", b);
      item
        .put("revisionCount", revisions.size())
        .put("branchCount", data.path("branches").size())
        .put("updatedAt", latest.path("createdAt").asText());
      item.set("latest", latest);
      items.add(item);
    }
    var response = json.createObjectNode();
    response.set("items", items);
    return response;
  }

  @Transactional
  public JsonNode rename(String buildId, String branchId, JsonNode body) {
    BuildService.fields(body, "name");
    String name = BuildService.text(body, "name", 80);
    builds.requireActive(buildId, branchId);
    if (branchId == null) db.update(
      "UPDATE builds SET name=? WHERE id=?",
      name,
      BuildService.id(buildId)
    );
    else {
      var branch = builds.branch(buildId, branchId, true);
      if ("main".equals(branch.path("name").asText())) throw new ApiException(
        409,
        "MAIN_BRANCH",
        "main 이름은 변경할 수 없습니다."
      );
      db.update(
        "UPDATE build_branches SET name=? WHERE id=?",
        name,
        BuildService.id(branchId)
      );
    }
    return builds.get(buildId);
  }

  @Transactional
  public JsonNode archive(String buildId, String branchId) {
    builds.requireActive(buildId, branchId);
    if (branchId == null) {
      db.queryForObject(
        "SELECT id::text FROM builds WHERE id=? FOR UPDATE",
        String.class,
        BuildService.id(buildId)
      );
      db.update(
        "UPDATE builds SET archived=true WHERE id=?",
        BuildService.id(buildId)
      );
    } else {
      var branch = builds.branch(buildId, branchId, true);
      if ("main".equals(branch.path("name").asText())) throw new ApiException(
        409,
        "MAIN_BRANCH",
        "main 분기는 삭제할 수 없습니다."
      );
      db.update(
        "UPDATE build_branches SET archived=true WHERE id=?",
        BuildService.id(branchId)
      );
    }
    return json.createObjectNode().put("archived", true);
  }

  JsonNode compare(
    String baseBuild,
    String base,
    String alternativeBuild,
    String alternative
  ) {
    return engine.diff(
      builds.revision(baseBuild, base).path("snapshot"),
      builds.revision(alternativeBuild, alternative).path("snapshot")
    );
  }
}
