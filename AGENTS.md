# AGENTS.md — Guia Oficial para LLMs e Agentes de Código

> **Pasta Oficial do Projeto**: `D:\Projetos\wurm-finances`
> **Repositório GitHub Público**: `https://github.com/Jotasiete7/wurm-financial-terminal`
> Leia este arquivo e o `CHANGELOG.md` **antes** de editar qualquer código. Para contexto econômico do Wurm Online e notas específicas do mantenedor local, consulte também `docs/CONTEXTO_PROJETO.md` (arquivo estritamente local, ignorado pelo `.gitignore`).

---

## 1. Visão Geral e Arquitetura

O **Wurm Financial Terminal (v3)** é um terminal financeiro 100% offline que lê os arquivos `_Event.YYYY-MM.txt` do Wurm Online e reconstrói a curva de patrimônio bancário (`step-after`), fluxo de caixa, entregas Wagoner COD, pagamentos de *upkeep* de deeds, marcos históricos de carreira e giro anual.

### Estrutura da Pasta Oficial (`D:\Projetos\wurm-finances`)
- `wurm_finances/` — Pacote Python (apenas biblioteca padrão do Python 3, zero dependências externas):
  - `models.py`: Conversão monetária inteira exata em `iron` (`1g = 100s = 10.000c = 1.000.000i`).
  - `parser.py`: Leitura de `_Event.YYYY-MM.txt`, tratamento de virada de meia-noite na mesma sessão, extração de pagamentos de *upkeep* e deduplicação/fusão de pares `<= 5s`.
  - `classify.py`: Classificação estritamente baseada em evidências locais em janela `<= 5s`.
  - `discovery.py`: Auto-descoberta de instalações Steam (`libraryfolders.vdf` em todos os discos) + cliente standalone.
  - `cache.py`: Cache incremental (`CACHE_VERSION = 4`) em `dist/.cache_v3.json` validado por `size` e `mtime`.
  - `milestones.py`: Cálculo determinístico de Marcos de Gold (`1º G .. Nº G`), `ATH`, `Baixa Pós-1º Ano`, `Maior Entrada`, `Movimentação Máxima` e `Movimentação Anual (Giro)`.
  - `aux_wallets.py`: Agregação discreta das carteiras secundárias do `/balances` (`Marks`, `Rift Points` e `Jackal Points`), evolução mensal (`MM/AAAA`) e eventos diretos de pontos.
  - `validate.py`: Validação `--check` de todas as invariantes contábeis e temporais.
  - `packaging.py`: Geração automática dos pacotes `.zip` em `pacotes/` com scanner anti-vazamento de dados pessoais.
  - `build.py` & `cli.py`: Orquestração do build (`dist/`, `wurm_finances_2026.html` e `pacotes/*.zip`).
- `web/` — Front-end estático 100% offline (`index.html`, `styles.css`, `app.js`).
- `tests/` — Testes automatizados compatíveis tanto com `python -m unittest` (stdlib) quanto com `pytest`.
- `docs/` — Documentação complementar (`CONTEXTO_PROJETO.md` com notas do mantenedor + `LEIA-ME-COMPARTILHAR.txt`).
- `wurm-finances-v3-para-compartilhar.zip` — Pacote público limpo (projeto completo + `Wurm_Financial_Terminal.html` sem dados pessoais) mantido na raiz para facilitar o envio a amigos/guilda.
- `pacotes/` — Onde o build salva automaticamente o backup local (`wurm-finances-v3-backup-<personagem>.zip`).
- `dist/` — Artefatos gerados (`index.html`, `styles.css`, `app.js`, `data.js`, `data.json`, `.cache_v3.json`).
- `wurm_finances_2026.html` — Bundle autocontido principal na raiz (mantido neste caminho exato para não quebrar favoritos do navegador).

---

## 2. Regras Invioláveis do Projeto (NÃO QUEBRE)

1. **100% Offline / Zero CDN / Zero Dependências Externas**:
   - Proibido usar bibliotecas externas via `<script src="https://...">`, fontes web externas ou pacotes `pip` fora da biblioteca padrão do Python 3.
2. **Paridade Obrigatória Python ↔ JavaScript (`Modo Navegador Sem Python`)**:
   - O botão `[ABRIR PASTA WURM]` em `web/app.js` (`handleBrowserFiles` + `computeCareerMilestones`) permite que amigos usem o `Wurm_Financial_Terminal.html` sem instalar Python.
   - Qualquer nova regra de parsing, classificação ou métrica implementada em `wurm_finances/*.py` **DEVE** ser refletida de forma equivalente em `web/app.js`.
3. **Armadilha Crítica dos Logs do Wurm Online (Trades de Terceiros)**:
   - **NUNCA** use `"The trade was completed successfully."` ou `"X withdrew from the trade."` como gatilho de classificação: o cliente do Wurm grava no `_Event` trades concluídos por outros jogadores próximos!
4. **Precisão Monetária e Formato Brasileiro**:
   - Todos os cálculos monetários usam inteiros em `iron` (`1g = 1_000_000i`). Nunca some valores em ponto flutuante.
   - Todas as datas visíveis na interface devem estar no padrão brasileiro (`DD/MM/AAAA`, `DD/MM/AAAA HH:MM:SS` e `MM/AAAA`).
5. **Privacidade no Pacote para Compartilhar (`pacotes/wurm-finances-v3-para-compartilhar.zip`)**:
   - Nunca escreva nomes de personagens reais do usuário ou nome de usuário do Windows dentro de `web/*`, `wurm_finances/*`, `tests/*`, `README.md`, `CHANGELOG.md` ou `AGENTS.md`.
   - O módulo `wurm_finances/packaging.py` possui uma trava automática que falha o build (`--check`) se detectar qualquer nome pessoal dentro do `.zip` público. Notas específicas da conta do mantenedor ficam exclusivamente em `docs/CONTEXTO_PROJETO.md`.
6. **Organização da Pasta**:
   - Não crie scripts temporários, caches soltos ou arquivos `.zip` avulsos na raiz `D:\Projetos\wurm-finances`. Mantenha a raiz limpa.

---

## 3. Checklist Obrigatório ao Atualizar, Melhorar ou Corrigir

Sempre que concluir qualquer alteração no projeto, execute **todos** os passos abaixo:

```powershell
Set-Location "D:\Projetos\wurm-finances"

# 1. Rodar suíte de testes unitários (usa apenas stdlib, não exige pytest):
python -m unittest discover -s tests -v

# 2. Validar sintaxe do JavaScript (se o Node estiver disponível):
node --check "web\app.js"

# 3. Regerar dist/, wurm_finances_2026.html E atualizar automaticamente os .zip em pacotes/:
python generate_finances.py --check
```

4. **Incrementar `APP_VERSION` e Registrar no `CHANGELOG.md`**:
   - Ao lançar melhoria ou correção visível ao usuário, incremente `APP_VERSION` em `wurm_finances/__init__.py` (ex.: `"3.4.0"` -> `"3.5.0"`), para que o GitHub Actions (`.github/workflows/release.yml`) crie/atualize automaticamente a Release pública quando o mantenedor rodar `publicar_github.bat` / `git push`.
   - Adicione uma nova entrada no topo do `CHANGELOG.md` seguindo o modelo documentado lá (data, versão, resumo do que mudou, decisões técnicas e arquivos alterados).
