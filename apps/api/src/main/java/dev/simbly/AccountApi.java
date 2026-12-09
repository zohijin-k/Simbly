package dev.simbly;

import jakarta.servlet.http.*;
import java.util.*;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/auth")
class AccountApi {

  final OwnerAccess access;
  final JdbcTemplate db;
  final Environment env;

  AccountApi(OwnerAccess access, JdbcTemplate db, Environment env) {
    this.access = access;
    this.db = db;
    this.env = env;
  }

  @GetMapping("/session")
  Object session(HttpServletRequest request) {
    access.key();
    var csrf = (CsrfToken) request.getAttribute(CsrfToken.class.getName());
    return Map.of(
      "authenticated",
      access.account() != null,
      "securityEnforced",
      access.enforced,
      "identity",
      access.key(),
      "csrfToken",
      csrf == null ? "" : csrf.getToken(),
      "loginAvailable",
      env.getProperty("simbly.oidc.enabled", Boolean.class, false)
    );
  }

  @PostMapping("/migrate")
  @Transactional
  Object migrate() {
    String user = access.requireAccount(),
      guest = access.guest();
    // A single transaction makes retry a no-op. Guest identity never comes from request JSON.
    db.queryForObject(
      "SELECT pg_advisory_xact_lock(hashtextextended(?,0))::text",
      String.class,
      guest
    );
    int count = db.update(
      "UPDATE builds SET owner_key=? WHERE owner_key=?",
      user,
      guest
    );
    db.update(
      "UPDATE component_owners SET owner_key=? WHERE owner_key=?",
      user,
      guest
    );
    return Map.of("migrated", count);
  }

  @DeleteMapping("/account")
  @Transactional
  Object delete(HttpServletRequest request) {
    String user = access.requireAccount();
    db.update(
      "UPDATE build_shares SET revoked_at=now() WHERE build_id IN (SELECT id FROM builds WHERE owner_key=?)",
      user
    );
    db.update(
      "UPDATE builds SET name='Deleted account',archived=true,owner_key=? WHERE owner_key=?",
      "deleted:" + UUID.randomUUID(),
      user
    );
    request.getSession().invalidate();
    org.springframework.security.core.context.SecurityContextHolder.clearContext();
    return Map.of(
      "deleted",
      true,
      "retention",
      "Snapshots retained until operator erasure; see privacy policy"
    );
  }
}
