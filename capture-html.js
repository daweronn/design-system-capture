// Roda DENTRO da página (content script). NÃO faz fetch (sofreria CORS).
// Apenas limpa o DOM e absolutiza URLs; o popup faz o download/embed dos recursos.
// Retorna { html, pageUrl }.
(function () {
  const baseHref = location.href;
  const abs = (url) => {
    if (!url) return url;
    try {
      return new URL(url, baseHref).href;
    } catch (e) {
      return url;
    }
  };

  const root = document.documentElement.cloneNode(true);

  // remove o que não serve para um snapshot estático
  root.querySelectorAll('script, noscript, template').forEach((n) => n.remove());

  // absolutiza URLs (mantém <link>/<style> para o popup processar)
  root.querySelectorAll('[src]').forEach((el) => el.setAttribute('src', abs(el.getAttribute('src'))));
  root.querySelectorAll('[href]').forEach((el) => el.setAttribute('href', abs(el.getAttribute('href'))));
  root.querySelectorAll('[poster]').forEach((el) => el.setAttribute('poster', abs(el.getAttribute('poster'))));
  root.querySelectorAll('[srcset]').forEach((el) => {
    const v = el
      .getAttribute('srcset')
      .split(',')
      .map((part) => {
        const seg = part.trim().split(/\s+/);
        seg[0] = abs(seg[0]);
        return seg.join(' ');
      })
      .join(', ');
    el.setAttribute('srcset', v);
  });

  // absolutiza url(...) em atributos style inline e remove animação/transição inline
  root.querySelectorAll('[style]').forEach((el) => {
    let s = el.getAttribute('style');
    s = s.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (m, q, u) =>
      /^(data:|https?:|\/\/|#)/i.test(u) ? m : `url(${q}${abs(u)}${q})`
    );
    s = s.replace(/(animation|transition)[^;]*;?/gi, '');
    if (s.trim()) el.setAttribute('style', s);
    else el.removeAttribute('style');
  });

  const head = root.querySelector('head') || root;

  const baseEl = document.createElement('base');
  baseEl.setAttribute('href', baseHref);
  head.insertBefore(baseEl, head.firstChild);

  // neutraliza animações/transições (no fim → vence a cascata)
  const styleEl = document.createElement('style');
  styleEl.setAttribute('data-dse-reset', '');
  styleEl.textContent =
    '*,*::before,*::after{animation:none !important;transition:none !important;' +
    'animation-duration:0s !important;transition-duration:0s !important;' +
    'scroll-behavior:auto !important;}';
  head.appendChild(styleEl);

  return { html: '<!DOCTYPE html>\n' + root.outerHTML, pageUrl: baseHref };
})();
