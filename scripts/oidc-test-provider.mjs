// Test-only signed OIDC provider. Never included in the production artifact.
import http from "node:http";
import {
  generateKeyPairSync,
  randomBytes,
  sign,
  createHash,
} from "node:crypto";
const port = 19761,
  issuer = `http://127.0.0.1:${port}`;
const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const jwk = {
  ...publicKey.export({ format: "jwk" }),
  kid: "test-key",
  use: "sig",
  alg: "RS256",
};
const codes = new Map();
const encode = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
http
  .createServer(async (req, res) => {
    const url = new URL(req.url, issuer);
    const json = (body, status = 200) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (url.pathname === "/.well-known/openid-configuration")
      return json({
        issuer,
        authorization_endpoint: issuer + "/authorize",
        token_endpoint: issuer + "/token",
        jwks_uri: issuer + "/jwks",
        response_types_supported: ["code"],
        subject_types_supported: ["public"],
        id_token_signing_alg_values_supported: ["RS256"],
        token_endpoint_auth_methods_supported: ["client_secret_basic"],
        scopes_supported: ["openid"],
        code_challenge_methods_supported: ["S256"],
      });
    if (url.pathname === "/jwks") return json({ keys: [jwk] });
    if (url.pathname === "/authorize") {
      const redirect = url.searchParams.get("redirect_uri");
      if (redirect !== "http://127.0.0.1:32761/api/v1/auth/callback/simbly")
        return json({ error: "invalid_redirect" }, 400);
      const p = new URLSearchParams(url.searchParams);
      const values = [...p]
        .map(
          ([k, v]) =>
            `<input type="hidden" name="${k}" value="${v.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;")}">`,
        )
        .join("");
      res.writeHead(200, { "Content-Type": "text/html" });
      return res.end(
        `<html lang="en"><title>Local OIDC test provider</title><body><main><h1>Local OIDC test provider</h1><form action="/approve">${values}<label>Test account <select name="user"><option>alice</option><option>bob</option><option>bad-issuer</option><option>bad-audience</option><option>expired-token</option><option>bad-nonce</option><option>bad-state</option><option>bad-signature</option></select></label><button>Sign in</button></form></main></body></html>`,
      );
    }
    if (url.pathname === "/approve") {
      if (
        url.searchParams.get("redirect_uri") !==
        "http://127.0.0.1:32761/api/v1/auth/callback/simbly"
      )
        return json({ error: "invalid_redirect" }, 400);
      const code = randomBytes(24).toString("base64url");
      codes.set(code, {
        user: url.searchParams.get("user"),
        nonce: url.searchParams.get("nonce"),
        challenge: url.searchParams.get("code_challenge"),
        at: Date.now(),
      });
      res.writeHead(302, {
        Location:
          url.searchParams.get("redirect_uri") +
          "?" +
          new URLSearchParams({
            code,
            state:
              url.searchParams.get("user") === "bad-state"
                ? "invalid-test-state"
                : url.searchParams.get("state"),
          }),
      });
      return res.end();
    }
    if (url.pathname === "/token") {
      let body = "";
      for await (const chunk of req) body += chunk;
      const p = new URLSearchParams(body);
      const code = codes.get(p.get("code"));
      codes.delete(p.get("code"));
      if (
        !code ||
        Date.now() - code.at > 60000 ||
        req.headers.authorization !==
          "Basic " + Buffer.from("simbly-test:test-secret").toString("base64")
      )
        return json({ error: "invalid_grant" }, 400);
      if (
        code.challenge &&
        createHash("sha256")
          .update(p.get("code_verifier") || "")
          .digest("base64url") !== code.challenge
      )
        return json({ error: "invalid_grant" }, 400);
      const now = Math.floor(Date.now() / 1000),
        payload = {
          iss:
            code.user === "bad-issuer"
              ? "https://wrong-issuer.invalid"
              : issuer,
          sub: code.user,
          aud: code.user === "bad-audience" ? "wrong-client" : "simbly-test",
          iat: code.user === "expired-token" ? now - 3600 : now,
          exp: code.user === "expired-token" ? now - 600 : now + 300,
          nonce: code.user === "bad-nonce" ? "wrong-nonce" : code.nonce,
        };
      const input =
          encode({ alg: "RS256", kid: jwk.kid }) + "." + encode(payload),
        jwt =
          input +
          "." +
          sign("RSA-SHA256", Buffer.from(input), privateKey).toString(
            "base64url",
          );
      return json({
        access_token: randomBytes(24).toString("base64url"),
        token_type: "Bearer",
        expires_in: 300,
        id_token:
          code.user === "bad-signature"
            ? jwt.slice(0, jwt.lastIndexOf(".") + 1) + "invalid"
            : jwt,
        scope: "openid",
      });
    }
    json({ status: "test-provider" });
  })
  .listen(port, "127.0.0.1");
