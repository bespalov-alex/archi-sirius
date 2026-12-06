# Sequence diagrams

Open **Project → Import → SequenceDiagram.org** to create a model from a text script. In a sequence or mixed canvas, **Edit → Edit sequence source…** opens its editable script. The chooser inserts examples of the language. Apply updates the diagram and can be undone. The regular Palette and Element and Appearance toolboxes edit the same objects. Use Project export to select the canvas to write.

| Area | Representation |
|---|---|
| Participants | Ordinary and rounded participants, actors, boundaries, controls, entities, databases, queues, collections, named icons, embedded images, participant groups and external gates. Material Design and Font Awesome glyphs are packaged for offline use. |
| Messages and lifetime | Calls, returns, asynchronous arrows, reverse and self messages, failure heads, bidirectional and delayed messages, creation, destruction, activation bars and numbering. Message time is stored on the connection. |
| Fragments and annotations | Combined frames, expandable sections with a canvas context action, alternative operands, references over participants, dividers, notes and spanning or side boxes. |
| Source | Aliases, comments, directives, line endings, styles, and original arrow spellings are retained with their canvas. Editing individual names or message endpoints is reflected in text export. Unsupported statements produce a line-specific diagnostic. |
| draw.io | Export creates editable mxGraph cells, participant shapes, frames and message ports. Attributes on cells and the graph preserve SequenceDiagram.org statements on an Archi Sirius round trip. An independent draw.io diagram supplies its geometry, styles and recognized UML stencils. Ambiguous graphical shapes have no intrinsic script meaning. |
| PNG | The canvas context menu copies a rendered PNG using the native clipboard on macOS and the browser image clipboard on supported secure origins. PNG file export is also available in Project. |

### Reproducing a round trip

Import the following source. The canvas contains two lifelines, a branch, a spanning note and two different message heads. Rename the first message, export the canvas to text and check its new name. Export to draw.io, open the XML in diagrams.net, then reimport the unmodified export into Archi Sirius and compare the script.

```text
title Проверка оплаты
actor "Покупатель" as U
database "Заказы" as DB
alt Оплата подтверждена
U->DB:Записать заказ
else Требуется проверка
note over U,DB:Ожидаем подтверждение
DB-->>U:Уведомить
end
```

The reference corpus check compared 93 published code examples on text import and re-export. It does not certify identical typography, spacing or interaction with the hosted editor. Pixel positions, repository IDs, mixed-notation links and all project-specific formatting are preserved by the native project format. An external diagrams.net tool may remove private XML attributes, in which case only information encoded in the drawing can be recovered. External image fetching and the website's hosted collaboration and sharing services are outside the offline desktop workflow.

[Sequence language reference](https://sequencediagram.org/sequenceinstructions.html) · [diagrams.net UML libraries](https://github.com/jgraph/drawio/tree/dev/src/main/webapp/js/diagramly/sidebar)
