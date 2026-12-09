package dev.simbly;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.HttpServletRequest;
import java.util.*;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.core.env.Environment;
import org.springframework.dao.*;
import org.springframework.http.*;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
class Api {

  private final BuildService service;

  Api(BuildService service) {
    this.service = service;
  }

  @Bean
  ApplicationRunner seedFixtures(Environment env) {
    return args -> {
      if (
        !env.matchesProfiles("dev", "test", "staging", "production")
      ) throw new IllegalStateException("Unsupported environment");
      service.seed();
    };
  }

  @GetMapping("/health")
  Map<String, String> health() {
    service.health();
    return Map.of(
      "status",
      "ok",
      "dataClass",
      "fixture",
      "access",
      "local-development-only"
    );
  }

  @GetMapping("/catalog/categories")
  Object categories() {
    return Map.of("items", BuildService.CATEGORIES, "dataClass", "fixture");
  }

  @GetMapping("/catalog")
  JsonNode catalog(
    @RequestParam(defaultValue = "") String category,
    @RequestParam(defaultValue = "") String version,
    @RequestParam(defaultValue = "") String cursor,
    @RequestParam(defaultValue = "25") int limit,
    @RequestParam(defaultValue = "") String q
  ) {
    return service.catalog(category, version, cursor, limit, q);
  }

  @GetMapping("/catalog/{componentId}")
  JsonNode component(@PathVariable String componentId) {
    return service.component(componentId);
  }

  @PostMapping("/evaluations")
  JsonNode evaluate(@RequestBody JsonNode body) {
    return service.evaluate(body);
  }

  @GetMapping("/builds")
  JsonNode builds(
    @RequestParam(defaultValue = "") String cursor,
    @RequestParam(defaultValue = "25") int limit
  ) {
    return service.listBuilds(cursor, limit);
  }

  @PostMapping("/builds")
  ResponseEntity<JsonNode> create(
    @RequestBody JsonNode body,
    @RequestHeader(value = "Idempotency-Key", required = false) String key
  ) {
    var result = service.create(body, key);
    return ResponseEntity.created(
      java.net.URI.create(
        "/api/v1/builds/" + result.path("build").path("id").asText()
      )
    ).body(result);
  }

  @GetMapping("/builds/{buildId}")
  JsonNode get(@PathVariable String buildId) {
    return service.get(buildId);
  }

  @GetMapping("/builds/{buildId}/revisions/{revisionId}")
  JsonNode revision(
    @PathVariable String buildId,
    @PathVariable String revisionId
  ) {
    return service.revision(buildId, revisionId);
  }

  @PostMapping("/builds/{buildId}/revisions")
  ResponseEntity<JsonNode> save(
    @PathVariable String buildId,
    @RequestBody JsonNode body
  ) {
    return ResponseEntity.status(201).body(service.save(buildId, body));
  }

  @PostMapping("/builds/{buildId}/branches")
  ResponseEntity<JsonNode> branch(
    @PathVariable String buildId,
    @RequestBody JsonNode body
  ) {
    return ResponseEntity.status(201).body(service.fork(buildId, body));
  }

  @GetMapping("/builds/{buildId}/diff")
  JsonNode diff(
    @PathVariable String buildId,
    @RequestParam String base,
    @RequestParam String alternative
  ) {
    return service.compare(buildId, base, alternative);
  }
}

@RestControllerAdvice
class Errors {

  @ExceptionHandler(ApiException.class)
  ResponseEntity<?> domain(ApiException e, HttpServletRequest request) {
    return error(e.status, e.code, e.getMessage(), e.path, request);
  }

  @ExceptionHandler(DuplicateKeyException.class)
  ResponseEntity<?> duplicate(Exception e, HttpServletRequest request) {
    return error(
      409,
      "DUPLICATE_RESOURCE",
      "동일한 이름 또는 저장 키가 이미 존재합니다.",
      "request",
      request
    );
  }

  @ExceptionHandler(DataAccessException.class)
  ResponseEntity<?> database(Exception e, HttpServletRequest request) {
    return error(
      503,
      "DATABASE_FAILURE",
      "저장을 완료하지 못했습니다. 초안을 유지하고 다시 시도하세요.",
      "request",
      request
    );
  }

  @ExceptionHandler({
    HttpMessageNotReadableException.class,
    org.springframework.web.method.annotation.MethodArgumentTypeMismatchException.class,
    org.springframework.web.bind.MissingServletRequestParameterException.class,
  })
  ResponseEntity<?> invalid(Exception e, HttpServletRequest request) {
    return error(
      400,
      "INVALID_REQUEST",
      "요청 형식과 필수 입력을 확인하세요.",
      "request",
      request
    );
  }

  @ExceptionHandler(
    org.springframework.web.servlet.resource.NoResourceFoundException.class
  )
  ResponseEntity<?> missing(Exception e, HttpServletRequest request) {
    return error(
      404,
      "NOT_FOUND",
      "경로를 찾을 수 없습니다.",
      "request",
      request
    );
  }

  @ExceptionHandler(
    org.springframework.web.HttpRequestMethodNotSupportedException.class
  )
  ResponseEntity<?> method(Exception e, HttpServletRequest request) {
    return error(
      405,
      "METHOD_NOT_ALLOWED",
      "지원하지 않는 요청 방식입니다.",
      "request",
      request
    );
  }

  @ExceptionHandler(
    org.springframework.web.HttpMediaTypeNotSupportedException.class
  )
  ResponseEntity<?> media(Exception e, HttpServletRequest request) {
    return error(
      415,
      "UNSUPPORTED_MEDIA_TYPE",
      "application/json 요청이 필요합니다.",
      "request",
      request
    );
  }

  @ExceptionHandler(Exception.class)
  ResponseEntity<?> internal(Exception e, HttpServletRequest request) {
    return error(
      500,
      "INTERNAL_ERROR",
      "요청을 처리할 수 없습니다.",
      "request",
      request
    );
  }

  static ResponseEntity<?> error(
    int status,
    String code,
    String message,
    String path,
    HttpServletRequest request
  ) {
    return ResponseEntity.status(status).body(
      Map.of(
        "code",
        code,
        "message",
        message,
        "fieldErrors",
        List.of(Map.of("path", path, "code", code)),
        "requestId",
        Objects.toString(
          request.getAttribute("requestId"),
          UUID.randomUUID().toString()
        ),
        "retryable",
        status >= 500
      )
    );
  }
}
