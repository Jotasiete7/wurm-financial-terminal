# CHANGELOG — Histórico de Melhorias e Decisões Técnicas

Este arquivo registra todas as evoluções, correções e decisões de arquitetura do **Wurm Financial Terminal**, servindo de memória contínua para desenvolvedores e LLMs.

> **Instrução para LLMs**: Ao implementar qualquer melhoria ou correção, adicione uma nova seção no topo deste histórico (`## [vX.Y.Z] — AAAA-MM-DD — Título curto`), listando **Adicionado / Alterado / Corrigido** e os **Arquivos impactados**. Não inclua nomes de personagens pessoais neste arquivo (ele faz parte do pacote compartilhável).

---

## [v3.4.0] — 2026-11-28 — Repositório GitHub 100% Offline, Bloqueio CSP de Rede e Atualizador 1-Clique

### Adicionado
- **Bloqueio Nativo de Rede via CSP (`web/index.html`)**: cabeçalho `Content-Security-Policy` com `connect-src 'none'` e `form-action 'none'`, comprovando tecnicamente no próprio motor do navegador que nenhum dado jamais é enviado para fora do PC.
- **Atualizador Local em 1 Clique (`baixar_atualizacao.bat`)**: script transparente em PowerShell que baixa a última release oficial do GitHub (`wurm-financial-terminal-latest.zip`) preservando integralmente `config.json` e `annotations.json` locais.
- **GitHub Actions Automático (`.github/workflows/release.yml`)**: executa os testes unitários a cada push na `main` e publica automaticamente `Wurm_Financial_Terminal.html` e `wurm-financial-terminal-latest.zip` na página de Releases (`releases/latest`) com base em `APP_VERSION` (`wurm_finances/__init__.py`).
- **Blindagem de Repositório (`.gitignore` + `publicar_github.bat`)**: bloqueia todos os artefatos pessoais (`wurm_finances_2026.html`, `dist/`, `pacotes/`, `config.json`, `annotations.json`, `docs/CONTEXTO_PROJETO.md`) e audita `git ls-files` antes de qualquer envio ao GitHub.

### Arquivos impactados
- `wurm_finances/__init__.py`, `wurm_finances/build.py`, `wurm_finances/packaging.py`, `web/index.html`, `web/styles.css`, `web/app.js`, `baixar_atualizacao.bat`, `.github/workflows/release.yml`, `.gitignore`, `README.md`, `docs/LEIA-ME-COMPARTILHAR.txt`, `AGENTS.md`, `CHANGELOG.md`.

---

## [v3.3.1] — 2026-11-28 — Alto Contraste, Rótulos Diretos de Valor e Picos Clicáveis no Gráfico

### Adicionado
- **Picos e Vértices Clicáveis Direto no Canvas (`web/app.js`)**:
  - Cada curva auxiliar ativa (`MKS`, `RIFT`, `JACKAL`) desenha agora uma pílula de pico clicável (`▲ JKL 4.903`, `▲ RIFT 3.596`, `▲ MKS 40.500`), rótulo de valor atual na ponta direita e pontos clicáveis em cada vértice de variação.
  - Clicar em qualquer pico ou ponto auxiliar no gráfico (ou no atalho `Pico: ... ↗` dentro da aba `MOEDAS AUX`) foca automaticamente a janela em torno da data, abre a aba `MOEDAS AUX` e destaca o mês/evento correspondente. Os selos `1G..NG`, `ATH` e `MIN>1A` no gráfico também passaram a ser clicáveis.
  - **Etiquetas flutuantes no Crosshair**: ao mover o mouse, o valor exato de cada moeda auxiliar ativa acompanha o ponto da respectiva linha (`JKL ...`, `RIFT ...`, `MKS ...`), além de escala numérica real na margem esquerda (sem percentuais vagos).

### Corrigido
- **Contraste visual de `Jackal`, `Rift` e `Marks` (`web/styles.css`, `web/app.js`)**: paleta neon de alto contraste com halo escuro sob o traçado (`#ff4d94` magenta vivo para Jackal, `#00e5ff` ciano elétrico para Rift e `#c084fc` violeta para Marks) para leitura nítida sobre o preenchimento verde do Silver.
- **Auto-extensão de janela contra hash antigo**: ao dar `F5` após atualizar os logs ou ao ativar uma moeda sazonal cujos pontos estejam nos dias mais recentes fora do hash salvo na URL, a data final (`ATÉ`) avança automaticamente para incluir os registros novos.

### Arquivos impactados
- `web/styles.css`, `web/app.js`, `CHANGELOG.md`.

---

## [v3.3.0] — 2026-11-28 — Carteiras Secundárias Discretas: Marks, Rift Points e Jackal Points

### Adicionado
- **Parser & Agregador de Carteiras Auxiliares (`wurm_finances/parser.py`, `wurm_finances/aux_wallets.py` e `web/app.js`)**:
  - Captura exata das linhas `Marks:`, `Rift Points:` e `Jackal Points:` emitidas pelo comando `/balances` (`<= 1s` após `Bank balance:`), assumindo `0` quando moedas sazonais/opcionais são omitidas pelo cliente.
  - Captura de eventos explícitos de uso/ganho no log (`You spend <N> points and recharge...` para Rift, ganhos de Beacons/Contribuição/Skills em Jackal e correlação de variações de `Marks` com compras na Loja Oficial).
  - Evolução consolidada mês a mês (`MM/AAAA`) com fechamento, variação (`Δ`) e pico de cada moeda auxiliar.
- **Visualização Discreta sem Poluir o Silver (`web/index.html`, `web/styles.css`, `web/app.js`)**:
  - **Pílulas discretas na Topbar (`MKS`, `RIFT`, `JACKAL`)**: mostram o saldo mais recente e ocultam automaticamente `JACKAL` quando o personagem não possui pontos do evento.
  - **Sobreposição Tracejada Sob Demanda no Gráfico Principal**: desligada por padrão; quando ativada (`MKS`, `RIFT` ou `JACKAL`), plota linha fina tracejada (`step-after`, sem preenchimento de área) com eixo próprio na margem esquerda (ou escala percentual `0–100%` ao comparar múltiplas carteiras) e valores sincronizados no HUD do Crosshair.
  - **Nova Aba `MOEDAS AUX` no Painel Central**: exibe os 3 cartões-resumo clicáveis da janela, a tabela de evolução mensal (`MM/AAAA`) e os últimos eventos auxiliares detectados.
- **Cache Incremental `v4` (`wurm_finances/cache.py`)**: atualizado para persistir `aux_snapshots` e `aux_events`.

### Arquivos impactados
- `wurm_finances/models.py`, `wurm_finances/parser.py`, `wurm_finances/cache.py`, `wurm_finances/aux_wallets.py`, `wurm_finances/build.py`, `wurm_finances/packaging.py`, `web/index.html`, `web/styles.css`, `web/app.js`, `tests/test_finances.py`, `AGENTS.md`, `CHANGELOG.md`.

---

## [v3.2.0] — 2026-11-25 — Organização Oficial, Automação de Pacotes ZIP e Guia de Handoff para LLMs

### Adicionado
- **`wurm_finances/packaging.py`**: Automação integrada ao `generate_finances.py` que atualiza automaticamente em `pacotes/` tanto o pacote público limpo (`wurm-finances-v3-para-compartilhar.zip`) quanto o pacote de backup completo, a cada execução do build.
- **Trava Automática Anti-Vazamento (Privacy Guard)**: O empacotador varre todos os arquivos do `.zip` compartilhável e aborta com erro caso detecte nomes de personagens locais (`config.json`) ou o usuário do sistema operacional.
- **`AGENTS.md` e `CHANGELOG.md`**: Documentação padronizada na raiz para orientar qualquer LLM sobre a arquitetura, regras invioláveis e fluxo de validação/release.
- **Compatibilidade `unittest` nativa em `tests/test_finances.py`**: Permite rodar `python -m unittest discover -s tests -v` usando apenas a biblioteca padrão do Python 3 (sem depender de `pytest` instalado).

### Alterado
- Reorganização da pasta oficial `D:\Projetos\wurm-finances`:
  - Cache incremental movido da raiz para `dist/.cache_v3.json` (removendo `.cache_2026.json` legado e `__pycache__` órfão da raiz).
  - Documentos de contexto e template de instruções movidos para `docs/`.
  - Arquivos `.zip` centralizados em `pacotes/` e exibidos no resumo do CLI (`cli.py`).

### Arquivos impactados
- `wurm_finances/packaging.py`, `wurm_finances/cache.py`, `wurm_finances/build.py`, `wurm_finances/cli.py`, `tests/test_finances.py`, `AGENTS.md`, `CHANGELOG.md`, `README.md`, `docs/LEIA-ME-COMPARTILHAR.txt`.

---

## [v3.1.0] — 2026-11-25 — Marcos Históricos de Carreira, Escada de Gold e Giro Anual

### Adicionado
- **Motor de Marcos (`wurm_finances/milestones.py` + `computeCareerMilestones` em `web/app.js`)**:
  - **Escada de Gold (`1º G`, `2º G`, `3º G`...)**: detecta a primeira vez histórica em que o saldo bancário atinge cada múltiplo inteiro de `1g` (`1.000.000i`), calculando dias corridos desde o início e aceleração (`+Xd`) entre conquistas, incluindo suporte a saltos múltiplos em um único evento.
  - **Máxima Histórica (`ATH`)**: maior saldo da carreira + cálculo de drawdown percentual atual em relação ao topo.
  - **Baixa Pós-1º Ano**: menor saldo registrado após completar exatamente 1 ano civil desde o primeiro log (`iso >= primeiro_iso + 1 ano`), evitando o falso mínimo inicial de conta recém-criada (com estado informativo para personagens com `< 1 ano`).
  - **Maior Entrada (`+Δ`) e Movimentação Máxima (`|Δ|` + Giro 24h)**: diferencia operações diretas de leituras acumuladas via `/balances` e destaca o dia de maior giro somado (`Entradas + Saídas`).
  - **Tabela de Movimentação Anual (`Turnover`)**: consolida por ano e no acumulado da carreira `OPS`, `Entradas (+)`, `Saídas (-)`, `Giro Bruto (In + Out)`, `Líquido (Δ)` e `Pico`.
- **Interface & Pinos Visuais no Gráfico (`web/index.html`, `web/styles.css`, `web/app.js`)**:
  - Faixa colapsável **Marcos de Carreira & Movimentação Anual** com navegação por clique (foca `±3 dias` no gráfico e destaca a linha correspondente no Extrato/Blotter).
  - Botão `MARCOS NO GRÁFICO` com renderização de pinos (`1G..NG`, `ATH`, `MIN>1A`) e algoritmo anti-colisão de rótulos no Canvas.
  - Geração dinâmica dos botões de ano (`#yearStrip`) de acordo com os anos presentes nos logs do personagem selecionado.

### Arquivos impactados
- `wurm_finances/milestones.py`, `wurm_finances/build.py`, `wurm_finances/validate.py`, `web/index.html`, `web/styles.css`, `web/app.js`, `tests/test_finances.py`.

---

## [v3.0.0] — 2026-11-24 — Arquitetura Modular v3, Multi-Personagem e Modo Navegador Sem Python

### Adicionado
- **Arquitetura Modular Python (`wurm_finances/`)**: separação limpa em `models.py`, `parser.py`, `classify.py`, `discovery.py`, `cache.py`, `validate.py`, `build.py` e `cli.py`.
- **Auto-descoberta Multi-Personagem**: leitura automática de `libraryfolders.vdf` da Steam em todas as unidades de disco + diretório standalone, mesclando múltiplas pastas de log do mesmo personagem com deduplicação exata.
- **Modo 100% Navegador Sem Python (`[ABRIR PASTA WURM]`)**: parser e classificador completos em JavaScript no `web/app.js` via `<input webkitdirectory>`, permitindo abrir pastas `players` ou `logs` direto no navegador sem backend.
- **Terminal Financeiro HTML5 Canvas HiDPI**:
  - Curva em degrau (`step-after`) fiel à natureza discreta do saldo bancário, HUD fixo, zoom por arraste e minimap.
  - Gráfico de fluxo de caixa diário/mensal, ranking de clientes Wagoner COD, resumo de pagamentos de *upkeep* por deed, anotações persistidas em `localStorage`, mapa de calor diário (PnL) e comparador de meses.
  - Padronização total de datas para o formato brasileiro (`DD/MM/AAAA`).

### Corrigido
- Exclusão deliberada de `"The trade was completed successfully."` e `"X withdrew from the trade."` como gatilhos de classificação, pois o Wurm registra trades de jogadores terceiros próximos no log `_Event`.
- Tratamento rigoroso da virada de meia-noite dentro da mesma sessão de `Logging started YYYY-MM-DD`.
