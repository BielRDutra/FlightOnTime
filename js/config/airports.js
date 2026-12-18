/**
 * Aeroportos conhecidos: catálogo brasileiro (OurAirports), ajustes medidos em
 * Brasília e destinos internacionais usados no cálculo de rota.
 */

import { AIRPORT_CATALOG } from "./airport-catalog.js";

/** Aeroporto favorito: aberto por padrão e sempre no topo da lista. */
export const DEFAULT_BASE_ICAO = "SBBR";

/**
 * Brasília foi medida à mão (imagem de satélite) e as regras de detecção foram
 * calibradas aqui: estes valores têm prioridade sobre o catálogo.
 */
const SURVEYED = Object.freeze({
  SBBR: {
    name: "Brasília (Pres. Juscelino Kubitschek)",
    lat: -15.8711,
    lon: -47.9186,
    elevFt: 3497,
    // Cabeceiras 11L/29R (Norte) e 11R/29L (Sul), medidas na imagem de satélite
    // (ponto 1 = cabeceira 11, a oeste; ponto 2 = cabeceira 29, a leste).
    runways: [
      { name1: "11L", name2: "29R", hdg: 88, lat1: -15.86355, lon1: -47.92760, lat2: -15.86174, lon2: -47.89921 },
      { name1: "11R", name2: "29L", hdg: 88, lat1: -15.88063, lon1: -47.94006, lat2: -15.87877, lon2: -47.91064 }
    ],
    // Alternados regionais de Brasília (pins no mapa e METAR)
    regional: ["SBGO", "SBCF", "SBUL", "SBPJ"]
  }
});

/**
 * Nome exibido de cidades com mais de um aeroporto (ou cujo aeroporto fica em
 * outro município), para "São Paulo" não aparecer duas vezes na lista.
 */
const CITY_LABELS = Object.freeze({
  SBGR: "Guarulhos (São Paulo)",
  SBSP: "Congonhas (São Paulo)",
  SBKP: "Viracopos (Campinas)",
  SBGL: "Galeão (Rio de Janeiro)",
  SBRJ: "Santos Dumont (Rio de Janeiro)",
  SBCF: "Confins (Belo Horizonte)",
  SBBH: "Pampulha (Belo Horizonte)"
});

function toRunway({ ends, hdg, lat1, lon1, lat2, lon2 }) {
  const runway = { name1: ends[0], name2: ends[1], hdg };
  if (lat1 != null) Object.assign(runway, { lat1, lon1, lat2, lon2 });
  return runway;
}

function toAirport(entry) {
  const surveyed = SURVEYED[entry.icao] || {};
  const runways = (surveyed.runways || entry.runways.map(toRunway)).map((rwy) => Object.freeze({ ...rwy }));
  return Object.freeze({
    icao: entry.icao,
    iata: entry.iata,
    name: surveyed.name || entry.name,
    city: CITY_LABELS[entry.icao] || entry.city,
    uf: entry.uf,
    size: entry.size,
    lat: surveyed.lat ?? entry.lat,
    lon: surveyed.lon ?? entry.lon,
    elevFt: surveyed.elevFt ?? entry.elevFt,
    runways: Object.freeze(runways),
    regional: surveyed.regional ? Object.freeze([...surveyed.regional]) : null
  });
}

/** Aeroportos brasileiros com voos regulares, do maior para o menor. */
export const BRAZIL_AIRPORTS = Object.freeze(AIRPORT_CATALOG.map(toAirport));

const BY_ICAO = Object.freeze(Object.fromEntries(BRAZIL_AIRPORTS.map((apt) => [apt.icao, apt])));

/** Aeroporto brasileiro pelo código ICAO (ou null). */
export function findBrazilAirport(icao) {
  return BY_ICAO[String(icao || "").trim().toUpperCase()] || null;
}

export const BRAZIL_AIRPORT_CODES = Object.freeze(BRAZIL_AIRPORTS.map((apt) => apt.icao));

const INTERNATIONAL = Object.freeze({
  SAEZ: { icao: "SAEZ", city: "Ezeiza/Buenos Aires", lat: -34.8222, lon: -58.5358 },
  SABE: { icao: "SABE", city: "Aeroparque/Buenos Aires", lat: -34.5592, lon: -58.4156 },
  SCEL: { icao: "SCEL", city: "Santiago", lat: -33.3930, lon: -70.7858 },
  SUMU: { icao: "SUMU", city: "Montevidéu", lat: -34.8384, lon: -56.0308 },
  SGAS: { icao: "SGAS", city: "Assunção", lat: -25.2399, lon: -57.5191 },
  SKBO: { icao: "SKBO", city: "Bogotá", lat: 4.7016, lon: -74.1469 },
  MPTO: { icao: "MPTO", city: "Panamá", lat: 9.0714, lon: -79.3835 },
  SPJC: { icao: "SPJC", city: "Lima", lat: -12.0219, lon: -77.1143 },
  KMIA: { icao: "KMIA", city: "Miami", lat: 25.7959, lon: -80.2870 },
  KMCO: { icao: "KMCO", city: "Orlando", lat: 28.4312, lon: -81.3081 },
  KATL: { icao: "KATL", city: "Atlanta", lat: 33.6407, lon: -84.4277 },
  KJFK: { icao: "KJFK", city: "Nova York", lat: 40.6413, lon: -73.7781 },
  LPPT: { icao: "LPPT", city: "Lisboa", lat: 38.7742, lon: -9.1342 },
  LEMD: { icao: "LEMD", city: "Madri", lat: 40.4983, lon: -3.5676 }
});

/** Coordenadas usadas para calcular progresso de rota, vetor até o destino e alternados. */
export const AIRPORTS_LOOKUP = Object.freeze({ ...BY_ICAO, ...INTERNATIONAL });

/** Códigos IATA exibidos nos pins do mapa. */
export const IATA_BY_ICAO = Object.freeze(
  Object.fromEntries(BRAZIL_AIRPORTS.filter((apt) => apt.iata).map((apt) => [apt.icao, apt.iata]))
);
