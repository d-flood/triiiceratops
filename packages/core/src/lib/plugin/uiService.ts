/**
 * Core-owned plugin UI service.
 *
 * Renders a plugin's sanitized {@link IconDescriptor} into a container,
 * owning dimensions, `currentColor`, focusability, and accessibility.
 */

import { pluginIcon } from '../dom.js';
import type { IconDescriptor, PluginUiService } from '../types/plugin.js';

/** Create a per-activation UI service. */
export function createPluginUiService(): PluginUiService {
    return {
        renderIcon(icon: IconDescriptor, container: HTMLElement): () => void {
            const el = pluginIcon(icon);
            container.appendChild(el);
            return () => {
                if (el.parentNode === container) container.removeChild(el);
            };
        },
    };
}
