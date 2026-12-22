---
'@opulonjs/media': minor
---

Each media item in the Admin API carries `sha256`, the lowercase hex SHA-256 of its stored original, so an import can skip a file that is already stored. Uploading and replacing a file write it; an item stored before migration `0002_add_item_sha256` answers `null` until its file is replaced. `safeFilename(name, mime)`, the rule for stored filenames, is exported from `@opulonjs/media/api`.
