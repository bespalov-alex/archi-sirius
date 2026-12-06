# Project working copies

**Spaces** shows open working copies. Select a root before saving, uploading or closing it. Each root can contain nested spaces, canvas documents, Markdown documents and attachments. Each semantic definition has an owner and can have occurrences on multiple canvases.

| Task | Command |
|---|---|
| Start a file project | Space → Local storage → New project… |
| Open an existing folder | Space → Local storage → Open project folder… |
| Create a database project | Space → Database → New project… and select a working folder |
| Check out a project | Space → Database → Browse projects… → Open, then select a folder |
| Share an existing file project | Select its root and use Space → Database → Upload local project… |
| Save locally | Space → Save working copy |
| Incorporate server edits | Space → Database → Pull changes… |
| Publish edits | Space → Database → Push changes… |
| Transfer all project files | Space → Export project archive… |
| Restore the ZIP | Space → Local storage → Open project archive… |

The database list shows names, descriptions, model and document counts and modification times. Its properties action updates the selected database record. Permanent deletion requires confirmation. Existing folders remain on disk. Database names are unique after trimming spaces and ignoring case.

## Architecture

```mermaid
flowchart LR
    UI["Editor and project documents"] <--> Copy["Working copy in memory"]
    Copy <-->|Open and save| Disk["Chosen folder: manifest, models, documents, figures"]
    Disk <-->|Export and open| Zip["Project ZIP"]
    Copy <-->|Pull or push| API["Sirius project repository API"]
    API <--> DB[(PostgreSQL)]
```

The desktop bundles Sirius Web and PostgreSQL. If the database cannot start, a local HTTP server serves the packaged workbench and notation catalog. Local space folders, ZIPs, text documents and the canvas editor work in this mode. Sirius XML conversion and Vault synchronization require the backend.

The root manifest is `space.json` with format `archi-sirius-space` and version 1. It indexes files by path, role, owner, and identity. A linked copy also stores the remote repository, remote space ID and common snapshot. A missing file is reported on opening. Restore missing files before synchronization. [Physical layout and SQL storage](spaces.md)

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
