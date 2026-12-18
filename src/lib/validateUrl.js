const HTTP_HTTPS_PREFIX_REGEX = /^https?:\/\//i;
const PROTOCOL_RELATIVE_REGEX = /^\/\//;
const ANY_SCHEME_WITH_SLASHES_REGEX = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//;
const DANGEROUS_SCHEME_PREFIX_REGEX = /^(?:javascript|data|vbscript|file|blob|about):/i;
const SCHEME_WITHOUT_SLASHES_REGEX = /^[a-zA-Z][a-zA-Z\d+\-.]*:(?!\d{1,5}(?:[/?#]|$))/;

const isValidHostname = (hostname) => {
	if (!hostname) return false;
	if (hostname.startsWith(".") || hostname.endsWith(".") || hostname.includes("..")) {
		return false;
	}
	return true;
};

/**
 * Validates and normalizes a URL string, allowing only http: and https: protocols.
 * Auto-prepends https:// when no scheme is provided.
 * @param {unknown} rawUrl
 * @returns {string | null} Normalized URL string, or null if invalid.
 */
export const validateUrl = (rawUrl) => {
	if (typeof rawUrl !== "string") return null;

	const trimmed = rawUrl.trim();
	if (!trimmed) return null;

	if (PROTOCOL_RELATIVE_REGEX.test(trimmed) || DANGEROUS_SCHEME_PREFIX_REGEX.test(trimmed)) {
		return null;
	}

	let candidate = trimmed;
	if (!HTTP_HTTPS_PREFIX_REGEX.test(trimmed)) {
		if (ANY_SCHEME_WITH_SLASHES_REGEX.test(trimmed) || SCHEME_WITHOUT_SLASHES_REGEX.test(trimmed)) {
			return null;
		}
		candidate = `https://${trimmed}`;
	}

	try {
		const url = new URL(candidate);
		if (url.protocol !== "http:" && url.protocol !== "https:") {
			return null;
		}
		if (!isValidHostname(url.hostname)) {
			return null;
		}
		return url.href;
	} catch {
		return null;
	}
};
