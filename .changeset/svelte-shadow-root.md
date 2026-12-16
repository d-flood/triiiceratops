---
'triiiceratops': minor
---

`triiiceratops/svelte` renders the viewer inside the custom element's shadow root, so page CSS no longer reaches the viewer or plugin panels. Install panel CSS with `context.styles.install` or add `<svelte:options css="injected" />` to each styled Svelte component.
