import type { PluginContext } from '@triiiceratops/plugin-sdk';
import { signal } from 'triiiceratops/ui';

import { DEFAULT_FILTERS, type ImageFilters } from './types';

export interface FilterController {
    readonly filters: ImageFilters;
    /** The view's clockwise turn, in degrees. */
    readonly rotation: number;
    readonly isDefault: boolean;
    set<K extends keyof ImageFilters>(key: K, value: ImageFilters[K]): void;
    /** Turn the view a quarter: `1` clockwise, `-1` counter-clockwise. */
    rotate(direction: 1 | -1): void;
    reset(): void;
    dispose(): void;
}

export function createFilterController(
    context: PluginContext,
): FilterController {
    const { viewerState, selectors } = context;

    const filters = signal<ImageFilters>({ ...DEFAULT_FILTERS });
    const rotationSelector = selectors.select((s) => s.viewportRotation);
    const rotation = signal(rotationSelector.get());

    function setFilters(next: ImageFilters): void {
        filters.set(next);
        viewerState.setImageAdjustments(next);
    }

    function turnTo(next: number): void {
        viewerState.setViewportRotation(next);
        rotation.set(viewerState.viewportRotation);
    }

    function resetAll(): void {
        setFilters({ ...DEFAULT_FILTERS });
        turnTo(0);
    }

    const unsubscribeCanvas = selectors
        .select((s) => s.canvasId)
        .subscribe(resetAll);
    const unsubscribeRotation = rotationSelector.subscribe((value) =>
        rotation.set(value),
    );

    return {
        get filters(): ImageFilters {
            return filters.get();
        },
        get rotation(): number {
            return rotation.get();
        },
        get isDefault(): boolean {
            const current = filters.get();
            return (
                current.brightness === 100 &&
                current.contrast === 100 &&
                current.saturation === 100 &&
                !current.invert &&
                !current.grayscale &&
                rotation.get() === 0
            );
        },
        set<K extends keyof ImageFilters>(
            key: K,
            value: ImageFilters[K],
        ): void {
            setFilters({ ...filters.peek(), [key]: value });
        },
        rotate(direction: 1 | -1): void {
            turnTo(viewerState.viewportRotation + 90 * direction);
        },
        reset: resetAll,
        dispose(): void {
            unsubscribeCanvas();
            unsubscribeRotation();
            viewerState.resetImageAdjustments();
            viewerState.setViewportRotation(0);
        },
    };
}
