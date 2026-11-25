/**
 * Pré-carregamento com animação de espera (skeleton), compartilhado pelas páginas.
 *
 * Marque o elemento com a URL real e a classe skeleton-loader:
 *  - <img data-src="url">   → mostra a imagem quando ela termina de baixar (recebe a classe loaded)
 *  - <div data-bg="url">    → define o background-image quando ele termina de baixar
 *
 * A imagem só é baixada quando o elemento se aproxima da área visível.
 * Em falha, <img> usa o fallback declarado em data-fallback-src (tratado pelo main.js).
 * Roda na carga inicial e após cada navegação/busca do htmx.
 */
(() => {
  const SELECTOR = 'img[data-src]:not([data-loading]), [data-bg]:not([data-loading])';
  const ROOT_MARGIN = '150px 0px';

  const sourceOf = (el) => (el.tagName === 'IMG' ? el.dataset.src : el.dataset.bg);

  const show = (el, url) => {
    if (el.tagName === 'IMG') {
      el.src = url;
    } else {
      el.style.backgroundImage = `url('${url}')`;
    }
    el.classList.remove('skeleton-loader');
    el.classList.add('loaded');
  };

  const load = (el) => {
    const url = sourceOf(el);
    if (!url || el.dataset.loading) return;
    el.dataset.loading = 'true';

    // Baixa num Image() separado: o elemento só recebe a URL quando ela já está pronta,
    // então nunca aparece meio carregada. Se falhar, exibe mesmo assim (o fallback cuida do erro).
    const preloader = new Image();
    preloader.onload = () => show(el, url);
    preloader.onerror = () => show(el, url);
    preloader.src = url;
  };

  const observe = () => {
    const targets = document.querySelectorAll(SELECTOR);
    if (targets.length === 0) return;

    if (!('IntersectionObserver' in window)) {
      targets.forEach(load);
      return;
    }

    const observer = new IntersectionObserver((entries, obs) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        obs.unobserve(entry.target);
        load(entry.target);
      });
    }, { rootMargin: ROOT_MARGIN });

    targets.forEach((target) => observer.observe(target));
  };

  window.onPageReady(observe);
  window.onPageSwap('lazy-images', observe);
})();
