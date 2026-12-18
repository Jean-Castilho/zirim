import { ObjectId } from "mongodb";
import KitRepository from "../repository/kit.repository.js";
import ProductRepository from "../repository/product.repository.js";
import { NotFoundError, ValidationError } from "../utils/errors.js";
import { isVariationActive } from "../utils/product-visibility.js";

export const MIN_KIT_PIECES = 2;
export const MAX_KIT_PIECES = 10;
const MAX_NAME_LENGTH = 120;
const MAX_DESCRIPTION_LENGTH = 2000;

const OBJECT_ID_RE = /^[a-f\d]{24}$/i;
const isObjectIdString = (value) => OBJECT_ID_RE.test(String(value ?? ""));

const cleanString = (value) => (typeof value === "string" ? value.trim() : "");
const toBool = (value) => value === true || value === "true" || value === "on";

/** Texto curto de uma variação para a vitrine e o formulário: cores · tamanhos (ou SKU). */
export const describeVariation = (variation = {}) => {
  const parts = [
    (variation.cores || []).join(", "),
    (variation.tamanhos || []).join(", "),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : (variation.sku || "Variação única");
};

/** As peças chegam como JSON (formulário) ou como array (API). */
const parsePieces = (raw) => {
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw || "[]");
    } catch {
      throw new ValidationError("A lista de peças está em formato inválido.");
    }
  }
  if (Array.isArray(raw)) return raw;
  throw new ValidationError("Informe as peças do kit.");
};

/**
 * Regras de kits (coleções): validação, montagem da vitrine e ciclo de vida da imagem de capa.
 *
 * Disponibilidade na loja: o kit aparece só se estiver ativo e TODAS as peças estiverem visíveis
 * (produto existente com a variação ativa). Um kit incompleto não é vendido pela metade.
 */
export default class KitService {
  constructor(repository = new KitRepository(), productRepository = new ProductRepository()) {
    this.repository = repository;
    this.products = productRepository;
  }

  /** Vitrine pública (ou área admin, que vê também os kits ocultos). */
  async getCollections({ includeHidden = false } = {}) {
    const kits = await this.repository.findAll({}, { sort: { _id: -1 } });
    const productsById = await this.#loadProducts(kits);
    const views = kits.map((kit) => this.#toView(kit, productsById));
    return includeHidden ? views : views.filter((kit) => kit.disponivel);
  }

  /** Dados do formulário admin: lista de produtos com variações e, se houver id, o kit. */
  async getAdminForm(id = null) {
    const products = (await this.products.findAll({}, {
      projection: { nome: 1, variacoes: 1 },
      sort: { nome: 1 },
    })).map((product) => ({
      _id: String(product._id),
      nome: product.nome,
      variacoes: (product.variacoes || []).map((variation) => ({
        _id: String(variation._id),
        label: describeVariation(variation),
        preco: variation.preco ?? 0,
        ativo: isVariationActive(variation),
      })),
    }));

    if (!id) return { kit: null, products };

    const kit = await this.#findKit(id);
    const productsById = await this.#loadProducts([kit]);
    return { kit: this.#toView(kit, productsById), products };
  }

  async createKit(body = {}, file = null) {
    const data = await this.#buildData(body, { ativoAtual: true });

    let uploadedImage = null;
    try {
      uploadedImage = file ? await this.repository.uploadImage(file) : null;
      const now = new Date();
      const _id = await this.repository.create({
        ...data,
        imagem: uploadedImage,
        createdAt: now,
        updatedAt: now,
      });
      return { _id };
    } catch (error) {
      await this.#discardImage(uploadedImage, "limpeza após erro");
      throw error;
    }
  }

  async updateKit(id, body = {}, file = null) {
    const current = await this.#findKit(id);
    const previousImage = current.imagem || null;
    const data = await this.#buildData(body, { ativoAtual: current.ativo !== false });

    let uploadedImage = null;
    try {
      uploadedImage = file ? await this.repository.uploadImage(file) : null;
      await this.repository.update(id, {
        ...data,
        imagem: uploadedImage || previousImage,
        updatedAt: new Date(),
      });
    } catch (error) {
      await this.#discardImage(uploadedImage, "limpeza após erro");
      throw error;
    }

    // A imagem antiga só sai depois que o kit já aponta para a nova
    if (uploadedImage && previousImage && previousImage !== uploadedImage) {
      void this.#discardImage(previousImage, "capa substituída");
    }
    return { _id: String(current._id) };
  }

  async deleteKit(id) {
    const kit = await this.#findKit(id);
    await this.repository.delete(id);
    void this.#discardImage(kit.imagem, "kit excluído");
  }

  async #findKit(id) {
    if (!isObjectIdString(id)) throw new NotFoundError("Kit não encontrado.");
    const kit = await this.repository.findById(id);
    if (!kit) throw new NotFoundError("Kit não encontrado.");
    return kit;
  }

  async #buildData(body, { ativoAtual }) {
    const nome = cleanString(body.nome ?? body.name);
    if (!nome) throw new ValidationError("O nome do kit é obrigatório.");
    if (nome.length > MAX_NAME_LENGTH) {
      throw new ValidationError(`O nome do kit deve ter no máximo ${MAX_NAME_LENGTH} caracteres.`);
    }

    const descricao = cleanString(body.descricao);
    if (descricao.length > MAX_DESCRIPTION_LENGTH) {
      throw new ValidationError(`A descrição deve ter no máximo ${MAX_DESCRIPTION_LENGTH} caracteres.`);
    }

    return {
      nome,
      descricao,
      ativo: body.ativo === undefined ? ativoAtual : toBool(body.ativo),
      pecas: await this.#validatePieces(parsePieces(body.pecas)),
    };
  }

  /** Confere quantidade, formato, duplicatas e se cada variação pertence ao produto informado. */
  async #validatePieces(list) {
    if (list.length < MIN_KIT_PIECES) {
      throw new ValidationError(`Um kit precisa de pelo menos ${MIN_KIT_PIECES} peças.`);
    }
    if (list.length > MAX_KIT_PIECES) {
      throw new ValidationError(`Um kit aceita no máximo ${MAX_KIT_PIECES} peças.`);
    }

    const seen = new Set();
    const pieces = list.map((item) => {
      const productId = String(item?.productId ?? "");
      const variationId = String(item?.variationId ?? "");
      if (!isObjectIdString(productId) || !isObjectIdString(variationId)) {
        throw new ValidationError("Cada peça precisa de um produto e de uma variação válidos.");
      }
      const key = `${productId}:${variationId}`;
      if (seen.has(key)) {
        throw new ValidationError("A mesma variação não pode aparecer duas vezes no kit.");
      }
      seen.add(key);
      return { productId, variationId };
    });

    const productIds = [...new Set(pieces.map((piece) => piece.productId))];
    const products = await this.products.findByIds(productIds, { variacoes: 1 });
    const productsById = new Map(products.map((product) => [String(product._id), product]));

    for (const piece of pieces) {
      const product = productsById.get(piece.productId);
      if (!product) throw new ValidationError("Um dos produtos escolhidos não existe mais.");
      const belongs = (product.variacoes || []).some((variation) => String(variation._id) === piece.variationId);
      if (!belongs) {
        throw new ValidationError("Uma das variações escolhidas não pertence ao produto informado.");
      }
    }

    return pieces.map((piece) => ({
      productId: new ObjectId(piece.productId),
      variationId: new ObjectId(piece.variationId),
    }));
  }

  /** Carrega, em uma consulta, os produtos citados nas peças de todos os kits. */
  async #loadProducts(kits) {
    const ids = [...new Set(kits.flatMap((kit) => (kit.pecas || []).map((piece) => String(piece.productId))))];
    if (ids.length === 0) return new Map();
    const products = await this.products.findByIds(ids, { nome: 1, variacoes: 1 });
    return new Map(products.map((product) => [String(product._id), product]));
  }

  /** Converte o kit gravado no formato da vitrine e do formulário (só campos seguros). */
  #toView(kit, productsById) {
    const pecas = (kit.pecas || []).map((piece) => this.#toPieceView(piece, productsById));
    const ativo = kit.ativo !== false;

    return {
      _id: String(kit._id),
      nome: kit.nome,
      descricao: kit.descricao || "",
      ativo,
      imagemPropria: kit.imagem || null,
      imagem: kit.imagem || pecas.find((piece) => piece.imagem)?.imagem || null,
      pecas,
      disponivel: ativo && pecas.length >= MIN_KIT_PIECES && pecas.every((piece) => piece.disponivel),
    };
  }

  #toPieceView(piece, productsById) {
    const productId = String(piece.productId);
    const variationId = String(piece.variationId);
    const product = productsById.get(productId);
    const variation = product?.variacoes?.find((item) => String(item._id) === variationId);

    return {
      productId,
      variationId,
      nome: product?.nome || "Produto removido",
      variacao: variation ? describeVariation(variation) : "",
      preco: variation?.preco ?? null,
      imagem: variation?.imagens?.[0] || null,
      ativo: Boolean(variation) && isVariationActive(variation),
      disponivel: Boolean(product && variation && isVariationActive(variation)),
    };
  }

  async #discardImage(filename, context) {
    if (!filename) return;
    try {
      await this.repository.deleteImage(filename);
    } catch (error) {
      console.error(`Falha ao remover imagem do kit (${context}):`, error);
    }
  }
}
