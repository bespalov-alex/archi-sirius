# Bundled software

- Eclipse Sirius Web 2026.11.0 and its dependencies are distributed in the original application distribution layout. The Eclipse Public License 2.0 and notices are available with the corresponding source at https://github.com/eclipse-sirius/sirius-web/tree/v2026.11.0.
- Eclipse Temurin Java 21 is distributed with the bundled runtime's legal notices. See https://adoptium.net/temurin/.
- PostgreSQL 17.11 binaries for macOS ARM64 are sourced from Zonky Embedded Postgres Binaries. See https://github.com/zonkyio/embedded-postgres-binaries and https://www.postgresql.org/about/licence/.

- The ArchiMate 3.2 relationship matrix, serialized as JSON, is derived from the Archi project (Eclipse Public License 2.0). Corresponding sources at commit `9826e95b764aa1072ddb54b0e5b36835ec5a9bef`: [matrix](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.model/model/relationships.xml), [keys](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.model/model/relationships-keys.xml), [license](https://www.eclipse.org/legal/epl-2.0/).

The offline document editor bundles TOAST UI Editor, Marked, DOMPurify, docx and pdfmake. Exact package versions and integrity hashes are in [the npm lockfile](authoring/package-lock.json). The browser bundle includes its dependency notices alongside the scripts and styles. Embedded fonts are distributed with pdfmake.

The ArchiMate 3.2 and 4.0 matrices use Kalin Maldzhanski’s Linked.Archi transcriptions of Appendix B.5. In the workbench JSON, uppercase letters enable direct authoring, including relationships explicitly drawn by the specification’s metamodel figures. Lowercase letters identify types available for a modeled derivation. Junction entries describe connector segments separately. [3.2 source](https://meta.linked.archi/archimate3/relationship-tables/) · [4.0 source](https://meta.linked.archi/archimate4/relationship-tables/) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

Project ZIP transport uses fflate 0.8.3, copyright Arjun Barrett, under the MIT license. The distribution includes the license in its third-party notices.

- The offline sequence icon atlas includes Material Design Icons from @mdi/svg 7.4.47 (Pictogrammers Free License, including Apache-2.0 and individually licensed icons) and Font Awesome Free 6.7.2 icons (CC BY 4.0). The build packages their license files with the atlas. [Material Design Icons](https://github.com/Templarian/MaterialDesign-SVG) · [Font Awesome Free](https://fontawesome.com/license/free)
