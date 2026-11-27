package org.eclipse.sirius.web.archistudio;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.LinkedHashSet;
import java.util.Set;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Service
final class RelationshipRules {
    private static final Set<String> BPMN_DATA = Set.of("DataObjectReference", "DataStoreReference");
    private static final Set<String> BPMN_SCOPE = Set.of("Pool", "Lane", "Group", "TextAnnotation");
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
        if ("sequence".equals(family)) return "sequence";
        return Set.of("activity", "event", "gateway", "participant").contains(family) ? "bpmn" : "archimate";
    }

    Set<String> allowed(Workbench.Node source, Workbench.Node target) {
        if (source == null || target == null) return Set.of("Association");
        var from = notation(source.family());
        var to = notation(target.family());
        if (!from.equals(to)) return Set.of("Association", "Trace", "Implements", "Supports", "CrossTrigger", "CrossNotationLink");
        if ("sequence".equals(from)) {
            return SEQUENCE_PARTICIPANTS.contains(source.kind()) && SEQUENCE_PARTICIPANTS.contains(target.kind())
                ? Set.copyOf(Notation.SEQUENCE_LINKS) : Set.of("Association");
        }
        if ("bpmn".equals(from)) return bpmn(source, target);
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

    private Set<String> bpmn(Workbench.Node source, Workbench.Node target) {
        var result = new LinkedHashSet<String>();
        var a = source.kind();
        var b = target.kind();
        boolean fromFlow = !BPMN_DATA.contains(a) && !BPMN_SCOPE.contains(a);
        boolean toFlow = !BPMN_DATA.contains(b) && !BPMN_SCOPE.contains(b);
        if (fromFlow && toFlow && !"EndEvent".equals(a) && !Set.of("StartEvent", "BoundaryEvent").contains(b)) result.add("SequenceFlow");
        if (messageEndpoint(source) && messageEndpoint(target) && !source.id().equals(target.id())) result.add("MessageFlow");
        if (BPMN_DATA.contains(a) && "activity".equals(target.family()) || "activity".equals(source.family()) && BPMN_DATA.contains(b)) {
            result.add("DataAssociation");
        }
        result.add("Association");
        return result;
    }

    private boolean messageEndpoint(Workbench.Node node) {
        return "Pool".equals(node.kind()) || "activity".equals(node.family()) || "event".equals(node.family());
    }
}
