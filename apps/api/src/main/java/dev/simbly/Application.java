package dev.simbly;

import java.nio.file.Path;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication(
  exclude = org.springframework.boot.autoconfigure.security.servlet.UserDetailsServiceAutoConfiguration.class
)
public class Application {

  public static Path root() {
    String configured = System.getenv("SIMBLY_ROOT");
    if (configured != null) return Path.of(configured).toAbsolutePath();
    Path p = Path.of("").toAbsolutePath();
    while (
        p != null && !p.resolve("packages/engine-reference").toFile().exists()
      )
      p = p.getParent();
    if (p == null) throw new IllegalStateException(
      "Set SIMBLY_ROOT to project directory"
    );
    return p;
  }

  public static void main(String[] args) {
    SpringApplication.run(Application.class, args);
  }
}
