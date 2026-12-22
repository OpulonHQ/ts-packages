---
'@opulonjs/cms': minor
---

Menu entries in the public site answer and the menu preview carry `translated`, at every nesting level: `true` when `label` is in the requested locale, `false` when it is the default locale's. A site can use it to hide untranslated entries; the label fallback is unchanged. Code that builds a `ResolvedMenuItem` itself, such as a test fixture, now has to set it.
