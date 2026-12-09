package dev.simbly;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.*;
import org.springframework.core.env.Environment;
import org.springframework.security.oauth2.client.registration.*;
import org.springframework.security.oauth2.core.AuthorizationGrantType;

@Configuration
@ConditionalOnProperty(name = "simbly.oidc.enabled", havingValue = "true")
class OidcConfiguration {

  @Bean
  ClientRegistrationRepository registrations(Environment env) {
    String issuer = env.getRequiredProperty("simbly.oidc.issuer"),
      base = env.getRequiredProperty("simbly.public-url");
    if (
      !env.matchesProfiles("test") &&
      (!issuer.startsWith("https://") || !base.startsWith("https://"))
    ) throw new IllegalStateException(
      "OIDC issuer and public URL must use HTTPS"
    );
    var registration = ClientRegistrations.fromIssuerLocation(issuer)
      .registrationId("simbly")
      .clientId(env.getRequiredProperty("simbly.oidc.client-id"))
      .clientSecret(env.getRequiredProperty("simbly.oidc.client-secret"))
      .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
      .scope("openid")
      .redirectUri(base + "/api/v1/auth/callback/simbly")
      .clientName("계정으로 계속")
      .build();
    return new InMemoryClientRegistrationRepository(registration);
  }
}
