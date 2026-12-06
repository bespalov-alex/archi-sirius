# Archi Sirius 0.17.0

Spaces introduce a new native folder format, per-canvas ArchiMate editions, Markdown and attachment documents, logical ER modeling and relationship analysis. The local-only launcher can open the editor without PostgreSQL. The macOS application targets Apple Silicon on macOS 14 or later. [Working with spaces](spaces.md)

# Archi Sirius 0.16.0

Connector labels can be dragged away from their routes in all notations. BPMN events, gateways and data symbols have external label positions. Activities can use an internal or external label. Each occurrence stores its own wrap width and offset. [Editing and interchange](workbench.md#moving-a-label)

Moving a selection evaluates nesting for each element at its destination. Repositioning a child inside its parent preserves its relationships. Notes can nest visually in application components at any depth. Facing ports stay aligned on direct horizontal and vertical routes when their outlines overlap and the route is clear.

The draw.io importer recognizes user and service tasks from both BPMN task stencils, BPMN text annotations and default white label backgrounds. The exporter writes editable task markers and annotation shapes.

# Archi Sirius 0.15.0

Edit sequence diagrams as source or as diagram objects, exchange editable UML cells with draw.io, and copy a view as PNG. The five Library projects have Russian names and content, with distinct scenarios in the mining, marketplace and weather views. [Sequence language coverage and limitations](sequence-compatibility.md)

# Archi Sirius 0.14.0

Library opens five independent, editable project examples. Document categories start collapsed and keep language-independent identifiers. The Russian name for ADR is «Реестр решений». The standalone system catalog and its database table have been retired. Project archives retain authored model properties and documents.

Appearance adds per-view localized ArchiMate type names. Junction captions appear beneath their symbols. The Palette uses notation icons and indented groups. Connect and Nest share a two-column relationship picker with room for translated names.

Open Group exchange now offers whole-model and selected-view export, retains authored view lists and preserves multilingual source metadata. Native Archi export retains multiline, empty and separately named note bodies. A viewless model opens with its semantic objects available from Projects.

SequenceDiagram.org remains a subset of the documented language. [Compatibility matrix and reproducible differences](sequence-compatibility.md)

# Archi Sirius 0.13.0

Projects now use a working folder that can be local-only or linked to PostgreSQL. The Project menu groups local storage, database access, project archives, model exchange and PNG export. The Projects toolbox selects the active working copy.

- Database checkout writes a complete folder. Upload publishes an existing folder. Push and pull compare against the last synchronized snapshot.
- Concurrent structural changes to a view or competing document bodies can be retained as two copies. Conflicting project properties, captions and styles offer a field choice.
- Export project archive writes one ZIP with the manifest, model files, document sources and figures.
- The macOS arm64 build supports macOS 14 and later.

[Project storage and browser support](project-storage.md) · [Editing guide](workbench.md) · [Shared server](shared-server.md)
