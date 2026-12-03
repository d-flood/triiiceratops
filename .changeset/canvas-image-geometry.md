---
'triiiceratops': minor
'@triiiceratops/plugin-pdf-export': patch
'@triiiceratops/plugin-image-export': patch
---

PDF and composite image exports place each painting image in its annotation target box and apply `ImageApiSelector` crops, rotation and mirroring, with PDF pages at the canvas aspect ratio. Painting targets with `xywh=percent:` and `square` selector regions now resolve, and export requests no longer ask an image server to upscale past a region.
