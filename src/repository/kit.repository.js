import sharp from "sharp";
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

    return new Promise((resolve, reject) => {
      const uploadStream = this.bucket.openUploadStream(filename, {
        contentType: "image/webp",
        metadata: { originalname: file.originalname },
      });

      const transformer = sharp(file.buffer)
        .resize({ width: 1200, fit: "inside", withoutEnlargement: true })
        .toFormat("webp", { quality: 82 });

      transformer.on("error", (err) => {
        uploadStream.abort().catch(() => {});
        reject(err);
      });
      uploadStream.on("finish", () => resolve(filename));
      uploadStream.on("error", (err) => reject(err));

      transformer.pipe(uploadStream);
    });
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
