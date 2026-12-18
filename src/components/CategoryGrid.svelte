<script>
	import { appState } from "../lib/stores.svelte.js";
	import { parseValidHue } from "../lib/storage.js";

	let editingTarget = $state(null);
	let confirmDeleteCat = $state(null);
	let isInputFocused = $state(false);
	let dragPayload = $state(null);
	let dragOverKey = $state(null);
	let revealedCategories = $state({});

	function autoFocus(node) {
		node.focus();
	}

	const entries = $derived(Object.entries(appState.bookmarks));
	const normalizedQuery = $derived(
		String(appState.searchQuery ?? "").trim().toLowerCase()
	);

	$effect(() => {
		if (!appState.editMode) {
			editingTarget = null;
			confirmDeleteCat = null;
			clearDrag();
		}
	});

	$effect(() => {
		if (appState.configVersion > 0) {
			editingTarget = null;
			confirmDeleteCat = null;
			revealedCategories = {};
			clearDrag();
		}
	});

	function isCategoryMatched(catName) {
		return Boolean(normalizedQuery) && catName.toLowerCase().includes(normalizedQuery);
	}

	function isDimmed(bm, catName) {
		if (!normalizedQuery) return false;
		if (isCategoryMatched(catName)) return false;
		const nameMatch = bm.name.toLowerCase().includes(normalizedQuery);
		const urlMatch = bm.url.toLowerCase().includes(normalizedQuery);
		return !nameMatch && !urlMatch;
	}

	function revealCategory(catName) {
		revealedCategories = { ...revealedCategories, [catName]: true };
	}

	function hideCategory(catName) {
		const next = { ...revealedCategories };
		delete next[catName];
		revealedCategories = next;
	}

	function openEditBookmark(catName, index, bm) {
		confirmDeleteCat = null;
		if (
			editingTarget?.type === "bookmark" &&
			editingTarget.catName === catName &&
			editingTarget.index === index
		) {
			closeEditor();
			return;
		}
		editingTarget = {
			type: "bookmark",
			catName,
			index,
			name: bm.name,
			url: bm.url
		};
	}

	function openAddBookmark(catName) {
		confirmDeleteCat = null;
		if (editingTarget?.type === "add-bookmark" && editingTarget.catName === catName) {
			closeEditor();
			return;
		}
		editingTarget = {
			type: "add-bookmark",
			catName,
			name: "",
			url: ""
		};
	}

	function openAddCategory() {
		confirmDeleteCat = null;
		if (editingTarget?.type === "add-category") {
			closeEditor();
			return;
		}
		editingTarget = {
			type: "add-category",
			name: "",
			hue: "160",
			nsfw: false
		};
	}

	function closeEditor() {
		editingTarget = null;
	}

	function handleEditorKeydown(event) {
		if (event.key === "Escape") {
			event.stopPropagation();
			closeEditor();
		}
	}

	function handleInlineCategoryNameInput(event) {
		const input = event.currentTarget;
		input.size = Math.max(input.value.length, 1);
	}

	function handleInlineCategoryNameKeydown(catName, event) {
		if (event.isComposing) return;
		if (event.key === "Enter") {
			event.preventDefault();
			event.currentTarget.blur();
		} else if (event.key === "Escape") {
			event.preventDefault();
			event.stopPropagation();
			event.currentTarget.value = catName;
			event.currentTarget.size = Math.max(catName.length, 1);
			event.currentTarget.blur();
		}
	}

	function handleInlineCategoryNameCommit(catName, event) {
		const input = event.currentTarget;
		const trimmed = input.value.trim();
		if (trimmed === catName) {
			input.value = catName;
			input.size = Math.max(catName.length, 1);
			return;
		}
		if (appState.updateCategory(catName, { name: trimmed })) {
			if (editingTarget?.catName === catName) {
				editingTarget = { ...editingTarget, catName: trimmed };
			}
			if (confirmDeleteCat === catName) {
				confirmDeleteCat = trimmed;
			}
		} else {
			input.value = catName;
			input.size = Math.max(catName.length, 1);
		}
	}

	function handleInlineCategoryHueInput(catName, event) {
		const hue = parseValidHue(event.currentTarget.value);
		if (hue !== null) {
			appState.updateCategory(catName, { hue });
		}
	}

	function handleInlineCategoryHueCommit(catName, oldHue, event) {
		const hue = parseValidHue(event.currentTarget.value);
		if (hue === null || !appState.updateCategory(catName, { hue })) {
			event.currentTarget.value = String(oldHue);
		}
	}

	function handleDeleteCategoryClick(catName, bookmarkCount) {
		if (bookmarkCount > 0 && confirmDeleteCat !== catName) {
			confirmDeleteCat = catName;
			return;
		}
		confirmDeleteCat = null;
		if (appState.deleteCategory(catName)) {
			if (editingTarget?.catName === catName) {
				closeEditor();
			}
		}
	}

	function handleSaveBookmark(event) {
		event.preventDefault();
		if (editingTarget?.type !== "bookmark") return;
		const ok = appState.updateBookmark(
			editingTarget.catName,
			editingTarget.index,
			{ name: editingTarget.name, url: editingTarget.url }
		);
		if (ok) closeEditor();
	}

	function handleShiftBookmark(delta) {
		if (editingTarget?.type !== "bookmark") return;
		const cat = appState.bookmarks[editingTarget.catName];
		if (!cat) return;
		const targetIndex = editingTarget.index + delta;
		if (targetIndex < 0 || targetIndex >= cat.bookmarks.length) return;
		if (appState.moveBookmark(editingTarget.catName, editingTarget.index, editingTarget.catName, targetIndex)) {
			editingTarget = { ...editingTarget, index: targetIndex };
		}
	}

	function handleDeleteBookmark() {
		if (editingTarget?.type !== "bookmark") return;
		if (appState.deleteBookmark(editingTarget.catName, editingTarget.index)) {
			closeEditor();
		}
	}

	function handleAddBookmark(event) {
		event.preventDefault();
		if (editingTarget?.type !== "add-bookmark") return;
		if (
			appState.addBookmark(
				editingTarget.catName,
				editingTarget.name,
				editingTarget.url
			)
		) {
			closeEditor();
		}
	}

	function handleAddCategory(event) {
		event.preventDefault();
		if (editingTarget?.type !== "add-category") return;
		if (
			appState.addCategory(
				editingTarget.name,
				editingTarget.hue,
				editingTarget.nsfw
			)
		) {
			closeEditor();
		}
	}

	function clearDrag() {
		dragPayload = null;
		dragOverKey = null;
	}

	function onCategoryDragStart(catName, event) {
		dragPayload = { type: "category", catName };
		if (event.dataTransfer) {
			event.dataTransfer.effectAllowed = "move";
			event.dataTransfer.setData("text/plain", `cat:${catName}`);
		}
	}

	function onBookmarkDragStart(catName, index, event) {
		event.stopPropagation();
		dragPayload = { type: "bookmark", catName, index };
		if (event.dataTransfer) {
			event.dataTransfer.effectAllowed = "move";
			event.dataTransfer.setData("text/plain", `bm:${catName}:${index}`);
		}
	}

	function onCategoryDragOver(catName, event) {
		if (!dragPayload) return;
		event.preventDefault();
		if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
		dragOverKey = `cat:${catName}`;
	}

	function onCategoryDragLeave(catName, event) {
		if (!event.currentTarget.contains(event.relatedTarget) && dragOverKey === `cat:${catName}`) {
			dragOverKey = null;
		}
	}

	function onCategoryDrop(catName, event) {
		if (!dragPayload) return;
		event.preventDefault();
		if (dragPayload.type === "category" && dragPayload.catName !== catName) {
			appState.reorderCategory(dragPayload.catName, catName);
		} else if (dragPayload.type === "bookmark") {
			appState.moveBookmark(dragPayload.catName, dragPayload.index, catName);
		}
		clearDrag();
	}

	function onBookmarkDragOver(catName, index, event) {
		if (dragPayload?.type !== "bookmark") return;
		event.preventDefault();
		event.stopPropagation();
		if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
		dragOverKey = `bm:${catName}:${index}`;
	}

	function onBookmarkDragLeave(catName, index, event) {
		if (!event.currentTarget.contains(event.relatedTarget) && dragOverKey === `bm:${catName}:${index}`) {
			dragOverKey = null;
		}
	}

	function onBookmarkDrop(catName, index, event) {
		if (dragPayload?.type !== "bookmark") return;
		event.preventDefault();
		event.stopPropagation();
		appState.moveBookmark(dragPayload.catName, dragPayload.index, catName, index);
		clearDrag();
	}
</script>

{#if appState.editMode}
	{#each entries as [catName, cat], catIndex (catName)}
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			class="category"
			class:dragging={dragPayload?.type === "category" &&
				dragPayload.catName === catName}
			class:drag-over={dragOverKey === `cat:${catName}`}
			style="--accent-color: hsl({cat.hue}, 100%, 85%)"
			draggable={!editingTarget && !isInputFocused}
			onfocusin={(e) => {
				if (e.target?.tagName === "INPUT" || e.target?.tagName === "TEXTAREA") {
					isInputFocused = true;
				}
			}}
			onfocusout={(e) => {
				if (!e.currentTarget.contains(e.relatedTarget)) {
					isInputFocused = false;
				}
			}}
			ondragstart={(e) => onCategoryDragStart(catName, e)}
			ondragend={clearDrag}
			ondragover={(e) => onCategoryDragOver(catName, e)}
			ondragleave={(e) => onCategoryDragLeave(catName, e)}
			ondrop={(e) => onCategoryDrop(catName, e)}
		>
			<div class="category-label"><svg class="drag-dots" viewBox="0 0 8 10" fill="currentColor" aria-hidden="true"><rect x="1" y="0" width="2" height="2" /><rect x="5" y="0" width="2" height="2" /><rect x="1" y="4" width="2" height="2" /><rect x="5" y="4" width="2" height="2" /><rect x="1" y="8" width="2" height="2" /><rect x="5" y="8" width="2" height="2" /></svg> let</div>
			<div class="category-body">
				<span class="category-prefix"><input
						type="text"
						class="inline-input inline-input--auto"
						size={Math.max(catName.length, 1)}
						value={catName}
						aria-label="Category name for {catName}"
						oninput={handleInlineCategoryNameInput}
						onkeydown={(e) => handleInlineCategoryNameKeydown(catName, e)}
						onchange={(e) => handleInlineCategoryNameCommit(catName, e)}
					/><input
						type="text"
						inputmode="numeric"
						class="inline-input inline-input--hue"
						value={cat.hue}
						aria-label="Hue for {catName}"
						oninput={(e) => handleInlineCategoryHueInput(catName, e)}
						onchange={(e) => handleInlineCategoryHueCommit(catName, cat.hue, e)}
					/><button
						type="button"
						class="inline-btn"
						disabled={catIndex === 0}
						aria-label="Move category {catName} up"
						onclick={() => appState.moveCategoryByOffset(catName, -1)}
					>[^]</button><button
						type="button"
						class="inline-btn"
						disabled={catIndex === entries.length - 1}
						aria-label="Move category {catName} down"
						onclick={() => appState.moveCategoryByOffset(catName, 1)}
					>[v]</button><button
						type="button"
						class="inline-btn inline-btn--nsfw"
						aria-pressed={Boolean(cat.nsfw)}
						aria-label="Toggle NSFW for {catName}"
						onclick={() => appState.updateCategory(catName, { nsfw: !cat.nsfw })}
					>{cat.nsfw ? "[N*]" : "[n]"}</button><button
						type="button"
						class="inline-btn inline-btn--danger"
						class:inline-btn--confirm={confirmDeleteCat === catName}
						aria-label={confirmDeleteCat === catName
							? `Confirm delete category ${catName}`
							: `Delete category ${catName}`}
						onblur={() => {
							if (confirmDeleteCat === catName) confirmDeleteCat = null;
						}}
						onclick={() => handleDeleteCategoryClick(catName, cat.bookmarks.length)}
					>{confirmDeleteCat === catName ? "[x?]" : "[x]"}</button><span>=</span><span class="bracket">[</span></span>
				<div class="links">
					{#each cat.bookmarks as bm, bmIndex (`${bmIndex}-${bm.url}`)}
						<button
							type="button"
							class="edit-bookmark-btn"
							draggable={!editingTarget}
							class:dragging={dragPayload?.type === "bookmark" &&
								dragPayload.catName === catName &&
								dragPayload.index === bmIndex}
							class:drag-over={dragOverKey === `bm:${catName}:${bmIndex}`}
							onclick={() => openEditBookmark(catName, bmIndex, bm)}
							ondragstart={(e) => onBookmarkDragStart(catName, bmIndex, e)}
							ondragend={clearDrag}
							ondragover={(e) => onBookmarkDragOver(catName, bmIndex, e)}
							ondragleave={(e) => onBookmarkDragLeave(catName, bmIndex, e)}
							ondrop={(e) => onBookmarkDrop(catName, bmIndex, e)}
						>{bm.name}</button>
					{/each}
					<span class="links-tail">
						<button
							type="button"
							class="inline-btn"
							aria-label="Add link to {catName}"
							onclick={() => openAddBookmark(catName)}
						>+</button>
						<span class="bracket">]</span>
					</span>
				</div>

				{#if editingTarget?.catName === catName}
					{#if editingTarget.type === "bookmark"}
						<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
						<form
							class="inline-editor"
							onsubmit={handleSaveBookmark}
							onkeydown={handleEditorKeydown}
						>
							<input
								type="text"
								class="inline-input inline-input--name"
								bind:value={editingTarget.name}
								placeholder="name"
								aria-label="Bookmark name"
								use:autoFocus
							/>
							<input
								type="text"
								class="inline-input inline-input--url"
								bind:value={editingTarget.url}
								placeholder="url"
								aria-label="Bookmark URL"
							/>
							<button
								type="button"
								class="inline-btn"
								disabled={editingTarget.index === 0}
								aria-label="Move bookmark left"
								onclick={() => handleShiftBookmark(-1)}
							>[&lt;]</button>
							<button
								type="button"
								class="inline-btn"
								disabled={editingTarget.index >= cat.bookmarks.length - 1}
								aria-label="Move bookmark right"
								onclick={() => handleShiftBookmark(1)}
							>[&gt;]</button>
							<button type="submit" class="inline-btn">[save]</button>
							<button
								type="button"
								class="inline-btn inline-btn--danger"
								onclick={handleDeleteBookmark}
							>
								[del]
							</button>
							<button type="button" class="inline-btn" onclick={closeEditor}>
								[esc]
							</button>
						</form>
					{:else if editingTarget.type === "add-bookmark"}
						<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
						<form
							class="inline-editor"
							onsubmit={handleAddBookmark}
							onkeydown={handleEditorKeydown}
						>
							<input
								type="text"
								class="inline-input inline-input--name"
								bind:value={editingTarget.name}
								placeholder="name"
								aria-label="New bookmark name"
								use:autoFocus
							/>
							<input
								type="text"
								class="inline-input inline-input--url"
								bind:value={editingTarget.url}
								placeholder="https://..."
								aria-label="New bookmark URL"
							/>
							<button type="submit" class="inline-btn">[add]</button>
							<button type="button" class="inline-btn" onclick={closeEditor}>
								[esc]
							</button>
						</form>
					{/if}
				{/if}
			</div>
		</div>
	{/each}

	<div class="category" style="--accent-color: hsl(160, 100%, 85%)">
		<div class="category-label"><span class="lead-glyph">&gt;</span> let</div>
		<div class="category-body">
			<div class="links">
				<button
					type="button"
					class="inline-btn"
					aria-label="Add category"
					onclick={openAddCategory}
				>
					+
				</button>
			</div>

			{#if editingTarget?.type === "add-category"}
				<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
				<form
					class="inline-editor"
					onsubmit={handleAddCategory}
					onkeydown={handleEditorKeydown}
				>
					<input
						type="text"
						class="inline-input inline-input--name"
						bind:value={editingTarget.name}
						placeholder="name"
						aria-label="New category name"
						use:autoFocus
					/>
					<input
						type="text"
						inputmode="numeric"
						class="inline-input inline-input--hue"
						bind:value={editingTarget.hue}
						placeholder="160"
						aria-label="New category hue"
					/>
					<button
						type="button"
						class="inline-btn inline-btn--nsfw"
						aria-pressed={editingTarget.nsfw}
						aria-label="Toggle NSFW"
						onclick={() => (editingTarget.nsfw = !editingTarget.nsfw)}
					>
						{editingTarget.nsfw ? "[N*]" : "[n]"}
					</button>
					<button type="submit" class="inline-btn">[add]</button>
					<button type="button" class="inline-btn" onclick={closeEditor}>
						[esc]
					</button>
				</form>
			{/if}
		</div>
	</div>
{:else if entries.length === 0}
	<div class="category" style="--accent-color: hsl(160, 100%, 85%)">
		<div class="category-label"><span class="lead-glyph">&gt;</span> let</div>
		<div class="category-body">
			<span class="category-prefix"><span class="category-name">configure?</span><span>=</span><span class="bracket">[</span></span>
			<div class="links">
				<button type="button" onclick={() => appState.toggleEditMode(true)}>add</button>
				<button type="button" onclick={() => appState.openModal("import")}>import</button>
				<span class="bracket">]</span>
			</div>
		</div>
	</div>
{:else}
	{#each entries as [catName, cat] (catName)}
		{@const isCensored = Boolean(cat.nsfw) && !revealedCategories[catName]}
		<div class="category" style="--accent-color: hsl({cat.hue}, 100%, 85%)">
			<div class="category-label"><span class="lead-glyph">&gt;</span> let</div>
			<div
				class="category-body"
				class:nsfw-censored={isCensored}
			>
				{#if isCensored}
					<button
						type="button"
						class="nsfw-cover"
						aria-label="Reveal hidden category"
						onclick={() => revealCategory(catName)}
					>
						spoiler
					</button>
				{/if}
				<span class="category-prefix"><span class="category-name" class:category-name--matched={isCategoryMatched(catName)}>{catName}</span><span>=</span><span class="bracket">[</span></span>
				<div class="links">
					{#if cat.bookmarks.length === 0}
						<span class="links-tail">
							<span class="bracket">]</span>
							{#if cat.nsfw && revealedCategories[catName]}
								<button
									type="button"
									class="inline-btn nsfw-hide-btn"
									aria-label="Hide category {catName}"
									onclick={() => hideCategory(catName)}
								>[hide]</button>
							{/if}
						</span>
					{:else}
						{#each cat.bookmarks.slice(0, -1) as bm, bmIndex (`${bmIndex}-${bm.url}`)}
							<a
								href={bm.url}
								rel="noopener noreferrer"
								class:dimmed={isDimmed(bm, catName)}
							>{bm.name}</a>
						{/each}
						{@const lastBm = cat.bookmarks[cat.bookmarks.length - 1]}
						<span class="links-tail">
							<a
								href={lastBm.url}
								rel="noopener noreferrer"
								class:dimmed={isDimmed(lastBm, catName)}
							>{lastBm.name}</a>
							<span class="bracket">]</span>
							{#if cat.nsfw && revealedCategories[catName]}
								<button
									type="button"
									class="inline-btn nsfw-hide-btn"
									aria-label="Hide category {catName}"
									onclick={() => hideCategory(catName)}
								>[hide]</button>
							{/if}
						</span>
					{/if}
				</div>
			</div>
		</div>
	{/each}
{/if}
