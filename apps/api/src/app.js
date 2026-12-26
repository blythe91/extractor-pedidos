import express from "express";
import { cargarConfiguracionApi } from "./configuracion/index.js";
import {
  manejarErrorCentralizado,
  manejarRutaNoEncontrada,
} from "./middleware/errores.js";
import { crearEnrutadorApi } from "./rutas/index.js";

/**
 * Crea la aplicación Express sin iniciar el servidor HTTP.
 */
export function crearApp({
  config = cargarConfiguracionApi(),
  db,
  extraerPedido,
  ahora,
  configurarRutasExtra,
} = {}) {
  const app = express();

  app.disable("x-powered-by");
  if (db !== undefined) {
    app.locals.db = db;
  }

  app.use(express.json({ limit: config.limiteJson }));
  app.use(
    config.prefijoRutas,
    crearEnrutadorApi(config, { db, extraerPedido, ahora })
  );

  if (typeof configurarRutasExtra === "function") {
    configurarRutasExtra(app);
  }

  app.use(manejarRutaNoEncontrada);
  app.use(manejarErrorCentralizado);

  return app;
}
