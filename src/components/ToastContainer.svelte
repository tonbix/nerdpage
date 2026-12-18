<script>
	import { appState } from "../lib/stores.svelte.js";
</script>

<div id="toasts-wrapper" class="toast" aria-live="polite">
	{#each appState.toasts as toast (toast.id)}
		<p
			style="--accent-color: hsl({toast.hue} 100% 75%)"
			role={toast.hue === 0 ? "alert" : "status"}
		>
			<button
				type="button"
				class="toast-btn"
				onclick={() => appState.dismissToast(toast.id)}
				title="Click to dismiss"
			>
				{toast.message}
			</button>
		</p>
	{/each}
</div>
