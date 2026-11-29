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

Publish the service through the team's HTTPS reverse proxy with authentication and support for WebSockets and long-lived HTTP requests. Signed-in users share the workspace. Organization and catalog selectors filter records within it. For groups requiring access isolation, use separate deployments and databases. Open **Vault → Browse projects…** to see saved project metadata, model and document counts, and the time of the last committed change. Each project save checks the version seen by the editor and commits its metadata, models and documents in one transaction. Use **Vault → Reload from Vault** to read a newer snapshot. The independent systems catalog uses its own revision.

A project copied offline retains the original project ID and the base fingerprints for views and documents. When a copy returns, unchanged views keep newer server edits. Independent view changes can be brought back together. Concurrent edits to the same view or document collection require review. Save the file and reopen it as a separate project to compare. Catalog records remain in their owning installation. Linked model elements and issued documents carry the data required for offline reading.
