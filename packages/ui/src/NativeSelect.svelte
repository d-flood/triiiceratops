<script lang="ts">
    import type { HTMLSelectAttributes } from 'svelte/elements';

    type Size = 'xs' | 'sm' | 'md' | 'lg';

    interface Props extends Pick<HTMLSelectAttributes, 'onchange'> {
        value: string;
        options: { value: string; label: string }[];
        size?: Size;
        class?: string;
        style?: string;
    }

    let {
        value,
        options,
        size = 'md',
        class: className = '',
        style = '',
        onchange,
    }: Props = $props();

    const SIZE: Record<Size, string> = {
        xs: '--size:calc(var(--tri-size-field,0.25rem)*6);--fontsize:0.6875rem;',
        sm: '--size:calc(var(--tri-size-field,0.25rem)*8);--fontsize:0.75rem;',
        md: '--size:calc(var(--tri-size-field,0.25rem)*10);--fontsize:0.875rem;',
        lg: '--size:calc(var(--tri-size-field,0.25rem)*12);--fontsize:1.125rem;',
    };
    let computedStyle = $derived(`${SIZE[size]}${style}`);

    // A `value` attribute on <select> pulls in Svelte's select-binding runtime.
    // Reading `options` re-selects after the list changes under an unchanged value.
    let select: HTMLSelectElement;
    $effect(() => {
        select.selectedIndex = options.findIndex(
            (option) => option.value === value,
        );
    });
</script>

<select
    bind:this={select}
    class="native-select {className}"
    style={computedStyle}
    {onchange}
>
    {#each options as option, i (option.value || i)}
        <option value={option.value}>{option.label}</option>
    {/each}
</select>

<style>
    .native-select {
        appearance: none;
        vertical-align: middle;
        width: clamp(3rem, 20rem, 100%);
        max-width: 100%;
        height: var(--size);
        font-size: var(--fontsize, 0.875rem);
        color: inherit;
        text-align: start;
        white-space: nowrap;
        text-overflow: ellipsis;
        cursor: pointer;
        touch-action: manipulation;
        padding-inline: 0.75rem 1.75rem;
        border: var(--tri-border) solid var(--input-color);
        background-color: var(--tri-input-bg);
        border-start-start-radius: var(--join-ss, var(--tri-radius-buttons));
        border-start-end-radius: var(--join-se, var(--tri-radius-buttons));
        border-end-end-radius: var(--join-ee, var(--tri-radius-buttons));
        border-end-start-radius: var(--join-es, var(--tri-radius-buttons));
        box-shadow:
            0 1px
                color-mix(
                    in oklab,
                    var(--input-color) calc(var(--tri-depth) * 10%),
                    #0000
                )
                inset,
            0 -1px oklch(100% 0 0 / calc(var(--tri-depth) * 0.1)) inset;
        background-image:
            linear-gradient(45deg, #0000 50%, currentColor 50%),
            linear-gradient(135deg, currentColor 50%, #0000 50%);
        background-position:
            calc(100% - 20px) calc(1px + 50%),
            calc(100% - 16.1px) calc(1px + 50%);
        background-repeat: no-repeat;
        background-size:
            4px 4px,
            4px 4px;
        --input-color: color-mix(in oklab, var(--tri-content) 20%, #0000);
        --size: calc(var(--tri-size-field, 0.25rem) * 10);
    }

    .native-select:hover:not(:disabled) {
        --input-color: color-mix(in oklab, var(--tri-content) 40%, #0000);
    }

    .native-select:focus-visible {
        --input-color: var(--tri-content);
        box-shadow: 0 1px
            color-mix(
                in oklab,
                var(--input-color) calc(var(--tri-depth) * 10%),
                #0000
            );
        outline: 2px solid var(--input-color);
        outline-offset: 2px;
        isolation: isolate;
        z-index: 1;
    }

    .native-select:disabled {
        cursor: not-allowed;
        border-color: var(--tri-panel-bg);
        background-color: var(--tri-panel-bg);
        color: color-mix(in oklab, var(--tri-content) 40%, transparent);
    }

    .native-select :global(option) {
        background-color: var(--tri-input-bg);
        color: var(--tri-content);
    }
</style>
