import java.awt.Desktop;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.channels.*;
import java.nio.file.*;
import java.security.SecureRandom;
import java.util.*;
import java.util.concurrent.TimeUnit;
import javax.swing.*;

public class Launcher {
    static final Path home = Path.of(System.getProperty("jpackage.app-path")).getParent();
    static final Path profile = Path.of(System.getenv("LOCALAPPDATA"), "Archi Sirius");
    static final Path database = profile.resolve("spaces-v1-postgres-17");
    static final Path log = profile.resolve("launcher.log");
    static Process server;
    static boolean startedDatabase;

    static Process start(List<String> command, Map<String,String> env) throws Exception {
        ProcessBuilder builder = new ProcessBuilder(command).directory(profile.toFile());
        builder.environment().putAll(env);
        return builder.redirectErrorStream(true).redirectOutput(ProcessBuilder.Redirect.appendTo(log.toFile())).start();
    }
    static void pg(String name, String... args) throws Exception {
        var command = new ArrayList<String>();
        command.add(home.resolve("postgres/bin/" + name + ".exe").toString());
        command.addAll(Arrays.asList(args));
        var process = start(command, Map.of());
        if (process.waitFor() != 0) throw new Exception(name + " failed. See " + log);
    }
    static int port() throws Exception {
        try (var sock = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"))) {
            return sock.getLocalPort();
        }
    }
    static void stop() {
        try {
            if (server != null && server.isAlive()) {
                server.destroy();
                if (!server.waitFor(15, TimeUnit.SECONDS)) server.destroyForcibly().waitFor();
            }
            if (startedDatabase) pg("pg_ctl", "-D", database.toString(), "-m", "fast", "-w", "stop");
        } catch (Exception ex) { ex.printStackTrace(); }
    }
    static URI launch() throws Exception {
        Path password = profile.resolve("db-password");
        if (!Files.exists(password)) {
            if (Files.exists(database)) throw new Exception("Missing database password in " + profile);
            byte[] bytes = new byte[32];
            new SecureRandom().nextBytes(bytes);
            Files.writeString(password, HexFormat.of().formatHex(bytes), StandardOpenOption.CREATE_NEW);
        }
        if (!Files.exists(database)) {
            Path staging = Files.createTempDirectory(profile, "init-");
            pg("initdb", "-D", staging.toString(), "--username=postgres", "--encoding=UTF8", "--locale=C",
               "--auth=scram-sha-256", "--pwfile=" + password);
            Files.move(staging, database);
        }
        Path portFile = profile.resolve("web-port");
        if (!Files.exists(portFile)) Files.writeString(portFile, String.valueOf(port()), StandardOpenOption.CREATE_NEW);
        int web = Integer.parseInt(Files.readString(portFile).trim());
        try (var probe = new ServerSocket(web, 1, InetAddress.getByName("127.0.0.1"))) { /* Require the saved browser origin. */ }
        int db;
        do { db = port(); } while (db == web);
        pg("pg_ctl", "-D", database.toString(), "-l", profile.resolve("postgres.log").toString(),
           "-o", "-h 127.0.0.1 -p " + db, "-w", "start");
        startedDatabase = true;
        server = start(List.of(home.resolve("runtime/bin/java.exe").toString(), "-Xmx2g", "-cp",
            home.resolve("server/BOOT-INF/classes") + ";" + home.resolve("server/BOOT-INF/lib") + "\\*",
            "org.eclipse.sirius.web.SiriusWeb"), Map.of(
            "SERVER_ADDRESS", "127.0.0.1", "SERVER_PORT", String.valueOf(web),
            "SPRING_DATASOURCE_URL", "jdbc:postgresql://127.0.0.1:" + db + "/postgres",
            "SPRING_DATASOURCE_USERNAME", "postgres", "SPRING_DATASOURCE_PASSWORD", Files.readString(password).trim(),
            "MANAGEMENT_HEALTH_ELASTICSEARCH_ENABLED", "false", "SIRIUS_COMPONENTS_CORS_ALLOWEDORIGINPATTERNS", "http://127.0.0.1:*",
            "SPRING_SERVLET_MULTIPART_MAX_FILE_SIZE", "30MB", "SPRING_SERVLET_MULTIPART_MAX_REQUEST_SIZE", "31MB"));
        URI base = URI.create("http://127.0.0.1:" + web);
        for (int i = 0; i < 150 && server.isAlive(); i++) {
            var connection = (HttpURLConnection)base.resolve("/actuator/health").toURL().openConnection(Proxy.NO_PROXY);
            connection.setConnectTimeout(1000);
            connection.setReadTimeout(2000);
            try (var stream = connection.getInputStream()) {
                if (new String(stream.readAllBytes(), StandardCharsets.UTF_8).contains("\"UP\""))
                    return base.resolve("/archistudio/workbench.html");
            } catch (java.io.IOException starting) { /* Backend is still starting. */ }
            finally { connection.disconnect(); }
            Thread.sleep(1000);
        }
        throw new Exception("Sirius Web did not start. See " + log);
    }
    public static void main(String[] args) {
        boolean verify = Arrays.asList(args).contains("--verify");
        int status = 0;
        try {
            Files.createDirectories(profile);
            try (var channel = FileChannel.open(profile.resolve("launcher.lock"), StandardOpenOption.CREATE, StandardOpenOption.WRITE);
                 var lock = channel.tryLock()) {
                if (lock == null) throw new Exception("Archi Sirius is already running.");
                try {
                    URI uri = launch();
                    if (verify) {
                        try (var in = uri.toURL().openConnection(Proxy.NO_PROXY).getInputStream()) {
                            if (!new String(in.readAllBytes(), StandardCharsets.UTF_8).contains("palette")) throw new Exception("Missing workbench");
                        }
                    } else {
                        Desktop.getDesktop().browse(uri);
                        JOptionPane.showMessageDialog(null, "Archi Sirius is running at\n" + uri + "\n\nSave your work before stopping the server.",
                            "Archi Sirius", JOptionPane.INFORMATION_MESSAGE, null);
                    }
                } finally { stop(); }
            }
        } catch (Exception ex) {
            status = 1;
            try { Files.writeString(log, ex + System.lineSeparator(), StandardOpenOption.CREATE, StandardOpenOption.APPEND); } catch (Exception ignored) {}
            if (!verify) JOptionPane.showMessageDialog(null, ex.toString(), "Archi Sirius", JOptionPane.ERROR_MESSAGE);
        }
        System.exit(status);
    }
}
