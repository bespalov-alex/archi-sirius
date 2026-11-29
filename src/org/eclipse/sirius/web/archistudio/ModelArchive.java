package org.eclipse.sirius.web.archistudio;

import java.util.*;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/** Portable model graph. Display records keep occurrence IDs, including visual connector endpoints. */
record ModelArchive(String id, String name, Map<String,String> notations, Map<String,ObjectNode> objects,
                    List<ObjectNode> views, List<ObjectNode> inventories) {
    private static final List<String> FIELDS = List.of("kind", "family", "name", "documentation", "externalId");
    private static final List<String> SEMANTIC_DETAILS = List.of("properties", "folder", "legacyKind");

    static List<ModelArchive> pack(List<Workbench.Sheet> sheets, JsonMapper json) {
        var models = new LinkedHashMap<String,ModelArchive>();
        for (var sheet : sheets) {
            var model = models.computeIfAbsent(sheet.modelId(), id -> new ModelArchive(id, sheet.modelName(),
                Map.of("archimate", sheet.archimateVersion()), new LinkedHashMap<>(), new ArrayList<>(), new ArrayList<>()));
            if (!model.notations.get("archimate").equals(sheet.archimateVersion())) throw new IllegalArgumentException(Messages.get("inconsistent.model.version"));
            ObjectNode view = json.valueToTree(sheet);
            view.without(List.of("modelId", "modelName", "archimateVersion"));
            var refs = new HashMap<String,String>();
            for (var n : sheet.nodes()) if (!Notation.annotation(n.kind())) {
                refs.put(n.id(), "element/" + key(n.concept(), key(n.externalId(), n.id())));
            }
            // A connector to an annotation or another diagram-only connector belongs to this view.
            var pending = new ArrayList<>(sheet.links());
            while (pending.removeIf(l -> {
                if (l.details()!=null && l.details().exchange()!=null && Boolean.TRUE.equals(l.details().exchange().graphicalLine())) return false;
                if (!refs.containsKey(l.source()) || !refs.containsKey(l.target())) return false;
                refs.put(l.id(), "relationship/" + key(l.externalId(), l.id()));
                return true;
            })) { }
            for (var collection : List.of("nodes","links")) for (var entry : view.path(collection)) {
                var occurrence = (ObjectNode)entry;
                var ref = refs.get(occurrence.path("id").asString());
                if (ref == null) continue;
                var values = json.createObjectNode();
                for (var field : FIELDS) if (occurrence.has(field)) values.set(field, occurrence.remove(field));
                if (occurrence.get("details") instanceof ObjectNode details) {
                    var semantic = json.createObjectNode();
                    for (var field : SEMANTIC_DETAILS) if (details.has(field)) semantic.set(field, details.remove(field));
                    values.set("details", semantic);
                }
                if (collection.equals("links")) {
                    values.put("sourceObject", refs.get(occurrence.path("source").asString()));
                    values.put("targetObject", refs.get(occurrence.path("target").asString()));
                }
                var original = model.objects.putIfAbsent(ref, values);
                occurrence.put("object", ref);
                // Preserve historical per-occurrence differences in older projects.
                if (original != null) {
                    var overrides = json.createObjectNode();
                    for (var field : values.properties()) if (!field.getValue().equals(original.get(field.getKey())))
                        overrides.set(field.getKey(), field.getValue());
                    if (!overrides.isEmpty()) occurrence.set("overrides", overrides);
                }
            }
            (Model.CATALOG_ID.equals(sheet.externalId()) ? model.inventories : model.views).add(view);
        }
        return List.copyOf(models.values());
    }

    static List<Workbench.Sheet> unpack(List<ModelArchive> models, JsonMapper json) {
        var sheets = new ArrayList<Workbench.Sheet>();
        var seen = new HashSet<String>();
        for (var model : models) {
            if (model.id == null || !seen.add(model.id) || model.objects == null || model.views == null
                    || model.notations == null || !Notation.PROFILES.containsKey(model.notations.get("archimate")))
                throw new IllegalArgumentException(Messages.get("invalid.model.or.notation.version.in.project.file"));
            var graphs = new ArrayList<>(model.views);
            if (model.inventories != null) graphs.addAll(model.inventories);
            for (var graph : graphs) {
                var view = graph.deepCopy();
                view.put("modelId", model.id).put("modelName", model.name).put("archimateVersion", model.notations.get("archimate"));
                var endpoints = new HashMap<String,String>();
                for (var collection : List.of("nodes","links")) for (var entry : view.path(collection)) {
                    if (entry.hasNonNull("object")) endpoints.put(entry.path("id").asString(), entry.path("object").asString());
                }
                for (var collection : List.of("nodes","links")) for (var entry : view.path(collection)) {
                    if (!(entry instanceof ObjectNode occurrence)) throw new IllegalArgumentException(Messages.get("invalid.occurrence"));
                    if (!occurrence.has("object")) continue;
                    var reference = occurrence.remove("object").asString();
                    var definition = model.objects.get(reference);
                    if (definition == null) throw new IllegalArgumentException(Messages.get("unknown.model.object.arg0", reference));
                    var values = definition.deepCopy();
                    if (occurrence.remove("overrides") instanceof ObjectNode overrides) values.setAll(overrides);
                    if (collection.equals("links")) for (var end : List.of("source","target")) {
                        if (!Objects.equals(endpoints.get(occurrence.path(end).asString()), values.path(end + "Object").asString()))
                            throw new IllegalArgumentException(Messages.get("invalid.0.occurrence.for.1", end, reference));
                    }
                    for (var field : FIELDS) if (values.has(field)) occurrence.set(field, values.get(field));
                    if (occurrence.get("details") instanceof ObjectNode details && values.get("details") instanceof ObjectNode semantic)
                        details.setAll(semantic);
                }
                sheets.add(json.treeToValue(view, Workbench.Sheet.class));
            }
        }
        return sheets;
    }

    private static String key(String id, String fallback) { return id == null || id.isBlank() ? fallback : id; }
}
