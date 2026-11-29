# Project tree and editor changes

## Next release

1. **Preserve the model’s view list.** Importing a model, loading a project from a file or database, and subsequent model or project operations must never generate, save or open an implicit overview containing every model element. Keep unplaced elements and relationships available in Project Tree. Preserve views supplied by the source and their membership, including an intentionally authored overview.

   **Acceptance checks**

   - Import a model containing elements and relationships but zero views. Its Views branch stays empty and the canvas has no active view.
   - Import a model with a partial view and additional unplaced elements. Only the source view appears, showing exactly its original contents.
   - Edit, save, synchronize, close and reopen each project from file and database. Check both Views and Open views for an unexpected overview, and verify that unplaced objects remain in the model.

2. **Round-trip notes in Open Group ArchiMate XML.** Export a `Note` as a diagram node with `xsi:type="Label"` and its text in `<label>`. Import a free-standing note of this form as `Note`. Keep genuine ArchiMate `Grouping` elements distinct. Verify with a view containing both a multiline note and a grouping. Validate the exported XML against the exchange schema, then reimport and check each object's type, text and bounds.

3. **Keep the size of each occurrence when changing an ArchiMate or primitive type.** Apply the new type's symbol and preserve each occurrence's existing width and height, including conversions between ArchiMate and Primitives. Verify with a manually resized element shown at different sizes in two views. Change its type from Element and check both sizes after saving and reopening.

4. **Use the arrow cursor for selection and the hand cursor for panning.** By default, show the standard arrow over the canvas and object bodies. Click to select, drag an object to move it, or drag on empty canvas to select a region. While Space is held, show an open hand immediately, even over an object. During a drag, show a closed hand and move only the viewport, preserving the selection and object positions. Releasing Space restores selection mode. Verify the cursor changes with the pointer stationary, that losing window focus clears pan mode, and that typing a space in a label still inserts a space.

5. **Preserve note content in native Archi files.** When importing a `.archimate` diagram, read the `<content>` child of each `archimate:Note` into the note's editable body. On native Archi export, write the current body back to `<content>`. Preserve line breaks, significant whitespace and Unicode, including when a note has a separate name. An empty body must round-trip as empty.

   Verify with the supplied model containing 11 notes. Compare each imported body with its source XML text. Edit one note to include multiple lines and XML special characters, clear another, then save and reopen the project, export to `.archimate` and reimport. Check the edited, cleared and untouched notes at each step.

## Released in 0.12.0

Implemented in the source for 0.12.0. Physical Mac trackpad and native font panel acceptance checks are pending.

1. Allow users to rename any model, including the only model in a project. Preserve its identity and references from views and documents.
2. When creating a model, create exactly one empty view named **Empty** and open it immediately.
3. Add a **Documents** branch to the project tree with three direct children: **Solutions**, **ADR** and **Standards & Guidelines**. Clicking a category expands or collapses its document list. Clicking a document title opens its editor. Use the **Project** menu to browse collections. Give all four branches icons and supply icons for the other tree entries that currently lack them.
4. Show the full model list under **Models** in the current project tree when opening a project file or working from the database. Include models with zero open views. Closing a model's views keeps its entry visible and lets the user expand it and reopen any view directly. Keep **Open views** for the current workspace. Verify with a three-model project that all three names remain visible after closing every view and reopening the project from either source.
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
