package dev.simbly;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
class ShareApi {

  final DataApi data;
  final BuildService builds;
  final JdbcTemplate db;
  final ObjectMapper json;

  ShareApi(BuildService b, JdbcTemplate db, ObjectMapper json, DataApi data) {
    this.data = data;
    builds = b;
    this.db = db;
    this.json = json;
  }

  @PostMapping("/builds/{buildId}/shares")
  @Transactional
  Object create(@PathVariable String buildId, @RequestBody JsonNode body) {
    builds.access().requireAccount();
    BuildService.fields(body, "revisionId");
    String revision = BuildService.text(body, "revisionId", 36);
    builds.revision(buildId, revision);
    builds.requireActive(buildId, null);
    byte[] bytes = new byte[32];
    new java.security.SecureRandom().nextBytes(bytes);
    String token = Base64.getUrlEncoder()
      .withoutPadding()
      .encodeToString(bytes);
    Instant expires = Instant.now().plusSeconds(30 * 86400);
    db.update(
      "INSERT INTO build_shares(token_hash,build_id,revision_id,expires_at) VALUES (?,?,?,?)",
      BuildService.digest(token),
      BuildService.id(buildId),
      BuildService.id(revision),
      java.sql.Timestamp.from(expires)
    );
    return Map.of(
      "token",
      token,
      "revisionId",
      revision,
      "expiresAt",
      expires.toString(),
      "path",
      "/shared/" + token
    );
  }

  @GetMapping("/builds/{buildId}/shares")
  Object list(@PathVariable String buildId) {
    builds.access().requireBuild(buildId);
    return Map.of(
      "items",
      db.queryForList(
        "SELECT token_hash AS id,revision_id::text,expires_at::text,revoked_at::text FROM build_shares WHERE build_id=? ORDER BY created_at DESC",
        BuildService.id(buildId)
      )
    );
  }

  @DeleteMapping("/builds/{buildId}/shares/{shareId}")
  @Transactional
  Object revoke(@PathVariable String buildId, @PathVariable String shareId) {
    builds.access().requireBuild(buildId);
    if (!shareId.matches("[a-f0-9]{64}")) throw new ApiException(
      400,
      "INVALID_ID",
      "공유 식별자를 확인하세요."
    );
    if (
      db.update(
        "UPDATE build_shares SET revoked_at=COALESCE(revoked_at,now()) WHERE build_id=? AND token_hash=?",
        BuildService.id(buildId),
        shareId
      ) != 1
    ) throw new ApiException(404, "NOT_FOUND", "공유를 찾을 수 없습니다.");
    return Map.of("revoked", true);
  }

  JsonNode shared(String token) {
    if (!token.matches("[A-Za-z0-9_-]{43}")) throw new ApiException(
      404,
      "NOT_FOUND",
      "공유를 찾을 수 없습니다."
    );
    var rows = db.queryForList(
      "SELECT r.id::text,r.snapshot::text,b.name FROM build_shares s JOIN builds b ON b.id=s.build_id JOIN build_revisions r ON r.id=s.revision_id AND r.build_id=s.build_id WHERE s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at>now() AND NOT b.archived",
      BuildService.digest(token)
    );
    if (rows.isEmpty()) throw new ApiException(
      404,
      "NOT_FOUND",
      "공유가 만료되었거나 폐기되었습니다."
    );
    var row = rows.getFirst();
    var original = builds.parse(row.get("snapshot").toString());
    var parts = json.createArrayNode();
    for (var installation : original.path("installations")) {
      var part = json.createObjectNode();
      part.set("componentSnapshot", installation.path("componentSnapshot"));
      part.set("quantity", installation.path("quantity"));
      part.set("slotKey", installation.path("slotKey"));
      parts.add(part);
    }
    var out = json
      .createObjectNode()
      .put("name", row.get("name").toString())
      .put("revisionId", row.get("id").toString())
      .put("catalogVersion", original.path("catalogVersion").asText())
      .put("readOnly", true);
    out.set("components", parts);
    return out;
  }

  @GetMapping("/shared/{token}")
  Object read(@PathVariable String token) {
    return shared(token);
  }

  @PostMapping("/shared/{token}/duplicate")
  @Transactional
  Object duplicate(
    @PathVariable String token,
    @RequestHeader(value = "Idempotency-Key", required = true) String key
  ) throws Exception {
    var shared = shared(token);
    var body = json
      .createObjectNode()
      .put("schemaVersion", "1.0.0")
      .put("name", "Shared build copy");
    var selections = body.putArray("components");
    for (var x : shared.path("components")) {
      String id = x.path("componentSnapshot").path("id").asText();
      if (id.startsWith("user-cooler-")) {
        var c = x.path("componentSnapshot");
        var specs = c.path("specs");
        var input = json
          .createObjectNode()
          .put("name", c.path("sku").path("displayName").asText())
          .put(
            "socket",
            specs.path("supportedSockets").path("value").get(0).asText()
          )
          .put(
            "heightMm",
            new java.math.BigDecimal(
              specs.path("heightUm").path("value").asText()
            )
              .movePointLeft(3)
              .stripTrailingZeros()
              .toPlainString()
          );
        id = data.cooler(input).path("id").asText();
      }
      selections
        .addObject()
        .put("slotKey", x.path("slotKey").asText())
        .put("componentVersionId", id)
        .put("quantity", x.path("quantity").asInt());
    }
    return builds.create(body, key);
  }
}
