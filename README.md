# Flight on time — Radar de Alternados

Aplicativo Web / PWA de monitoramento aéreo em tempo real para **os aeroportos do Brasil com voos regulares** (128 bases), com **Brasília (`SBBR`) como favorito e padrão**. Alertas sonoros, visuais, por voz e notificações quando aeronaves alternam, arremetem ou entram em órbita de espera na base escolhida.

## Funcionalidades Principais

- **Tela de boas-vindas e escolha da base**:
  - Ao abrir, o app carrega o sistema e mostra uma caixa para escolher a base a acompanhar: favoritos no topo (Brasília sempre primeiro, fixa), busca por cidade, ICAO ou IATA e ★ para favoritar outras.
  - A base pode ser trocada a qualquer momento pelo botão com o código ICAO no cabeçalho. Radar, METAR, pistas, alertas e simulação seguem a base escolhida.
  - Catálogo gerado do [OurAirports](https://ourairports.com/data/) (domínio público) por `tools/build_airport_catalog.py`; as pistas de Brasília foram medidas no satélite.
- **Mapa estilo Flightradar24 (4 camadas)**:
  - **FR24 Satélite Híbrido** (padrão: satélite com rótulos de cidades/fronteiras), **FR24 Relevo**, **FR24 Claro** e **ATC Escuro**, além de fallback em Canvas HTML5 para uso offline.
  - Pistas da base com cones de aproximação de 10 NM (quando as duas cabeceiras têm coordenadas medidas), anéis de alcance (`30`, `87` e `180` NM), silhuetas SVG por porte da aeronave e trilhas coloridas por altitude.
- **Agregação Paralela de 4 Fontes ADS-B**:
  - Consulta simultaneamente **Flightradar24**, **ADSB.fi**, **ADSB.lol** e **OpenSky Network** num raio de 250 NM da base (`/api/adsb?base=ICAO`), com deduplicação por ICAO hex/callsign e conversão automática de rotas IATA → ICAO.
- **METAR ao Vivo (`AviationWeather`)**:
  - Boletins da base e de até 4 aeroportos vizinhos (em Brasília: `SBGO`, `SBCF`, `SBUL` e `SBPJ`), estimando a cabeceira ativa e o risco meteorológico de alternância (`BAIXO`, `MODERADO`, `ALTO - CB/TS`).
- **Motor Heurístico de Detecção (4 Regras)** — calibrado em Brasília; em outras bases os limites de altitude mantêm a mesma altura sobre a pista:
  - `DIVERT_FROM_BASE` — Voos com plano para a base que chegam à aproximação e seguem para outro aeroporto.
  - `DIVERT_TO_BASE` — Voos com plano para outro destino que descem para pousar na base.
  - `GO_AROUND` — Arremetidas alinhadas ao eixo das pistas da base (com exclusão de decolagens).
  - `HOLDING` — Órbitas de espera em circuito fechado entre 30 e 87 NM (excluindo curvas de STAR e o tráfego normal de aeroportos vizinhos, como Goiânia para Brasília).
- **Filtro por Companhia Aérea**:
  - Filtragem sincronizada entre mapa e lista de voos (`LATAM`, `GOL`, `Azul`, `Voepass`, `Internacionais`, `Cargueiros`, `FAB`, `Executiva`).
- **Aba Torre — Escuta VHF Real em Segundo Plano**:
  - Mini-player persistente que continua tocando ao trocar de aba, conectado a receptores VHF reais (ex.: **Centro Brasília `128.500 MHz`**, **Brasília Setor `134.000 MHz`**, SP, Curitiba e Campinas) via proxy `/api/atc-stream`, suporte a YouTube Live/Icecast e *Auto-Ducking* automático durante alertas.
- **Simulador de Cenário Real**:
  - Botão **⚡ Simular Alertas** para testar tempestade `CB/TS` na base com arremetidas, esperas e alternados (o cenário é girado para o eixo da pista da base).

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

- `server.py` — Ponto de entrada (`python3 server.py [porta]`); a implementação fica em `backend/`.
- `backend/` — Servidor HTTP multithreaded + proxy paralelo ADS-B, METAR e streaming VHF, organizado em camadas:
  - `config.py` — Configuração via variáveis de ambiente (`Settings`) e constantes (limites, CSP, allowlist).
  - `infra/` — Utilitários técnicos: cliente HTTP, cache com TTL, limitadores (taxa e streams), arquivos estáticos em memória (gzip + ETag), git, log e rede.
  - `domain/` — Dados de referência: aeroportos (IATA → ICAO, área monitorada) e estações VHF.
  - `services/` — Um serviço por recurso da API: `adsb_service` (+ `adsb_normalizers`), `metar_service`, `route_service`, `atc_service` e `apk_service`.
  - `web/` — `router.py` (tabela método + caminho), `controllers.py` (rotas `/api/*`) e `handler.py` (HTTP, estáticos, cabeçalhos de segurança).
  - `app.py` — Monta serviços, rotas e o servidor.
- `index.html` — Estrutura do Web App / PWA (mapa radar, painel lateral com 5 abas e mini-player VHF).
- `styles.css` — Tema aeronáutico escuro, marcadores FR24 e layout responsivo.
- `js/` — Front-end em módulos ES nativos (sem etapa de build), carregado por `js/main.js`:
  - `config/` — dados fixos: aeroportos, companhias aéreas e filtros, tipos de alerta, canais VHF e camadas do mapa.
  - `utils/` — funções puras de geodésia, formatação, DOM e ponte Android (`window.AndroidBridge`).
  - `data/` — acesso a dados: ADS-B, rotas, METAR, status do servidor/APK e o CRUD das configurações do usuário (`LocalDocumentRepository` sobre o `localStorage`: criar, ler, atualizar e apagar/restaurar o padrão).
  - `domain/` — regras de negócio sem DOM: detecção de órbitas, arremetidas e alternados (`FlightTrackerEngine` e `divert-detector.js`), simulador (`SimulationEngine`), meteorologia/pista ativa, o esquema das configurações (`settings.js`: padrões, limites e validação).
  - `services/` — alertas sonoros, voz e notificações (`AlertDispatcher`) e tela sempre acesa (`ScreenWakeLock`).
  - `ui/` — telas: mapa radar (Leaflet ou Canvas), rádio VHF (`atc/`), painéis de alertas, voos, estilos e camadas do mapa (aba Mapa), METAR e regras, cartão do voo, modal do APK e tela de carregamento.
  - `app.js` — controlador principal (`FlightOnTimeApp`) que liga tudo; fica exposto em `window.bsbApp` para depuração.
  - Os módulos precisam ser servidos por HTTP(S) (servidor local, Render ou WebView do Android); abrir o `index.html` direto do disco (`file://`) não funciona.
- `manifest.json`, `sw.js`, `icon.svg` — Configuração PWA instalável e notificações.
- `android/` — Projeto Android nativo (WebView com o Web App + API local no aparelho, configuração Gradle). Código em `app/src/main/java/br/com/bsbalternados/radar/`:
  - `MainActivity.kt` — Tela única: monta a WebView, liga as peças e trata o botão Voltar.
  - `config/` — Endereço interno da WebView, área monitorada por base (`MonitorArea`), catálogo de aeroportos gerado e conversão IATA → ICAO.
  - `data/` — Dados sem dependência do Android: cliente HTTP (`http/`), fontes ADS-B com normalização e mesclagem (`adsb/`), METAR (`metar/`) e áudio dos receptores VHF (`atc/`).
  - `web/` — `LocalApiRouter` (rotas `/api/*` atendidas no aparelho), `RadarWebViewClient` (assets, API ou navegador externo), `AndroidBridge` (`window.AndroidBridge`) e configurações de segurança da WebView.
  - `notifications/` e `power/` — Notificações de alerta e wake lock para o monitoramento continuar com a tela apagada.
- `.github/workflows/android-apk.yml` — Compilação automática do `.apk` no GitHub Actions.

## Segurança

- O servidor só entrega os arquivos públicos do app (`index.html`, os módulos de `js/`, `styles.css`, `sw.js`, `manifest.json`, ícones e o APK). Código-fonte (incluindo `backend/`), `.git/`, `.env` e a pasta `android/` não são acessíveis pela web.
- Cabeçalhos de segurança (CSP, `X-Frame-Options`, `nosniff`, HSTS no Render) em todas as respostas.
- Limite de requisições por IP nas rotas `/api/*` (padrão 120/min, ajustável via `RATE_LIMIT_PER_MIN`) e limite de streams VHF simultâneos (`MAX_ATC_STREAMS`).
- A sincronização do APK via `git fetch` só roda quando a requisição vem do próprio PC (`localhost`) e fica desligada no Render (`ALLOW_APK_GIT_SYNC=0`).
- Dados das APIs externas são escapados antes de entrar no HTML (proteção contra XSS) e o Leaflet é carregado com verificação de integridade (SRI).
