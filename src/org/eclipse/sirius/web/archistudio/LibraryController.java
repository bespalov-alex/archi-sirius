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
        db.execute("""
            CREATE TABLE IF NOT EXISTS studio_space_library (id uuid PRIMARY KEY, revision bigint NOT NULL, metadata jsonb NOT NULL);
            CREATE TABLE IF NOT EXISTS studio_space_document (
                root_id uuid NOT NULL REFERENCES studio_space_library(id) ON DELETE CASCADE,
                id text NOT NULL, ordinal integer NOT NULL, metadata jsonb NOT NULL, markdown text,
                PRIMARY KEY(root_id,id)
            );
            CREATE TABLE IF NOT EXISTS studio_space_file (
                root_id uuid NOT NULL REFERENCES studio_space_library(id) ON DELETE CASCADE,
                id text NOT NULL, ordinal integer NOT NULL, metadata jsonb NOT NULL, content bytea NOT NULL,
                PRIMARY KEY(root_id,id)
            );
            """);
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String,String>> libraryError(ResponseStatusException error) {
        return ResponseEntity.status(error.getStatusCode()).body(Map.of("error", error.getReason() == null
            ? Messages.get("invalid.library.request") : error.getReason()));
    }

    record Entry(UUID id, long revision, Map<String,Object> data) {}
    @org.springframework.transaction.annotation.Transactional(readOnly=true,isolation=org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    @GetMapping("/documents/{id}")
    public Entry get(@PathVariable("id") UUID id) {
        return db.query("SELECT revision,metadata FROM studio_space_library WHERE id=?", (r,i)->{
            var data=json.readValue(r.getString(2),BODY);
            if(data.containsKey("documents")){
                data.put("documents",db.query("SELECT metadata, markdown FROM studio_space_document WHERE root_id=? ORDER BY ordinal",(row,n)->{
                    var doc=json.readValue(row.getString(1),BODY);
                    if(row.getString(2)!=null)doc.put("body",row.getString(2));
                    return doc;
                },id));
            }
            if(data.containsKey("attachments")){
                data.put("attachments",db.query("SELECT metadata,content FROM studio_space_file WHERE root_id=? ORDER BY ordinal",(row,n)->{
                    var file=json.readValue(row.getString(1),BODY);
                    file.put("content",java.util.Base64.getEncoder().encodeToString(row.getBytes(2)));
                    return file;
                },id));
            }
            return new Entry(id,r.getLong(1),data);
        },id).stream().findFirst().orElse(new Entry(id,0,Map.of()));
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

    @org.springframework.transaction.annotation.Transactional
    @PutMapping("/documents/{id}")
    public Entry write(@PathVariable("id") UUID id, @RequestBody Entry entry) {
        if (entry.data() == null || entry.revision() < 0) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        var metadata=new java.util.LinkedHashMap<>(entry.data());
        var docs=metadata.get("documents");
        if(docs!=null)metadata.put("documents",java.util.List.of());
        var attachments=metadata.get("attachments");
        if(attachments!=null)metadata.put("attachments",java.util.List.of());
        String body=json.writeValueAsString(metadata);
        int count=entry.revision()==0
            ?db.update("INSERT INTO studio_space_library VALUES (?,1,?::jsonb) ON CONFLICT DO NOTHING",id,body)
            :db.update("UPDATE studio_space_library SET revision=revision+1,metadata=?::jsonb WHERE id=? AND revision=?",body,id,entry.revision());
        if(count==0)throw new ResponseStatusException(HttpStatus.CONFLICT,Messages.get("another.editor.saved.a.newer.revision"));
        db.update("DELETE FROM studio_space_document WHERE root_id=?",id);
        if(docs instanceof java.util.List<?> list){
            int ordinal=0;
            for(var item:list){
                var doc=json.convertValue(item,BODY);
                if(!(doc.get("id") instanceof String key)||key.isBlank())throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
                var markdown=doc.remove("body");
                db.update("INSERT INTO studio_space_document(root_id,id,ordinal,metadata,markdown) VALUES(?,?,?,?::jsonb,?)",
                    id,key,ordinal++,json.writeValueAsString(doc),markdown);
            }
        }
        db.update("DELETE FROM studio_space_file WHERE root_id=?",id);
        if(attachments instanceof java.util.List<?> list){
            int ordinal=0;
            for(var item:list){
                var file=json.convertValue(item,BODY);
                if(!(file.get("id") instanceof String key)||key.isBlank()||!(file.remove("content") instanceof String encoded))
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
                byte[] content;
                try{content=java.util.Base64.getDecoder().decode(encoded);}
                catch(IllegalArgumentException e){throw new ResponseStatusException(HttpStatus.BAD_REQUEST);}
                db.update("INSERT INTO studio_space_file VALUES(?,?,?,?::jsonb,?)",id,key,ordinal++,json.writeValueAsString(file),content);
            }
        }
        return new Entry(id,entry.revision()+1,entry.data());
    }
}
