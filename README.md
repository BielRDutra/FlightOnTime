# Flight on time — Alerta SBBR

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

## Como Executar Localmente (PC)

Pré-requisito: apenas **Python 3.9+** (sem dependências externas).

```bash
python3 server.py 8080
```

Depois, abra no navegador:

```
http://localhost:8080
```

## Aplicativo Android Nativo (`.apk` Autônomo)

A pasta `android/` contém um aplicativo Android nativo em Kotlin que roda **100% no celular** sem precisar manter o PC ligado (consulta diretamente Flightradar24, ADSB.fi, ADSB.lol, OpenSky, AviationWeather e os fluxos VHF reais em segundo plano, além de enviar notificações nativas do Android).

### Como baixar o `.apk` compilado pelo GitHub Actions

1. Faça o `git push` para o repositório no GitHub.
2. Acesse a aba **Actions** do repositório no GitHub e abra o workflow **Build Android APK**.
3. Quando concluir, baixe o artefato **`Flight-on-time-APK`** na parte inferior da página.
4. Descompacte o `.zip`, transfira o arquivo `app-debug.apk` para o celular Android e instale (autorizando a instalação de fontes desconhecidas).

## Estrutura de Arquivos

- `server.py` — Servidor HTTP multithreaded + proxy paralelo ADS-B, METAR e streaming `/api/atc-stream`.
- `index.html` — Estrutura do Web App / PWA (mapa radar, painel lateral com 4 abas e mini-player VHF).
- `styles.css` — Tema aeronáutico escuro, marcadores FR24 e layout responsivo.
- `app.js` — Motor geodésico/heurístico (`FlightTrackerEngine`), controlador de mapa (`RadarMapController`), rádio VHF (`AtcRadioController`), alertas (`AlertDispatcher` com ponte Android) e simulador (`SimulationEngine`).
- `manifest.json`, `sw.js`, `icon.svg` — Configuração PWA instalável e notificações.
- `android/` — Projeto Android nativo (`MainActivity.kt`, `RadarNativeApi.kt` e configuração Gradle).
- `.github/workflows/android-apk.yml` — Compilação automática do `.apk` no GitHub Actions.

## Segurança

- O servidor só entrega os arquivos públicos do app (`index.html`, `app.js`, `styles.css`, `sw.js`, `manifest.json`, ícones e o APK). Código-fonte, `.git/`, `.env` e a pasta `android/` não são acessíveis pela web.
- Cabeçalhos de segurança (CSP, `X-Frame-Options`, `nosniff`, HSTS no Render) em todas as respostas.
- Limite de requisições por IP nas rotas `/api/*` (padrão 120/min, ajustável via `RATE_LIMIT_PER_MIN`) e limite de streams VHF simultâneos (`MAX_ATC_STREAMS`).
- A sincronização do APK via `git fetch` só roda quando a requisição vem do próprio PC (`localhost`) e fica desligada no Render (`ALLOW_APK_GIT_SYNC=0`).
- Dados das APIs externas são escapados antes de entrar no HTML (proteção contra XSS) e o Leaflet é carregado com verificação de integridade (SRI).
