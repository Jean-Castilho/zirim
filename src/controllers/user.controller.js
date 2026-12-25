import BaseController from "./base.controller.js";
import UserService from "../services/user.service.js";

/**
 * Gestão de usuários: perfil próprio e administração.
 */
export default class UserController extends BaseController {
    constructor(userService = new UserService()) {
        super();
        this.users = userService;
    }

    async updateUser(req, res) {
        const updatedUser = await this.users.adminUpdateUser(req.params.id, req.body);
        return this.ok(res, "Usuário atualizado com sucesso.", { user: updatedUser });
    }

    async deleteUser(req, res) {
        await this.users.deleteUser(req.params.id);
        return this.respond(req, res, { message: "Usuario excluido com sucesso." });
    }
}
