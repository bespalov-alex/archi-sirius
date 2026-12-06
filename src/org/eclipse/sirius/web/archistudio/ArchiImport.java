package org.eclipse.sirius.web.archistudio;

import java.util.ArrayDeque;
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
    private record Pending(Element occurrence, Element definition) {}
    private record Occurrence(EObject node, double x, double y, double width, double height) {}

    ExchangeImport.Imported read(Element model) {
        var version = model.getAttribute("version");
        if (!version.isEmpty() && !version.matches("5[.]\\d+[.]\\d+")) {
            throw new IllegalArgumentException(Messages.get("unsupported.archi.model.version.0.expected.a.5.x.model", version));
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
        var overview = Model.create(Model.CATALOG, name(model, "Archi model"));
        metadata(overview, model, Model.CATALOG_ID);
        ExchangeImport.source(overview,model,"archi");
        var canonical = new LinkedHashMap<String, EObject>();
        concepts.forEach((id, item) -> canonical.put(id, addNode(overview, item, type(item), id)));
        var folders = new ArrayList<Workbench.Folder>();
        for (var folder : descendants(model, "folder")) {
            var path = new ArrayList<>(folderPath(folder));
            var folderName = folder.getAttribute("name");
            if (!folderName.isBlank() && !"diagrams".equals(folder.getAttribute("type"))) path.add(folderName);
            if (!path.isEmpty()) folders.add(new Workbench.Folder(viewFolder(folder) ? "views" : "archimate", path));
        }
        Model.set(overview, "folders", JSON.writeValueAsString(folders));
        int skipped = connect(overview, relations.values().stream().map(link -> new Pending(link, link)).toList(),
            canonical, Map.of());
        sheets.add(overview);

        for (var view : views) {
            var sheet = Model.create(Model.SHEET, name(view, "Archi canvas"));
            metadata(sheet, view, view.getAttribute("id"));
            var occurrences = new LinkedHashMap<String, Occurrence>();
            collectNodes(view, sheet, null, concepts, occurrences);
            var endpoints = new LinkedHashMap<String, EObject>();
            occurrences.forEach((id, occurrence) -> endpoints.put(id, occurrence.node()));
            var pending = descendants(view, "sourceConnection").stream()
                .map(edge -> new Pending(edge, relations.getOrDefault(edge.getAttribute("archimateRelationship"), edge))).toList();
            skipped += connect(sheet, pending, endpoints, occurrences);
            sheets.add(sheet);
        }
        var report = new ArrayList<String>();
        report.add(Messages.get("imported.archi.0.1.elements.2.relationships.3.views", version, concepts.size(), relations.size(), views.size()));
        if (skipped > 0) report.add(Messages.get("skipped.0.connections.whose.endpoints.are.unsupported.or.missing", skipped));
        return new ExchangeImport.Imported(name(model, "Archi model"), sheets, report);
    }

    private int connect(EObject sheet, List<Pending> links, Map<String, EObject> endpoints, Map<String, Occurrence> positions) {
        var pending = new ArrayList<>(links);
        while (!pending.isEmpty()) {
            int prior = pending.size();
            var iterator = pending.iterator();
            while (iterator.hasNext()) {
                var entry = iterator.next();
                var edge = entry.occurrence();
                var sourceId = edge.getAttribute("source");
                var source = endpoints.get(sourceId);
                var target = endpoints.get(edge.getAttribute("target"));
                if (source == null || target == null) continue;
                var link = addLink(sheet, entry.definition(), source, target);
                var label = children(edge, "feature").stream().filter(f -> "labelExpression".equals(f.getAttribute("name")))
                    .map(f -> f.getAttribute("value")).findFirst().orElse("");
                var geometry=children(edge,"feature").stream().filter(f->"archiSiriusLabel".equals(f.getAttribute("name"))).findFirst();
                if (!label.isEmpty() || geometry.isPresent() || edge.hasAttribute("textPosition")) {
                    Double position=switch(edge.getAttribute("textPosition")){case "0"->0.0;case "1"->0.5;case "2"->1.0;default->null;};
                    var format=geometry.isPresent()?JSON.readValue(geometry.get().getAttribute("value"),Workbench.TextFormat.class)
                        : new Workbench.TextFormat(null,null,null,null,null,null,position,null,null,null,null);
                    var props = children(entry.definition(),"property").stream().map(p -> new Workbench.Property(p.getAttribute("key"),p.getAttribute("value"))).toList();
                    Model.set(link,"details",JSON.writeValueAsString(new Workbench.Details(label.isEmpty()?null:label,props,folderPath(entry.definition()),null,format,null,null,null)));
                }
                outline(link, edge);
                endpoints.put(edge.getAttribute("id"), link);
                var position = positions.get(sourceId);
                if (position != null) {
                    var points = children(edge, "bendpoint").stream().map(bend -> new Workbench.Point(
                        position.x() + position.width() / 2 + number(bend, "startX", 0),
                        position.y() + position.height() / 2 + number(bend, "startY", 0))).toList();
                    var other = positions.get(edge.getAttribute("target"));
                    Workbench.Anchor start = null, end = null;
                    if (other != null && other != position) {
                        var reference = new Workbench.Point(
                            (Math.max(position.x(), other.x()) + Math.min(position.x()+position.width(), other.x()+other.width())) / 2,
                            (Math.max(position.y(), other.y()) + Math.min(position.y()+position.height(), other.y()+other.height())) / 2);
                        start = attachment(position, points.isEmpty() ? reference : points.getFirst(), edge.getAttribute("sourceAnchor"));
                        end = attachment(other, points.isEmpty() ? reference : points.getLast(), edge.getAttribute("targetAnchor"));
                    }
                    if (start != null || !points.isEmpty()) Model.set(link, "route", JSON.writeValueAsString(new Workbench.Route(points, start, end, null, true)));
                }
                ExchangeImport.exchange(link,new Workbench.Exchange(edge.getAttribute("id"),null,"archi",null));
                iterator.remove();
            }
            if (pending.size() == prior) break;
        }
        return pending.size();
    }

    private Workbench.Anchor attachment(Occurrence box, Workbench.Point reference, String explicit) {
        double x = (reference.x()-box.x())/box.width(), y = (reference.y()-box.y())/box.height();
        var pair = explicit.replace("(", "").replace(")", "").split(",");
        if (pair.length == 2) {
            try {
                double ax = Double.parseDouble(pair[0]), ay = Double.parseDouble(pair[1]);
                if (ax >= 0 && ax <= 1 && ay >= 0 && ay <= 1) { x=ax; y=ay; }
            } catch (NumberFormatException ignored) { /* Fall back to the view geometry. */ }
        }
        if (Math.abs(x-.5) > Math.abs(y-.5))
            return new Workbench.Anchor(x < .5 ? "left" : "right", Math.clamp(y,0,1), true);
        return new Workbench.Anchor(y < .5 ? "top" : "bottom", Math.clamp(x,0,1), true);
    }

    private void collectNodes(Element parent, EObject sheet, Occurrence container,
                              Map<String, Element> concepts, Map<String, Occurrence> occurrences) {
        for (var child : children(parent, "child")) {
            var id = child.getAttribute("id");
            var reference = child.getAttribute("archimateElement");
            var definition = concepts.get(reference);
            var kind = definition == null ? switch (type(child)) {
                case "Note" -> "Note";
                case "Group", "DiagramModelGroup" -> "VisualGroup";
                default -> "Grouping";
            } : type(definition);
            var node = addNode(sheet, definition == null ? child : definition, kind, definition == null ? id : reference);
            if (definition == null && "Note".equals(type(child))) {
                var content = children(child, "content").stream().findFirst().map(Element::getTextContent).orElse("");
                Model.set(node, "name", child.hasAttribute("name") ? child.getAttribute("name") : content);
                var details = Model.text(node,"details");
                var d = details.isBlank() ? new Workbench.Details(null,null,null,null) : JSON.readValue(details,Workbench.Details.class);
                Model.set(node,"details",JSON.writeValueAsString(new Workbench.Details(content,d.properties(),d.folder(),d.z())));
            }
            var bounds = children(child, "bounds").stream().findFirst().orElse(null);
            var x = number(bounds, "x", 0) + (container == null ? 0 : container.x());
            var y = number(bounds, "y", 0) + (container == null ? 0 : container.y());
            var width = Math.max(1, number(bounds, "width", 120));
            var height = Math.max(1, number(bounds, "height", 55));
            Model.set(node, "exchangeBounds", x + ", " + y + ", " + width + ", " + height);
            if (container != null) Model.set(node, "parent", container.node());
            var fill = child.getAttribute("fillColor");
            var ink = child.getAttribute("fontColor");
            var horizontal = switch (child.getAttribute("textAlignment")) {
                case "1" -> "left";
                case "4" -> "right";
                default -> null;
            };
            var style = new Workbench.Style(color(fill), color(ink), null, null, horizontal, switch(child.getAttribute("textPosition")) { case "1" -> "middle"; case "2" -> "bottom"; default -> "top"; }, null);
            Model.set(node, "style", JSON.writeValueAsString(style));
            outline(node, child);
            ExchangeImport.exchange(node,new Workbench.Exchange(id,null,"archi",null));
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
        Model.set(node, "family", Notation.annotation(kind) ? "annotation" : Notation.archimateFamily(kind));
        Model.children(sheet, "elements").add(node);
        return node;
    }

    private EObject addLink(EObject sheet, Element definition, EObject source, EObject target) {
        var kind = type(definition).replaceFirst("Relationship$", "");
        if (!Notation.ARCHIMATE_LINKS.contains(kind)) kind = "Association";
        var link = Model.create(Model.LINK, definition.getAttribute("name"));
        metadata(link, definition, definition.getAttribute("id"));
        Model.set(link, "kind", kind);
        Model.set(link, source.eClass() == Model.LINK ? "sourceLink" : "source", source);
        Model.set(link, target.eClass() == Model.LINK ? "targetLink" : "target", target);
        Model.children(sheet, "relationships").add(link);
        return link;
    }

    private void metadata(EObject object, Element definition, String id) {
        Model.set(object, "externalId", id);
        var properties = children(definition, "property").stream()
            .map(property -> new Workbench.Property(property.getAttribute("key"), property.getAttribute("value"))).toList();
        var folder = folderPath(definition);
        if (!folder.isEmpty() || !properties.isEmpty()) {
            Model.set(object, "details", JSON.writeValueAsString(new Workbench.Details(null, properties, folder, null)));
        }
        if (definition.hasAttribute("documentation")) Model.set(object, "documentation", definition.getAttribute("documentation"));
        else children(definition, "documentation").stream().findFirst()
            .ifPresent(value -> Model.set(object, "documentation", value.getTextContent().strip()));
    }

    private void outline(EObject object, Element occurrence) {
        var color = color(occurrence.getAttribute("lineColor"));
        Double width = occurrence.hasAttribute("lineWidth") ? Math.clamp(number(occurrence, "lineWidth", 1), .5, 12) : null;
        if (width == null && color == null) return;
        var raw = Model.text(object, "details");
        var old = raw == null || raw.isBlank() ? new Workbench.Details(null,null,null,null) : JSON.readValue(raw, Workbench.Details.class);
        var line = new Workbench.LineStyle(color, width, null);
        Model.set(object, "details", JSON.writeValueAsString(new Workbench.Details(old.label(),old.properties(),old.folder(),old.z(),old.text(),null,null,line)));
    }

    private List<String> folderPath(Element element) {
        var path = new ArrayDeque<String>();
        for (var node = element.getParentNode(); node instanceof Element parent; node = node.getParentNode()) {
            var name = parent.getAttribute("name");
            if ("folder".equals(parent.getLocalName()) && !"diagrams".equals(parent.getAttribute("type")) && !name.isBlank()) {
                path.addFirst(name);
            }
        }
        return List.copyOf(path);
    }

    private boolean viewFolder(Element element) {
        for (org.w3c.dom.Node node = element; node instanceof Element parent; node = node.getParentNode()) {
            if ("diagrams".equals(parent.getAttribute("type"))) return true;
        }
        return false;
    }

    private String color(String value) { return value.matches("#[a-fA-F0-9]{6}") ? value : null; }

    private String type(Element element) {
        var type = element.getAttributeNS(XMLConstants.W3C_XML_SCHEMA_INSTANCE_NS_URI, "type");
        var kind = type.substring(type.indexOf(':') + 1);
        if (kind.equals("Junction")) return "or".equalsIgnoreCase(element.getAttribute("type")) ? "OrJunction" : "AndJunction";
        return kind;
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
