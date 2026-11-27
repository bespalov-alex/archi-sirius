package org.eclipse.sirius.web.archistudio;

import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;
import org.eclipse.sirius.components.view.UserColor;
import org.eclipse.sirius.components.view.View;
import org.eclipse.sirius.components.view.ViewFactory;
import org.eclipse.sirius.components.view.builder.generated.diagram.DiagramBuilders;
import org.eclipse.sirius.components.view.builder.generated.view.ViewBuilders;
import org.eclipse.sirius.components.view.diagram.*;

final class StudioView {
    private final DiagramBuilders diagram = new DiagramBuilders();
    private final ViewBuilders operations = new ViewBuilders();
    private final View view = ViewFactory.eINSTANCE.createView();
    private final org.eclipse.sirius.components.view.ColorPalette colors = ViewFactory.eINSTANCE.createColorPalette();

    View create() {
        colors.setName("Archi Studio");
        view.getColorPalettes().add(colors);
        var ink = color("Ink", "#213047");
        var line = color("Connector", "#546882");
        var canvas = color("Canvas", "#fafbff");
        var sheet = diagram.newDiagramDescription()
            .name("ArchiMate + BPMN")
            .domainType("archistudio::Sheet")
            .titleExpression("aql:self.name")
            .style(diagram.newDiagramStyleDescription().background(canvas).build())
            .toolbar(diagram.newDiagramToolbar().expandedByDefault(true).build())
            .build();
        view.getDescriptions().add(sheet);

        var palette = diagram.newDiagramPalette().build();
        sheet.setPalette(palette);
        var architecture = new ArrayList<NodeDescription>();
        var process = new ArrayList<NodeDescription>();
        for (var group : Notation.GROUPS) {
            var section = diagram.newDiagramToolSection().name(group.name()).build();
            var node = node(group, ink);
            sheet.getNodeDescriptions().add(node);
            (group.name().startsWith("ArchiMate") ? architecture : process).add(node);
            for (String kind : group.types()) {
                section.getNodeTools().add(createNode(group, kind));
            }
            palette.getToolSections().add(section);
        }

        for (String kind : Notation.ARCHIMATE_LINKS) addEdge(sheet, kind, architecture, architecture, line);
        for (String kind : Notation.BPMN_LINKS) addEdge(sheet, kind, process, process, line);
        addEdge(sheet, "Other", architecture, architecture, line);
        var all = List.copyOf(sheet.getNodeDescriptions());
        addEdge(sheet, "CrossNotationLink", all, all, line);
        attachConnectionTools(architecture, architecture, "ArchiMate relationships", Notation.ARCHIMATE_LINKS);
        attachConnectionTools(process, process, "BPMN flows", Notation.BPMN_LINKS);
        attachConnectionTools(architecture, process, "Link to BPMN", List.of("CrossNotationLink"));
        attachConnectionTools(process, architecture, "Link to ArchiMate", List.of("CrossNotationLink"));
        return view;
    }

    private NodeDescription node(Notation.Group group, UserColor ink) {
        var background = color(group.key() + " fill", group.fill());
        var border = color(group.key() + " border", group.border());
        var card = diagram.newRectangularNodeStyleDescription()
            .background(background).borderColor(border).borderSize(1).borderRadius(12)
            .borderLineStyle(LineStyle.SOLID).build();
        var node = diagram.newNodeDescription()
            .name(group.key()).domainType("archistudio::Element")
            .semanticCandidatesExpression("aql:self.elements->select(n | n.family = '" + group.key() + "')")
            .synchronizationPolicy(SynchronizationPolicy.SYNCHRONIZED)
            .defaultWidthExpression("168").defaultHeightExpression("66").userResizable(UserResizableDirection.BOTH)
            .style(card)
            .palette(diagram.newNodePalette().labelEditTool(rename()).deleteTool(delete()).build())
            .build();

        if (group.key().equals("event") || group.key().equals("gateway")) {
            var shape = diagram.newImageNodeStyleDescription()
                .shape("aql:'/archistudio/' + self.kind + '.svg'")
                .borderSize(0).build();
            node.setStyle(shape);
            node.setDefaultWidthExpression("44");
            node.setDefaultHeightExpression("44");
            node.setKeepAspectRatio(true);
            node.getOutsideLabels().add(diagram.newOutsideLabelDescription()
                .labelExpression("aql:self.name")
                .style(diagram.newOutsideLabelStyle().fontSize(12).labelColor(ink).borderSize(0).build()).build());
        } else {
            node.setInsideLabel(diagram.newInsideLabelDescription()
                .labelExpression("aql:'«' + self.kind + '»' + '\\n' + self.name")
                .style(diagram.newInsideLabelStyle().fontSize(13).labelColor(ink).borderSize(0).build()).build());
        }
        return node;
    }

    private NodeTool createNode(Notation.Group group, String kind) {
        var initialize = operations.newChangeContext().expression("aql:created")
            .children(value("name", "'New " + Notation.title(kind) + "'"),
                      value("kind", "'" + kind + "'"), value("family", "'" + group.key() + "'"))
            .build();
        return diagram.newNodeTool().name(Notation.title(kind))
            .body(operations.newCreateInstance().typeName("archistudio::Element")
                .referenceName("elements").variableName("created").children(initialize).build())
            .build();
    }

    private void addEdge(DiagramDescription sheet, String kind, List<NodeDescription> sources,
                         List<NodeDescription> targets, UserColor line) {
        var source = switch (kind) {
            case "Composition" -> ArrowStyle.FILL_DIAMOND;
            case "Aggregation" -> ArrowStyle.DIAMOND;
            case "Assignment" -> ArrowStyle.FILL_CIRCLE;
            case "MessageFlow" -> ArrowStyle.CIRCLE;
            default -> ArrowStyle.NONE;
        };
        var target = switch (kind) {
            case "Realization", "Specialization", "MessageFlow" -> ArrowStyle.INPUT_CLOSED_ARROW;
            case "Triggering", "Flow", "SequenceFlow", "Assignment" -> ArrowStyle.INPUT_FILL_CLOSED_ARROW;
            case "Association", "Composition", "Aggregation", "CrossNotationLink" -> ArrowStyle.NONE;
            default -> ArrowStyle.INPUT_ARROW;
        };
        var stroke = switch (kind) {
            case "Realization", "Access", "Influence", "Flow", "MessageFlow", "CrossNotationLink" -> LineStyle.DASH;
            case "DataAssociation" -> LineStyle.DOT;
            default -> LineStyle.SOLID;
        };
        var style = diagram.newEdgeStyle().color(line).edgeWidth(2).lineStyle(stroke)
            .sourceArrowStyle(source).targetArrowStyle(target).fontSize(11).borderSize(0).build();
        var edge = diagram.newEdgeDescription().name(kind)
            .domainType("archistudio::Relationship").isDomainBasedEdge(true)
            .semanticCandidatesExpression("aql:self.relationships->select(r | r.kind = '" + kind + "')")
            .sourceExpression("aql:self.source").targetExpression("aql:self.target")
            .centerLabelExpression("aql:self.name")
            .style(style).palette(diagram.newEdgePalette().centerLabelEditTool(rename()).deleteTool(delete()).build())
            .build();
        edge.getSourceDescriptions().addAll(sources);
        edge.getTargetDescriptions().addAll(targets);
        sheet.getEdgeDescriptions().add(edge);
    }

    private void attachConnectionTools(List<NodeDescription> sources, List<NodeDescription> targets,
                                       String title, List<String> kinds) {
        for (var source : sources) {
            var palette = diagram.newNodePalette().build();
            for (var kind : kinds) {
                var initialize = operations.newChangeContext().expression("aql:connection")
                    .children(value("source", "semanticEdgeSource"), value("target", "semanticEdgeTarget"),
                              value("kind", "'" + kind + "'"), value("name", "'" + Notation.title(kind) + "'"))
                    .build();
                var create = operations.newCreateInstance().typeName("archistudio::Relationship")
                    .referenceName("relationships").variableName("connection").children(initialize).build();
                palette.getNodeTools().add(diagram.newNodeTool().name(Notation.title(kind))
                    .body(operations.newChangeContext().expression("aql:semanticEdgeSource.eContainer()")
                        .children(create).build()).build());
            }
            String families = targets.stream().map(target -> "'" + target.getName() + "'")
                .collect(Collectors.joining(", "));
            var tool = diagram.newEdgeTool().name(title).palette(palette)
                .preconditionExpression("aql:Sequence{" + families + "}->includes(semanticEdgeTarget.family)")
                .build();
            tool.getTargetElementDescriptions().addAll(targets);
            source.getEdgeTools().add(tool);
        }
    }

    private LabelEditTool rename() {
        return diagram.newLabelEditTool().name("Rename").initialDirectEditLabelExpression("aql:self.name")
            .body(value("name", "newLabel")).build();
    }

    private DeleteTool delete() {
        return diagram.newDeleteTool().name("Delete")
            .body(operations.newChangeContext().expression("aql:self.defaultDelete()").build()).build();
    }

    private org.eclipse.sirius.components.view.SetValue value(String feature, String expression) {
        return operations.newSetValue().featureName(feature).valueExpression("aql:" + expression).build();
    }

    private UserColor color(String name, String hex) {
        var color = ViewFactory.eINSTANCE.createFixedColor();
        color.setName(name);
        color.setValue(hex);
        colors.getColors().add(color);
        return color;
    }
}
