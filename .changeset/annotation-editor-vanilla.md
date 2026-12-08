---
'@triiiceratops/plugin-annotation-editor': minor
---

Rebuild the editor panel and drawing layer in plain TypeScript on `triiiceratops/ui`, dropping the bundled Svelte runtime and the `svelte` export condition; a `bodyEditor.component` still mounts with the host's own Svelte, and the plugin now requires a core with the `shared-ui` and `shared-core-utils` capabilities.
