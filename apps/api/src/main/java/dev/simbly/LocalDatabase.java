package dev.simbly;

import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.nio.file.Files;
import java.util.concurrent.CountDownLatch;

/** Actual PostgreSQL server, local development only. Persistent data under .runtime. */
public class LocalDatabase {

  public static void main(String[] args) throws Exception {
    var directory = Application.root().resolve(".runtime/postgres");
    Files.createDirectories(directory.getParent());
    var postgres = EmbeddedPostgres.builder()
      .setPort(55432)
      .setDataDirectory(directory)
      .setCleanDataDirectory(false)
      .setServerConfig("listen_addresses", "127.0.0.1")
      .start();
    try (
      var connection = postgres.getPostgresDatabase().getConnection();
      var statement = connection.createStatement()
    ) {
      var rs = statement.executeQuery(
        "SELECT 1 FROM pg_database WHERE datname='simbly'"
      );
      if (!rs.next()) statement.execute("CREATE DATABASE simbly");
    }
    Runtime.getRuntime().addShutdownHook(
      new Thread(() -> {
        try {
          postgres.close();
        } catch (Exception e) {
          System.err.println(e.getMessage());
        }
      })
    );
    System.out.println(
      "Simbly development PostgreSQL: 127.0.0.1:55432/simbly; keep this process running"
    );
    new CountDownLatch(1).await();
  }
}
