# Shared web installation

The macOS app starts Sirius Web and PostgreSQL on loopback. The browser workbench can also run against a shared host. The front end, server extension and document exporters are identical in both installations.

```mermaid
flowchart LR
    Mac[Desktop WebKit] --> Local[Bundled Sirius Web]
    Local --> LocalDB[(Local PostgreSQL)]
    Mac <-->|Import or save project| File[Project manifest and folders]
    File <-->|Import or synchronize| Browser[Team browsers]
    Browser --> Proxy[HTTPS and team sign-in]
    Proxy --> Server[Shared Sirius Web]
    Server --> SharedDB[(Team PostgreSQL)]
    Browser --> Docs[DOCX and PDF]
```

Download the **compiled-sirius-server** artifact from the same successful Actions run as the desktop app. Extract the ZIP and its server.tgz to obtain the server directory. Use Java 21 and a PostgreSQL database owned by the application account. Supply the deployment's database connection and start the server from the extracted directory.

```sh
export SPRING_DATASOURCE_URL=jdbc:postgresql://db.example.internal/archisirius
export SPRING_DATASOURCE_USERNAME=archisirius
# Provide SPRING_DATASOURCE_PASSWORD through the deployment secret store.
export SERVER_ADDRESS=127.0.0.1
export SERVER_PORT=8080
java -cp 'BOOT-INF/classes:BOOT-INF/lib/*' org.eclipse.sirius.web.SiriusWeb
```

Publish the service through the team's HTTPS reverse proxy with authentication and support for WebSockets and long-lived HTTP requests. Signed-in users share the workspace. Organization and catalog selectors filter records within it. For groups requiring access isolation, use separate deployments and databases. Open **Project → Database → Browse projects…** to see saved names, descriptions, counts and modification times. A database push checks the last version read and commits the project changes together. Clients retain the working folder after a conflict or network failure. The systems catalog uses its own revision.

For a desktop client connecting to another server, set **Project → Database → Connection…** to the HTTPS base URL. The server administrator can set `ARCHISTUDIO_REPOSITORY_ALLOWED_ORIGINS` to a comma-separated list of trusted web origins (Spring origin patterns such as `http://127.0.0.1:[*]` cover the desktop's changing loopback port). Use the same-origin web deployment when the reverse proxy requires session-cookie authentication. Keep the database behind the application API. [Storage and synchronization architecture](project-storage.md)
