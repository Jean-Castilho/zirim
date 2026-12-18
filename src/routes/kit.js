import express from "express";
import KitController from "../controllers/kit.controller.js";
import { requireAuth, requireAdmin, validateCsrfToken } from "../middleware/auth.middleware.js";
import { imageUpload, handleUploadErrors } from "../utils/upload.js";

const kits = new KitController();
const upload = imageUpload();
const router = express.Router();

// Mesma ordem de middlewares de /products: o upload lê o corpo antes da validação do CSRF
router.post("/", requireAuth, requireAdmin, handleUploadErrors(upload.single("imagem")), validateCsrfToken, kits.handle("create"));
router.put("/:id", requireAuth, requireAdmin, handleUploadErrors(upload.single("imagem")), validateCsrfToken, kits.handle("update"));
router.delete("/:id", requireAuth, requireAdmin, validateCsrfToken, kits.handle("remove"));

export default router;
