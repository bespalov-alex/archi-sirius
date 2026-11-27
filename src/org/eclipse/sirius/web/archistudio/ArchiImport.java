package org.eclipse.sirius.web.archistudio;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import javax.xml.XMLConstants;
import org.eclipse.emf.ecore.EObject;
import org.w3c.dom.Element;
import tools.jackson.databind.json.JsonMapper;

final class ArchiImport {
    static final String NAMESPACE = "http://www.archimatetool.com/archimate";
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private record Occurrence(EObject node, double x, double y, double width, double height) {}

    ExchangeImport.Imported read(Element model) {
        var version = model.getAttribute("version");
        if (!version.isEmpty() && !version.matches("5[.]\\d+[.]\\d+")) {
            throw new IllegalArgumentException("Unsupported Archi model version: " + version + ". Expected a 5.x model.");
        }
        var concepts = new LinkedHashMap<String, Element>();
        var relations = new LinkedHashMap<String, Element>();
        var views = new ArrayList<Element>();
        for (var element : descendants(model, "element")) {
            var type = type(element);
            var id = element.getAttribute("id");
            if (id.isBlank() || type.isBlank()) continue;
            if ("ArchimateDiagramModel".equals(type)) views.add(element);
            else if (type.endsWith("Relationship")) relations.put(id, element);
            else if (!type.endsWith("DiagramModel")) concepts.put(id, element);
        }

        var sheets = new ArrayList<EObject>();
        var overview = Model.create(Model.SHEET, name(model, "Archi model"));
        metadata(overview, model, model.getAttribute("id"));
        var canonical = new LinkedHashMap<String, EObject>();
        concepts.forEach((id, item) -> canonical.put(id, addNode(overview, item, type(item), id)));
        int skipped = 0;
        for (var relation : relations.values()) {
            var source = canonical.get(relation.getAttribute("source"));
            var target = canonical.get(relation.getAttribute("target"));
            if (source == null || target == null) skipped++;
            else addLink(overview, relation, source, target);
        }
        sheets.add(overview);

        for (var view : views) {
            var sheet = Model.create(Model.SHEET, name(view, "Archi view"));
            metadata(sheet, view, view.getAttribute("id"));
            var occurrences = new LinkedHashMap<String, Occurrence>();
            collectNodes(view, sheet, null, concepts, occurrences);
            for (var edge : descendants(view, "sourceConnection")) {
                var source = occurrences.get(edge.getAttribute("source"));
                var target = occurrences.get(edge.getAttribute("target"));
                if (source == null || target == null) {
                    skipped++;
                    continue;
                }
                var definition = relations.getOrDefault(edge.getAttribute("archimateRelationship"), edge);
                var link = addLink(sheet, definition, source.node(), target.node());
                var points = new ArrayList<Workbench.Point>();
                for (var bend : children(edge, "bendpoint")) {
                    points.add(new Workbench.Point(source.x() + source.width() / 2 + number(bend, "startX", 0),
                        source.y() + source.height() / 2 + number(bend, "startY", 0)));
                }
                if (!points.isEmpty()) Model.set(link, "route", JSON.writeValueAsString(new Workbench.Route(points, null, null, null)));
            }
            sheets.add(sheet);
        }
        var report = new ArrayList<String>();
        report.add("Imported Archi " + version + ": " + concepts.size() + " elements, " + relations.size()
            + " relationships, " + views.size() + " views.");
        if (skipped > 0) report.add("Skipped " + skipped + " connections whose endpoints are unsupported or missing.");
        return new ExchangeImport.Imported(sheets, report);
    }

    private void collectNodes(Element parent, EObject sheet, Occurrence container,
                              Map<String, Element> concepts, Map<String, Occurrence> occurrences) {
        for (var child : children(parent, "child")) {
            var id = child.getAttribute("id");
            var reference = child.getAttribute("archimateElement");
            var definition = concepts.get(reference);
            var kind = definition == null ? "Grouping" : type(definition);
            var node = addNode(sheet, definition == null ? child : definition, kind, definition == null ? id : reference);
            if (definition == null && "Note".equals(type(child))) {
                var content = children(child, "content").stream().findFirst().map(Element::getTextContent).orElse("");
                if (!content.isBlank()) Model.set(node, "name", content.strip().lines().findFirst().orElse("Note"));
            }
            var bounds = children(child, "bounds").stream().findFirst().orElse(null);
            var x = number(bounds, "x", 0) + (container == null ? 0 : container.x());
            var y = number(bounds, "y", 0) + (container == null ? 0 : container.y());
            var width = Math.max(24, number(bounds, "width", 120));
            var height = Math.max(24, number(bounds, "height", 55));
            Model.set(node, "exchangeBounds", x + ", " + y + ", " + width + ", " + height);
            if (container != null) Model.set(node, "parent", container.node());
            var fill = child.getAttribute("fillColor");
            var ink = child.getAttribute("fontColor");
            var horizontal = switch (child.getAttribute("textAlignment")) {
                case "1" -> "left";
                case "4" -> "right";
                default -> null;
            };
            var style = new Workbench.Style(color(fill), color(ink), null, null, horizontal, null, null);
            if (style.fill() != null || style.ink() != null || horizontal != null) Model.set(node, "style", JSON.writeValueAsString(style));
            if ("1".equals(child.getAttribute("type"))) Model.set(node, "presentation", "symbol");
            var occurrence = new Occurrence(node, x, y, width, height);
            if (!id.isBlank()) occurrences.put(id, occurrence);
            collectNodes(child, sheet, occurrence, concepts, occurrences);
        }
    }

    private EObject addNode(EObject sheet, Element definition, String kind, String id) {
        var node = Model.create(Model.NODE, name(definition, Notation.title(kind)));
        metadata(node, definition, id);
        Model.set(node, "kind", kind);
        Model.set(node, "family", Notation.archimateFamily(kind));
        Model.children(sheet, "elements").add(node);
        return node;
    }

    private EObject addLink(EObject sheet, Element definition, EObject source, EObject target) {
        var kind = type(definition).replaceFirst("Relationship$", "");
        if (!Notation.ARCHIMATE_LINKS.contains(kind)) kind = "Association";
        var link = Model.create(Model.LINK, definition.getAttribute("name"));
        metadata(link, definition, definition.getAttribute("id"));
        Model.set(link, "kind", kind);
        Model.set(link, "source", source);
        Model.set(link, "target", target);
        Model.children(sheet, "relationships").add(link);
        return link;
    }

    private void metadata(EObject object, Element definition, String id) {
        Model.set(object, "externalId", id);
        if (definition.hasAttribute("documentation")) Model.set(object, "documentation", definition.getAttribute("documentation"));
        else children(definition, "documentation").stream().findFirst()
            .ifPresent(value -> Model.set(object, "documentation", value.getTextContent().strip()));
    }

    private String color(String value) { return value.matches("#[a-fA-F0-9]{6}") ? value : null; }

    private String type(Element element) {
        var type = element.getAttributeNS(XMLConstants.W3C_XML_SCHEMA_INSTANCE_NS_URI, "type");
        return type.substring(type.indexOf(':') + 1);
    }

    private String name(Element element, String fallback) {
        var name = element.getAttribute("name");
        return name.isBlank() ? fallback : name;
    }

    private double number(Element element, String attribute, double fallback) {
        if (element == null || !element.hasAttribute(attribute)) return fallback;
        try {
            var value = Double.parseDouble(element.getAttribute(attribute));
            return Double.isFinite(value) && Math.abs(value) < 100000 ? value : fallback;
        } catch (NumberFormatException exception) {
            return fallback;
        }
    }

    private List<Element> children(Element parent, String name) {
        var list = new ArrayList<Element>();
        for (var child = parent.getFirstChild(); child != null; child = child.getNextSibling()) {
            if (child instanceof Element element && name.equals(element.getLocalName())) list.add(element);
        }
        return list;
    }

    private List<Element> descendants(Element parent, String name) {
        var matches = parent.getElementsByTagName(name);
        var list = new ArrayList<Element>();
        for (int i = 0; i < matches.getLength(); i++) list.add((Element) matches.item(i));
        return list;
    }
}
