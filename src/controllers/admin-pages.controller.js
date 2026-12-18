import BaseController from "./base.controller.js";
import UserService from "../services/user.service.js";
import ProductService from "../services/product.service.js";
import BannerService from "../services/banner.service.js";
import DeliveryService from "../services/delivery.service.js";
import DashboardService from "../services/dashboard.service.js";
import KitService from "../services/kit.service.js";

/**
 * Painéis administrativos e operacionais (admin / logística / entregador).
 */
export default class AdminPagesController extends BaseController {
  constructor(
    userService = new UserService(),
    productService = new ProductService(),
    bannerService = new BannerService(),
    deliveryService = new DeliveryService(),
    dashboardService = new DashboardService(),
    kitService = new KitService()
  ) {
    super();
    this.users = userService;
    this.products = productService;
    this.banners = bannerService;
    this.delivery = deliveryService;
    this.dashboard = dashboardService;
    this.kits = kitService;
  }

  async dashboardPage(req, res) {
    const overview = await this.dashboard.getOverview();
    return this.render(req, res, "../pages/admin/dashboard", {
      titulo: "Administração",
      message: "Gerencie as informações da loja",
      ...overview,
    });
  }

  async usersPage(req, res) {
    const users = await this.users.getAllUsers();
    return this.render(req, res, "../pages/admin/users/tabela-users", {
      titulo: "Gestão de Usuários",
      message: "Visualize e gerencie todos os usuários cadastrados",
      users,
    });
  }

  async inventory(req, res) {
    const products = await this.products.getAllProducts();
    return this.render(req, res, "../pages/admin/inventory/tabela-product", {
      titulo: "Gerenciamento de Inventário",
      message: "Controle de estoque e produtos",
      products,
    });
  }

  async addProduct(req, res) {
    return this.render(req, res, "../pages/admin/inventory/add-product", {
      titulo: "Adicionar Produto",
      message: "Cadastre um novo produto no inventário",
    });
  }

  async editProduct(req, res) {
    const product = await this.products.getProductById(req.params.id);
    return this.render(req, res, "../pages/admin/inventory/edit-product", {
      titulo: "Editar Produto",
      message: `Editando: ${product.nome}`,
      product,
    });
  }

  /** Tabela admin de kits: mostra também os ocultos, com editar e excluir. */
  async kitsTable(req, res) {
    const kits = await this.kits.getCollections({ includeHidden: true });
    return this.render(req, res, "../pages/admin/inventory/tabela-kits", {
      titulo: "Gerenciamento de Kits",
      message: "Edite, oculte ou exclua os kits da coleção",
      kits,
    });
  }

  async addKit(req, res) {
    const { products } = await this.kits.getAdminForm();
    return this.render(req, res, "../pages/admin/inventory/kit-form", {
      titulo: "Novo Kit",
      message: "Monte um kit com variações de produtos da loja.",
      kit: null,
      products,
    });
  }

  async editKit(req, res) {
    const { kit, products } = await this.kits.getAdminForm(req.params.id);
    return this.render(req, res, "../pages/admin/inventory/kit-form", {
      titulo: "Editar Kit",
      message: `Editando: ${kit.nome}`,
      kit,
      products,
    });
  }

  async editHome(req, res) {
    const homePageData = await this.banners.getHomeBanner();
    return this.render(req, res, "../pages/admin/edit-home", {
      titulo: "Editar Página Inicial",
      message: "Personalize o banner principal e os destaques.",
      homePageData,
    });
  }

  async deliveryMap(req, res) {
    const user = req.session?.user;
    const activeOrders = await this.delivery.getActiveDeliveriesForMap(user);
    return this.render(req, res, "../pages/admin/delivery/delivery", {
      titulo: "Monitoramento de Entregas",
      message: "Acompanhe os pedidos ativos no mapa",
      viewerIsAdmin: user?.role === "admin",
      activeOrders,
      mapApiKey: process.env.GOOGLE_API_KEY || "",
    });
  }

  async preparationPanel(req, res) {
    const orders = await this.delivery.getPreparationPanel(req.session?.user);
    return this.render(req, res, "../pages/admin/delivery/preparo", {
      titulo: "Painel de Preparo",
      message: "Separe os itens e marque o pedido como preparado",
      orders,
    });
  }

  async logistics(req, res) {
    const { orders, stats } = await this.delivery.getLogisticsOverview();
    return this.render(req, res, "../pages/admin/logistica/dashboard-logistica", {
      titulo: "Logística & Pedidos",
      message: "Acompanhamento detalhado da operação de vendas",
      orders,
      stats,
    });
  }

  async courierDashboard(req, res) {
    const user = req.session?.user;
    if (!user) return res.redirect("/login");

    const { deliveries, availableOrders, history } = await this.delivery.getCourierDashboardData(user._id);
    return this.render(req, res, "../pages/admin/delivery/dashboard", {
      titulo: "Minhas Entregas",
      message: "Entregas atribuídas a você",
      deliveries,
      availableOrders,
      history,
    });
  }
}
