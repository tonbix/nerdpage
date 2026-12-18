import { validateUrl } from "./validateUrl.js";

export const SETTINGS_STORAGE_KEY = "nerdpage-settings";

export const DEFAULT_SETTINGS = Object.freeze({
	username: "user",
	location: null,
	dynamicTitleFrames: ["nerdpage"],
	searchEngine: "https://duckduckgo.com/?q="
});

let baseSettingsPromise = null;

const isPlainObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

const getSettingsUrl = () => {
	const base = typeof import.meta !== "undefined" && import.meta.env?.BASE_URL
		? import.meta.env.BASE_URL
		: "/";
	return `${base.endsWith("/") ? base : `${base}/`}data/settings.json`;
};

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
 * Normalizes and validates a raw settings object against a safe fallback.
 * Prevents untrusted localStorage/JSON data from injecting unsafe searchEngine URLs or broken coordinates.
 * @param {unknown} raw
 * @param {typeof DEFAULT_SETTINGS} [fallback]
 * @returns {{ username: string, location: { lat: number, lon: number } | null, dynamicTitleFrames: string[], searchEngine: string }}
 */
export const normalizeSettings = (raw, fallback = DEFAULT_SETTINGS) => {
	const safeFallback = {
		username: typeof fallback?.username === "string" && fallback.username.trim()
			? fallback.username.trim()
			: DEFAULT_SETTINGS.username,
		location: parseLocation(fallback?.location).ok
			? parseLocation(fallback?.location).value
			: DEFAULT_SETTINGS.location,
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

const fetchBaseSettings = (forceRefresh = false) => {
	if (forceRefresh || !baseSettingsPromise) {
		const request = fetch(getSettingsUrl())
			.then((response) => {
				if (!response.ok) {
					throw new Error(`Failed to load settings: HTTP ${response.status}`);
				}
				return response.json();
			})
			.then((data) => normalizeSettings(data, DEFAULT_SETTINGS))
			.catch((error) => {
				console.error("Failed to load settings.json, using defaults:", error);
				if (baseSettingsPromise === request) {
					baseSettingsPromise = null;
				}
				return normalizeSettings(null, DEFAULT_SETTINGS);
			});
		baseSettingsPromise = request;
	}
	return baseSettingsPromise;
};

/**
 * Returns synchronous initial settings (defaults + validated localStorage overrides)
 * before async settings.json fetch resolves.
 * @returns {ReturnType<typeof normalizeSettings>}
 */
export const getInitialSettings = () => normalizeSettings(loadSettingsOverrides(), DEFAULT_SETTINGS);

/**
 * Fetches settings.json (cached when successful) and merges validated localStorage overrides.
 * @param {{ forceRefresh?: boolean }} [options]
 * @returns {Promise<ReturnType<typeof normalizeSettings>>}
 */
export const getSettings = async (options = {}) => {
	const base = await fetchBaseSettings(Boolean(options.forceRefresh));
	const overrides = loadSettingsOverrides();
	return normalizeSettings(overrides, base);
};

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
