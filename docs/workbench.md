# Editing in Archi Sirius 0.9

## Workspace and views

Use **View** to open or close an individual panel. **Element data** edits identity, type, description and custom properties. **Appearance** edits the selected drawing, including its display label, shape, fill, text and connector style. Drag any panel by its header. Drag its lower-right corner to resize it while an element is selected. You can also focus the resize handle with Tab and use the arrow keys. **Window → Reset window layout** restores all six panels.

**Open views** lists views you have visited in the current project. Click a name to switch to it and reveal it in the model tree. Close a row to free workspace while keeping its diagram and edits in the model. Reopen it from **Model tree → Views**. Closing the last row leaves the canvas empty. Closing an entire model is a separate command in **File**.

The toolbar groups history, clipboard and deletion, diagram editing and arrangement, and view controls. Hover over controls and canvas handles for their action. The **Primitives** palette contains generic shapes for diagrams and Draw.io interchange.

## Find an element

- Type part of its name in the model tree to filter all open models in the project. Matching branches expand. Clear the filter to return to the full tree. Elements with no assigned folder appear under their domain. Imported and custom folders keep their hierarchy and group their contents by domain.
- Enable the target button in the tree header to follow canvas selection. Turn it off to browse or select tree elements independently. **Show in view** in an element's context menu navigates explicitly.
- Choose **Edit → Find and replace…** (⌘F on macOS). Initially the dialog searches for a case-insensitive substring of the name across all open models. Choose **Exact text** for whole-field equality, **All text attributes** to include descriptions, per-view labels, type, external IDs and custom property keys and values, or a specific model to narrow the scope. Click a result to open its matching occurrence. Results show each concept once per model.

## Merge duplicate model elements

1. In the tree or on the canvas, click the element that should survive. Shift-click the other elements. On the tree they may come from different views of the same model.
2. Right-click a selected element and choose **Merge duplicates…**. The confirmation identifies the survivor. Different types are rejected before anything changes.
3. Confirm to update every affected view in one undoable operation. Choose **File → Save changes** to commit. A conflicting model revision requires reloading before a merge can be saved.

The first element keeps its identity, name, folder and external ID. Unique descriptions and distinct custom key/value pairs are combined. Other external IDs become custom properties. A view containing only the duplicate retains its drawing and position, linked to the surviving concept. Where both elements appear in a view, connectors and nested children move to the surviving drawing. If a remap would violate relationship rules (for example a BPMN pool boundary), the view keeps the separate drawings of the same surviving concept. Existing relationship IDs, including relationships used as endpoints, are preserved. The model file is the most complete exchange format for these links.

## Text, color and exchange

In **Appearance**, the font selector, size and four emphasis buttons share a row. Set **Text orientation** to **Vertical** for a quarter-turn, including on a relationship label. Each style belongs to the occurrence in that view. The top swatch row contains the base colors. The middle row emphasizes the hue. The bottom row provides a darker, saturated shade. The white button with a red diagonal resets the field to its default. Use the adjacent color well for an arbitrary color.

| Format | Text orientation |
|---|---|
| Native model and Sirius project | Preserved per element or relationship occurrence, independently of alignment. |
| PNG | Renders the orientation from the active view. |
| Draw.io | Writes and reads the cell style `horizontal=0` for vertical text or `horizontal=1` for horizontal text. |
| Open Group ArchiMate Exchange XML | Exports diagram content using the standard schema. The workbench-specific orientation is omitted. |
| SequenceDiagram.org | Exports the supported textual scenario. Label orientation is omitted. |

## Selection, placement and deletion

**Arrange → Match sizes** copies the dimensions of the first selected node. **Match appearance** copies formatting in selection order and preserves sizes, names and labels. To resize proportionally, Shift-click the reference node last and drag one of its handles. Nodes can shrink to one grid interval, or one diagram pixel with Option or Alt. A container clips child drawings at its border. ArchiMate layer layouts have their own toolbar menu.

**Paste** creates independent concepts. **Edit → Place copied elements as references** reuses the copied concepts in another view of the same model. **Place another occurrence** is available directly on the canvas. Select occurrences and choose **Arrange → Show model relationships** to bring in relationships recorded between their concepts in other views. Each notation has its own group of up to twelve recent types.

**Delete** defaults to the current view. Choose whether to include nested elements. View-only removal keeps concepts and relationships accessible in a **Model inventory** view. Choose **Entire model** to remove the selected concepts and their incident links everywhere. The editor asks again when other views are affected. **File → Close all models** lets you save or discard drafts together.

Drag the body of a straight connector to move both attachment points together. Individual endpoint and bend handles still edit their respective points. Relationships involving primitives and cross-notation elements offer the fundamental ArchiMate relationship types. Cross-notation types are workbench extensions.

**Edit → Find and replace…** supports literal replacement in names, descriptions, display labels and custom property keys and values. Choose a model or all open models, enter a replacement, then review the affected field and view counts before confirming. Undo restores the batch.

Archi import reads horizontal alignment, vertical position and occurrence-level connection labels. Draw.io import recognizes common BPMN task, swimlane, event and gateway stencils and imports supported fill, outline, line width, dash and font styles. Embedded images use placeholders. An unconnected edge end can use the final waypoint when the source file omits its target coordinates.
