import { ObjectId } from "mongodb";
import BaseRepository from "./base.repository.js";
import { buildSearchText } from "../utils/search-text.js";

import { ValidationError, NotFoundError, GeneralError, ConflictError } from "../utils/errors.js";
import { resolveAdjustedStock } from "../utils/stock-adjust.js";
import { toWebp, saveToGridFS } from "../utils/image-storage.js";

/** Quantas vezes a edição relê o produto e tenta gravar antes de desistir (conflito de estoque). */
const MAX_UPDATE_ATTEMPTS = 3;
const MAX_IMAGES_PER_VARIATION = 5;

export default class ProductRepository extends BaseRepository {
  constructor() {
    super("products");
  }

  /**
   * Normaliza uma variação do formulário/API.
   * O `_id` é estável: se a variação enviada referencia uma variação existente do produto,
   * mantém o mesmo `_id`; caso contrário, cria um novo. Pedidos guardam esse `_id`
   * para debitar exatamente a variação comprada.
   */
  #processVariationObject(variationSource, existingVariationIds = new Set()) {
    const activeValue = Array.isArray(variationSource.ativo)
      ? variationSource.ativo
      : [variationSource.ativo];
    const submittedId = String(variationSource._id ?? '');
    const variationId = existingVariationIds.has(submittedId)
      ? new ObjectId(submittedId)
      : new ObjectId();
    return {
      _id: variationId,
      sku: variationSource.sku || '',
      cores: variationSource.cores ? String(variationSource.cores).split(',').map(c => c.trim()).filter(Boolean) : [],
      tamanhos: variationSource.tamanhos ? String(variationSource.tamanhos).split(',').map(t => t.trim()).filter(Boolean) : [],
      preco: parseFloat(variationSource.preco) || 0,
      estoque: parseInt(variationSource.estoque, 10) || 0,
      ativo: activeValue.some(value => value === 'true' || value === true),
      imagens: variationSource.imagens || [],
    };
  }

  #extractVariations(body = {}) {
    const nestedVariations = body.variacoes ?? body.variations;
    if (Array.isArray(nestedVariations)) return nestedVariations;
    if (nestedVariations && typeof nestedVariations === "object") {
      return Object.keys(nestedVariations)
        .sort((a, b) => Number(a) - Number(b))
        .map(index => nestedVariations[index]);
    }

    const variations = [];
    for (const [key, value] of Object.entries(body)) {
      const match = key.match(/^(?:variacoes|variations)\[(\d+)\]\[(\w+)\]$/);
      if (!match) continue;
      const index = Number(match[1]);
      variations[index] ||= {};
      variations[index][match[2]] = value;
    }
    return variations;
  }

  #mapVariationFiles(files = []) {
    const filesByVariation = new Map();
    for (const file of files) {
      const match = file.fieldname.match(/^(?:variacoes|variations)\[(\d+)\]\[imagens\]$/);
      if (!match) continue;
      const index = Number(match[1]);
      const variationFiles = filesByVariation.get(index) || [];
      variationFiles.push(file);
      filesByVariation.set(index, variationFiles);
    }
    return filesByVariation;
  }

  async #uploadFileWithRetry(file, retries = 3) {
    // Conversão fora do laço: imagem inválida não adianta repetir.
    const data = await toWebp(file, { width: 1200, quality: 80 });
    for (let attempt = 1; ; attempt++) {
      const uniqueName = `${Date.now()}-${Math.random().toString(36).slice(2)}.webp`;
      try {
        return await saveToGridFS(this.bucket, uniqueName, data, file.originalname);
      } catch (error) {
        if (attempt >= retries) throw error;
      }
    }
  }

  /**
   * Envia as fotos de cada variação (no máximo MAX_IMAGES_PER_VARIATION).
   * Cada nome gravado entra em `saved`, para ser apagado se o salvamento falhar.
   */
  async #uploadByVariation(filesByVariation, saved) {
    const uploadedByIndex = new Map();
    for (const [index, files] of filesByVariation) {
      const results = await Promise.allSettled(
        files.slice(0, MAX_IMAGES_PER_VARIATION).map((file) => this.#uploadFileWithRetry(file))
      );
      const names = results.filter((r) => r.status === "fulfilled").map((r) => r.value);
      saved.push(...names);
      const failed = results.find((r) => r.status === "rejected");
      if (failed) throw failed.reason;
      uploadedByIndex.set(index, names);
    }
    return uploadedByIndex;
  }

  /** Executa o salvamento; se falhar, apaga as imagens enviadas nesta requisição. */
  async #withUploads(work) {
    const saved = [];
    try {
      return await work(saved);
    } catch (error) {
      await this.#deleteImages(saved).catch((cleanupError) =>
        console.error("Falha ao apagar imagens de um salvamento cancelado:", cleanupError.message));
      throw error;
    }
  }

  async #deleteImages(names) {
    if (names.length === 0) return;
    const files = await this.db.collection('uploads.files').find({ filename: { $in: names } }).toArray();
    await Promise.all(files.map((file) => this.bucket.delete(file._id)));
  }

  async createProductWithImages(body, files = []) {
    return await this.#withUploads((saved) => this.#createProduct(body, files, saved));
  }

  async #createProduct(body, files, saved) {
    const variationFilesMap = this.#mapVariationFiles(files);
    const rawVariations = this.#extractVariations(body);
    if (rawVariations.length === 0 && (body.cores || body.tamanhos || body.preco || body.estoque || variationFilesMap.has(0))) {
      rawVariations.push(body);
    }

    const uploadedByIndex = await this.#uploadByVariation(variationFilesMap, saved);
    const processedVariations = rawVariations.map((variationBody, index) => this.#processVariationObject({
      ...variationBody,
      imagens: uploadedByIndex.get(index) || [],
    }));

    const productData = {
      nome: body.name || body.nome,
      variacoes: processedVariations,
      categoria: body.categoria,
      descricao: body.descricao,
      comentarios: [],
    };
    productData.searchText = buildSearchText(productData);

    const insertedId = await super.create(productData);
    return { message: "Produto adicionado com sucesso!", productId: insertedId };
  }

  async findLatest(limit = 5, projection = {}) {
    return await this.collection.find({}, { projection }).sort({ _id: -1 }).limit(limit).toArray();
  }

  async findByIds(ids, projection = {}) {
    const validIds = ids.filter(id => ObjectId.isValid(id)).map(id => new ObjectId(id));
    if (validIds.length === 0) return [];
    return await this.collection.find({ _id: { $in: validIds } }, { projection }).toArray();
  }

  async updateProductWithImages(id, body, files = []) {
    if (!ObjectId.isValid(id)) throw new ValidationError("ID de produto inválido.");
    if (!await super.findById(id)) throw new NotFoundError("Produto não encontrado.");

    return await this.#withUploads((saved) => this.#updateProduct(id, body, files, saved));
  }

  async #updateProduct(id, body, files, saved) {
    const filesByVariation = this.#mapVariationFiles(files);
    const submittedVariations = this.#extractVariations(body);

    // Imagens novas são enviadas uma vez, antes da gravação (as tentativas abaixo não reenviam).
    const uploadedByIndex = await this.#uploadByVariation(filesByVariation, saved);

    // Gravação condicional: só grava se a lista de variações não mudou desde a leitura.
    // Se uma venda alterou o estoque durante a edição, relê e recalcula.
    for (let attempt = 1; attempt <= MAX_UPDATE_ATTEMPTS; attempt++) {
      const existingProduct = await super.findById(id);
      if (!existingProduct) throw new NotFoundError("Produto não encontrado.");

      const productData = this.#buildProductUpdate(existingProduct, body, submittedVariations, uploadedByIndex);
      // Se o campo `variacoes` não existia, o filtro precisa ser `$exists: false` (não um valor igual a um objeto).
      const variationsGuard = existingProduct.variacoes === undefined
        ? { $exists: false }
        : existingProduct.variacoes;
      const result = await this.collection.updateOne(
        { _id: new ObjectId(id), variacoes: variationsGuard },
        { $set: productData }
      );
      if (result.matchedCount === 1) return await super.findById(id);
    }

    throw new ConflictError("O estoque mudou durante a edição. Revise os valores e salve novamente.");
  }

  /** Monta os dados gravados. Estoque de variação existente é ajustado sobre o valor atual. */
  #buildProductUpdate(existingProduct, body, submittedVariations, uploadedByIndex) {
    const rawVariations = submittedVariations.length ? submittedVariations : existingProduct.variacoes || [];
    // Imagens já existentes do produto: só podem ser reaproveitadas, nunca referenciadas de outro produto.
    const existingImageNames = new Set((existingProduct.variacoes || []).flatMap(v => v.imagens || []));
    const existingById = new Map((existingProduct.variacoes || []).map(v => [String(v._id), v]));
    const existingVariationIds = new Set(existingById.keys());

    const processedVariations = rawVariations.map((variation, index) => {
      // O formulário envia as imagens atuais de CADA variação (imagensAtuais), para que a
      // remoção/renumeração de variações no front não troque imagens entre variações.
      const keptImages = variation.imagensAtuais !== undefined
        ? String(variation.imagensAtuais).split(',').map(name => name.trim()).filter(name => existingImageNames.has(name))
        : existingProduct.variacoes?.[index]?.imagens || [];
      const images = uploadedByIndex.has(index) ? uploadedByIndex.get(index) : keptImages;

      const processed = this.#processVariationObject({ ...variation, imagens: images }, existingVariationIds);
      const current = existingById.get(String(processed._id));
      if (current) {
        processed.estoque = resolveAdjustedStock({
          requested: variation.estoque,
          base: variation.estoqueBase,
          current: current.estoque,
        });
      }
      return processed;
    });

    const productData = {
      nome: body.name || body.nome,
      variacoes: processedVariations,
      categoria: body.categoria,
      descricao: body.descricao,
    };
    productData.searchText = buildSearchText(productData);
    return productData;
  }

  async deleteProductAndImages(id) {
    if (!ObjectId.isValid(id)) throw new ValidationError("ID de produto inválido.");

    const product = await super.findById(id);
    if (!product) throw new NotFoundError("Produto não encontrado.");

    const imageNames = [...new Set((product.variacoes || []).flatMap(variation => variation.imagens || []))];
    await this.#deleteImages(imageNames);

    const isDeleted = await super.delete(id);
    if (!isDeleted) throw new GeneralError("Não foi possível deletar o produto.", 500);

    return { success: true };
  }

  async getImageMetadata(filename) {
    return await this.db.collection('uploads.files').findOne({ filename });
  }
  
  getImageStream(filename) {
    return this.bucket.openDownloadStreamByName(filename);
  }
}
