# Archi Sirius

[Working with spaces in 0.17](docs/spaces.md)

An architecture and process modeling workbench built on Eclipse Sirius Web 2026.11.0. A canvas can combine ArchiMate (3.2 or 4 per canvas), BPMN 2.0, sequence diagrams, ER entities, Markdown cards and graphical primitives, with explicit relationships between notations.

## Windows portable (x64)

Extract the GitHub Actions artifact **Archi-Sirius-Windows-x64** and the ZIP inside it. Open **Archi Sirius.exe** from the extracted folder. Java 21 and PostgreSQL 17 are bundled. The launcher runs both under your Windows account and opens the workbench in your default browser. Keep the launcher open while editing. Save your work before dismissing the launcher dialog to stop the server. Projects in the database and logs persist under `%LOCALAPPDATA%\Archi Sirius`. Browser-based folder operations work in Microsoft Edge or Chrome.

To build, open **Actions → Build desktop applications → Run workflow**. Select macOS, Windows, or both. The defaults select macOS only. Pushes to main continue to build macOS.

## Install on Apple Silicon

Open a successful build in [GitHub Actions](https://github.com/bespalov-alex/archi-sirius/actions/workflows/macos.yml) and download **Archi-Sirius-macOS-arm64**. Extract the downloaded artifact and the enclosed application ZIP, then open **Archi Sirius.app**. It runs on Apple Silicon with macOS 14 or later, uses the system WebKit and includes Java 21 and PostgreSQL. The application is ad hoc signed. macOS may ask you to approve opening it in Privacy & Security.

The bundled database and logs (`server.log` and `postgres.log`) live in `~/Library/Application Support/Archi Sirius/`. The bundled services listen on loopback and stop when the application quits.

## Create a diagram

1. Choose **Space → Local storage → New space…**, name the root space and select a folder. New spaces start without a canvas. Right-click the root or a child space to add a canvas, child space or Markdown document.
2. Open **Window → Palette**, choose a notation and drag an element type onto the canvas. You can also click a type and then click its location. The toolbar keeps the last twelve types per notation used in the current canvas. Drag from the project tree to reuse an existing element. Paste places another occurrence of the same concept in its model. Choose **Edit → Clone independently** to create new concepts and relationships.
3. Double-click a shape to edit its name. In **Appearance**, set a multiline **Label** to override the name in this canvas. Set the font family, size, emphasis, alignment, text color and background. In **Element**, custom properties appear below the description. Changing an element type applies its default appearance and converts relationships to compatible types where necessary.
4. Select an element and drag a handle on its border to another element to connect them. Handles and bends snap to the per-canvas grid (8 units by default). Hold **Option** or **Alt** for pixel positioning, including when moving or resizing shapes. Select a connector to change its color, width, dash pattern, bends or label position. A connector can itself be a relationship endpoint. Select a canvas in **Spaces** to edit its settings in **Appearance**, including straight, orthogonal and obstacle-avoiding routes with square or rounded corners.
5. Drag on empty canvas to select a region. **Shift** adds to the selection. Move, arrange, fit or style the selection together. Pan with **Space** or the middle mouse button. To nest elements, drop on the intended container and choose the relationship or visual nesting. Extracting a child reveals its relationship to the former container. The context menu provides stacking, alignment and bend removal.

## Organize the workspace

Right-click the model or a folder for **New folder…**. Right-click a folder to rename it or delete it and its contents after confirmation. Drag folders onto a parent folder or the notation heading to move them within that section. Dropping an element on a folder updates its model location across canvases. Selecting an element on the canvas reveals its folder in the tree. Selecting an element in the tree focuses an occurrence, opening its canvas when necessary.

The project tree, palette, Open Items, Element, Appearance and navigator panels float above the canvas. Drag their headers to move, drag their lower-right corners to resize, and use the header buttons to collapse or close them. Placement, size and visibility are remembered. Use **Window** to reopen a panel or **Window → Reset window layout** to restore defaults. On macOS these commands are in the system menu bar.

See the [editing guide](docs/workbench.md) for canvas navigation, search, merging duplicates and text orientation.

## Save and exchange

Use **Space → Local storage** for folders and **Space → Database** for shared projects. Opening a project from the database asks for a local working folder. **Save working copy** writes to disk. **Push changes…** and **Pull changes…** synchronize with the database. **Space → Export space archive…** downloads one ZIP containing the entire project. [Storage, browser support and conflict resolution](docs/project-storage.md)

- **ArchiMate** imports The Open Group Exchange XML and Archi 5.x XML, including folders, positions, nesting, connectors, supported styles and bends. Exchange XML folders come from the organizations tree. Export a whole model or selected canvas as Open Group XML, or a model as native Archi XML. Embedded images and some specialized Archi objects have limited support. [Archi 5.0.0 example](examples/order.archimate)
- **Draw.io** imports each page as a canvas. The importer recognizes common ArchiMate and sequence stencils, free shapes, labels, nesting, explicit bends and edges. Unknown stencils use a basic shape and embedded images use placeholders. The original cell style is available as `drawio.style`. Export a selected canvas from **Space**. [Draw.io example](examples/architecture.drawio)
- **SequenceDiagram.org** imports, edits and exports sequence scripts with source bindings, specialized participants, fragments, branches, notes, message timing and styling. Use the native model file to preserve canvas-specific formatting and cross-notation relationships. [Sequence compatibility](docs/sequence-compatibility.md)
- **PNG** exports the active canvas from **Space → Export canvas as PNG…**.

## Project documents

Right-click a space to create a Markdown document. Double-click the document to edit its source or formatted text. Drag the document onto a canvas to embed its contents. Its authoring controls support inventories, standards, decisions, revisions, Word and PDF. [Authoring guide](docs/project-documents.md)

## Examples

Choose **Library → Examples…** and pick a destination for a new local project. Browsers without writable directories download a project ZIP. Each copy has its own project identity.

| Project | What to explore |
|---|---|
| Колос и печь | Fifteen ArchiMate 4 canvases of bakery production sharing 140 concepts and 152 relationships |
| Mining operations | Ore sampling and assay release across ArchiMate 4, BPMN, sequence and mixed canvases |
| Yoga school | Six BPMN processes spanning enrolment, training, certification and trainer oversight |
| Clay cup marketplace | Four sequence diagrams for publication, ordering, Stripe checkout and shipping |
| Service requests | ER entities, attributes, keys and cardinalities |
| Summer weather diary | Four primitive flowcharts from site preparation to a school presentation |

The BPMN palette groups start, intermediate catch, intermediate throw, boundary and end events. Use **Start Event** and **End Event** for plain endpoints. Use **Error End Event**, **Cancel End Event** or **Terminate End Event** for the corresponding exceptional outcomes.

## Build and verify

The **macOS Apple Silicon** workflow extracts the released Sirius Web server, compiles the Java extension, checks GraphQL, import and model-file round trips on Linux, packages the native shell on macOS ARM64 and tests the bundled server with PostgreSQL. Run `scripts/smoke.sh` with the URL of a running server. Local macOS packaging needs JDK 21, Xcode Command Line Tools and Apple Silicon. [Dependencies](THIRD_PARTY.md)

The architecture review covers cross-notation exchange, semantic identity, per-canvas storage and a proposed systems and services catalog. [Architecture and mapping](docs/architecture-and-catalog.md) · [PostgreSQL 17 schema prototype](docs/catalog-schema.sql)
