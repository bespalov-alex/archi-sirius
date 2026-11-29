package org.eclipse.sirius.web.archistudio;

import tools.jackson.core.type.TypeReference;
import org.springframework.http.ResponseEntity;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.json.JsonMapper;

/** Project-owned document collections with optimistic writes. */
@RestController
@RequestMapping("/api/archistudio/library")
public class LibraryController {
    private static final TypeReference<Map<String,Object>> BODY = new TypeReference<>() {};
    private final JdbcTemplate db;
    private final JsonMapper json;
    public LibraryController(JdbcTemplate db, JsonMapper json) {
        this.db = db;
        this.json = json;
        db.execute("CREATE TABLE IF NOT EXISTS studio_project_documents (id uuid PRIMARY KEY, revision bigint NOT NULL, body text NOT NULL)");
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String,String>> libraryError(ResponseStatusException error) {
        return ResponseEntity.status(error.getStatusCode()).body(Map.of("error", error.getReason() == null
            ? Messages.get("invalid.library.request") : error.getReason()));
    }

    record Entry(UUID id, long revision, Map<String,Object> data) {}
    @GetMapping("/documents/{id}")
    public Entry get(@PathVariable("id") UUID id) {
        return db.query("SELECT revision, body FROM studio_project_documents WHERE id=?", (r,i) ->
            new Entry(id, r.getLong(1), json.readValue(r.getString(2), BODY)), id).stream().findFirst().orElse(new Entry(id,0,Map.of()));
    }
    @GetMapping(value="/documents/{project}/figures/{figure}.png", produces="image/png")
    public byte[] figure(@PathVariable("project") UUID project, @PathVariable("figure") UUID figure) {
        Object assets = get(project).data().get("assets");
        if (assets instanceof Map<?,?> map && map.get(figure.toString()) instanceof Map<?,?> asset
                && asset.get("data") instanceof String data && data.startsWith("data:image/png;base64,")) {
            return java.util.Base64.getDecoder().decode(data.substring(22));
        }
        throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    }

    @PutMapping("/documents/{id}")
    public Entry write(@PathVariable("id") UUID id, @RequestBody Entry entry) {
        if (entry.data() == null || entry.revision() < 0) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        String body = json.writeValueAsString(entry.data());
        int count = entry.revision() == 0
            ? db.update("INSERT INTO studio_project_documents VALUES (?,1,?) ON CONFLICT DO NOTHING", id,body)
            : db.update("UPDATE studio_project_documents SET revision=revision+1,body=? WHERE id=? AND revision=?", body,id,entry.revision());
        if (count == 0) throw new ResponseStatusException(HttpStatus.CONFLICT,Messages.get("another.editor.saved.a.newer.revision"));
        return new Entry(id,entry.revision()+1,entry.data());
    }
}
