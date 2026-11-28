package org.eclipse.sirius.web.archistudio;

import java.util.ArrayList;
import java.util.List;

final class Notation {
    record Group(String name, String key, String fill, String border, List<String> types) {
        Group(String name, String key, String fill, String border, String types) {
            this(name, key, fill, border, List.of(types.split(" ")));
        }
    }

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
        new Group("Sequence · UML", "sequence", "#cddaff", "#405d9d", "Lifeline SequenceActor Activation InteractionFrame SequenceNote"),
        new Group("Draw.io · Free shapes", "free", "#edf2fb", "#5c6f8d",
            "Rectangle RoundedRectangle Ellipse Diamond Triangle Hexagon Parallelogram Cylinder Document Text GroupFrame Note ImageShape")
    );

    static final List<String> ARCHIMATE_LINKS = List.of(
        "Composition", "Aggregation", "Assignment", "Realization", "Serving", "Access",
        "Influence", "Association", "Triggering", "Flow", "Specialization"
    );
    static final List<String> BPMN_LINKS = List.of("SequenceFlow", "ConditionalSequenceFlow", "DefaultSequenceFlow", "MessageFlow", "DataAssociation", "ConversationLink");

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
