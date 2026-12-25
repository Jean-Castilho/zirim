import { GridFSBucket } from "mongodb";
import { toWebp, saveToGridFS } from "../utils/image-storage.js";
import { getGridFSBucket } from "../config/db.js";
import BaseRepository from "./base.repository.js";

export default class BannerRepository extends BaseRepository {
    constructor() {
        super("banners");
    }
    
    getBucket() {
        try {
            return getGridFSBucket();
        } catch {
            return new GridFSBucket(this.db, { bucketName: "uploads" });
        }
    }

    #normalizeBanner(banner) {
        if (!banner) return null;

        return {
            _id: banner._id,
            title: banner.title || banner.titulo || "",
            description: banner.description || banner.subtitulo || "",
            imageUrl: banner.imageUrl || banner.imagem || null,
            link: banner.link || "/products",
            textoBotao: banner.textoBotao || "Ver Coleção",
            exibirBotao: banner.exibirBotao !== false,
            ativo: banner.ativo !== false,
            tipo: banner.tipo || "principal",
            local: banner.local || "hero",
            categories: Array.isArray(banner.categories) ? banner.categories : [],
            highlights: Array.isArray(banner.highlights) ? banner.highlights : [],
            ...(banner.createdAt && { createdAt: banner.createdAt }),
            ...(banner.updatedAt && { updatedAt: banner.updatedAt })
        };
    }

    async getBannerPrincipal() {
        const banner = await this.collection.findOne({
            $or: [
                { tipo: "principal" },
                { tipo: "hero" },
                { tipo: "hero_principal" },
                { local: "hero" }
            ]
        }) || await this.collection.findOne({}, { sort: { _id: 1 } });

        return this.#normalizeBanner(banner);
    }

    async uploadImageToGridFS(file) {
        if (!file?.buffer) return null;

        const bucket = this.getBucket();
        const rawName = (file.originalname || "banner")
            .replace(/\.[^/.]+$/, "")
            .replace(/[^a-zA-Z0-9._-]/g, "_");
        const filename = `banner-${Date.now()}-${rawName}.webp`;

        const data = await toWebp(file, { width: 1920, quality: 82 });
        return await saveToGridFS(bucket, filename, data, file.originalname);
    }

    async deleteImageFromGridFS(filename) {
        if (!filename) return;
        try {
            const file = await this.db.collection("uploads.files").findOne(
                { filename },
                { projection: { _id: 1 } }
            );
            if (file) {
                await this.getBucket().delete(file._id);
            }
        } catch (error) {
            console.error(`Erro ao remover imagem antiga do GridFS (${filename}):`, error);
        }
    }

    async upsertBannerPrincipal(data) {
        if (!data) return null;

        const filter = {
            $or: [
                { tipo: "principal" },
                { tipo: "hero" },
                { tipo: "hero_principal" },
                { local: "hero" }
            ]
        };

        const update = {
            $set: {
                title: data.title || "",
                description: data.description || "",
                imageUrl: data.imageUrl,
                link: data.link || "/products",
                textoBotao: data.textoBotao || "Ver Coleção",
                exibirBotao: Boolean(data.exibirBotao),
                ativo: data.ativo !== false,
                tipo: "principal",
                local: "hero",
                updatedAt: new Date()
            },
            $unset: {
                // Elimina chaves legadas e redundantes do banco
                titulo: "",
                subtitulo: "",
                imagem: ""
            },
            $setOnInsert: { createdAt: new Date(), categories: [], highlights: [] }
        };

        const result = await this.collection.findOneAndUpdate(filter, update, { upsert: true, returnDocument: 'after' });
        const updatedDoc = result?.value ?? result;
        return this.#normalizeBanner(updatedDoc);
    }

    async addCategory(categoryItem) {
        const filter = {
            $or: [
                { tipo: "principal" },
                { tipo: "hero" },
                { tipo: "hero_principal" },
                { local: "hero" }
            ]
        };
        return await this.collection.updateOne(
            filter,
            {
                $push: { categories: categoryItem },
                $set: { updatedAt: new Date() },
                $setOnInsert: { tipo: "principal", local: "hero", createdAt: new Date() }
            },
            { upsert: true }
        );
    }

    async removeCategory(categoryId) {
        const filter = {
            $or: [
                { tipo: "principal" },
                { tipo: "hero" },
                { tipo: "hero_principal" },
                { local: "hero" }
            ]
        };
        return await this.collection.updateOne(filter, {
            $pull: { categories: { id: categoryId } },
            $set: { updatedAt: new Date() }
        });
    }

    async addHighlight(highlightItem) {
        const filter = {
            $or: [
                { tipo: "principal" },
                { tipo: "hero" },
                { tipo: "hero_principal" },
                { local: "hero" }
            ]
        };
        return await this.collection.updateOne(
            filter,
            {
                $push: { highlights: highlightItem },
                $set: { updatedAt: new Date() },
                $setOnInsert: { tipo: "principal", local: "hero", createdAt: new Date() }
            },
            { upsert: true }
        );
    }

    async removeHighlight(highlightId) {
        const filter = {
            $or: [
                { tipo: "principal" },
                { tipo: "hero" },
                { tipo: "hero_principal" },
                { local: "hero" }
            ]
        };
        return await this.collection.updateOne(filter, {
            $pull: { highlights: { id: highlightId } },
            $set: { updatedAt: new Date() }
        });
    }
};