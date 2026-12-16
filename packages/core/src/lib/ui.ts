/**
 * `triiiceratops/ui` — the reactive DOM toolkit core renders its own views
 * with, for plugin UI. Element builds publish this same object as
 * `window.Triiiceratops.ui`.
 *
 * Every export is one core already ships, so adding a name costs core nothing;
 * a widget only plugins use belongs in the plugin, not here.
 */

export {
    computed,
    effect,
    flushSync,
    onCleanup,
    signal,
    untrack,
    TrackedMap,
    type Computed,
    type Signal,
} from './reactive.js';

export {
    cx,
    h,
    list,
    mountView,
    pluginIcon,
    show,
    svg,
    uiButton,
    uiNativeSelect,
    uiRange,
    uiTextInput,
    type ButtonOpts,
    type Child,
    type MaybeFn,
    type NativeSelectOption,
    type Props,
    type UiSize,
    type UiVariant,
} from './dom.js';
