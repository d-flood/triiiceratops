<script lang="ts">
    import { page } from '$app/state';
    import Hero from '$lib/Hero.svelte';

    const current = $derived(page.data.current);
</script>

{#if current}
    <Hero headline={current.title} lede={current.intro} />
{/if}
