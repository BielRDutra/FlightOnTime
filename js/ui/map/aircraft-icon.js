/**
 * Ícones SVG de aeronaves (por porte) e cores de trilha por altitude, estilo FR24.
 */

/** Faixas de altitude (ft) e cor da trilha. */
const ALTITUDE_COLORS = [
  [5500, "#eab308"],
  [14000, "#22c55e"],
  [26000, "#06b6d4"]
];
const HIGH_ALTITUDE_COLOR = "#a855f7";

export function getAltitudeColor(altFt) {
  if (altFt == null) return ALTITUDE_COLORS[0][1];
  const band = ALTITUDE_COLORS.find(([maxAlt]) => altFt <= maxAlt);
  return band ? band[1] : HIGH_ALTITUDE_COLOR;
}

const SILHOUETTES = Object.freeze({
  jet: "M12 1.8c-.9 0-1.5 1-1.5 2.4v4.1L2.6 12.8c-.3.2-.3.7 0 .9l.7.4 7.2-2v4.6l-2.6 1.8v1.4L12 18.8l4.1 1.1v-1.4l-2.6-1.8v-4.6l7.2 2 .7-.4c.3-.2.3-.7 0-.9L13.5 8.3V4.2c0-1.4-.6-2.4-1.5-2.4z",
  widebody: "M12 1.4c-1.05 0-1.7 1.15-1.7 2.6v4L1.8 13c-.3.2-.3.8 0 1l.8.4 7.7-1.9v5l-3 1.9v1.5L12 19.6l4.7 1.3v-1.5l-3-1.9v-5l7.7 1.9.8-.4c.3-.2.3-.8 0-1L13.7 8V4c0-1.45-.65-2.6-1.7-2.6z",
  prop: "M12 2.2c-.65 0-1.05.75-1.05 1.8v4.6L3 10.9v1.5l7.95-.6v5.4l-2.3 1.4v1.2L12 19l3.35.8v-1.2l-2.3-1.4v-5.4l7.95.6v-1.5L13.05 8.6V4c0-1.05-.4-1.8-1.05-1.8z"
});

const WIDEBODY_RE = /^(B77|B78|B74|B76|A33|A35|A38|MD11)/;
const PROP_RE = /^(AT4|AT7|ATR|C208|C172|C182|PA|BE|PC12|AT6|E110|SF34|DH8|Q400|C402|SR22)/;

export function getAircraftCategory(acType) {
  const type = String(acType || "").toUpperCase();
  if (WIDEBODY_RE.test(type)) return "widebody";
  if (PROP_RE.test(type)) return "prop";
  return "jet";
}

export function getAircraftSvg(acType, fillColor, rotationDeg, isSelected, isAlert) {
  const size = isSelected ? 28 : isAlert ? 25 : 21;
  const stroke = isSelected ? "#ffffff" : "#070b14";
  const strokeWidth = isSelected ? "1.35" : "1.05";
  const path = SILHOUETTES[getAircraftCategory(acType)];
  // Sombra só nos destacados: com dezenas de aeronaves, o filtro pesa na GPU do celular
  const shadow = isSelected || isAlert ? "filter:drop-shadow(0 2px 4px rgba(0,0,0,0.9));" : "";

  return `
      <svg viewBox="0 0 24 24" width="${size}" height="${size}" style="transform:rotate(${Math.round(rotationDeg)}deg);color:${fillColor};${shadow}">
        <path fill="currentColor" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round" d="${path}"/>
      </svg>
    `;
}
