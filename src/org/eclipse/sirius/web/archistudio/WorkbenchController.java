package org.eclipse.sirius.web.archistudio;

import java.io.IOException;
import java.time.Duration;
import java.util.Map;
import java.util.List;
import java.util.UUID;
import org.eclipse.sirius.components.core.api.ErrorPayload;
import org.eclipse.sirius.components.graphql.api.IEditingContextDispatcher;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import reactor.core.publisher.Mono;
import tools.jackson.databind.json.JsonMapper;

@Controller
public class WorkbenchController {
    private final IEditingContextDispatcher dispatcher;
    private final JsonMapper json;

    private final RelationshipRules rules;
    private final Workbench workbench;
    private final org.eclipse.sirius.web.application.editingcontext.services.api.IEditingDomainFactory domains;

    public WorkbenchController(IEditingContextDispatcher dispatcher, JsonMapper json, RelationshipRules rules, Workbench workbench, org.eclipse.sirius.web.application.editingcontext.services.api.IEditingDomainFactory domains) {
        this.workbench=workbench;this.domains=domains;
        this.dispatcher = dispatcher;
        this.json = json;
        this.rules = rules;
    }

    @GetMapping({"/", "/studio"})
    public String studio() { return "redirect:/archistudio/workbench.html"; }

    @GetMapping("/api/archistudio/catalog")
    @ResponseBody
    public Map<String, Object> catalog() { return catalog(rules); }

    static Map<String,Object> catalog(RelationshipRules rules) {
        return Map.of("groups", Notation.GROUPS, "archimateLinks", Notation.ARCHIMATE_LINKS, "bpmnLinks", Notation.BPMN_LINKS,
            "sequenceLinks", Notation.SEQUENCE_LINKS, "defaultVersion", Notation.DEFAULT_VERSION,
            "profiles", Notation.PROFILES, "mergedTypes", Notation.MERGED_TYPES,
            "pathStructure", Notation.PATH_STRUCTURE, "matrix", rules.matrix, "versionRows", Map.of(Notation.VERSION_4, rules.fourRows));
    }

    @PostMapping("/api/archistudio/archive/pack")
    @ResponseBody
    public List<ModelArchive> pack(@RequestBody List<Workbench.Sheet> sheets) {
        return ModelArchive.pack(sheets, json);
    }

    @PostMapping("/api/archistudio/archive/unpack")
    @ResponseBody
    public List<Workbench.Sheet> unpack(@RequestBody List<ModelArchive> models) {
        try {
            return ModelArchive.unpack(models, json);
        } catch (IllegalArgumentException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, e.getMessage());
        }
    }

    record ArchiveFile(String format, int version, List<ModelArchive> models) {}

    @GetMapping("/api/archistudio/{context}/sheets")
    @ResponseBody
    public ResponseEntity<?> sheets(@PathVariable("context") UUID context) {
        return dispatch(context, new Workbench.Input(UUID.randomUUID(), "list", null, null, null, null, null), false);
    }

    @PostMapping("/api/archistudio/{context}/sheets")
    @ResponseBody
    public ResponseEntity<?> create(@PathVariable("context") UUID context, @RequestBody Map<String, String> data) {
        return dispatch(context, new Workbench.Input(UUID.randomUUID(), "new", data.get("model"), null, null, null, data.get("name")), true);
    }

    @PostMapping("/api/archistudio/{context}/commit")
    @ResponseBody
    public ResponseEntity<?> commit(@PathVariable("context") UUID context, @RequestBody Commit request) {
        return dispatch(context, new Workbench.Input(UUID.randomUUID(), "commit", request.active(), null, null, null, null, request.updates()), true);
    }

    record Commit(String active, java.util.List<Workbench.Update> updates) {}

    @PutMapping("/api/archistudio/{context}/sheets/{sheet}")
    @ResponseBody
    public ResponseEntity<?> save(@PathVariable("context") UUID context, @PathVariable("sheet") String sheet,
                                  @RequestBody Workbench.Update update) {
        return dispatch(context, new Workbench.Input(UUID.randomUUID(), "save", sheet, update, null, null, null), true);
    }

    @PostMapping("/api/archistudio/{context}/import")
    @ResponseBody
    public ResponseEntity<?> upload(@PathVariable("context") UUID context, @RequestParam("file") MultipartFile file,
                                    @RequestParam("format") String format) throws IOException {
        return importFile(context,file,format);
    }

    @PostMapping("/api/archistudio/archive/preview") @ResponseBody
    public ResponseEntity<?> preview(@RequestParam("file") MultipartFile file,@RequestParam("format") String format) throws IOException {
        return importFile(null,file,format);
    }

    private ResponseEntity<?> importFile(UUID context,MultipartFile file,String format) throws IOException {
        if (file.isEmpty() || file.getSize() > 30 * 1024 * 1024) {
            return ResponseEntity.badRequest().body(Map.of("error", Messages.get("choose.a.non.empty.file.no.larger.than.30.mb")));
        }
        var name = file.getOriginalFilename();
        if (name == null || name.isBlank()) name = "Imported model";
        if ("xml".equals(format) || "drawio".equals(format)) {
            return parsed(context,new Workbench.Input(UUID.randomUUID(),format,null,null,null,file.getBytes(),name));
        }
        if ("model".equals(format)) {
            Workbench.ModelFile model;
            try (var stream = file.getInputStream()) {
                var tree = json.readTree(stream);
                if(tree.path("version").asInt()!=1 || !"archi-sirius-model".equals(tree.path("format").asString()))
                    throw new IllegalArgumentException(Messages.get("invalid.project.manifest"));
                var archive=json.treeToValue(tree,ArchiveFile.class);
                model=new Workbench.ModelFile("archi-sirius",1,ModelArchive.unpack(archive.models(),json));
            } catch (tools.jackson.core.JacksonException | IllegalArgumentException exception) {
                return ResponseEntity.badRequest().body(Map.of("error", Messages.get("the.selected.file.is.not.a.valid.archi.sirius.model")));
            }
            return parsed(context,new Workbench.Input(UUID.randomUUID(),"open",null,null,model,null,name));
        }
        return ResponseEntity.badRequest().body(Map.of("error", Messages.get("unknown.file.format")));
    }

    private ResponseEntity<?> parsed(UUID context, Workbench.Input input) throws IOException {
        if(context!=null)return dispatch(context,input,true);
        var id=UUID.randomUUID().toString();
        var temporary=new org.eclipse.sirius.web.application.editingcontext.EditingContext(id,domains.createEditingDomain(id),new java.util.HashMap<>(),new java.util.ArrayList<>());
        temporary.getDomain().getResourceSet().getPackageRegistry().put(Model.URI,Model.PACKAGE);
        try{return ResponseEntity.ok(workbench.preview(temporary,input));}
        catch(IllegalArgumentException | org.xml.sax.SAXException | javax.xml.parsers.ParserConfigurationException e){
            return ResponseEntity.badRequest().body(Map.of("error",Messages.get("could.not.import.model.0", e.getMessage())));
        }
    }

    private ResponseEntity<?> dispatch(UUID context, Workbench.Input input, boolean mutation) {
        var result = (mutation ? dispatcher.dispatchMutation(context.toString(), input)
            : dispatcher.dispatchQuery(context.toString(), input))
            .switchIfEmpty(Mono.error(new ResponseStatusException(HttpStatus.NOT_FOUND)))
            .block(Duration.ofSeconds(30));
        if (result instanceof ErrorPayload error) {
            return ResponseEntity.badRequest().body(Map.of("error", error.messages().getFirst().body()));
        }
        return ResponseEntity.ok(result);
    }
}
