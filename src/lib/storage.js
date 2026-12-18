import { validateUrl } from "./validateUrl.js";
import { validateSettingsDetailed } from "./settings.js";

export const BOOKMARKS_STORAGE_KEY = "nerdpage-bookmarks";
export const BOOKMARKS_BACKUP_KEY = "nerdpage-bookmarks-backup";

export const FORBIDDEN_CATEGORY_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const INTEGER_REGEX = /^-?\d+$/;

const isPlainObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

const looksLikeLegacyCategory = (value) =>
	isPlainObject(value) && Array.isArray(value.bookmarks) && parseValidHue(value.hue) !== null;

/**
 * Checks whether a trimmed category name is safe and non-empty.
 * @param {unknown} rawName
 * @returns {string | null}
 */
export const normalizeCategoryName = (rawName) => {
	if (typeof rawName !== "string") return null;
	const trimmed = rawName.trim();
	if (!trimmed || FORBIDDEN_CATEGORY_KEYS.has(trimmed)) return null;
	return trimmed;
};

/**
 * Validates and normalizes a hue value (integer 0..360).
 * Rejects empty strings, null, undefined, floats, and out-of-range numbers.
 * @param {unknown} rawHue
 * @returns {number | null}
 */
export const parseValidHue = (rawHue) => {
	if (typeof rawHue !== "number" && typeof rawHue !== "string") return null;
	const trimmed = String(rawHue).trim();
	if (!INTEGER_REGEX.test(trimmed)) return null;

	const hue = Number(trimmed);
	return Number.isInteger(hue) && hue >= 0 && hue <= 360 ? hue : null;
};

/**
 * Validates a parsed bookmarks configuration object and returns detailed diagnostics.
 * Category schema: { hue: number (0..360 integer), nsfw?: boolean, bookmarks: [{ name, url }] }.
 * Empty `{}` is valid (supports empty export/import round-trip).
 * @param {unknown} config
 * @returns {{ ok: true, config: Record<string, { hue: number, nsfw: boolean, bookmarks: Array<{ name: string, url: string }> }>, error: null } | { ok: false, config: null, error: string }}
 */
export const validateBookmarksConfigDetailed = (config) => {
	if (!isPlainObject(config)) {
		return { ok: false, config: null, error: "bookmarks must be a JSON object" };
	}

	const validConfig = {};

	for (const [rawCategory, content] of Object.entries(config)) {
		const trimmed = typeof rawCategory === "string" ? rawCategory.trim() : "";
		if (!trimmed) {
			return { ok: false, config: null, error: "category name cannot be empty" };
		}
		if (FORBIDDEN_CATEGORY_KEYS.has(trimmed)) {
			return { ok: false, config: null, error: `forbidden category name "${trimmed}"` };
		}
		if (Object.hasOwn(validConfig, trimmed)) {
			return { ok: false, config: null, error: `duplicate category "${trimmed}"` };
		}

		if (!isPlainObject(content) || !Array.isArray(content.bookmarks)) {
			return { ok: false, config: null, error: `category "${trimmed}": bookmarks must be an array` };
		}

		const hue = parseValidHue(content.hue);
		if (hue === null) {
			return { ok: false, config: null, error: `category "${trimmed}": hue must be integer 0-360` };
		}

		if (content.nsfw !== undefined && typeof content.nsfw !== "boolean") {
			return { ok: false, config: null, error: `category "${trimmed}": nsfw must be boolean` };
		}

		const validatedBookmarks = [];
		for (let i = 0; i < content.bookmarks.length; i++) {
			const bm = content.bookmarks[i];
			if (!isPlainObject(bm) || typeof bm.name !== "string") {
				return { ok: false, config: null, error: `category "${trimmed}" #${i + 1}: invalid bookmark entry` };
			}

			const name = bm.name.trim();
			const cleanUrl = validateUrl(bm.url);
			if (!name || !cleanUrl) {
				return { ok: false, config: null, error: `category "${trimmed}" #${i + 1}: invalid name or URL` };
			}

			validatedBookmarks.push({ name, url: cleanUrl });
		}

		Object.defineProperty(validConfig, trimmed, {
			value: {
				hue,
				nsfw: Boolean(content.nsfw),
				bookmarks: validatedBookmarks
			},
			enumerable: true,
			writable: true,
			configurable: true
		});
	}

	return { ok: true, config: validConfig, error: null };
};

/**
 * Validates a parsed bookmarks configuration object.
 * @param {unknown} config
 * @returns {Record<string, { hue: number, nsfw: boolean, bookmarks: Array<{ name: string, url: string }> }> | null}
 */
export const validateBookmarksConfig = (config) => {
	const result = validateBookmarksConfigDetailed(config);
	return result.ok ? result.config : null;
};

/**
 * Parses either a full configuration bundle (`{ settings?, bookmarks? }`)
 * or a legacy bookmarks-only dictionary (`{ [catName]: { hue, nsfw?, bookmarks } }`).
 * @param {unknown} parsed
 * @returns {{
 *   ok: true,
 *   hasSettings: boolean,
 *   settings: Record<string, unknown> | null,
 *   hasBookmarks: boolean,
 *   bookmarks: Record<string, { hue: number, nsfw: boolean, bookmarks: Array<{ name: string, url: string }> }> | null,
 *   error: null
 * } | {
 *   ok: false,
 *   hasSettings: false,
 *   settings: null,
 *   hasBookmarks: false,
 *   bookmarks: null,
 *   error: string
 * }}
 */
export const parseImportConfiguration = (parsed) => {
	if (!isPlainObject(parsed)) {
		return {
			ok: false,
			hasSettings: false,
			settings: null,
			hasBookmarks: false,
			bookmarks: null,
			error: "configuration must be a JSON object"
		};
	}

	const keys = Object.keys(parsed);
	const isBundleEnvelope =
		keys.length > 0 &&
		keys.every((key) => key === "settings" || key === "bookmarks") &&
		!looksLikeLegacyCategory(parsed.settings) &&
		!looksLikeLegacyCategory(parsed.bookmarks);

	if (isBundleEnvelope) {
		let validatedSettings = null;
		let validatedBookmarks = null;
		const hasSettings = Object.hasOwn(parsed, "settings");
		const hasBookmarks = Object.hasOwn(parsed, "bookmarks");

		if (hasSettings) {
			const settingsCheck = validateSettingsDetailed(parsed.settings);
			if (!settingsCheck.ok) {
				return {
					ok: false,
					hasSettings: false,
					settings: null,
					hasBookmarks: false,
					bookmarks: null,
					error: `settings: ${settingsCheck.error}`
				};
			}
			validatedSettings = settingsCheck.settings;
		}

		if (hasBookmarks) {
			const bookmarksCheck = validateBookmarksConfigDetailed(parsed.bookmarks);
			if (!bookmarksCheck.ok) {
				return {
					ok: false,
					hasSettings: false,
					settings: null,
					hasBookmarks: false,
					bookmarks: null,
					error: bookmarksCheck.error
				};
			}
			validatedBookmarks = bookmarksCheck.config;
		}

		return {
			ok: true,
			hasSettings,
			settings: validatedSettings,
			hasBookmarks,
			bookmarks: validatedBookmarks,
			error: null
		};
	}

	const legacyCheck = validateBookmarksConfigDetailed(parsed);
	if (!legacyCheck.ok) {
		return {
			ok: false,
			hasSettings: false,
			settings: null,
			hasBookmarks: false,
			bookmarks: null,
			error: legacyCheck.error
		};
	}

	return {
		ok: true,
		hasSettings: false,
		settings: null,
		hasBookmarks: true,
		bookmarks: legacyCheck.config,
		error: null
	};
};

/**
 * Attempts partial recovery of valid categories/bookmarks from a damaged config object.
 * @param {unknown} config
 * @returns {{ bookmarks: Record<string, { hue: number, nsfw: boolean, bookmarks: Array<{ name: string, url: string }> }>, skippedCount: number }}
 */
const salvageBookmarksConfig = (config) => {
	const salvaged = {};
	let skippedCount = 0;

	if (!isPlainObject(config)) {
		return { bookmarks: salvaged, skippedCount: 1 };
	}

	for (const [rawCategory, content] of Object.entries(config)) {
		const category = normalizeCategoryName(rawCategory);
		if (!category || Object.hasOwn(salvaged, category) || !isPlainObject(content) || !Array.isArray(content.bookmarks)) {
			skippedCount++;
			continue;
		}

		const hue = parseValidHue(content.hue) ?? 160;
		const nsfw = typeof content.nsfw === "boolean" ? content.nsfw : false;
		const validBookmarks = [];

		for (const bm of content.bookmarks) {
			if (!isPlainObject(bm) || typeof bm.name !== "string") {
				skippedCount++;
				continue;
			}
			const name = bm.name.trim();
			const cleanUrl = validateUrl(bm.url);
			if (!name || !cleanUrl) {
				skippedCount++;
				continue;
			}
			validBookmarks.push({ name, url: cleanUrl });
		}

		Object.defineProperty(salvaged, category, {
			value: { hue, nsfw, bookmarks: validBookmarks },
			enumerable: true,
			writable: true,
			configurable: true
		});
	}

	return { bookmarks: salvaged, skippedCount };
};

const backupRawBookmarks = (raw) => {
	try {
		localStorage.setItem(BOOKMARKS_BACKUP_KEY, raw);
	} catch {
		// Ignore backup failures (e.g. quota exceeded)
	}
};

/**
 * Loads bookmarks from localStorage with resilient recovery if partially damaged.
 * @returns {{ bookmarks: Record<string, { hue: number, nsfw: boolean, bookmarks: Array<{ name: string, url: string }> }>, warning: string | null }}
 */
export const loadStoredBookmarksWithStatus = () => {
	try {
		const raw = localStorage.getItem(BOOKMARKS_STORAGE_KEY);
		if (!raw) return { bookmarks: {}, warning: null };

		const parsed = JSON.parse(raw);
		const strict = validateBookmarksConfigDetailed(parsed);
		if (strict.ok) {
			return { bookmarks: strict.config, warning: null };
		}

		backupRawBookmarks(raw);
		const { bookmarks, skippedCount } = salvageBookmarksConfig(parsed);
		const warning = Object.keys(bookmarks).length > 0
			? `recovered bookmarks (${skippedCount} invalid item(s) skipped; backup saved)`
			: "stored bookmarks corrupted (backup saved)";
		return { bookmarks, warning };
	} catch (error) {
		console.error("Failed to load bookmarks from localStorage:", error);
		try {
			const raw = localStorage.getItem(BOOKMARKS_STORAGE_KEY);
			if (raw) backupRawBookmarks(raw);
		} catch {
			// Ignore storage access errors
		}
		return { bookmarks: {}, warning: "stored bookmarks JSON corrupted (backup saved)" };
	}
};

/**
 * Loads and validates bookmarks configuration from localStorage.
 * @returns {ReturnType<typeof validateBookmarksConfig>}
 */
export const loadStoredBookmarks = () => {
	try {
		const raw = localStorage.getItem(BOOKMARKS_STORAGE_KEY);
		if (!raw) return null;

		const parsed = JSON.parse(raw);
		return validateBookmarksConfig(parsed);
	} catch (error) {
		console.error("Failed to load bookmarks from localStorage:", error);
		return null;
	}
};

/**
 * Validates and persists bookmarks configuration to localStorage.
 * @param {unknown} config
 * @returns {boolean}
 */
export const saveStoredBookmarks = (config) => {
	const validConfig = validateBookmarksConfig(config);
	if (!validConfig) return false;

	try {
		if (Object.keys(validConfig).length === 0) {
			localStorage.removeItem(BOOKMARKS_STORAGE_KEY);
		} else {
			localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(validConfig));
		}
		return true;
	} catch (error) {
		console.error("Failed to save bookmarks to localStorage:", error);
		return false;
	}
};

/**
 * Removes bookmarks configuration from localStorage.
 * @returns {boolean}
 */
export const clearStoredBookmarks = () => {
	try {
		localStorage.removeItem(BOOKMARKS_STORAGE_KEY);
		return true;
	} catch (error) {
		console.error("Failed to clear bookmarks from localStorage:", error);
		return false;
	}
};
