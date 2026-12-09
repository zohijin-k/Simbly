package dev.simbly;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.web.bind.annotation.*;

/** Geometry analysis is an append-only evaluation of an authoritative snapshot. */
@RestController
@RequestMapping("/api/v1")
class GeometryApi {

  private final BuildService builds;
  private final EnginePort engine;
  private final ObjectMapper json;

  GeometryApi(BuildService builds, EnginePort engine, ObjectMapper json) {
    this.builds = builds;
    this.engine = engine;
    this.json = json;
  }

  @PostMapping("/geometry-evaluations")
  JsonNode draft(@RequestBody JsonNode body) {
    BuildService.fields(body, "components", "parameters", "geometryVersion");
    var request = json.createObjectNode().put("operation", "geometry");
    request.set("snapshot", builds.snapshot(body.get("components")));
    if (body.has("parameters")) request.set(
      "parameters",
      body.get("parameters")
    );
    if (body.has("geometryVersion")) request.set(
      "geometryVersion",
      body.get("geometryVersion")
    );
    return engine.run(request);
  }

  @PostMapping("/builds/{buildId}/revisions/{revisionId}/geometry")
  JsonNode revision(
    @PathVariable String buildId,
    @PathVariable String revisionId,
    @RequestBody JsonNode body
  ) {
    BuildService.fields(body, "parameters", "geometryVersion");
    var revision = builds.revision(buildId, revisionId);
    var request = json
      .createObjectNode()
      .put("operation", "geometry")
      .put("buildRevisionId", revisionId);
    request.set("snapshot", revision.path("snapshot"));
    if (body.has("parameters")) request.set(
      "parameters",
      body.get("parameters")
    );
    if (body.has("geometryVersion")) request.set(
      "geometryVersion",
      body.get("geometryVersion")
    );
    return engine.run(request);
  }
}
