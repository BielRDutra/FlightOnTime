# Flight on time — Radar de Alternados

Aplicativo Web / PWA de monitoramento aéreo em tempo real para **os aeroportos do Brasil com voos regulares** (128 bases), com **Brasília (`SBBR`) como favorito e padrão**. Alertas sonoros, visuais, por voz e notificações quando aeronaves alternam, arremetem ou entram em órbita de espera na base escolhida.

## Funcionalidades Principais

- **Tela de boas-vindas e escolha da base**:
  - Ao abrir, o app carrega o sistema e mostra uma caixa para escolher a base a acompanhar: favoritos no topo (Brasília sempre primeiro, fixa), busca por cidade, ICAO ou IATA e ★ para favoritar outras.
  - A base pode ser trocada a qualquer momento pelo botão com o código ICAO no cabeçalho. Radar, METAR, pistas, alertas e simulação seguem a base escolhida.
  - Catálogo gerado do [OurAirports](https://ourairports.com/data/) (domínio público) por `tools/build-airport-catalog.mjs` (`npm run catalog -- <pasta>`); as pistas de Brasília foram medidas no satélite.
- **Mapa radar (6 camadas)**:
  - **Satélite Aviônico** (padrão), **Relevo 3D**, **Relevo Curvas**, **Topográfico**, **ATC Escuro** e **Ruas Claro** (Esri e OpenTopoMap, com os créditos exigidos no canto do mapa), além de fallback em Canvas HTML5 para uso offline.
  - Pistas da base com cones de aproximação de 10 NM (quando as duas cabeceiras têm coordenadas medidas), anéis de alcance (`30`, `87` e `180` NM), silhuetas SVG por porte da aeronave e trilhas coloridas por altitude.
- **Três fontes ADS-B em paralelo**:
  - **Flightradar24** (maior cobertura no Brasil e origem/destino dos voos), **[adsb.fi](https://adsb.fi)** e **[adsb.lol](https://adsb.lol)** (ODbL 1.0), num raio de 250 NM da base (`/api/adsb?base=ICAO`), com deduplicação por ICAO hex/callsign e conversão de rotas IATA → ICAO. Os créditos aparecem no canto do mapa. A adsb.fi recusa pedidos vindos do Cloudflare (HTTP 403), então no site publicado o radar usa FR24 + adsb.lol; o app Android consulta as três direto do celular.
  - O feed do Flightradar24 usado aqui não é a API oficial (paga); o uso segue por conta e risco do dono do app.
  - A adsb.lol permite 500 consultas/dia por IP sem chave: defina o segredo `ADSBLOL_API_KEY` (chave gratuita em https://www.adsb.lol/mmb). Quando uma fonte responde 429, ela fica em pausa pelo tempo pedido e as outras seguem.
- **METAR ao Vivo (`AviationWeather`)**:
  - Faixa com a base, os vizinhos e as principais bases do Brasil (grande porte + capitais), com o pior tempo primeiro; o METAR da base estima a cabeceira ativa e o risco meteorológico (`BAIXO`, `MODERADO`, `ALTO - CB/TS`).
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

## Servidor no Cloudflare Workers (JavaScript)

O app inteiro é JavaScript: o Web App fica em `public/` (servido como arquivos estáticos pelo Cloudflare) e a API (`/api/*`) roda num Cloudflare Worker em `worker/`. O plano gratuito do Workers atende o app (100 mil requisições/dia).

Pré-requisito: **Node.js 20+**.

```bash
npm install
npm run dev      # app + API em http://localhost:8787
npm test         # testes do servidor
```

### Publicar (deploy)

1. Crie uma conta gratuita no Cloudflare e rode `npx wrangler login` uma vez.
2. `npm run deploy` publica em `https://flight-on-time.<sua-conta>.workers.dev` (dá para ligar um domínio próprio no painel).
3. Chave da adsb.lol (opcional, recomendada): `npx wrangler secret put ADSBLOL_API_KEY`.

Deploy automático: o workflow **Deploy Cloudflare** publica a cada push no `main` quando os segredos `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID` existem no repositório (Settings → Secrets and variables → Actions). Sem eles, o workflow só roda os testes.

## Aplicativo Android Nativo (`.apk` Autônomo)

A pasta `android/` contém um aplicativo Android nativo em Kotlin que roda **100% no celular** sem precisar manter o PC ligado (consulta diretamente Flightradar24, ADSB.fi, ADSB.lol, AviationWeather e os fluxos VHF reais em segundo plano, além de enviar notificações nativas do Android).

### Como baixar o `.apk` compilado pelo GitHub Actions

1. Faça o `git push` para o repositório no GitHub.
2. Acesse a aba **Actions** do repositório no GitHub e abra o workflow **Build Android APK**.
3. Quando concluir, o APK fica na última release do GitHub; o botão **Baixar APK** do app leva direto a ele (`/Flight-on-time.apk`).
4. Instale no celular Android (autorizando a instalação de fontes desconhecidas).

## Estrutura de Arquivos

- `wrangler.toml` e `package.json` — Configuração do Cloudflare Worker e scripts (`dev`, `deploy`, `test`, `catalog`).
- `worker/src/` — Servidor (API) em JavaScript:
  - `index.js` — Roteador: tabela "MÉTODO caminho" → ação, limite de requisições e repasse do resto para os arquivos estáticos.
  - `config.js` — Constantes (limites, tempos de cache, cabeçalhos de segurança, links do APK).
  - `infra/` — Respostas e chamadas HTTP, cache em memória com validade e limitadores (taxa e streams).
  - `domain/airports.js` — Área monitorada por base, estações METAR e IATA → ICAO (usa o mesmo catálogo do Web App).
  - `services/` — Um serviço por recurso: `adsb-service` (+ `adsb-normalizers`), `metar-service`, `route-service`, `atc-service` (status e repasse do áudio VHF) e `apk-service` (status e link da release).
- `worker/test/` — Testes do servidor (`npm test`, com o executor nativo do Node).
- `public/` — Web App / PWA servido como estático:
  - `index.html`, `styles.css`, `manifest.json`, `sw.js`, ícones e `_headers` (cabeçalhos de segurança dos estáticos).
  - `js/` — Front-end em módulos ES nativos (sem etapa de build), carregado por `js/main.js`:
    - `config/` — dados fixos: aeroportos (catálogo gerado), companhias aéreas e filtros, tipos de alerta, canais VHF e camadas do mapa.
    - `utils/` — funções puras de geodésia, formatação, DOM e ponte Android (`window.AndroidBridge`).
    - `data/` — acesso a dados: ADS-B, rotas, METAR, status do APK e o CRUD das configurações do usuário (`LocalDocumentRepository` sobre o `localStorage`).
    - `domain/` — regras de negócio sem DOM: detecção de órbitas, arremetidas e alternados (`FlightTrackerEngine` e `divert-detector.js`), simulador, meteorologia/pista ativa e o esquema das configurações.
    - `services/` — alertas sonoros, voz e notificações (`AlertDispatcher`) e tela sempre acesa.
    - `ui/` — telas: mapa radar (Leaflet ou Canvas), rádio VHF, painéis, cartão do voo, modal do APK e tela de carregamento.
    - `app.js` — controlador principal (`FlightOnTimeApp`), exposto em `window.bsbApp` para depuração.
- `tools/build-airport-catalog.mjs` — Gera o catálogo de aeroportos (Web App, servidor e Android) a partir do OurAirports.
- `android/` — Projeto Android nativo (WebView com o Web App + API local no aparelho, configuração Gradle). Código em `app/src/main/java/br/com/bsbalternados/radar/`:
  - `MainActivity.kt` — Tela única: monta a WebView, liga as peças e trata o botão Voltar.
  - `config/` — Endereço interno da WebView, área monitorada por base (`MonitorArea`), catálogo de aeroportos gerado e conversão IATA → ICAO.
  - `data/` — Dados sem dependência do Android: cliente HTTP (`http/`), fontes ADS-B com normalização e mesclagem (`adsb/`), METAR (`metar/`) e áudio dos receptores VHF (`atc/`).
  - `web/` — `LocalApiRouter` (rotas `/api/*` atendidas no aparelho), `RadarWebViewClient` (assets, API ou navegador externo), `AndroidBridge` (`window.AndroidBridge`) e configurações de segurança da WebView.
  - `notifications/` e `power/` — Notificações de alerta e wake lock para o monitoramento continuar com a tela apagada.
- `.github/workflows/android-apk.yml` — Compilação automática do `.apk` no GitHub Actions.
- `.github/workflows/cloudflare-deploy.yml` — Testes e deploy automático no Cloudflare.

## Segurança

- Só a pasta `public/` vira site; o código do servidor, `android/`, `tools/` e `.git/` não são publicados.
- Cabeçalhos de segurança (CSP, `X-Frame-Options`, `nosniff`, HSTS) nos estáticos (`public/_headers`) e na API (`worker/src/config.js`).
- Limite de requisições por IP nas rotas `/api/*` (120/min) e de 2 streams VHF simultâneos por IP; o corpo do `POST /api/routes` é validado (tipo, tamanho, callsign e coordenadas).
- Segredos (como `ADSBLOL_API_KEY`) ficam no Cloudflare (`wrangler secret`), nunca no repositório.
- Dados das APIs externas são escapados antes de entrar no HTML (proteção contra XSS) e o Leaflet é carregado com verificação de integridade (SRI).
