package org.eclipse.sirius.web.archistudio;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.LinkedHashMap;
import java.util.Set;

final class Notation {
    record Group(String name, String key, String fill, String border, List<String> types) {
        Group(String name, String key, String fill, String border, String types) {
            this(name, key, fill, border, List.of(types.split(" ")));
        }
    }

    static final List<String> ANNOTATIONS = List.of("Note", "VisualGroup");
    static final List<Group> GROUPS = List.of(
        new Group("ArchiMate · Strategy", "strategy", "#f4f0ff", "#8460d5", "Resource Capability ValueStream CourseOfAction"),
        new Group("ArchiMate · Business", "business", "#fff6e3", "#b77823", "BusinessActor BusinessRole BusinessCollaboration BusinessInterface BusinessProcess BusinessFunction BusinessInteraction BusinessEvent BusinessService BusinessObject Contract Representation Product"),
        new Group("ArchiMate · Application", "application", "#eaf5ff", "#3f7eb9", "ApplicationComponent ApplicationCollaboration ApplicationInterface ApplicationFunction ApplicationInteraction ApplicationProcess ApplicationEvent ApplicationService DataObject"),
        new Group("ArchiMate · Technology & Physical", "technology", "#e9f8f1", "#368474", "Node Device SystemSoftware TechnologyCollaboration TechnologyInterface Path CommunicationNetwork TechnologyFunction TechnologyProcess TechnologyInteraction TechnologyEvent TechnologyService Artifact Equipment Facility DistributionNetwork Material"),
        new Group("ArchiMate · Motivation", "motivation", "#f4effb", "#9160ae", "Stakeholder Driver Assessment Goal Outcome Principle Requirement Constraint Meaning Value"),
        new Group("ArchiMate · Implementation & Migration", "migration", "#fcecf1", "#c05c80", "WorkPackage Deliverable ImplementationEvent Plateau Gap"),
        new Group("ArchiMate · Other", "other", "#f0f3f8", "#7686a0", "Grouping Location AndJunction OrJunction"),
        new Group("BPMN · Activities", "activity", "#e9f5ff", "#427bc1", "Task UserTask ServiceTask ManualTask ScriptTask BusinessRuleTask SendTask ReceiveTask StandardLoopTask SequentialMultiInstanceTask ParallelMultiInstanceTask CompensationTask SubProcess CollapsedSubProcess EventSubProcess Transaction AdHocSubProcess CallActivity ChoreographyTask SubChoreography CallChoreography"),
        new Group("BPMN · Events", "event", "#e7f7f4", "#25877b", eventTypes()),
        new Group("BPMN · Gateways", "gateway", "#fff4dc", "#b47a25", "ExclusiveGateway ParallelGateway InclusiveGateway EventBasedGateway ExclusiveEventBasedGateway ParallelEventBasedGateway ComplexGateway"),
        new Group("BPMN · Participants & Data", "participant", "#f0edff", "#7765bf", "Pool BlackBoxPool Lane DataObjectReference CollectionDataObject DataStoreReference DataInput DataOutput Message TextAnnotation Group Conversation SubConversation CallConversation"),
        new Group("Sequence · UML", "sequence", "#cddaff", "#405d9d", "Lifeline SequenceActor SequenceRounded SequenceBoundary SequenceControl SequenceEntity SequenceDatabase SequenceQueue SequenceCollections SequenceIcon SequenceGate Activation InteractionFrame SequenceNote SequenceBranch SequenceBox SequenceReference SequenceDivider SequenceGroup SequenceLifetime"),
        new Group("Draw.io · Free shapes", "free", "#edf2fb", "#5c6f8d",
            "Rectangle RoundedRectangle Ellipse Diamond Triangle Hexagon Parallelogram Cylinder Document Text GroupFrame ImageShape"),
        new Group("Data · Entities", "erd", "#d9eee8", "#487667", "Entity"),
        new Group("Documents · Markdown", "markdown", "#f4f0ff", "#65619a", "MarkdownDocument"),
        new Group("Primitives · Diagram annotations", "annotation", "#ffffff", "#5c6f8d", ANNOTATIONS)
    );

    static final String DEFAULT_VERSION = "3.2";
    static final String VERSION_4 = "4";
    static final Map<String,String> MERGED_TYPES = mergedTypes();
    static final List<String> PATH_STRUCTURE = List.of("Node", "Device", "SystemSoftware", "TechnologyCollaboration", "Equipment", "Facility");
    static final Set<String> REMOVED_TYPES = Set.of("Contract", "Constraint", "Gap", "Representation",
        "BusinessInteraction", "ApplicationInteraction", "TechnologyInteraction");
    static final Map<String,List<Group>> PROFILES = Map.of(DEFAULT_VERSION, GROUPS, VERSION_4, versionFourGroups());

    private static Map<String,String> mergedTypes() {
        var result = new LinkedHashMap<String,String>();
        for (var domain : List.of("Business", "Application", "Technology")) {
            for (var kind : List.of("Service", "Process", "Function", "Event", "Collaboration")) result.put(domain + kind, kind);
        }
        result.put("ImplementationEvent", "Event");
        result.put("BusinessRole", "Role");
        return Map.copyOf(result);
    }

    private static List<Group> versionFourGroups() {
        var result = new ArrayList<Group>();
        var domains = Map.of("common", 0, "business", 1, "application", 2, "technology", 3,
                "strategy", 4, "motivation", 5, "migration", 6);
        for (var group : GROUPS) {
            if (!group.name().startsWith("ArchiMate")) { result.add(group); continue; }
            if (group.key().equals("other")) {
                result.add(new Group("ArchiMate · Common", "common", group.fill(), group.border(),
                        "Service Process Function Event Role Collaboration Location Path AndJunction OrJunction Grouping"));
                continue;
            }
            var types = group.types().stream().filter(type -> !REMOVED_TYPES.contains(type)
                    && !MERGED_TYPES.containsKey(type) && !type.equals("Path")).toList();
            var name = switch (group.key()) {
                case "technology" -> "ArchiMate · Technology";
                case "migration" -> "ArchiMate · Implementation";
                default -> group.name();
            };
            result.add(new Group(name, group.key(), group.fill(), group.border(), types));
        }
        result.sort(java.util.Comparator.comparingInt(group -> domains.getOrDefault(group.key(), domains.size())));
        return List.copyOf(result);
    }

    static boolean annotation(String kind) {
        return kind != null && ANNOTATIONS.contains(kind);
    }

    static boolean supports(String version, String family, String kind) {
        return PROFILES.get(version).stream().anyMatch(group -> group.key().equals(family) && group.types().contains(kind));
    }

    static final List<String> ARCHIMATE_LINKS = List.of(
        "Composition", "Aggregation", "Assignment", "Realization", "Serving", "Access",
        "Influence", "Association", "Triggering", "Flow", "Specialization"
    );
    static final List<String> BPMN_LINKS = List.of("SequenceFlow", "ConditionalSequenceFlow", "DefaultSequenceFlow", "MessageFlow", "DataAssociation", "ConversationLink");

    static final Set<String> SEQUENCE_PARTICIPANTS = Set.of("Lifeline","SequenceActor","SequenceRounded","SequenceBoundary","SequenceControl","SequenceEntity","SequenceDatabase","SequenceQueue","SequenceCollections","SequenceIcon","SequenceGate","Activation");
    static final List<String> SEQUENCE_LINKS = List.of("SynchronousMessage", "AsynchronousMessage", "ReturnMessage", "CreateMessage", "DestroyMessage");

    private static List<String> eventTypes() {
        var events = new ArrayList<>(List.of("StartEvent", "IntermediateCatchEvent", "IntermediateThrowEvent", "BoundaryEvent", "EndEvent"));
        appendEvents(events, "StartEvent", "Message Timer Conditional Signal Multiple ParallelMultiple Error Escalation Compensation");
        appendEvents(events, "StartEvent", "NonInterruptingMessage NonInterruptingTimer NonInterruptingConditional NonInterruptingSignal NonInterruptingMultiple NonInterruptingParallelMultiple NonInterruptingEscalation");
        appendEvents(events, "IntermediateCatchEvent", "Message Timer Conditional Link Signal Multiple ParallelMultiple");
        appendEvents(events, "IntermediateThrowEvent", "Message Escalation Link Compensation Signal Multiple");
        appendEvents(events, "BoundaryEvent", "Message Timer Conditional Signal Multiple ParallelMultiple Error Escalation Cancel Compensation");
        appendEvents(events, "BoundaryEvent", "NonInterruptingMessage NonInterruptingTimer NonInterruptingConditional NonInterruptingSignal NonInterruptingMultiple NonInterruptingParallelMultiple NonInterruptingEscalation");
        appendEvents(events, "EndEvent", "Message Escalation Error Cancel Compensation Signal Terminate Multiple");
        return List.copyOf(events);
    }

    private static void appendEvents(List<String> target, String phase, String triggers) {
        for (var trigger : triggers.split(" ")) target.add(trigger + phase);
    }

    static String title(String type) {
        return type.replaceAll("(?<=[a-z0-9])(?=[A-Z])", " ");
    }

    static String archimateFamily(String type) {
        return GROUPS.stream().filter(group -> group.name().startsWith("ArchiMate"))
            .filter(group -> group.types().contains(type)).map(Group::key).findFirst().orElse("other");
    }

    private Notation() {}
}
