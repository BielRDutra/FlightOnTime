/**
 * Ponte com o app Android nativo (``window.AndroidBridge``, exposta pela WebView).
 */

function bridge() {
  return typeof window !== "undefined" ? window.AndroidBridge : undefined;
}

export function isAndroidApp() {
  return Boolean(bridge());
}

export function bridgeSupports(methodName) {
  const native = bridge();
  return Boolean(native) && typeof native[methodName] === "function";
}

/** Chama um método nativo; falhas da ponte são ignoradas. Retorna true se chamou. */
export function callBridge(methodName, ...args) {
  if (!bridgeSupports(methodName)) return false;
  try {
    bridge()[methodName](...args);
  } catch (_err) {
    // A WebView pode ter sido destruída; não há o que fazer.
  }
  return true;
}
