# @opulonjs/media

## Skip files an import already stored

Every media item in the Admin API carries `sha256`, the SHA-256 of its stored original in lowercase
hex. The list and the single-item answer both have it. Uploading a file writes it, and so does
everything that changes the stored bytes: replacing the file, or saving a crop over it. A repeatable
import compares it with the hash of the file it would send, so it never downloads a stored file to
compare.

```ts
import { createHash } from 'node:crypto'
import { type MediaItem, type MediaMime, safeFilename } from '@opulonjs/media/api'

/** The host's own signed-in call of the Admin API; it throws on an error status. */
type Request = <A>(path: string, init?: RequestInit) => Promise<A>

export async function storedItems(request: Request) {
  const items: Array<MediaItem> = []
  for (const status of ['active', 'archived'])
    for (let page = 1; ; page++) {
      const { rows } = await request<{ rows: Array<MediaItem> }>(
        `/api/media/items?status=${status}&perPage=100&page=${page}`,
      )
      items.push(...rows)
      if (rows.length < 100) break
    }
  return items
}

export async function importFile(
  request: Request,
  stored: ReadonlyArray<MediaItem>,
  file: { name: string; mime: MediaMime; bytes: Uint8Array<ArrayBuffer> },
) {
  const sha256 = createHash('sha256').update(file.bytes).digest('hex')
  const same = stored.find((item) => item.sha256 === sha256)
  if (same) return same

  const body = new FormData()
  body.append('file', new File([file.bytes], file.name, { type: file.mime }))
  const unhashed = stored.find(
    (item) =>
      item.sha256 === null &&
      item.filename === safeFilename(file.name, file.mime) &&
      item.size === file.bytes.length,
  )
  return unhashed
    ? request<MediaItem>(`/api/media/items/${unhashed.id}/file`, { method: 'PUT', body })
    : request<MediaItem>('/api/media/items', { method: 'POST', body })
}
```

`sha256` is `null` for an item stored before migration `0002_add_item_sha256`, until its file is
replaced. There is no backfill. The example finds such an item by its filename and size and replaces
the file once; the next run skips it.

`safeFilename(name, mime)` is the function the upload uses, so it gives the `filename` an item is
stored under. Pass the type of the file's content as `mime`: the stored extension follows the
content, not the uploaded name.

The library does not merge duplicates, so two items can have the same hash.
