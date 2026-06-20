# Design System Extractor → Markdown

Extensão Chrome (Manifest V3) que varre a aba ativa, lê os **estilos computados** e as **variáveis CSS** declaradas, e gera um arquivo `.md` com o design system do site.

## O que extrai

O `.md` gerado é dividido em seções numeradas, pensado para servir de briefing a uma IA:

- **0. Base** — fundo, cor e fonte padrão da página
- **1. Design tokens** — variáveis CSS declaradas (`:root`, `[data-theme]`)
- **2. Cores** — texto, fundo, bordas e gradientes, ordenadas por frequência
- **3. Tipografia** — famílias, escala de tamanhos, pesos, line-height, letter-spacing, hierarquia `h1`–`h6` e estilo de parágrafo
- **4. Espaçamento** — paddings, margins e gaps mais usados
- **5. Tamanhos & containers** — larguras máximas recorrentes
- **6. Layout & alinhamento** — uso de flex/grid, `justify-content`, `align-items`
- **7. Breakpoints** — pontos de quebra das media queries
- **8. Border radius** · **9. Sombras (elevação)** · **10. Escala de z-index**
- **11. Animações & transições** — transições, animações aplicadas e definições de `@keyframes`
- **12. Estrutura / árvore de componentes** — esqueleto semântico da página (layout que a IA precisa pra montar)
- **13. Componentes** — **navbar/header, botões (variantes), cards, inputs, links, badges e footer**, cada um já em bloco CSS pronto

## Dois artefatos, um fluxo

A extensão gera **dois arquivos complementares**:

1. **`.md` (design system)** — combina **duas fontes**: os *computed styles* ao vivo (fidelidade do uso real) **e a leitura do CSS completo da página** — inclusive folhas **cross-origin de CDN**, buscadas via `fetch`. É daí que vêm as variáveis CSS, `@keyframes` e `@font-face` que o DOM ao vivo não consegue ler. Inclui também a árvore de estrutura.

### Controles no popup

- **Nível de detalhe:** `Completo` (todas as tabelas e `@keyframes`) ou `Essencial` (resumido).
- **HTML:** `Self-contained` (embute tudo, offline) ou `Só markup` (limpo, mantém recursos externos — bem mais leve).
2. **`snapshot.html` (HTML self-contained)** — a página inteira num único arquivo, no estilo do SingleFile: **todo o CSS embutido** (inclusive folhas cross-origin de CDN, buscadas via `fetch`), **imagens e fontes em base64**, `@import` expandidos, scripts removidos e **animações/transições neutralizadas**. Abre offline, idêntico ao original.

**Para alimentar uma IA**, entregue os dois: o `.md` dá os tokens e a linguagem de design; o `.html` dá a estrutura e o markup exato. Juntos permitem reconstruir o site com alta fidelidade.

Botões no popup: **Copiar .md** · **Baixar .md** · **Baixar HTML limpo**.

## Como instalar (modo desenvolvedor)

1. Abra `chrome://extensions`
2. Ative o **Modo do desenvolvedor** (canto superior direito)
3. Clique em **Carregar sem compactação**
4. Selecione a pasta `design-system-extractor`
5. Abra qualquer site, clique no ícone da extensão e em **Extrair design system**

## Limitações

- Lê apenas o que está **renderizado** na página no momento do clique. Conteúdo atrás de abas/modais fechados não é capturado.
- O **`.md`** lê os *computed styles* ao vivo (máxima fidelidade). Já o **HTML self-contained** busca os recursos via `fetch` no popup (com `host_permissions`), então embute até o CSS de CDN cross-origin.
- No HTML, o `srcset` das imagens é descartado: embute-se uma resolução por imagem para não multiplicar o tamanho do arquivo.
- Recursos individuais acima de **8 MB** são ignorados (mantêm a URL original) para evitar arquivos gigantes.
- Os valores do `.md` são **derivados** do que está na tela — retrato fiel do uso, não a documentação oficial do design system.

## Estrutura

| Arquivo | Papel |
| --- | --- |
| `manifest.json` | Configuração MV3, permissões (`activeTab`, `scripting`, `downloads`) |
| `popup.html` / `popup.css` | Interface do popup |
| `popup.js` | Dispara a extração e monta o Markdown |
| `extractor.js` | Roda dentro da página e coleta os tokens + estrutura |
| `capture-html.js` | Roda dentro da página e devolve o HTML self-contained |
