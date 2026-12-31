// GENERATED from apps/site/content/docs/plugin-authoring.json — do not edit by hand.
// Regenerate with: node scripts/docs-examples.mjs
import type { PluginContext } from 'triiiceratops';

function signRequests(context: PluginContext, token: string) {
    context.viewerState.setImageFetch((url, init) =>
        url.startsWith('https://images.example.org/')
            ? fetch(url, { ...init, headers: { Authorization: `Bearer ${token}` } })
            : fetch(url, init),
    );
    return () => context.viewerState.setImageFetch(null);
}
