package org.eclipse.sirius.web.archistudio;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.zip.Inflater;
import java.util.zip.InflaterInputStream;
import javax.xml.parsers.ParserConfigurationException;
import org.springframework.web.util.HtmlUtils;
import org.w3c.dom.Element;
import org.xml.sax.SAXException;

final class DrawioImport {
    private static final int MAX_EXPANDED = 30 * 1024 * 1024;
    private static final Set<String> ARCHIMATE = Set.of("strategy", "business", "application", "technology", "motivation", "migration", "other");

    private static final Map<String, String> ARCHIMATE_ICONS = Map.ofEntries(
        Map.entry("actor", "BusinessActor"), Map.entry("comp", "ApplicationComponent"),
        Map.entry("contract", "Contract"), Map.entry("representation", "Representation"), Map.entry("product", "Product"),
        Map.entry("workpackage", "WorkPackage"), Map.entry("deliverable", "Deliverable"), Map.entry("plateau", "Plateau"),
        Map.entry("gap", "Gap"), Map.entry("driver", "Driver"), Map.entry("assess", "Assessment"), Map.entry("goal", "Goal"),
        Map.entry("outcome", "Outcome"), Map.entry("principle", "Principle"), Map.entry("requirement", "Requirement"),
        Map.entry("constraint", "Constraint"), Map.entry("meaning", "Meaning"), Map.entry("amvalue", "Value"),
        Map.entry("resource", "Resource"), Map.entry("capability", "Capability"), Map.entry("valuestream", "ValueStream"),
        Map.entry("course", "CourseOfAction"), Map.entry("node", "Node"), Map.entry("device", "Device"),
        Map.entry("syssw", "SystemSoftware"), Map.entry("path", "Path"), Map.entry("netw", "CommunicationNetwork"),
        Map.entry("artifact", "Artifact"), Map.entry("equipment", "Equipment"), Map.entry("facility", "Facility"),
        Map.entry("distribution", "DistributionNetwork"), Map.entry("material", "Material"),
        Map.entry("grouping", "Grouping"), Map.entry("location", "Location"), Map.entry("locationicon", "Location"));
    private static final Map<String, String> LAYER_ICONS = Map.of("collab", "Collaboration", "interface", "Interface",
        "proc", "Process", "func", "Function", "interaction", "Interaction", "serv", "Service", "event", "Event");
    private static final Map<String, String> FIGURES = Map.ofEntries(
        Map.entry("ellipse", "Ellipse"), Map.entry("doubleellipse", "Ellipse"), Map.entry("rhombus", "Diamond"),
        Map.entry("triangle", "Triangle"), Map.entry("hexagon", "Hexagon"), Map.entry("parallelogram", "Parallelogram"),
        Map.entry("cylinder", "Cylinder"), Map.entry("cylinder3", "Cylinder"), Map.entry("document", "Document"),
        Map.entry("note2", "Document"),
        Map.entry("note", "Document"), Map.entry("text", "Text"), Map.entry("label", "Text"),
        Map.entry("swimlane", "GroupFrame"), Map.entry("group", "GroupFrame"), Map.entry("image", "ImageShape"),
        Map.entry("rectangle", "Rectangle"));

    private static final tools.jackson.databind.json.JsonMapper JSON = new tools.jackson.databind.json.JsonMapper();
    private static final tools.jackson.core.type.TypeReference<Map<String,String>> SEQUENCE_DATA = new tools.jackson.core.type.TypeReference<>() {};

    private Workbench.Details studioDetails(Element element, Workbench.Details details) {
        if (!element.hasAttribute("studioSequence") && !element.hasAttribute("studioAttributes")) return details;
        var base = details == null ? new Workbench.Details(null, null, null, null) : details;
        if (element.hasAttribute("studioSequence")) base = base.withSequence(JSON.readValue(element.getAttribute("studioSequence"), SEQUENCE_DATA));
        if (element.hasAttribute("studioAttributes")) base = base.withAttributes(JSON.readValue(element.getAttribute("studioAttributes"), new tools.jackson.core.type.TypeReference<Map<String,Object>>() {}));
        return base;
    }

    record Result(Workbench.ModelFile model, List<String> report) {}
    private record Type(String kind, String family) {}
    private record Box(double x, double y, double width, double height) {}
    private record Cell(String id, Element element, Element wrapper, Map<String, String> style) {
        String parent() { return element.getAttribute("parent"); }
        Element geometry() { return child(element, "mxGeometry"); }
        String value() {
            if (wrapper == null) return element.getAttribute("value");
            return wrapper.hasAttribute("label") ? wrapper.getAttribute("label") : wrapper.getAttribute("value");
        }
    }
    private record Edge(Cell cell, String id, String source, String target, Workbench.Point origin) {}

    Result read(Element root) throws IOException, SAXException, ParserConfigurationException {
        var sheets = new ArrayList<Workbench.Sheet>();
        var modelName = limit(root.getAttribute("name"),250);
        if (modelName.isBlank()) modelName = "Draw.io";
        var modelId = id();
        int[] skipped = { 0 };
        if ("mxGraphModel".equals(root.getTagName())) {
            sheets.add(readSheet(root, modelName, "", modelId, modelName, skipped));
        } else if ("mxfile".equals(root.getTagName())) {
            var pages = children(root, "diagram");
            if (pages.isEmpty() || pages.size() > 100) {
                throw new IllegalArgumentException(Messages.get("choose.a.draw.io.file.with.between.1.and.100"));
            }
            int remaining = MAX_EXPANDED;
            for (var page : pages) {
                var graph = child(page, "mxGraphModel");
                if (graph == null) {
                    var decoded = decodePage(page.getTextContent().strip(), remaining);
                    remaining -= decoded.length;
                    graph = ExchangeImport.parseXml(new ByteArrayInputStream(decoded));
                }
                if (!"mxGraphModel".equals(graph.getTagName())) throw new IllegalArgumentException(Messages.get("invalid.draw.io.page"));
                var title = page.getAttribute("name");
                if (title.isBlank()) title = "Page " + (sheets.size() + 1);
                sheets.add(readSheet(graph, title, page.getAttribute("id"), modelId, modelName, skipped));
            }
        } else {
            throw new IllegalArgumentException(Messages.get("choose.a.draw.io.file.drawio"));
        }
        var report = new ArrayList<String>();
        report.add(Messages.get("draw.io.0.pages", sheets.size()));
        if (skipped[0] > 0) report.add(Messages.get("skipped.relationships.with.missing.or.cyclic.endpoints.0", skipped[0]));
        return new Result(new Workbench.ModelFile("archi-sirius", 1, sheets), report);
    }

    private byte[] decodePage(String source, int remaining) throws IOException {
        // diagrams.net stores encodeURIComponent(XML), raw DEFLATE, then base64.
        if (source.startsWith("<")) {
            var bytes = source.getBytes(StandardCharsets.UTF_8);
            if (bytes.length <= remaining) return bytes;
            throw new IllegalArgumentException(Messages.get("expanded.draw.io.pages.exceed.30.mb"));
        }
        var inflater = new Inflater(true);
        try (InputStream stream = new InflaterInputStream(new ByteArrayInputStream(
                Base64.getDecoder().decode(source.replaceAll("\\s", ""))), inflater)) {
            var escaped = stream.readNBytes(remaining + 1);
            if (escaped.length > remaining) throw new IllegalArgumentException(Messages.get("expanded.draw.io.pages.exceed.30.mb"));
            return URLDecoder.decode(new String(escaped, StandardCharsets.UTF_8), StandardCharsets.UTF_8)
                .getBytes(StandardCharsets.UTF_8);
        } finally {
            inflater.end();
        }
    }

    private Workbench.Sheet readSheet(Element graph, String title, String externalId, String modelId,
                                     String modelName, int[] skipped) {
        var root = child(graph, "root");
        if (root == null) throw new IllegalArgumentException(Messages.get("draw.io.page.does.not.contain.cells"));
        var version = graph.getAttribute("studioArchimateVersion");
        if (version.isBlank()) version = Notation.DEFAULT_VERSION;
        if (!Notation.PROFILES.containsKey(version)) throw new IllegalArgumentException(Messages.get("unsupported.draw.io.archimate.profile"));
        var cells = new LinkedHashMap<String, Cell>();
        for (var entry : children(root, null)) {
            var wrapper = "mxCell".equals(entry.getTagName()) ? null : entry;
            var element = wrapper == null ? entry : child(wrapper, "mxCell");
            if (element == null) continue;
            var cellId = wrapper == null || !wrapper.hasAttribute("id") ? element.getAttribute("id") : wrapper.getAttribute("id");
            if (cellId.isBlank() || cells.putIfAbsent(cellId, new Cell(cellId, element, wrapper,
                    parseStyle(element.getAttribute("style")))) != null) throw new IllegalArgumentException(Messages.get("invalid.or.duplicate.draw.io.cell.id"));
        }
        var modelNodes = new LinkedHashMap<String, Workbench.Node>();
        var vertices = new LinkedHashMap<String, Cell>();
        for (var cell : cells.values()) if ("1".equals(cell.element().getAttribute("vertex"))) {
            var parent = cells.get(cell.parent());
            if (parent == null || !"1".equals(parent.element().getAttribute("edge"))) vertices.put(cell.id(), cell);
        }
        if (vertices.size() > 5000 || cells.size() > 30000) {
            throw new IllegalArgumentException(Messages.get("the.draw.io.page.exceeds.the.supported.size"));
        }
        var bounds = new HashMap<String, Box>();
        var layers = new HashMap<String, Workbench.Folder>();
        var folders = new LinkedHashSet<Workbench.Folder>();
        var order = new LinkedHashMap<String, Integer>();
        for (var vertex : vertices.keySet()) order.put(vertex, order.size());
        for (var vertex : vertices.keySet()) {
            var chain = new ArrayDeque<Cell>();
            var seen = new HashSet<String>();
            for (var cell = vertices.get(vertex); cell != null && !bounds.containsKey(cell.id()); cell = vertices.get(cell.parent())) {
                if (!seen.add(cell.id())) throw new IllegalArgumentException(Messages.get("circular.nesting.in.a.draw.io.page"));
                chain.push(cell);
            }
            while (!chain.isEmpty()) {
                var cell = chain.pop();
                var parent = modelNodes.get(cell.parent());
                var box = bounds(cell.geometry(), bounds.get(cell.parent()));
                bounds.put(cell.id(), box);
                var type = type(cell, box, parent, version);
                var name = label(cell.value());
                var layer = cells.get(cell.parent());
                var folder = List.<String>of();
                if (layer != null && vertices.containsKey(layer.id())) {
                    var parentFolder = layers.get(layer.id());
                    if (parentFolder != null) folder = parentFolder.path();
                } else if (layer != null && !layer.value().isBlank()) {
                    folder = List.of(limit(label(layer.value()), 250));
                    if (folder.getFirst().isBlank()) folder = List.of();
                }
                if (!folder.isEmpty()) {
                    var group = new Workbench.Folder(section(type.family()), folder);
                    folders.add(group);
                    layers.put(cell.id(), group);
                }
                var id = id();
                var details = details(cell, name, folder, order.get(cell.id()));
                modelNodes.put(cell.id(), new Workbench.Node(id, limit(name, 250), "", limit(cell.id(), 500),
                    type.kind(), type.family(), parent == null ? null : parent.id(), box.x(), box.y(), box.width(), box.height(),
                    "", appearance(cell.style()), id, details));
            }
        }
        var nodes = new ArrayList<Workbench.Node>();
        for (var key : vertices.keySet()) nodes.add(modelNodes.get(key));
        var links = readLinks(cells, bounds, modelNodes, nodes, skipped);
        return new Workbench.Sheet(id(), limit(title, 250), "", limit(externalId, 500), false, Workbench.Appearance.defaults(),
            nodes, links, "", modelId, modelName, studioDetails(graph, null), List.copyOf(folders), version);
    }

    private String section(String family) {
        return ARCHIMATE.contains(family) ? "archimate" : family;
    }

    private List<Workbench.Link> readLinks(Map<String, Cell> cells, Map<String, Box> bounds, Map<String, Workbench.Node> modelNodes,
                                         List<Workbench.Node> nodes, int[] skipped) {
        var edges = new LinkedHashMap<String, Edge>();
        var edgeLabels = new HashMap<String, String>();
        var firstLabel = new HashMap<String, Cell>();
        for (var cell : cells.values()) {
            if ("1".equals(cell.element().getAttribute("edge"))) {
                var parent = bounds.get(cell.parent());
                var origin = parent == null ? new Workbench.Point(0.0, 0.0) : new Workbench.Point(parent.x(), parent.y());
                var source = endpoint(cell, "source", origin, modelNodes, nodes);
                var target = endpoint(cell, "target", origin, modelNodes, nodes);
                edges.put(cell.id(), new Edge(cell, id(), source, target, origin));
            } else if ("1".equals(cell.element().getAttribute("vertex")) && !modelNodes.containsKey(cell.id())) {
                if (!label(cell.value()).isBlank()) firstLabel.putIfAbsent(cell.parent(),cell);
                edgeLabels.merge(cell.parent(), label(cell.value()), (a, b) -> a + "\n" + b);
            }
        }
        var ready = new ArrayDeque<Edge>();
        var pending = new HashMap<Edge, Integer>();
        var dependents = new HashMap<String, List<Edge>>();
        for (var edge : edges.values()) {
            int count = 0;
            for (var endpoint : List.of(edge.source(), edge.target())) {
                if (modelNodes.containsKey(endpoint)) continue;
                count++;
                dependents.computeIfAbsent(endpoint, ignored -> new ArrayList<>()).add(edge);
            }
            pending.put(edge, count);
            if (count == 0) ready.add(edge);
        }
        var links = new ArrayList<Workbench.Link>();
        while (!ready.isEmpty()) {
            var edge = ready.remove();
            var source = modelNodes.get(edge.source());
            var target = modelNodes.get(edge.target());
            var kind = edge.cell().element().getAttribute("studioKind");
            if (!Notation.ARCHIMATE_LINKS.contains(kind) && !Notation.BPMN_LINKS.contains(kind) && !Notation.SEQUENCE_LINKS.contains(kind)
                    && !Set.of("EntityRelationship", "Trace", "Supports", "Implements", "CrossTrigger", "CrossNotationLink").contains(kind)) {
                kind = relation(edge.cell().style(), source, target);
            }
            var name = label(edge.cell().value());
            var labelCell=name.isBlank()?firstLabel.getOrDefault(edge.cell().id(),edge.cell()):edge.cell();
            if (name.isBlank()) name = edgeLabels.getOrDefault(edge.cell().id(), "");
            var sourceId = source == null ? edges.get(edge.source()).id() : source.id();
            var targetId = target == null ? edges.get(edge.target()).id() : target.id();
            var route=route(edge,source,target,kind);
            links.add(new Workbench.Link(edge.id(), limit(name, 250), "", limit(edge.cell().id(), 500), kind, sourceId, targetId,
                false, route, details(edge.cell(), name, null, null,labelCell,labelNormal(labelCell,source,target,route))));
            for (var dependent : dependents.getOrDefault(edge.cell().id(), List.of())) {
                if (pending.compute(dependent, (ignored, left) -> left - 1) == 0) ready.add(dependent);
            }
        }
        skipped[0] += edges.size() - links.size();
        return links;
    }

    private String endpoint(Cell cell, String side, Workbench.Point origin, Map<String, Workbench.Node> known,
                            List<Workbench.Node> nodes) {
        var reference = cell.element().getAttribute(side);
        if (!reference.isBlank()) return reference;
        var point = pointElement(cell.geometry(), side + "Point");
        if (point == null) {
            var path = children(cell.geometry(),"Array").stream().filter(a -> "points".equals(a.getAttribute("as")))
                .flatMap(a -> children(a,"mxPoint").stream()).toList();
            if (path.isEmpty()) return "";
            point = "target".equals(side) ? path.getLast() : path.getFirst();
        }
        var id = id();
        var node = new Workbench.Node(id, "", "", "", "Ellipse", "free", null,
            coordinate(origin.x() + number(point, "x") - 3), coordinate(origin.y() + number(point, "y") - 3), 6.0, 6.0,
            "", null, id, null);
        nodes.add(node);
        var key = ":" + id;
        known.put(key, node);
        return key;
    }

    private Workbench.Route route(Edge edge, Workbench.Node from, Workbench.Node to, String kind) {
        var style = edge.cell().style();
        if (Notation.SEQUENCE_LINKS.contains(kind) && from != null && to != null) {
            if (!style.containsKey("exitY") && !style.containsKey("entryY")) return null;
            var sourceY = style.containsKey("exitY") ? from.y() + number(style.get("exitY")) * from.height()
                : to.y() + number(style.get("entryY")) * to.height();
            var base = Math.max(from.y() + ("Activation".equals(from.kind()) ? 4 : 48),
                to.y() + ("Activation".equals(to.kind()) ? 4 : 48));
            return new Workbench.Route(List.of(), null, null, sourceY - base, true);
        }
        var geometry = edge.cell().geometry();
        var arrays = children(geometry, "Array");
        var waypoints = arrays.stream().filter(array -> "points".equals(array.getAttribute("as"))).findFirst().orElse(null);
        var points = children(waypoints, "mxPoint").stream().limit(200).map(point -> new Workbench.Point(
            coordinate(edge.origin().x() + number(point, "x")), coordinate(edge.origin().y() + number(point, "y")))).toList();
        var source = anchor(style, "exit");
        var target = anchor(style, "entry");
        return points.isEmpty() && source == null && target == null ? null
            : new Workbench.Route(points, source, target, null, !points.isEmpty());
    }

    private Workbench.Anchor anchor(Map<String, String> style, String prefix) {
        if (!style.containsKey(prefix + "X") || !style.containsKey(prefix + "Y")) return null;
        double x = Math.max(0, Math.min(1, number(style.get(prefix + "X"))));
        double y = Math.max(0, Math.min(1, number(style.get(prefix + "Y"))));
        double horizontal = Math.min(x, 1 - x), vertical = Math.min(y, 1 - y);
        return horizontal < vertical ? new Workbench.Anchor(x < .5 ? "left" : "right", y, true)
            : new Workbench.Anchor(y < .5 ? "top" : "bottom", x, true);
    }

    private Type type(Cell cell, Box box, Workbench.Node parent, String version) {
        var explicit = cell.element().getAttribute("studioKind");
        for (var group : Notation.PROFILES.get(version)) if (group.types().contains(explicit)) return new Type(explicit, group.key());
        var style = cell.style();
        var shape = style.getOrDefault("shape", "").toLowerCase(Locale.ROOT);
        if (shape.equals("mxgraph.bpmn.swimlane") || style.containsKey("swimlane"))
            return new Type(parent != null && Set.of("Pool","Lane").contains(parent.kind()) ? "Lane" : "Pool","participant");
        if (Set.of("mxgraph.flowchart.annotation_2","mxgraph.bpmn.annotation","mxgraph.bpmn.textannotation").contains(shape))
            return new Type("TextAnnotation","participant");
        if (shape.equals("mxgraph.bpmn.task") || shape.equals("mxgraph.bpmn.task2")) return new Type(switch(style.getOrDefault("taskMarker","abstract")){
            case "user" -> "UserTask"; case "service" -> "ServiceTask"; case "manual" -> "ManualTask"; case "businessRule" -> "BusinessRuleTask"; case "script" -> "ScriptTask";
            case "send" -> "SendTask"; case "receive" -> "ReceiveTask"; default -> "Task";
        },"activity");
        if (shape.equals("mxgraph.bpmn.gateway2")) return new Type(switch(style.getOrDefault("gwType","exclusive")){
            case "parallel" -> "ParallelGateway"; case "inclusive" -> "InclusiveGateway"; default -> "ExclusiveGateway";
        },"gateway");
        if (shape.equals("mxgraph.bpmn.event")) {
            var phase=switch(style.getOrDefault("outline","standard")) {
                case "end" -> "EndEvent"; case "eventNonint" -> "IntermediateCatchEvent"; default -> "StartEvent";
            };
            var trigger=switch(style.getOrDefault("symbol","general")){
                case "message" -> "Message"; case "multiple" -> "Multiple"; case "terminate","terminate2" -> "Terminate"; default -> "";
            };
            return new Type(Notation.GROUPS.stream().anyMatch(g -> g.types().contains(trigger+phase)) ? trigger+phase : phase,"event");
        }
        if(shape.equals("datastore"))return new Type("Cylinder","free");
        if(shape.equals("mxgraph.flowchart.start_2"))return new Type("RoundedRectangle","free");
        if (shape.startsWith("mxgraph.archimate.") || shape.startsWith("mxgraph.archimate3.")) {
            var kind = archimateType(shape.substring(shape.lastIndexOf('.') + 1), style);
            if (kind != null) return new Type(kind, Notation.archimateFamily(kind));
        }
        if (shape.equals("umllifeline") || shape.endsWith(".lifeline")) return new Type(switch (style.getOrDefault("participant","").toLowerCase(Locale.ROOT)) {
            case "seqactorstick","umlactor" -> "SequenceActor"; case "seqboundary","umlboundary" -> "SequenceBoundary";
            case "seqcontrol","umlcontrol" -> "SequenceControl"; case "seqentity","umlentity" -> "SequenceEntity";
            case "seqqueue" -> "SequenceQueue"; case "seqcollections" -> "SequenceCollections";
            case "seqdatabase","cylinder","cylinder3" -> "SequenceDatabase"; default -> "Lifeline";
        }, "sequence");
        if (shape.equals("umldestroy")) return new Type("SequenceLifetime", "sequence");
        if (parent != null && parent.kind().equals("InteractionFrame") && (shape.equals("line") || style.containsKey("line")))
            return new Type("SequenceBranch", "sequence");
        if (shape.equals("umlframe") || shape.endsWith(".interactionframe")) return new Type("InteractionFrame", "sequence");
        if ((shape.equals("umlactor") || style.containsKey("umlActor")) && style.containsKey("newEdgeStyle")) {
            return new Type("SequenceActor", "sequence");
        }
        if (parent != null && Notation.SEQUENCE_PARTICIPANTS.contains(parent.kind()) && box.width() <= 25 && box.height() > box.width()) {
            return new Type("Activation", "sequence");
        }
        if (shape.isBlank()) {
            for (String name : FIGURES.keySet()) if (style.containsKey(name) && style.get(name).isEmpty()) return new Type(FIGURES.get(name), "free");
        }
        var fallback = style.containsKey("image") ? "ImageShape" : "1".equals(style.get("rounded")) ? "RoundedRectangle" : "Rectangle";
        return new Type(FIGURES.getOrDefault(shape, fallback), "free");
    }

    private String archimateType(String shape, Map<String, String> style) {
        var name = canonicalArchimate(shape);
        if (name != null) return name;
        var icon = style.getOrDefault("appType", shape).toLowerCase(Locale.ROOT);
        var fill = style.getOrDefault("fillColor", "").toLowerCase(Locale.ROOT);
        var layer = switch (fill) {
            case "#ffff99", "#ffffb5" -> "Business";
            case "#99ffff", "#b5ffff" -> "Application";
            case "#afffaf", "#e0ffe0" -> "Technology";
            case "#ffe0e0" -> "Implementation";
            case "#ccccff" -> "Motivation";
            default -> "";
        };
        if (icon.equals("role")) return layer.equals("Motivation") || "oct".equals(style.get("archiType")) ? "Stakeholder" : "BusinessRole";
        if (icon.equals("passive")) return switch (layer) {
            case "Application" -> "DataObject";
            case "Technology" -> "Artifact";
            default -> "BusinessObject";
        };
        if (LAYER_ICONS.containsKey(icon)) {
            if (layer.isEmpty() || layer.equals("Motivation")) layer = "Business";
            return canonicalArchimate(layer + LAYER_ICONS.get(icon));
        }
        var direct = ARCHIMATE_ICONS.get(icon);
        return direct == null ? canonicalArchimate(icon) : direct;
    }

    private String canonicalArchimate(String shape) {
        return Notation.GROUPS.stream().filter(group -> ARCHIMATE.contains(group.key())).flatMap(group -> group.types().stream())
            .filter(name -> name.equalsIgnoreCase(shape)).findFirst().orElse(null);
    }

    private String relation(Map<String, String> style, Workbench.Node source, Workbench.Node target) {
        if (source == null || target == null) return "Association";
        var arrow = style.getOrDefault("endArrow", "");
        boolean dashed = "1".equals(style.get("dashed"));
        if (Notation.SEQUENCE_PARTICIPANTS.contains(source.kind()) && Notation.SEQUENCE_PARTICIPANTS.contains(target.kind())) {
            if ("1".equals(style.get("sequenceDestroy"))) return "DestroyMessage";
            if ("1".equals(style.get("sequenceCreate"))) return "CreateMessage";
            if (dashed) return "ReturnMessage";
            return arrow.startsWith("open") ? "AsynchronousMessage" : "SynchronousMessage";
        }
        var bpmnFlowNodes=Set.of("event","activity","gateway");
        if(bpmnFlowNodes.contains(source.family()) && bpmnFlowNodes.contains(target.family())) {
            if ("1".equals(style.get("dashed")) && arrow.startsWith("open")) return "MessageFlow";
            if (!dashed && (arrow.startsWith("classic") || arrow.startsWith("block"))) return "SequenceFlow";
        }
        if (!ARCHIMATE.contains(source.family()) || !ARCHIMATE.contains(target.family())) return "Association";
        var start = style.getOrDefault("startArrow", "");
        var pattern = style.getOrDefault("dashPattern", "");
        if (start.startsWith("diamond")) return "0".equals(style.get("startFill")) ? "Aggregation" : "Composition";
        if (start.equals("oval") && arrow.equals("block")) return "Assignment";
        if (dashed && pattern.equals("1 4")) return "Access";
        if (dashed && arrow.equals("open") && pattern.equals("6 4")) return "Influence";
        if (arrow.equals("block") && "0".equals(style.get("endFill"))) return dashed ? "Realization" : "Specialization";
        if (arrow.equals("block")) return dashed ? "Flow" : "Triggering";
        if (arrow.equals("open")) return "Serving";
        return "Association";
    }

    private Box bounds(Element geometry, Box parent) {
        double x = number(geometry, "x"), y = number(geometry, "y");
        if (parent != null) {
            if ("1".equals(geometry == null ? "" : geometry.getAttribute("relative"))) {
                x *= parent.width();
                y *= parent.height();
                var offset = pointElement(geometry, "offset");
                x += number(offset, "x");
                y += number(offset, "y");
            }
            x += parent.x();
            y += parent.y();
        }
        return new Box(coordinate(x), coordinate(y),
            Math.max(1, coordinate(geometry == null || !geometry.hasAttribute("width") ? 132 : number(geometry, "width"))),
            Math.max(1, coordinate(geometry == null || !geometry.hasAttribute("height") ? 66 : number(geometry, "height"))));
    }

    private Workbench.Style appearance(Map<String, String> attributes) {
        var fill = color(attributes.get("fillColor"));
        var ink = color(attributes.get("fontColor"));
        var size = attributes.containsKey("fontSize") ? (int) Math.max(8, Math.min(64, number(attributes.get("fontSize")))) : null;
        var horizontal = member(attributes.get("align"), "left", "center", "right");
        var vertical = member(attributes.get("verticalAlign"), "top", "middle", "bottom");
        var bold = attributes.containsKey("fontStyle") ? ((int) number(attributes.get("fontStyle")) & 1) != 0 : null;
        var font=attributes.get("fontFamily");
        if(font!=null && (font.length()>128 || font.chars().anyMatch(Character::isISOControl))) font=null;
        return new Workbench.Style(fill, ink, font, size, horizontal, vertical, bold);
    }

    private String member(String value, String... options) {
        return value != null && List.of(options).contains(value) ? value : null;
    }

    private String color(String value) {
        return value != null && value.matches("(?i)#[0-9a-f]{6}") ? value : null;
    }

    private Workbench.Point labelNormal(Cell cell, Workbench.Node from, Workbench.Node to, Workbench.Route route) {
        var geometry=cell.geometry();
        var distance=number(geometry,"y");
        if(distance==0 || from==null || to==null || geometry==null || !"1".equals(geometry.getAttribute("relative")))return null;
        var path=new ArrayList<Workbench.Point>();
        path.add(new Workbench.Point(from.x()+from.width()/2,from.y()+from.height()/2));
        if(route!=null && route.points()!=null)path.addAll(route.points());
        path.add(new Workbench.Point(to.x()+to.width()/2,to.y()+to.height()/2));
        double length=0;
        for(int i=1;i<path.size();i++)length+=Math.hypot(path.get(i).x()-path.get(i-1).x(),path.get(i).y()-path.get(i-1).y());
        var remaining=length*Math.clamp((number(geometry,"x")+1)/2,0,1);
        for(int i=1;i<path.size();i++){
            var dx=path.get(i).x()-path.get(i-1).x();
            var dy=path.get(i).y()-path.get(i-1).y();
            var segment=Math.hypot(dx,dy);
            if(segment>0 && (remaining<=segment || i==path.size()-1))return new Workbench.Point(distance*dy/segment,-distance*dx/segment);
            remaining-=segment;
        }
        return null;
    }

    private Workbench.Details details(Cell cell, String name, List<String> folder, Integer z) {
        return details(cell,name,folder,z,cell,null);
    }

    private Workbench.Details details(Cell cell, String name, List<String> folder, Integer z, Cell labelCell, Workbench.Point normal) {
        var properties = new ArrayList<Workbench.Property>();
        var rawStyle = cell.element().getAttribute("style");
        if (!rawStyle.isBlank()) properties.add(new Workbench.Property("drawio.style", limit(rawStyle, 100000)));
        if (cell.wrapper() != null) {
            var attributes = cell.wrapper().getAttributes();
            for (int i = 0; i < attributes.getLength(); i++) {
                var attribute = attributes.item(i);
                if (!Set.of("id", "label", "value").contains(attribute.getNodeName())) {
                    properties.add(new Workbench.Property(limit(attribute.getNodeName(), 500), limit(attribute.getNodeValue(), 100000)));
                }
            }
        }
        var style=new HashMap<>(cell.style());
        if(labelCell!=cell)style.putAll(labelCell.style());
        var horizontal=style.get("horizontal");
        int flags=(int)number(style.getOrDefault("fontStyle","0"));
        var orientation="0".equals(horizontal)?"vertical":"1".equals(horizontal)?"horizontal":null;
        var appearance=appearance(style);
        boolean edge="1".equals(cell.element().getAttribute("edge"));
        var geometry=labelCell.geometry();
        var offset=pointElement(geometry,"offset");
        if (!edge && geometry!=null && "1".equals(geometry.getAttribute("relative"))) offset=null;
        Double position=edge && geometry!=null && geometry.hasAttribute("x") && "1".equals(geometry.getAttribute("relative"))
            ? Math.clamp((number(geometry,"x")+1)/2,0,1) : null;
        var side=style.get("verticalLabelPosition");
        if (!"top".equals(side) && !"bottom".equals(side)) side=style.get("labelPosition");
        if (!Set.of("top","bottom","left","right").contains(side==null?"":side)) side=null;
        double width=number(style.getOrDefault("labelWidth","0"));
        var placement=normal!=null || offset!=null || width>=16 || side!=null
            ? new Workbench.LabelPlacement(normal==null && offset==null?null:number(offset,"x")+(normal==null?0:normal.x()),
                normal==null && offset==null?null:number(offset,"y")+(normal==null?0:normal.y()),
                width>=16?Math.min(width,4096):null,side) : null;
        if(cell.element().hasAttribute("studioLabelPlacement"))
            placement=JSON.readValue(cell.element().getAttribute("studioLabelPlacement"),Workbench.LabelPlacement.class);
        var background=color(style.get("labelBackgroundColor"));
        var format=new Workbench.TextFormat(appearance.font(),appearance.size(),appearance.bold(),(flags&2)!=0,appearance.ink(),
            "#ffffff".equalsIgnoreCase(background)?null:background,position,(flags&4)!=0,(flags&8)!=0,orientation,null,placement);
        var stroke=cell.style();
        var line=new Workbench.LineStyle(color(stroke.get("strokeColor")),stroke.containsKey("strokeWidth")?Math.max(.5,Math.min(12,number(stroke.get("strokeWidth")))):null,
            "1".equals(stroke.get("dashed"))?"dashed":null,
            stroke.containsKey("opacity") ? Math.clamp(number(stroke.get("opacity")) / 100, 0, 1) : null);
        return studioDetails(cell.element(), new Workbench.Details(name.length()>250?limit(name,100000):null,properties,folder,z,format,null,null,line));
    }

    private String label(String value) {
        return HtmlUtils.htmlUnescape(value.replaceAll("(?i)<br\\s*/?>|</(?:div|p|li)\\s*>", "\n")
            .replaceAll("(?s)<[^>]+>", "")).replace('\u00a0', ' ').strip();
    }

    private Map<String, String> parseStyle(String source) {
        var attributes = new LinkedHashMap<String, String>();
        for (var token : source.split(";")) {
            int split = token.indexOf('=');
            if (split < 0) attributes.put(token, "");
            else attributes.put(token.substring(0, split), token.substring(split + 1));
        }
        return attributes;
    }

    private static List<Element> children(Element parent, String tag) {
        var elements = new ArrayList<Element>();
        if (parent != null) for (var node = parent.getFirstChild(); node != null; node = node.getNextSibling()) {
            if (node instanceof Element element && (tag == null || tag.equals(element.getTagName()))) elements.add(element);
        }
        return elements;
    }

    private static Element child(Element parent, String tag) {
        return children(parent, tag).stream().findFirst().orElse(null);
    }

    private Element pointElement(Element geometry, String type) {
        return children(geometry, "mxPoint").stream().filter(point -> type.equals(point.getAttribute("as"))).findFirst().orElse(null);
    }

    private double number(Element element, String name) {
        return number(element == null ? "" : element.getAttribute(name));
    }

    private double number(String value) {
        try {
            var number = Double.parseDouble(value);
            return Double.isFinite(number) ? number : 0;
        } catch (NumberFormatException exception) {
            return 0;
        }
    }

    private double coordinate(double value) { return Math.max(-1000000, Math.min(1000000, value)); }
    private String id() { return UUID.randomUUID().toString(); }
    private String limit(String value, int size) { return value.length() <= size ? value : value.substring(0, size); }
}
