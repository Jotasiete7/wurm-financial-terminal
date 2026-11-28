# Wurm Financial Terminal

Terminal de análise financeira **100% local e offline** para os logs `_Event.YYYY-MM.txt` do **Wurm Online**.

Reconstrói com precisão inteira em `iron` (`1g = 100s = 10.000c = 1.000.000i`) a curva de patrimônio bancário (`step-after`), marcos históricos de carreira (`1º Gold`, `2º Gold`..., `ATH`, `Baixa Pós-1º Ano`, `Giro Anual`), fluxo de caixa diário/mensal, entregas Wagoner COD, pagamentos de *upkeep* de deeds e evolução discreta de **Marks**, **Rift Points** e **Jackal Points**.

---

## Garantia de Privacidade (100% Offline / Zero Rede)

Sabemos que saldo bancário, clientes COD e patrimônio são informações estratégicas no Wurm Online:
- **Processamento 100% Local**: nenhum servidor, banco de dados externo ou hospedagem online é usado. Seus arquivos `_Event.*.txt` são lidos exclusivamente na memória do seu próprio computador.
- **Bloqueio Nativo de Rede (`CSP connect-src 'none'`)**: o próprio cabeçalho `<meta http-equiv="Content-Security-Policy">` do HTML proíbe o navegador de abrir conexões externas (`fetch`, `XHR`, `WebSocket`, `Beacon`). Você pode abrir o `F12 -> Network` do navegador ou desconectar o cabo de rede para comprovar.
- **Código 100% Aberto e Auditável**: zero bibliotecas minificadas de terceiros, zero CDNs externas, apenas HTML/CSS/JS puro e biblioteca padrão do Python 3.

---

## Download Rápido e Atualização em 1 Clique (Para Jogadores)

1. **[Baixar Pacote Completo (.ZIP)](https://github.com/Jotasiete7/wurm-financial-terminal/archive/refs/heads/main.zip)** *(Recomendado)*:
   - Extraia a pasta em qualquer lugar do seu PC.
   - **Sem instalar nada (Sem Python)**: abra **`Wurm_Financial_Terminal.html`** no navegador (Brave, Chrome, Edge, etc.), clique em **`[ABRIR PASTA WURM]`** no topo e selecione sua pasta `Wurm Online\gamedata\players`.
   - **Automático com Python 3 (opcional)**: dê dois cliques em **`atualizar.bat`** (auto-detecta todas as suas instalações Steam/Standalone e gera cache rápido).
   - **Para atualizar sempre que sair versão nova**: basta dar dois cliques em **`baixar_atualizacao.bat`**! Ele baixa a versão mais recente direto deste GitHub preservando todas as suas configurações e anotações locais.

---

## Estrutura do Repositório

```text
wurm-financial-terminal/
├── Wurm_Financial_Terminal.html # Versão pronta em 1 arquivo (100% limpa e offline)
├── baixar_atualizacao.bat       # Atualiza para a versão mais recente do GitHub (1 clique)
├── atualizar.bat                # Gera/atualiza relatório local via Python 3 (1 clique)
├── web/                         # Código-fonte front-end (index.html, styles.css, app.js)
├── wurm_finances/               # Motor Python stdlib (parser, classificador, marcos, aux)
├── tests/                       # Suíte de testes (python -m unittest discover -s tests -v)
├── AGENTS.md                    # Guia de arquitetura e invariantes para LLMs / contribuidores
└── CHANGELOG.md                 # Histórico completo de versões e melhorias
```
