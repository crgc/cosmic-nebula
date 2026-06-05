/**
 * Joins truthy class-name tokens, filtering out falsy values.
 * Mirrors the behaviour of the popular `clsx` package without the dependency.
 *
 * @param {...(string|false|null|undefined)} classes
 * @returns {string}
 */
const cx = (...classes) => classes.filter(Boolean).join(' ');

export default cx;
