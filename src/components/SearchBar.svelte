<script>
	import { appState } from "../lib/stores.svelte.js";
	import { DEFAULT_SETTINGS } from "../lib/settings.js";
	import { validateUrl } from "../lib/validateUrl.js";

	let inputEl = $state(null);
	let forceWebSearch = false;

	export function focus() {
		inputEl?.focus();
	}

	function buildSearchUrl(query) {
		const rawEngine = appState.settings?.searchEngine;
		const cleanEngine = validateUrl(rawEngine) ?? DEFAULT_SETTINGS.searchEngine;
		const encoded = encodeURIComponent(query);

		if (cleanEngine.includes("%s")) {
			return cleanEngine.replace("%s", encoded);
		}
		return `${cleanEngine}${encoded}`;
	}

	function handleSubmit(event) {
		event.preventDefault();
		const shouldForceWeb = forceWebSearch;
		forceWebSearch = false;

		const trimmed = (appState.searchQuery ?? "").trim();
		if (!trimmed) return;

		if (!shouldForceWeb) {
			const q = trimmed.toLowerCase();
			const matches = [];
			for (const cat of Object.values(appState.bookmarks ?? {})) {
				if (cat?.nsfw) continue;
				if (!Array.isArray(cat?.bookmarks)) continue;
				for (const bm of cat.bookmarks) {
					if (
						bm?.name?.toLowerCase().includes(q) ||
						bm?.url?.toLowerCase().includes(q)
					) {
						matches.push(bm);
					}
				}
			}

			if (matches.length === 1) {
				const safeBookmarkUrl = validateUrl(matches[0]?.url);
				if (safeBookmarkUrl) {
					window.location.assign(safeBookmarkUrl);
					return;
				}
			}
		}

		window.location.assign(buildSearchUrl(trimmed));
	}

	function handleKeydown(event) {
		if (event.key === "Enter" && event.shiftKey) {
			forceWebSearch = true;
		} else if (event.key === "Escape") {
			event.preventDefault();
			event.stopPropagation();
			appState.setSearchQuery("");
			inputEl?.blur();
		}
	}
</script>

<form class="search-bar" onsubmit={handleSubmit} role="search">
	<span class="search-prompt" aria-hidden="true">&gt;</span>
	<input
		id="search-input"
		bind:this={inputEl}
		value={appState.searchQuery}
		oninput={(e) => appState.setSearchQuery(e.currentTarget.value)}
		onkeydown={handleKeydown}
		type="search"
		placeholder="_"
		autocomplete="off"
		spellcheck="false"
		aria-label="Filter bookmarks or search the web (Shift+Enter forces web search)"
	/>
</form>
