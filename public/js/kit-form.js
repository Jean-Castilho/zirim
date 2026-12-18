/**
 * Script da página admin/inventory/kit-form.ejs: monta as peças do kit e envia o formulário.
 * Criar usa POST /kits; editar usa PUT /kits/:id (data-method). Excluir usa DELETE.
 */
(() => {
  const MIN_PIECES = 2;
  const MAX_PIECES = 10;

  const escapeHtml = (value) => String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const formatPrice = (value) => Number(value || 0)
    .toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  /** Chamada HTTP da página: envia o CSRF e interpreta a resposta JSON. */
  async function request(url, method, body) {
    const csrf = document.querySelector('#kit-form input[name="_csrf"]')?.value || '';
    let response;
    try {
      response = await fetch(url, {
        method,
        body,
        headers: { Accept: 'application/json', 'x-csrf-token': csrf },
        credentials: 'same-origin',
      });
    } catch {
      throw new Error('Sem conexão com o servidor. Verifique sua internet e tente novamente.');
    }

    if (response.redirected || response.status === 401) {
      window.location.href = '/login';
      throw new Error('Sua sessão expirou. Entre novamente para continuar.');
    }

    const isJson = (response.headers.get('content-type') || '').includes('application/json');
    if (!isJson) {
      throw new Error(`Erro inesperado do servidor (${response.status}). Recarregue a página e tente de novo.`);
    }

    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.success === false) {
      throw new Error(data.message || data.error || 'Não foi possível concluir a operação.');
    }
    return data;
  }

  const init = () => {
    const builder = document.getElementById('kit-builder');
    const form = document.getElementById('kit-form');
    if (!builder || !form) return;

    const products = JSON.parse(builder.dataset.products || '[]');
    const productsById = new Map(products.map((product) => [product._id, product]));
    // Estado das peças: só ids são enviados; nome e rótulo vêm do catálogo carregado
    let pieces = JSON.parse(builder.dataset.pieces || '[]').map((piece) => ({
      productId: piece.productId,
      variationId: piece.variationId,
      nome: piece.nome,
      variacao: piece.variacao,
    }));

    const productSelect = document.getElementById('piece-product');
    const variationSelect = document.getElementById('piece-variation');
    const addButton = document.getElementById('add-piece-btn');
    const list = document.getElementById('pieces-list');
    const emptyHint = document.getElementById('pieces-empty');

    const findVariation = (productId, variationId) =>
      productsById.get(productId)?.variacoes.find((variation) => variation._id === variationId);

    products.forEach((product) => {
      const option = document.createElement('option');
      option.value = product._id;
      option.textContent = product.nome;
      productSelect.appendChild(option);
    });

    productSelect.addEventListener('change', () => {
      const product = productsById.get(productSelect.value);
      variationSelect.innerHTML = '<option value="">Escolha a variação</option>';
      (product?.variacoes || []).forEach((variation) => {
        const option = document.createElement('option');
        option.value = variation._id;
        option.textContent = `${variation.label} — ${formatPrice(variation.preco)}${variation.ativo ? '' : ' (inativa)'}`;
        variationSelect.appendChild(option);
      });
      variationSelect.disabled = !product;
    });

    const renderPieces = () => {
      emptyHint.hidden = pieces.length > 0;
      list.innerHTML = pieces.map((piece, index) => {
        const product = productsById.get(piece.productId);
        const variation = findVariation(piece.productId, piece.variationId);
        const name = product ? product.nome : (piece.nome || 'Produto removido');
        const label = variation ? variation.label : (piece.variacao || '');
        const price = variation ? formatPrice(variation.preco) : '';
        const warning = variation && !variation.ativo
          ? '<span class="piece-item-warning">Variação inativa: o kit ficará oculto na loja</span>'
          : (!variation ? '<span class="piece-item-warning">Peça indisponível: o kit ficará oculto na loja</span>' : '');

        return `
          <li class="piece-item">
            <div class="piece-item-info">
              <strong>${escapeHtml(name)}</strong>
              ${label ? `<span>${escapeHtml(label)}</span>` : ''}
              ${warning}
            </div>
            ${price ? `<span class="piece-item-price">${escapeHtml(price)}</span>` : ''}
            <button type="button" class="piece-remove" data-index="${index}" aria-label="Remover peça" title="Remover peça">&times;</button>
          </li>`;
      }).join('');
    };

    addButton.addEventListener('click', () => {
      const productId = productSelect.value;
      const variationId = variationSelect.value;
      if (!productId || !variationId) {
        return window.zirimDialog.notify('Escolha o produto e a variação antes de adicionar.', { tone: 'warning' });
      }
      if (pieces.some((piece) => piece.productId === productId && piece.variationId === variationId)) {
        return window.zirimDialog.notify('Esta variação já está no kit.', { tone: 'warning' });
      }
      if (pieces.length >= MAX_PIECES) {
        return window.zirimDialog.notify(`Um kit aceita no máximo ${MAX_PIECES} peças.`, { tone: 'warning' });
      }

      pieces.push({ productId, variationId });
      renderPieces();
      productSelect.value = '';
      variationSelect.innerHTML = '<option value="">Escolha a variação</option>';
      variationSelect.disabled = true;
    });

    list.addEventListener('click', (event) => {
      const button = event.target.closest('.piece-remove');
      if (!button) return;
      pieces.splice(Number(button.dataset.index), 1);
      renderPieces();
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();

      if (pieces.length < MIN_PIECES) {
        return window.zirimDialog.notify(`Adicione pelo menos ${MIN_PIECES} peças ao kit.`, {
          title: 'Peças insuficientes',
          tone: 'warning',
        });
      }

      const data = new FormData(form);
      // Arquivo vazio (nenhuma capa escolhida) não deve ser enviado
      const cover = data.get('imagem');
      if (!(cover instanceof File) || cover.size === 0) data.delete('imagem');

      data.set('ativo', document.getElementById('kit-ativo').checked ? 'true' : 'false');
      data.set('pecas', JSON.stringify(pieces.map(({ productId, variationId }) => ({ productId, variationId }))));

      const submitButton = form.querySelector('button[type="submit"]');
      try {
        await window.zirimHttp.withBusy(submitButton, 'Salvando...', async () => {
          const result = await request(form.dataset.action, form.dataset.method, data);
          await window.zirimDialog.notify(result.message || 'Kit salvo com sucesso!', { tone: 'success' });
          window.location.assign('/colecao');
        });
      } catch (error) {
        window.zirimHttp.reportError(error);
      }
    });

    document.getElementById('delete-kit-btn')?.addEventListener('click', async () => {
      const name = document.getElementById('kit-nome').value.trim();
      const confirmed = await window.zirimDialog.confirm(
        `Excluir o kit "${name}"? As peças continuam disponíveis na loja.`,
        { title: 'Excluir kit', tone: 'danger', confirmLabel: 'Excluir', cancelLabel: 'Cancelar' }
      );
      if (!confirmed) return;

      const deleteButton = document.getElementById('delete-kit-btn');
      try {
        await window.zirimHttp.withBusy(deleteButton, 'Excluindo...', async () => {
          await request(form.dataset.action, 'DELETE');
          window.location.assign('/colecao');
        });
      } catch (error) {
        window.zirimHttp.reportError(error);
      }
    });

    renderPieces();
  };

  window.onPageReady(init);
})();
