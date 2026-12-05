---
'@triiiceratops/plugin-pdf-export': patch
---

PDF pages are sized from their declared canvas dimensions at 300 ppi instead of from the fetched image, so page sizes stay consistent across devices and between pages.
