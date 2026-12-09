package dev.simbly;

import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.*;
import java.net.URI;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/** Bounded input before parsing, bounded rate state; never log URL/query/body/token. */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
class RequestBoundary extends OncePerRequestFilter {

  final boolean local, enforced;
  final String publicOrigin;
  final int maxRequests;
  final ConcurrentMap<String, Window> windows = new ConcurrentHashMap<>();
  static final LongAdder requests = new LongAdder(),
    errors = new LongAdder(),
    nanos = new LongAdder(),
    limited = new LongAdder();
  static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(
    RequestBoundary.class
  );

  static class Window {

    long minute;
    int count;

    Window(long minute) {
      this.minute = minute;
    }

    synchronized boolean allow(long now, int max) {
      if (minute != now) {
        minute = now;
        count = 0;
      }
      return ++count <= max;
    }
  }

  RequestBoundary(Environment env, OwnerAccess access) {
    local = env.matchesProfiles("dev", "test");
    enforced = access.enforced;
    publicOrigin = env.getProperty(
      "simbly.public-url",
      "http://127.0.0.1:3000"
    );
    maxRequests = env.getProperty(
      "simbly.rate.requests-per-minute",
      Integer.class,
      240
    );
  }

  static void error(
    HttpServletRequest req,
    HttpServletResponse res,
    int status,
    String code,
    String message
  ) throws IOException {
    res.setStatus(status);
    res.setContentType("application/json");
    res
      .getWriter()
      .write(
        "{\"code\":\"" +
          code +
          "\",\"message\":\"" +
          message +
          "\",\"fieldErrors\":[],\"requestId\":\"" +
          req.getAttribute("requestId") +
          "\",\"retryable\":" +
          (status >= 500 || status == 429) +
          "}"
      );
  }

  protected void doFilterInternal(
    HttpServletRequest request,
    HttpServletResponse response,
    FilterChain chain
  ) throws ServletException, IOException {
    long started = System.nanoTime();
    String id = UUID.randomUUID().toString();
    request.setAttribute("requestId", id);
    org.slf4j.MDC.put("requestId", id);
    response.setHeader("X-Request-ID", id);
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "no-referrer");
    requests.increment();
    try {
      String origin = request.getHeader("Origin");
      boolean badOrigin = false;
      if (origin != null) try {
        var uri = URI.create(origin);
        badOrigin = local
          ? !Set.of("127.0.0.1", "localhost", "[::1]").contains(uri.getHost())
          : !origin.equals(publicOrigin);
      } catch (Exception e) {
        badOrigin = true;
      }
      boolean loopback = Set.of("127.0.0.1", "0:0:0:0:0:0:0:1", "::1").contains(
        request.getRemoteAddr()
      );
      if ((local && !loopback) || badOrigin) {
        error(
          request,
          response,
          403,
          local && !enforced ? "LOCAL_ACCESS_ONLY" : "ORIGIN_DENIED",
          "허용되지 않은 요청 출처입니다."
        );
        return;
      }
      if (enforced) {
        long minute = System.currentTimeMillis() / 60000;
        if (windows.size() > 4096) windows
          .entrySet()
          .removeIf(e -> e.getValue().minute < minute);
        String key = request.getRemoteAddr();
        if (windows.size() >= 8192 && !windows.containsKey(key)) {
          response.setHeader("Retry-After", "60");
          error(
            request,
            response,
            429,
            "RATE_LIMIT",
            "잠시 후 다시 시도하세요."
          );
          return;
        }
        if (
          !windows
            .computeIfAbsent(key, k -> new Window(minute))
            .allow(minute, maxRequests)
        ) {
          limited.increment();
          response.setHeader("Retry-After", "60");
          error(
            request,
            response,
            429,
            "RATE_LIMIT",
            "요청이 많습니다. 잠시 후 다시 시도하세요."
          );
          return;
        }
      }
      if (request.getContentLengthLong() > 262144) {
        error(
          request,
          response,
          413,
          "BODY_TOO_LARGE",
          "요청은 256 KiB 이하여야 합니다."
        );
        return;
      }
      byte[] body = request.getInputStream().readNBytes(262145);
      if (body.length > 262144) {
        error(
          request,
          response,
          413,
          "BODY_TOO_LARGE",
          "요청은 256 KiB 이하여야 합니다."
        );
        return;
      }
      chain.doFilter(
        new HttpServletRequestWrapper(request) {
          public ServletInputStream getInputStream() {
            var input = new ByteArrayInputStream(body);
            return new ServletInputStream() {
              public int read() {
                return input.read();
              }

              public int read(byte[] b, int o, int n) {
                return input.read(b, o, n);
              }

              public boolean isFinished() {
                return input.available() == 0;
              }

              public boolean isReady() {
                return true;
              }

              public void setReadListener(ReadListener l) {
                throw new UnsupportedOperationException();
              }
            };
          }

          public BufferedReader getReader() {
            return new BufferedReader(
              new InputStreamReader(
                getInputStream(),
                java.nio.charset.StandardCharsets.UTF_8
              )
            );
          }
        },
        response
      );
    } finally {
      long elapsed = System.nanoTime() - started;
      org.slf4j.MDC.remove("requestId");
      nanos.add(elapsed);
      if (response.getStatus() >= 500) errors.increment();
      log.info(
        "{\"event\":\"http\",\"requestId\":\"{}\",\"method\":\"{}\",\"status\":{},\"durationMs\":{}}",
        id,
        Set.of(
          "GET",
          "POST",
          "PATCH",
          "DELETE",
          "PUT",
          "OPTIONS",
          "HEAD"
        ).contains(request.getMethod())
          ? request.getMethod()
          : "OTHER",
        response.getStatus(),
        elapsed / 1_000_000.0
      );
    }
  }
}
