---
'triiiceratops': minor
---

`triiiceratops/svelte` renders the viewer inside the custom element's shadow root, so page CSS no longer reaches the viewer or plugin panels: a plugin that styles its panel from the page installs that CSS with `context.styles.install` and marks its Svelte components `<svelte:options css="injected" />`.
