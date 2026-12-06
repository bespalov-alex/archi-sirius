# Spaces

Open **Space → Local storage** to create a working directory. Select a root or child space in the tree and open its context menu to create child spaces, Markdown documents or attachments. Select **New canvas…** in the root or child space menu. Drag an element or document into a canvas to place a reference. Double-click a Markdown card to edit its source. A Markdown block marker gives a section a stable ID. Select the block in Appearance to display only that section.

A new root or child space can hold documents and definitions before it has a canvas. Use **New canvas…** when you need one. Renaming a child space keeps its ID. Saving moves its tracked files and nested spaces under the new directory name. Untracked files stay where they are.

In the element tree, click the first row and Shift-click the last to select a range of visible definitions. Use Command-click on macOS or Ctrl-click on Windows and Linux to toggle individual rows. Drag any selected row to move the group to a compatible folder or space.

The root manifest is `space.json`. Child directories contain their own space description. Canvas files contain placements, anchors, routes and local annotations. Definitions in `elements/` hold semantic properties. References use stable IDs. Markdown bodies are ordinary UTF-8 files. ZIP export preserves the directory contents. Opening accepts the current space format. The Apple Silicon app initializes a fresh PostgreSQL cluster under `spaces-v1/postgres-17`.

Select the canvas background and choose an ArchiMate edition in Appearance. A profile change checks the types and connectors already on the canvas. Use the ERD palette to place entities. In Element, add attributes, types and key roles. Choose the entity relationship tool, then edit the cardinality on both ends. Use a cross-notation relationship to link a task or application to an entity.

In Element → Assessments, choose **Add assessment**, select Usage or Policy, and enter the scope and date. The panel shows the latest recorded value per type and scope. The assessment journal lists each entry with the newest addition first. Select **Add verification** on the assessment you checked to record the result, source, reason and verification date. Expand **Details** in the journal to read the basis or follow a source link. Archive changes visibility. Use the space context menu to restore an archived object. Analytics → Relationships and mentions opens a floating panel. Select an object or connector, change traversal depth, and open a specific use from the result. Explore graph draws a temporary canvas in memory.

The file adapter, tree projection, notation catalog and visual containment rules are separate modules. PostgreSQL stores Markdown bodies in individual document rows. A transactional semantic index contains definitions, edge endpoints and canvas occurrences. Sirius Web still validates and persists EMF resources. Database synchronization uses an explicit push and pull with optimistic revisions. External notation exchange uses the notation adapters.

## Ownership and layout

```mermaid
classDiagram
    Node <|-- Space
    Node <|-- Element
    Node <|-- Relationship
    Node <|-- Document
    Document <|-- Canvas
    Document <|-- Markdown
    Document <|-- Attachment
    Space "1" o-- "*" Space : children
    Space "1" o-- "*" Document
    Space "1" o-- "*" Element : definitions
    Space "1" o-- "*" Relationship
    Canvas "1" *-- "*" Occurrence
    Occurrence "*" --> "0..1" Node : represents
    Relationship --> Node : source
    Relationship --> Node : target
    Node "1" *-- "*" Assessment
```

A local annotation and its graphical connectors belong to one canvas. A Markdown placement references its document ID. Moving an element definition to a different space retains its occurrences. Deleting a subtree computes the affected objects throughout the root before offering archive or permanent deletion.

```text
Orders/
  space.json
  Overview.canvas.json
  Service scope.md
  attachments/<id>.pdf
  elements/archimate/business/<id>.json
  elements/relationships/<id>.json
  Fulfilment/
    space.json
    Order data.canvas.json
    elements/erd/<id>.json
```

A semantic definition holds its identity, type, name, documentation and typed attributes. Occurrences store geometry, label layout, style and connector routes. ER attributes carry their own IDs, names, data types and key roles. ER relationships have cardinality settings at both ends. Usage and policy assessments retain dated reasons, sources and scopes. A verification refers to a specific recorded assessment by ID. Archive is a visibility setting.

| PostgreSQL table | Stored data |
|---|---|
| `studio_space_library` | Root library revision, hierarchy, assessment history and metadata |
| `studio_space_document` | One Markdown document per row, with its text and metadata |
| `studio_space_file` | Attachment metadata and original bytes |
| `studio_space_object` | Searchable definitions and canvases indexed at Vault save |
| `studio_space_edge` | Relationship endpoints with foreign keys into the object index |
| `studio_canvas_item` | Visual occurrences and their semantic references |

A local folder and its ZIP are complete native representations. Draw.io preserves ER attributes and cardinalities through Archi Sirius extension attributes. Single-notation exchange covers the elements of its target notation. Export the whole space when the recipient needs editable Markdown, attachments, assessments and reusable definitions.
