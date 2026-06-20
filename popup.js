const $ = (id) => document.getElementById(id);
const statusEl = $('status');
const resultEl = $('result');
const outputEl = $('output');

function setStatus(msg, isError = false) {
  statusEl.hidden = false;
  statusEl.textContent = msg;
  statusEl.classList.toggle('error', isError);
}

// ---------- helpers de Markdown ----------
function table(headers, rows) {
  if (!rows.length) return '_Nada detectado._\n';
  const head = `| ${headers.join(' | ')} |`;
  const sep = `| ${headers.map(() => '---').join(' | ')} |`;
  const body = rows.map((r) => `| ${r.join(' | ')} |`).join('\n');
  return `${head}\n${sep}\n${body}\n`;
}
const code = (v) => (v == null || v === '' ? '—' : `\`${v}\``);

// Estado dos controles (segmented)
let detailLevel = 'full'; // 'full' | 'lite'
let htmlMode = 'self'; // 'self' | 'markup'

// Extrai tokens direto do TEXTO de uma folha CSS (útil p/ folhas cross-origin
// que o DOM ao vivo não consegue ler via cssRules).
function parseCssTokens(css) {
  const vars = {};
  const kf = [];
  const fonts = [];
  const bps = new Set();
  let m;

  // variáveis declaradas em :root / html / [data-theme]
  const rootRe = /(?::root|html|\[data-[\w-]+[^\]]*\])[^{]*\{([^}]*)\}/gi;
  while ((m = rootRe.exec(css)) !== null) {
    const vRe = /(--[\w-]+)\s*:\s*([^;]+);/g;
    let vm;
    while ((vm = vRe.exec(m[1])) !== null) {
      if (!(vm[1] in vars)) vars[vm[1]] = vm[2].trim();
    }
  }

  // @keyframes (varredura com contador de chaves)
  const kfRe = /@(?:-webkit-)?keyframes\s+([\w-]+)\s*\{/gi;
  while ((m = kfRe.exec(css)) !== null) {
    let depth = 1;
    let i = kfRe.lastIndex;
    while (i < css.length && depth > 0) {
      if (css[i] === '{') depth++;
      else if (css[i] === '}') depth--;
      i++;
    }
    let block = css.slice(m.index, i);
    if (block.length > 600) block = block.slice(0, 600) + ' /* …truncado… */ }';
    if (kf.length < 40) kf.push({ name: m[1], css: block });
  }

  // @font-face → família, peso, estilo
  const ffRe = /@font-face\s*\{([^}]*)\}/gi;
  while ((m = ffRe.exec(css)) !== null) {
    const body = m[1];
    const fam = (body.match(/font-family\s*:\s*([^;]+);/i) || [])[1];
    if (!fam) continue;
    const wght = (body.match(/font-weight\s*:\s*([^;]+);/i) || [])[1] || '';
    const style = (body.match(/font-style\s*:\s*([^;]+);/i) || [])[1] || '';
    fonts.push({ family: fam.replace(/["']/g, '').trim(), weight: wght.trim(), style: style.trim() });
  }

  // breakpoints das media queries
  const mqRe = /@media[^{]*?(\d+(?:\.\d+)?(?:px|em|rem))/gi;
  while ((m = mqRe.exec(css)) !== null) bps.add(m[1]);

  return { vars, kf, fonts, bps: [...bps] };
}

// Reduz o volume de dados quando o nível de detalhe é "essencial".
function applyDetail(d, level) {
  if (level !== 'lite') return d;
  const cap = (a, n) => (Array.isArray(a) ? a.slice(0, n) : a);
  d.colors = cap(d.colors, 8);
  d.bgColors = cap(d.bgColors, 8);
  d.borderColors = cap(d.borderColors, 6);
  d.fontSizes = cap(d.fontSizes, 10);
  d.paddings = cap(d.paddings, 10);
  d.margins = cap(d.margins, 8);
  d.gaps = cap(d.gaps, 8);
  d.radii = cap(d.radii, 8);
  d.shadows = cap(d.shadows, 6);
  d.transitions = cap(d.transitions, 6);
  d.keyframes = [];
  d._lite = true;
  return d;
}

// Renderiza um snapshot de componente como bloco CSS legível.
function cssBlock(selector, s) {
  if (!s) return '_Não encontrado._\n';
  const out = [`${selector} {`];
  const add = (k, v) => {
    if (v == null || v === '' || v === 'none' || v === 'normal' || v === 'auto' || v === '0px') return;
    out.push(`  ${k}: ${v};`);
  };
  add('display', s.display);
  if (s.display_flex) {
    add('flex-direction', s.flexDirection === 'row' ? null : s.flexDirection);
    add('justify-content', s.justifyContent);
    add('align-items', s.alignItems);
    add('gap', s.gap);
    add('grid-template-columns', s.gridTemplateColumns);
  }
  add('position', s.position);
  add('z-index', s.zIndex);
  add('width', s.width);
  add('max-width', s.maxWidth);
  add('height', s.height);
  add('min-height', s.minHeight);
  add('color', s.color);
  add('background', s.background);
  add('background-image', s.backgroundImage);
  add('font-family', s.fontFamily);
  add('font-size', s.fontSize);
  add('font-weight', s.fontWeight);
  add('line-height', s.lineHeight);
  add('letter-spacing', s.letterSpacing);
  add('text-transform', s.textTransform);
  add('text-align', s.textAlign === 'start' ? null : s.textAlign);
  add('padding', s.padding);
  add('margin', s.margin === '0' ? null : s.margin);
  add('border', s.border);
  add('border-radius', s.borderRadius);
  add('box-shadow', s.boxShadow);
  add('transition', s.transition);
  add('animation', s.animation);
  add('cursor', s.cursor === 'auto' ? null : s.cursor);
  out.push('}');
  return '```css\n' + out.join('\n') + '\n```\n';
}

function componentSection(title, list) {
  if (!list || !list.length) return '';
  const lines = [`### ${title}`, ''];
  list.forEach((s, i) => {
    const label = s.classes ? `${s.tag}.${s.classes.split(' ')[0]}` : s.tag;
    if (list.length > 1) lines.push(`**Variante ${i + 1}** — \`${label}\``);
    lines.push(cssBlock(label, s));
  });
  return lines.join('\n') + '\n';
}

// ---------- montagem completa ----------
function buildMarkdown(d) {
  const L = [];
  const date = new Date().toISOString().slice(0, 10);
  const push = (...x) => L.push(...x);

  push(`# Design System — ${d.meta.title || 'Site'}`, '');
  push(
    '> Documento gerado automaticamente a partir dos estilos computados da página.',
    '> Use-o como referência para reconstruir a identidade visual.',
    ''
  );
  push(`- **URL:** ${d.meta.url}`);
  push(`- **Extraído em:** ${date}`);
  push(`- **Elementos analisados:** ${d.meta.scannedNodes}${d.meta.truncated ? ' (truncado)' : ''}`);
  push('');

  // 0. Base
  push('## 0. Base da página', '');
  push(table(['Propriedade', 'Valor'], [
    ['Fundo', code(d.base.background)],
    ['Cor do texto', code(d.base.color)],
    ['Fonte base', code(d.base.fontFamily)],
    ['Tamanho base', code(d.base.fontSize)],
    ['Line-height base', code(d.base.lineHeight)],
  ]));
  push('');

  // 1. Tokens (CSS vars)
  const vars = Object.entries(d.cssVars);
  push('## 1. Design tokens (variáveis CSS)', '');
  if (vars.length) {
    push('Tokens declarados pelo site — a fonte mais confiável do design system.', '');
    push(table(['Token', 'Valor'], vars.map(([k, v]) => [code(k), code(v)])));
  } else {
    push('_O site não expõe variáveis CSS acessíveis. Os valores abaixo foram derivados do uso real._');
  }
  push('');

  // 2. Cores
  push('## 2. Cores', '');
  push('### Texto');
  push(table(['Cor', 'Usos'], d.colors.map(([c, n]) => [code(c), n])));
  push('### Fundo');
  push(table(['Cor', 'Usos'], d.bgColors.map(([c, n]) => [code(c), n])));
  if (d.borderColors.length) {
    push('### Bordas');
    push(table(['Cor', 'Usos'], d.borderColors.map(([c, n]) => [code(c), n])));
  }
  if (d.gradients.length) {
    push('### Gradientes');
    d.gradients.forEach(([g, n]) => push(`- (${n}×) \`${g}\``));
    push('');
  }
  push('');

  // 3. Tipografia
  push('## 3. Tipografia', '');
  push('### Famílias');
  push(table(['Font family', 'Usos'], d.fontFamilies.map(([f, n]) => [code(f), n])));
  push('### Escala de tamanhos');
  push(table(['Tamanho', 'Usos'], d.fontSizes.map(([s, n]) => [code(s), n])));
  push('### Pesos');
  push(table(['Peso', 'Usos'], d.fontWeights.map(([w, n]) => [code(w), n])));
  push('### Line-height');
  push(table(['Valor', 'Usos'], d.lineHeights.map(([l, n]) => [code(l), n])));
  if (d.letterSpacings.length) {
    push('### Letter-spacing');
    push(table(['Valor', 'Usos'], d.letterSpacings.map(([l, n]) => [code(l), n])));
  }
  if (d.fontFaces && d.fontFaces.length) {
    push('### Fontes carregadas (@font-face)');
    push('Declarações reais de fonte encontradas no CSS completo da página:', '');
    push(table(
      ['Família', 'Peso', 'Estilo'],
      d.fontFaces.map((f) => [code(f.family), code(f.weight || '—'), code(f.style || 'normal')])
    ));
  }
  const hE = Object.entries(d.headings);
  if (hE.length) {
    push('### Hierarquia de títulos');
    push(table(
      ['Tag', 'Tamanho', 'Peso', 'Line-height', 'Letter-spacing', 'Fonte', 'Cor', 'Margin-bottom'],
      hE.map(([t, h]) => [t, code(h.fontSize), code(h.fontWeight), code(h.lineHeight), code(h.letterSpacing), code(h.fontFamily), code(h.color), code(h.marginBottom)])
    ));
  }
  if (d.paragraph) {
    push('### Parágrafo', '');
    push(cssBlock('p', d.paragraph));
  }
  push('');

  // 4. Espaçamento
  push('## 4. Espaçamento', '');
  push('### Padding mais usados');
  push(table(['Valor', 'Usos'], d.paddings.map(([s, n]) => [code(s), n])));
  push('### Margin mais usados');
  push(table(['Valor', 'Usos'], d.margins.map(([s, n]) => [code(s), n])));
  if (d.gaps.length) {
    push('### Gap (flex/grid)');
    push(table(['Valor', 'Usos'], d.gaps.map(([s, n]) => [code(s), n])));
  }
  push('');

  // 5. Tamanhos & containers
  push('## 5. Tamanhos & containers', '');
  if (d.containerWidths.length) {
    push('### Larguras máximas de container');
    push(table(['max-width', 'Usos'], d.containerWidths.map(([s, n]) => [code(s), n])));
  } else {
    push('_Nenhum max-width recorrente detectado._');
  }
  push('');

  // 6. Layout & alinhamento
  push('## 6. Layout & alinhamento', '');
  push(`- Containers **flex**: ${d.layout.flexCount}`);
  push(`- Containers **grid**: ${d.layout.gridCount}`);
  push('');
  if (d.layout.justify.length) {
    push('### justify-content (flex)');
    push(table(['Valor', 'Usos'], d.layout.justify.map(([s, n]) => [code(s), n])));
  }
  if (d.layout.align.length) {
    push('### align-items (flex)');
    push(table(['Valor', 'Usos'], d.layout.align.map(([s, n]) => [code(s), n])));
  }
  push('');

  // 7. Breakpoints
  push('## 7. Breakpoints (responsividade)', '');
  if (d.breakpoints.length) {
    push('Pontos de quebra detectados nas media queries:', '');
    push(d.breakpoints.map((b) => `\`${b}\``).join(' · '));
  } else {
    push('_Nenhuma media query acessível detectada._');
  }
  push('', '');

  // 8. Border radius
  push('## 8. Border radius', '');
  push(table(['Raio', 'Usos'], d.radii.map(([r, n]) => [code(r), n])));
  push('');

  // 9. Sombras / elevação
  push('## 9. Sombras (elevação)', '');
  push(table(['box-shadow', 'Usos'], d.shadows.map(([s, n]) => [code(s), n])));
  push('');

  // 10. Z-index
  push('## 10. Escala de z-index', '');
  if (d.zIndices.length) {
    push(table(['z-index', 'Usos'], d.zIndices.map(([z, n]) => [code(z), n])));
  } else {
    push('_Nenhum z-index explícito detectado._');
  }
  push('');

  // 11. Animações & transições
  push('## 11. Animações & transições', '');
  if (d.transitions.length) {
    push('### Transições mais usadas');
    push(table(['transition', 'Usos'], d.transitions.map(([t, n]) => [code(t), n])));
  }
  if (d.animationsUsed.length) {
    push('### Animações aplicadas');
    push(table(['animation-name', 'Usos'], d.animationsUsed.map(([a, n]) => [code(a), n])));
  }
  if (d.keyframes.length) {
    push('### Definições de @keyframes', '');
    d.keyframes.forEach((k) => {
      push('```css');
      push(k.css);
      push('```', '');
    });
  }
  if (!d.transitions.length && !d.animationsUsed.length && !d.keyframes.length) {
    push('_Nenhuma animação ou transição detectada._');
  }
  push('');

  // 12. Estrutura / árvore de componentes
  push('## 12. Estrutura / árvore de componentes', '');
  if (d.structure && d.structure.trim()) {
    push('Esqueleto semântico da página (wrappers sem significado foram colapsados):', '');
    push('```');
    push(d.structure);
    push('```');
  } else {
    push('_Não foi possível montar a estrutura._');
  }
  push('');

  // 13. Componentes
  push('## 13. Componentes', '');
  push(componentSection('Navbar / Header', d.components.navbar ? [d.components.navbar] : []));
  push(componentSection('Botões', d.components.buttons));
  push(componentSection('Cards', d.components.cards));
  push(componentSection('Inputs / Formulários', d.components.inputs));
  push(componentSection('Links', d.components.links));
  push(componentSection('Badges / Tags', d.components.badges));
  push(componentSection('Footer', d.components.footer ? [d.components.footer] : []));

  push('---');
  push('_Gerado por **Design System Extractor**. Tokens derivados dos estilos computados ao vivo + leitura do CSS completo da página (inclusive folhas cross-origin)._');

  return L.join('\n');
}

// ---------- fluxo principal ----------
async function extract() {
  setStatus('Analisando a página… (pode levar alguns segundos em sites grandes)');
  resultEl.hidden = true;
  $('extract').disabled = true;

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !/^https?:/.test(tab.url || '')) {
      throw new Error('Abra um site (http/https) e tente novamente.');
    }

    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['extractor.js'],
    });

    const data = results && results[0] && results[0].result;
    if (!data) throw new Error('Não foi possível ler os estilos desta página.');

    // Enriquece com o CSS completo (inclui folhas cross-origin que o DOM ao
    // vivo não consegue ler — é daí que vem o grosso dos design tokens).
    data.fontFaces = [];
    if (data.unreadableSheets && data.unreadableSheets.length) {
      setStatus('Lendo o CSS completo da página (inclusive CDNs)…');
      let bigCss = '';
      for (const href of data.unreadableSheets) {
        try {
          bigCss += '\n' + (await fetchText(href));
        } catch (e) {
          /* ignora folha inacessível */
        }
      }
      if (bigCss) {
        const parsed = parseCssTokens(bigCss);
        for (const [k, v] of Object.entries(parsed.vars)) {
          if (!(k in data.cssVars)) data.cssVars[k] = v;
        }
        const haveKf = new Set(data.keyframes.map((k) => k.name));
        for (const k of parsed.kf) {
          if (!haveKf.has(k.name) && data.keyframes.length < 50) data.keyframes.push(k);
        }
        const bset = new Set(data.breakpoints);
        parsed.bps.forEach((b) => bset.add(b));
        data.breakpoints = [...bset].sort((a, b) => parseFloat(a) - parseFloat(b));
        const seenFont = new Set();
        data.fontFaces = parsed.fonts.filter((f) => {
          const key = `${f.family}|${f.weight}|${f.style}`;
          if (seenFont.has(key)) return false;
          seenFont.add(key);
          return true;
        });
      }
    }

    applyDetail(data, detailLevel);
    outputEl.value = buildMarkdown(data);
    outputEl.dataset.title =
      (data.meta.title || 'design-system')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60) || 'design-system';

    resultEl.hidden = false;
    setStatus(
      `Pronto — ${data.meta.scannedNodes} elementos · ` +
        `${Object.keys(data.cssVars).length} variáveis CSS · ${data.fontFaces.length} fontes.`
    );
  } catch (err) {
    setStatus(err.message || String(err), true);
  } finally {
    $('extract').disabled = false;
  }
}

$('extract').addEventListener('click', extract);

$('copy').addEventListener('click', async () => {
  await navigator.clipboard.writeText(outputEl.value);
  setStatus('Copiado para a área de transferência.');
});

function downloadBlob(content, mime, filename) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  chrome.downloads.download({ url, filename, saveAs: true }, () => {
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  });
}

$('download').addEventListener('click', () => {
  const name = `design-system-${outputEl.dataset.title || 'site'}.md`;
  downloadBlob(outputEl.value, 'text/markdown', name);
});

// ====================================================================
//  INLINER — transforma o DOM limpo num HTML self-contained.
//  Roda no popup (página de extensão): fetch cross-origin liberado
//  por host_permissions, sem CORS.
// ====================================================================
const MAX_RES_BYTES = 8 * 1024 * 1024; // ignora recursos individuais > 8 MB
const resCache = new Map(); // url -> Promise<dataUri|url>
let inlineStats = { ok: 0, skipped: 0, failed: 0 };

const resolveUrl = (u, base) => {
  try {
    return new URL(u, base).href;
  } catch (e) {
    return u;
  }
};

function blobToDataUri(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onloadend = () => resolve(fr.result);
    fr.onerror = reject;
    fr.readAsDataURL(blob);
  });
}

// Busca um recurso e devolve data: URI (ou a própria URL em caso de falha).
function toDataUri(url) {
  if (!url || url.startsWith('data:')) return Promise.resolve(url);
  if (resCache.has(url)) return resCache.get(url);
  const p = (async () => {
    try {
      const res = await fetch(url, { credentials: 'omit' });
      if (!res.ok) {
        inlineStats.failed++;
        return url;
      }
      const blob = await res.blob();
      if (blob.size > MAX_RES_BYTES) {
        inlineStats.skipped++;
        return url;
      }
      inlineStats.ok++;
      return await blobToDataUri(blob);
    } catch (e) {
      inlineStats.failed++;
      return url;
    }
  })();
  resCache.set(url, p);
  return p;
}

async function fetchText(url) {
  const res = await fetch(url, { credentials: 'omit' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

const URL_RE = /url\(\s*(['"]?)([^'")]+)\1\s*\)/gi;
const IMPORT_RE = /@import\s+(?:url\()?\s*['"]?([^'")\s;]+)['"]?\s*\)?\s*([^;]*);/gi;

// Processa um bloco CSS: expande @import e converte url() em data: URIs.
async function processCss(css, baseUrl, depth = 0) {
  if (!css) return css;

  // @import → injeta o CSS importado já processado
  if (depth < 6) {
    const imports = [...css.matchAll(IMPORT_RE)];
    for (const m of imports) {
      const impUrl = resolveUrl(m[1], baseUrl);
      let impCss = '';
      try {
        impCss = await fetchText(impUrl);
        impCss = await processCss(impCss, impUrl, depth + 1);
      } catch (e) {
        impCss = '';
      }
      css = css.replace(m[0], impCss);
    }
  }

  // url(...) → data: URI
  const urls = new Set();
  let mm;
  URL_RE.lastIndex = 0;
  while ((mm = URL_RE.exec(css)) !== null) {
    if (!mm[2].startsWith('data:') && !mm[2].startsWith('#')) urls.add(mm[2]);
  }
  const map = new Map();
  await Promise.all(
    [...urls].map(async (u) => {
      map.set(u, await toDataUri(resolveUrl(u, baseUrl)));
    })
  );
  css = css.replace(URL_RE, (full, q, u) => {
    if (u.startsWith('data:') || u.startsWith('#')) return full;
    return `url("${map.get(u) || u}")`;
  });

  return css;
}

async function buildSelfContained(rawHtml, pageUrl) {
  resCache.clear();
  inlineStats = { ok: 0, skipped: 0, failed: 0 };
  const doc = new DOMParser().parseFromString(rawHtml, 'text/html');

  // 1) <link rel=stylesheet> → <style> com CSS embutido e processado
  const links = [...doc.querySelectorAll('link[rel="stylesheet"], link[rel="preload"][as="style"]')];
  for (const link of links) {
    const href = link.getAttribute('href');
    if (!href) continue;
    try {
      let css = await fetchText(href);
      css = await processCss(css, href);
      const style = doc.createElement('style');
      style.textContent = css;
      link.replaceWith(style);
    } catch (e) {
      /* mantém o <link> como fallback online */
    }
  }

  // 2) <style> existentes (inclui o de reset) → processa url()/@import
  for (const style of [...doc.querySelectorAll('style')]) {
    if (style.hasAttribute('data-dse-reset')) continue;
    style.textContent = await processCss(style.textContent, pageUrl);
  }

  // 3) imagens → base64 (descarta srcset p/ ficar self-contained em 1 resolução)
  for (const img of [...doc.querySelectorAll('img[src]')]) {
    img.setAttribute('src', await toDataUri(img.getAttribute('src')));
    img.removeAttribute('srcset');
  }
  for (const s of [...doc.querySelectorAll('picture source, video source')]) s.remove();

  // 4) background-image em style inline
  for (const el of [...doc.querySelectorAll('[style*="url("]')]) {
    el.setAttribute('style', await processCss(el.getAttribute('style'), pageUrl));
  }

  // 5) <link rel=icon/apple-touch-icon> → base64
  for (const icon of [...doc.querySelectorAll('link[rel*="icon"]')]) {
    const href = icon.getAttribute('href');
    if (href) icon.setAttribute('href', await toDataUri(href));
  }

  return '<!DOCTYPE html>\n' + doc.documentElement.outerHTML;
}

$('downloadHtml').addEventListener('click', async () => {
  const btn = $('downloadHtml');
  btn.disabled = true;
  setStatus('Capturando DOM…');
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !/^https?:/.test(tab.url || '')) {
      throw new Error('Abra um site (http/https) e tente novamente.');
    }
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['capture-html.js'],
    });
    const cap = results && results[0] && results[0].result;
    if (!cap || !cap.html) throw new Error('Não foi possível capturar o HTML desta página.');

    let html;
    let name;
    if (htmlMode === 'markup') {
      // markup limpo, mantendo referências externas (não embute recursos)
      html = cap.html;
      name = `markup-${outputEl.dataset.title || 'site'}.html`;
      downloadBlob(html, 'text/html', name);
      setStatus(`Markup limpo pronto — ${Math.round(html.length / 1024)} KB (recursos externos mantidos).`);
    } else {
      setStatus('Baixando e embutindo CSS, fontes e imagens… (pode demorar)');
      html = await buildSelfContained(cap.html, cap.pageUrl);
      name = `snapshot-${outputEl.dataset.title || 'site'}.html`;
      downloadBlob(html, 'text/html', name);
      setStatus(
        `HTML self-contained pronto — ${Math.round(html.length / 1024)} KB · ` +
          `${inlineStats.ok} recursos embutidos` +
          (inlineStats.skipped ? `, ${inlineStats.skipped} grandes ignorados` : '') +
          (inlineStats.failed ? `, ${inlineStats.failed} falharam` : '') +
          '.'
      );
    }
  } catch (err) {
    setStatus(err.message || String(err), true);
  } finally {
    btn.disabled = false;
  }
});

// ---------- segmented controls ----------
document.querySelectorAll('.segment').forEach((seg) => {
  seg.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg');
    if (!btn) return;
    seg.querySelectorAll('.seg').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    if (seg.id === 'seg-detail') detailLevel = btn.dataset.val;
    if (seg.id === 'seg-html') htmlMode = btn.dataset.val;
  });
});
