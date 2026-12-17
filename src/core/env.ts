export const isDev = !!(import.meta.env && import.meta.env.DEV);

/**
 * Whether this build draws with the DOM renderer instead of
 * `@solidtv/renderer`. The build's choice, not a run-time one: `#backend`
 * resolves to the DOM backend under the `@solidtv/dom` resolve condition
 * (package.json `imports`), and to `@solidtv/renderer` otherwise.
 */
export { DOM_RENDERING } from '#backend';

/** Whether element shaders are enabled */
export const SHADERS_ENABLED =
  typeof SOLIDTV_DISABLE_SHADERS === 'undefined' ||
  SOLIDTV_DISABLE_SHADERS !== true;
