package dev.simbly;

import com.fasterxml.jackson.core.*;
import org.springframework.boot.autoconfigure.jackson.Jackson2ObjectMapperBuilderCustomizer;
import org.springframework.context.annotation.*;

@Configuration
class JsonLimits {

  @Bean
  Jackson2ObjectMapperBuilderCustomizer jsonConstraints() {
    return builder ->
      builder.postConfigurer(mapper -> {
        mapper
          .getFactory()
          .setStreamReadConstraints(
            StreamReadConstraints.builder()
              .maxNestingDepth(48)
              .maxStringLength(32768)
              .maxNumberLength(128)
              .build()
          );
        mapper
          .getFactory()
          .enable(JsonParser.Feature.STRICT_DUPLICATE_DETECTION);
      });
  }
}
