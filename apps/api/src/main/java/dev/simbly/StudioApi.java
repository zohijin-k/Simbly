package dev.simbly;

import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
class StudioApi {

  final StudioService studio;

  StudioApi(StudioService studio) {
    this.studio = studio;
  }

  @GetMapping("/catalog/sources")
  Object sources() {
    return studio.sources();
  }

  @GetMapping("/catalog/search")
  Object search(
    @RequestParam(defaultValue = "") String category,
    @RequestParam(defaultValue = "") String q,
    @RequestParam(defaultValue = "") String manufacturer,
    @RequestParam(defaultValue = "") String specField,
    @RequestParam(defaultValue = "") String specValue,
    @RequestParam(defaultValue = "") String minPrice,
    @RequestParam(defaultValue = "") String maxPrice,
    @RequestParam(defaultValue = "name") String sort,
    @RequestParam(defaultValue = "1") int page,
    @RequestParam(defaultValue = "5") int pageSize,
    @RequestParam(defaultValue = "") String version
  ) {
    return studio.search(
      category,
      q,
      manufacturer,
      specField,
      specValue,
      minPrice,
      maxPrice,
      sort,
      page,
      pageSize,
      version
    );
  }

  @GetMapping("/studio/builds")
  Object builds() {
    return studio.summaries();
  }

  @PatchMapping("/builds/{buildId}")
  Object rename(@PathVariable String buildId, @RequestBody JsonNode body) {
    return studio.rename(buildId, null, body);
  }

  @DeleteMapping("/builds/{buildId}")
  Object archive(@PathVariable String buildId) {
    return studio.archive(buildId, null);
  }

  @PatchMapping("/builds/{buildId}/branches/{branchId}")
  Object renameBranch(
    @PathVariable String buildId,
    @PathVariable String branchId,
    @RequestBody JsonNode body
  ) {
    return studio.rename(buildId, branchId, body);
  }

  @DeleteMapping("/builds/{buildId}/branches/{branchId}")
  Object archiveBranch(
    @PathVariable String buildId,
    @PathVariable String branchId
  ) {
    return studio.archive(buildId, branchId);
  }

  @GetMapping("/comparisons")
  Object compare(
    @RequestParam String baseBuild,
    @RequestParam String base,
    @RequestParam String alternativeBuild,
    @RequestParam String alternative
  ) {
    return studio.compare(baseBuild, base, alternativeBuild, alternative);
  }
}
