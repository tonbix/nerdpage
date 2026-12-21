<script>
	import { appState } from "../lib/stores.svelte.js";

	let wrapperEl = $state(null);

	$effect(() => {
		const count = appState.toasts.length;
		const _modal = appState.activeModal;
		if (!wrapperEl || typeof wrapperEl.showPopover !== "function") return;

		try {
			if (count > 0) {
				if (wrapperEl.matches(":popover-open")) {
					wrapperEl.hidePopover();
				}
				wrapperEl.showPopover();
			} else if (wrapperEl.matches(":popover-open")) {
				wrapperEl.hidePopover();
			}
		} catch {
			// Fallback to standard fixed positioning if popover state transitions fail
		}
	});
</script>

<div
	id="toasts-wrapper"
	class="toast"
	popover="manual"
	bind:this={wrapperEl}
	aria-live="polite"
>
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
