import { toWebp, saveToGridFS } from "../utils/image-storage.js";
import BaseRepository from "./base.repository.js";

/**
 * Kits (coleções): um kit reúne variações de vários produtos.
 * Documento: { nome, descricao, imagem, ativo, pecas: [{ productId, variationId }], createdAt, updatedAt }
 * Só persistência: as regras (validação, disponibilidade na loja) ficam no KitService.
 */
export default class KitRepository extends BaseRepository {
  constructor() {
    super("kits");
  }

  /** Converte a imagem de capa em WebP e grava no GridFS. Retorna o nome do arquivo. */
  async uploadImage(file) {
    if (!file?.buffer) return null;

    const rawName = (file.originalname || "kit")
      .replace(/\.[^/.]+$/, "")
      .replace(/[^a-zA-Z0-9._-]/g, "_");
    const filename = `kit-${Date.now()}-${rawName}.webp`;

    const data = await toWebp(file, { width: 1200, quality: 82 });
    return await saveToGridFS(this.bucket, filename, data, file.originalname);
  }

  /** Remove uma imagem do GridFS pelo nome do arquivo (sem propagar falha ausente). */
  async deleteImage(filename) {
    if (!filename) return;
    const file = await this.db.collection("uploads.files").findOne(
      { filename },
      { projection: { _id: 1 } }
    );
    if (file) await this.bucket.delete(file._id);
  }
}
