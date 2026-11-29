package org.eclipse.sirius.web.archistudio;

import java.io.BufferedInputStream;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipInputStream;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.parsers.ParserConfigurationException;
import org.eclipse.emf.ecore.EObject;
import org.w3c.dom.Element;
import org.xml.sax.SAXException;
import tools.jackson.databind.json.JsonMapper;

final class ExchangeImport {
    private static final String EXCHANGE_NAMESPACE = "http://www.opengroup.org/xsd/archimate/";
    private static final JsonMapper JSON = JsonMapper.builder().build();
    record Imported(String name, List<EObject> sheets, List<String> report) {}

    static Element parseXml(InputStream input) throws IOException, SAXException, ParserConfigurationException {
        var factory = DocumentBuilderFactory.newInstance();
        factory.setNamespaceAware(true);
        factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
        factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
        return factory.newDocumentBuilder().parse(input).getDocumentElement();
    }

    Element readRoot(InputStream input) throws IOException, SAXException, ParserConfigurationException {
        return parseXml(modelXml(input));
    }

    Imported read(InputStream input) throws IOException, SAXException, ParserConfigurationException {
        return read(readRoot(input));
    }

    Imported read(Element model) {
        if (ArchiImport.NAMESPACE.equals(model.getNamespaceURI()) && "model".equals(model.getLocalName())) {
            return new ArchiImport().read(model);
        }
        if (!"model".equals(model.getLocalName()) || model.getNamespaceURI() == null
                || !model.getNamespaceURI().matches(EXCHANGE_NAMESPACE + "3[.][0-2]/?")) {
            throw new IllegalArgumentException("Choose an Open Group ArchiMate XML file or an Archi .archimate model.");
        }

        var elements = indexed(items(model, "elements", "element"));
        var relationships = indexed(items(model, "relationships", "relationship"));
        var paths = new LinkedHashMap<String, List<String>>();
        visitOrganization(child(model, "organizations"), List.of(), paths);
        var sheets = new ArrayList<EObject>();
        var report = new ArrayList<String>();
        var overview = Model.create(Model.SHEET, label(model, "Architecture model"));
        metadata(overview, model, model.getAttribute("identifier"));
        var nodes = new LinkedHashMap<String, EObject>();
        elements.forEach((id, element) -> {
            var node = addNode(overview, id, element, element);
            setDetails(node, element, paths.get(id));
            nodes.put(id, node);
        });
        connect(overview, new ArrayList<>(relationships.values()), relationships, nodes, report);
        sheets.add(overview);

        for (var view : items(child(model, "views"), "diagrams", "view")) {
            var sheet = Model.create(Model.SHEET, label(view, "ArchiMate view"));
            metadata(sheet, view, view.getAttribute("identifier"));
            var viewPath = paths.get(view.getAttribute("identifier"));
            if (viewPath != null && !viewPath.isEmpty() && viewPath.getFirst().equalsIgnoreCase("views")) viewPath = viewPath.subList(1, viewPath.size());
            setDetails(sheet, view, viewPath);
            var occurrences = new LinkedHashMap<String, EObject>();
            for (var node : descendants(view, "node")) {
                var id = node.getAttribute("identifier");
                var reference = node.getAttribute("elementRef");
                var concept = elements.get(reference);
                if (concept == null && !reference.isBlank()) {
                    report.add("View node " + id + " references an unknown element.");
                    continue;
                }
                if (!id.isBlank()) {
                    var occurrence = addNode(sheet, reference.isBlank() ? id : reference, concept, node);
                    setDetails(occurrence, concept == null ? node : concept, paths.get(reference));
                    visualStyle(occurrence, node);
                    occurrences.put(id, occurrence);
                }
            }
            for (var node : descendants(view, "node")) {
                var occurrence = occurrences.get(node.getAttribute("identifier"));
                if (occurrence != null && node.getParentNode() instanceof Element parent) {
                    var container = occurrences.get(parent.getAttribute("identifier"));
                    if (container != null) Model.set(occurrence, "parent", container);
                }
            }
            connect(sheet, descendants(view, "connection"), relationships, occurrences, report);
            sheets.add(sheet);
        }
        report.addFirst("Imported " + elements.size() + " elements, " + relationships.size() + " relationships and "
            + (sheets.size() - 1) + " views. Open a sheet and create an ArchiMate + BPMN representation.");
        if (sheets.size() > 1) {
            report.add("Sirius Web arranges imported diagrams. Source bounds are recorded as element properties.");
        }
        return new Imported(label(model, "Architecture model"), sheets, report);
    }

    private void visitOrganization(Element organization, List<String> path, Map<String, List<String>> paths) {
        for (var item : directChildren(organization, "item")) {
            var id = item.getAttribute("identifierRef");
            if (!id.isBlank()) paths.putIfAbsent(id, path);
            var title = label(item, "");
            var nested = new ArrayList<>(path);
            if (!title.isBlank() && id.isBlank()) nested.add(title);
            visitOrganization(item, List.copyOf(nested), paths);
        }
    }

    private void setDetails(EObject object, Element source, List<String> folder) {
        var properties = items(source, "properties", "property").stream()
            .map(property -> new Workbench.Property(property.getAttribute("propertyDefinitionRef"), directChildren(property, "value").stream().findFirst().map(Element::getTextContent).orElse(""))).toList();
        if (folder != null || !properties.isEmpty()) {
            Model.set(object, "details", JSON.writeValueAsString(new Workbench.Details(null, properties, folder, null)));
        }
    }

    private void visualStyle(EObject object, Element occurrence) {
        var style = child(occurrence, "style");
        var label = child(occurrence, "label");
        if (style == null && label == null) return;
        var stroke = child(style, "lineColor");
        var fill = child(style, "fillColor");
        var alpha = stroke != null && stroke.hasAttribute("a") ? stroke : fill;
        Double opacity = alpha != null && alpha.hasAttribute("a") ? Math.clamp(Double.parseDouble(alpha.getAttribute("a")) / 100, 0, 1) : null;
        Double width = style != null && style.hasAttribute("lineWidth") ? Math.clamp(Double.parseDouble(style.getAttribute("lineWidth")), .5, 12) : null;
        var raw = Model.text(object, "details");
        var details = raw == null || raw.isBlank() ? new Workbench.Details(null,null,null,null) : JSON.readValue(raw, Workbench.Details.class);
        Model.set(object, "details", JSON.writeValueAsString(new Workbench.Details(label == null ? details.label() : label.getTextContent(),
            details.properties(), details.folder(), details.z(), details.text(), null, null, new Workbench.LineStyle(rgb(stroke), width, null, opacity))));
        if (fill != null && object.eClass() == Model.NODE) {
            Model.set(object, "style", JSON.writeValueAsString(new Workbench.Style(rgb(fill),null,null,null,null,null,null)));
        }
    }

    private String rgb(Element color) {
        if (color == null) return null;
        return "#%02x%02x%02x".formatted(Integer.parseInt(color.getAttribute("r")),Integer.parseInt(color.getAttribute("g")),Integer.parseInt(color.getAttribute("b")));
    }

    private InputStream modelXml(InputStream input) throws IOException {
        var buffered = new BufferedInputStream(input);
        buffered.mark(4);
        byte[] signature = buffered.readNBytes(4);
        buffered.reset();
        if (signature.length < 4 || signature[0] != 'P' || signature[1] != 'K'
                || signature[2] != 3 || signature[3] != 4) return buffered;
        int remaining = 30 * 1024 * 1024;
        try (var zip = new ZipInputStream(buffered)) {
            for (int count = 0; count < 128; count++) {
                var entry = zip.getNextEntry();
                if (entry == null) break;
                byte[] bytes = zip.readNBytes(remaining + 1);
                remaining -= bytes.length;
                if (remaining < 0) throw new IllegalArgumentException("Compressed Archi model exceeds 30 MB after expansion.");
                if ("model.xml".equals(entry.getName()) && !entry.isDirectory()) return new ByteArrayInputStream(bytes);
                zip.closeEntry();
            }
        }
        throw new IllegalArgumentException("The compressed Archi file does not contain model.xml.");
    }

    private EObject addNode(EObject sheet, String id, Element concept, Element occurrence) {
        var definition = concept == null ? occurrence : concept;
        var kind = type(definition, "Grouping");
        if (concept == null) kind = switch (kind) {
            case "Label" -> "Note";
            case "Container" -> "VisualGroup";
            default -> kind;
        };
        var node = Model.create(Model.NODE, label(definition, Notation.title(kind)));
        if ("Note".equals(kind) && child(definition, "label") != null) Model.set(node, "name", child(definition, "label").getTextContent());
        metadata(node, definition, id);
        Model.set(node, "kind", kind);
        Model.set(node, "family", Notation.annotation(kind) ? "annotation" : Notation.archimateFamily(kind));
        if (occurrence.hasAttribute("x")) {
            Model.set(node, "exchangeBounds", String.join(", ", occurrence.getAttribute("x"),
                occurrence.getAttribute("y"), occurrence.getAttribute("w"), occurrence.getAttribute("h")));
        }
        Model.children(sheet, "elements").add(node);
        return node;
    }

    private void connect(EObject sheet, List<Element> connections, Map<String,Element> definitions,
                         Map<String,EObject> endpoints, List<String> report) {
        var pending = new ArrayList<>(connections);
        while (!pending.isEmpty()) {
            int previous = pending.size();
            pending.removeIf(edge -> {
                var source = endpoints.get(edge.getAttribute("source"));
                var target = endpoints.get(edge.getAttribute("target"));
                if (source == null || target == null) return false;
                String id = edge.getAttribute("identifier"), ref = edge.getAttribute("relationshipRef");
                var link = addLink(sheet, ref.isBlank() ? id : ref, definitions.getOrDefault(ref, edge), source, target);
                visualStyle(link, edge);
                endpoints.put(id, link);
                return true;
            });
            if (pending.size() == previous) break;
        }
        for (var edge : pending) report.add("Relationship " + edge.getAttribute("identifier") + " has an unsupported or missing endpoint.");
    }

    private EObject addLink(EObject sheet, String id, Element definition, EObject source, EObject target) {
        var originalKind = type(definition, "Association").replaceFirst("Relationship$", "");
        var kind = originalKind.equals("Line") ? "Association" : Notation.ARCHIMATE_LINKS.contains(originalKind) ? originalKind : "Other";
        var link = Model.create(Model.LINK, label(definition, ""));
        metadata(link, definition, id);
        setDetails(link, definition, null);
        Model.set(link, "kind", kind);
        Model.set(link, source.eClass() == Model.LINK ? "sourceLink" : "source", source);
        Model.set(link, target.eClass() == Model.LINK ? "targetLink" : "target", target);
        Model.children(sheet, "relationships").add(link);
        return link;
    }

    private void metadata(EObject object, Element element, String id) {
        Model.set(object, "externalId", id);
        var documentation = child(element, "documentation");
        if (documentation != null) Model.set(object, "documentation", documentation.getTextContent().strip());
    }

    private String label(Element element, String fallback) {
        var name = child(element, "name");
        if (name == null) name = child(element, "label");
        if (name == null || name.getTextContent().isBlank()) return fallback;
        return name.getTextContent().strip();
    }

    private String type(Element element, String fallback) {
        var type = element.getAttributeNS(XMLConstants.W3C_XML_SCHEMA_INSTANCE_NS_URI, "type");
        return type.isBlank() ? fallback : type.substring(type.indexOf(':') + 1);
    }

    private Map<String, Element> indexed(List<Element> elements) {
        var result = new LinkedHashMap<String, Element>();
        for (var element : elements) {
            var id = element.getAttribute("identifier");
            if (id.isBlank() || result.putIfAbsent(id, element) != null) {
                throw new IllegalArgumentException("Missing or duplicate identifier in the exchange model.");
            }
        }
        return result;
    }

    private Element child(Element parent, String name) {
        return directChildren(parent, name).stream().findFirst().orElse(null);
    }

    private List<Element> items(Element parent, String container, String name) {
        return directChildren(child(parent, container), name);
    }

    private List<Element> directChildren(Element parent, String name) {
        var found = new ArrayList<Element>();
        if (parent == null) return found;
        for (var node = parent.getFirstChild(); node != null; node = node.getNextSibling()) {
            if (node instanceof Element element && name.equals(element.getLocalName())
                    && parent.getNamespaceURI().equals(element.getNamespaceURI())) found.add(element);
        }
        return found;
    }

    private List<Element> descendants(Element parent, String name) {
        var matches = parent.getElementsByTagNameNS(parent.getNamespaceURI(), name);
        var result = new ArrayList<Element>();
        for (int i = 0; i < matches.getLength(); i++) result.add((Element) matches.item(i));
        return result;
    }
}
