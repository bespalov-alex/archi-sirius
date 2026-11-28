# Project documents and systems catalog

Use the **Project** menu to browse or create documents in Solutions, ADR or Standards & Guidelines. In **Project Tree → Documents**, click a category to expand or collapse it, then click a document title to edit its name in **Element Data**. Double-click the title or choose **Open document** in the panel to open the editor. Documents belong to the project and may reference views from different models.

| Section | Starting point |
|---|---|
| Solutions | Describe the initiative, As-Is and To-Be, gaps, work packages, dependencies and acceptance. |
| ADR | Record context, alternatives, a decision and consequences. Cite an ADR from several solutions. |
| Standards & Guidelines | Choose a standard, principle, guideline or pattern. Add required or recommended rules and set an owner, applicability and review date. |

## Author, issue and export

1. Select **New document**. Enter a title, owner and status. Switch between **WYSIWYG** and **Markdown** below the editor. Both modes edit the same body.
2. Choose **Insert diagram**, a view, its stage and a caption. Inserting a figure saves the document and image. A portable project file carries the image.
3. Choose **Generate scope**. Select views, additional model objects and catalog systems, then **Review scope**. Classify each object, record the rationale and an acceptance criterion, and insert the tables. Regeneration replaces the block between the generated inventory headings. Keep original commentary outside this block. Scope classifications survive refresh.
4. Choose **Cite document** to reference a draft or issued revision and optionally a specific standard rule. Use an ADR for an exception request. Set the decision status and review date. The referenced document lists its callers.
5. **Save draft** persists the source. **Issue revision** captures the current linked diagrams and the document contents, including reviewed tables. Regenerate inventories before issue if model changes affect scope. Use the DOCX and PDF buttons beside a revision to export that edition after later edits. Main export buttons export the current draft.

DOCX stores text and native Word tables, with PNG figures. PDF embeds the figures and repeats table headers. Both exports run on the local client. A desktop can export offline from a transferred project file.

## System catalogs

Under **Project → Systems catalog**, create a catalog within an organization or choose an example. Retail, healthcare and logistics each include ten systems and ten child resources. **New record** accepts parents, dependencies, operating dates, roadmap project, owners, criticality, SLA, SLO, technology and custom fields. Map a record to existing business processes or functions with **Mapped business processes**. Maintain owner, approval and criticality choices in **Reference lists**.

Filter and page through records or export the filtered rows as CSV. Archive a record from its detail page. A permanent delete is available after archival and requires confirmation. Move child resources and remove dependent references first.

Use **View → System catalog toolbox** to browse or drag a record onto a view. From its element properties or tree context menu choose **Open catalog record**. Catalogs live separately in PostgreSQL. The placed concept stores the catalog identifier, record identifier and captured fields in its model properties. A model file retains this snapshot. Project files additionally retain all documents, revisions and figures.

## Shared storage and portability

The desktop includes its own Sirius Web server and PostgreSQL. A shared installation uses the same application and database from multiple browser sessions. View saves check diagram revisions, document saves check the project document collection revision and record edits check their catalog revision. A conflicting edit is rejected. Refresh before editing a newer revision.

**File → Save project file as…** saves a portable snapshot. **Open project file…** opens a copy or offers synchronization when the source project exists. Conflicting revisions require review.
