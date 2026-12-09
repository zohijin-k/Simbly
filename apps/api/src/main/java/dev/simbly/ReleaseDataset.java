package dev.simbly;

import com.fasterxml.jackson.databind.*;
import java.nio.file.*;

/** A missing, pending or changed publication fails closed before import. */
class ReleaseDataset {

  static JsonNode load(ObjectMapper json) throws Exception {
    Path root = Application.root().resolve("datasets/production");
    var manifest = json.readTree(
      Files.readString(root.resolve("current.json"))
    );
    if (
      !"Published".equals(manifest.path("status").asText()) ||
      !manifest.path("publicRedistributionApproved").asBoolean() ||
      !manifest.path("coreConfigurationVerified").asBoolean()
    ) throw new IllegalStateException(
      "Production dataset publication is blocked"
    );
    String file = manifest.path("file").asText();
    if (
      !file.matches("catalog-[a-zA-Z0-9.-]+\\.json")
    ) throw new IllegalStateException("Invalid published file");
    byte[] bytes = Files.readAllBytes(root.resolve(file));
    String hash = java.util.HexFormat.of().formatHex(
      java.security.MessageDigest.getInstance("SHA-256").digest(bytes)
    );
    if (
      !hash.equals(manifest.path("sha256").asText())
    ) throw new IllegalStateException("Published checksum mismatch");
    var dataset = json.readTree(bytes);
    if (
      !dataset.path("dataClass").asText().equals("real") ||
      dataset.path("components").isEmpty() ||
      !manifest
        .path("version")
        .asText()
        .equals(dataset.path("datasetVersion").asText())
    ) throw new IllegalStateException("Invalid production catalog");
    for (var c : dataset.path("components"))
      if (c.path("isFixture").asBoolean(true)) throw new IllegalStateException(
        "Fixture rejected"
      );
    return dataset;
  }
}
