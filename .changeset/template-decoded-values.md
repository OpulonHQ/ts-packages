---
'@opulonjs/cms': minor
---

`defineCms` checks a page template's links and text patterns on the values the field schemas decode to, as the server does when a page is created. Before, a template whose link field has a transforming schema could pass composition and then fail when an editor picked it, and one whose values are valid only once decoded was refused. A template with the built-in schemas behaves as before.

The template picker on the Pages screen opens without the failure message of an earlier try.
