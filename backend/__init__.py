"""Backend do Flight on time: servidor HTTP, proxy ADS-B/METAR e streams VHF.

Organização em camadas:

- ``config``           Configuração lida do ambiente e constantes da aplicação.
- ``infra``            Utilitários técnicos (HTTP externo, cache, limites, log).
- ``domain``           Dados de referência aeronáuticos (aeroportos, estações VHF).
- ``services``         Regras de negócio (ADS-B, METAR, rotas, VHF, APK).
- ``web``              Camada web: roteador, respostas e handler HTTP.
"""
