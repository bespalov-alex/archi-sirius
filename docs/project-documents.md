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

## Standards MVP

1. Create a standard, principle, guideline or pattern from a template. Mark individual rules as required or recommended and give each rule a stable identifier that survives section renumbering.
2. Support draft, active and retired revisions. Editing an active standard creates a draft revision. Existing references continue to resolve to the cited version. Archive is the default removal action.
3. Search by title or body and filter by kind, status, owner and applicability. A solution or ADR can cite a particular rule in a particular revision.
4. Record how a solution addresses an applicable rule. For a requested exception, link an ADR with the rationale, scope, approval status and review date. Show affected solutions from the rule. A linked proposal becomes an approved exception only after an explicit decision.

### Example and acceptance

A standard requires consumers of inventory events to handle duplicate delivery. Two solutions cite the same rule. One links a sequence view and a test criterion showing that a repeated event leaves the stock balance unchanged. The other links a time-limited exception ADR for a legacy consumer.

An architect can open the rule, find both solutions, and distinguish compliance evidence from the exception. After a new revision of the rule is activated, the architect can find solutions that still cite the earlier revision. Transferring the saved project to an offline desktop preserves the issued designs, their diagrams, decision rationale and the exact rule text they cite.
