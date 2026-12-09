package dev.simbly;

import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;

/** Migration and seed use the same Flyway/service transaction as normal startup. */
public class DatabaseCommand {

  public static void main(String[] args) {
    try (
      var context = new SpringApplicationBuilder(Application.class)
        .web(WebApplicationType.SERVLET)
        .run("--server.port=0")
    ) {
      System.out.println("Migrations and idempotent fixture seed completed");
    }
  }
}
