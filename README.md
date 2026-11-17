# BSB Alternados Radar — Alerta SBBR

Aplicativo Web / PWA de monitoramento aéreo em tempo real para a **TMA Brasília (`SBBR`)** e seus principais aeroportos alternados (`SBGO` Goiânia, `SBCF` Confins, `SBUL` Uberlândia e `SBPJ` Palmas), com alertas sonoros, visuais, por voz e notificações quando aeronaves alternam, arremetem ou entram em órbita de espera.

## Funcionalidades Principais

- **Mapa estilo Flightradar24 (4 camadas)**:
  - **FR24 Satélite Híbrido** (padrão: satélite com rótulos de cidades/fronteiras), **FR24 Relevo**, **FR24 Claro** e **ATC Escuro**, além de fallback em Canvas HTML5 para uso offline.
  - Pistas `11L/29R` e `11R/29L` de Brasília com cones de aproximação de 10 NM, anéis de alcance (`30`, `87` e `180` NM), silhuetas SVG por porte da aeronave e trilhas coloridas por altitude.
- **Agregação Paralela de 4 Fontes ADS-B**:
  - Consulta simultaneamente **Flightradar24**, **ADSB.fi**, **ADSB.lol** e **OpenSky Network** com deduplicação por ICAO hex/callsign e conversão automática de rotas IATA → ICAO.
- **METAR ao Vivo (`AviationWeather`)**:
  - Exibe boletins atualizados de `SBBR`, `SBGO`, `SBCF`, `SBUL` e `SBPJ`, estimando a cabeceira ativa em Brasília e o risco meteorológico de alternância (`BAIXO`, `MODERADO`, `ALTO - CB/TS`).
- **Motor Heurístico de Detecção (4 Regras Refinadas)**:
  - `DIVERT_FROM_SBBR` — Voos para Brasília que mudam de rota após aproximação/espera rumo a `SBGO`, `SBCF`, `SBUL` ou `SBPJ`.
  - `DIVERT_TO_SBBR` — Voos de outros destinos que quebram drasticamente o plano de voo original e iniciam aproximação terminal para `SBBR`.
  - `GO_AROUND_SBBR` — Arremetidas alinhadas ao eixo das pistas `11/29` (com exclusão de decolagens).
  - `HOLDING_SBBR` — Órbitas de espera em circuito fechado (excluindo curvas de procedimento STAR).
- **Filtro por Companhia Aérea**:
  - Filtragem sincronizada entre mapa e lista de voos (`LATAM`, `GOL`, `Azul`, `Voepass`, `Internacionais`, `Cargueiros`, `FAB`, `Executiva`).
- **Aba Torre — Escuta VHF Real em Segundo Plano**:
  - Mini-player persistente que continua tocando ao trocar de aba, conectado a receptores VHF reais (ex.: **Centro Brasília `128.500 MHz`**, **Brasília Setor `134.000 MHz`**, SP, Curitiba e Campinas) via proxy `/api/atc-stream`, suporte a YouTube Live/Icecast e *Auto-Ducking* automático durante alertas.
- **Simulador de Cenário Real**:
  - Botão **⚡ Simular Cenário de Alternados** para testar tempestade `CB/TS` em Brasília com arremetida, esperas e desvios.

## Como Executar Localmente

Pré-requisito: apenas **Python 3.9+** (sem dependências externas).

```bash
python3 server.py 8080
```

Depois, abra no navegador:

```
http://localhost:8080
```

## Estrutura de Arquivos

- `server.py` — Servidor HTTP multithreaded + proxy paralelo ADS-B, METAR e streaming `/api/atc-stream`.
- `index.html` — Estrutura do Web App / PWA (mapa radar, painel lateral com 4 abas e mini-player VHF).
- `styles.css` — Tema aeronáutico escuro, marcadores FR24 e layout responsivo.
- `app.js` — Motor geodésico/heurístico (`FlightTrackerEngine`), controlador de mapa (`RadarMapController`), rádio VHF (`AtcRadioController`), alertas (`AlertDispatcher`) e simulador (`SimulationEngine`).
- `manifest.json`, `sw.js`, `icon.svg` — Configuração PWA instalável e notificações.
