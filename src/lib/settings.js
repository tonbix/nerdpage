import { validateUrl } from "./validateUrl.js";

export const SETTINGS_STORAGE_KEY = "nerdpage-settings";

export const DEFAULT_SETTINGS = Object.freeze({
	username: "user",
	location: null,
	dynamicTitleFrames: Object.freeze([
		"o.o ∣ 𝚗𝚎𝚛𝚍.𝚙",
		"o.o ∣ 𝚗𝚎𝚛𝚍.𝚙",
		"o.o ∣ 𝚗𝚎𝚛𝚍.𝚙",
		"0.0 ∣ 𝚗𝚎𝚛𝚍.𝚙",
		">.< ∣ 𝚗𝚎𝚛𝚍.𝚙",
		">.< ∣ 𝚗𝚎𝚛𝚍.𝚙",
		">.o ∣ 𝚗𝚎𝚛𝚍.𝚙",
		">.< ∣ 𝚗𝚎𝚛𝚍.𝚙",
		"o.o ∣ 𝚗𝚎𝚛𝚍.𝚙",
		"o.o ∣ 𝚗𝚎𝚛𝚍.𝚙"
	]),
	searchEngine: "https://duckduckgo.com/?q="
});

const isPlainObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/**
 * Parses and validates a location object `{ lat, lon }` or `null`.
 * Rejects empty strings, NaN, and out-of-range coordinates.
 * @param {unknown} rawLocation
 * @returns {{ ok: true, value: { lat: number, lon: number } | null, error: null } | { ok: false, value: null, error: string }}
 */
export const parseLocation = (rawLocation) => {
	if (rawLocation === null || rawLocation === undefined) {
		return { ok: true, value: null, error: null };
	}

	if (!isPlainObject(rawLocation)) {
		return { ok: false, value: null, error: "invalid location" };
	}

	const rawLat = rawLocation.lat;
	const rawLon = rawLocation.lon;
	const latEmpty = rawLat === null || rawLat === undefined || String(rawLat).trim() === "";
	const lonEmpty = rawLon === null || rawLon === undefined || String(rawLon).trim() === "";

	if (latEmpty && lonEmpty) {
		return { ok: true, value: null, error: null };
	}

	if (latEmpty || lonEmpty) {
		return { ok: false, value: null, error: "both latitude and longitude are required" };
	}

	const lat = Number(rawLat);
	const lon = Number(rawLon);
	if (
		!Number.isFinite(lat) ||
		lat < -90 ||
		lat > 90 ||
		!Number.isFinite(lon) ||
		lon < -180 ||
		lon > 180
	) {
		return { ok: false, value: null, error: "valid coordinates required (lat -90..90, lon -180..180)" };
	}

	return { ok: true, value: { lat, lon }, error: null };
};

/**
 * Strictly validates a partial or full settings payload (used for settings UI and JSON import).
 * @param {unknown} updates
 * @returns {{ ok: true, settings: Record<string, unknown>, error: null } | { ok: false, settings: null, error: string }}
 */
export const validateSettingsDetailed = (updates) => {
	if (!isPlainObject(updates)) {
		return { ok: false, settings: null, error: "settings must be a JSON object" };
	}

	const next = {};

	if (updates.username !== undefined) {
		const username = typeof updates.username === "string" ? updates.username.trim() : "";
		if (!username) {
			return { ok: false, settings: null, error: "username required" };
		}
		next.username = username;
	}

	if (updates.searchEngine !== undefined) {
		const cleanEngine = validateUrl(updates.searchEngine);
		if (!cleanEngine) {
			return { ok: false, settings: null, error: "valid search engine URL required" };
		}
		next.searchEngine = cleanEngine;
	}

	if (updates.location !== undefined) {
		const parsed = parseLocation(updates.location);
		if (!parsed.ok) {
			return { ok: false, settings: null, error: parsed.error };
		}
		next.location = parsed.value;
	}

	if (updates.dynamicTitleFrames !== undefined) {
		const frames = Array.isArray(updates.dynamicTitleFrames)
			? updates.dynamicTitleFrames
				.map((frame) => (typeof frame === "string" ? frame.trim() : ""))
				.filter(Boolean)
			: [];
		if (frames.length === 0) {
			return { ok: false, settings: null, error: "at least one title frame required" };
		}
		next.dynamicTitleFrames = frames;
	}

	return { ok: true, settings: next, error: null };
};

/**
 * Normalizes and validates a raw settings object against a safe fallback.
 * Prevents untrusted localStorage data from injecting unsafe searchEngine URLs or broken coordinates.
 * @param {unknown} raw
 * @param {typeof DEFAULT_SETTINGS} [fallback]
 * @returns {{ username: string, location: { lat: number, lon: number } | null, dynamicTitleFrames: string[], searchEngine: string }}
 */
export const normalizeSettings = (raw, fallback = DEFAULT_SETTINGS) => {
	const fallbackLocation = parseLocation(fallback?.location);
	const safeFallback = {
		username: typeof fallback?.username === "string" && fallback.username.trim()
			? fallback.username.trim()
			: DEFAULT_SETTINGS.username,
		location: fallbackLocation.ok ? fallbackLocation.value : DEFAULT_SETTINGS.location,
		dynamicTitleFrames: Array.isArray(fallback?.dynamicTitleFrames) && fallback.dynamicTitleFrames.length > 0
			? [...fallback.dynamicTitleFrames]
			: [...DEFAULT_SETTINGS.dynamicTitleFrames],
		searchEngine: validateUrl(fallback?.searchEngine) ?? DEFAULT_SETTINGS.searchEngine
	};

	if (!isPlainObject(raw)) {
		return safeFallback;
	}

	const username = typeof raw.username === "string" && raw.username.trim()
		? raw.username.trim()
		: safeFallback.username;

	const parsedLocation = raw.location !== undefined
		? parseLocation(raw.location)
		: { ok: true, value: safeFallback.location };
	const location = parsedLocation.ok ? parsedLocation.value : safeFallback.location;

	const rawFrames = Array.isArray(raw.dynamicTitleFrames)
		? raw.dynamicTitleFrames
			.map((frame) => (typeof frame === "string" ? frame.trim() : ""))
			.filter(Boolean)
		: [];
	const dynamicTitleFrames = rawFrames.length > 0 ? rawFrames : safeFallback.dynamicTitleFrames;

	const cleanEngine = raw.searchEngine !== undefined ? validateUrl(raw.searchEngine) : null;
	const searchEngine = cleanEngine ?? safeFallback.searchEngine;

	return {
		username,
		location,
		dynamicTitleFrames,
		searchEngine
	};
};

const loadSettingsOverrides = () => {
	try {
		const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
		if (!raw) return {};
		const parsed = JSON.parse(raw);
		return isPlainObject(parsed) ? parsed : {};
	} catch {
		return {};
	}
};

/**
 * Synchronously loads validated settings (defaults merged with localStorage overrides).
 * @returns {ReturnType<typeof normalizeSettings>}
 */
export const getSettings = () => normalizeSettings(loadSettingsOverrides(), DEFAULT_SETTINGS);

/**
 * Persists partial settings overrides to localStorage.
 * @param {Record<string, unknown>} partial
 * @returns {boolean}
 */
export const saveSettingsOverrides = (partial) => {
	if (!isPlainObject(partial)) return false;

	try {
		const current = loadSettingsOverrides();
		localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ ...current, ...partial }));
		return true;
	} catch (error) {
		console.error("Failed to save settings overrides:", error);
		return false;
	}
};

/**
 * Replaces all stored settings overrides in localStorage.
 * @param {Record<string, unknown>} settings
 * @returns {boolean}
 */
export const replaceSettingsOverrides = (settings) => {
	if (!isPlainObject(settings)) return false;

	try {
		localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
		return true;
	} catch (error) {
		console.error("Failed to replace settings overrides:", error);
		return false;
	}
};

/**
 * Clears any settings overrides from localStorage.
 * @returns {boolean}
 */
export const clearSettingsOverrides = () => {
	try {
		localStorage.removeItem(SETTINGS_STORAGE_KEY);
		return true;
	} catch (error) {
		console.error("Failed to clear settings overrides:", error);
		return false;
	}
};
