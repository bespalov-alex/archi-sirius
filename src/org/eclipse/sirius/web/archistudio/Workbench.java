package org.eclipse.sirius.web.archistudio;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.*;
import javax.xml.parsers.ParserConfigurationException;
import org.eclipse.emf.ecore.EObject;
import org.eclipse.emf.ecore.resource.Resource;
import org.eclipse.sirius.components.collaborative.api.*;
import org.eclipse.sirius.components.core.api.*;
import org.eclipse.sirius.components.diagrams.Diagram;
import org.eclipse.sirius.components.emf.ResourceMetadataAdapter;
import org.eclipse.sirius.components.emf.services.IDAdapter;
import org.eclipse.sirius.components.emf.services.JSONResourceFactory;
import org.eclipse.sirius.components.emf.services.api.IEMFEditingContext;
import org.eclipse.sirius.web.domain.boundedcontexts.representationdata.services.api.IRepresentationMetadataSearchService;
import org.springframework.data.jdbc.core.mapping.AggregateReference;
import org.springframework.stereotype.Service;
import org.xml.sax.SAXException;
import reactor.core.publisher.Sinks;
import tools.jackson.databind.json.JsonMapper;

@Service
public class Workbench implements IEditingContextEventHandler {
    record Input(UUID id, String command, String sheet, Update update, ModelFile file, byte[] xml, String name, List<Update> batch) implements IInput {
        Input(UUID id, String command, String sheet, Update update, ModelFile file, byte[] xml, String name) {
            this(id, command, sheet, update, file, xml, name, null);
        }
    }
    record Result(UUID id, List<Sheet> sheets, String active, List<String> report) implements IPayload {}
    record Appearance(String mode, boolean captions, boolean grid, boolean orthogonal, int spacing, String routing, Integer gridStep, String layout, Boolean typeNames) {
        static Appearance defaults() { return new Appearance("classic", true, true, true, 44, "smooth", 8, null, null); }
    }
    record Node(String id, String name, String documentation, String externalId, String kind, String family,
                String parent, Double x, Double y, Double width, Double height, String presentation, Style style, String concept, Details details) {}
    record Style(String fill, String ink, String font, Integer size, String horizontal, String vertical, Boolean bold) {}
    record Point(Double x, Double y) {}
    record Anchor(String side, Double ratio, Boolean free) {
        Anchor(String side, Double ratio) { this(side, ratio, null); }
    }
    record Route(List<Point> points, Anchor source, Anchor target, Double messageOffset, Boolean free) {
        Route(List<Point> points, Anchor source, Anchor target, Double messageOffset) { this(points, source, target, messageOffset, null); }
    }
    record Link(String id, String name, String documentation, String externalId, String kind, String source,
                String target, boolean nested, Route route, Details details) {}
    record Sheet(String id, String name, String documentation, String externalId, boolean readOnly,
                 Appearance appearance, List<Node> nodes, List<Link> links, String revision, String modelId, String modelName, Details details, List<Folder> folders, String archimateVersion) {
        Sheet {
            if (archimateVersion == null || archimateVersion.isBlank()) archimateVersion = Notation.DEFAULT_VERSION;
            if (Model.CATALOG_ID.equals(externalId) && nodes != null && links != null) {
                // Older projects sometimes retained view notes when a view was closed or deleted.
                var local = new HashSet<String>();
                for (var node : nodes) if (node != null && Notation.annotation(node.kind())) local.add(node.id());
                if (!local.isEmpty()) {
                    int previous;
                    do {
                        previous = local.size();
                        for (var link : links) if (link != null && (local.contains(link.source()) || local.contains(link.target()))) local.add(link.id());
                    } while (previous != local.size());
                    nodes = nodes.stream().filter(n -> !local.contains(n.id())).map(n -> local.contains(n.parent())
                        ? new Node(n.id(),n.name(),n.documentation(),n.externalId(),n.kind(),n.family(),null,n.x(),n.y(),
                            n.width(),n.height(),n.presentation(),n.style(),n.concept(),n.details()) : n).toList();
                    links = links.stream().filter(l -> !local.contains(l.id())).toList();
                }
            }
        }
    }
    record Property(String key, String value) {}
    record ToolType(String kind, String family) {}
    record LabelPlacement(Double dx, Double dy, Double width, String side) {}
    record TextFormat(String font, Integer size, Boolean bold, Boolean italic, String ink, String background, Double position, Boolean underline, Boolean strike, String orientation, String horizontal, LabelPlacement placement) {
        TextFormat(String font, Integer size, Boolean bold, Boolean italic, String ink, String background, Double position, Boolean underline, Boolean strike, String orientation, String horizontal) {
            this(font,size,bold,italic,ink,background,position,underline,strike,orientation,horizontal,null);
        }
    }
    record LineStyle(String color, Double width, String pattern, @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL) Double opacity) {
        LineStyle(String color, Double width, String pattern) { this(color, width, pattern, null); }
    }
    record Exchange(String id, String sourceXml, String format, String documentation, Boolean graphicalLine) {
        Exchange(String id,String sourceXml,String format,String documentation) { this(id,sourceXml,format,documentation,null); }
    }
    record Details(String label, List<Property> properties, List<String> folder, Integer z, TextFormat text, String modelDescription, List<ToolType> recentTypes, LineStyle line, String legacyKind, @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL) Exchange exchange, @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL) Map<String,String> sequence) {
        Details(String label,List<Property> properties,List<String> folder,Integer z,TextFormat text,String description,List<ToolType> tools,LineStyle line,String legacyKind,Exchange exchange) {
            this(label,properties,folder,z,text,description,tools,line,legacyKind,exchange,null);
        }
        Details withSequence(Map<String,String> data) {
            return new Details(label,properties,folder,z,text,modelDescription,recentTypes,line,legacyKind,exchange,data);
        }
        Details(String label, List<Property> properties, List<String> folder, Integer z, TextFormat text, String description, List<ToolType> tools, LineStyle line, String legacyKind) {
            this(label,properties,folder,z,text,description,tools,line,legacyKind,null);
        }
        Details withExchange(Exchange data) {
            return new Details(label,properties,folder,z,text,modelDescription,recentTypes,line,legacyKind,data,sequence);
        }
        Details(String label, List<Property> properties, List<String> folder, Integer z, TextFormat text, String description, List<ToolType> tools, LineStyle line) {
            this(label, properties, folder, z, text, description, tools, line, null);
        }
        Details(String label, List<Property> properties, List<String> folder, Integer z) { this(label,properties,folder,z,null,null,null,null); }
    }
    record Folder(String section, List<String> path) {}
    record Update(String revision, Sheet sheet, boolean deleted, Map<String,String> expectedViews) {}
    record ModelFile(String format, int version, List<Sheet> sheets, List<Sheet> catalogs) {
        ModelFile(String format, int version, List<Sheet> sheets) { this(format, version, sheets, List.of()); }
    }
    private record Save(EObject root, Sheet before, Sheet next) {}
    private record Bounds(double x, double y, double width, double height) {}

    private final IIdentityService identity;
    private final IRepresentationSearchService representations;
    private final IRepresentationMetadataSearchService metadata;
    private final JsonMapper json;
    private final RelationshipRules rules;

    public Workbench(IIdentityService identity, IRepresentationSearchService representations,
                     IRepresentationMetadataSearchService metadata, JsonMapper json, RelationshipRules rules) {
        this.identity = identity;
        this.representations = representations;
        this.metadata = metadata;
        this.json = json;
        this.rules = rules;
    }

    @Override
    public boolean canHandle(IEditingContext context, IInput input) {
        return input instanceof Input && context instanceof IEMFEditingContext;
    }

    @Override
    public void handle(Sinks.One<IPayload> payload, Sinks.Many<ChangeDescription> changes, IEditingContext context, IInput input) {
        var request = (Input) input;
        var emf = (IEMFEditingContext) context;
        try {
            var roots = sheets(emf);
            String active = null;
            List<String> report = List.of();
            switch (request.command()) {
                case "list" -> { }
                case "new" -> {
                    var name = checked(request.name(), 250, "diagram name").strip();
                    require(!name.isEmpty(), Messages.get("enter.a.diagram.name"));
                    var sheet = Model.create(Model.SHEET, name);
                    if (request.sheet() == null || request.sheet().isBlank()) {
                        Model.set(sheet, "name", "Empty");
                        addResource(emf, name, List.of(sheet));
                    } else {
                        var model = roots.stream().filter(root -> modelId(root).equals(request.sheet())).findFirst()
                            .orElseThrow(() -> new IllegalArgumentException(Messages.get("model.was.not.found")));
                        require(!readOnly(model), Messages.get("this.model.is.read.only"));
                        model.eResource().getContents().add(sheet);
                    }
                    active = identity.getId(sheet);
                }
                case "xml", "drawio", "open" -> {
                    var imported = importInto(emf, request);
                    active = imported.active();
                    report = imported.report();
                }
                case "commit" -> {
                    commit(context, emf, roots, request.batch());
                    active = request.sheet();
                }
                case "save" -> {
                    var root = roots.stream().filter(sheet -> identity.getId(sheet).equals(request.sheet())).findFirst()
                        .orElseThrow(() -> new IllegalArgumentException(Messages.get("diagram.was.not.found")));
                    require(!readOnly(root), Messages.get("this.diagram.is.read.only"));
                    var update = request.update();
                    require(update != null && update.sheet() != null, Messages.get("no.diagram.was.supplied"));
                    var before = snapshot(context, root);
                    require(before.revision().equals(update.revision()),
                        Messages.get("the.diagram.changed.in.another.window.reload.it.before.saving"));
                    validate(update.sheet());
                    require(before.archimateVersion().equals(update.sheet().archimateVersion()), Messages.get("change.the.notation.version.for.the.entire.model"));
                    validateChanges(before, update.sheet());
                    checkNewIds(root, update.sheet());
                    apply(root, update.sheet(), false);
                    updateConcepts(root, before.nodes(), update.sheet().nodes());
                    active = request.sheet();
                }
                default -> throw new IllegalArgumentException(Messages.get("unknown.workbench.command"));
            }
            if (!request.command().equals("list")) {
                changes.tryEmitNext(new ChangeDescription(ChangeKind.SEMANTIC_CHANGE, context.getId(), input));
                roots = sheets(emf);
            }
            var snapshots = roots.stream().map(root -> snapshot(context, root)).toList();
            payload.tryEmitValue(new Result(input.id(), snapshots, active, report));
        } catch (IllegalArgumentException exception) {
            payload.tryEmitValue(new ErrorPayload(input.id(), exception.getMessage()));
        } catch (IOException | SAXException | ParserConfigurationException exception) {
            payload.tryEmitValue(new ErrorPayload(input.id(), Messages.get("could.not.read.the.xml.model.file")));
        }
    }

    private record ImportResult(String active, List<String> report) {}

    private ImportResult importInto(IEMFEditingContext emf, Input request) throws IOException, SAXException, ParserConfigurationException {
        if (request.command().equals("open")) return new ImportResult(openModel(emf, request.file()), List.of());
        var importer = new ExchangeImport();
        var root = importer.readRoot(new ByteArrayInputStream(request.xml()));
        if (request.command().equals("drawio") || Set.of("mxfile", "mxGraphModel").contains(root.getTagName())) {
            var imported = new DrawioImport().read(root);
            return new ImportResult(openModel(emf, imported.model()), imported.report());
        }
        var imported = importer.read(root);
        addResource(emf, imported.name(), imported.sheets());
        return new ImportResult(imported.sheets().stream().filter(s -> s.eClass() == Model.SHEET).findFirst().map(identity::getId).orElse(null), imported.report());
    }

    Result preview(IEMFEditingContext temporary, Input input) throws IOException, SAXException, ParserConfigurationException {
        var imported = importInto(temporary, input);
        var views = sheets(temporary).stream().map(root -> snapshot(null, root)).toList();
        return new Result(input.id(), views, imported.active(), imported.report());
    }

    List<Sheet> snapshotProject(IEMFEditingContext context) {
        return sheets(context).stream().map(root -> snapshot(context,root)).toList();
    }

    void applyProjectUpdates(IEMFEditingContext context,List<Update> updates) {
        commit(context, context, sheets(context), updates);
    }

    private String openModel(IEMFEditingContext emf, ModelFile file) {
        require(file != null && "archi-sirius".equals(file.format()) && file.version() == 1
            && file.sheets() != null && file.sheets().size() <= 100 && (!file.sheets().isEmpty() || file.catalogs() != null && !file.catalogs().isEmpty()),
            Messages.get("choose.an.archi.sirius.model.file.version.1"));
        var models = new LinkedHashMap<String, List<EObject>>();
        var names = new HashMap<String, String>();
        var versions = new HashMap<String,String>();
        var graphs = new ArrayList<>(file.sheets());
        if (file.catalogs() != null) {
            require(file.catalogs().size() <= 100 && file.catalogs().stream().allMatch(s -> s != null && Model.CATALOG_ID.equals(s.externalId())), Messages.get("invalid.model.catalog"));
            graphs.addAll(file.catalogs());
        }
        for (var incoming : graphs) {
            validate(incoming);
            registerVersion(versions, incoming.modelId(), incoming.archimateVersion());
            var sheet = createGraph(incoming);
            apply(sheet, incoming, true);
            var key = Objects.toString(incoming.modelId(), "");
            models.computeIfAbsent(key, ignored -> new ArrayList<>()).add(sheet);
            var name = incoming.modelName();
            names.putIfAbsent(key, name == null || name.isBlank() ? "Imported model" : checked(name, 500, "model name"));
        }
        for (var entry : models.entrySet()) {
            addResource(emf, names.get(entry.getKey()), entry.getValue());
            setVersion(entry.getValue().getFirst().eResource(), versions.get(entry.getKey()));
        }
        return models.values().stream().flatMap(List::stream).filter(s -> s.eClass() == Model.SHEET).findFirst().map(identity::getId).orElse(null);
    }

    private void commit(IEditingContext context, IEMFEditingContext emf, List<EObject> roots, List<Update> updates) {
        require(updates != null && !updates.isEmpty(), Messages.get("no.changes.to.save"));
        var saves = new ArrayList<Save>();
        var removals = new ArrayList<EObject>();
        var byId = new HashMap<String, EObject>();
        var byModel = new HashMap<String, EObject>();
        var newModels = new LinkedHashMap<String, List<EObject>>();
        var modelNames = new HashMap<String, String>();
        var versions = new HashMap<String,String>();
        var ids = new HashSet<String>();
        for (var root : roots) {
            byId.put(identity.getId(root), root);
            byModel.putIfAbsent(modelId(root), root);
        }
        for (var update : updates) {
            var next = update.sheet();
            validate(next);
            require(validId(next.id()) && ids.add(next.id()), Messages.get("duplicate.or.invalid.view.id"));
            var root = byId.get(next.id());
            if (update.expectedViews() != null) {
                var revisions = new HashMap<String,String>();
                for (var existing : roots) if (modelId(existing).equals(next.modelId())) {
                    revisions.put(identity.getId(existing), snapshot(context, existing).revision());
                }
                require(revisions.equals(update.expectedViews()), Messages.get("the.model.changed.in.another.window.reload.before.merging.elements"));
            }
            if (update.deleted()) {
                if (root != null) {
                    require(!readOnly(root) && snapshot(context, root).revision().equals(update.revision()), Messages.get("cannot.delete.a.read.only.or.changed.view"));
                    removals.add(root);
                } else require((update.revision() == null || update.revision().isBlank()) && validUuid(next.id()), Messages.get("view.was.not.found"));
                continue;
            }
            Sheet before = null;
            if (root == null) {
                require((update.revision() == null || update.revision().isBlank()) && validUuid(next.id()), Messages.get("view.was.not.found"));
                var owner = byModel.get(next.modelId());
                require(owner != null || next.modelId() != null && next.modelId().startsWith("draft:")
                        && validUuid(next.modelId().substring(6)), Messages.get("model.was.not.found"));
                require(owner == null || !readOnly(owner), Messages.get("this.model.is.read.only"));
                root = createGraph(next);
                root.eAdapters().add(new IDAdapter(UUID.fromString(next.id())));
                if (owner == null) {
                    newModels.computeIfAbsent(next.modelId(), key -> new ArrayList<>()).add(root);
                    modelNames.putIfAbsent(next.modelId(), checked(next.modelName(), 500, "model name"));
                }
            } else {
                require(!readOnly(root), Messages.get("this.diagram.is.read.only"));
                before = snapshot(context, root);
                require(before.modelId().equals(next.modelId()), Messages.get("view.belongs.to.another.model"));
                require(before.revision().equals(update.revision()), Messages.get("the.diagram.changed.in.another.window.reload.it.before.saving"));
            }
            registerVersion(versions, next.modelId(), next.archimateVersion());
            checkNewIds(root, next);
            validateChanges(before, next);
            saves.add(new Save(root, before, next));
        }
        for (var root : roots) if (versions.containsKey(modelId(root)) && !ids.contains(identity.getId(root))) registerVersion(versions, modelId(root), versionOf(root));
        for (var save : saves) {
            if (save.before() != null && !save.before().modelName().equals(save.next().modelName())) {
                modelNames.put(save.next().modelId(), checked(save.next().modelName(), 500, "model name"));
            }
        }
        for (var entry : modelNames.entrySet()) {
            var owner = byModel.get(entry.getKey());
            if (owner != null) owner.eResource().eAdapters().stream().filter(ResourceMetadataAdapter.class::isInstance)
                .map(ResourceMetadataAdapter.class::cast).findFirst().ifPresent(adapter -> adapter.setName(entry.getValue()));
        }
        for (var save : saves) {
            apply(save.root(), save.next(), false);
            var owner = byModel.get(save.next().modelId());
            if (save.before() == null && owner != null) owner.eResource().getContents().add(save.root());
        }
        for (var entry : newModels.entrySet()) addResource(emf, modelNames.get(entry.getKey()), entry.getValue());
        for (var save : saves) {
            if (save.before() != null) updateConcepts(save.root(), save.before().nodes(), save.next().nodes());
        }
        for (var model : versions.entrySet()) {
            var owner = byModel.get(model.getKey());
            if (owner == null) owner = newModels.get(model.getKey()).getFirst();
            setVersion(owner.eResource(), model.getValue());
        }
        for (var root : removals) {
            var contents = root.eResource().getContents();
            contents.remove(root);
            if (contents.size() == 1 && contents.getFirst().eClass() == Model.PROFILE) contents.clear();
        }
    }

    private EObject createGraph(Sheet graph) {
        return Model.create(Model.CATALOG_ID.equals(graph.externalId()) ? Model.CATALOG : Model.SHEET, graph.name());
    }

    private List<EObject> sheets(IEMFEditingContext context) {
        return context.getDomain().getResourceSet().getResources().stream().map(Resource::getContents)
            .flatMap(Collection::stream).filter(object -> object.eClass() == Model.SHEET || object.eClass() == Model.CATALOG).toList();
    }

    private void addResource(IEMFEditingContext context, String name, List<EObject> sheets) {
        var resource = new JSONResourceFactory().createResourceFromPath(UUID.randomUUID().toString());
        resource.eAdapters().add(new ResourceMetadataAdapter(name));
        resource.getContents().addAll(sheets);
        context.getDomain().getResourceSet().getResources().add(resource);
    }

    private String modelId(EObject sheet) {
        return sheet.eResource().getURI().lastSegment();
    }

    private String versionOf(EObject sheet) {
        return sheet.eResource().getContents().stream().filter(o -> o.eClass() == Model.PROFILE)
            .map(o -> Model.text(o, "archimateVersion")).findFirst().orElse(Notation.DEFAULT_VERSION);
    }

    private void setVersion(Resource resource, String version) {
        var contents = resource.getContents();
        var profile = contents.stream().filter(o -> o.eClass() == Model.PROFILE).findFirst().orElse(null);
        if (Notation.DEFAULT_VERSION.equals(version)) {
            if (profile != null) contents.remove(profile);
        } else {
            if (profile == null) {
                profile = Model.PACKAGE.getEFactoryInstance().create(Model.PROFILE);
                contents.add(profile);
            }
            if (!version.equals(Model.text(profile, "archimateVersion"))) Model.set(profile, "archimateVersion", version);
        }
    }

    private void registerVersion(Map<String,String> versions, String model, String version) {
        var existing = versions.putIfAbsent(Objects.toString(model, ""), version);
        require(existing == null || existing.equals(version), Messages.get("all.views.in.a.model.must.use.the.same.archimate"));
    }

    private String modelName(EObject sheet) {
        return sheet.eResource().eAdapters().stream().filter(ResourceMetadataAdapter.class::isInstance)
            .map(ResourceMetadataAdapter.class::cast).map(ResourceMetadataAdapter::getName).findFirst().orElse("Model");
    }

    private boolean readOnly(EObject root) {
        return root.eResource().eAdapters().stream().filter(ResourceMetadataAdapter.class::isInstance)
            .map(ResourceMetadataAdapter.class::cast).anyMatch(ResourceMetadataAdapter::isReadOnly);
    }

    private Sheet snapshot(IEditingContext context, EObject root) {
        var id = identity.getId(root);
        var children = Model.children(root, "elements");
        var legacy = context != null && children.stream().anyMatch(node -> Model.text(node, "x").isEmpty())
            ? legacyBounds(context, id) : Map.<String, Bounds>of();
        var nodes = children.stream().map(node -> {
            var nodeId = identity.getId(node);
            var local = Notation.annotation(Model.text(node, "kind"));
            var mode = Model.text(node, "presentation");
            var bounds = storedBounds(node);
            if (bounds == null) bounds = legacy.get(nodeId);
            return new Node(nodeId, Model.text(node, "name"), Model.text(node, "documentation"), Model.text(node, "externalId"),
                Model.text(node, "kind"), local ? "annotation" : Model.text(node, "family"), referenceId(node, "parent"),
                bounds == null ? null : bounds.x(), bounds == null ? null : bounds.y(),
                bounds == null ? null : bounds.width(), bounds == null ? null : bounds.height(), mode,
                readJson(node, "style", Style.class), local ? nodeId : concept(node), readJson(node, "details", Details.class));
        }).toList();
        var links = Model.children(root, "relationships").stream()
            .filter(link -> endpointId(link, "source") != null && endpointId(link, "target") != null)
            .map(link -> new Link(identity.getId(link), Model.text(link, "name"), Model.text(link, "documentation"),
                Model.text(link, "externalId"), Model.text(link, "kind"), endpointId(link, "source"),
                endpointId(link, "target"), "true".equals(Model.text(link, "nested")), readJson(link, "route", Route.class), readJson(link, "details", Details.class))).toList();
        var appearance = Appearance.defaults();
        var stored = Model.text(root, "appearance");
        if (!stored.isEmpty()) appearance = json.readValue(stored, Appearance.class);
        var folderValue = Model.text(root, "folders");
        var folders = folderValue.isEmpty() ? List.<Folder>of() : Arrays.asList(json.readValue(folderValue, Folder[].class));
        var details = readJson(root, "details", Details.class);
        var snapshot = new Sheet(id, Model.text(root, "name"), Model.text(root, "documentation"), Model.text(root, "externalId"),
            readOnly(root), appearance, nodes, links, "", modelId(root), modelName(root), details, folders, versionOf(root));
        String revision = UUID.nameUUIDFromBytes(snapshot.toString().getBytes(StandardCharsets.UTF_8)).toString();
        return new Sheet(snapshot.id(), snapshot.name(), snapshot.documentation(), snapshot.externalId(),
            snapshot.readOnly(), appearance, nodes, links, revision, snapshot.modelId(), snapshot.modelName(), details, folders, snapshot.archimateVersion());
    }

    private <T> T readJson(EObject object, String key, Class<T> type) {
        var value = Model.text(object, key);
        return value.isEmpty() ? null : json.readValue(value, type);
    }

    private String concept(EObject node) {
        var stored = Model.text(node, "concept");
        if (!stored.isBlank()) return stored;
        var external = Model.text(node, "externalId");
        return external.isBlank() ? identity.getId(node) : external;
    }

    private void updateConcepts(EObject sheet, List<Node> oldNodes, List<Node> newNodes) {
        var oldById = new HashMap<String, Node>();
        for (var node : oldNodes) oldById.put(node.id(), node);
        var updates = new HashMap<String, Node>();
        for (var node : newNodes) {
            var old = oldById.get(node.id());
            if (!Notation.annotation(node.kind()) && old != null && (!node.name().equals(old.name()) || !node.documentation().equals(old.documentation())
                    || !conceptDetails(node.details()).equals(conceptDetails(old.details())) || !sameKind(old, node))) {
                updates.put(node.concept() == null ? old.concept() : node.concept(), node);
            }
        }
        if (updates.isEmpty()) return;
        for (var root : sheet.eResource().getContents()) {
            if (root.eClass() != Model.SHEET && root.eClass() != Model.CATALOG) continue;
            for (var node : Model.children(root, "elements")) {
                var updated = updates.get(concept(node));
                if (updated != null) {
                    Model.set(node, "name", updated.name());
                    Model.set(node, "documentation", updated.documentation());
                    Model.set(node, "kind", updated.kind());
                    Model.set(node, "family", updated.family());
                    var local = readJson(node, "details", Details.class);
                    var semantic = conceptDetails(updated.details());
                    storeJson(node, "details", new Details(local == null ? null : local.label(), semantic.properties(), semantic.folder(), local == null ? null : local.z(), local == null ? null : local.text(), null, null, local == null ? null : local.line(), updated.details() == null ? null : updated.details().legacyKind(), local == null ? null : local.exchange(),local == null ? null : local.sequence()));
                }
            }
        }
    }

    private Details conceptDetails(Details details) {
        return details == null ? new Details(null, null, null, null)
            : new Details(null, details.properties(), details.folder(), null);
    }

    private String endpointId(EObject link, String name) {
        var node = referenceId(link, name);
        return node == null ? referenceId(link, name + "Link") : node;
    }

    private String referenceId(EObject object, String field) {
        return Model.get(object, field) instanceof EObject referenced && !referenced.eIsProxy()
            ? identity.getId(referenced) : null;
    }

    private Bounds storedBounds(EObject node) {
        try {
            if (!Model.text(node, "x").isEmpty()) {
                return new Bounds(Double.parseDouble(Model.text(node, "x")), Double.parseDouble(Model.text(node, "y")),
                    Double.parseDouble(Model.text(node, "width")), Double.parseDouble(Model.text(node, "height")));
            }
            var values = Model.text(node, "exchangeBounds").split(", ");
            if (values.length != 4) return null;
            var bounds = new Bounds(Double.parseDouble(values[0]), Double.parseDouble(values[1]),
                Double.parseDouble(values[2]), Double.parseDouble(values[3]));
            return safe(bounds.x()) && safe(bounds.y()) && safe(bounds.width()) && safe(bounds.height())
                && bounds.width() > 0 && bounds.height() > 0 ? bounds : null;
        } catch (NumberFormatException exception) {
            return null;
        }
    }

    private Map<String, Bounds> legacyBounds(IEditingContext context, String sheet) {
        var byId = new LinkedHashMap<String, Bounds>();
        var reference = AggregateReference.<org.eclipse.sirius.web.domain.boundedcontexts.semanticdata.SemanticData, UUID>to(UUID.fromString(context.getId()));
        for (var entry : metadata.findAllRepresentationMetadataBySemanticDataAndTargetObjectId(reference, sheet)) {
            representations.findById(context, entry.getRepresentationMetadataId().toString(), Diagram.class).ifPresent(diagram -> {
                for (var node : diagram.getNodes()) {
                    var layout = diagram.getLayoutData().nodeLayoutData().get(node.getId());
                    if (layout != null && layout.size().width() > 0 && layout.size().height() > 0) {
                        byId.putIfAbsent(node.getTargetObjectId(), new Bounds(layout.position().x(), layout.position().y(),
                            layout.size().width(), layout.size().height()));
                    }
                }
            });
        }
        return byId;
    }

    private void validate(Sheet sheet) {
        require(sheet != null && !checked(sheet.name(), 250, "diagram name").isBlank(), Messages.get("enter.a.diagram.name"));
        checked(sheet.documentation(), 100000, "diagram description");
        checked(sheet.externalId(), 500, "diagram identifier");
        require(Notation.PROFILES.containsKey(sheet.archimateVersion()), Messages.get("unknown.archimate.version"));
        validateDetails(sheet.details());
        if (sheet.folders() != null) for (var folder : sheet.folders()) {
            require(folder != null && folder.section() != null && Set.of("views", "archimate", "bpmn", "sequence", "free").contains(folder.section()),
                Messages.get("invalid.model.folder"));
            validatePath(folder.path());
        }
        var style = sheet.appearance();
        require(style != null && style.mode() != null && Set.of("classic", "symbol").contains(style.mode())
            && (style.layout() == null || Set.of("grid", "flow", "sequence", "layers", "layers-compact", "layers-aligned", "layers-columns", "layers-connected").contains(style.layout()))
            && (style.gridStep() == null || style.gridStep() >= 1 && style.gridStep() <= 64)
            && style.spacing() >= 16 && style.spacing() <= 160
            && (style.routing() == null || Set.of("straight", "orthogonal", "smart", "smooth").contains(style.routing())), Messages.get("invalid.diagram.appearance"));
        require(sheet.nodes() != null && sheet.links() != null && sheet.nodes().size() <= 5000 && sheet.links().size() <= 20000,
            Messages.get("the.diagram.exceeds.the.supported.size"));
        var nodes = new HashMap<String, Node>();
        for (var node : sheet.nodes()) {
            require(node != null && validId(node.id()) && nodes.putIfAbsent(node.id(), node) == null, Messages.get("duplicate.or.invalid.element.identifier"));
            checked(node.name(), 100000, "element name");
            checked(node.documentation(), 100000, "element description");
            checked(node.externalId(), 500, "element identifier");
            require(Notation.supports(sheet.archimateVersion(), node.family(), node.kind()),
                Messages.get("element.type.0.is.unavailable.in.this.model.s.notation", node.kind()));
            require(node.presentation() != null && Set.of("", "classic", "symbol").contains(node.presentation()), Messages.get("invalid.element.appearance"));
            if (node.concept() != null) checked(node.concept(), 500, "concept identifier");
            validateStyle(node.style());
            validateDetails(node.details());
            boolean noBounds = node.x() == null && node.y() == null && node.width() == null && node.height() == null;
            require(noBounds || safe(node.x()) && safe(node.y()) && safe(node.width()) && safe(node.height())
                && node.width() >= 1 && node.height() >= 1, Messages.get("invalid.element.position.or.size"));
        }
        for (var node : nodes.values()) {
            var visited = new HashSet<String>();
            for (var parent = node.parent(); parent != null; parent = nodes.get(parent).parent()) {
                require(nodes.containsKey(parent) && !node.id().equals(parent) && visited.add(parent), Messages.get("invalid.or.circular.nesting"));
            }
        }
        var links = new HashMap<String, Link>();
        for (var link : sheet.links()) {
            require(link != null && validId(link.id()) && !nodes.containsKey(link.id()) && links.putIfAbsent(link.id(), link) == null, Messages.get("duplicate.or.invalid.relationship.identifier"));
            require(link.source() != null && link.target() != null, Messages.get("relationship.endpoints.are.required"));
            checked(link.name(), 100000, "relationship label");
            checked(link.documentation(), 100000, "relationship description");
            checked(link.externalId(), 500, "relationship identifier");
            require(!checked(link.kind(), 120, "relationship type").isBlank(), Messages.get("invalid.relationship.type"));
            validateRoute(link.route());
            validateDetails(link.details());
        }
        for (var link : links.values()) {
            for (var endpoint : List.of(link.source(), link.target())) {
                require(nodes.containsKey(endpoint) || links.containsKey(endpoint), Messages.get("relationship.endpoints.must.belong.to.this.view"));
            }
        }
        require(acyclicLinks(links), Messages.get("relationships.cannot.depend.on.themselves"));
    }

    private boolean acyclicLinks(Map<String, Link> links) {
        var waiting = new HashMap<String, Integer>();
        var children = new HashMap<String, List<String>>();
        var ready = new ArrayDeque<String>();
        for (var link : links.values()) {
            int count = 0;
            for (var endpoint : List.of(link.source(), link.target())) if (links.containsKey(endpoint)) {
                count++;
                children.computeIfAbsent(endpoint, key -> new ArrayList<>()).add(link.id());
            }
            waiting.put(link.id(), count);
            if (count == 0) ready.add(link.id());
        }
        int visited = 0;
        while (!ready.isEmpty()) {
            visited++;
            for (var dependent : children.getOrDefault(ready.remove(), List.of())) {
                if (waiting.compute(dependent, (key, value) -> value - 1) == 0) ready.add(dependent);
            }
        }
        return visited == links.size();
    }

    private void validateDetails(Details details) {
        if (details == null) return;
        if (details.label() != null) checked(details.label(), 100000, "display label");
        if (details.modelDescription() != null) checked(details.modelDescription(), 100000, "model description");
        if (details.recentTypes() != null) {
            require(details.recentTypes().size() <= 48 && details.recentTypes().stream().allMatch(tool ->
                tool != null && tool.kind() != null && Notation.PROFILES.keySet().stream().anyMatch(version -> Notation.supports(version, tool.family(), tool.kind()))), Messages.get("invalid.recent.element.type"));
        }
        var line = details.line();
        if (line != null) {
            require(line.opacity() == null || line.opacity() >= 0 && line.opacity() <= 1, Messages.get("invalid.opacity"));
            require(color(line.color()), Messages.get("invalid.line.color"));
            require(line.width() == null || line.width() >= 0.5 && line.width() <= 12, Messages.get("line.width.must.be.between.0.5.and.12"));
            require(line.pattern() == null || Set.of("solid", "dashed", "dotted").contains(line.pattern()), Messages.get("invalid.line.pattern"));
        }
        var text = details.text();
        if (text != null) {
            require(text.orientation() == null || Set.of("horizontal","vertical").contains(text.orientation()), Messages.get("invalid.text.orientation"));
            var placement=text.placement();
            if (placement != null) {
                require(placement.side()==null || Set.of("auto","internal","top","bottom","left","right").contains(placement.side()), Messages.get("invalid.label.position"));
                for (var offset : new Double[] {placement.dx(), placement.dy()})
                    require(offset==null || Double.isFinite(offset), Messages.get("invalid.label.position"));
                require(placement.width()==null || placement.width()>=16 && placement.width()<=4096, Messages.get("invalid.label.position"));
            }
            validateStyle(new Style(text.background(), text.ink(), text.font(), text.size(), text.horizontal(), null, text.bold()));
            require(text.position() == null || text.position() >= 0 && text.position() <= 1, Messages.get("invalid.label.position"));
        }
        validatePath(details.folder());
        if (details.properties() != null) for (var property : details.properties()) {
            require(property != null, Messages.get("invalid.custom.property"));
            checked(property.key(), 500, "property key");
            checked(property.value(), 100000, "property value");
        }
    }

    private void validatePath(List<String> path) {
        if (path != null) for (var name : path) require(!checked(name, 250, "folder name").isBlank(), Messages.get("empty.folder.name"));
    }

    private void validateChanges(Sheet before, Sheet next) {
        var oldNodes = new HashMap<String, Node>();
        var oldLinks = new HashMap<String, Link>();
        if (before != null) {
            for (var node : before.nodes()) oldNodes.put(node.id(), node);
            for (var link : before.links()) oldLinks.put(link.id(), link);
        }
        var nodes = new HashMap<String, Node>();
        for (var node : next.nodes()) nodes.put(node.id(), node);
        for (var link : next.links()) {
            var source = nodes.get(link.source());
            var target = nodes.get(link.target());
            var old = oldLinks.get(link.id());
            if (old != null && before.archimateVersion().equals(next.archimateVersion()) && old.kind().equals(link.kind()) && old.source().equals(link.source()) && old.target().equals(link.target())
                    && sameKind(oldNodes.get(link.source()), source) && sameKind(oldNodes.get(link.target()), target)) continue;
            require(rules.allowed(source, target, nodes, next.archimateVersion()).contains(link.kind()), Messages.get("relationship.type.is.not.permitted.for.these.endpoints"));
        }
    }

    private boolean sameKind(Node old, Node current) {
        return old == null ? current == null : current != null && old.kind().equals(current.kind()) && old.family().equals(current.family());
    }

    private void validateStyle(Style style) {
        if (style == null) return;
        require(color(style.fill()) && color(style.ink()), Messages.get("invalid.custom.color"));
        require(style.font() == null || style.font().length() <= 128 && style.font().chars().noneMatch(Character::isISOControl), Messages.get("invalid.font.family"));
        require(style.size() == null || style.size() >= 8 && style.size() <= 64, Messages.get("invalid.font.size"));
        require(style.horizontal() == null || Set.of("left", "center", "right").contains(style.horizontal()), Messages.get("invalid.horizontal.alignment"));
        require(style.vertical() == null || Set.of("top", "middle", "bottom").contains(style.vertical()), Messages.get("invalid.vertical.alignment"));
    }

    private boolean color(String value) { return value == null || value.matches("#[a-fA-F0-9]{6}"); }

    private void validateRoute(Route route) {
        if (route == null) return;
        require(route.points() == null || route.points().size() <= 200 && route.points().stream()
            .allMatch(point -> point != null && safe(point.x()) && safe(point.y())), Messages.get("invalid.relationship.points"));
        require(anchor(route.source()) && anchor(route.target()), Messages.get("invalid.relationship.anchor"));
        require(route.messageOffset() == null || safe(route.messageOffset()), Messages.get("invalid.message.position"));
    }

    private boolean anchor(Anchor anchor) {
        return anchor == null || anchor.side() != null && Set.of("top", "right", "bottom", "left").contains(anchor.side())
            && safe(anchor.ratio()) && anchor.ratio() >= 0 && anchor.ratio() <= 1;
    }

    private void checkNewIds(EObject root, Sheet sheet) {
        var oldNodes = byId(Model.children(root, "elements"));
        var oldLinks = byId(Model.children(root, "relationships"));
        for (var node : sheet.nodes()) require(oldNodes.containsKey(node.id()) || validUuid(node.id()), Messages.get("invalid.new.element.identifier"));
        for (var link : sheet.links()) require(oldLinks.containsKey(link.id()) || validUuid(link.id()), Messages.get("invalid.new.relationship.identifier"));
    }

    private void apply(EObject root, Sheet sheet, boolean remap) {
        var elements = Model.children(root, "elements");
        var relationships = Model.children(root, "relationships");
        var oldNodes = byId(elements);
        var oldLinks = byId(relationships);
        var nodes = new LinkedHashMap<String, EObject>();
        var links = new LinkedHashMap<String, EObject>();
        fields(root, sheet.name(), sheet.documentation(), sheet.externalId());
        Model.set(root, "appearance", json.writeValueAsString(sheet.appearance()));
        storeJson(root, "details", sheet.details());
        storeJson(root, "folders", sheet.folders());
        for (var node : sheet.nodes()) {
            var object = resolve(oldNodes, Model.NODE, node.id(), remap);
            nodes.put(node.id(), object);
            fields(object, node.name(), node.documentation(), node.externalId());
            Model.set(object, "kind", node.kind());
            Model.set(object, "family", node.family());
            Model.set(object, "presentation", node.presentation());
            storeJson(object, "details", node.details());
            Model.set(object, "style", node.style() == null ? null : json.writeValueAsString(node.style()));
            if (node.concept() != null && !node.concept().isBlank()) Model.set(object, "concept", node.concept());
            else if (remap && node.externalId().isBlank()) Model.set(object, "concept", node.id());
            Model.set(object, "x", numeric(node.x()));
            Model.set(object, "y", numeric(node.y()));
            Model.set(object, "width", numeric(node.width()));
            Model.set(object, "height", numeric(node.height()));
        }
        for (var node : sheet.nodes()) Model.set(nodes.get(node.id()), "parent", nodes.get(node.parent()));
        for (var link : sheet.links()) {
            var object = resolve(oldLinks, Model.LINK, link.id(), remap);
            links.put(link.id(), object);
            fields(object, link.name(), link.documentation(), remap && (link.externalId() == null || link.externalId().isBlank()) ? link.id() : link.externalId());
            Model.set(object, "kind", link.kind());
            Model.set(object, "source", nodes.get(link.source()));
            Model.set(object, "target", nodes.get(link.target()));
            storeJson(object, "details", link.details());
            Model.set(object, "nested", Boolean.toString(link.nested()));
            Model.set(object, "route", link.route() == null ? null : json.writeValueAsString(link.route()));
        }
        for (var link : sheet.links()) {
            Model.set(links.get(link.id()), "sourceLink", links.get(link.source()));
            Model.set(links.get(link.id()), "targetLink", links.get(link.target()));
        }
        elements.retainAll(nodes.values());
        relationships.retainAll(links.values());
        for (var node : nodes.values()) if (node.eContainer() == null) elements.add(node);
        for (var link : links.values()) if (link.eContainer() == null) relationships.add(link);
    }

    private void storeJson(EObject object, String name, Object value) {
        Model.set(object, name, value == null ? null : json.writeValueAsString(value));
    }

    private Map<String, EObject> byId(List<EObject> list) {
        var result = new HashMap<String, EObject>();
        for (var object : list) result.put(identity.getId(object), object);
        return result;
    }

    private EObject resolve(Map<String, EObject> previous, org.eclipse.emf.ecore.EClass type, String id, boolean remap) {
        if (previous.containsKey(id)) return previous.get(id);
        var object = Model.create(type, "");
        object.eAdapters().add(new IDAdapter(remap ? UUID.randomUUID() : UUID.fromString(id)));
        return object;
    }

    private void fields(EObject object, String name, String description, String id) {
        Model.set(object, "name", name);
        Model.set(object, "documentation", description);
        Model.set(object, "externalId", id);
    }

    private String numeric(Double value) { return value == null ? null : value.toString(); }
    private boolean safe(Double value) { return value != null && Double.isFinite(value) && Math.abs(value) <= 1_000_000; }
    private boolean validId(String id) { return id != null && !id.isBlank() && id.length() <= 120; }
    private boolean validUuid(String id) {
        return id.matches("[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}");
    }
    private String checked(String text, int limit, String field) {
        require(text != null && text.length() <= limit, Messages.get("invalid.0", field));
        return text;
    }
    private void require(boolean condition, String message) {
        if (!condition) throw new IllegalArgumentException(message);
    }
}
