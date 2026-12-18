import {
	SETTINGS_STORAGE_KEY,
	clearSettingsOverrides,
	getInitialSettings,
	getSettings,
	parseLocation,
	saveSettingsOverrides
} from "./settings.js";
import {
	BOOKMARKS_STORAGE_KEY,
	FORBIDDEN_CATEGORY_KEYS,
	clearStoredBookmarks,
	loadStoredBookmarksWithStatus,
	normalizeCategoryName,
	parseValidHue,
	saveStoredBookmarks,
	validateBookmarksConfigDetailed
} from "./storage.js";
import { validateUrl } from "./validateUrl.js";

const MAX_TOASTS = 4;
const toastTimers = new Map();
let nextToastId = 1;

const persistBookmarks = (bookmarks) => {
	if (Object.keys(bookmarks).length === 0) {
		return clearStoredBookmarks();
	}
	return saveStoredBookmarks(bookmarks);
};

const initialBookmarksState = loadStoredBookmarksWithStatus();

class AppState {
	bookmarks = $state(initialBookmarksState.bookmarks);
	settings = $state(getInitialSettings());
	editMode = $state(false);
	activeModal = $state(null);
	toasts = $state([]);
	searchQuery = $state("");
	configVersion = $state(0);
	startupWarning = initialBookmarksState.warning;
	editSnapshot = null;

	setSearchQuery = (query) => {
		this.searchQuery = typeof query === "string" ? query : "";
	};

	consumeStartupWarning = () => {
		const warning = this.startupWarning;
		this.startupWarning = null;
		if (warning) {
			this.spawnToast(40, warning, 8);
		}
	};

	initSettings = async () => {
		this.settings = await getSettings();
		return this.settings;
	};

	syncFromStorageEvent = async (event) => {
		if (!event || !event.key) return;

		if (event.key === BOOKMARKS_STORAGE_KEY) {
			if (this.editMode && this.hasUnsavedEditChanges()) {
				this.spawnToast(40, "bookmarks changed in another tab");
				return;
			}
			const loaded = loadStoredBookmarksWithStatus();
			this.bookmarks = loaded.bookmarks;
			if (this.editMode) {
				this.editSnapshot = JSON.parse(JSON.stringify(loaded.bookmarks));
			}
			this.configVersion++;
			if (loaded.warning) {
				this.spawnToast(40, loaded.warning, 8);
			}
		} else if (event.key === SETTINGS_STORAGE_KEY) {
			this.settings = await getSettings();
		}
	};

	updateSettings = (updates = {}) => {
		const next = {};

		if (updates.username !== undefined) {
			const username = typeof updates.username === "string" ? updates.username.trim() : "";
			if (!username) {
				this.spawnToast(0, "username required");
				return false;
			}
			next.username = username;
		}

		if (updates.searchEngine !== undefined) {
			const cleanEngine = validateUrl(updates.searchEngine);
			if (!cleanEngine) {
				this.spawnToast(0, "valid search engine URL required");
				return false;
			}
			next.searchEngine = cleanEngine;
		}

		if (updates.location !== undefined) {
			const parsed = parseLocation(updates.location);
			if (!parsed.ok) {
				this.spawnToast(0, parsed.error);
				return false;
			}
			next.location = parsed.value;
		}

		if (updates.dynamicTitleFrames !== undefined) {
			const frames = Array.isArray(updates.dynamicTitleFrames)
				? updates.dynamicTitleFrames.map((f) => (typeof f === "string" ? f.trim() : "")).filter(Boolean)
				: [];
			if (frames.length === 0) {
				this.spawnToast(0, "at least one title frame required");
				return false;
			}
			next.dynamicTitleFrames = frames;
		}

		if (!saveSettingsOverrides(next)) {
			this.spawnToast(0, "failed to save settings");
			return false;
		}

		this.settings = { ...this.settings, ...next };
		this.spawnToast(100, "settings saved");
		return true;
	};

	resetSettings = async () => {
		if (!clearSettingsOverrides()) {
			this.spawnToast(0, "failed to reset settings");
			return false;
		}

		this.settings = await getSettings({ forceRefresh: true });
		this.spawnToast(100, "settings reset to defaults");
		return true;
	};

	spawnToast = (hue, message, seconds = 5) => {
		const parsedHue = parseValidHue(hue);
		const safeHue = parsedHue ?? 160;
		const id = nextToastId++;
		const duration = Math.max(0, Number(seconds) || 0);

		const nextToasts = [...this.toasts, { id, hue: safeHue, message: String(message ?? "") }];
		while (nextToasts.length > MAX_TOASTS) {
			const evicted = nextToasts.shift();
			if (evicted) {
				const oldTimer = toastTimers.get(evicted.id);
				if (oldTimer !== undefined) {
					clearTimeout(oldTimer);
					toastTimers.delete(evicted.id);
				}
			}
		}
		this.toasts = nextToasts;

		if (duration > 0) {
			const timer = setTimeout(() => {
				this.dismissToast(id);
			}, duration * 1000);
			toastTimers.set(id, timer);
		}

		return id;
	};

	dismissToast = (id) => {
		const timer = toastTimers.get(id);
		if (timer !== undefined) {
			clearTimeout(timer);
			toastTimers.delete(id);
		}
		this.toasts = this.toasts.filter((toast) => toast.id !== id);
	};

	hasUnsavedEditChanges = () => {
		if (!this.editMode || !this.editSnapshot) return false;
		return JSON.stringify(this.bookmarks) !== JSON.stringify(this.editSnapshot);
	};

	toggleEditMode = (force) => {
		const nextMode = typeof force === "boolean" ? force : !this.editMode;
		if (nextMode === this.editMode) return;

		if (nextMode) {
			this.editSnapshot = JSON.parse(JSON.stringify(this.bookmarks));
			this.searchQuery = "";
		} else {
			if (!persistBookmarks(this.bookmarks)) {
				this.spawnToast(0, "failed to save configuration");
				return;
			}
			this.editSnapshot = null;
		}
		this.editMode = nextMode;
	};

	discardEditMode = () => {
		if (!this.editMode && !this.editSnapshot) return false;

		if (this.editSnapshot) {
			this.bookmarks = this.editSnapshot;
		}
		this.editMode = false;
		this.editSnapshot = null;
		this.configVersion++;
		this.spawnToast(100, "discarded");
		return true;
	};

	openModal = (name) => {
		if (name === "export" || name === "import" || name === "reset" || name === "settings" || name === null) {
			this.activeModal = name;
		}
	};

	closeModal = () => {
		this.activeModal = null;
	};

	addCategory = (name, hue = 160, nsfw = false) => {
		const rawTrimmed = typeof name === "string" ? name.trim() : "";
		if (!rawTrimmed) {
			this.spawnToast(0, "category name required");
			return false;
		}
		if (FORBIDDEN_CATEGORY_KEYS.has(rawTrimmed)) {
			this.spawnToast(0, `forbidden category name "${rawTrimmed}"`);
			return false;
		}
		const trimmed = normalizeCategoryName(rawTrimmed);
		if (!trimmed) {
			this.spawnToast(0, "category name required");
			return false;
		}
		if (Object.hasOwn(this.bookmarks, trimmed)) {
			this.spawnToast(0, "category already exists");
			return false;
		}

		const validHue = parseValidHue(hue);
		if (validHue === null) {
			this.spawnToast(0, "hue must be 0-360");
			return false;
		}

		const next = {
			...this.bookmarks,
			[trimmed]: {
				hue: validHue,
				nsfw: Boolean(nsfw),
				bookmarks: []
			}
		};

		if (!this.editMode && !persistBookmarks(next)) {
			this.spawnToast(0, "failed to save category");
			return false;
		}

		this.bookmarks = next;
		this.spawnToast(100, `added "${trimmed}"`);
		return true;
	};

	updateCategory = (oldName, updates = {}) => {
		if (!Object.hasOwn(this.bookmarks, oldName)) return false;

		const current = this.bookmarks[oldName];
		let nextName = oldName;
		if (updates.name !== undefined) {
			const rawTrimmed = typeof updates.name === "string" ? updates.name.trim() : "";
			if (!rawTrimmed) {
				this.spawnToast(0, "category name required");
				return false;
			}
			if (FORBIDDEN_CATEGORY_KEYS.has(rawTrimmed)) {
				this.spawnToast(0, `forbidden category name "${rawTrimmed}"`);
				return false;
			}
			nextName = rawTrimmed;
		}

		if (nextName !== oldName && Object.hasOwn(this.bookmarks, nextName)) {
			this.spawnToast(0, "category already exists");
			return false;
		}

		const nextHue = updates.hue !== undefined ? parseValidHue(updates.hue) : current.hue;
		if (nextHue === null) {
			this.spawnToast(0, "hue must be 0-360");
			return false;
		}

		const nextNsfw = updates.nsfw !== undefined ? Boolean(updates.nsfw) : Boolean(current.nsfw);

		const next = {};
		for (const [key, value] of Object.entries(this.bookmarks)) {
			const targetKey = key === oldName ? nextName : key;
			const targetValue = key === oldName
				? {
						hue: nextHue,
						nsfw: nextNsfw,
						bookmarks: value.bookmarks
					}
				: value;

			Object.defineProperty(next, targetKey, {
				value: targetValue,
				enumerable: true,
				writable: true,
				configurable: true
			});
		}

		if (!this.editMode && !persistBookmarks(next)) {
			this.spawnToast(0, "failed to update category");
			return false;
		}

		this.bookmarks = next;
		return true;
	};

	deleteCategory = (name) => {
		if (!Object.hasOwn(this.bookmarks, name)) return false;

		const next = {};
		for (const [key, value] of Object.entries(this.bookmarks)) {
			if (key !== name) {
				Object.defineProperty(next, key, {
					value,
					enumerable: true,
					writable: true,
					configurable: true
				});
			}
		}

		if (!this.editMode && !persistBookmarks(next)) {
			this.spawnToast(0, "failed to delete category");
			return false;
		}

		this.bookmarks = next;
		this.spawnToast(100, `deleted "${name}"`);
		return true;
	};

	reorderCategory = (fromName, toName) => {
		if (!fromName || !toName || fromName === toName) return false;
		const entries = Object.entries(this.bookmarks);
		const fromIndex = entries.findIndex(([key]) => key === fromName);
		const toIndex = entries.findIndex(([key]) => key === toName);
		if (fromIndex === -1 || toIndex === -1) return false;

		const [moved] = entries.splice(fromIndex, 1);
		entries.splice(toIndex, 0, moved);
		const next = Object.fromEntries(entries);

		if (!this.editMode && !persistBookmarks(next)) return false;

		this.bookmarks = next;
		return true;
	};

	moveCategoryByOffset = (name, delta) => {
		const entries = Object.entries(this.bookmarks);
		const fromIndex = entries.findIndex(([key]) => key === name);
		if (fromIndex === -1) return false;
		const toIndex = fromIndex + delta;
		if (toIndex < 0 || toIndex >= entries.length) return false;
		return this.reorderCategory(name, entries[toIndex][0]);
	};

	moveBookmark = (fromCat, fromIndex, toCat, toIndex) => {
		if (!Object.hasOwn(this.bookmarks, fromCat) || !Object.hasOwn(this.bookmarks, toCat)) return false;
		const fromCategory = this.bookmarks[fromCat];
		if (!Number.isInteger(fromIndex) || fromIndex < 0 || fromIndex >= fromCategory.bookmarks.length) return false;

		if (fromCat === toCat) {
			const list = [...fromCategory.bookmarks];
			const rawTarget = toIndex === undefined || toIndex === null ? list.length - 1 : Number(toIndex);
			if (!Number.isInteger(rawTarget)) return false;
			const targetIndex = Math.max(0, Math.min(list.length - 1, rawTarget));
			if (fromIndex === targetIndex) return false;

			const [moved] = list.splice(fromIndex, 1);
			list.splice(targetIndex, 0, moved);

			const next = {
				...this.bookmarks,
				[fromCat]: { ...fromCategory, bookmarks: list }
			};
			if (!this.editMode && !persistBookmarks(next)) return false;

			this.bookmarks = next;
			return true;
		}

		const toCategory = this.bookmarks[toCat];
		const nextFrom = fromCategory.bookmarks.filter((_, i) => i !== fromIndex);
		const nextTo = [...toCategory.bookmarks];
		const rawTarget = toIndex === undefined || toIndex === null ? nextTo.length : Number(toIndex);
		if (!Number.isInteger(rawTarget)) return false;
		const targetIndex = Math.max(0, Math.min(nextTo.length, rawTarget));

		nextTo.splice(targetIndex, 0, fromCategory.bookmarks[fromIndex]);

		const next = {
			...this.bookmarks,
			[fromCat]: { ...fromCategory, bookmarks: nextFrom },
			[toCat]: { ...toCategory, bookmarks: nextTo }
		};
		if (!this.editMode && !persistBookmarks(next)) return false;

		this.bookmarks = next;
		return true;
	};

	addBookmark = (catName, name, url) => {
		if (!Object.hasOwn(this.bookmarks, catName)) return false;

		const trimmedName = typeof name === "string" ? name.trim() : "";
		const cleanUrl = validateUrl(url);
		if (!trimmedName || !cleanUrl) {
			this.spawnToast(0, "valid bookmark name and url required");
			return false;
		}

		const category = this.bookmarks[catName];
		const next = {
			...this.bookmarks,
			[catName]: {
				...category,
				bookmarks: [...category.bookmarks, { name: trimmedName, url: cleanUrl }]
			}
		};

		if (!this.editMode && !persistBookmarks(next)) {
			this.spawnToast(0, "failed to save bookmark");
			return false;
		}

		this.bookmarks = next;
		return true;
	};

	updateBookmark = (catName, index, updates = {}) => {
		if (!Object.hasOwn(this.bookmarks, catName)) return false;
		const category = this.bookmarks[catName];
		if (!Number.isInteger(index) || index < 0 || index >= category.bookmarks.length) return false;

		const current = category.bookmarks[index];
		const nextName = updates.name !== undefined
			? (typeof updates.name === "string" ? updates.name.trim() : "")
			: current.name;
		const nextUrl = updates.url !== undefined ? validateUrl(updates.url) : current.url;

		if (!nextName || !nextUrl) {
			this.spawnToast(0, "valid bookmark name and url required");
			return false;
		}

		const nextBookmarks = category.bookmarks.map((bm, i) => (
			i === index ? { name: nextName, url: nextUrl } : bm
		));

		const next = {
			...this.bookmarks,
			[catName]: {
				...category,
				bookmarks: nextBookmarks
			}
		};

		if (!this.editMode && !persistBookmarks(next)) {
			this.spawnToast(0, "failed to update bookmark");
			return false;
		}

		this.bookmarks = next;
		return true;
	};

	deleteBookmark = (catName, index) => {
		if (!Object.hasOwn(this.bookmarks, catName)) return false;
		const category = this.bookmarks[catName];
		if (!Number.isInteger(index) || index < 0 || index >= category.bookmarks.length) return false;

		const next = {
			...this.bookmarks,
			[catName]: {
				...category,
				bookmarks: category.bookmarks.filter((_, i) => i !== index)
			}
		};

		if (!this.editMode && !persistBookmarks(next)) {
			this.spawnToast(0, "failed to delete bookmark");
			return false;
		}

		this.bookmarks = next;
		return true;
	};

	importBookmarks = (rawJson) => {
		let parsed = rawJson;
		if (typeof rawJson === "string") {
			try {
				parsed = JSON.parse(rawJson);
			} catch {
				this.spawnToast(0, "invalid JSON syntax");
				return false;
			}
		}

		const validation = validateBookmarksConfigDetailed(parsed);
		if (!validation.ok) {
			this.spawnToast(0, validation.error || "invalid configuration JSON");
			return false;
		}

		if (!persistBookmarks(validation.config)) {
			this.spawnToast(0, "failed to save configuration");
			return false;
		}

		this.bookmarks = validation.config;
		this.editMode = false;
		this.editSnapshot = null;
		this.configVersion++;
		this.spawnToast(100, "configuration applied");
		return true;
	};

	resetBookmarks = () => {
		if (!clearStoredBookmarks()) {
			this.spawnToast(0, "failed to reset configuration");
			return false;
		}

		this.bookmarks = {};
		this.editMode = false;
		this.editSnapshot = null;
		this.configVersion++;
		this.spawnToast(100, "configuration reset");
		return true;
	};

	exportBookmarksJson = () => JSON.stringify(this.bookmarks, null, 4);
}

export const appState = new AppState();
