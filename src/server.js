import pages from "./routes/pages.js";
import auth from "./routes/auth.js";
import delivery from "./routes/delivery.js";
import products from "./routes/product.js";
import orders from "./routes/orders.js";
import kits from "./routes/kit.js";

const Server = function (app) {
    app.use("/", pages);
    app.use("/", auth);
    app.use("/", delivery);
    app.use("/products", products);
    app.use("/orders", orders);
    app.use("/kits", kits);
};

export default Server;