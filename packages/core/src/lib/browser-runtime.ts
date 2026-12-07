/**
 * The `window.Triiiceratops` browser runtime namespace.
 *
 * One namespace per page, bootstrapped order-independently: every core (and,
 * later, every plugin) IIFE creates it if absent via {@link ensureBrowserRuntime}
 * (`window.Triiiceratops ??= …`), so a plugin script may load and register before
 * core. Core fills in `coreVersion`/`pluginApiVersion`/`capabilities` when it
 * loads, and registers the `<triiiceratops-viewer>` custom element.
 *
 * "One core per page, first wins": a second core with a different version
 * leaves the namespace and the custom element untouched and throws a structured
 * {@link TriiiceratopsCoreConflictError} — the same error path as duplicate
 * custom-element registration (one rule, one error). A same-version double-load
 * is a harmless no-op, including idempotent element registration.
 *
 * Registration never activates anything (CONTEXT.md **Registration**);
 * activation is explicit, per viewer, and negotiated later (CONTEXT.md
 * **Activation**).
 *
 * The namespace also carries core's **shared core utilities** — see
 * {@link SharedCoreUtils} — and `triiiceratops/ui` — see {@link SharedUi}.
 */

import type { SdkPlugin } from './types/plugin.js';
import type * as UiModule from './ui.js';
import type { BROWSER_CONTENT_STATE } from './utils/contentState.js';

/** The custom-element tag both Web Component entries register. */
export const VIEWER_ELEMENT_TAG = 'triiiceratops-viewer';

/** The property name of the namespace on the global object. */
export const BROWSER_RUNTIME_KEY = 'Triiiceratops';

/**
 * Order-independent registry of plugin factories keyed by package name (with
 * version as the first-wins tiebreaker). Loading a plugin registers its factory
 * here; it never activates the plugin.
 */
export interface PluginFactoryRegistry {
    /**
     * Register a plugin factory. Keyed by package name + version:
     * - unseen name: registered;
     * - same name + same version: idempotent no-op;
     * - same name + different version: ignored (first wins) with a structured
     *   `console.warn`.
     */
    register(factory: SdkPlugin): void;
    /** The first-registered factory for a package name, if any. */
    get(name: string): SdkPlugin | undefined;
    /** Whether a factory is registered for a package name. */
    has(name: string): boolean;
    /** All registered factories, in registration order. */
    list(): readonly SdkPlugin[];
}

/**
 * Core's **shared core utilities**: a curated handful of core's own functions a
 * first-party plugin IIFE reads off this namespace instead of bundling a second
 * copy of the modules behind them.
 *
 * Fenced by three rules:
 *
 * 1. **The list is curated and small; never `export *`.** A name goes on it
 *    because a first-party plugin reads it now, and the set is exactly what
 *    `@triiiceratops/plugin-av` reads. `export *` would defeat tree-shaking and
 *    retain core's whole utility surface, which is the thing this mechanism
 *    exists to avoid.
 * 2. **Growth is gated by the size ratchet.** Exposing a function whose logic
 *    core's shipped graph already retains costs core essentially nothing, and an
 *    ADAPTER over such logic costs only the adapter: `companionPaintable` is a
 *    new function that moved the element baseline 175 raw / 80 gzip, and it was
 *    re-baselined because the pair fell 42. What the alarm is for is a utility
 *    whose LOGIC core does not already have — that really is plugin bytes moving
 *    into core, and no plugin saving buys it. `pnpm size:check:pair` is the
 *    arbiter, never the element figure on its own.
 * 3. **Version skew fails closed, twice.** The `shared-core-utils` capability
 *    refuses activation on a core that publishes no such member; and the
 *    consuming bundle's own skew gate checks the namespace ahead of its first
 *    module statement, because a compiled module dereferences these at load,
 *    long before activation could refuse anything.
 *
 * This is a FIRST-PARTY-ONLY privilege: it holds only because core and plugin
 * are built and released from one repository at one version. The `/docs/plugin-authoring/` page goes on
 * telling third-party authors to bundle their own copies.
 */
export type SharedCoreUtils = Readonly<Record<string, unknown>>;

export type BrowserContentState = typeof BROWSER_CONTENT_STATE;

/**
 * `triiiceratops/ui`, published for plugin IIFEs that leave it unbundled. Public,
 * semver-governed API, so it needs no exact version pin; the `shared-ui`
 * capability refuses a core that predates it.
 */
export type SharedUi = typeof UiModule;

/**
 * The browser runtime descriptor. `coreVersion`,
 * `pluginApiVersion`, and `capabilities` are empty until core loads and fills
 * them; the `plugins` registry exists from first bootstrap so plugins can
 * register before core.
 */
export interface TriiiceratopsBrowserRuntime {
    readonly coreVersion: string;
    readonly pluginApiVersion: string;
    readonly capabilities: readonly string[];
    readonly plugins: PluginFactoryRegistry;
    /** See {@link SharedCoreUtils}. Filled only by core. */
    readonly core: SharedCoreUtils;
    /** See {@link SharedUi}. Empty until core loads. */
    readonly ui: Partial<SharedUi>;
    /** Absent until core loads. */
    readonly contentState?: BrowserContentState;
}

declare global {
    interface Window {
        Triiiceratops?: TriiiceratopsBrowserRuntime;
    }
}

/** Writable view of the runtime used only by core when it first loads. */
type MutableBrowserRuntime = {
    -readonly [K in keyof TriiiceratopsBrowserRuntime]: TriiiceratopsBrowserRuntime[K];
};

/**
 * Structured, actionable error for the "one core per page" rule. Thrown when a
 * second core with a different version tries to load, and — because element
 * registration is routed through this runtime — it is the single error path for
 * duplicate custom-element registration too.
 */
export class TriiiceratopsCoreConflictError extends Error {
    readonly code = 'CORE_VERSION_CONFLICT' as const;
    readonly existingVersion: string;
    readonly attemptedVersion: string;

    constructor(existingVersion: string, attemptedVersion: string) {
        super(
            `Triiiceratops core ${attemptedVersion} cannot load: core ` +
                `${existingVersion} is already active on this page. Only one ` +
                `core version may run per page — the same rule as the ` +
                `<${VIEWER_ELEMENT_TAG}> custom element, which can be defined ` +
                `only once. Remove the duplicate core script or align both ` +
                `scripts to the same version.`,
        );
        this.name = 'TriiiceratopsCoreConflictError';
        this.existingVersion = existingVersion;
        this.attemptedVersion = attemptedVersion;
    }
}

function createPluginRegistry(): PluginFactoryRegistry {
    // First-registered factory per package name. First version wins; a
    // different version of an already-registered plugin is ignored.
    const byName = new Map<string, SdkPlugin>();

    return {
        register(factory: SdkPlugin): void {
            const existing = byName.get(factory.name);
            if (!existing) {
                byName.set(factory.name, factory);
                return;
            }
            if (existing.version === factory.version) {
                // Idempotent: the same plugin script loaded twice.
                return;
            }
            // First wins; the different version is ignored, not activated.
            console.warn(
                `[triiiceratops] Ignoring plugin "${factory.name}" version ` +
                    `${factory.version}: version ${existing.version} is already ` +
                    `registered on this page and wins (first registration wins). ` +
                    `Load a single version of each plugin per page.`,
                {
                    name: factory.name,
                    registeredVersion: existing.version,
                    ignoredVersion: factory.version,
                },
            );
        },
        get(name: string): SdkPlugin | undefined {
            return byName.get(name);
        },
        has(name: string): boolean {
            return byName.has(name);
        },
        list(): readonly SdkPlugin[] {
            return [...byName.values()];
        },
    };
}

function createBrowserRuntime(): TriiiceratopsBrowserRuntime {
    return {
        coreVersion: '',
        pluginApiVersion: '',
        capabilities: [],
        plugins: createPluginRegistry(),
        // Empty until core installs the real objects: this factory also stands
        // in for the SDK's plugin-side bootstrap, which has nothing to share.
        core: {},
        ui: {},
    };
}

/**
 * Bootstrap the namespace if absent and return it. Idempotent and
 * order-independent (`window.Triiiceratops ??= …`): whoever runs first — core or
 * a plugin — creates the shared registry, and everyone else reuses it.
 */
export function ensureBrowserRuntime(
    target: Window = window,
): TriiiceratopsBrowserRuntime {
    return (target.Triiiceratops ??= createBrowserRuntime());
}

/**
 * Idempotently define the viewer custom element. Returns `true` if it defined
 * the tag, `false` if the tag was already registered (a same-version double-load
 * or a foreign registration). Never throws on an already-defined tag.
 */
export function defineViewerElement(
    ctor: CustomElementConstructor,
    tag: string = VIEWER_ELEMENT_TAG,
    target: Window = window,
): boolean {
    const registry = target.customElements;
    if (registry.get(tag)) return false;
    registry.define(tag, ctor);
    return true;
}

/** Options for installing core into the browser runtime. */
export interface InstallCoreOptions {
    /** Core package version (drives the first-wins conflict rule). */
    coreVersion: string;
    /** Plugin API version core declares for activation-time negotiation. */
    pluginApiVersion: string;
    /** Capabilities core declares — see `plugin/api.ts` for the list and why. */
    capabilities: readonly string[];
    /** The custom-element constructor to register for {@link tag}. */
    elementCtor: CustomElementConstructor;
    /**
     * The {@link SharedCoreUtils} to publish on the namespace. Supplied by the
     * Web Component entries from `shared-core-utils.ts`, and passed in rather
     * than imported here because this module is reached by the framework
     * substrate behind `./react` and `./vue`.
     */
    coreUtils?: SharedCoreUtils;
    /** See {@link SharedUi}; passed in for the same reason as {@link coreUtils}. */
    ui?: SharedUi;
    contentState?: BrowserContentState;
    /** Tag to register. Defaults to {@link VIEWER_ELEMENT_TAG}. */
    tag?: string;
    /** Global to install onto. Defaults to `window` (injectable for tests). */
    target?: Window;
}

/**
 * Install core into the (possibly plugin-bootstrapped) namespace and register
 * the custom element.
 *
 * - First core wins: fills `coreVersion`/`pluginApiVersion`/`capabilities` and
 *   defines the element.
 * - Same-version double-load: harmless no-op (element registration stays
 *   idempotent).
 * - Different version: throws {@link TriiiceratopsCoreConflictError} and leaves
 *   the namespace and the custom element untouched.
 */
export function installBrowserRuntime(
    options: InstallCoreOptions,
): TriiiceratopsBrowserRuntime {
    const target = options.target ?? window;
    const tag = options.tag ?? VIEWER_ELEMENT_TAG;
    const runtime = ensureBrowserRuntime(target);

    if (runtime.coreVersion === '') {
        // First core on the page wins and fills the descriptor.
        const mutable = runtime as MutableBrowserRuntime;
        mutable.coreVersion = options.coreVersion;
        mutable.pluginApiVersion = options.pluginApiVersion;
        mutable.capabilities = [...options.capabilities];
        // A plugin IIFE may have bootstrapped the namespace with empty members;
        // core fills them wherever it finds it.
        if (options.coreUtils) {
            mutable.core = options.coreUtils;
        }
        if (options.ui) {
            mutable.ui = options.ui;
        }
        if (options.contentState) {
            mutable.contentState = options.contentState;
        }
        defineViewerElement(options.elementCtor, tag, target);
        return runtime;
    }

    if (runtime.coreVersion === options.coreVersion) {
        // Same-version double-load: harmless no-op. The element is already
        // defined; the guard inside defineViewerElement keeps this idempotent.
        defineViewerElement(options.elementCtor, tag, target);
        return runtime;
    }

    // A different core version already owns the page. Leave the namespace and
    // custom element untouched and report the conflict (the same structured
    // error path as duplicate custom-element registration).
    throw new TriiiceratopsCoreConflictError(
        runtime.coreVersion,
        options.coreVersion,
    );
}
