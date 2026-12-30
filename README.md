# Flight on time — Radar de Órbitas e Arremetidas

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
- **Motor Heurístico de Detecção (2 Regras)** — calibrado em Brasília; em outras bases os limites de altitude mantêm a mesma altura sobre a pista:
  - `GO_AROUND` — Voos que descem na final da pista da base e voltam a subir sem pousar, mesmo com curva cedo, leituras espaçadas ou fonte sem razão de subida. O voo fica marcado até pousar (ou 15 min). O app precisa ter visto a aproximação: as trilhas dos últimos 6 min ficam salvas no aparelho para sobreviver a um recarregamento.
  - `HOLDING` — Órbitas de espera em circuito fechado entre 30 e 87 NM (excluindo curvas de STAR e o tráfego normal de aeroportos vizinhos, como Goiânia para Brasília).
- **Filtro por Companhia Aérea**:
  - Filtragem sincronizada entre mapa e lista de voos (`LATAM`, `GOL`, `Azul`, `Voepass`, `Internacionais`, `Cargueiros`, `FAB`, `Executiva`).
- **Aba Torre — Escuta VHF Real em Segundo Plano**:
  - Mini-player persistente que continua tocando ao trocar de aba, conectado a receptores VHF reais (ex.: **Centro Brasília `128.500 MHz`**, **Brasília Setor `134.000 MHz`**, SP, Curitiba e Campinas) via proxy `/api/atc-stream`, suporte a YouTube Live/Icecast e *Auto-Ducking* automático durante alertas.
- **Simulador de Cenário Real**:
  - Botão **⚡ Simular Alertas** para testar tempestade `CB/TS` na base com arremetidas e esperas (o cenário é girado para o eixo da pista da base).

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

## Painel de Administração (CRUD)

Um segundo Worker (`flight-on-time-admin`, em outro endereço) permite **criar, editar e excluir** as **estações VHF** do rádio e os **avisos** que aparecem no topo do site, com **auditoria** de tudo (quem, o quê e quando). Os dados ficam num banco **Cloudflare D1** (gratuito). O site público só **lê** esses dados e, sem banco, usa a lista embutida de estações.

### Testar localmente

```bash
cp .dev.vars.example .dev.vars   # modo local: libera o painel só em localhost
npm run db:migrate:local         # cria as tabelas no banco local
npm run dev                      # site em http://127.0.0.1:8787
npm run dev:admin                # painel em http://127.0.0.1:8788
```

### Colocar em produção

1. Criar as tabelas no banco (o banco `flight-on-time` já existe e está ligado nos dois arquivos de configuração):
   ```bash
   npm run db:migrate
   ```
2. Publicar o painel: `npm run deploy:admin` (endereço `https://flight-on-time-admin.<sua-conta>.workers.dev`).
3. Proteger com o **Cloudflare Access** (Zero Trust, grátis até 50 pessoas): no painel do Cloudflare, abra o Worker `flight-on-time-admin` → Settings → Domains & Routes → `workers.dev` → **Enable Cloudflare Access**, e deixe só o seu e-mail na política. Anote o **Application Audience (AUD)** e o domínio da equipe (`suaequipe.cloudflareaccess.com`).
4. Informar esses dados ao painel (segredos, nunca no repositório):
   ```bash
   npx wrangler secret put ACCESS_TEAM_DOMAIN -c wrangler.admin.toml
   npx wrangler secret put ACCESS_AUD -c wrangler.admin.toml
   npx wrangler secret put ADMIN_EMAILS -c wrangler.admin.toml
   ```

Sem os três segredos o painel responde **503 e fica fechado**.

## Aplicativo Android Nativo (`.apk` Autônomo)

A pasta `android/` contém um aplicativo Android nativo em Kotlin que roda **100% no celular** sem precisar manter o PC ligado (consulta diretamente Flightradar24, ADSB.fi, ADSB.lol, AviationWeather e os fluxos VHF reais em segundo plano, além de enviar notificações nativas do Android).

### Widgets da tela inicial

Segure um espaço vazio da tela inicial → **Widgets** → **Flight on time**:

- **METAR da base** — risco, vento, visibilidade, temperatura e QNH da base escolhida no app. Funciona com o app fechado: atualiza a cada 30 min ou pelo botão do widget.
- **Últimos alertas** — até 5 arremetidas e órbitas, com a hora da última leitura. A detecção roda no app: com ele fechado, o widget mantém os últimos dados.

Os dois têm a logo do app e a da Sylva e podem ser redimensionados: em 4x1 mostram o essencial numa linha; maiores, os detalhes.

### Como baixar o `.apk` compilado pelo GitHub Actions

1. Faça o `git push` para o repositório no GitHub.
2. Acesse a aba **Actions** do repositório no GitHub e abra o workflow **Build Android APK**.
3. Quando concluir, o APK fica na última release do GitHub; o botão **Baixar APK** do app leva direto a ele (`/Flight-on-time.apk`).
4. Instale no celular Android (autorizando a instalação de fontes desconhecidas).

### Assinatura do APK

O Android só atualiza um app por cima do outro se os dois tiverem a mesma assinatura. A chave é criada uma vez, no computador do dono do app, e fica nos segredos do GitHub (nunca no repositório):

1. `tools/create-android-key.sh` — cria a chave e a senha em `~/FlightOnTime-chave`. Guarde uma cópia dessa pasta: sem ela, quem já tem o app precisará desinstalar para atualizar.
2. No GitHub, em **Settings → Secrets and variables → Actions → New repository secret**, cadastre:
   - `ANDROID_KEYSTORE_BASE64` — copiado com `tools/create-android-key.sh chave`.
   - `ANDROID_KEYSTORE_PASSWORD` — copiado com `tools/create-android-key.sh senha`.
3. Em **Actions → Build Android APK → Run workflow**, gere o APK.

Sem os segredos, o APK é gerado com uma assinatura diferente a cada vez e o workflow mostra um aviso.

## Estrutura de Arquivos

- `wrangler.toml` e `package.json` — Configuração do Cloudflare Worker e scripts (`dev`, `deploy`, `test`, `catalog`, `dev:admin`, `deploy:admin`, `db:migrate`).
- `wrangler.admin.toml` e `admin/` — Worker e página do painel de administração.
- `worker/src/` — Servidor (API) em JavaScript:
  - `index.js` — Roteador: tabela "MÉTODO caminho" → ação, limite de requisições e repasse do resto para os arquivos estáticos.
  - `config.js` — Constantes (limites, tempos de cache, cabeçalhos de segurança, links do APK).
  - `infra/` — Respostas e chamadas HTTP, cache em memória com validade e limitadores (taxa e streams).
  - `domain/airports.js` — Área monitorada por base, estações METAR e IATA → ICAO (usa o mesmo catálogo do Web App).
  - `admin.js` — Worker do painel: login, rotas do CRUD (`/api/admin/*`) e entrega da página do painel.
  - `domain/admin-records.js` — Regras e validação das estações e avisos (inclusive o filtro de links seguros).
  - `data/admin-repository.js` — Consultas ao banco D1 (sempre com parâmetros) e auditoria no mesmo lote de cada alteração.
  - `services/` — Um serviço por recurso: `adsb-service` (+ `adsb-normalizers`), `metar-service`, `route-service`, `atc-service` (status e repasse do áudio VHF), `station-catalog` (estações e avisos publicados, com lista embutida de reserva) e `apk-service` (status e link da release).
- `worker/migrations/` — Tabelas do banco D1 (estações, avisos e auditoria).
- `worker/test/` — Testes do servidor e do painel (`npm test`, com o executor nativo do Node; o D1 é simulado com o SQLite do Node).
- `public/` — Web App / PWA servido como estático:
  - `index.html`, `styles.css`, `manifest.json`, `sw.js`, ícones e `_headers` (cabeçalhos de segurança dos estáticos).
  - `js/` — Front-end em módulos ES nativos (sem etapa de build), carregado por `js/main.js`:
    - `config/` — dados fixos: aeroportos (catálogo gerado), companhias aéreas e filtros, tipos de alerta, canais VHF e camadas do mapa.
    - `utils/` — funções puras de geodésia, formatação, DOM e ponte Android (`window.AndroidBridge`).
    - `data/` — acesso a dados: ADS-B, rotas, METAR, status do APK e o CRUD das configurações do usuário (`LocalDocumentRepository` sobre o `localStorage`).
    - `domain/` — regras de negócio sem DOM: detecção de órbitas e arremetidas (`FlightTrackerEngine`), simulador, meteorologia/pista ativa e o esquema das configurações.
    - `services/` — alertas sonoros, voz e notificações (`AlertDispatcher`) e tela sempre acesa.
    - `ui/` — telas: mapa radar (Leaflet ou Canvas), rádio VHF, painéis, cartão do voo, modal do APK e tela de carregamento.
    - `app.js` — controlador principal (`FlightOnTimeApp`), exposto em `window.bsbApp` para depuração.
- `tools/create-android-key.sh` — Cria a chave de assinatura do APK (fora do repositório).
- `tools/build-airport-catalog.mjs` — Gera o catálogo de aeroportos (Web App, servidor e Android) a partir do OurAirports.
- `android/` — Projeto Android nativo (WebView com o Web App + API local no aparelho, configuração Gradle). Código em `app/src/main/java/br/com/bsbalternados/radar/`:
  - `MainActivity.kt` — Tela única: monta a WebView, liga as peças e trata o botão Voltar.
  - `config/` — Endereço interno da WebView, área monitorada por base (`MonitorArea`), catálogo de aeroportos gerado e conversão IATA → ICAO.
  - `data/` — Dados sem dependência do Android: cliente HTTP (`http/`), fontes ADS-B com normalização e mesclagem (`adsb/`), METAR (`metar/`) e áudio dos receptores VHF (`atc/`).
  - `web/` — `LocalApiRouter` (rotas `/api/*` atendidas no aparelho), `RadarWebViewClient` (assets, API ou navegador externo), `AndroidBridge` (`window.AndroidBridge`) e configurações de segurança da WebView.
  - `widget/` — Widgets da tela inicial: METAR da base e últimos alertas (dados enviados por `js/services/widget-publisher.js`).
  - `notifications/` e `power/` — Notificações de alerta e wake lock para o monitoramento continuar com a tela apagada.
- `.github/workflows/android-apk.yml` — Testes e compilação automática do `.apk` no GitHub Actions (em pull requests, sem publicar).
- `.github/workflows/cloudflare-deploy.yml` — Testes e deploy automático no Cloudflare.

## Segurança

- Só a pasta `public/` vira site; o código do servidor, `android/`, `tools/` e `.git/` não são publicados.
- Cabeçalhos de segurança (CSP, `X-Frame-Options`, `nosniff`, HSTS) nos estáticos (`public/_headers`) e na API (`worker/src/config.js`).
- Limite de requisições por IP nas rotas `/api/*` (120/min) e de 2 streams VHF simultâneos por IP; o corpo do `POST /api/routes` é validado (tipo, tamanho, callsign e coordenadas).
- Segredos (como `ADSBLOL_API_KEY`) ficam no Cloudflare (`wrangler secret`), nunca no repositório.
- Dados das APIs externas são escapados antes de entrar no HTML (proteção contra XSS) e o Leaflet é carregado com verificação de integridade (SRI).
- **Painel de administração:**
  - Fica num Worker separado; o site público não tem nenhuma rota de escrita.
  - Login pelo Cloudflare Access, e o Worker confere o token por conta própria: assinatura RS256, emissor, público (AUD), validade e lista `ADMIN_EMAILS`. Sem configuração, o painel fica fechado (503).
  - Toda requisição passa pelo login, inclusive a página do painel.
  - Alterações exigem mesma origem e JSON (proteção contra CSRF) e têm limite de 60 por minuto por pessoa.
  - Todos os campos são validados (tamanho, formato, faixa de frequência), e as consultas SQL usam parâmetros, sem montar texto.
  - Links de áudio só são aceitos em https com domínio público (sem IP, localhost ou rede interna), conferidos de novo na leitura.
  - Edições simultâneas são recusadas (409) em vez de uma apagar a outra, e cada alteração grava a auditoria na mesma transação.
  - A página do painel tem CSP rígida (sem script externo nem embutido), não guarda cache e não é indexada.
