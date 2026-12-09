package dev.simbly;

import jakarta.servlet.http.HttpServletRequest;
import java.util.*;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.*;

/** The identity is taken only from a validated OIDC principal or a server session. */
@Component
class OwnerAccess {

  final boolean enforced;
  final JdbcTemplate db;

  OwnerAccess(Environment env, JdbcTemplate db) {
    this.db = db;
    if (
      !env.matchesProfiles("dev", "test") &&
      env.getProperty("simbly.fixtures.enabled", Boolean.class, false)
    ) throw new IllegalStateException(
      "Fixtures cannot be enabled outside dev/test"
    );
    enforced = env.getProperty(
      "simbly.security.enforced",
      Boolean.class,
      !env.matchesProfiles("dev", "test")
    );
    if (
      !enforced && !env.matchesProfiles("dev", "test")
    ) throw new IllegalStateException(
      "Security cannot be disabled outside dev/test"
    );
  }

  HttpServletRequest request() {
    var a = RequestContextHolder.getRequestAttributes();
    if (!(a instanceof ServletRequestAttributes s)) throw new ApiException(
      401,
      "SESSION_REQUIRED",
      "세션이 필요합니다."
    );
    return s.getRequest();
  }

  String account() {
    var a = SecurityContextHolder.getContext().getAuthentication();
    if (
      a != null && a.isAuthenticated() && a.getPrincipal() instanceof OidcUser u
    ) return (
      "user:" +
      BuildService.digest(u.getIssuer().toString() + "\0" + u.getSubject())
    );
    return null;
  }

  String guest() {
    var session = request().getSession(true);
    synchronized (session) {
      if (session.getAttribute("guestOwner") == null) session.setAttribute(
        "guestOwner",
        "guest:" + UUID.randomUUID()
      );
      return (String) session.getAttribute("guestOwner");
    }
  }

  String key() {
    if (!enforced) return "legacy";
    var account = account();
    return account == null ? guest() : account;
  }

  String requireAccount() {
    var account = account();
    if (account == null) throw new ApiException(
      401,
      "LOGIN_REQUIRED",
      "로그인이 필요합니다."
    );
    return account;
  }

  void requireBuild(String id) {
    if (!enforced) return;
    if (
      db.queryForObject(
        "SELECT count(*) FROM builds WHERE id=? AND owner_key=?",
        Long.class,
        BuildService.id(id),
        key()
      ) != 1
    ) throw new ApiException(404, "NOT_FOUND", "견적을 찾을 수 없습니다.");
  }

  String catalogBoundary(String alias) {
    return enforced
      ? " AND (" +
          alias +
          ".source_id<>'source-user-entered' OR EXISTS (SELECT 1 FROM component_owners co WHERE co.component_id=" +
          alias +
          ".id))"
      : "";
  }

  void requireComponent(String id) {
    if (!enforced) return;
    var rows = db.queryForList(
      "SELECT o.owner_key,c.source_id FROM component_versions c LEFT JOIN component_owners o ON o.component_id=c.id WHERE c.id=?",
      id
    );
    if (rows.isEmpty()) return;
    var owner = rows.getFirst().get("owner_key");
    if (
      owner == null &&
      "source-user-entered".equals(rows.getFirst().get("source_id"))
    ) throw new ApiException(404, "NOT_FOUND", "부품을 찾을 수 없습니다.");
    if (owner != null && !owner.equals(key())) throw new ApiException(
      404,
      "NOT_FOUND",
      "부품을 찾을 수 없습니다."
    );
  }
}
