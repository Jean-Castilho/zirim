/**
 * Pré-carregamento das fotos dos cards da página /products.
 *
 * - Cada <img> nasce com data-src (URL real) e a classe skeleton-loader, que anima enquanto a foto baixa.
 * - A foto só é baixada quando o card se aproxima da área visível (IntersectionObserver).
 * - Quando termina, a imagem entra com fade-in (classe loaded). Se falhar, mostra o placeholder.
 * - Roda na carga inicial e após cada busca/filtro: search.js troca o grid e dispara htmx:afterSwap.
 */
(() => {
  const FALLBACK_SRC = '/img/placeholder-product.svg';
  const SELECTOR = '.products-grid img[data-src]:not([data-loading])';
  const ROOT_MARGIN = '200px 0px';

  const showImage = (img, src) => {
    img.src = src;
    img.classList.remove('skeleton-loader');
    img.classList.add('loaded');
  };

  const loadImage = (img) => {
    const src = img.dataset.src;
    if (!src || img.dataset.loading) return;
    img.dataset.loading = 'true';

    // Baixa num Image() separado: o <img> do card só troca de src quando a foto já está pronta,
    // então nunca aparece meio carregada.
    const preloader = new Image();
    preloader.onload = () => showImage(img, src);
    preloader.onerror = () => {
      console.warn('[Produtos] Falha ao carregar imagem:', src);
      showImage(img, FALLBACK_SRC);
    };
    preloader.src = src;
  };

  const observeImages = () => {
    const images = document.querySelectorAll(SELECTOR);
    if (images.length === 0) return;

    if (!('IntersectionObserver' in window)) {
      images.forEach(loadImage);
      return;
    }

    const observer = new IntersectionObserver((entries, obs) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        obs.unobserve(entry.target);
        loadImage(entry.target);
      });
    }, { rootMargin: ROOT_MARGIN });

    images.forEach((img) => observer.observe(img));
  };

  window.onPageReady(observeImages);

  // Listener global único: a página é trocada pelo htmx sem recarregar o script
  if (!document.body.dataset.productImagesInitialized) {
    document.body.dataset.productImagesInitialized = 'true';
    document.body.addEventListener('htmx:afterSwap', observeImages);
  }
})();
