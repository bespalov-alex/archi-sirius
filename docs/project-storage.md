# Project working copies

**Projects** shows open working copies. Select a project root before saving, uploading or closing it. A project owns its name, description, models and documents. Each model owns its semantic elements, relationships, views and their visual occurrences. Documents can refer to views, figures, model concepts and other documents.

| Task | Command |
|---|---|
| Start a file project | Project → Local storage → New project… |
| Open an existing folder | Project → Local storage → Open project folder… |
| Create a database project | Project → Database → New project… and select a working folder |
| Check out a project | Project → Database → Browse projects… → Open, then select a folder |
| Share an existing file project | Select its root and use Project → Database → Upload local project… |
| Save locally | Project → Save working copy |
| Incorporate server edits | Project → Database → Pull changes… |
| Publish edits | Project → Database → Push changes… |
| Transfer all project files | Project → Export project archive… |
| Restore the ZIP | Project → Local storage → Open project archive… |

The database list shows names, descriptions, model and document counts and modification times. Its properties action updates the selected database record. Permanent deletion requires confirmation. Existing folders remain on disk. Database names are unique after trimming spaces and ignoring case. On upgrade, existing duplicate names receive a numbered suffix and keep their project IDs.

## Architecture

```mermaid
flowchart LR
    UI["Editor and project documents"] <--> Copy["Working copy in memory"]
    Copy <-->|Open and save| Disk["Chosen folder: manifest, models, documents, figures"]
    Disk <-->|Export and open| Zip["Project ZIP"]
    Copy <-->|Pull or push| API["Sirius project repository API"]
    API <--> DB[(PostgreSQL)]
```

The desktop bundles a Sirius runtime and local PostgreSQL instance. A file project can be created, opened, edited and saved without registering it with PostgreSQL. Native project packing and unpacking run in the client. Format conversion for imported diagrams, notation resources and the separate systems catalog use the application runtime. On a shared installation, the remote database is accessed through the Sirius HTTP API.

The version 3 manifest indexes model, document and figure files by path and identity. A linked manifest also records the repository UUID, remote project UUID, source server setting, saved modification time and common snapshot used for a three-way comparison. Local and remote project IDs can differ. An exported archive includes this source and baseline. Only entries declared by the manifest appear as current project content. A working copy with missing files can be inspected and saved separately. Restore the missing entries before synchronizing.

## Synchronization

Editing diagrams and documents changes the working copy. **Save working copy** writes the folder. Pull compares the last common snapshot with disk and the latest server snapshot, then saves the result locally. Push first saves locally, fetches server edits and applies the same comparison. Its database transaction verifies the project version again. If a third edit intervenes, the folder remains available and the user can retry. Closing a linked project with outstanding edits offers **Save, push and close** or an explicit close without pushing. Failure or cancellation keeps the project open.

Independent changes merge automatically. A conflicting field offers local and database values. Concurrent structural edits to one view or competing edits to a document body also offer **Keep both**. The database version keeps its ID. The local copy gets a new ID in the same model or document section. View occurrences and connector endpoints are remapped while shared concepts keep their identities. Existing references continue to point at the original. A pull stages the resulting choices on disk until the next push.

## Browser access

| Client | Open project files | Save |
|---|---|---|
| macOS application | System folder or manifest picker, ZIP | Selected folder or exported ZIP |
| Desktop browser exposing a writable directory picker (typically Chrome or Edge) | User-selected folder or ZIP | Folder with permission, or ZIP |
| Browser without the writable picker (typically Safari or Firefox) | ZIP, or folder upload where supported | Download a complete ZIP; extract it to update files manually |

Use HTTPS or localhost for browser directory access. A database checkout requires a writable working folder. A downloaded ZIP is a portable snapshot; exporting it leaves the current folder and database untouched.
