# Project tree and editor changes

## Planned interface changes

1. Display dates and times throughout the interface in ISO 8601 format. For example, display a date as `2026-12-06` and a timestamp with a known offset as `2026-12-06T15:30:00+03:00`.
2. Rename the English interface label **Custom properties** to **Properties**.
3. Add an **Include related elements** checkbox to **Move definition to space**. When selected, move the related element definitions and their relationships with the selected definition. Keep their existing IDs so canvas occurrences and document references still resolve.
4. When moving a canvas to another space, offer the same checkbox. With it selected, transfer ownership of the canvas content that the source space no longer needs. Check the remaining canvases, relationships and document references before moving a definition. For example, if two canvases share an entity, moving one canvas keeps the entity in the source space and the moved canvas references its existing ID. An entity and relationship used exclusively by the moved canvas move with it.
5. Place each ERD cardinality label outside the entity outline, beside its own end of the connector. Keep it clear of entity text and the relationship label. Verify both ends after moving or resizing either entity.
6. In the **Element** toolbox, place the ERD **Attributes** controls immediately after **Description** for an entity. Put the **Cardinality** controls in the same position for a relationship.
7. Style the border around these ERD controls consistently with **Appearance → Font**, including the focus state in both interface themes.
8. Use **ERD** as the notation name in all English and Russian interface text, including the palette, toolbox headings and tooltips.

The **Element** toolbox shows assessments and verifications. The tree and deletion dialog no longer offer archiving.

## 0.16 — movable labels on diagram occurrences

- Drag a connector label in two dimensions and show its owning route while selected. Store its fractional distance along the route and canvas-unit offset on this occurrence. Dragging the label preserves endpoints, bends and sequence message time. Moving both endpoints translates the label once.
- Offer external BPMN event, gateway and data labels above, below, left or right with a manual offset. Tasks and subprocesses keep internal names by default and can switch to an external label. Retain pool and lane headers.
- Allow width adjustment, multiline wrapping, keyboard movement and Alt/Option fine positioning. Default to automatic placement, prefer nearby clear positions, and preserve manual placement until reset. Reset only the position. Support undo/redo for each gesture. Preserve the Label/Name fallback, existing slider values and independent placement in each view.
- Deliver manual editing, native persistence and export rendering first, exchange mappings next, then automatic overlap avoidance.

**Required verification at implementation**

| Coverage | Acceptance check |
|---|---|
| ArchiMate 3.2 and 4, BPMN, Sequence, Primitives and mixed-notation views | Test straight, bent, parallel and self-connectors where applicable, including cross-notation links. Drag a label along and away from its route, resize the endpoints and move both together. Check that routes and message order are preserved. |
| BPMN shapes and branches | Place a gateway question above the diamond and separate its two outgoing answers. Check events, data symbols, internal and external task names, long Russian labels and explicit line breaks. |
| Project folder, archive, model file and database | Save and reopen or export and reimport two views of the same objects with different label positions. Verify widths, offsets and mode. Check pre-feature projects, undo/redo and position reset. |
| Diagram interchange | For every supported import/export pair, test incoming fixtures and export/reimport. Check draw.io label geometry in diagrams.net, native Archi and Open Group exports against supported placement fields, and SequenceDiagram.org text for message names and order. When BPMN XML exchange is available, verify external BPMNLabel bounds in bpmn.io and separately test task labels. Record format-specific losses where the target cannot express placement. |
| PNG, clipboard and document figures | Check that fit-to-window and output bounds include displaced labels and that exported line breaks match the canvas. |

## 0.16 — preserve straight connectors during move and resize

When a connector is a single straight segment before a move or resize, keep it straight whenever its endpoints still admit a direct route under the active routing mode. In particular, facing edges can share a horizontal or vertical attachment coordinate even when the element centres are offset. Preserve explicit attachment choices and respect actual obstacles when obstacle avoidance is enabled.

Check two side-by-side elements joined by a horizontal line and two stacked elements joined by a vertical line. Move either element closer or farther away, then resize it asymmetrically while the facing edges still overlap. Verify that the displayed route remains a single segment throughout the gesture and after release, with no new stored bend points after saving and reopening the view.

## 0.16 — moving elements within a container

Compare the immediate parent occurrence at drag start with the destination parent at drop. Moving a child within the same Grouping or other container updates its position and preserves its relationships without opening **Nest Elements**. Passing over another container during the drag has no effect on nesting.

Check a move within a nested Grouping, a move into a sibling Grouping, and a move from the outer Grouping into an inner one. For a drop into a different container, apply the existing nesting rules once, including reuse of an existing qualifying relationship.

### Group drop with only some elements inside the destination

Evaluate each selected element at its final position using the same containment rule as a single-element drop. The pointer location and the selection's combined bounding box cannot establish containment for the whole selection. Move all selected elements by the drag offset. Offer nesting relationships only for elements entering the destination. For elements outside it or already parented to it, skip the relationship prompt and preserve their existing relationships.

Acceptance check: drag three selected elements so that two enter a Grouping and the third ends outside. Only the first two appear in the nesting dialog and can acquire relationships with the Grouping. The third moves with the selection and retains its parent in this scenario. Repeat with every element outside the destination and verify that no nesting dialog opens.

## 0.16 — visual nesting of notes in application components

In a view with Grouping → Grouping → Application Component, place a Note from Primitives onto the component, then repeat by dragging an existing Note. The component occurrence should become the note's immediate parent in both cases. The current nesting eligibility check accepts the surrounding groups but excludes the Note/Application Component pair.

Verify that the note follows the component when moved, that repositioning the note within it requires no relationship prompt, and that its text and parent survive saving and reopening the project. This is visual containment on the view and requires no model relationship.

## 0.16 — draw.io BPMN interchange

- **Task types.** The reported diagram `639П.drawio` contains two service tasks and six user tasks. All eight use `shape=mxgraph.bpmn.task` with `taskMarker=service` or `taskMarker=user`. The importer currently checks the `mxgraph.bpmn.task2` stencil. Recognize both stencils, preserve the task subtype, and export a standard editable draw.io BPMN task with the corresponding marker. Verify all eight types and their icons after import and after export/reimport, including reimport without Archi Sirius private attributes.
- **Annotations and label backgrounds.** Map an explicit BPMN text annotation to BPMN Text Annotation and export it as an editable BPMN annotation. Preserve multiline text and any attached association. Keep ordinary event, gateway and connector labels attached to their original objects. Treat draw.io's default white label background as an unset appearance override; preserve deliberate non-default label backgrounds and the actual fill of the owning shape.
- **Acceptance.** Use the reported file for task counts and white label backgrounds on events and gateways. Add a separate small fixture with a BPMN annotation, a plain text object, an attached label and an explicitly coloured background. Check the exported drawing in diagrams.net and reimport it to verify type, marker, association endpoints, text and background independently.

## 0.14 implementation and acceptance criteria

1. **Preserve the model’s view list.** Importing a model, loading a project from a file or database, and subsequent model or project operations must never generate, save or open an implicit overview containing every model element. Keep unplaced elements and relationships available in Project Tree. Preserve views supplied by the source and their membership, including an intentionally authored overview.

   **Acceptance checks**

   - Import a model containing elements and relationships but zero views. Its Views branch stays empty and the canvas has no active view.
   - Import a model with a partial view and additional unplaced elements. Only the source view appears, showing exactly its original contents.
   - Edit, save, synchronize, close and reopen each project from file and database. Check both Views and Open Items for an unexpected overview, and verify that unplaced objects remain in the model.

2. **Round-trip notes in Open Group ArchiMate XML.** Export a `Note` as a diagram node with `xsi:type="Label"` and its text in `<label>`. Import a free-standing note of this form as `Note`. Keep genuine ArchiMate `Grouping` elements distinct. Verify with a view containing both a multiline note and a grouping. Validate the exported XML against the exchange schema, then reimport and check each object's type, text and bounds.

3. **Keep the size of each occurrence when changing an ArchiMate or primitive type.** Apply the new type's symbol and preserve each occurrence's existing width and height, including conversions between ArchiMate and Primitives. Verify with a manually resized element shown at different sizes in two views. Change its type from Element and check both sizes after saving and reopening.

4. **Use the arrow cursor for selection and the hand cursor for panning.** By default, show the standard arrow over the canvas and object bodies. Click to select, drag an object to move it, or drag on empty canvas to select a region. While Space is held, show an open hand immediately, even over an object. During a drag, show a closed hand and move only the viewport, preserving the selection and object positions. Releasing Space restores selection mode. Verify the cursor changes with the pointer stationary, that losing window focus clears pan mode, and that typing a space in a label still inserts a space.

5. **Preserve note content in native Archi files.** When importing a `.archimate` diagram, read the `<content>` child of each `archimate:Note` into the note's editable body. On native Archi export, write the current body back to `<content>`. Preserve line breaks, significant whitespace and Unicode, including when a note has a separate name. An empty body must round-trip as empty.

   Verify with the supplied model containing 11 notes. Compare each imported body with its source XML text. Edit one note to include multiple lines and XML special characters, clear another, then save and reopen the project, export to `.archimate` and reimport. Check the edited, cleared and untouched notes at each step.

### Open Group ArchiMate Model Exchange

6. **Keep graphical objects in their diagram.** Extend item 2 to visual containers and lines. Import and export a diagram containing a `Label`, a `Container` with a nested node, and a `Line`. Verify their graphical types, nesting and endpoints. The semantic element and relationship counts must stay the same.

7. **Preserve relationship meaning and endpoints.** Retain `Access@accessType` (including Read, Write and ReadWrite), `Influence@modifier` and `Association@isDirected`. Resolve a relationship used as the source or target of another relationship, and a diagram connection used as the endpoint of another connection. Verify an association from a data object to an access relationship, including both connections on the diagram.

8. **Preserve connector geometry.** Import and export `sourceAttachment`, every `bendpoint` in sequence, and `targetAttachment`. Verify a connector with off-centre attachments and multiple bends. Compare coordinates in XML and check the rendered endpoints after reopening.

9. **Preserve labels and styles per occurrence.** Keep each node’s and connection’s local `label`, `documentation` and `style`, including fill and line colours, opacity, line width and font. Verify with two occurrences of the same concept carrying different captions and styles. Editing one occurrence must preserve the other occurrence and the underlying concept’s name.

10. **Round-trip multilingual text and typed properties.** Preserve all `name`, `label`, `documentation` and property `value` entries with their `xml:lang`. Resolve each `propertyDefinitionRef` and retain its definition’s identifier, name and declared type. Verify with bilingual text, multiple language values on one property and a typed property. Check both displayed names and exported definitions and values.

11. **Support whole-model export and stable exchange identifiers.** Offer whole-model and selected-view export. A whole-model export must include every authored view and all elements and relationships, including unplaced ones. Preserve imported identifiers for the model, concepts, views and graphical occurrences. Verify with two views depicting the same relationship. Both connections must refer to one relationship definition, and repeated exports must keep IDs and references stable.

12. **Preserve organization trees.** Read and write every `organizations` block, folder hierarchy, empty folder and `item` reference. Verify a model with two organization trees, the same concept filed in multiple places, and folders containing references to relationships and views. Compare paths, membership and sibling order after reimport.

13. **Preserve view references, viewpoints and model metadata.** Retain `viewRef` drill-down links, `viewpoint` and `viewpointRef` on views, viewpoint definitions, and labels bound through `conceptRef` and `xpathPart`. Preserve model `metadata` and the model’s `version` attribute. Verify with a drill-down to a second diagram, a referenced custom viewpoint and a bound label. Check that the references still resolve after whole-model export and reimport.

**Acceptance checks for Open Group exchange.** Use schema-valid fixtures for items 2 and 6–13. Import, save and reopen the project, export, validate the output against the Open Group XSD and reimport into a fresh project. Compare model and diagram contents with the source, including identifiers, relationship semantics, text, properties and geometry. For selected-view export, compare the selected view and its referenced concepts. Include a read-only access relationship in the comparison because dropping `accessType="Read"` still produces schema-valid XML. [Open Group exchange specification and schemas](https://www.opengroup.org/open-group-archimate-model-exchange-file-format)

### Planned interface refinements

14. **Size the relationship buttons for Russian labels.** In both **Nest Elements** and **Connect Elements**, give each button enough width and height to show its full label below its icon. Check long labels such as «Инициирование» and «Обслуживание» with both enabled and disabled buttons. Text must stay within its own button.

15. **Arrange relationships in semantic pairs.** Use the same two-column grid in both dialogs. Each block has two rows. Read each pair down its column, then continue with the next block below. Place Composition above Aggregation and Triggering above Flow in the first block. In the next block place Realization above Serving and Association above Specialization. Continue with additional relationship types in vertical pairs by meaning or use. Keep **Visual nesting only** on its own full-width row above the grid in **Nest Elements**. Preserve the picker’s existing availability and multi-selection rules.

16. **Use an icon switcher in the Palette.** Replace the text tabs with one four-segment, single-selection control using the [proposed notation icons](notation-icons.svg) for ArchiMate, BPMN, Sequence Diagram and Primitives. Identify each segment by its localized tooltip and accessible name. Reserve the C4 icon for future support.

17. **Join the text alignment and rotation buttons.** In **Appearance**, use three segmented controls in one row: vertical alignment (three buttons), horizontal alignment (three) and text orientation (two). Within each group, segments share borders and have no internal gaps. Use the same selected state and rounded outer corners as **Block / Symbol**.

18. **Rename the Visual toolbox.** Use **Appearance** in English and **Оформление** in Russian wherever the toolbox is named, including its title and the menu used to reopen it.

19. **Indent Palette children like the Projects tree.** Use a consistent additional left indent at each level. Check elements under the ArchiMate Application group («Приложения») and the deeper BPMN event subgroups in both expanded and collapsed states.

20. **Show Clear bends in diagram only for relationships.** Offer this diagram-wide command in the context menu for a connector or a selection of connectors. Omit it from menus for shapes, tools and the empty canvas. Keep the separate command for clearing only the selected connectors’ bends.

21. **Shorten the Russian section heading in the Element toolbox.** Rename «Пользовательские свойства» to «Свойства» in the «Элемент» panel.

22. **Show ArchiMate element type names per view.** Add a **Show ArchiMate element type names** toggle to the selected view’s **Appearance** toolbox. Default it to off, including for existing views without a saved value. When enabled, display each ArchiMate element’s localized type name in addition to its own label. Align the type name to the left side of the shape when the icon is on the right. Use the same type name as the Palette for the model’s notation version and the current English or Russian interface language. Verify with the same element in two views: enable the toggle in one, save and reopen the project, then switch the interface language. Only the enabled view should show the type name, in the newly selected language.

23. **Place ArchiMate AND and OR junction captions below the symbol.** For both junction types, display the element name beneath the circle with a small gap. When the view supplies a Label, use it as the caption. Verify that a caption wider than the circle stays readable at the default junction size and follows the symbol when moved.

The view canvas cursor is also part of this review. Verify the selection arrow, Space-to-pan hand and return to the selection arrow against item 4 above.

### Project example library and system catalog removal

24. **Replace the Workspace menu with Library.** Use **Library → Examples** (Russian **Библиотека → Примеры**) in both the desktop and web menus. Examples is the sole entry. Project documents (Solutions, ADR and Standards & Guidelines) remain accessible from the project tree.

25. **Open examples as independent projects on disk.** Replace all current bundled examples with the five native Archi Sirius projects below. Each template includes a project manifest and its referenced model and document files. On opening an example, choose a destination, create a complete local project copy with its own project identity, and open that copy for editing. Verify that editing, saving, closing and reopening the copy preserves its views and relationships, and that opening the same example again creates a fresh copy. In browsers without directory write access, offer the complete project archive for download.

    | Project | Notation and content |
    |---|---|
    | Колос и печь | ArchiMate 4.0. Use the supplied `kolos-i-pech.drawio` as the source. Carry over all 15 named pages in order, from «01 От поля до прилавка» to «15 Переход к прослеживаемой отгрузке». The source has 163 typed element occurrences with 140 distinct `modelId` values. Reuse each shared element across its views and verify the relationships and layout page by page. |
    | Mining operations | Include dedicated ArchiMate 4.0, BPMN and Sequence views, plus mixed views with explicit cross-notation relationships. For example, trace ore sampling from the architectural laboratory service through the BPMN quality check to the sample registration and assay-result messages. |
    | Yoga school | BPMN only. Include at least five distinct processes covering marketing and lead capture, enrolment, training, certification, student re-engagement and trainer records. Show the participating information systems and the handoffs between staff and systems. |
    | Clay cup marketplace | Sequence diagrams only. Show catalog publication on the shop’s own site, sales through an external marketplace, and the Stripe checkout, payment confirmation and order fulfilment interactions. |
    | School summer weather diary | Primitives only. Show several processes from preparing the diary and observation schedule through collecting precipitation, cloud cover and temperature readings, analysing results and preparing the school presentation. |

    **Deduplicate the Колос и печь model across all 15 views.** Reuse one model element per shared `modelId`. Review elements with different IDs for genuine duplicates by type, meaning and properties before merging them. Redirect every occurrence and relationship endpoint to the retained element. Match connectors after resolving their endpoints to model elements. Compare relationship type, direction, access mode and semantic description to distinguish parallel relationships. The 154 source connectors contain two repeated endpoint-and-label combinations: `settle → schedule` (Access · read) and `nodea → image` (Association · создан из образа). Verify that confirmed duplicates share one model relationship and that every original view still shows its occurrences with their positions, labels and connector routes.

26. **Retire the system catalog throughout the application.** Remove its toolbox and management UI, example catalogs, server endpoints, persistence code, catalog-specific database schema and migrations for active installations, and dependencies in documents, imports, exports, tests and documentation. Check clean installation and upgrade separately. Existing projects must still open with their models, views, relationships and documents, including projects that previously referenced catalog entries. Scope the database change to system-catalog storage; project storage and the notation type registry serve independent purposes.

27. **Typed document categories.** Documents and its categories start collapsed. The Russian display label for ADR is «Реестр решений». Projects store category identifiers and user-authored titles independently of the interface language. Older category identifiers remain readable.

## Released in 0.12.0

Implemented in the source for 0.12.0. Physical Mac trackpad and native font panel acceptance checks are pending.

1. Allow users to rename any model, including the only model in a project. Preserve its identity and references from views and documents.
2. Superseded: a new space starts without a canvas. Use **New canvas…** to add one.
3. Add a **Documents** branch to the project tree with three direct children: **Solutions**, **ADR** and **Standards & Guidelines**. Clicking a category expands or collapses its document list. Clicking a document title opens its editor. Use the **Project** menu to browse collections. Give all four branches icons and supply icons for the other tree entries that currently lack them.
4. Show the full model list under **Models** in the current project tree when opening a project file or working from the database. Include models with zero open views. Closing a model's views keeps its entry visible and lets the user expand it and reopen any view directly. Keep **Open Items** for the current workspace. Verify with a three-model project that all three names remain visible after closing every view and reopening the project from either source.
5. Make the project the unit of Open, Save and Save As for both file and database workflows. Remove Recent models and all commands for reopening recently used models from every menu, including native macOS, web and context menus. Offer Add model and Delete model within the current project and confirm deletion. Persist model additions and deletions with the project. Keep model import and export as exchange operations and allow individual views to open and close within the workspace.
6. Rename **Model Tree** to **Project Tree** in the panel title, menus, tooltips, accessibility labels and documentation. Give the **Relationships** branch under each model its own icon, matching the size and style of the other branch icons. Keep the relationship-type icons on individual relationships.
7. Match Archi's canvas navigation. Holding Space and dragging with the mouse pans the view, including when the drag starts over an element. A two-finger scroll on a macOS trackpad pans horizontally and vertically. Pinching continues to zoom. With Space released, pressing and dragging an element moves it on the canvas. Verify that panning preserves element positions and that dragging an element preserves the viewport position.
   On a physical Mac trackpad, slowly spread two fingers, then reverse direction within the same gesture. The canvas should follow small changes in finger separation smoothly in both directions. Compare against Archi on the same device, checking for the reported jumps of several percentage points at gesture onset and during movement.
8. Preserve the attachment position at each end of an imported Archi connector for each view occurrence. Reproduce the connector from the manual resend step to the universal-model JSON generation step in the supplied Archi file. Compare both endpoints against the original Archi view immediately after import and after saving and reopening the project. Honor explicit anchors where supplied and reproduce Archi's boundary intersection for implicit anchors instead of collapsing both ends to top-edge midpoints.
9. In **Appearance → Font**, offer the same **Left**, **Center** and **Right** alignment buttons for selected relationships as for elements. Apply alignment to the displayed relationship name or Label, including every line of a multiline Label. Store alignment per relationship occurrence in the view, independently of its position along the connector and its text rotation. Verify that alignment survives saving and reopening the project.
10. Show a pointer with a small directed-link badge on circular connection handles. Highlight the hovered handle and show the tooltip **Drag to connect**. Square resize handles use the directional resize cursor for their edge or corner. While **Connect** is active, dragging a square handle starts a relationship and shows the connection cursor. Highlight a valid target and its exact attachment point during the drag. Show the not-allowed cursor over an incompatible target.
11. Extend the shared relationship picker used by **Connect Elements** and **Nest Elements**. Define the two-row, four-column layout below once in that component. Both dialogs use its icons, relationship availability rules, direction switch and preview sentence. In nesting mode only, show **Visual nesting only** on a separate full-width row above the grid.

    | Column 1 | Column 2 | Column 3 | Column 4 |
    |---|---|---|---|
    | Composition | Triggering | Realization | Association |
    | Aggregation | Flow | Serving | Specialization |

12. Move the recently used element types into the main diagram toolbar after the fit controls, separated by a vertical divider. Remove the separate recent-elements toolbar. Keep the existing per-view history of up to twelve types per notation, notation separators, muted palette colors and click-to-place behavior.

13. Add **Choose Font…** to the **Appearance → Font** selector in the desktop app. Open the system font dialog with the current font selected and apply the chosen family, size and style to the selected elements or relationship labels in the current view.

14. Restore separate **Export** and **Import** groups in the **File** menu for data exchange commands. Place PNG export below both groups in its own section.
