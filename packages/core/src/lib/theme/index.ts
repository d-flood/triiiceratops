/**
 * Theme customization for Triiiceratops viewer.
 *
 * This module provides utilities for customizing the built-in themes.
 *
 * @example Setting a built-in theme
 * ```html
 * <triiiceratops-viewer manifest-id="..." theme="dark"></triiiceratops-viewer>
 * ```
 *
 * @example Custom theme configuration (web component)
 * ```html
 * <triiiceratops-viewer
 *   manifest-id="..."
 *   theme="light"
 *   theme-config='{"primary":"#3b82f6","radiusBox":"0.5rem"}'
 * ></triiiceratops-viewer>
 * ```
 *
 * @example Custom theme configuration (JavaScript)
 * ```javascript
 * const viewer = document.querySelector('triiiceratops-viewer');
 * viewer.theme = 'dark';
 * viewer.themeConfig = {
 *   primary: '#3b82f6',
 *   panelBg: '#1e1e2e',
 *   radiusBox: '0.75rem',
 *   border: '2px',
 * };
 * ```
 *
 * @example Svelte component
 * ```svelte
 * <script>
 *   import { TriiiceratopsViewer } from 'triiiceratops/svelte';
 *   import { MediaQuery } from 'svelte/reactivity';
 *
 *   const prefersDark = new MediaQuery('(prefers-color-scheme: dark)');
 * </script>
 *
 * <TriiiceratopsViewer
 *   manifestId="..."
 *   theme={prefersDark.current ? 'dark' : 'light'}
 *   themeConfig={{ primary: '#0ea5e9' }}
 * />
 * ```
 */

export type { ThemeConfig, BuiltInTheme } from './types.js';
export { BUILTIN_THEMES } from './types.js';

export {
    applyTheme,
    applyBuiltInTheme,
    applyThemeConfig,
    clearThemeConfig,
    isBuiltInTheme,
    parseThemeConfig,
} from './themeManager.js';
export {
    getThemeCssVariables,
    getThemePropertyNames,
} from './introspection.js';

// Public CSS token registry (semver-governed customization surface)
export {
    PUBLIC_TOKENS,
    PUBLIC_CSS_TOKENS,
    PUBLIC_TOKEN_PREFIX,
    isPublicToken,
} from './publicTokens.js';
export type { PublicToken, PublicTokenCategory } from './publicTokens.js';

export {
    hexToOklch,
    normalizeColor,
    isOklch,
    isHex,
    isRgb,
} from './colorUtils.js';
