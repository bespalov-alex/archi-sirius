package org.eclipse.sirius.web.archistudio;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Service
final class RelationshipRules {
    private static final Set<String> BPMN_DATA = Set.of("DataObjectReference", "CollectionDataObject", "DataStoreReference", "DataInput", "DataOutput");
    private static final Set<String> BPMN_SCOPE = Set.of("Pool", "BlackBoxPool", "Lane", "Group", "TextAnnotation", "Message", "Conversation", "SubConversation", "CallConversation");
    private static final Set<String> SEQUENCE_PARTICIPANTS = Set.of("Lifeline", "SequenceActor", "Activation");
    private final JsonNode matrix;

    RelationshipRules(JsonMapper json) {
        try (var source = getClass().getResourceAsStream("/static/archistudio/relationships.json")) {
            matrix = json.readTree(source);
        } catch (IOException exception) {
            throw new UncheckedIOException(exception);
        }
    }

    static String notation(String family) {
        if ("sequence".equals(family) || "free".equals(family)) return family;
        return Set.of("activity", "event", "gateway", "participant").contains(family) ? "bpmn" : "archimate";
    }

    Set<String> allowed(Workbench.Node source, Workbench.Node target, Map<String, Workbench.Node> nodes) {
        if (source == null || target == null || "Note".equals(source.kind()) || "Note".equals(target.kind())) return Set.of("Association");
        var from = notation(source.family());
        var to = notation(target.family());
        if ("free".equals(from) || !from.equals(to)) {
            var types = new LinkedHashSet<>(Notation.ARCHIMATE_LINKS);
            if (!from.equals(to)) types.addAll(Set.of("Trace","Implements","Supports","CrossTrigger","CrossNotationLink"));
            return types;
        }
        if ("sequence".equals(from)) {
            return SEQUENCE_PARTICIPANTS.contains(source.kind()) && SEQUENCE_PARTICIPANTS.contains(target.kind())
                ? Set.copyOf(Notation.SEQUENCE_LINKS) : Set.of("Association");
        }
        if ("bpmn".equals(from)) return bpmn(source, target, nodes);
        var sourceKind = archimateKind(source.kind());
        var targetKind = archimateKind(target.kind());
        var letters = matrix.path("rows").path(sourceKind).path(targetKind).asString("");
        var result = new LinkedHashSet<String>();
        for (char letter : letters.toCharArray()) result.add(matrix.path("keys").path(String.valueOf(letter)).asString());
        result.add("Association");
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
