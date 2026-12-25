/**
 * Conversão e gravação de imagens no GridFS (produtos, kits e banners).
 *
 * A imagem é convertida por inteiro ANTES de abrir a gravação: um arquivo corrompido
 * vira erro 400, sem derrubar o processo e sem deixar pedaços no banco.
 */
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import sharp from "sharp";
import { ValidationError } from "./errors.js";

export const toWebp = async (file, { width, quality }) => {
  try {
    return await sharp(file.buffer)
      .rotate() // respeita a orientação da câmera (fotos de celular)
      .resize({ width, fit: "inside", withoutEnlargement: true })
      .toFormat("webp", { quality })
      .toBuffer();
  } catch {
    throw new ValidationError(`Não foi possível ler a imagem "${file.originalname}". Envie outro arquivo.`);
  }
};

export const saveToGridFS = async (bucket, filename, data, originalname) => {
  const upload = bucket.openUploadStream(filename, {
    contentType: "image/webp",
    metadata: { originalname },
  });
  await pipeline(Readable.from([data]), upload);
  return filename;
};
