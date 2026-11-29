# Project documents and systems catalog

Use the **Project** menu to browse or create documents in Solutions, ADR or Standards & Guidelines. In **Project Tree → Documents**, click a category to expand or collapse it, then click a document title to edit its name in **Element**. Double-click the title or choose **Open document** in the panel to open the editor. Documents belong to the project and may reference views from different models.

| Section | Starting point |
|---|---|
| Solutions | Describe the initiative, As-Is and To-Be, gaps, work packages, dependencies and acceptance. |
| ADR | Record context, alternatives, a decision and consequences. Cite an ADR from several solutions. |
| Standards & Guidelines | Choose a standard, principle, guideline or pattern. Add required or recommended rules and set an owner, applicability and review date. |

## Author, issue and export

1. Select **New document**. Enter a title, owner and status. Switch between **WYSIWYG** and **Markdown** below the editor. Both modes edit the same body.
2. Choose **Insert diagram**, a view, its stage and a caption. Inserting a figure saves the document and image. The project folder carries the figure in `documents/assets/`.
3. Choose **Generate scope**. Select views, additional model objects and catalog systems, then **Review scope**. Classify each object, record the rationale and an acceptance criterion, and insert the tables. Regeneration replaces the block between the generated inventory headings. Keep original commentary outside this block. Scope classifications survive refresh.
4. Choose **Cite document** to reference a draft or issued revision and optionally a specific standard rule. Use an ADR for an exception request. Set the decision status and review date. The referenced document lists its callers.
5. **Apply draft to project** puts the Markdown and figures in the project working copy. Save the project to persist them. **Issue revision** captures the current linked diagrams and the document contents, including reviewed tables. Regenerate inventories before issue if model changes affect scope. Use the DOCX and PDF buttons beside a revision to export that edition after later edits. Main export buttons export the current draft.

DOCX stores text and native Word tables, with PNG figures. PDF embeds the figures and repeats table headers. Both exports run on the local client. A desktop can export offline from a transferred project folder.

## System catalogs

Under **Project → Systems catalog**, create a catalog within an organization or choose an example. Retail, healthcare and logistics each include ten systems and ten child resources. **New record** accepts parents, dependencies, operating dates, roadmap project, owners, criticality, SLA, SLO, technology and custom fields. Map a record to existing business processes or functions with **Mapped business processes**. Maintain owner, approval and criticality choices in **Reference lists**.

Filter and page through records or export the filtered rows as CSV. Archive a record from its detail page. A permanent delete is available after archival and requires confirmation. Move child resources and remove dependent references first.

Use **View → System catalog toolbox** to browse or drag a record onto a view. From its element properties or tree context menu choose **Open catalog record**. Catalogs live separately in PostgreSQL. The placed concept stores the catalog identifier, record identifier and captured fields in its model properties. A model file retains this snapshot. Project files additionally retain all documents, revisions and figures.

## Shared storage and portability

The desktop includes its own Sirius Web server and PostgreSQL. A shared installation uses the same application and database from multiple browser sessions. Vault saves check the project timestamp, diagram revisions and the revision of the edited document collection. Catalog edits check their own revision. A conflicting edit is rejected. Refresh before editing a newer revision.

**File → Save project file as…** saves the project manifest and its contents. A typical folder looks like this.

```text
Project.archiproject
models/
  Order Management/
    Model.archisirius
documents/
  Solutions/Order Intake.json
  ADR/Message Delivery.json
  Standards & Guidelines/Event Contracts.json
  assets/<figure-id>.json
```

The version 3 manifest lists the name, ID, role and relative path of each model, document and figure. Document JSON contains Markdown, revision history, references and catalog snapshots. Each version 2 model file stores its notation profile, semantic objects, diagram occurrences and local annotations. Paths use filesystem-safe names. Models or documents with colliding names receive distinct paths and retain their IDs.

On macOS, open the manifest. In a browser, choose the project folder or its downloaded ZIP. Browsers with writable directory access can save directly to the folder. **File → Save project file** writes to the attached folder or prompts for a destination. Opening a ZIP, a legacy bundle or a folder creates a file working copy. If the source Vault project is available, **Stage changes for … in Vault** compares the complete file with its saved base. Review the changes and choose **Vault → Save changes to Vault** to commit them.

Only manifest entries appear in a restored project. Opening an incomplete folder lists the missing paths and restores the available content in a separate project. Saving the partial copy retains the missing references. Synchronization with the source database is available for complete projects and checks base revisions. Legacy single-file projects and models remain readable.
