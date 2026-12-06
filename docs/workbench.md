# Editing in Archi Sirius 0.14.0

**Archi Sirius → Settings… → Interface → Language** switches between English (the default) and Russian while the project stays open. The profile remembers language, theme and panel opacity. Model content, catalog identifiers and document text retain their original values.

A notation with one palette group opens that group by default. Notations with several groups start collapsed. The palette remembers subsequent choices. Expand a domain or a BPMN event category to keep it open on subsequent visits and launches. ArchiMate 3.2 and 4.0 have separate expansion histories. Search temporarily expands matching sections. Clear the filter to return to your saved layout.


## Start a diagram

1. Click **+** in the **Spaces** header. Enter a name to create an empty space. Right-click the space and choose **New canvas…** to create its first canvas.
2. Open **Window → Palette**, choose **ArchiMate** and expand a domain such as **Business**. Drag **Business Process** onto the canvas. Double-click the figure to rename it.
3. Add a second figure. Select the first and drag a connection handle just outside its border to the second. Choose a permitted relationship type and direction. If the model already contains a matching relationship between the same source and target, the picker defaults to reusing it. Choose **Create independent relationship** for a separate model identity. Reusing a relationship already placed between those occurrences selects the existing connector.
4. Choose **Space → Save working copy** to write the folder. Choose **Space → Database → Push changes…** to synchronize a linked copy. Use **Space → Export model file…** to exchange one model.

Drag a component to update its connectors. A straight connector slides along the opposite boundary when there is room. Moving one endpoint releases obsolete bends. Moving both endpoints together translates their bends by the same distance. Sequence messages keep their position on the timeline.

With selection tracking enabled in **Spaces**, click an empty part of the canvas to reveal the active canvas. Click a model element or relationship to reveal its tree entry. A search that hides the target is cleared.

**Connect elements** and **Nest elements** use the active model’s ArchiMate version and the chosen direction. Direct relationships are enabled by default. For example, two application components can be composed in both 3.2 and 4.0. Triggering between those components is a derived relationship. To model such a summary, select **Include derived relationships**, then choose **Triggering** when the behavior of the first component actually triggers behavior of the second. An entry in the table alone does not establish causation. Access between two application components stays disabled. The editor records the selected relationship without generating any intermediate concepts or connectors. [ArchiMate 3.2 relationship tables](https://meta.linked.archi/archimate3/relationship-tables/) · [ArchiMate 4 relationship tables](https://meta.linked.archi/archimate4/relationship-tables/)

An architecture project contains related models and documents. You can open several projects in your workspace.

A **model** groups concepts, relationships and canvases. A **canvas** is one drawing of those concepts. For example, a service on two canvases shares a model identity and name, while each drawing has its own position, fill and display label.

## Workspace and canvases

Open **Archi Sirius → Settings… → Interface** to choose a light or dark workspace and adjust toolbox opacity from 10% to 100%. Changes take effect immediately. The macOS app stores these values in the user’s application preferences file. The web editor stores them in the browser profile for the current site.

Right-click a model, notation folder, relationship folder or selected objects in **Spaces** and choose **Delete unused objects…**. Review the list before confirming. The editor checks every canvas, including closed canvases, and retains references from other relationships, containment, document scope and catalog mappings. Cleanup evaluates the selection before deletion, so removing an unused relationship preserves its endpoints during that operation. **Edit → Undo** restores the removed objects.

Use **Window** to open or close an individual panel. **Element** edits identity, type, description and custom properties. **Appearance** edits the selected drawing, including its display label, shape, fill, text and connector style. Drag any panel by its header. Drag its lower-right corner to resize it while an element is selected. You can also focus the resize handle with Tab and use the arrow keys. **Window → Reset window layout** restores all six panels.

Each open project has a root in **Spaces**. Click a root to activate its working copy. **Space → Local storage** opens or creates a file project. **Space → Database** browses, creates and uploads projects, and pulls or pushes changes. **Space → Close selected project…** acts on the active root. The storage guide describes folders, archive exchange and conflict choices. [Project storage](project-storage.md)

Select a project, model, stored folder, canvas, model element, relationship or document in the tree to edit its name in **Element**. Press Enter or leave the name field to finish editing. Generated sections such as **Models** and **Documents** have fixed names.

Select a project or model in **Spaces** to edit **Name** and **File name** separately in **Element**. **Name** is stored inside the project or model. **File name** is the local filename suggested for its next portable export.

Right-click a model under the project’s **Models** branch to rename it, create a canvas or delete the model. Renaming preserves its identity. Deletion asks for confirmation and takes effect in storage when you save the project. A new model opens with one blank canvas named **Empty**.

Projects and Palette use bold text for expanded branches and selected items.

**Open Items** lists canvases you have visited in the current project. Click a name to switch to it and reveal it in the project tree. Close a row to free workspace while keeping its diagram and edits in the model. Reopen it from **Projects → Canvases**. Closing the last row leaves the canvas empty. Right-click a model and choose **Close model canvases** to close its tabs together. **Space → Close project** closes the entire project. From the empty workspace you can open a stored project or a project file.

The toolbar groups history, clipboard and deletion, diagram editing and arrangement, and canvas controls. Hover over controls and canvas handles for their action. The **Primitives** palette contains generic shapes for diagrams and Draw.io interchange.

## Find an element

- Type part of its name in the project tree to filter all open models in the project. Matching branches expand. Clear the filter to return to the full tree. Elements with no assigned folder appear under their domain. Imported and custom folders keep their hierarchy and group their contents by domain.
- Enable the target button in the tree header to follow canvas selection. Turn it off to browse or select tree elements independently. **Show in canvas** in an element's context menu navigates explicitly.
- Choose **Edit → Find and replace…** (⌘F on macOS). Initially the dialog searches for a case-insensitive substring of the name across all open models. Choose **Exact text** for whole-field equality, **All text attributes** to include descriptions, per-canvas labels, type, external IDs and custom property keys and values, or a specific model to narrow the scope. Click a result to open its matching occurrence. Results show each concept once per model.

**Edit → Find and replace…** supports literal replacement in names, descriptions, display labels and custom property keys and values. Choose a model or all open models, enter a replacement, then review the affected field and canvas counts before confirming. Undo restores the batch.

Select an element and choose **Element → Change element type…**. The dialog opens on its current notation. Switch notation tabs or search by type name, select the new type and choose **Change type**. The change applies to occurrences throughout the model and converts incompatible relationships. **Cancel** leaves the selection unchanged.

## Merge duplicate model elements

1. In the tree or on the canvas, click the element that should survive. On the canvas, Shift-click the other elements. In the tree, use Command-click or Ctrl-click to pick individual concepts from the same model. Shift-click selects a contiguous range in tree order.
2. Right-click a selected element and choose **Merge duplicates…**. The confirmation identifies the survivor. Different types are rejected before anything changes.
3. Confirm to update every affected canvas in one undoable operation. Save the working folder. For a linked project, push to share the merge and resolve any concurrent changes.

The first element keeps its identity, name, folder and external ID. Unique descriptions and distinct custom key/value pairs are combined. Other external IDs become custom properties. A canvas containing only the duplicate retains its drawing and position, linked to the surviving concept. Where both elements appear in a canvas, connectors and nested children move to the surviving drawing. If a remap would violate relationship rules (for example a BPMN pool boundary), the canvas keeps the separate drawings of the same surviving concept. Existing relationship IDs, including relationships used as endpoints, are preserved. The model file is the most complete exchange format for these links.

## Text, color and exchange

In the macOS app, **Visual → Font → Choose Font…** opens the system font panel. Click **Choose** to apply the family, size and style to the selected occurrences. Relationship labels support left, center and right alignment, including multiline labels.

In **Appearance**, the font selector, size and four emphasis buttons share a row. Choose the **Vertical text** icon for a quarter-turn, including on a relationship label. Each style belongs to the occurrence in that canvas. The top swatch row contains the base colors. The middle row emphasizes the hue. The bottom row provides a darker, saturated shade. The white button with a red diagonal resets the field to its default. Use the adjacent color well for an arbitrary color.

| Format | Text orientation |
|---|---|
| Native model and Sirius project | Preserved per element or relationship occurrence, independently of alignment. |
| PNG | Renders the orientation from the active canvas. |
| Draw.io | Writes and reads the cell style `horizontal=0` for vertical text or `horizontal=1` for horizontal text. |
| Open Group ArchiMate Exchange XML | Exports diagram content using the standard schema. The workbench-specific orientation is omitted. |
| SequenceDiagram.org | Exports the supported textual scenario. Label orientation is omitted. |

## Selection, placement and deletion

To connect one source to several targets, select the source first, then Shift-click each target and choose **Connect**. The picker lists only relationship types available for every pair. Reverse the direction to connect all targets back to the first element. For ArchiMate, **Include derived relationships** also considers relationships permitted by derivation. Existing model relationships can be reused independently for each target. Undo removes the entire batch in one step.

Palette sections and BPMN event subgroups have color-coded icons. [Preview the proposed notation icons](notation-icons.svg), including the proposed C4 symbol.

**Arrange → Match sizes** copies the dimensions of the first selected node. **Match appearance** copies formatting in selection order and preserves sizes, names and labels. Drag a resize handle on any selected node to add the same width or height delta to every selected node. The last selected node has white handles and peers have gray handles. Nodes can shrink to one grid interval, or one diagram pixel with Option or Alt. A container clips child drawings at its border. ArchiMate layouts appear together in Arrange.

**Copy** works on a canvas selection and on elements or relationships selected in **Spaces**. Hold Command on macOS or Ctrl on Windows and Linux to include both elements and relationships in one tree selection. Select the destination canvas and use **Paste** (Command/Ctrl+V) to preserve the semantic IDs across models. Pasting a relationship also transfers its endpoints, reusing matching endpoints already on that canvas. Same-named objects with different IDs remain separate. Each new occurrence has its own canvas ID. The target model retains its own copy and subsequent edits are local to that model.

Choose **Edit → Paste independent clone** (Command/Ctrl+Shift+V) for fresh element and relationship identities. Right-click a destination model and use either paste command to add semantic objects to its inventory without opening a canvas. Diagram annotations belong to canvases. A type or relationship unavailable in the destination profile stops the transfer before the model changes.

**Edit → Clone independently** (Command/Ctrl+Shift+D) creates new concepts and internal relationships. **Place another occurrence** is available directly on the canvas. Select occurrences and choose **Arrange → Add model relationships** to bring in relationships recorded between their concepts in other canvases. Each notation has its own group of up to twelve recent types. Choosing a type in the palette or on the recent tools bar moves it to the front of its group. The user profile restores this history per project and canvas on the next launch, including tool choices made since the last project save.

**Delete** defaults to the current canvas. Choose whether to include nested elements. Canvas-only removal keeps concepts and relationships in the model catalog. Other drawings keep their existing contents. Drag a concept from the tree to show it again. Old inventory canvases are read as catalog data. Choose **Entire model** to remove the selected concepts and their incident links everywhere. The editor asks again when other canvases are affected. **Space → Close all models** lets you save or discard drafts together.

## Move a connector or change its shape

Hold **Control** and drag a straight section of a connector, including its midpoint handle. A horizontal section moves up or down, a vertical section moves left or right, and a diagonal section moves parallel to itself. On a single straight connector, both ends slide along their shapes while attachment points are available. Drag beyond that range to add connecting elbows. Hold **Alt** or **Option** as well for pixel positioning.

| Drag target | Result |
|---|---|
| Control-drag on the line or a midpoint handle | Shifts the whole segment. On a route with several bends, the adjoining segments adjust. |
| Body of a straight, single-segment connector with no manual bends | Moves both attachment points together. |
| Handle at either end | Moves that attachment point along its shape. |
| Mid-segment bend handle | Inserts a bend. Drag an existing bend handle to reposition it. |
| Relationship label | Moves the label along the route. |
| Sequence message between participants | Moves the message in time along the lifelines. |

Use **Edit → Undo** to reverse a drag. To clear existing bends, right-click the selected connector and choose **Clear selected connector bends**.

## Import and exchange

Relationships involving primitives and cross-notation elements offer the fundamental ArchiMate relationship types. Cross-notation types are workbench extensions.

Archi import reads horizontal alignment, vertical position and occurrence-level connection labels. Draw.io import recognizes common BPMN task, swimlane, event and gateway stencils and imports supported fill, outline, line width, dash and font styles. Embedded images use placeholders. An unconnected edge end can use the final waypoint when the source file omits its target coordinates.

## Fit and arrange

**Arrange → Fit to contents** measures the displayed label in its current font. On a container it fits children first, then gives each column a common width and each row a common height. Child order follows their previous top-to-bottom and left-to-right positions. A centered top caption wraps around the icon while keeping its center aligned with the shape.

**Arrange → ArchiMate · connected layers (experimental)** orders the selected ArchiMate branches, or the top-level branches when the selection is empty. Serving and realization have the strongest influence on placement. A façade serving a business process can share its column, followed by the functions and components behind the façade. Additional relationships increase the weight of the corresponding pair. Disconnected elements follow in the outer bands. Undo restores the previous positions.

Select a canvas in **Spaces** or **Open Items** to edit its name and description in **Element** and its canvas settings in **Appearance**. **Grid step, px** controls grid dots, snapping, ports and bend lanes in the current canvas. The default is 8. Newly placed shapes use an even number of intervals in each dimension so side midpoints coincide with grid lines. **Layout spacing, px** controls gaps. Changing it updates the last automatic layout. Choose **Arrange on grid** in **Appearance** to apply a layout to an existing manual diagram. New canvases default to **Rounded corners with obstacle avoidance**, which routes around nearby shapes and penalizes crossings with previously routed connectors. Explicit bends take precedence.

## Organize a model

Folders appear before their contents. In the tree, click the first concept, then Shift-click the last visible concept to select a range. Use Command-click or Ctrl-click to toggle individual entries. Drag the selection onto a folder in the same notation, onto the canvas, or onto a canvas in the tree. When the canvas is closed, selecting a concept keeps the canvas closed.

The **Relationships** branch mirrors the folder path of each relationship's source, including its notation. Moving the source updates that path. Select relationships of the same type and with the same ordered semantic endpoints and choose **Merge duplicates…**. The first selected relationship survives. Descriptions, custom properties and references from other relationships are retained across canvases. **Delete from model…** in the tree removes selected concepts or relationships everywhere after confirmation.

## Visual settings and panels

Select several figures or connectors to apply an appearance change to all compatible selections. Label, font and direction work across both. Choose **Block** or **Symbol** for ArchiMate elements. For a relationship, the controls below **Label** set line style, width and label position. Use the groups in **Font** to set alignment and text rotation. Each color control remembers nine recent custom colors. Nesting offers icon buttons for compatible relationship types and remembers the last confirmed type during the session. Floating panels retain their relative positions as the window expands or contracts.

## Canvas navigation and notes

Zoom with Command/Ctrl and +, − or 0 (100%), or pinch the trackpad over the canvas. The toolbar offers fit-to-window and fit-to-width between floating panels. Use **Note** next to **Group**, then click the canvas. Notes use a white fill, a black outline and Association links.

## Model notation and diagram annotations

Select a model in **Projects → Models**, then choose **Element → Notation version**. Existing models default to ArchiMate 3.2. The palette, relationship picker, change-type dialog and recent tools follow the active model. Converting a populated model reviews ambiguous mappings across all its canvases. Choose **Create an independent model** to retain the original. Open Group exchange export uses the 3.x schema and requests a mapping for 4.0 concepts when needed.

In ArchiMate 4, the palette and change-type dialog list Common, Business, Application, Technology, Strategy, Motivation and Implementation in that order. Common starts with Service, Process and Function and ends with Grouping.

**Palette → Primitives → Diagram annotations** contains **Note** and **Visual Group**. These objects and their connectors belong to their canvas. They are available on the canvas and travel with that canvas. In Open Group XML their diagram types are `Label`, `Container` and `Line`.

## Opacity and outlines

Select one or more occurrences and use **Visual → Opacity** (0–100%). For overlapping sets, place two shapes on the same level, lower their opacity and adjust their stacking order. A container’s opacity applies to its own drawing. Children retain their own settings. Shapes support **Outline color** and **Outline width**. For relationships, **Line width** and **Label position along connector** share one row. Default relationships are two diagram pixels wide.

Project and model files retain these settings per occurrence. PNG renders the displayed opacity. Draw.io stores the cell opacity, stroke width and stroke color. Open Group XML represents opacity using the alpha channel of supported colors and rounds widths to a positive integer as required by the schema. SequenceDiagram.org exports the textual scenario.


## Exchange and appearance in 0.14

**Space → Export ArchiMate…** offers the whole model or a selected canvas. A whole-model export includes unplaced concepts from the model inventory. Viewless imports keep their actual canvas count. **Export Archi model (.archimate)…** writes the model in native Archi XML. To edit an imported note body, change **Appearance → Label**. The native exporter writes this field to the note’s content and preserves its separate name. Conversion from the version 4 profile to exchange version 3.2 uses the mapping dialog.

Select a canvas in Projects or click its background. In **Appearance**, enable **Show ArchiMate element type names** to display localized type names on that canvas. The default is off. An AND or OR junction’s own caption appears below its circle.

**Library → Examples…** creates an independent working project. Document categories start folded. Open their context menu to create or browse documents. Projects store stable category identifiers `solutions`, `adr` and `standards` and display their titles in the selected interface language.

### Sequence source and clipboard

Open a sequence canvas and choose **Edit sequence source…** from Edit or the canvas context menu. The canvas stores the script alongside editable participants, fragments and messages. The Library contains Russian-language example projects. Project titles identify their notations. Right-click the canvas in Projects or its canvas and choose **Copy canvas as PNG** to paste an image into a document. [Sequence text and draw.io exchange](sequence-compatibility.md)

### Moving a label

Drag the text of a connector to place it on either side of the line. Click the text and use the arrow keys to adjust its position by one grid step. Hold Alt/Option while dragging or pressing an arrow for one-unit adjustments. The same gestures work on external BPMN labels. The message time, endpoints and bends stay fixed.

In **Appearance**, set **Label width** to wrap long names. Events, gateways and data references start with external labels. Choose a side explicitly or leave placement automatic. Activities start with their name inside and offer the same external positions. Pools and lanes retain their headers. **Reset label position** restores automatic placement and keeps the wrap width. Each canvas stores its own choice.

| Format | Label placement |
|---|---|
| Project folder, project archive, model file and database | Each occurrence retains its position, side and wrap width. |
| draw.io | Uses native edge-relative coordinates, offsets and label styles. An optional Archi Sirius attribute retains placement preferences on reimport. |
| Native Archi | Maps connector positions to source, middle or target in Archi. A feature on the connection retains finer placement for return to Archi Sirius. |
| Open Group ArchiMate XML and SequenceDiagram.org | Exchange label or message text. These formats do not define canvas offsets for a connection caption. |
| PNG, clipboard PNG and document figures | Render the visible positions. The image bounds include displaced text. |
