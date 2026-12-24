import { Router } from "express";
import { crearControladorSalud } from "../controladores/salud.js";

/**
 * Construye el enrutador principal de la API bajo el prefijo /api.
 */
export function crearEnrutadorApi(config) {
  const router = Router();

  router.get("/health", crearControladorSalud(config));

  return router;
}
