package org.eclipse.sirius.web.archistudio;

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
        new Group("BPMN · Activities", "activity", "#e9f5ff", "#427bc1", "Task UserTask ServiceTask ManualTask ScriptTask BusinessRuleTask SendTask ReceiveTask SubProcess CallActivity"),
        new Group("BPMN · Events", "event", "#e7f7f4", "#25877b", "StartEvent IntermediateCatchEvent IntermediateThrowEvent EndEvent BoundaryEvent"),
        new Group("BPMN · Gateways", "gateway", "#fff4dc", "#b47a25", "ExclusiveGateway ParallelGateway InclusiveGateway EventBasedGateway ComplexGateway"),
        new Group("BPMN · Participants & Data", "participant", "#f0edff", "#7765bf", "Pool Lane DataObjectReference DataStoreReference TextAnnotation Group"),
        new Group("Sequence · UML", "sequence", "#cddaff", "#405d9d", "Lifeline SequenceActor Activation InteractionFrame SequenceNote")
    );

    static final List<String> ARCHIMATE_LINKS = List.of(
        "Composition", "Aggregation", "Assignment", "Realization", "Serving", "Access",
        "Influence", "Association", "Triggering", "Flow", "Specialization"
    );
    static final List<String> BPMN_LINKS = List.of("SequenceFlow", "MessageFlow", "DataAssociation");

    static final List<String> SEQUENCE_LINKS = List.of("SynchronousMessage", "AsynchronousMessage", "ReturnMessage", "CreateMessage", "DestroyMessage");

    static String title(String type) {
        return type.replaceAll("(?<=[a-z0-9])(?=[A-Z])", " ");
    }

    static String archimateFamily(String type) {
        return GROUPS.stream().filter(group -> group.name().startsWith("ArchiMate"))
            .filter(group -> group.types().contains(type)).map(Group::key).findFirst().orElse("other");
    }

    private Notation() {}
}
