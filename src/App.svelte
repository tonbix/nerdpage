<script>
	import { onMount } from "svelte";
	import { appState } from "./lib/stores.svelte.js";
	import HeaderWidgets from "./components/HeaderWidgets.svelte";
	import SearchBar from "./components/SearchBar.svelte";
	import CategoryGrid from "./components/CategoryGrid.svelte";
	import ConfigModal from "./components/ConfigModal.svelte";
	import ToastContainer from "./components/ToastContainer.svelte";

	let searchBarRef = $state(null);

	function isEditableTarget(target) {
		if (!(target instanceof HTMLElement)) return false;
		const tag = target.tagName;
		return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
	}

	function handleGlobalKeydown(event) {
		if (event.key === "Escape") {
			if (appState.activeModal !== null) {
				event.preventDefault();
				appState.closeModal();
				return;
			}
			if (isEditableTarget(document.activeElement)) {
				if (document.activeElement.id === "search-input") {
					appState.setSearchQuery("");
				}
				document.activeElement.blur();
				return;
			}
			if (appState.editMode) {
				event.preventDefault();
				appState.toggleEditMode(false);
			}
			return;
		}

		if (event.repeat) return;
		if (appState.activeModal !== null) return;
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		if (isEditableTarget(event.target)) return;

		if ((event.key === "/" || event.code === "Slash") && !event.shiftKey && !appState.editMode) {
			event.preventDefault();
			searchBarRef?.focus();
		} else if ((event.code === "KeyE" || event.key === "e") && !event.shiftKey) {
			event.preventDefault();
			appState.toggleEditMode();
		} else if ((event.code === "KeyS" || event.key === "s") && !event.shiftKey) {
			event.preventDefault();
			appState.openModal("settings");
		}
	}

	onMount(() => {
		appState.consumeStartupWarning();
		appState.initSettings().catch((err) => {
			console.error("Failed to initialize settings:", err);
		});

		const handleStorage = (event) => {
			appState.syncFromStorageEvent(event).catch((err) => {
				console.error("Failed to sync storage event:", err);
			});
		};

		const handleBeforeUnload = (event) => {
			if (appState.hasUnsavedEditChanges()) {
				event.preventDefault();
				event.returnValue = "";
			}
		};

		window.addEventListener("storage", handleStorage);
		window.addEventListener("beforeunload", handleBeforeUnload);

		return () => {
			window.removeEventListener("storage", handleStorage);
			window.removeEventListener("beforeunload", handleBeforeUnload);
		};
	});

	$effect(() => {
		const rawFrames = appState.settings?.dynamicTitleFrames;
		const frames = Array.isArray(rawFrames)
			? rawFrames.filter((f) => typeof f === "string" && f.length > 0)
			: [];

		if (frames.length === 0) {
			document.title = "nerdpage";
			return;
		}

		let index = 0;
		document.title = frames[0];

		if (frames.length === 1) return;

		const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
		if (reducedMotionQuery.matches) return;

		let titleIntervalId = null;

		const startTitleAnimation = () => {
			if (titleIntervalId !== null) return;
			titleIntervalId = setInterval(() => {
				index = (index + 1) % frames.length;
				document.title = frames[index];
			}, 1000);
		};

		const stopTitleAnimation = () => {
			if (titleIntervalId !== null) {
				clearInterval(titleIntervalId);
				titleIntervalId = null;
			}
		};

		const handleVisibility = () => {
			if (document.hidden) {
				stopTitleAnimation();
			} else {
				startTitleAnimation();
			}
		};

		if (!document.hidden) {
			startTitleAnimation();
		}
		document.addEventListener("visibilitychange", handleVisibility);

		return () => {
			stopTitleAnimation();
			document.removeEventListener("visibilitychange", handleVisibility);
		};
	});
</script>

<svelte:window onkeydown={handleGlobalKeydown} />

<HeaderWidgets />

<main>
	<CategoryGrid />
	{#if !appState.editMode}
		<SearchBar bind:this={searchBarRef} />
	{/if}
</main>

<footer>
	<button
		type="button"
		id="edit-mode-button"
		aria-pressed={appState.editMode}
		onclick={() => appState.toggleEditMode()}
	>
		{appState.editMode ? "[ done ]" : "[ edit ]"}
	</button>
	{#if appState.editMode}
		<button
			type="button"
			id="discard-edit-button"
			class="footer-btn--danger"
			onclick={() => appState.discardEditMode()}
		>
			[ discard ]
		</button>
	{/if}
	<button
		type="button"
		id="export-configuration-button"
		onclick={() => appState.openModal("export")}
	>
		[ export ]
	</button>
	<button
		type="button"
		id="import-configuration-button"
		onclick={() => appState.openModal("import")}
	>
		[ import ]
	</button>
	<button
		type="button"
		id="reset-configuration-button"
		onclick={() => appState.openModal("reset")}
	>
		[ reset ]
	</button>
	<button
		type="button"
		id="settings-button"
		onclick={() => appState.openModal("settings")}
	>
		[ settings ]
	</button>
</footer>

<ConfigModal />
<ToastContainer />
