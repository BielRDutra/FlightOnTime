/**
 * Mantém a tela acesa: pela ponte Android ou pela Screen Wake Lock API do navegador.
 */

import { bridgeSupports, callBridge } from "../utils/native-bridge.js";

export const WakeLockStatus = Object.freeze({
  ACTIVE: "Ativo: a tela do dispositivo permanecerá acesa durante o monitoramento.",
  INACTIVE: "Evita que a tela do celular apague ou bloqueie durante o monitoramento do radar.",
  UNSUPPORTED: "Navegador sem suporte a Wake Lock (use Chrome/Edge ou o App Android).",
  FAILED: "Toque na tela para manter ativa ou verifique a economia de bateria."
});

function browserSupportsWakeLock() {
  return "wakeLock" in navigator && Boolean(navigator.wakeLock) && typeof navigator.wakeLock.request === "function";
}

export class ScreenWakeLock {
  /** @param {() => boolean} isWanted se o usuário ainda quer a tela acesa */
  constructor(isWanted) {
    this.isWanted = isWanted;
    this.lock = null;
  }

  get isNative() {
    return bridgeSupports("setKeepScreenOn");
  }

  /** Precisa ser pedido de novo (o navegador libera o lock ao trocar de aba). */
  get needsReacquire() {
    return !this.isNative && !this.lock;
  }

  /** @returns {Promise<string>} mensagem de status para o usuário */
  async apply(enabled) {
    if (callBridge("setKeepScreenOn", enabled)) {
      return enabled ? WakeLockStatus.ACTIVE : WakeLockStatus.INACTIVE;
    }
    return enabled ? this._acquire() : this._release();
  }

  async _acquire() {
    if (!browserSupportsWakeLock()) return WakeLockStatus.UNSUPPORTED;
    if (this.lock) return WakeLockStatus.ACTIVE;
    try {
      const lock = await navigator.wakeLock.request("screen");
      if (!this.isWanted()) {
        // O usuário desligou enquanto o pedido estava pendente
        await lock.release().catch(() => {});
        return null;
      }
      this.lock = lock;
      lock.addEventListener("release", () => {
        if (this.lock === lock) this.lock = null;
      });
      return WakeLockStatus.ACTIVE;
    } catch (_err) {
      this.lock = null;
      return WakeLockStatus.FAILED;
    }
  }

  async _release() {
    if (this.lock) {
      try {
        await this.lock.release();
      } catch (_err) {
        // Já liberado pelo navegador
      }
      this.lock = null;
    }
    return WakeLockStatus.INACTIVE;
  }
}
