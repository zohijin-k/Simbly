package dev.simbly;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.annotation.*;
import org.springframework.core.env.Environment;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.csrf.*;

@Configuration
class Security {

  static final java.util.concurrent.atomic.LongAdder authFailures =
    new java.util.concurrent.atomic.LongAdder();

  @Bean
  SecurityFilterChain chain(
    HttpSecurity http,
    OwnerAccess access,
    Environment env,
    ObjectProvider<ClientRegistrationRepository> registrations
  ) throws Exception {
    http.headers(h ->
      h
        .frameOptions(f -> f.deny())
        .contentTypeOptions(c -> {})
        .referrerPolicy(r ->
          r.policy(
            org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy.NO_REFERRER
          )
        )
    );
    http.requestCache(c -> c.disable());
    if (access.enforced) {
      http.csrf(c ->
        c.csrfTokenRepository(new HttpSessionCsrfTokenRepository())
      );
      http.sessionManagement(s -> s.sessionFixation(f -> f.changeSessionId()));
      if (registrations.getIfAvailable() != null) http.oauth2Login(o ->
        o
          .authorizationEndpoint(a -> a.baseUri("/api/v1/auth/authorize"))
          .redirectionEndpoint(r -> r.baseUri("/api/v1/auth/callback/*"))
          .defaultSuccessUrl(
            env.getProperty("simbly.public-url", "http://127.0.0.1:3000") +
              "/#studio",
            true
          )
          .failureHandler((req, res, e) -> {
            authFailures.increment();
            res.sendRedirect(
              env.getProperty("simbly.public-url", "http://127.0.0.1:3000") +
                "/?login=failed#studio"
            );
          })
      );
      http.logout(l ->
        l
          .logoutUrl("/api/v1/auth/logout")
          .invalidateHttpSession(true)
          .deleteCookies("JSESSIONID")
          .logoutSuccessHandler((req, res, a) -> {
            res.setContentType("application/json");
            res.getWriter().write("{\"loggedOut\":true}");
          })
      );
    } else http.csrf(c -> c.disable());
    http.exceptionHandling(e ->
      e
        .authenticationEntryPoint((req, res, ex) ->
          RequestBoundary.error(
            req,
            res,
            401,
            "LOGIN_REQUIRED",
            "로그인이 필요합니다."
          )
        )
        .accessDeniedHandler((req, res, ex) ->
          RequestBoundary.error(
            req,
            res,
            403,
            "ACCESS_DENIED",
            "요청 권한 또는 CSRF 토큰을 확인하세요."
          )
        )
    );
    return http
      .authorizeHttpRequests(a ->
        a
          .requestMatchers("/api/v1/admin/**", "/actuator/**", "/error")
          .denyAll()
          .anyRequest()
          .permitAll()
      )
      .build();
  }
}
