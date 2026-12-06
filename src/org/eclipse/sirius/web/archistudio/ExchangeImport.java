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
    private final Map<String,String> propertyNames = new LinkedHashMap<>();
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
            throw new IllegalArgumentException(Messages.get("choose.an.open.group.archimate.xml.file.or.an.archi"));
        }

        var definitions=indexed(items(model,"propertyDefinitions","propertyDefinition"));
        var counts=new java.util.HashMap<String,Integer>();
        for (var def : definitions.values()) counts.merge(label(def,""),1,Integer::sum);
        definitions.forEach((id,def)->{
            var name=label(def,id);
            propertyNames.put(id,counts.getOrDefault(name,0)==1 && !List.of("accessType","modifier","isDirected").contains(name) ? name : id);
        });
        var elements = indexed(items(model, "elements", "element"));
        var relationships = indexed(items(model, "relationships", "relationship"));
        var paths = new LinkedHashMap<String, List<String>>();
        var folders = new ArrayList<Workbench.Folder>();
        for (var organization : directChildren(model,"organizations")) visitOrganization(organization,List.of(),paths,folders);
        var sheets = new ArrayList<EObject>();
        var report = new ArrayList<String>();
        var overview = Model.create(Model.CATALOG, label(model, "Architecture model"));
        metadata(overview, model, Model.CATALOG_ID);
        source(overview, model, "exchange");
        Model.set(overview,"folders",JSON.writeValueAsString(folders));
        var nodes = new LinkedHashMap<String, EObject>();
        elements.forEach((id, element) -> {
            var node = addNode(overview, id, element, element);
            setDetails(node, element, paths.get(id));
            nodes.put(id, node);
        });
        connect(overview, new ArrayList<>(relationships.values()), relationships, nodes, report);
        sheets.add(overview);

        for (var view : items(child(model, "views"), "diagrams", "view")) {
            var sheet = Model.create(Model.SHEET, label(view, "ArchiMate canvas"));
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
                    report.add(Messages.get("view.node.0.references.an.unknown.element", id));
                    continue;
                }
                if (!id.isBlank()) {
                    var occurrence = addNode(sheet, reference.isBlank() ? id : reference, concept, node);
                    setDetails(occurrence, concept == null ? node : concept, paths.get(reference));
                    visualStyle(occurrence, node);
                    occurrenceId(occurrence, node);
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
        report.addFirst(Messages.get("imported.0.elements.1.relationships.and.2.views.open.a", elements.size(), relationships.size(), sheets.size()-1));
        if (sheets.size() > 1) {
            report.add(Messages.get("sirius.web.arranges.imported.diagrams.source.bounds.are.recorded.as"));
        }
        return new Imported(label(model, "Architecture model"), sheets, report);
    }

    static void source(EObject inventory, Element root, String format) {
        try {
            var factory = javax.xml.transform.TransformerFactory.newInstance();
            factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD,"");
            factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_STYLESHEET,"");
            var writer = new java.io.StringWriter();
            factory.newTransformer().transform(new javax.xml.transform.dom.DOMSource(root),new javax.xml.transform.stream.StreamResult(writer));
            exchange(inventory,new Workbench.Exchange(root.getAttribute(format.equals("archi") ? "id" : "identifier"),writer.toString(),format,null));
        } catch (javax.xml.transform.TransformerException ex) {
            throw new IllegalArgumentException("Could not preserve the source model XML",ex);
        }
    }
    static void exchange(EObject item, Workbench.Exchange metadata) {
        var raw = Model.text(item,"details");
        var details = raw.isBlank() ? new Workbench.Details(null,null,null,null) : JSON.readValue(raw,Workbench.Details.class);
        Model.set(item,"details",JSON.writeValueAsString(details.withExchange(metadata)));
    }
    private void occurrenceId(EObject item,Element occurrence) {
        var doc = child(occurrence,"documentation");
        exchange(item,new Workbench.Exchange(occurrence.getAttribute("identifier"),null,"exchange",doc == null ? null : doc.getTextContent(), "Line".equals(type(occurrence,"")) ? true : null));
    }
    private Workbench.Point point(Element p) {
        return new Workbench.Point(Double.parseDouble(p.getAttribute("x")),Double.parseDouble(p.getAttribute("y")));
    }
    private Workbench.Anchor anchor(EObject endpoint,Element p) {
        if (p == null || endpoint.eClass() != Model.NODE) return null;
        var b=Model.text(endpoint,"exchangeBounds").split(", ");
        if(b.length!=4)return null;
        var a=point(p);
        double x=(a.x()-Double.parseDouble(b[0]))/Math.max(1,Double.parseDouble(b[2])), y=(a.y()-Double.parseDouble(b[1]))/Math.max(1,Double.parseDouble(b[3]));
        if (Math.min(Math.abs(x),Math.abs(1-x)) < Math.min(Math.abs(y),Math.abs(1-y)))
            return new Workbench.Anchor(x < .5 ? "left" : "right",Math.clamp(y,0,1),true);
        return new Workbench.Anchor(y < .5 ? "top" : "bottom",Math.clamp(x,0,1),true);
    }

    private void visitOrganization(Element organization, List<String> path, Map<String, List<String>> paths, List<Workbench.Folder> folders) {
        for (var item : directChildren(organization, "item")) {
            var id = item.getAttribute("identifierRef");
            if (!id.isBlank()) paths.putIfAbsent(id, path);
            var title = label(item, "");
            var nested = new ArrayList<>(path);
            if (!title.isBlank() && id.isBlank()) nested.add(title);
            if (id.isBlank() && !title.isBlank()) {
                boolean views = nested.getFirst().equalsIgnoreCase("views");
                var folder = new Workbench.Folder(views ? "views" : "archimate",views ? List.copyOf(nested.subList(1,nested.size())) : List.copyOf(nested));
                if (!folder.path().isEmpty() && !folders.contains(folder)) folders.add(folder);
            }
            visitOrganization(item, List.copyOf(nested), paths,folders);
        }
    }

    private void setDetails(EObject object, Element source, List<String> folder) {
        var properties = new ArrayList<>(items(source, "properties", "property").stream()
            .map(property -> new Workbench.Property(propertyNames.getOrDefault(property.getAttribute("propertyDefinitionRef"),property.getAttribute("propertyDefinitionRef")), directChildren(property, "value").stream().findFirst().map(Element::getTextContent).orElse(""))).toList());
        for (var key : List.of("accessType","modifier","isDirected")) if(source.hasAttribute(key)) properties.add(new Workbench.Property(key,source.getAttribute(key)));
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
        var font = child(style,"font");
        var fontColor = child(font,"color");
        var fontStyle = font == null ? "" : font.getAttribute("style");
        var text = font == null ? null : new Workbench.TextFormat(font.hasAttribute("name") ? font.getAttribute("name") : null,
            font.hasAttribute("size") ? (int)Math.round(Double.parseDouble(font.getAttribute("size"))) : null,
            fontStyle.contains("bold"),fontStyle.contains("italic"),rgb(fontColor),null,null,fontStyle.contains("underline"),null,null,null);
        var raw = Model.text(object, "details");
        var details = raw == null || raw.isBlank() ? new Workbench.Details(null,null,null,null) : JSON.readValue(raw, Workbench.Details.class);
        Model.set(object, "details", JSON.writeValueAsString(new Workbench.Details(label == null ? details.label() : label.getTextContent(),
            details.properties(), details.folder(), details.z(), text, null, null, new Workbench.LineStyle(rgb(stroke), width, null, opacity))));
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
                if (remaining < 0) throw new IllegalArgumentException(Messages.get("compressed.archi.model.exceeds.30.mb.after.expansion"));
                if ("model.xml".equals(entry.getName()) && !entry.isDirectory()) return new ByteArrayInputStream(bytes);
                zip.closeEntry();
            }
        }
        throw new IllegalArgumentException(Messages.get("the.compressed.archi.file.does.not.contain.model.xml"));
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
                occurrenceId(link, edge);
                var points = directChildren(edge, "bendpoint").stream().map(this::point).toList();
                var start = anchor(source, child(edge,"sourceAttachment"));
                var end = anchor(target, child(edge,"targetAttachment"));
                if (!points.isEmpty() || start != null || end != null)
                    Model.set(link, "route", JSON.writeValueAsString(new Workbench.Route(points,start,end,null,true)));
                endpoints.put(id, link);
                return true;
            });
            if (pending.size() == previous) break;
        }
        for (var edge : pending) report.add(Messages.get("relationship.0.has.an.unsupported.or.missing.endpoint", edge.getAttribute("identifier")));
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
                throw new IllegalArgumentException(Messages.get("missing.or.duplicate.identifier.in.the.exchange.model"));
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
