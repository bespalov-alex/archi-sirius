package org.eclipse.sirius.web.archistudio;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import org.eclipse.sirius.components.core.api.*;
import org.eclipse.sirius.components.emf.services.api.IEMFEditingContext;
import org.eclipse.sirius.web.application.project.dto.*;
import org.eclipse.sirius.web.application.project.services.api.IProjectCreationApplicationService;
import org.eclipse.sirius.web.application.project.services.api.IProjectDeletionApplicationService;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/** The vault uses the same Sirius projects, resources and persistence service as the other editing endpoints. */
@RestController
@RequestMapping("/api/archistudio/vault")
public class VaultController {
    record Project(String id,String name,String description,int models,int documents,Instant modified) {}
    record Properties(String name,String description) {}
    record Save(Instant expected, Properties properties, List<Workbench.Update> updates, LibraryController.Entry documents) {}
    record Snapshot(Project project,List<Workbench.Sheet> sheets,LibraryController.Entry documents) {}

    private final JdbcTemplate db;
    private final Workbench workbench;
    private final LibraryController library;
    private final IEditingContextSearchService contexts;
    private final IEditingContextPersistenceService persistence;
    private final IProjectCreationApplicationService creation;
    private final IProjectDeletionApplicationService deletion;
    private final JsonMapper json;
    private final org.springframework.transaction.support.TransactionTemplate transaction;
    private static final String ROWS = """
        SELECT p.id,p.name,coalesce(m.description,''),p.last_modified_on,
            (SELECT count(*) FROM document d JOIN project_semantic_data s ON s.semantic_data_id=d.semantic_data_id
                WHERE s.project_id=p.id AND s.name='main' AND (d.content::jsonb @> '{"content":[{"eClass":"archistudio:Sheet"}]}'
                OR d.content::jsonb @> '{"content":[{"eClass":"archistudio:ModelCatalog"}]}')) models,
            (SELECT count(*) FROM studio_space_document doc WHERE doc.root_id::text=p.id) documents
        FROM project p LEFT JOIN studio_project_metadata m ON m.project_id=p.id
        """;

    public VaultController(JdbcTemplate db,Workbench workbench,LibraryController library,IEditingContextSearchService contexts,
            IEditingContextPersistenceService persistence,IProjectCreationApplicationService creation,IProjectDeletionApplicationService deletion,JsonMapper json, org.springframework.transaction.PlatformTransactionManager manager) throws IOException {
        this.transaction=new org.springframework.transaction.support.TransactionTemplate(manager);
        this.db=db;this.workbench=workbench;this.library=library;this.contexts=contexts;this.persistence=persistence;
        this.creation=creation;this.deletion=deletion;this.json=json;
        db.execute(new ClassPathResource("archistudio-vault.sql").getContentAsString(StandardCharsets.UTF_8));
    }

    private List<Project> rows(String clause,Object... args) {
        return db.query(ROWS+clause,(r,i)->new Project(r.getString(1),r.getString(2),r.getString(3),
            r.getInt(5),r.getInt(6),r.getTimestamp(4).toInstant()),args);
    }

    @GetMapping public List<Project> list() {return rows(" WHERE NOT coalesce(m.uploading,false) ORDER BY p.last_modified_on DESC,p.id");}

    private Project project(UUID id) {
        return rows(" WHERE p.id=?",id.toString()).stream().findFirst().orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND,Messages.get("project.no.longer.exists")));
    }
    private IEMFEditingContext context(UUID id) {
        var ids=db.queryForList("SELECT semantic_data_id FROM project_semantic_data WHERE project_id=? AND name='main'",UUID.class,id.toString());
        if(ids.size()!=1)throw new ResponseStatusException(HttpStatus.CONFLICT,Messages.get("the.project.has.no.available.main.editing.context"));
        return (IEMFEditingContext)contexts.findById(ids.getFirst().toString()).orElseThrow();
    }
    @GetMapping("/{id}") @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Snapshot load(@PathVariable("id") UUID id) {
        return new Snapshot(project(id),workbench.snapshotProject(context(id)),library.get(id));
    }
    private void check(Properties p) {
        if(p==null||p.name()==null||p.name().isBlank()||p.name().length()>250||p.description()==null||p.description().length()>100000)
            throw new IllegalArgumentException(Messages.get("enter.a.project.name.up.to.250.characters.and.description"));
    }
    private void description(UUID id,String value) {
        db.update("INSERT INTO studio_project_metadata(project_id,description) VALUES (?,?) ON CONFLICT(project_id) DO UPDATE SET description=excluded.description",id.toString(),value);
    }
    @PostMapping @Transactional
    public Map<String,String> create(@RequestBody Properties p) {
        check(p);
        availableName(p.name(),"");
        var result=creation.createProject(new CreateProjectInput(UUID.randomUUID(),p.name().strip(),"archi-sirius",List.of()));
        if(!(result instanceof CreateProjectSuccessPayload success))throw new IllegalArgumentException(Messages.get("could.not.create.the.project"));
        var id=success.project().id();
        description(UUID.fromString(id),p.description());
        return Map.of("id",id);
    }
    @GetMapping("/identity")
    public Map<String,String> identity() {
        return Map.of("id", db.queryForObject("SELECT id::text FROM studio_repository", String.class));
    }

    record Upload(UUID localProject, Properties properties, List<Workbench.Update> updates, LibraryController.Entry documents) {}

    @PostMapping("/upload")
    public Snapshot upload(@RequestBody Upload input) {
        if (input.localProject()==null || input.documents()==null || input.updates()==null)
            throw new IllegalArgumentException(Messages.get("a.complete.local.project.is.required"));
        // Sirius creates the main editing context in its after-commit listener.
        String fingerprint;
        try {
            var hash=java.security.MessageDigest.getInstance("SHA-256");
            fingerprint=HexFormat.of().formatHex(hash.digest(json.writeValueAsBytes(input)));
        } catch(java.security.NoSuchAlgorithmException error){throw new IllegalStateException(error);}
        record Reservation(UUID id,boolean complete) {}
        var reservation=transaction.execute(status->{
            var staged=db.query("SELECT project_id,uploading,upload_digest FROM studio_project_metadata WHERE upload_id=? FOR UPDATE",(row,i)->{
                if(!fingerprint.equals(row.getString(3)))throw new ResponseStatusException(HttpStatus.CONFLICT,
                    Messages.get("a.different.version.of.this.local.project.has.already.been"));
                return new Reservation(UUID.fromString(row.getString(1)),!row.getBoolean(2));
            },input.localProject());
            if(!staged.isEmpty())return staged.getFirst();
            var created=UUID.fromString(create(input.properties()).get("id"));
            db.update("UPDATE studio_project_metadata SET upload_id=?,upload_digest=?,uploading=true WHERE project_id=?",input.localProject(),fingerprint,created.toString());
            return new Reservation(created,false);
        });
        var id=reservation.id();
        if(reservation.complete())return transaction.execute(status->load(id));
        try {
            return transaction.execute(status->{
                if(db.update("UPDATE studio_project_metadata SET uploading=false WHERE project_id=? AND uploading",id.toString())!=1)
                    throw new ResponseStatusException(HttpStatus.CONFLICT,Messages.get("this.project.has.already.been.uploaded"));
                return populate(id,input);
            });
        } catch(RuntimeException error) {
            transaction.executeWithoutResult(status->{
                var rows=db.queryForList("SELECT project_id FROM studio_project_metadata WHERE project_id=? AND uploading FOR UPDATE",String.class,id.toString());
                if(!rows.isEmpty())delete(id,project(id).modified());
            });
            throw error;
        }
    }

    private Snapshot populate(UUID id,Upload input) {
        var updates=new ArrayList<>(input.updates());
        var initial=load(id);
        for (var sheet:initial.sheets()) updates.add(new Workbench.Update(sheet.revision(),sheet,true,null));
        // Document figures have project-qualified URLs. Change only the project segment.
        String oldPath="/documents/"+input.localProject()+"/figures/";
        String newPath="/documents/"+id+"/figures/";
        var data=json.valueToTree(input.documents().data());
        for(var document:data.path("documents")) relocateFigures((ObjectNode)document,oldPath,newPath);
        return save(id,new Save(initial.project().modified(),input.properties(),updates,
            new LibraryController.Entry(id,0,json.convertValue(data,MAP))));
    }

    private void relocateFigures(ObjectNode doc,String from,String to) {
        if(doc.hasNonNull("body"))doc.put("body",doc.get("body").asString().replace(from,to));
        for(var view:doc.path("views"))if(view.hasNonNull("url"))((ObjectNode)view).put("url",view.get("url").asString().replace(from,to));
        for(var citation:doc.path("citations"))if(citation.hasNonNull("body"))((ObjectNode)citation).put("body",citation.get("body").asString().replace(from,to));
        for(var revision:doc.path("revisions"))relocateFigures((ObjectNode)revision,from,to);
    }

    private void availableName(String name,String except) {
        if(Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM project WHERE lower(trim(name))=lower(trim(?)) AND id<>?)",
                Boolean.class,name,except)))throw new ResponseStatusException(HttpStatus.CONFLICT,Messages.get("a.project.with.this.name.already.exists.in.the.database"));
    }

    private void lock(UUID id,Instant expected) {
        var stamps=db.query("SELECT last_modified_on FROM project WHERE id=? FOR UPDATE",(r,i)->r.getTimestamp(1).toInstant(),id.toString());
        if(stamps.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND,Messages.get("project.no.longer.exists"));
        if(!stamps.getFirst().equals(expected))throw new ResponseStatusException(HttpStatus.CONFLICT,Messages.get("the.project.changed.in.the.vault.save.a.file.copy"));
    }
    @PutMapping("/{id}") @Transactional
    public Snapshot save(@PathVariable("id") UUID id,@RequestBody Save input) {
        lock(id,input.expected());
        var old=project(id);
        check(input.properties());
        availableName(input.properties().name(),id.toString());
        var context=context(id);
        var updates=input.updates()==null?List.<Workbench.Update>of():input.updates();
        if(!updates.isEmpty()){
            workbench.applyProjectUpdates(context,updates);
            persistence.persist(new org.eclipse.sirius.components.events.ICause.NoOp(),context);
        }
        var sheets=workbench.snapshotProject(context);
        var docs=library.get(id);
        if(input.documents()!=null) {
            var data=json.valueToTree(input.documents().data());
            var ids=new HashMap<String,String>();
            var byView=new HashMap<String,String>();
            sheets.forEach(s->byView.put(s.id(),s.modelId()));
            for(var u:updates)if(!u.deleted()&&u.sheet().modelId().startsWith("draft:"))ids.put(u.sheet().modelId(),byView.get(u.sheet().id()));
            if(!ids.isEmpty()){
                for(var document:data.path("documents")){
                    var doc=(ObjectNode)document;remapScope(doc,ids);
                    if(doc.hasNonNull("spaceId"))doc.put("spaceId",ids.getOrDefault(doc.path("spaceId").asString(),doc.path("spaceId").asString()));
                }
                if(data.get("rootModel")!=null){String key=data.path("rootModel").asString();((ObjectNode)data).put("rootModel",ids.getOrDefault(key,key));}
                for(var file:data.path("attachments"))if(file instanceof ObjectNode f && f.hasNonNull("spaceId")){
                    String key=f.path("spaceId").asString();f.put("spaceId",ids.getOrDefault(key,key));
                }
                for(var field:List.of("parents","assessments","owners"))if(data.get(field) instanceof ObjectNode entries){
                    var next=json.createObjectNode();
                    entries.properties().forEach(e->{
                        var value=e.getValue();
                        if(field.equals("owners") && value.isString())next.put(e.getKey(),ids.getOrDefault(value.asString(),value.asString()));
                        else if(field.equals("parents") && value.isString())next.put(ids.getOrDefault(e.getKey(),e.getKey()),ids.getOrDefault(value.asString(),value.asString()));
                        else next.set(ids.getOrDefault(e.getKey(),e.getKey()),value);
                    });
                    ((ObjectNode)data).set(field,next);
                }
            }
            docs=library.write(id,new LibraryController.Entry(id,input.documents().revision(),json.convertValue(data,MAP)));
        }
        if(!updates.isEmpty()||input.documents()!=null)SpaceIndex.replace(db,json,id,sheets,docs.data());
        var p=input.properties();
        if(!old.description().equals(p.description()))description(id,p.description());
        if(!updates.isEmpty()||input.documents()!=null||!old.name().equals(p.name().strip())||!old.description().equals(p.description()))
            db.update("UPDATE project SET name=?,last_modified_on=greatest(clock_timestamp(),last_modified_on+interval '1 microsecond') WHERE id=?",p.name().strip(),id.toString());
        return new Snapshot(project(id),sheets,docs);
    }
    private static final tools.jackson.core.type.TypeReference<Map<String,Object>> MAP=new tools.jackson.core.type.TypeReference<>() {};
    private String mapped(String key,Map<String,String> ids) {
        int i=key.indexOf('/');
        return i<0?key:ids.getOrDefault(key.substring(0,i),key.substring(0,i))+key.substring(i);
    }
    private void remapScope(ObjectNode doc,Map<String,String> ids) {
        if(doc.get("decisions") instanceof ObjectNode decisions){
            var next=json.createObjectNode();
            decisions.properties().forEach(e->next.set(mapped(e.getKey(),ids),e.getValue()));
            doc.set("decisions",next);
        }
        if(doc.has("scopeObjects")){
            var next=json.createArrayNode();
            for(var k:doc.path("scopeObjects"))next.add(mapped(k.asString(),ids));
            doc.set("scopeObjects",next);
        }
        for(var revision:doc.path("revisions"))remapScope((ObjectNode)revision,ids);
    }

    @DeleteMapping("/{id}") @Transactional
    public Map<String,Boolean> delete(@PathVariable("id") UUID id,@RequestParam("expected") Instant expected) {
        lock(id,expected);
        db.update("DELETE FROM studio_space_library WHERE id=?",id);
        var result=deletion.deleteProject(new DeleteProjectInput(UUID.randomUUID(),id.toString()));
        if(result instanceof ErrorPayload)throw new IllegalArgumentException(Messages.get("could.not.delete.the.project"));
        return Map.of("deleted",true);
    }
    @ExceptionHandler(org.springframework.dao.DuplicateKeyException.class)
    public ResponseEntity<?> duplicate(){return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error",Messages.get("this.project.or.name.already.exists.in.the.database")));}
    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<?> invalid(IllegalArgumentException error){return ResponseEntity.badRequest().body(Map.of("error",error.getMessage()));}
    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<?> conflict(ResponseStatusException error){return ResponseEntity.status(error.getStatusCode()).body(Map.of("error",error.getReason()));}
}
