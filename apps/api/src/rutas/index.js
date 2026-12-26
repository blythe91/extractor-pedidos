import { Router } from "express";
import { crearControladorAutenticacion } from "../controladores/autenticacion.js";
import { crearControladoresOperativos } from "../controladores/operativos.js";
import { crearControladorSalud } from "../controladores/salud.js";
import { crearControladorUsuarios } from "../controladores/usuarios.js";
import { crearMiddlewareAutenticacion } from "../middleware/autenticacion.js";
import { requerirRol } from "../middleware/autorizacion.js";
import {
  crearMiddlewareCsrf,
  crearRateLimiterLogin,
} from "../middleware/seguridad.js";
import { crearServicioAutenticacion } from "../servicios/autenticacion.js";
import { crearServicioCredenciales } from "../servicios/credenciales.js";
import { crearServicioExtracciones } from "../servicios/extracciones.js";
import { crearServicioPedidos } from "../servicios/pedidos.js";
import { crearServicioPromotores } from "../servicios/promotores.js";
import { crearServicioSesiones } from "../servicios/sesiones.js";

/**
 * Construye el enrutador principal de la API bajo el prefijo /api.
 */
export function crearEnrutadorApi(
  config,
  { db, ahora, opcionesScrypt, extraerPedido, opcionesExtracciones } = {}
) {
  const router = Router();

  router.get("/health", crearControladorSalud(config, { db }));

  if (!db) {
    return router;
  }

  const servicioCredenciales = crearServicioCredenciales(opcionesScrypt);
  const servicioSesiones = crearServicioSesiones(db, {
    entorno: config.entorno,
    duracionSegundos: config.duracionSesionSegundos,
    ahora,
  });
  const servicioAutenticacion = crearServicioAutenticacion(db, {
    servicioCredenciales,
    servicioSesiones,
    ahora,
  });
  const servicioPromotores = crearServicioPromotores(db, { ahora });
  const servicioExtracciones = crearServicioExtracciones(db, {
    servicioPromotores,
    extraerPedidoFn: extraerPedido,
    ahora,
    entorno: config.entorno,
    ...opcionesExtracciones,
  });
  const servicioPedidos = crearServicioPedidos(db, { ahora });

  const rateLimiterLogin = crearRateLimiterLogin(config.rateLimitLogin);
  const validarCsrf = crearMiddlewareCsrf(config);
  const requerirAuth = crearMiddlewareAutenticacion(servicioSesiones);

  const ctrlAuth = crearControladorAutenticacion({
    servicioAutenticacion,
    servicioSesiones,
    rateLimiterLogin,
  });
  const ctrlUsuarios = crearControladorUsuarios(db, {
    servicioCredenciales,
    servicioAutenticacion,
    servicioSesiones,
  });
  const ctrlOperativos = crearControladoresOperativos(db, {
    servicioPromotores,
    servicioExtracciones,
    servicioPedidos,
  });

  // Protección CSRF en todas las mutaciones bajo /api
  router.use(validarCsrf);

  // Autenticación pública / sesión
  router.post("/auth/login", rateLimiterLogin.middleware, ctrlAuth.login);
  router.post("/auth/logout", ctrlAuth.logout);
  router.get("/auth/me", requerirAuth, ctrlAuth.me);

  // Administración de usuarios y sesiones (solo ADMINISTRADOR)
  router.get(
    "/usuarios",
    requerirAuth,
    requerirRol("ADMINISTRADOR"),
    ctrlUsuarios.listar
  );
  router.post(
    "/usuarios",
    requerirAuth,
    requerirRol("ADMINISTRADOR"),
    ctrlUsuarios.crear
  );
  router.patch(
    "/usuarios/:id",
    requerirAuth,
    requerirRol("ADMINISTRADOR"),
    ctrlUsuarios.actualizar
  );
  router.patch(
    "/usuarios/:id/password",
    requerirAuth,
    requerirRol("ADMINISTRADOR"),
    ctrlUsuarios.cambiarPassword
  );
  router.post(
    "/usuarios/:id/desactivar",
    requerirAuth,
    requerirRol("ADMINISTRADOR"),
    ctrlUsuarios.desactivar
  );

  router.get(
    "/sesiones",
    requerirAuth,
    requerirRol("ADMINISTRADOR"),
    ctrlUsuarios.listarSesiones
  );
  router.delete(
    "/sesiones/:id",
    requerirAuth,
    requerirRol("ADMINISTRADOR"),
    ctrlUsuarios.revocarSesion
  );

  // Promotores y vinculaciones externas
  router.get(
    "/promotores",
    requerirAuth,
    requerirRol("ADMINISTRADOR", "OPERADOR_OPERACIONES", "PROMOTOR"),
    ctrlOperativos.listarPromotores
  );
  router.post(
    "/promotores",
    requerirAuth,
    requerirRol("ADMINISTRADOR"),
    ctrlOperativos.crearPromotor
  );
  router.patch(
    "/promotores/:id",
    requerirAuth,
    requerirRol("ADMINISTRADOR"),
    ctrlOperativos.actualizarPromotor
  );
  router.post(
    "/cuentas-externas/vincular",
    requerirAuth,
    requerirRol("ADMINISTRADOR", "OPERADOR_OPERACIONES"),
    ctrlOperativos.vincularCuentaExterna
  );

  // Consultas y administración de clientes, familias y productos
  router.get(
    "/clientes",
    requerirAuth,
    requerirRol("ADMINISTRADOR", "OPERADOR_OPERACIONES", "PROMOTOR"),
    ctrlOperativos.listarClientes
  );
  router.post(
    "/clientes",
    requerirAuth,
    requerirRol("ADMINISTRADOR"),
    ctrlOperativos.crearCliente
  );
  router.patch(
    "/clientes/:id",
    requerirAuth,
    requerirRol("ADMINISTRADOR"),
    ctrlOperativos.actualizarCliente
  );
  router.get(
    "/familias",
    requerirAuth,
    requerirRol("ADMINISTRADOR", "OPERADOR_OPERACIONES"),
    ctrlOperativos.listarFamilias
  );
  router.post(
    "/familias",
    requerirAuth,
    requerirRol("ADMINISTRADOR"),
    ctrlOperativos.crearFamilia
  );
  router.get(
    "/productos",
    requerirAuth,
    requerirRol("ADMINISTRADOR", "OPERADOR_OPERACIONES", "PROMOTOR"),
    ctrlOperativos.listarProductos
  );
  router.post(
    "/productos",
    requerirAuth,
    requerirRol("ADMINISTRADOR"),
    ctrlOperativos.crearProducto
  );
  router.patch(
    "/productos/:id",
    requerirAuth,
    requerirRol("ADMINISTRADOR"),
    ctrlOperativos.actualizarProducto
  );

  // Pedidos, historial y mensajería SPA
  router.get(
    "/pedidos",
    requerirAuth,
    requerirRol("ADMINISTRADOR", "OPERADOR_OPERACIONES", "PROMOTOR"),
    ctrlOperativos.listarPedidos
  );
  router.get(
    "/pedidos/:id",
    requerirAuth,
    requerirRol("ADMINISTRADOR", "OPERADOR_OPERACIONES", "PROMOTOR"),
    ctrlOperativos.obtenerPedido
  );
  router.get(
    "/historial",
    requerirAuth,
    requerirRol("ADMINISTRADOR", "OPERADOR_OPERACIONES", "PROMOTOR"),
    ctrlOperativos.listarHistorial
  );
  router.get(
    "/mensajes",
    requerirAuth,
    requerirRol("ADMINISTRADOR", "OPERADOR_OPERACIONES", "PROMOTOR"),
    ctrlOperativos.listarMensajes
  );
  router.get(
    "/mensajes/:id",
    requerirAuth,
    requerirRol("ADMINISTRADOR", "OPERADOR_OPERACIONES", "PROMOTOR"),
    ctrlOperativos.obtenerMensaje
  );
  router.post(
    "/mensajes",
    requerirAuth,
    requerirRol("ADMINISTRADOR", "OPERADOR_OPERACIONES", "PROMOTOR"),
    ctrlOperativos.recibirMensajeSpa
  );
  router.post(
    "/mensajes/:id/extraer",
    requerirAuth,
    requerirRol("ADMINISTRADOR", "OPERADOR_OPERACIONES", "PROMOTOR"),
    ctrlOperativos.reprocesarMensaje
  );
  router.post(
    "/mensajes/:id/seleccionar-extraccion",
    requerirAuth,
    requerirRol("ADMINISTRADOR", "OPERADOR_OPERACIONES"),
    ctrlOperativos.seleccionarExtraccion
  );
  router.post(
    "/mensajes/:id/pedidos",
    requerirAuth,
    requerirRol("ADMINISTRADOR", "OPERADOR_OPERACIONES"),
    ctrlOperativos.crearPedidosDesdeExtraccion
  );

  return router;
}
