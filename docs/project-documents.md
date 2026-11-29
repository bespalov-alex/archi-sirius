# Project documents


| Section | Starting point |
|---|---|
| Solutions | Describe the initiative, As-Is and To-Be, gaps, work packages, dependencies and acceptance. |
| ADR | Record context, alternatives, a decision and consequences. Cite an ADR from several solutions. |
| Standards & Guidelines | Choose a standard, principle, guideline or pattern. Add required or recommended rules and set an owner, applicability and review date. |

Open **Projects → Documents**, then use **Manage documents…** in a category’s context menu. The tree initially folds Documents and each category. English and Russian labels refer to the same saved category.

## Author, issue and export

1. Select **New document**. Enter a title, owner and status. Switch between **WYSIWYG** and **Markdown** below the editor. Both modes edit the same body.
2. Choose **Insert diagram**, a view, its stage and a caption. Inserting a figure saves the document and image. The project folder carries the figure in `documents/assets/`.
3. Choose **Generate scope**. Select views, additional model objects, then **Review scope**. Classify each object, record the rationale and an acceptance criterion, and insert the tables. Regeneration replaces the block between the generated inventory headings. Keep original commentary outside this block. Scope classifications survive refresh.
4. Choose **Cite document** to reference a draft or issued revision and optionally a specific standard rule. Use an ADR for an exception request. Set the decision status and review date. The referenced document lists its callers.
5. **Apply draft to project** puts the Markdown and figures in the project working copy. Save the project to persist them. **Issue revision** captures the current linked diagrams and the document contents, including reviewed tables. Regenerate inventories before issue if model changes affect scope. Use the DOCX and PDF buttons beside a revision to export that edition after later edits. Main export buttons export the current draft.

DOCX stores text and native Word tables, with PNG figures. PDF embeds the figures and repeats table headers. Both exports run on the local client. A desktop can export offline from a transferred project folder.

## Shared storage and portability

The desktop includes its own Sirius Web server and PostgreSQL. A shared installation uses the same application and database from multiple browser sessions. Database pushes check the project timestamp, diagram revisions and the revision of the edited document collection. Catalog edits check their own revision. A conflicting edit is rejected. Refresh before editing a newer revision.

**Project → Save working copy** saves the project manifest and its contents. A typical folder looks like this.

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

The version 3 manifest lists the name, ID, role and relative path of each model, document and figure. Document JSON contains Markdown, revision history, references and embedded figures. Each version 2 model file stores its notation profile, semantic objects, diagram occurrences and local annotations. Paths use filesystem-safe names. Models or documents with colliding names receive distinct paths and retain their IDs.

On macOS, select a folder or its manifest. In a browser, open a folder or ZIP. A linked working folder stores the source repository, project ID and last synchronized snapshot for comparing changes. [Storage and synchronization](project-storage.md)

Only manifest entries appear in a restored project. Opening an incomplete folder lists the missing paths and restores the available content in a separate project. Saving the partial copy retains the missing references. Synchronization with the source database is available for complete projects and checks base revisions. Legacy single-file projects and models remain readable.
