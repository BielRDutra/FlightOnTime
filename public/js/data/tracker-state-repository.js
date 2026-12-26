/**
 * Acompanhamento em curso (trilhas e alertas) guardado no aparelho, para que
 * recarregar ou reabrir o app no meio de uma aproximação não perca a arremetida.
 * A validade e o conteúdo são conferidos por ``FlightTrackerEngine.importState``.
 */

const STORAGE_KEY = "fot_tracker_state_v1";

export function saveTrackerState(state) {
  try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_err) { /* armazenamento indisponível */ }
}

export function readTrackerState() {
  try {
    return JSON.parse(window.localStorage.getItem(STORAGE_KEY));
  } catch (_err) {
    return null;
  }
}
