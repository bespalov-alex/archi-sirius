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
    record Input(UUID id, String command, String sheet, Update update, ModelFile file, byte[] xml, String name) implements IInput {}
    record Result(UUID id, List<Sheet> sheets, String active, List<String> report) implements IPayload {}
    record Appearance(String mode, boolean captions, boolean grid, boolean orthogonal, int spacing) {
        static Appearance defaults() { return new Appearance("classic", true, true, true, 44); }
    }
    record Node(String id, String name, String documentation, String externalId, String kind, String family,
                String parent, Double x, Double y, Double width, Double height, String presentation, Style style, String concept) {}
    record Style(String fill, String ink, String font, Integer size, String horizontal, String vertical, Boolean bold) {}
    record Point(Double x, Double y) {}
    record Anchor(String side, Double ratio) {}
    record Route(List<Point> points, Anchor source, Anchor target, Double messageOffset) {}
    record Link(String id, String name, String documentation, String externalId, String kind, String source,
                String target, boolean nested, Route route) {}
    record Sheet(String id, String name, String documentation, String externalId, boolean readOnly,
                 Appearance appearance, List<Node> nodes, List<Link> links, String revision, String modelId, String modelName) {}
    record Update(String revision, Sheet sheet) {}
    record ModelFile(String format, int version, List<Sheet> sheets) {}
    private record Bounds(double x, double y, double width, double height) {}

    private final IIdentityService identity;
    private final IRepresentationSearchService representations;
    private final IRepresentationMetadataSearchService metadata;
    private final JsonMapper json;

    public Workbench(IIdentityService identity, IRepresentationSearchService representations,
                     IRepresentationMetadataSearchService metadata, JsonMapper json) {
        this.identity = identity;
        this.representations = representations;
        this.metadata = metadata;
        this.json = json;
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
                    require(!name.isEmpty(), "Enter a diagram name.");
                    var sheet = Model.create(Model.SHEET, name);
                    if (request.sheet() == null || request.sheet().isBlank()) {
                        addResource(emf, name, List.of(sheet));
                    } else {
                        var model = roots.stream().filter(root -> modelId(root).equals(request.sheet())).findFirst()
                            .orElseThrow(() -> new IllegalArgumentException("Model was not found."));
                        require(!readOnly(model), "This model is read-only.");
                        model.eResource().getContents().add(sheet);
                    }
                    active = identity.getId(sheet);
                }
                case "xml" -> {
                    var imported = new ExchangeImport().read(new ByteArrayInputStream(request.xml()));
                    addResource(emf, request.name(), imported.sheets());
                    active = identity.getId(imported.sheets().getLast());
                    report = imported.report();
                }
                case "open" -> {
                    var file = request.file();
                    require(file != null && "archi-sirius".equals(file.format()) && file.version() == 1
                        && file.sheets() != null && !file.sheets().isEmpty() && file.sheets().size() <= 100,
                        "Choose an Archi Sirius model file (version 1).");
                    var models = new LinkedHashMap<String, List<EObject>>();
                    var names = new HashMap<String, String>();
                    for (var incoming : file.sheets()) {
                        validate(incoming);
                        var sheet = Model.create(Model.SHEET, incoming.name());
                        apply(sheet, incoming, true);
                        var key = Objects.toString(incoming.modelId(), "");
                        models.computeIfAbsent(key, ignored -> new ArrayList<>()).add(sheet);
                        var modelName = incoming.modelName();
                        names.putIfAbsent(key, modelName == null || modelName.isBlank() ? request.name() : checked(modelName, 500, "model name"));
                    }
                    for (var entry : models.entrySet()) addResource(emf, names.get(entry.getKey()), entry.getValue());
                    active = identity.getId(models.firstEntry().getValue().getFirst());
                }
                case "save" -> {
                    var root = roots.stream().filter(sheet -> identity.getId(sheet).equals(request.sheet())).findFirst()
                        .orElseThrow(() -> new IllegalArgumentException("Diagram was not found."));
                    require(!readOnly(root), "This diagram is read-only.");
                    var update = request.update();
                    require(update != null && update.sheet() != null, "No diagram was supplied.");
                    var before = snapshot(context, root);
                    require(before.revision().equals(update.revision()),
                        "The diagram changed in another window. Reload it before saving.");
                    validate(update.sheet());
                    apply(root, update.sheet(), false);
                    updateConcepts(root, before.nodes(), update.sheet().nodes());
                    active = request.sheet();
                }
                default -> throw new IllegalArgumentException("Unknown workbench command.");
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
            payload.tryEmitValue(new ErrorPayload(input.id(), "Could not read the ArchiMate model file."));
        }
    }

    private List<EObject> sheets(IEMFEditingContext context) {
        return context.getDomain().getResourceSet().getResources().stream().map(Resource::getContents)
            .flatMap(Collection::stream).filter(object -> object.eClass() == Model.SHEET).toList();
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
        var legacy = children.stream().anyMatch(node -> Model.text(node, "x").isEmpty())
            ? legacyBounds(context, id) : Map.<String, Bounds>of();
        var nodes = children.stream().map(node -> {
            var nodeId = identity.getId(node);
            var mode = Model.text(node, "presentation");
            var bounds = storedBounds(node);
            if (bounds == null) bounds = legacy.get(nodeId);
            return new Node(nodeId, Model.text(node, "name"), Model.text(node, "documentation"), Model.text(node, "externalId"),
                Model.text(node, "kind"), Model.text(node, "family"), referenceId(node, "parent"),
                bounds == null ? null : bounds.x(), bounds == null ? null : bounds.y(),
                bounds == null ? null : bounds.width(), bounds == null ? null : bounds.height(), mode,
                readJson(node, "style", Style.class), concept(node));
        }).toList();
        var links = Model.children(root, "relationships").stream()
            .filter(link -> referenceId(link, "source") != null && referenceId(link, "target") != null)
            .map(link -> new Link(identity.getId(link), Model.text(link, "name"), Model.text(link, "documentation"),
                Model.text(link, "externalId"), Model.text(link, "kind"), referenceId(link, "source"),
                referenceId(link, "target"), "true".equals(Model.text(link, "nested")), readJson(link, "route", Route.class))).toList();
        var appearance = Appearance.defaults();
        var stored = Model.text(root, "appearance");
        if (!stored.isEmpty()) appearance = json.readValue(stored, Appearance.class);
        var snapshot = new Sheet(id, Model.text(root, "name"), Model.text(root, "documentation"), Model.text(root, "externalId"),
            readOnly(root), appearance, nodes, links, "", modelId(root), modelName(root));
        String revision = UUID.nameUUIDFromBytes(snapshot.toString().getBytes(StandardCharsets.UTF_8)).toString();
        return new Sheet(snapshot.id(), snapshot.name(), snapshot.documentation(), snapshot.externalId(),
            snapshot.readOnly(), appearance, nodes, links, revision, snapshot.modelId(), snapshot.modelName());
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
            if (old != null && (!node.name().equals(old.name()) || !node.documentation().equals(old.documentation()))) {
                updates.put(old.concept(), node);
            }
        }
        if (updates.isEmpty()) return;
        for (var root : sheet.eResource().getContents()) {
            if (root.eClass() != Model.SHEET) continue;
            for (var node : Model.children(root, "elements")) {
                var updated = updates.get(concept(node));
                if (updated != null) {
                    Model.set(node, "name", updated.name());
                    Model.set(node, "documentation", updated.documentation());
                }
            }
        }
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
        require(sheet != null && !checked(sheet.name(), 250, "diagram name").isBlank(), "Enter a diagram name.");
        checked(sheet.documentation(), 100000, "diagram description");
        checked(sheet.externalId(), 500, "diagram identifier");
        var style = sheet.appearance();
        require(style != null && style.mode() != null && Set.of("classic", "symbol").contains(style.mode())
            && style.spacing() >= 16 && style.spacing() <= 160, "Invalid diagram appearance.");
        require(sheet.nodes() != null && sheet.links() != null && sheet.nodes().size() <= 5000 && sheet.links().size() <= 20000,
            "The diagram exceeds the supported size.");
        var nodes = new HashMap<String, Node>();
        for (var node : sheet.nodes()) {
            require(node != null && validId(node.id()) && nodes.putIfAbsent(node.id(), node) == null, "Duplicate or invalid element identifier.");
            checked(node.name(), 250, "element name");
            checked(node.documentation(), 100000, "element description");
            checked(node.externalId(), 500, "element identifier");
            require(Notation.GROUPS.stream().anyMatch(group -> group.key().equals(node.family()))
                && !checked(node.kind(), 120, "element type").isBlank(), "Invalid element type.");
            require(node.presentation() != null && Set.of("", "classic", "symbol").contains(node.presentation()), "Invalid element appearance.");
            if (node.concept() != null) checked(node.concept(), 500, "concept identifier");
            validateStyle(node.style());
            boolean noBounds = node.x() == null && node.y() == null && node.width() == null && node.height() == null;
            require(noBounds || safe(node.x()) && safe(node.y()) && safe(node.width()) && safe(node.height())
                && node.width() >= 1 && node.height() >= 1, "Invalid element position or size.");
        }
        for (var node : nodes.values()) {
            var visited = new HashSet<String>();
            for (var parent = node.parent(); parent != null; parent = nodes.get(parent).parent()) {
                require(nodes.containsKey(parent) && !node.id().equals(parent) && visited.add(parent), "Invalid or circular nesting.");
            }
        }
        var links = new HashSet<String>();
        for (var link : sheet.links()) {
            require(link != null && validId(link.id()) && !nodes.containsKey(link.id()) && links.add(link.id()), "Duplicate or invalid relationship identifier.");
            require(nodes.containsKey(link.source()) && nodes.containsKey(link.target()), "Relationship endpoints must belong to this diagram.");
            checked(link.name(), 250, "relationship label");
            checked(link.documentation(), 100000, "relationship description");
            checked(link.externalId(), 500, "relationship identifier");
            require(!checked(link.kind(), 120, "relationship type").isBlank(), "Invalid relationship type.");
            validateRoute(link.route());
        }
    }

    private void validateStyle(Style style) {
        if (style == null) return;
        require(color(style.fill()) && color(style.ink()), "Invalid custom color.");
        require(style.font() == null || Set.of("system", "sans", "serif", "mono").contains(style.font()), "Invalid font family.");
        require(style.size() == null || style.size() >= 8 && style.size() <= 64, "Invalid font size.");
        require(style.horizontal() == null || Set.of("left", "center", "right").contains(style.horizontal()), "Invalid horizontal alignment.");
        require(style.vertical() == null || Set.of("top", "middle", "bottom").contains(style.vertical()), "Invalid vertical alignment.");
    }

    private boolean color(String value) { return value == null || value.matches("#[a-fA-F0-9]{6}"); }

    private void validateRoute(Route route) {
        if (route == null) return;
        require(route.points() == null || route.points().size() <= 200 && route.points().stream()
            .allMatch(point -> point != null && safe(point.x()) && safe(point.y())), "Invalid relationship points.");
        require(anchor(route.source()) && anchor(route.target()), "Invalid relationship anchor.");
        require(route.messageOffset() == null || safe(route.messageOffset()), "Invalid message position.");
    }

    private boolean anchor(Anchor anchor) {
        return anchor == null || anchor.side() != null && Set.of("top", "right", "bottom", "left").contains(anchor.side())
            && safe(anchor.ratio()) && anchor.ratio() >= 0 && anchor.ratio() <= 1;
    }

    private void apply(EObject root, Sheet sheet, boolean remap) {
        var elements = Model.children(root, "elements");
        var relationships = Model.children(root, "relationships");
        var oldNodes = byId(elements);
        var oldLinks = byId(relationships);
        var nodes = new LinkedHashMap<String, EObject>();
        var links = new LinkedHashMap<String, EObject>();
        if (!remap) {
            for (var node : sheet.nodes()) {
                require(oldNodes.containsKey(node.id()) || validUuid(node.id()), "Invalid new element identifier.");
            }
            for (var link : sheet.links()) {
                require(oldLinks.containsKey(link.id()) || validUuid(link.id()), "Invalid new relationship identifier.");
            }
        }
        fields(root, sheet.name(), sheet.documentation(), sheet.externalId());
        Model.set(root, "appearance", json.writeValueAsString(sheet.appearance()));
        for (var node : sheet.nodes()) {
            var object = resolve(oldNodes, Model.NODE, node.id(), remap);
            nodes.put(node.id(), object);
            fields(object, node.name(), node.documentation(), node.externalId());
            Model.set(object, "kind", node.kind());
            Model.set(object, "family", node.family());
            Model.set(object, "presentation", node.presentation());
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
            fields(object, link.name(), link.documentation(), link.externalId());
            Model.set(object, "kind", link.kind());
            Model.set(object, "source", nodes.get(link.source()));
            Model.set(object, "target", nodes.get(link.target()));
            Model.set(object, "nested", Boolean.toString(link.nested()));
            Model.set(object, "route", link.route() == null ? null : json.writeValueAsString(link.route()));
        }
        elements.retainAll(nodes.values());
        relationships.retainAll(links.values());
        for (var node : nodes.values()) if (node.eContainer() == null) elements.add(node);
        for (var link : links.values()) if (link.eContainer() == null) relationships.add(link);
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
        require(text != null && text.length() <= limit, "Invalid " + field + ".");
        return text;
    }
    private void require(boolean condition, String message) {
        if (!condition) throw new IllegalArgumentException(message);
    }
}
