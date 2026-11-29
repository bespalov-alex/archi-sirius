# SequenceDiagram.org compatibility

Archi Sirius 0.14 supports a subset of the SequenceDiagram.org text language. A native project stores diagram objects, occurrences, relationships, labels, coordinates and styles. The text import constructs these objects from statements. Export reconstructs statements from their current geometry. There is no source buffer that preserves unsupported instructions, comments or original aliases.

| Feature | Canvas and text exchange |
|---|---|
| Participants | Lifeline and Actor are available. The importer recognizes participant and actor declarations, aliases, and undeclared message endpoints. Export orders participants from left to right and generates aliases P1, P2 and so on. Specialized participants such as database, boundary, control, collections and named icons have no corresponding type. |
| Messages | Basic calls, asynchronous messages, replies and left-facing arrows are recognized. A dashed asynchronous arrow becomes a reply. Export emits right-facing syntax with the sender first. A self-message can be expressed in text. Failure, lost/found, delayed and styled messages lack dedicated representations. |
| Lifetime | The canvas has create and destroy relationship types, but both export as ordinary calls. Explicit create/destroy statements cannot be imported. Activation rectangles support paired activate/deactivate instructions, including nested activations. Automatic activation and inline activation syntax are unsupported. |
| Combined fragments | A generic frame recognizes alt, loop, opt, par, break, critical and group headers followed by end. An else branch becomes a note; exporting loses its meaning as an alternative operand. The ref, seq, strict, neg, ignore, consider, assert, region and expandable constructs have no structured text mapping. A par frame alone does not implement parallel scheduling. |
| Notes | A basic note over one participant is supported. Export chooses the nearest participant by horizontal distance. A note over A,B is interpreted as a note on a single new lifeline named A,B. Side notes, spanning boxes and rounded boxes lack corresponding text support. |
| Layout and presentation | Native movement, fonts, colors and PNG are available. Directive-level round trips for styles, fonts, participant groups, bottom participants, dividers, explicit spacing, linear/parallel positioning and automatic numbering are unsupported. Notes and frames have no separate structured representation for references, links or rich text. |
| Editor | Users edit the model graphically and exchange text files. Live source editing, synchronized source/diagram selection and the website’s share-link workflow are outside this implementation. A project can place sequence elements beside BPMN and ArchiMate and link them. |

## Reproducible differences

| Input | Import and subsequent export |
|---|---|
| A->B: call followed by B-->A: result | Both messages, their labels and their direction survive. |
| A-->>B: ack | Exports as P1-->P2: ack. |
| An alt block containing else retry | The branch exports as note over P1: else retry. |
| note over A,B: check | One participant named A,B and an ordinary note. |
| A->+B: call | The target becomes a participant literally named +B. |
| database DB, ref over A,B: Pay, create B or autonumber | Import reports the unsupported line. |

These results come from invoking readSequence and sequenceText on short inputs and checking the palette, renderer and relationship definitions. The comparison uses the public sequence syntax and editor instructions. [Sequence language reference](https://sequencediagram.org/sequenceinstructions.html) · [Editor instructions](https://sequencediagram.org/instructions.html)
