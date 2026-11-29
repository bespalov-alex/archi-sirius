# Modeling workbench and architecture catalog

The historical modeling review below covers release 0.10.0. Release 0.11 adds a separate system catalog, Markdown project documents and portable project synchronization. See the [document and catalog guide](project-documents.md) and the [server diagram](shared-server.md). The relational schema below remains a design proposal. The 0.10 bundled server passed integration tests on an ARM64 macOS runner. [Verified build](https://github.com/bespalov-alex/archi-sirius/actions/runs/46164749309)

## What the workbench represents

A view combines architecture, process flow and message exchanges. In the delivery example a business service connects to a courier task, the task traces to a UML participant, and a message identifies an API call. Each link records a distinct claim. A BPMN Message Flow records communication between participants. A Trace identifies a more detailed representation. Establishing that a business process depends on a system requires evidence for the dependency itself.

| Area | Strength | Limits on analysis and exchange |
|---|---|---|
| ArchiMate 3.2 / 4 | Layers, relationship matrix, folders, nesting and multiple occurrences of a concept | Imports Open Group XML and Archi 5.x. Open Group exchange maps version 4 to the 3.x schema and exports architecture occurrences, annotations and their connectors from one view. Use the native model file for custom properties, edge endpoints and graphical details. |
| BPMN | Pools, lanes, events, activities, gateways and rules for control and message flows | Reachability checks, execution and comparison with event logs would require a behavioral model, a validator and stable runtime activity identifiers. |
| UML Sequence | Participants, calls and replies show the order of a scenario | Text exchange handles participants, messages, activations, notes and basic fragments. Geometry, formatting, complex branches and creation or destruction can simplify during exchange. Unsupported statements produce a line-specific import error. |
| Draw.io | Supports multipage interchange, graphical shapes and shared diagrams | A graphical stencil alone cannot establish service or message identity. Unrecognized shapes remain free shapes. |
| Cross-notation relationships | Trace, Implements, Supports and CrossTrigger record directed mappings | Coverage, provenance, accountability and validity periods require additional attributes. A single-notation export omits relationships to other notations. |

### Current persistence

A Sirius project contains model resources. A resource can contain multiple `Sheet` roots for drawings and a `ModelCatalog` root for model data retained outside those drawings. Both can contain `Element` and `Relationship` objects. A figure has a local occurrence ID and a concept ID shared with other drawings of the same concept. Saving propagates semantic changes such as a name or type across occurrences. A relationship refers to local endpoint IDs, including other relationships. Cross-view operations identify a relationship by its external ID when available and otherwise by its occurrence ID. [Metamodel](../src/org/eclipse/sirius/web/archistudio/Model.java) · [Persistence](../src/org/eclipse/sirius/web/archistudio/Workbench.java)

Removing a figure with **Current view only** retains its concept and affected relationships in the model catalog, even after the last drawing of that concept disappears. **Delete from model…** removes the selected concept or relationship throughout the model. The tree's **Relationships** folders follow the source element's current folder. These folders provide navigation over the graph. [Model operations](../resources/static/archistudio/model-operations.js)

A native model file carries the model's views in `sheets` and its retained catalog graphs in `catalogs`. A single-view exchange export covers the subset supported by its format. To calculate business coverage across views, count distinct semantic identities and check the meaning and direction of each mapping. Two drawings of the same service contribute one service to the inventory.

## Proposed PostgreSQL schema

The 16-table prototype was tested in a rolled-back PostgreSQL 17 transaction. The application uses Sirius persistence. The tables below describe a proposed analytical and governance store. The prototype covers models and views. A deployment that hosts several projects would also need a project identifier and model membership, and a migration would need to preserve model folders and views’ folder paths. [SQL schema](catalog-schema.sql)

| Area | Tables | Design |
|---|---|---|
| Model and metamodel | model, vocabulary, object_type, relation_rule | A vocabulary has a namespace and version. Each type declares an entity or relationship category and an additional attribute schema. Rules register permitted endpoint types. |
| Semantics | model_object | Each object has a UUID within its model. A relationship also has a UUID and two endpoints. A message can refer to a contract and an annotation can refer to the relationship itself. |
| Views | model_view, occurrence | Each object can appear multiple times. Store its visual container, geometry, stacking order, style and optional label per occurrence. An edge occurrence identifies the occurrences of its endpoints. |
| Provenance | source_document, source_binding | Source key, content revision and fragment locator bind imported content to a canonical UUID. Reimport can reuse the binding and display the changes. |
| Catalog and governance | catalog_entry, classification, classified_entry, responsibility, service_target, review_decision, mapping_evidence | Expose owners, criticality, commitments and decisions to queries. Attach evidence to a specific mapping claim. |

A BPMN profile registers Task, Participant, SequenceFlow and endpoint rules. An ArchiMate profile registers BusinessProcess, ApplicationService and Serving. A mapping profile registers the cross-notation relationships. Each new notation extends the type registry, validator, importer and renderer. The graph and occurrence tables serve all profiles.

**Identity.** Payment Authorization has one service UUID. Its system map shows a blue rectangle and its resilience view shows a red icon with a shorter label. Dragging it from the tree creates an occurrence with the same object_id. Pasting an independent copy creates a model_object and an occurrence. Deleting a view removes its occurrences. Deleting a concept requires checking incoming dependencies throughout the model.

**Integrity.** Composite foreign keys keep endpoints within their model and visual containers within their view. The write service must also check relation_rule, nesting cycles and consistency between visual and semantic endpoints. Context-sensitive rules such as BPMN pool membership need a graph traversal. A semantic rename and moving one occurrence need separate revision checks. Multiuser authorization applies to models and approval operations. Local file paths remain device preferences.

**Migration.** Inventory concept identifiers, external identifiers and repeated occurrences. Merge reliable concept matches within a model. Keep ambiguous relationships distinct until their owner reviews them. Migrate geometry and bends to occurrence using an old-to-new ID map. Compare occurrence counts by view, unresolved endpoints and sample exports. Switch writes after a trial migration and backup restoration test.

## Contract and data profiles

| Source | Granularity and stable key | Catalog mapping | Update behavior |
|---|---|---|---|
| SOAP / WSDL and XSD | Service, port, binding, operation, message and type. Include the namespace and qualified parent name. | A deployed endpoint exposes a port, an operation implements a business service operation, a message uses an XSD type. | Track logical contracts and environment addresses separately. A URL change and a breaking XSD change affect different dependencies. |
| OpenAPI | API, operation, parameter, response and schema. Prefer a stable operationId within an API. Fall back to method and normalized path. | A system publishes an API, a task calls an operation, an operation reads a data entity. | Match versions through source_binding. Show removed operations and changes to required fields. Review renamed paths. |
| JSON / JSON Schema | Document, schema, property and constraint identified by schema URI and JSON Pointer. | A message uses a payload schema. A property maps to a business attribute. | Examples describe individual messages. Inferred types and required fields need confirmation. Resolve external references and cyclic schemas. |
| Relational database | Instance, schema, table, column, index, key and constraint. Combine a source identifier with a qualified name or stable engine identifier. | A service reads or writes a table, a table stores a business entity, a column represents an attribute. | Record foreign keys and analytical mappings separately. Preserve mapping revisions across renames and capture environment and snapshot date. |

Start contract imports with a preview of differences. Store the source document reference, digest, profile version and fragment locator. Define trusted sources for external references. Request examples may contain credentials or personal data. Store the schema, a sanitized sample and a reference to protected storage.

## Systems, services and business coverage

A system is an operated product with an owner and lifecycle. A business service has consumers and an expected outcome. An application service has a provider, operations, contracts and consumers. A SOAP port and REST API can expose the same application service. These identities allow service inventory by purpose and interface inventory by access method.

| Record area | Fields and rules |
|---|---|
| Identity | Immutable inventory_key, name, expected outcome, type, domain, product group, CMDB and documentation references. Permit multiple classifications. |
| Operations | Planned, pilot, production, retiring and retired. Represent environments, regions and deployment instances as separate objects. |
| Responsibility | Business owner for outcomes, IT owner for maintenance, operations team for incidents. Store a person or team identifier and assignment validity. |
| Criticality and legacy | Define a 1–4 scale, e.g. 1 for an outage that stops a critical process. Track legacy status, rationale, successor, retirement date and risk separately from operational status. |
| SLA and resilience | Metric, comparison, numeric target, unit, environment, observation window, calendar and source of actuals. Example: production availability ≥99.9% per month on a 24×7 calendar. Define separate p95 latency, RTO and RPO targets. Compare equivalent calendars and windows. |
| Approval and freshness | Proposer, object revision, decision, approver, date, rationale, source and next review date. Retain approvals on their original revisions after material changes. |

**Mapping workflow.** The process owner identifies a function and its BPMN step. The architect maps the function to its implementing step, the step to the application service it uses, and the service to its providing system. The technical owner binds a contract operation and provides documentation or a trace. Mark manual steps explicitly. Move each mapping through proposal, review and approval. Keep unconfirmed hypotheses searchable and count approved mappings in official coverage.

**Impact analysis.** A refund step uses the refunds service provided by the payments platform and calls its refund operation. Before retirement, traverse dependencies back to affected services, steps, functions and process owners. If the replacement is approved only for charging a payment, refunds still block retirement. Show the UUID chain and the evidence for each link.

**Catalog views**

- A function-by-service matrix records service role, coverage and evidence at each intersection.
- A risk map crosses critical processes with live legacy systems, missing owners and expiring SLAs. Link each result to the accountable owner and next decision date.
- A duplication map finds services with a common purpose and consumers. Distinguish duplication, redundancy and temporary coexistence during migration.
- A coverage report counts unique IT-supported steps with an active, approved service mapping against all steps requiring IT support in the agreed process revision. Show manual steps, pending proposals and gaps separately. Occurrence counts do not affect coverage.

Pilot the inventory with system and service owners on one end-to-end process. Acceptance requires a reproducible list of business steps that depend on a selected system, their owners and supporting evidence. Reconcile with operations before automating contract ingestion and change reports.

The separate systems catalog was retired in 0.14. Current project documentation and scope generation use project-owned model objects. [Project authoring](project-documents.md)
