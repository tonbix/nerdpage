<script>
	import { tick, untrack } from "svelte";
	import { appState } from "../lib/stores.svelte.js";

	const SEARCH_PRESETS = [
		{ label: "ddg", url: "https://duckduckgo.com/?q=" },
		{ label: "google", url: "https://www.google.com/search?q=" },
		{ label: "startpage", url: "https://www.startpage.com/sp/search?query=" }
	];

	let dialogEl = $state(null);
	let importText = $state("");
	let exportTextarea = $state(null);
	let importTextarea = $state(null);

	let settingsUsername = $state("");
	let settingsSearchEngine = $state("");
	let settingsLat = $state("");
	let settingsLon = $state("");
	let settingsTitleFrames = $state("");

	const exportedJson = $derived(
		appState.activeModal === "export" ? appState.exportBookmarksJson() : ""
	);

	function syncSettingsDraft(settings) {
		settingsUsername = settings?.username ?? "";
		settingsSearchEngine = settings?.searchEngine ?? "";
		settingsLat =
			settings?.location?.lat !== null && settings?.location?.lat !== undefined
				? String(settings.location.lat)
				: "";
		settingsLon =
			settings?.location?.lon !== null && settings?.location?.lon !== undefined
				? String(settings.location.lon)
				: "";
		settingsTitleFrames = Array.isArray(settings?.dynamicTitleFrames)
			? settings.dynamicTitleFrames.join("\n")
			: "";
	}

	$effect(() => {
		const modal = appState.activeModal;
		if (!dialogEl) return;

		if (modal) {
			if (modal === "import") {
				importText = "";
			} else if (modal === "settings") {
				untrack(() => syncSettingsDraft(appState.settings));
			}

			if (!dialogEl.open) {
				dialogEl.showModal();
			}

			if (modal === "import") {
				tick().then(() => importTextarea?.focus());
			}
		} else if (dialogEl.open) {
			dialogEl.close();
		}
	});

	async function handleCopyExport() {
		try {
			await navigator.clipboard.writeText(exportedJson);
			appState.spawnToast(100, "copied to clipboard");
		} catch {
			if (exportTextarea) {
				exportTextarea.focus();
				exportTextarea.select();
			}
			appState.spawnToast(0, "copy failed — press Ctrl+C");
		}
	}

	async function handlePasteImport() {
		if (!navigator.clipboard?.readText) {
			appState.spawnToast(0, "clipboard unavailable — press Ctrl+V");
			importTextarea?.focus();
			return;
		}
		try {
			const text = await navigator.clipboard.readText();
			if (text) {
				importText = text;
			} else {
				appState.spawnToast(0, "clipboard is empty");
			}
		} catch {
			appState.spawnToast(0, "paste blocked — press Ctrl+V");
			importTextarea?.focus();
		}
	}

	function handleApplyImport() {
		if (appState.importBookmarks(importText)) {
			appState.closeModal();
		}
	}

	function handleConfirmReset() {
		if (appState.resetBookmarks()) {
			appState.closeModal();
		}
	}

	function handleSaveSettings(event) {
		event.preventDefault();
		const frames = settingsTitleFrames
			.split(/\r?\n/)
			.map((line) => line.trim())
			.filter(Boolean);

		const latStr = String(settingsLat ?? "").trim();
		const lonStr = String(settingsLon ?? "").trim();
		const location =
			latStr === "" && lonStr === ""
				? null
				: {
						lat: latStr,
						lon: lonStr
					};

		const ok = appState.updateSettings({
			username: settingsUsername,
			searchEngine: settingsSearchEngine,
			location,
			dynamicTitleFrames: frames
		});

		if (ok) {
			appState.closeModal();
		}
	}

	async function handleResetSettings() {
		if (await appState.resetSettings()) {
			syncSettingsDraft(appState.settings);
		}
	}

	function handleDialogCancel(event) {
		event.preventDefault();
		appState.closeModal();
	}

	function handleBackdropClick(event) {
		if (event.target === dialogEl) {
			appState.closeModal();
		}
	}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<dialog
	bind:this={dialogEl}
	class="overlay-dialog"
	aria-label={appState.activeModal ? `${appState.activeModal} configuration` : "dialog"}
	oncancel={handleDialogCancel}
	onclick={handleBackdropClick}
>
	{#if appState.activeModal === "export"}
		<div class="modal-box modal-box--tall" id="overlay-copy-configuration">
			<div class="modal-title">&gt; export configuration</div>
			<textarea
				id="overlay-copy-configuration-textarea"
				bind:this={exportTextarea}
				readonly
				value={exportedJson}
				aria-label="Exported configuration JSON"
			></textarea>
			<div class="modal-actions">
				<button
					type="button"
					class="btn-success"
					onclick={handleCopyExport}
				>
					[copy]
				</button>
				<button
					type="button"
					id="overlay-copy-configuration-close-button"
					class="btn-danger"
					onclick={appState.closeModal}
				>
					[close]
				</button>
			</div>
		</div>
	{:else if appState.activeModal === "import"}
		<div
			class="modal-box modal-box--tall"
			id="overlay-allow-import-configuration"
		>
			<div class="modal-title">&gt; import configuration</div>
			<textarea
				id="overlay-allow-import-configuration-textarea"
				bind:this={importTextarea}
				bind:value={importText}
				placeholder="paste configuration JSON here..."
				aria-label="Import configuration JSON"
			></textarea>
			<div class="modal-actions">
				<button
					type="button"
					class="btn-retro"
					onclick={handlePasteImport}
				>
					[paste]
				</button>
				<button
					type="button"
					id="overlay-allow-import-configuration-accept-button"
					class="btn-success"
					onclick={handleApplyImport}
				>
					[apply]
				</button>
				<button
					type="button"
					id="overlay-allow-import-configuration-discard-button"
					class="btn-danger"
					onclick={appState.closeModal}
				>
					[cancel]
				</button>
			</div>
		</div>
	{:else if appState.activeModal === "reset"}
		<div class="modal-box" id="overlay-reset-configuration">
			<div class="modal-title">&gt; confirm reset?</div>
			<p>wipe all stored bookmarks from localStorage?</p>
			<div class="modal-actions">
				<button
					type="button"
					class="btn-danger"
					onclick={handleConfirmReset}
				>
					[yes, wipe]
				</button>
				<button
					type="button"
					class="btn-retro"
					onclick={appState.closeModal}
				>
					[cancel]
				</button>
			</div>
		</div>
	{:else if appState.activeModal === "settings"}
		<div class="modal-box" id="overlay-settings">
			<div class="modal-title">&gt; settings</div>
			<form class="settings-form" onsubmit={handleSaveSettings}>
				<div class="settings-field">
					<label for="settings-username">username</label>
					<input
						id="settings-username"
						type="text"
						bind:value={settingsUsername}
						placeholder="user"
					/>
				</div>

				<div class="settings-field">
					<label for="settings-search-engine">searchEngine</label>
					<input
						id="settings-search-engine"
						type="text"
						bind:value={settingsSearchEngine}
						placeholder="https://duckduckgo.com/?q="
					/>
					<div class="preset-row">
						<span>presets:</span>
						{#each SEARCH_PRESETS as preset (preset.label)}
							<button
								type="button"
								class="btn-retro"
								onclick={() => (settingsSearchEngine = preset.url)}
							>
								[{preset.label}]
							</button>
						{/each}
					</div>
				</div>

				<div class="settings-row">
					<div class="settings-field">
						<label for="settings-lat">location.lat</label>
						<input
							id="settings-lat"
							type="text"
							inputmode="decimal"
							placeholder="-90..90"
							bind:value={settingsLat}
						/>
					</div>
					<div class="settings-field">
						<label for="settings-lon">location.lon</label>
						<input
							id="settings-lon"
							type="text"
							inputmode="decimal"
							placeholder="-180..180"
							bind:value={settingsLon}
						/>
					</div>
				</div>

				<div class="settings-field">
					<label for="settings-title-frames">
						dynamicTitleFrames (one per line)
					</label>
					<textarea
						id="settings-title-frames"
						rows="4"
						bind:value={settingsTitleFrames}
					></textarea>
				</div>

				<div class="modal-actions">
					<button type="submit" class="btn-success">[save]</button>
					<button
						type="button"
						class="btn-danger"
						onclick={handleResetSettings}
					>
						[reset defaults]
					</button>
					<button
						type="button"
						class="btn-retro"
						onclick={appState.closeModal}
					>
						[cancel]
					</button>
				</div>
			</form>
		</div>
	{/if}
</dialog>
