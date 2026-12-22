---
'@opulonjs/cms': minor
---

One Read API request can list a collection across all content locales. `GET /api/cms/collections/people?locale=it&locales=all`, or `cms.collection('people', { locale: 'it', locales: 'all' })` in the site client, also returns the published items that Italian does not offer. Those items carry the default locale's data, or the data of the first content locale that offers them. Each row has `alternates`, the locales that offer the item with its public path in each, so a site can look an item up by its slug or path in either language:

```ts
const { rows } = await cms.collection('people', { locale: 'it', locales: 'all' })
const person = rows.find((row) => row.alternates?.some((a) => a.path?.endsWith(`/${slug}`)))
```

Without the option the answer is unchanged. No migration.
