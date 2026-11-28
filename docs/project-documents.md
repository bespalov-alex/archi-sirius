# Proposed project documentation

These are backlog requirements for Archi Sirius. A project would own three peer sections in its tree. Authors could create documents in any section before creating a model.

| Section | Purpose | Starting template |
|---|---|---|
| Solutions | Develop a design for a particular initiative across one or more models. | Goal, scope and exclusions, As-Is and To-Be views, transition stages, gaps, work packages, external dependencies and acceptance criteria. |
| ADR | Record a single architectural decision and the reasons for it. An ADR can stand alone or apply to several solutions. | Context, alternatives, decision, consequences, owner, decision date and status. A later ADR can supersede an accepted one while preserving its rationale. |
| Standards & Guidelines | Maintain reusable architectural requirements and guidance. | Document kind (standard, principle, guideline or pattern), purpose, applicability, owner, version, effective date, review date, rules and examples. |

## Shared editing and storage

Offer a local visual Markdown editor and a Markdown source mode. Store the Markdown body, stable document ID, typed metadata and referenced assets in the project. Both modes must preserve headings, lists, tables, links and embedded view references. Users can insert a model view, a catalog system or a project document by selecting it. Renaming a target preserves the link. A target shows which documents refer to it.

A solution records each system's role in its own scope, including systems it changes and external dependencies. The catalog remains authoritative for shared attributes such as the owner and SLA. Draft documents can use live views and catalog entries. Publishing a revision captures the Markdown, metadata, referenced document revisions, diagram renderings and used catalog fields so the revision can be read offline. Reopening an issued revision must reproduce its contents after a later model or catalog edit.

## Authoring Solutions and ADRs

Both document types offer **Visual** and **Markdown** modes for the same source. **Insert diagram** lets the author select a view from any model in the project, add a caption and optionally mark it As-Is, Transition or To-Be. The visual editor shows the diagram in place. Source mode exposes its caption and stable view reference. An author can reorder figures or switch modes without flattening them to pasted images.

### Generate scope and inventories

The author selects the views and any additional catalog systems or model objects to include. **Generate scope** inserts a proposed scope table and the selected inventories at the cursor. Each row links back to its source. A Solution uses the scope for project work. A standalone ADR uses it to identify the systems, flows and processes affected by the decision.

| Generated table | Contents |
|---|---|
| Scope | Object or flow, As-Is / To-Be evidence, gap, proposed change, scope classification, linked work package and acceptance criterion when recorded. |
| Systems | System, catalog identifier when linked, owner, lifecycle status, role in this scope and source views. Include explicitly selected systems even when they have no diagram occurrence. |
| Data flows | Source, destination, direction, exchanged data, interface or message when recorded, and source views. Use modeled data exchanges, including explicitly mapped cross-notation flows. A BPMN sequence flow alone establishes execution order. |
| Business processes | Process, subprocess, participating systems and the views that establish those links. |
| Nested objects | Object, type, parent and full containment path. Include descendants at every depth for selected containers. Identify purely visual nesting separately from modeled containment. |

Group repeated occurrences by stable model identity, and group catalog-backed systems by catalog and system ID. Retain all contributing views. When generating a draft, use recorded gaps and work packages first. Mark scope inferred only from diagram differences as **Needs review**. The author can confirm **In scope**, **Out of scope** or **External dependency** and enter the reason. Refreshing the tables preserves these decisions and surrounding prose, and flags rows whose evidence was removed. An absent value stays unspecified.

### DOCX and PDF export

Both formats export the chosen Solution or ADR in document order, including headings, author text, captioned figures, scope decisions and inventory tables. DOCX keeps text and tables editable in Word. PDF embeds figures and paginates tables with repeated column headings. Exporting an issued revision reads its saved figures and table data. The desktop must support both exports offline, including when the catalog is unavailable.

**Acceptance example.** Insert an As-Is process view and a To-Be integration view that share an ERP system. Include a subprocess containing a task and a data flow from ERP to an inventory service. Switch editing modes, generate the tables, mark ERP as an external dependency, then refresh. Verify that ERP appears once in the systems table with both view references, the flow retains its direction, the task retains its containment path and the scope decision survives. Issue the document, change the live model and export the issued revision offline to both formats. Its figures, scope decisions and rows must still match the issued revision. Exercise the same workflow for a standalone ADR.

## Standards MVP

1. Create a standard, principle, guideline or pattern from a template. Mark individual rules as required or recommended and give each rule a stable identifier that survives section renumbering.
2. Support draft, active and retired revisions. Editing an active standard creates a draft revision. Existing references continue to resolve to the cited version. Archive is the default removal action.
3. Search by title or body and filter by kind, status, owner and applicability. A solution or ADR can cite a particular rule in a particular revision.
4. Record how a solution addresses an applicable rule. For a requested exception, link an ADR with the rationale, scope, approval status and review date. Show affected solutions from the rule. A linked proposal becomes an approved exception only after an explicit decision.

### Example and acceptance

A standard requires consumers of inventory events to handle duplicate delivery. Two solutions cite the same rule. One links a sequence view and a test criterion showing that a repeated event leaves the stock balance unchanged. The other links a time-limited exception ADR for a legacy consumer.

An architect can open the rule, find both solutions, and distinguish compliance evidence from the exception. After a new revision of the rule is activated, the architect can find solutions that still cite the earlier revision. Transferring the saved project to an offline desktop preserves the issued designs, their diagrams, decision rationale and the exact rule text they cite.
