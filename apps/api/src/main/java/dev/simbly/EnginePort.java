package dev.simbly;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.time.Instant;
import java.util.concurrent.*;
import org.springframework.stereotype.Component;

@Component
public class EnginePort {

  static final java.util.concurrent.atomic.LongAdder runs =
      new java.util.concurrent.atomic.LongAdder(),
    timeouts = new java.util.concurrent.atomic.LongAdder(),
    duration = new java.util.concurrent.atomic.LongAdder(),
    rejected = new java.util.concurrent.atomic.LongAdder();

  static final java.util.concurrent.atomic.LongAdder optimizationNanos =
      new java.util.concurrent.atomic.LongAdder(),
    optimizationTimeouts = new java.util.concurrent.atomic.LongAdder();

  static java.util.Map<String, Long> metrics() {
    return java.util.Map.of(
      "runs",
      runs.sum(),
      "timeouts",
      timeouts.sum(),
      "durationNanos",
      duration.sum(),
      "rejected",
      rejected.sum(),
      "optimizationNanos",
      optimizationNanos.sum(),
      "optimizationTimeouts",
      optimizationTimeouts.sum()
    );
  }

  private final ObjectMapper mapper;
  private final Semaphore permits = new Semaphore(2);

  EnginePort(ObjectMapper mapper) {
    this.mapper = mapper.copy();
    // Internal reports contain long canonical reproduction strings. API input constraints remain separate.
    this.mapper
      .getFactory()
      .setStreamReadConstraints(
        com.fasterxml.jackson.core.StreamReadConstraints.builder()
          .maxNestingDepth(128)
          .maxStringLength(2097152)
          .maxNumberLength(128)
          .build()
      );
  }

  public JsonNode evaluate(JsonNode snapshot) {
    return run(
      mapper
        .createObjectNode()
        .put("operation", "evaluate")
        .put("evaluatedAt", Instant.now().toString())
        .set("snapshot", snapshot)
    );
  }

  public JsonNode diff(JsonNode before, JsonNode after) {
    var request = mapper
      .createObjectNode()
      .put("operation", "diff")
      .put("evaluatedAt", Instant.now().toString());
    request.set("snapshot", before);
    request.set("after", after);
    return run(request);
  }

  private static class SearchRun {

    volatile boolean cancelled;
    volatile java.nio.file.Path cancelPath;
  }

  private final ConcurrentMap<String, SearchRun> searches =
    new ConcurrentHashMap<>();

  public JsonNode optimize(String searchId, JsonNode problem) {
    BuildService.id(searchId);
    var run = new SearchRun();
    if (searches.putIfAbsent(searchId, run) != null) throw new ApiException(
      409,
      "SEARCH_EXISTS",
      "이미 실행 중인 탐색입니다."
    );
    try {
      run.cancelPath = java.nio.file.Files.createTempFile(
        "simbly-cancel-",
        ".flag"
      );
      java.nio.file.Files.deleteIfExists(run.cancelPath);
      var request = mapper
        .createObjectNode()
        .put("operation", "optimize")
        .put("cancellationFile", run.cancelPath.toString());
      request.set("problem", problem);
      return run(request, run);
    } catch (java.io.IOException e) {
      throw new ApiException(
        503,
        "ENGINE_UNAVAILABLE",
        "취소 제어를 준비할 수 없습니다."
      );
    } finally {
      searches.remove(searchId, run);
      if (run.cancelPath != null) try {
        java.nio.file.Files.deleteIfExists(run.cancelPath);
      } catch (java.io.IOException ignored) {}
    }
  }

  public boolean cancel(String searchId) {
    BuildService.id(searchId);
    var run = searches.get(searchId);
    if (run == null) return false;
    run.cancelled = true;
    if (run.cancelPath != null) try {
      java.nio.file.Files.writeString(run.cancelPath, "cancelled");
    } catch (java.io.IOException e) {
      throw new ApiException(503, "CANCEL_FAILED", "탐색 취소에 실패했습니다.");
    }
    return true;
  }

  JsonNode run(JsonNode request) {
    return run(request, null);
  }

  private JsonNode run(JsonNode request, SearchRun search) {
    long started = System.nanoTime();
    runs.increment();
    boolean acquired = false;
    Process process = null;
    try {
      acquired = permits.tryAcquire(2, TimeUnit.SECONDS);
      if (!acquired) {
        rejected.increment();
        throw new ApiException(
          503,
          "ENGINE_BUSY",
          "평가 요청이 많습니다. 다시 시도하세요."
        );
      }
      process = new ProcessBuilder(
        "node",
        Application.root()
          .resolve("packages/engine-reference/dist/engine-reference/src/cli.js")
          .toString()
      )
        .directory(Application.root().toFile())
        .start();
      final Process p = process;
      var stdout = CompletableFuture.supplyAsync(() ->
        readBounded(p.getInputStream())
      );
      var stderr = CompletableFuture.supplyAsync(() ->
        readBounded(p.getErrorStream())
      );
      if (search != null && search.cancelled) (
        (com.fasterxml.jackson.databind.node.ObjectNode) request
      ).put("cancelled", true);
      try (var input = process.getOutputStream()) {
        input.write(mapper.writeValueAsBytes(request));
      }
      // The CLI polls a temporary cancellation marker during cooperative search yields.
      if (!process.waitFor(8, TimeUnit.SECONDS)) {
        timeouts.increment();
        throw new ApiException(
          503,
          "ENGINE_TIMEOUT",
          "평가 시간이 초과되었습니다."
        );
      }
      byte[] result = stdout.get(1, TimeUnit.SECONDS);
      stderr.get(1, TimeUnit.SECONDS);
      if (process.exitValue() != 0) throw new ApiException(
        422,
        "INVALID_ENGINE_INPUT",
        "사양 또는 입력 계약이 유효하지 않습니다."
      );
      var parsed = mapper.readTree(result);
      if (
        search != null && "Timeout".equals(parsed.path("status").asText())
      ) optimizationTimeouts.increment();
      return parsed;
    } catch (ApiException e) {
      throw e;
    } catch (Exception e) {
      org.slf4j.LoggerFactory.getLogger(EnginePort.class).warn(
        "{\"event\":\"engine_failure\",\"type\":\"{}\",\"cause\":\"{}\"}",
        e.getClass().getSimpleName(),
        e.getCause() == null ? "none" : e.getCause().getClass().getSimpleName()
      );
      throw new ApiException(
        503,
        "ENGINE_UNAVAILABLE",
        "평가 엔진을 실행할 수 없습니다."
      );
    } finally {
      if (process != null) process.destroyForcibly();
      if (acquired) permits.release();
      duration.add(System.nanoTime() - started);
      if (search != null) optimizationNanos.add(System.nanoTime() - started);
    }
  }

  private static byte[] readBounded(java.io.InputStream input) {
    try {
      byte[] bytes = input.readNBytes(2097153);
      if (bytes.length > 2097152) throw new IOException("Output too large");
      return bytes;
    } catch (IOException e) {
      throw new CompletionException(e);
    }
  }
}
