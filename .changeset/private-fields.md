---
'@opulonjs/cms': minor
---

A field can be private: `private: true` on any field of a section type, a collection, the site settings or a list item. The Read API and the page, item and settings previews leave it out, name and value, and it adds no cache tag. A public `sort` by it answers 400 like an unknown field, and a public `ref` does not match it. `SectionData` and `PublicDataOf` leave it out too. The admin shows "Not public" next to its label and edits it as before, and the Admin API reads and writes it. The names, labels, options and page template values in your definitions are still in the admin's JavaScript, which anyone can download, so never put a secret there.

If you make an existing public field private, answers that are already cached keep its value for up to an hour. Publish the affected pages, items or site settings again to purge them at once.
