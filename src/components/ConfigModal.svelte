<script>
	import { tick, untrack } from "svelte";
	import { appState } from "../lib/stores.svelte.js";

	const MAX_IMPORT_FILE_BYTES = 2 * 1024 * 1024;

	let dialogEl = $state(null);
	let importText = $state("");
	let isFileDragOver = $state(false);
	let confirmResetSettings = $state(false);
	let exportTextarea = $state(null);
	let importTextarea = $state(null);
	let importFileInput = $state(null);

	let settingsUsername = $state("");
	let settingsSearchEngine = $state("");
	let settingsLat = $state("");
	let settingsLon = $state("");
	let settingsTitleFrames = $state("");

	const exportedJson = $derived(
		appState.activeModal === "export" ? appState.exportConfigurationJson() : ""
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
				isFileDragOver = false;
			} else if (modal === "settings") {
				confirmResetSettings = false;
				untrack(() => syncSettingsDraft(appState.settings));
			}

			if (!dialogEl.open) {
				dialogEl.showModal();
			}

			if (modal === "import") {
				tick().then(() => importTextarea?.focus());
			}
		} else if (dialogEl.open) {
			isFileDragOver = false;
			confirmResetSettings = false;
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

	function handleDownloadExport() {
		try {
			const blob = new Blob([exportedJson], { type: "application/json;charset=utf-8" });
			const url = URL.createObjectURL(blob);
			const link = document.createElement("a");
			link.href = url;
			link.download = "nerdpage-config.json";
			document.body.appendChild(link);
			link.click();
			link.remove();
			setTimeout(() => URL.revokeObjectURL(url), 1000);
			appState.spawnToast(100, "downloaded nerdpage-config.json");
		} catch {
			appState.spawnToast(0, "download failed");
		}
	}

	async function readImportFile(file) {
		if (!file) return;
		if (file.size > MAX_IMPORT_FILE_BYTES) {
			appState.spawnToast(0, "file is too large (max 2 MB)");
			return;
		}
		try {
			importText = await file.text();
			appState.spawnToast(100, `loaded ${file.name}`);
		} catch {
			appState.spawnToast(0, "failed to read file");
		}
	}

	async function handleImportFileChange(event) {
		const input = event.currentTarget;
		const file = input.files?.[0];
		input.value = "";
		await readImportFile(file);
	}

	function handleImportDragOver(event) {
		if (!event.dataTransfer?.types?.includes("Files")) return;
		event.preventDefault();
		event.dataTransfer.dropEffect = "copy";
		isFileDragOver = true;
	}

	function handleImportDragLeave(event) {
		if (!event.currentTarget.contains(event.relatedTarget)) {
			isFileDragOver = false;
		}
	}

	async function handleImportDrop(event) {
		isFileDragOver = false;
		const file = event.dataTransfer?.files?.[0];
		if (!file) return;
		event.preventDefault();
		await readImportFile(file);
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
		if (appState.importConfiguration(importText)) {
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

	function handleResetSettings() {
		if (!confirmResetSettings) {
			confirmResetSettings = true;
			return;
		}
		confirmResetSettings = false;
		if (appState.resetSettings()) {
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
	class:overlay-dialog--wide={appState.activeModal === "export" || appState.activeModal === "import"}
	class:overlay-dialog--compact={appState.activeModal === "reset"}
	aria-label={appState.activeModal ? `${appState.activeModal} configuration` : "dialog"}
	oncancel={handleDialogCancel}
	onclick={handleBackdropClick}
>
	{#if appState.activeModal === "export"}
		<div class="modal-box modal-box--tall" id="overlay-copy-configuration">
			<div class="modal-title">&gt; export</div>
			<textarea
				id="overlay-copy-configuration-textarea"
				class="field-area"
				bind:this={exportTextarea}
				readonly
				value={exportedJson}
				aria-label="Exported configuration JSON"
			></textarea>
			<div class="modal-actions">
				<button
					type="button"
					class="btn btn--success"
					onclick={handleCopyExport}
				>
					[ copy ]
				</button>
				<button
					type="button"
					class="btn btn--muted"
					onclick={handleDownloadExport}
				>
					[ download ]
				</button>
				<button
					type="button"
					id="overlay-copy-configuration-close-button"
					class="btn btn--muted modal-action--end"
					onclick={appState.closeModal}
				>
					[ close ]
				</button>
			</div>
		</div>
	{:else if appState.activeModal === "import"}
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			class="modal-box modal-box--tall"
			class:drag-over={isFileDragOver}
			id="overlay-allow-import-configuration"
			ondragover={handleImportDragOver}
			ondragleave={handleImportDragLeave}
			ondrop={handleImportDrop}
		>
			<div class="modal-title">&gt; import</div>
			<textarea
				id="overlay-allow-import-configuration-textarea"
				class="field-area"
				bind:this={importTextarea}
				bind:value={importText}
				placeholder="paste or drop configuration JSON here..."
				aria-label="Import configuration JSON"
			></textarea>
			<input
				type="file"
				accept=".json,application/json"
				hidden
				bind:this={importFileInput}
				onchange={handleImportFileChange}
			/>
			<div class="modal-actions">
				<button
					type="button"
					id="overlay-allow-import-configuration-accept-button"
					class="btn btn--success"
					onclick={handleApplyImport}
				>
					[ apply ]
				</button>
				<button
					type="button"
					class="btn btn--muted"
					onclick={handlePasteImport}
				>
					[ paste ]
				</button>
				<button
					type="button"
					class="btn btn--muted"
					onclick={() => importFileInput?.click()}
				>
					[ load file ]
				</button>
				<button
					type="button"
					id="overlay-allow-import-configuration-discard-button"
					class="btn btn--muted modal-action--end"
					onclick={appState.closeModal}
				>
					[ cancel ]
				</button>
			</div>
		</div>
	{:else if appState.activeModal === "reset"}
		<div class="modal-box" id="overlay-reset-configuration">
			<div class="modal-title">&gt; reset</div>
			<p class="modal-note">wipe all stored bookmarks from localStorage?</p>
			<div class="modal-actions">
				<button
					type="button"
					class="btn btn--danger"
					onclick={handleConfirmReset}
				>
					[ reset ]
				</button>
				<button
					type="button"
					class="btn btn--muted modal-action--end"
					onclick={appState.closeModal}
				>
					[ cancel ]
				</button>
			</div>
		</div>
	{:else if appState.activeModal === "settings"}
		<div class="modal-box" id="overlay-settings">
			<div class="modal-title">&gt; settings</div>
			<form class="settings-form" onsubmit={handleSaveSettings}>
				<div class="settings-kv">
					<label for="settings-username">username</label>
					<span class="settings-eq" aria-hidden="true">=</span>
					<input
						id="settings-username"
						class="field field--full"
						type="text"
						bind:value={settingsUsername}
						placeholder="user"
					/>
				</div>

				<div class="settings-kv">
					<label for="settings-search-engine">search</label>
					<span class="settings-eq" aria-hidden="true">=</span>
					<input
						id="settings-search-engine"
						class="field field--full"
						type="text"
						bind:value={settingsSearchEngine}
						placeholder="https://duckduckgo.com/?q="
					/>
				</div>

				<div class="settings-kv">
					<label for="settings-lat">location</label>
					<span class="settings-eq" aria-hidden="true">=</span>
					<div class="settings-coords">
						<input
							id="settings-lat"
							class="field field--full"
							type="text"
							inputmode="decimal"
							placeholder="lat"
							aria-label="Latitude (-90 to 90)"
							bind:value={settingsLat}
						/>
						<span class="settings-eq" aria-hidden="true">,</span>
						<input
							id="settings-lon"
							class="field field--full"
							type="text"
							inputmode="decimal"
							placeholder="lon"
							aria-label="Longitude (-180 to 180)"
							bind:value={settingsLon}
						/>
					</div>
				</div>

				<div class="settings-kv settings-kv--top">
					<label for="settings-title-frames">titles</label>
					<span class="settings-eq" aria-hidden="true">=</span>
					<textarea
						id="settings-title-frames"
						class="field-area field-area--compact"
						rows="3"
						placeholder="one frame per line"
						bind:value={settingsTitleFrames}
					></textarea>
				</div>

				<div class="modal-actions">
					<button type="submit" class="btn btn--success">[ save ]</button>
					<button
						type="button"
						class="btn btn--danger"
						class:btn--confirm={confirmResetSettings}
						onblur={() => (confirmResetSettings = false)}
						onclick={handleResetSettings}
					>
						{confirmResetSettings ? "[ reset? ]" : "[ reset ]"}
					</button>
					<button
						type="button"
						class="btn btn--muted modal-action--end"
						onclick={appState.closeModal}
					>
						[ cancel ]
					</button>
				</div>
			</form>
		</div>
	{/if}
</dialog>
