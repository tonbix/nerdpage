<script>
	import { onMount } from "svelte";
	import { appState } from "../lib/stores.svelte.js";
	import { parseLocation } from "../lib/settings.js";

	const GREETINGS = {
		universal: ["hi", "hiiii", "hello", "yo", "whats up", "you cannot hide", "HEEELLOOOOOO", "HIIIIIIII"],
		night: ["good night", "gn", "gute nacht", "buona notte"],
		morning: ["good morning", "gm", "guten morgen", "buongiorno"],
		afternoon: ["good afternoon", "ga", "guten tag", "buon pomeriggio"],
		evening: ["good evening", "ge", "guten abend", "buonasera"]
	};

	const WEATHER_CODES = {
		0: "SUNNY",
		1: "MAINLY CLEAR",
		2: "PARTLY CLOUDY",
		3: "OVERCAST",
		45: "FOGGY",
		48: "RIME FOG",
		51: "LIGHT DRIZZLE",
		53: "DRIZZLE",
		55: "HEAVY DRIZZLE",
		56: "LIGHT FREEZING DRIZZLE",
		57: "FREEZING DRIZZLE",
		61: "LIGHT RAIN",
		63: "RAIN",
		65: "HEAVY RAIN",
		66: "LIGHT FREEZING RAIN",
		67: "FREEZING RAIN",
		71: "LIGHT SNOW",
		73: "SNOW",
		75: "HEAVY SNOW",
		77: "SNOW GRAINS",
		80: "LIGHT SHOWERS",
		81: "SHOWERS",
		82: "HEAVY SHOWERS",
		85: "LIGHT SNOW SHOWERS",
		86: "SNOW SHOWERS",
		95: "THUNDERSTORM",
		96: "THUNDERSTORM WITH HAIL",
		99: "HEAVY THUNDERSTORM"
	};

	const FETCH_TIMEOUT_MS = 5000;
	const WEATHER_CACHE_KEY = "nerdpage-weather-cache";
	const WEATHER_CACHE_TTL_MS = 20 * 60 * 1000;

	function getTimeOfDay(date = new Date()) {
		const hour = date.getHours();
		if (hour < 6) return "night";
		if (hour < 12) return "morning";
		if (hour < 18) return "afternoon";
		return "evening";
	}

	function pickGreetingPhrase(period = getTimeOfDay()) {
		const pool = GREETINGS[period].concat(GREETINGS.universal);
		return pool[Math.floor(Math.random() * pool.length)];
	}

	let currentPeriod = getTimeOfDay();
	let greetingPhrase = $state(pickGreetingPhrase(currentPeriod));
	let dateTimeText = $state("--:--:-- | --/--/----");
	let weatherText = $state("weather: ---");

	const greetText = $derived.by(() => {
		const raw = appState.settings?.username;
		const username = typeof raw === "string" && raw.trim() ? raw.trim() : "user";
		return `${greetingPhrase}, ${username}`;
	});

	const coordKey = $derived.by(() => {
		const parsed = parseLocation(appState.settings?.location);
		if (!parsed.ok) return "invalid";
		if (!parsed.value) return "none";
		return `${parsed.value.lat},${parsed.value.lon}`;
	});

	function readWeatherCache(key) {
		try {
			const raw = localStorage.getItem(WEATHER_CACHE_KEY);
			if (!raw) return null;
			const cached = JSON.parse(raw);
			if (
				cached &&
				cached.key === key &&
				typeof cached.text === "string" &&
				typeof cached.timestamp === "number" &&
				Date.now() - cached.timestamp < WEATHER_CACHE_TTL_MS
			) {
				return cached.text;
			}
		} catch {
			// Ignore cache errors
		}
		return null;
	}

	function writeWeatherCache(key, text) {
		try {
			localStorage.setItem(
				WEATHER_CACHE_KEY,
				JSON.stringify({ key, text, timestamp: Date.now() })
			);
		} catch {
			// Ignore cache errors
		}
	}

	function formatDateTime() {
		const now = new Date();
		const period = getTimeOfDay(now);
		if (period !== currentPeriod) {
			currentPeriod = period;
			greetingPhrase = pickGreetingPhrase(period);
		}

		const hours = String(now.getHours()).padStart(2, "0");
		const minutes = String(now.getMinutes()).padStart(2, "0");
		const seconds = String(now.getSeconds()).padStart(2, "0");
		const day = String(now.getDate()).padStart(2, "0");
		const month = String(now.getMonth() + 1).padStart(2, "0");
		const year = now.getFullYear();

		dateTimeText = `${hours}:${minutes}:${seconds} | ${day}/${month}/${year}`;
	}

	async function loadWeather(key, signal, { bypassCache = false } = {}) {
		if (key === "none") {
			weatherText = "weather: no location";
			return;
		}
		if (key === "invalid") {
			weatherText = "weather: err";
			return;
		}

		if (!bypassCache) {
			const cachedText = readWeatherCache(key);
			if (cachedText) {
				weatherText = cachedText;
				return;
			}
		}

		const [lat, lon] = key.split(",").map(Number);
		let timedOut = false;
		const timeoutController = new AbortController();
		const onExternalAbort = () => timeoutController.abort();
		signal?.addEventListener("abort", onExternalAbort, { once: true });

		const timeoutId = setTimeout(() => {
			timedOut = true;
			timeoutController.abort();
		}, FETCH_TIMEOUT_MS);

		try {
			const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current=temperature_2m,weather_code`;
			const response = await fetch(url, { signal: timeoutController.signal });
			if (!response.ok) {
				throw new Error(`Weather request failed with status ${response.status}`);
			}

			const data = await response.json();
			const current = data?.current ?? data?.current_weather;
			const rawTemp = current?.temperature_2m ?? current?.temperature;
			const rawCode = current?.weather_code ?? current?.weathercode;

			if (typeof rawTemp !== "number") {
				throw new Error("Invalid weather payload");
			}

			const temp = Math.round(rawTemp);
			const sign = temp > 0 ? "+" : "";
			const condition = WEATHER_CODES[rawCode];
			const tempText = `${sign}${temp}C`;

			const nextText = condition ? `weather: ${tempText}, ${condition}` : `weather: ${tempText}`;
			weatherText = nextText;
			writeWeatherCache(key, nextText);
		} catch (err) {
			if (err?.name === "AbortError" && !timedOut) return;
			console.error("Weather update failed:", err);
			weatherText = "weather: err";
		} finally {
			clearTimeout(timeoutId);
			signal?.removeEventListener("abort", onExternalAbort);
		}
	}

	onMount(() => {
		formatDateTime();
		let intervalId = null;

		const startClock = () => {
			if (intervalId !== null) return;
			intervalId = setInterval(formatDateTime, 1000);
		};

		const stopClock = () => {
			if (intervalId !== null) {
				clearInterval(intervalId);
				intervalId = null;
			}
		};

		const handleVisibility = () => {
			if (document.hidden) {
				stopClock();
			} else {
				formatDateTime();
				startClock();
			}
		};

		if (!document.hidden) {
			startClock();
		}
		document.addEventListener("visibilitychange", handleVisibility);

		return () => {
			stopClock();
			document.removeEventListener("visibilitychange", handleVisibility);
		};
	});

	$effect(() => {
		const key = coordKey;
		let controller = new AbortController();

		const refresh = (bypassCache = false) => {
			controller.abort();
			controller = new AbortController();
			loadWeather(key, controller.signal, { bypassCache });
		};

		refresh(false);

		if (key === "none" || key === "invalid") {
			return () => controller.abort();
		}

		const refreshTimer = setInterval(() => {
			if (!document.hidden) {
				refresh(true);
			}
		}, WEATHER_CACHE_TTL_MS);

		const handleVisibility = () => {
			if (!document.hidden && !readWeatherCache(key)) {
				refresh(false);
			}
		};
		document.addEventListener("visibilitychange", handleVisibility);

		return () => {
			controller.abort();
			clearInterval(refreshTimer);
			document.removeEventListener("visibilitychange", handleVisibility);
		};
	});
</script>

<header class="top-bar">
	<div id="datetime">{dateTimeText}</div>
	<div id="greet">{greetText}</div>
	<div id="weather">{weatherText}</div>
</header>
