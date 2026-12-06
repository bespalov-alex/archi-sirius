package org.eclipse.sirius.web.archistudio;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.LinkedHashSet;
import tools.jackson.databind.node.ObjectNode;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Service
final class RelationshipRules {
    private static final Set<String> BPMN_DATA = Set.of("DataObjectReference", "CollectionDataObject", "DataStoreReference", "DataInput", "DataOutput");
    private static final Set<String> BPMN_SCOPE = Set.of("Pool", "BlackBoxPool", "Lane", "Group", "TextAnnotation", "Message", "Conversation", "SubConversation", "CallConversation");

    final JsonNode matrix;
    final JsonNode fourRows;

    RelationshipRules(JsonMapper json) {
        try (var source = getClass().getResourceAsStream("/static/archistudio/relationships.json")) {
            matrix = json.readTree(source);
            try (var four = getClass().getResourceAsStream("/static/archistudio/relationships-4.json")) {
                fourRows = addJunctions((ObjectNode)json.readTree(four), json);
            }
        } catch (IOException exception) {
            throw new UncheckedIOException(exception);
        }
    }

    // Junctions split or join relationships. A segment can carry a relationship
    // that has a valid continuation to or from the other endpoint.
    private ObjectNode addJunctions(ObjectNode rows, JsonMapper json) {
        var junction = json.createObjectNode();
        var all = new LinkedHashSet<Character>();
        for (var source : rows.properties()) {
            var row = (ObjectNode)source.getValue();
            var outgoing = new LinkedHashSet<Character>();
            for (var cell : row.properties()) {
                var incoming = new StringBuilder(junction.path(cell.getKey()).asString(""));
                for (char code : cell.getValue().asString().toCharArray()) {
                    if (!Character.isUpperCase(code)) continue;
                    outgoing.add(code);
                    all.add(code);
                    if (incoming.indexOf(String.valueOf(code)) < 0) incoming.append(code);
                }
                junction.put(cell.getKey(), incoming.toString());
            }
            row.put("Junction", letters(outgoing));
        }
        junction.put("Junction", letters(all));
        rows.set("Junction", junction);
        return rows;
    }

    private String letters(Set<Character> codes) {
        var result = new StringBuilder();
        codes.forEach(result::append);
        return result.toString();
    }

    static String notation(String family) {
        if ("annotation".equals(family)) return "free";
        if (Set.of("sequence","free","erd","markdown").contains(family)) return family;
        return Set.of("activity", "event", "gateway", "participant").contains(family) ? "bpmn" : "archimate";
    }

    Set<String> allowed(Workbench.Node source, Workbench.Node target, Map<String, Workbench.Node> nodes, String version) {
        if (source == null || target == null || Notation.annotation(source.kind()) || Notation.annotation(target.kind())) return Set.of("Association");
        var from = notation(source.family());
        var to = notation(target.family());
        if ("erd".equals(from) && from.equals(to)) return Set.of("EntityRelationship","Association");
        if ("free".equals(from) || "markdown".equals(from) || !from.equals(to)) {
            var types = new LinkedHashSet<>(Notation.ARCHIMATE_LINKS);
            if (!from.equals(to)) types.addAll(Set.of("Trace","Implements","Supports","CrossTrigger","CrossNotationLink"));
            return types;
        }
        if ("sequence".equals(from)) {
            return Notation.SEQUENCE_PARTICIPANTS.contains(source.kind()) && Notation.SEQUENCE_PARTICIPANTS.contains(target.kind())
                ? Set.copyOf(Notation.SEQUENCE_LINKS) : Set.of("Association");
        }
        if ("bpmn".equals(from)) return bpmn(source, target, nodes);
        var sourceKind = archimateKind(source.kind());
        var targetKind = archimateKind(target.kind());
        var letters = (Notation.VERSION_4.equals(version) ? fourRows : matrix.path("rows")).path(sourceKind).path(targetKind).asString("");
        var result = new LinkedHashSet<String>();
        for (char letter : letters.toCharArray()) result.add(matrix.path("keys").path(String.valueOf(Character.toLowerCase(letter))).asString());
        return result;
    }

    private String archimateKind(String kind) {
        return Set.of("AndJunction", "OrJunction").contains(kind) ? "Junction" : kind;
    }

    private Set<String> bpmn(Workbench.Node source, Workbench.Node target, Map<String, Workbench.Node> nodes) {
        var result = new LinkedHashSet<String>();
        var a = source.kind();
        var b = target.kind();
        boolean fromFlow = !BPMN_DATA.contains(a) && !BPMN_SCOPE.contains(a);
        boolean toFlow = !BPMN_DATA.contains(b) && !BPMN_SCOPE.contains(b);
        var sourcePool = pool(source, nodes);
        var targetPool = pool(target, nodes);
        boolean scopesKnown = sourcePool != null && targetPool != null;
        boolean samePool = sourcePool != null && sourcePool.equals(targetPool);
        if (fromFlow && toFlow && !a.endsWith("EndEvent") && !b.endsWith("StartEvent") && !b.endsWith("BoundaryEvent")
                && (!scopesKnown || samePool)) {
            result.add("SequenceFlow");
            if ("activity".equals(source.family()) || Set.of("ExclusiveGateway", "InclusiveGateway", "ComplexGateway").contains(a)) {
                result.add("ConditionalSequenceFlow");
                result.add("DefaultSequenceFlow");
            }
        }
        if (messageEndpoint(source) && messageEndpoint(target) && !source.id().equals(target.id()) && !samePool
                && !a.endsWith("StartEvent") && !b.endsWith("EndEvent") && (!"gateway".equals(source.family()) && !"gateway".equals(target.family()))) {
            result.add("MessageFlow");
        }
        if (BPMN_DATA.contains(a) && "activity".equals(target.family()) || "activity".equals(source.family()) && BPMN_DATA.contains(b)) {
            result.add("DataAssociation");
        }
        if (a.endsWith("Conversation") && poolKind(b) || b.endsWith("Conversation") && poolKind(a)) result.add("ConversationLink");
        result.add("Association");
        return result;
    }

    private String pool(Workbench.Node node, Map<String, Workbench.Node> nodes) {
        for (var current = node; current != null; current = current.parent() == null ? null : nodes.get(current.parent())) {
            if (poolKind(current.kind())) return current.id();
        }
        return null;
    }

    private boolean poolKind(String kind) { return "Pool".equals(kind) || "BlackBoxPool".equals(kind); }

    private boolean messageEndpoint(Workbench.Node node) {
        return poolKind(node.kind()) || "activity".equals(node.family()) || "event".equals(node.family());
    }
}
