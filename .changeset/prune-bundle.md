---
'triiiceratops': patch
---

Shrink the element bundle by about 2.5 KB gzip and reach the first tile sooner. Viewer elements now share one adopted stylesheet instead of each rendering its own `<style>`, except on pages that publish a CSP nonce; a `<style>` a host adds to the shadow root no longer wins equal-specificity ties with core rules.
