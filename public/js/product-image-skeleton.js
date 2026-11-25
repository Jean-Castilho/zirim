/**
 * Skeleton das imagens dos cards da listagem de produtos (/products).
 *
 * Os cards nascem com a classe `is-loading` (no wrapper e na imagem), o que mostra o
 * shimmer no lugar da foto. Ao carregar ou falhar, a classe é removida.
 *
 * A busca (search.js) troca o conteúdo da grade sem recarregar a página, então a escuta
 * de `load`/`error` é feita na captura do document: esses eventos não sobem pela árvore,
 * mas passam pela captura e cobrem também os cards novos.
 */
(() => {
  const LOADING_IMG = 'img.is-loading';

  const settle = (img) => {
    img.classList.remove('is-loading');
    img.closest('.product-image-wrapper')?.classList.remove('is-loading');
  };

  // Imagens que já terminaram antes deste script rodar (cache) não disparam load de novo
  const settleCompleted = (root = document) => {
    root.querySelectorAll(LOADING_IMG).forEach((img) => {
      if (img.complete) settle(img);
    });
  };

  const onImageEvent = (event) => {
    if (event.target instanceof HTMLImageElement && event.target.matches(LOADING_IMG)) {
      settle(event.target);
    }
  };

  if (!document.body.dataset.productImageSkeletonInitialized) {
    document.body.dataset.productImageSkeletonInitialized = 'true';
    document.addEventListener('load', onImageEvent, true);
    document.addEventListener('error', onImageEvent, true);
    // Mesmo evento disparado por search.js depois de trocar a grade
    document.body.addEventListener('htmx:afterSwap', () => settleCompleted());
  }

  settleCompleted();
})();
