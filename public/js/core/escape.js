/**
 * Escape de HTML e de atributos para os scripts das páginas.
 * Carregado no <head> do layout, antes de qualquer script de página.
 * Escapa também aspas simples, então serve para texto e para atributos.
 */
(() => {
  const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ESCAPES[character]);

  window.escapeHtml = escapeHtml;
  window.escapeAttr = escapeHtml;
})();
