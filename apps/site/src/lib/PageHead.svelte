<script lang="ts">
    import { page } from '$app/state';

    const current = $derived(page.data.current);
</script>

{#if current}
    <div class="pagehead">
        <h1>{current.title}</h1>
        <p class="lede">{current.intro}</p>
    </div>
{/if}
