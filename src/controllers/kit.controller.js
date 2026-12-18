import BaseController from "./base.controller.js";
import KitService from "../services/kit.service.js";

/**
 * Kits (coleções): criação, edição e exclusão. Formulário comum redireciona para a coleção;
 * chamadas com Accept: application/json (o formulário admin) recebem a resposta em JSON.
 */
export default class KitController extends BaseController {
  constructor(kitService = new KitService()) {
    super();
    this.kits = kitService;
  }

  async create(req, res) {
    const kit = await this.kits.createKit(req.body, req.file);
    return this.respond(req, res, {
      status: 201,
      message: "Kit criado com sucesso!",
      data: { kit },
      redirectTo: "/colecao",
    });
  }

  async update(req, res) {
    const kit = await this.kits.updateKit(req.params.id, req.body, req.file);
    return this.respond(req, res, {
      message: "Kit atualizado com sucesso!",
      data: { kit },
      redirectTo: "/colecao",
    });
  }

  async remove(req, res) {
    await this.kits.deleteKit(req.params.id);
    return this.respond(req, res, {
      message: "Kit excluído com sucesso.",
      htmx: { notify: true },
    });
  }
}
