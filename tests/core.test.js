import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";

import { validateUrl } from "../src/lib/validateUrl.js";
import {
	BOOKMARKS_BACKUP_KEY,
	BOOKMARKS_STORAGE_KEY,
	loadStoredBookmarksWithStatus,
	parseImportConfiguration,
	parseValidHue,
	saveStoredBookmarks,
	validateBookmarksConfig,
	validateBookmarksConfigDetailed
} from "../src/lib/storage.js";
import {
	DEFAULT_SETTINGS,
	SETTINGS_STORAGE_KEY,
	getSettings,
	normalizeSettings,
	parseLocation,
	validateSettingsDetailed
} from "../src/lib/settings.js";

const createMemoryStorage = () => {
	const map = new Map();
	return {
		getItem: (key) => (map.has(key) ? map.get(key) : null),
		setItem: (key, value) => map.set(String(key), String(value)),
		removeItem: (key) => map.delete(String(key)),
		clear: () => map.clear()
	};
};

globalThis.localStorage = createMemoryStorage();

describe("validateUrl", () => {
	it("accepts and normalizes valid http/https and schemeless URLs", () => {
		assert.equal(validateUrl("example.com"), "https://example.com/");
		assert.equal(validateUrl("http://localhost:3000/test"), "http://localhost:3000/test");
		assert.equal(validateUrl("https://duckduckgo.com/?q="), "https://duckduckgo.com/?q=");
		assert.equal(validateUrl("https://kagi.com/search?q=%s"), "https://kagi.com/search?q=%s");
		assert.equal(validateUrl("[::1]:8080"), "https://[::1]:8080/");
	});

	it("rejects dangerous schemes, protocol-relative URLs, and degenerate hostnames", () => {
		assert.equal(validateUrl("javascript:alert(1)"), null);
		assert.equal(validateUrl("JaVaScRiPt:alert(1)"), null);
		assert.equal(validateUrl("javascript:123"), null);
		assert.equal(validateUrl("data:text/html,<h1>x</h1>"), null);
		assert.equal(validateUrl("file:///etc/passwd"), null);
		assert.equal(validateUrl("ftp://example.com"), null);
		assert.equal(validateUrl("mailto:test@example.com"), null);
		assert.equal(validateUrl("//evil.com"), null);
		assert.equal(validateUrl("https://."), null);
		assert.equal(validateUrl("https://.."), null);
		assert.equal(validateUrl(""), null);
		assert.equal(validateUrl(null), null);
	});
});

describe("storage validation, import bundle, and recovery", () => {
	beforeEach(() => {
		globalThis.localStorage.clear();
	});

	it("validates hue strictly and rejects empty strings / null", () => {
		assert.equal(parseValidHue(0), 0);
		assert.equal(parseValidHue("160"), 160);
		assert.equal(parseValidHue(360), 360);
		assert.equal(parseValidHue(""), null);
		assert.equal(parseValidHue("   "), null);
		assert.equal(parseValidHue(null), null);
		assert.equal(parseValidHue(undefined), null);
		assert.equal(parseValidHue(-1), null);
		assert.equal(parseValidHue(361), null);
		assert.equal(parseValidHue(12.5), null);
	});

	it("blocks __proto__, constructor, prototype keys", () => {
		const protoPayload = JSON.parse('{"dev":{"hue":120,"bookmarks":[]},"__proto__":{"hue":200,"bookmarks":[]}}');
		const res = validateBookmarksConfigDetailed(protoPayload);
		assert.equal(res.ok, false);
		assert.match(res.error, /forbidden category name/);
		assert.equal(validateBookmarksConfig(protoPayload), null);

		const ctorPayload = { constructor: { hue: 100, bookmarks: [] } };
		assert.equal(validateBookmarksConfigDetailed(ctorPayload).ok, false);
	});

	it("rejects duplicate category names after trim", () => {
		const dup = {
			dev: { hue: 100, bookmarks: [] },
			" dev ": { hue: 200, bookmarks: [] }
		};
		const res = validateBookmarksConfigDetailed(dup);
		assert.equal(res.ok, false);
		assert.match(res.error, /duplicate category/);
	});

	it("allows empty {} config for export/import round-trip", () => {
		const res = validateBookmarksConfigDetailed({});
		assert.equal(res.ok, true);
		assert.deepEqual(res.config, {});
		assert.equal(saveStoredBookmarks({}), true);
		assert.equal(globalThis.localStorage.getItem(BOOKMARKS_STORAGE_KEY), null);
	});

	it("parses full { settings, bookmarks } bundle and rejects invalid settings in bundle", () => {
		const bundle = parseImportConfiguration({
			settings: {
				username: "neo",
				location: { lat: 51.5, lon: -0.12 },
				dynamicTitleFrames: ["frame1"],
				searchEngine: "https://kagi.com/search?q=%s"
			},
			bookmarks: {
				dev: { hue: 180, nsfw: false, bookmarks: [{ name: "gh", url: "github.com" }] }
			}
		});
		assert.equal(bundle.ok, true);
		assert.equal(bundle.hasSettings, true);
		assert.equal(bundle.hasBookmarks, true);
		assert.equal(bundle.settings.username, "neo");
		assert.deepEqual(bundle.settings.location, { lat: 51.5, lon: -0.12 });
		assert.equal(bundle.bookmarks.dev.bookmarks[0].url, "https://github.com/");

		const badBundle = parseImportConfiguration({
			settings: { searchEngine: "javascript:alert(1)" },
			bookmarks: {}
		});
		assert.equal(badBundle.ok, false);
		assert.match(badBundle.error, /settings:/);
	});

	it("keeps backward compatibility for legacy bookmarks-only JSON including category named settings", () => {
		const legacy = parseImportConfiguration({
			dev: { hue: 120, bookmarks: [{ name: "git", url: "https://github.com" }] }
		});
		assert.equal(legacy.ok, true);
		assert.equal(legacy.hasSettings, false);
		assert.equal(legacy.hasBookmarks, true);
		assert.equal(legacy.bookmarks.dev.hue, 120);

		const legacyNamedSettings = parseImportConfiguration({
			settings: { hue: 200, bookmarks: [{ name: "router", url: "http://192.168.1.1" }] }
		});
		assert.equal(legacyNamedSettings.ok, true);
		assert.equal(legacyNamedSettings.hasSettings, false);
		assert.equal(legacyNamedSettings.hasBookmarks, true);
		assert.equal(legacyNamedSettings.bookmarks.settings.hue, 200);
	});

	it("salvages valid bookmarks and backs up raw data if localStorage is partially damaged", () => {
		const damaged = JSON.stringify({
			good: {
				hue: 160,
				nsfw: false,
				bookmarks: [
					{ name: "GitHub", url: "https://github.com" },
					{ name: "Bad", url: "javascript:alert(1)" }
				]
			},
			badCat: { hue: 999, bookmarks: "not-array" }
		});
		globalThis.localStorage.setItem(BOOKMARKS_STORAGE_KEY, damaged);

		const loaded = loadStoredBookmarksWithStatus();
		assert.ok(loaded.warning);
		assert.equal(globalThis.localStorage.getItem(BOOKMARKS_BACKUP_KEY), damaged);
		assert.deepEqual(loaded.bookmarks, {
			good: {
				hue: 160,
				nsfw: false,
				bookmarks: [{ name: "GitHub", url: "https://github.com/" }]
			}
		});
	});
});

describe("settings validation and normalization", () => {
	beforeEach(() => {
		globalThis.localStorage.clear();
	});

	it("validates coordinates strictly and rejects empty strings or out-of-range values", () => {
		assert.deepEqual(parseLocation(null), { ok: true, value: null, error: null });
		assert.deepEqual(parseLocation({ lat: "", lon: "" }), { ok: true, value: null, error: null });
		assert.deepEqual(parseLocation({ lat: 0, lon: 0 }), { ok: true, value: { lat: 0, lon: 0 }, error: null });
		assert.equal(parseLocation({ lat: "55.75", lon: "" }).ok, false);
		assert.equal(parseLocation({ lat: 95, lon: 10 }).ok, false);
		assert.equal(parseLocation({ lat: 10, lon: -190 }).ok, false);
		assert.equal(parseLocation({ lat: "abc", lon: "10" }).ok, false);
	});

	it("sanitizes untrusted settings overrides from localStorage synchronously", () => {
		globalThis.localStorage.setItem(
			SETTINGS_STORAGE_KEY,
			JSON.stringify({
				username: "  alice  ",
				searchEngine: "javascript:alert(1)",
				location: { lat: "", lon: 20 },
				dynamicTitleFrames: ["  ", "hi"]
			})
		);

		const settings = getSettings();
		assert.equal(settings.username, "alice");
		assert.equal(settings.searchEngine, DEFAULT_SETTINGS.searchEngine);
		assert.equal(settings.location, null);
		assert.deepEqual(settings.dynamicTitleFrames, ["hi"]);
	});

	it("validates detailed settings updates strictly", () => {
		assert.equal(validateSettingsDetailed({ username: "   " }).ok, false);
		assert.equal(validateSettingsDetailed({ searchEngine: "ftp://example.com" }).ok, false);
		assert.equal(validateSettingsDetailed({ dynamicTitleFrames: [] }).ok, false);
		const ok = validateSettingsDetailed({
			username: "bob",
			searchEngine: "https://kagi.com/search?q=%s",
			location: { lat: 51.5, lon: -0.12 },
			dynamicTitleFrames: ["frame1", "frame2"]
		});
		assert.equal(ok.ok, true);
		assert.deepEqual(normalizeSettings(ok.settings), {
			username: "bob",
			searchEngine: "https://kagi.com/search?q=%s",
			location: { lat: 51.5, lon: -0.12 },
			dynamicTitleFrames: ["frame1", "frame2"]
		});
	});
});
