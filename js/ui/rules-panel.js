/**
 * Aba Regras: liga/desliga detecções, som, voz, tela acesa e limiares.
 *
 * O painel não guarda estado: mostra as configurações recebidas em
 * ``renderRulesPanel`` e avisa cada alteração por ``onChange``.
 */

import { aboveBase } from "../config/base-airport.js";
import { byId, on, onClick } from "../utils/dom.js";

const CHECKBOXES = Object.freeze({
  ruleGoAround: "enableGoAround",
  ruleHolding: "enableHolding",
  ruleDivert: "enableDivert",
  ruleSoundEnabled: "soundEnabled",
  ruleTtsEnabled: "ttsEnabled"
});

/** Controles deslizantes: chave da configuração e como exibir o valor. */
const SLIDERS = Object.freeze({
  ruleVolume: { key: "volume", labelId: "volumeValueLabel", format: (v) => `${v}%` },
  // O limite foi calibrado em Brasília: o rótulo mostra a mesma altura sobre a pista da base
  ruleGoAroundAlt: { key: "goAroundAlt", labelId: "goAroundAltLabel", format: (v) => `${aboveBase(v).toLocaleString("pt-BR")} ft` },
  ruleHoldingAngle: { key: "holdingAngle", labelId: "holdingAngleLabel", format: (v) => `${v}°` },
  rulePollInterval: { key: "pollIntervalSec", labelId: "pollIntervalLabel", format: (v) => `${v} s` }
});

/** Mostra ``settings`` nos controles da aba (as companhias são desenhadas em alerts-panel). */
export function renderRulesPanel(settings) {
  Object.entries(CHECKBOXES).forEach(([id, key]) => {
    const checkbox = byId(id);
    if (checkbox) checkbox.checked = settings[key];
  });

  Object.entries(SLIDERS).forEach(([id, { key, labelId, format }]) => {
    const slider = byId(id);
    if (slider) slider.value = String(settings[key]);
    const label = byId(labelId);
    if (label) label.textContent = format(settings[key]);
  });

  const keepScreen = byId("ruleKeepScreenOn");
  if (keepScreen) keepScreen.checked = Boolean(settings.keepScreenOn);
}

/**
 * Liga os controles da aba.
 * @param {{
 *   onChange: (patch: object) => void,
 *   onKeepScreenOnChange: (enabled: boolean) => void,
 *   onReset: () => void
 * }} handlers
 */
export function bindRulesPanel({ onChange, onKeepScreenOnChange, onReset }) {
  Object.entries(CHECKBOXES).forEach(([id, key]) => {
    on(id, "change", (e) => onChange({ [key]: e.target.checked }));
  });

  Object.entries(SLIDERS).forEach(([id, { key, labelId, format }]) => {
    on(id, "input", (e) => {
      const value = Number(e.target.value);
      byId(labelId).textContent = format(value);
      onChange({ [key]: value });
    });
  });

  on("ruleKeepScreenOn", "change", (e) => onKeepScreenOnChange(e.target.checked));

  onClick("btnResetSettings", () => {
    if (window.confirm("Restaurar todas as regras e preferências para o padrão?")) onReset();
  });
}
