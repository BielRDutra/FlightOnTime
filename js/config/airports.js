/**
 * Aeroportos de referência: SBBR, alternados regionais e destinos conhecidos.
 */

/** Rumos verdadeiros das cabeceiras 11 e 29 de Brasília. */
export const SBBR_RUNWAY_HEADING_11 = 88;
export const SBBR_RUNWAY_HEADING_29 = 268;

export const SBBR = Object.freeze({
  icao: "SBBR",
  name: "Brasília (Pres. Juscelino Kubitschek)",
  city: "Brasília",
  lat: -15.8711,
  lon: -47.9186,
  elevFt: 3497,
  // Cabeceiras 11L/29R (Norte) e 11R/29L (Sul), medidas na imagem de satélite
  // (ponto 1 = cabeceira 11, a oeste; ponto 2 = cabeceira 29, a leste).
  // A pista norte é mais curta e começa mais a leste que a sul.
  runways: Object.freeze([
    { name1: "11L", name2: "29R", lat1: -15.86355, lon1: -47.92760, lat2: -15.86174, lon2: -47.89921 },
    { name1: "11R", name2: "29L", lat1: -15.88063, lon1: -47.94006, lat2: -15.87877, lon2: -47.91064 }
  ])
});

export const REGIONAL_AIRPORTS = Object.freeze({
  SBGO: { icao: "SBGO", name: "Goiânia (Santa Genoveva)", city: "Goiânia", lat: -16.6320, lon: -49.2207, elevFt: 2450 },
  SBCF: { icao: "SBCF", name: "Confins (BH International)", city: "Confins/BH", lat: -19.6244, lon: -43.9719, elevFt: 2715 },
  SBUL: { icao: "SBUL", name: "Uberlândia (Ten. Cel. Av. César Bombonato)", city: "Uberlândia", lat: -18.8836, lon: -48.2253, elevFt: 3094 },
  SBPJ: { icao: "SBPJ", name: "Palmas (Brig. Lysias Rodrigues)", city: "Palmas", lat: -10.2915, lon: -48.3570, elevFt: 774 }
});

/** SBBR + alternados, na ordem em que aparecem no mapa. */
export const MONITORED_AIRPORTS = Object.freeze([SBBR, ...Object.values(REGIONAL_AIRPORTS)]);

/** Estações consultadas no METAR. */
export const METAR_STATION_IDS = Object.freeze(MONITORED_AIRPORTS.map((apt) => apt.icao));

/** Códigos IATA exibidos nos pins do mapa. */
export const IATA_BY_ICAO = Object.freeze({ SBBR: "BSB", SBGO: "GYN", SBCF: "CNF", SBUL: "UDI", SBPJ: "PMW" });

/** Coordenadas usadas para calcular progresso de rota e vetor até o destino. */
export const AIRPORTS_LOOKUP = Object.freeze({
  SBBR,
  ...REGIONAL_AIRPORTS,
  SBGR: { icao: "SBGR", city: "Guarulhos", lat: -23.4356, lon: -46.4731 },
  SBSP: { icao: "SBSP", city: "Congonhas", lat: -23.6261, lon: -46.6564 },
  SBGL: { icao: "SBGL", city: "Galeão/Rio", lat: -22.8099, lon: -43.2505 },
  SBRJ: { icao: "SBRJ", city: "Santos Dumont", lat: -22.9105, lon: -43.1631 },
  SBKP: { icao: "SBKP", city: "Viracopos", lat: -23.0074, lon: -47.1345 },
  SBSV: { icao: "SBSV", city: "Salvador", lat: -12.9086, lon: -38.3225 },
  SBRF: { icao: "SBRF", city: "Recife", lat: -8.1265, lon: -34.9236 },
  SBFZ: { icao: "SBFZ", city: "Fortaleza", lat: -3.7763, lon: -38.5326 },
  SBBE: { icao: "SBBE", city: "Belém", lat: -1.3792, lon: -48.4763 },
  SBEG: { icao: "SBEG", city: "Manaus", lat: -3.0386, lon: -60.0497 },
  SBBV: { icao: "SBBV", city: "Boa Vista", lat: 2.8463, lon: -60.6901 },
  SBCT: { icao: "SBCT", city: "Curitiba", lat: -25.5285, lon: -49.1758 },
  SBPA: { icao: "SBPA", city: "Porto Alegre", lat: -29.9944, lon: -51.1714 },
  SBFL: { icao: "SBFL", city: "Florianópolis", lat: -27.6703, lon: -48.5525 },
  SBCY: { icao: "SBCY", city: "Cuiabá", lat: -15.6529, lon: -56.1167 },
  SBCG: { icao: "SBCG", city: "Campo Grande", lat: -20.4687, lon: -54.6725 },
  SBRP: { icao: "SBRP", city: "Ribeirão Preto", lat: -21.1364, lon: -47.7767 },
  SBSR: { icao: "SBSR", city: "São José do Rio Preto", lat: -20.8166, lon: -49.4065 },
  SBMO: { icao: "SBMO", city: "Maceió", lat: -9.5108, lon: -35.7917 },
  SBSG: { icao: "SBSG", city: "Natal", lat: -5.7681, lon: -35.3761 },
  SBTE: { icao: "SBTE", city: "Teresina", lat: -5.0599, lon: -42.8235 },
  SBSL: { icao: "SBSL", city: "São Luís", lat: -2.5854, lon: -44.2341 },
  SBLO: { icao: "SBLO", city: "Londrina", lat: -23.3336, lon: -51.1301 },
  SBMG: { icao: "SBMG", city: "Maringá", lat: -23.4794, lon: -52.0122 },
  SBFI: { icao: "SBFI", city: "Foz do Iguaçu", lat: -25.5962, lon: -54.4872 },
  SBVT: { icao: "SBVT", city: "Vitória", lat: -20.2581, lon: -40.2864 },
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
