/**
 * Returns true if value is a non-null, non-array object.
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
export const isPlainObject = (value) =>
	Boolean(value) && typeof value === "object" && !Array.isArray(value);

/**
 * Safely defines an enumerable own data property on an object without invoking prototype setters.
 * @param {Record<string, unknown>} target
 * @param {string} key
 * @param {unknown} value
 */
export const setOwn = (target, key, value) => {
	Object.defineProperty(target, key, {
		value,
		enumerable: true,
		writable: true,
		configurable: true
	});
};
