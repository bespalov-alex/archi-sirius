# Documents in a space

Right-click a space and select **New Markdown document**. Enter a title. Double-click the document in Spaces or on a canvas to open the editor. Documents can share a folder with canvases and attachments. In Spaces, a connected pair of boxes identifies a canvas, a page with a folded corner identifies a file, and an M with a down arrow identifies Markdown. Open Items uses the same canvas and Markdown icons.

Drag the editor by its title. Resize it from the lower corner to give the editing area more room. The toolbar supports headings, lists, tables, images, links, emphasis, underline, highlighting and case changes. Switch between visual editing and Markdown source at the bottom of the editor.

Place the cursor in the document, click **Insert canvas**, and choose a canvas. The editor shows the figure at the cursor. In Markdown source the image points to `archisirius://canvas/<id>`. PDF and DOCX export embed the figure at that position.

Drag a document from Spaces onto a canvas to create a resizable card. When tree tracking is enabled, selecting the card also selects its source document in Spaces. To show an excerpt, place the cursor at its start and choose **Mark a canvas excerpt**. The editor inserts a hidden marker with a stable ID. The excerpt ends at the next marker or the end of the document. Select that excerpt in the card’s Appearance settings. Other placements can still display the whole document.

Open the document management controls from the editor for scope inventories, ADR citations, standards rules and issued revisions. To generate scope, select source canvases and objects, review the resulting rows, and insert the table. Issue a revision to keep its contents and figures. Export DOCX or PDF locally. The project directory holds the Markdown body as a UTF-8 file and its purpose and revision metadata in the manifest. The server stores one Markdown row per document.

[Space layout](spaces.md) · [Working copies and synchronization](project-storage.md)
