// Roda DENTRO da página alvo. Retorna um objeto rico com todo o design system.
// Injetado via chrome.scripting.executeScript({ files: ['extractor.js'] }).
(function () {
  const MAX_NODES = 15000;

  // ---------- utilidades ----------
  const inc = (map, key) => {
    if (key === null || key === undefined || key === '') return;
    map.set(key, (map.get(key) || 0) + 1);
  };
  const top = (map, n) =>
    [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);

  function toHex(color) {
    if (!color) return null;
    color = color.trim();
    if (color === 'transparent' || color === 'rgba(0, 0, 0, 0)') return null;
    const m = color.match(/rgba?\(([^)]+)\)/);
    if (!m) return color.startsWith('#') ? color.toLowerCase() : color;
    const parts = m[1].split(',').map((p) => p.trim());
    const [r, g, b] = parts.map(Number);
    const a = parts[3] !== undefined ? Number(parts[3]) : 1;
    if ([r, g, b].some((v) => Number.isNaN(v))) return null;
    const hex =
      '#' +
      [r, g, b]
        .map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0'))
        .join('');
    return a < 1 ? `${hex} / ${Math.round(a * 100)}%` : hex;
  }

  // Colapsa um shorthand de 4 lados (padding/margin/border-radius) quando possível.
  function box(cs, prop) {
    const t = cs.getPropertyValue(`${prop}-top`) || cs[`${prop}Top`];
    const r = cs.getPropertyValue(`${prop}-right`) || cs[`${prop}Right`];
    const b = cs.getPropertyValue(`${prop}-bottom`) || cs[`${prop}Bottom`];
    const l = cs.getPropertyValue(`${prop}-left`) || cs[`${prop}Left`];
    if ([t, r, b, l].every((v) => v === '0px')) return '0';
    if (t === r && r === b && b === l) return t;
    if (t === b && l === r) return `${t} ${r}`;
    return `${t} ${r} ${b} ${l}`;
  }

  function transitionOf(cs) {
    if (cs.transitionDuration && cs.transitionDuration !== '0s') {
      return `${cs.transitionProperty} ${cs.transitionDuration} ${cs.transitionTimingFunction} ${cs.transitionDelay}`.trim();
    }
    return null;
  }

  // Retrato de estilo de um elemento (usado para componentes).
  function snap(el) {
    const cs = getComputedStyle(el);
    let cls = '';
    if (el.className && typeof el.className === 'string') {
      cls = el.className.split(/\s+/).filter(Boolean).slice(0, 4).join(' ');
    }
    return {
      tag: el.tagName.toLowerCase(),
      classes: cls,
      display: cs.display,
      color: toHex(cs.color),
      background: toHex(cs.backgroundColor),
      backgroundImage: cs.backgroundImage !== 'none' ? cs.backgroundImage : null,
      fontFamily: cs.fontFamily.replace(/["']/g, '').split(',')[0].trim(),
      fontSize: cs.fontSize,
      fontWeight: cs.fontWeight,
      lineHeight: cs.lineHeight,
      letterSpacing: cs.letterSpacing,
      textTransform: cs.textTransform,
      textAlign: cs.textAlign,
      padding: box(cs, 'padding'),
      margin: box(cs, 'margin'),
      border:
        cs.borderTopWidth !== '0px' && cs.borderTopStyle !== 'none'
          ? `${cs.borderTopWidth} ${cs.borderTopStyle} ${toHex(cs.borderTopColor)}`
          : null,
      borderRadius: cs.borderRadius !== '0px' ? cs.borderRadius : null,
      boxShadow: cs.boxShadow !== 'none' ? cs.boxShadow : null,
      transition: transitionOf(cs),
      animation: cs.animationName !== 'none' ? `${cs.animationName} ${cs.animationDuration} ${cs.animationTimingFunction}` : null,
      cursor: cs.cursor,
      width: cs.width,
      height: cs.height,
      maxWidth: cs.maxWidth !== 'none' ? cs.maxWidth : null,
      minHeight: cs.minHeight !== '0px' && cs.minHeight !== 'auto' ? cs.minHeight : null,
      position: cs.position !== 'static' ? cs.position : null,
      zIndex: cs.zIndex !== 'auto' ? cs.zIndex : null,
      display_flex: cs.display.includes('flex') || cs.display.includes('grid'),
      flexDirection: cs.flexDirection,
      justifyContent: cs.justifyContent !== 'normal' ? cs.justifyContent : null,
      alignItems: cs.alignItems !== 'normal' ? cs.alignItems : null,
      gap: cs.gap !== 'normal' && cs.gap !== '0px' ? cs.gap : null,
      gridTemplateColumns: cs.gridTemplateColumns !== 'none' ? cs.gridTemplateColumns : null,
    };
  }

  const sig = (s) =>
    [s.background, s.color, s.borderRadius, s.border, s.fontSize, s.padding].join('|');

  const isVisible = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 1 && r.height > 1 && cs.visibility !== 'hidden' && cs.display !== 'none' && cs.opacity !== '0';
  };

  // ---------- folhas de estilo: variáveis, keyframes, breakpoints ----------
  const cssVars = {};
  const keyframes = [];
  const breakpoints = new Set();
  const seenKf = new Set();

  function collectVars(style) {
    for (let i = 0; i < style.length; i++) {
      const p = style[i];
      if (p.startsWith('--')) {
        const v = style.getPropertyValue(p).trim();
        if (v && !(p in cssVars)) cssVars[p] = v;
      }
    }
  }

  function walk(rules) {
    for (const rule of rules) {
      // STYLE_RULE
      if (rule.type === 1 && rule.style) {
        const sel = rule.selectorText || '';
        if (/:root|^html|\[data-theme|\[data-mode|^\*$/i.test(sel)) collectVars(rule.style);
      }
      // MEDIA_RULE
      else if (rule.type === 4) {
        const cond = rule.conditionText || (rule.media && rule.media.mediaText) || '';
        const nums = cond.match(/(\d+(\.\d+)?)(px|em|rem)/g);
        if (nums) nums.forEach((x) => breakpoints.add(x));
        if (rule.cssRules) walk(rule.cssRules);
      }
      // SUPPORTS_RULE
      else if (rule.type === 12 && rule.cssRules) {
        walk(rule.cssRules);
      }
      // KEYFRAMES_RULE
      else if (rule.type === 7 && rule.name) {
        if (!seenKf.has(rule.name) && keyframes.length < 40) {
          seenKf.add(rule.name);
          let txt = rule.cssText || '';
          if (txt.length > 800) txt = txt.slice(0, 800) + ' /* …truncado… */ }';
          keyframes.push({ name: rule.name, css: txt });
        }
      }
    }
  }

  const unreadableSheets = []; // folhas cross-origin → o popup busca via fetch
  for (const sheet of document.styleSheets) {
    let rules;
    try {
      rules = sheet.cssRules;
    } catch (e) {
      if (sheet.href) {
        try {
          unreadableSheets.push(new URL(sheet.href, location.href).href);
        } catch (_) {}
      }
      continue;
    }
    if (rules) walk(rules);
  }

  // ---------- coletores de varredura ----------
  const colors = new Map();
  const bgColors = new Map();
  const borderColors = new Map();
  const gradients = new Map();
  const fontFamilies = new Map();
  const fontSizes = new Map();
  const fontWeights = new Map();
  const lineHeights = new Map();
  const letterSpacings = new Map();
  const radii = new Map();
  const shadows = new Map();
  const paddings = new Map();
  const margins = new Map();
  const gaps = new Map();
  const zIndices = new Map();
  const transitions = new Map();
  const animationsUsed = new Map();
  const justify = new Map();
  const align = new Map();
  const containerWidths = new Map();
  let flexCount = 0;
  let gridCount = 0;

  const headings = {};
  let paragraph = null;

  const all = document.querySelectorAll('body *');
  const total = Math.min(all.length, MAX_NODES);
  for (let i = 0; i < total; i++) {
    const el = all[i];
    if (!(el instanceof Element)) continue;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || cs.visibility === 'hidden' || cs.display === 'none') continue;

    const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (hasText) inc(colors, toHex(cs.color));
    inc(bgColors, toHex(cs.backgroundColor));
    if (cs.borderTopWidth !== '0px' && cs.borderTopStyle !== 'none') inc(borderColors, toHex(cs.borderTopColor));
    if (/gradient/.test(cs.backgroundImage)) inc(gradients, cs.backgroundImage);

    inc(fontFamilies, cs.fontFamily.replace(/["']/g, '').trim());
    inc(fontSizes, cs.fontSize);
    inc(fontWeights, cs.fontWeight);
    inc(lineHeights, cs.lineHeight);
    if (cs.letterSpacing && cs.letterSpacing !== 'normal') inc(letterSpacings, cs.letterSpacing);

    if (cs.borderRadius && cs.borderRadius !== '0px') inc(radii, cs.borderRadius);
    if (cs.boxShadow && cs.boxShadow !== 'none') inc(shadows, cs.boxShadow);

    const pad = box(cs, 'padding');
    if (pad !== '0') inc(paddings, pad);
    const mar = box(cs, 'margin');
    if (mar !== '0') inc(margins, mar);
    if (cs.gap && cs.gap !== 'normal' && cs.gap !== '0px') inc(gaps, cs.gap);
    if (cs.zIndex !== 'auto') inc(zIndices, cs.zIndex);

    const tr = transitionOf(cs);
    if (tr) inc(transitions, tr);
    if (cs.animationName !== 'none') inc(animationsUsed, cs.animationName);

    if (cs.display.includes('flex')) {
      flexCount++;
      if (cs.justifyContent !== 'normal') inc(justify, cs.justifyContent);
      if (cs.alignItems !== 'normal') inc(align, cs.alignItems);
    }
    if (cs.display.includes('grid')) gridCount++;

    if (cs.maxWidth !== 'none' && /px|rem|em/.test(cs.maxWidth)) inc(containerWidths, cs.maxWidth);

    const tag = el.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag) && !headings[tag] && hasText) {
      headings[tag] = {
        fontSize: cs.fontSize,
        fontWeight: cs.fontWeight,
        lineHeight: cs.lineHeight,
        letterSpacing: cs.letterSpacing,
        fontFamily: cs.fontFamily.replace(/["']/g, '').split(',')[0].trim(),
        color: toHex(cs.color),
        marginBottom: cs.marginBottom,
      };
    }
    if (tag === 'p' && !paragraph && hasText) paragraph = snap(el);
  }

  // ---------- componentes ----------
  function pick(selector, limit, filter) {
    const out = [];
    const seen = new Set();
    let els;
    try {
      els = document.querySelectorAll(selector);
    } catch (e) {
      return out;
    }
    for (const el of els) {
      if (out.length >= limit) break;
      if (!isVisible(el)) continue;
      if (filter && !filter(el)) continue;
      const s = snap(el);
      const k = sig(s);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(s);
    }
    return out;
  }

  // Navbar / header: pega o primeiro candidato visível mais ao topo.
  let navbar = null;
  {
    const cands = document.querySelectorAll(
      'header, nav, [role="navigation"], [class*="navbar" i], [class*="header" i], [class*="topbar" i]'
    );
    for (const el of cands) {
      if (!isVisible(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.top > 200) continue; // tem que estar perto do topo
      navbar = snap(el);
      navbar.linkCount = el.querySelectorAll('a').length;
      break;
    }
  }

  // Footer
  let footer = null;
  {
    const el = document.querySelector('footer, [role="contentinfo"], [class*="footer" i]');
    if (el && isVisible(el)) footer = snap(el);
  }

  // Botões (variantes distintas)
  const buttons = pick(
    'button, [role="button"], input[type="submit"], input[type="button"], a[class*="btn" i], a[class*="button" i]',
    8
  );

  // Cards: por classe + heurística (sombra/borda + radius + tem filhos)
  let cards = pick('[class*="card" i]', 6);
  if (cards.length < 3) {
    const extra = pick('div, article, section', 6, (el) => {
      const cs = getComputedStyle(el);
      const hasElevation = cs.boxShadow !== 'none' || (cs.borderTopStyle !== 'none' && cs.borderTopWidth !== '0px');
      return hasElevation && cs.borderRadius !== '0px' && el.children.length >= 1 && el.getBoundingClientRect().width < 600;
    });
    const seen = new Set(cards.map(sig));
    for (const c of extra) {
      if (cards.length >= 6) break;
      if (!seen.has(sig(c))) {
        cards.push(c);
        seen.add(sig(c));
      }
    }
  }

  // Inputs / formulários
  const inputs = pick('input:not([type="submit"]):not([type="button"]):not([type="hidden"]), textarea, select', 4);

  // Links de conteúdo
  const links = pick('main a, article a, p a, a', 3, (el) => el.textContent.trim().length > 0);

  // Badges / tags / pills
  const badges = pick('[class*="badge" i], [class*="tag" i], [class*="pill" i], [class*="chip" i]', 4);

  // ---------- estrutura / árvore de componentes ----------
  const SEMANTIC = new Set([
    'header', 'nav', 'main', 'section', 'article', 'aside', 'footer', 'form',
    'figure', 'table', 'ul', 'ol', 'button', 'label', 'fieldset', 'dialog',
  ]);
  const SKIP_TAGS = new Set(['script', 'style', 'svg', 'path', 'br', 'noscript', 'template', 'link', 'meta']);

  function describe(el) {
    const tag = el.tagName.toLowerCase();
    let cls = '';
    if (typeof el.className === 'string' && el.className.trim()) {
      cls = '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.');
    }
    const role = el.getAttribute && el.getAttribute('role');
    if (tag === 'img') {
      const alt = el.getAttribute('alt');
      return `img${cls} (${alt ? 'alt: ' + alt.slice(0, 30) : 'sem alt'})`;
    }
    if (/^h[1-6]$/.test(tag)) return `${tag} "${el.textContent.trim().slice(0, 45)}"`;
    if (tag === 'button' || role === 'button') return `button${cls} "${el.textContent.trim().slice(0, 30)}"`;
    if (tag === 'input') return `input[type=${el.getAttribute('type') || 'text'}]${cls}`;
    if (SEMANTIC.has(tag) || role) return `${tag}${cls}${role ? ` [role=${role}]` : ''}`;
    if (cls) return `${tag}${cls}`;
    return null; // wrapper sem significado → colapsa
  }

  const structureLines = [];
  function outline(el, depth, maxDepth) {
    if (depth > maxDepth || structureLines.length > 300) return;
    for (const child of el.children) {
      if (structureLines.length > 300) return;
      const tag = child.tagName.toLowerCase();
      if (SKIP_TAGS.has(tag) || !isVisible(child)) continue;
      const label = describe(child);
      if (label) {
        structureLines.push('  '.repeat(depth) + '- ' + label);
        outline(child, depth + 1, maxDepth);
      } else {
        outline(child, depth, maxDepth); // colapsa o wrapper, mantém profundidade
      }
    }
  }
  outline(document.body, 0, 6);

  // ---------- base da página ----------
  const bodyCS = getComputedStyle(document.body);
  const htmlCS = getComputedStyle(document.documentElement);
  const base = {
    background: toHex(bodyCS.backgroundColor) || toHex(htmlCS.backgroundColor),
    color: toHex(bodyCS.color),
    fontFamily: bodyCS.fontFamily.replace(/["']/g, '').trim(),
    fontSize: bodyCS.fontSize,
    lineHeight: bodyCS.lineHeight,
  };

  return {
    meta: {
      url: location.href,
      title: document.title,
      scannedNodes: total,
      truncated: all.length > MAX_NODES,
    },
    base,
    cssVars,
    colors: top(colors, 18),
    bgColors: top(bgColors, 18),
    borderColors: top(borderColors, 12),
    gradients: top(gradients, 8),
    fontFamilies: top(fontFamilies, 8),
    fontSizes: top(fontSizes, 18),
    fontWeights: top(fontWeights, 8),
    lineHeights: top(lineHeights, 10),
    letterSpacings: top(letterSpacings, 8),
    headings,
    paragraph,
    paddings: top(paddings, 18),
    margins: top(margins, 14),
    gaps: top(gaps, 12),
    radii: top(radii, 12),
    shadows: top(shadows, 10),
    containerWidths: top(containerWidths, 8),
    zIndices: top(zIndices, 12),
    transitions: top(transitions, 12),
    animationsUsed: top(animationsUsed, 12),
    keyframes,
    unreadableSheets,
    breakpoints: [...breakpoints].sort((a, b) => parseFloat(a) - parseFloat(b)),
    layout: {
      flexCount,
      gridCount,
      justify: top(justify, 8),
      align: top(align, 8),
    },
    structure: structureLines.join('\n'),
    components: { navbar, footer, buttons, cards, inputs, links, badges },
  };
})();
