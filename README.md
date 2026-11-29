# Archi Sirius

An architecture and process modeling workbench built on Eclipse Sirius Web 2026.11.0. A view can combine ArchiMate (3.2 or 4 per model), BPMN 2.0, UML sequence diagrams and free Draw.io shapes, with explicit relationships between notations.

## Install on Apple Silicon

Open a successful build in [GitHub Actions](https://github.com/bespalov-alex/archi-sirius/actions/workflows/macos.yml) and download **Archi-Sirius-macOS-arm64**. Extract the downloaded artifact and the enclosed application ZIP, then open **Archi Sirius.app**. It runs on Apple Silicon with macOS 14 or later, uses the system WebKit and includes Java 21 and PostgreSQL. The application is ad hoc signed. macOS may ask you to approve opening it in Privacy & Security.

Projects and logs (`server.log` and `postgres.log`) live in `~/Library/Application Support/Archi Sirius/`. The bundled services listen on loopback and stop when the application quits.

## Create a diagram

1. Click **+** in the **Project Tree** header and give it a name. This opens a single blank view named **Empty**. To add another view to the same model, right-click its name in **Project Tree** and choose **New view…**.
2. Open **View → Palette**, choose a notation and drag an element type onto the canvas. You can also click a type and then click its location. The toolbar keeps the last twelve types per notation used in the current view. Drag from the project tree to reuse an existing element. Paste places another occurrence of the same concept in its model. Choose **Edit → Clone independently** to create new concepts and relationships.
3. Double-click a shape to edit its name. In **Appearance**, set a multiline **Label** to override the name in this view. Set the font family, size, emphasis, alignment, text color and background. In **Element**, custom properties appear below the description. Changing an element type applies its default appearance and converts relationships to compatible types where necessary.
4. Select an element and drag a handle on its border to another element to connect them. Handles and bends snap to the per-view grid (8 units by default). Hold **Option** or **Alt** for pixel positioning, including when moving or resizing shapes. Select a connector to change its color, width, dash pattern, bends or label position. A connector can itself be a relationship endpoint. Select a view in **Project Tree** to edit its settings in **Element**, including straight, orthogonal and obstacle-avoiding routes with square or rounded corners.
5. Drag on empty canvas to select a region. **Shift** adds to the selection. Move, arrange, fit or style the selection together. Pan with **Space** or the middle mouse button. To nest elements, drop on the intended container and choose the relationship or visual nesting. Extracting a child reveals its relationship to the former container. The context menu provides stacking, alignment and bend removal.

## Organize the workspace

Right-click the model or a folder for **New folder…**. Right-click a folder to rename it or delete it and its contents after confirmation. Drag folders onto a parent folder or the notation heading to move them within that section. Dropping an element on a folder updates its model location across views. Selecting an element on the canvas reveals its folder in the tree. Selecting an element in the tree focuses an occurrence, opening its view when necessary.

The project tree, palette, open views, Element, appearance and navigator panels float above the canvas. Drag their headers to move, drag their lower-right corners to resize, and use the header buttons to collapse or close them. Placement, size and visibility are remembered. Use **View** to reopen a panel or **Window → Reset window layout** to restore defaults. On macOS these commands are in the system menu bar.

See the [editing guide](docs/workbench.md) for view navigation, search, merging duplicates and text orientation.

## Save and exchange

**File → Save changes** (⌘S) writes drafts to the Sirius project. **File → Close project** clears the workspace. With pending edits you can save, discard or cancel. **Edit → Undo / Redo** (⌘Z / ⇧⌘Z) operates on the current session. Undoing a committed edit creates an unsaved change. **File → Save project file as…** writes a project folder with an `.archiproject` manifest, individual model files, documents and figure assets. Transfer the entire folder or download it as a ZIP in the browser. Use **Open project file…** to restore it. **Export model file…** and **Import model file…** exchange a single `.archisirius` model.

- **ArchiMate** imports The Open Group Exchange XML and Archi 5.x XML, including folders, positions, nesting, connectors, supported styles and bends. Exchange XML folders come from the organizations tree. Export a selected view as Open Group XML. Embedded images and some specialized Archi objects have limited support. [Archi 5.0.0 example](examples/order.archimate)
- **Draw.io** imports each page as a view. The importer recognizes common ArchiMate and sequence stencils, free shapes, labels, nesting, explicit bends and edges. Unknown stencils use a basic shape and embedded images use placeholders. The original cell style is available as `drawio.style`. Export a selected view from **File**. [Draw.io example](examples/architecture.drawio)
- **SequenceDiagram.org** imports and exports participants, actors, messages, activations, notes and basic fragments as text. Use the native model file to preserve view-specific formatting and cross-notation relationships.
- **PNG** exports the active view from **File → Export view as PNG…**.

## Project documents and system catalogs

Open **Project → Solutions**, **ADR** or **Standards & Guidelines**. Create a document, edit visually or in Markdown, insert model views, generate scope and inventories, and export to Word or PDF. Issued revisions keep their figures and generated tables in the project.

Use **Project → Systems catalog** to create an organization catalog or load a retail, healthcare or logistics example. Select a record and choose **Place on active view**. The element carries a snapshot for offline use. **View → System catalog toolbox** opens a draggable hierarchy. [Authoring and catalog guide](docs/project-documents.md)

## Examples

Choose **File → Examples…** to add an editable example to the current project.

| Example | What to explore |
|---|---|
| ArchiMate · Retail delivery | Strategy, motivation, business, application, technology, physical and implementation elements |
| BPMN · Order and shipment | Three pools, four lanes, messages, branching, a timer and normal and error completion |
| Sequence · Reservation | Client, API, inventory service and broker, with activations, synchronous calls, asynchronous messages and returns |
| Mixed · Delivery confirmation | An architectural service, a BPMN process and a UML message exchange connected on one canvas |

The BPMN palette groups start, intermediate catch, intermediate throw, boundary and end events. Use **Start Event** and **End Event** for plain endpoints. Use **Error End Event**, **Cancel End Event** or **Terminate End Event** for the corresponding exceptional outcomes.

## Build and verify

The **macOS Apple Silicon** workflow extracts the released Sirius Web server, compiles the Java extension, checks GraphQL, import and model-file round trips on Linux, packages the native shell on macOS ARM64 and tests the bundled server with PostgreSQL. Run `scripts/smoke.sh` with the URL of a running server. Local macOS packaging needs JDK 21, Xcode Command Line Tools and Apple Silicon. [Dependencies](THIRD_PARTY.md)

The architecture review covers cross-notation exchange, semantic identity, per-view storage and a proposed systems and services catalog. [Architecture and mapping](docs/architecture-and-catalog.md) · [PostgreSQL 17 schema prototype](docs/catalog-schema.sql)
