# Spaces

Open **Space → Local storage** to create a working directory. Select a root or child space in the tree and open its context menu to create child spaces, Markdown documents or attachments. Use the child space menu to create a canvas. Drag an element or document into a canvas to place a reference. Double-click a Markdown card to edit its source. A Markdown block marker gives a section a stable ID. Select the block in Appearance to display only that section.

The root manifest is `space.json`. Child directories contain their own space description. Canvas files contain placements, anchors, routes and local annotations. Definitions in `elements/` hold semantic properties. References use stable IDs. Markdown bodies are ordinary UTF-8 files. ZIP export preserves the directory contents. Opening accepts the current space format. The Apple Silicon app initializes a fresh PostgreSQL cluster under `spaces-v1/postgres-17`.

Select the canvas background and choose an ArchiMate edition in Appearance. A profile change checks the types and connectors already on the canvas. Use the ERD palette to place entities. In Element, add attributes, types and key roles. Choose the entity relationship tool, then edit the cardinality on both ends. Use a cross-notation relationship to link a task or application to an entity.

Element → Assessments records application, policy and evidence by scope and date. Archive changes visibility. Use the space context menu to restore an archived object. Analytics → Relationships and mentions opens a floating panel. Select an object or connector, change traversal depth, and open a specific use from the result. Explore graph draws a temporary canvas in memory.

The file adapter, tree projection, notation catalog and visual containment rules are separate modules. PostgreSQL stores Markdown bodies in individual document rows. A transactional semantic index contains definitions, edge endpoints and canvas occurrences. Sirius Web still validates and persists EMF resources. Database synchronization uses an explicit push and pull with optimistic revisions. External notation exchange uses the notation adapters.
