import { z } from "zod";
import { crearRepositorioClientes } from "../../../../db/repositorios/clientes.js";
import { crearRepositorioHistorial } from "../../../../db/repositorios/historial.js";
import { crearRepositorioMensajes } from "../../../../db/repositorios/mensajes.js";
import { crearRepositorioPedidos } from "../../../../db/repositorios/pedidos.js";
import { crearRepositorioProductos } from "../../../../db/repositorios/productos.js";
import { crearRepositorioPromotores } from "../../../../db/repositorios/promotores.js";
import { ejecutarTransaccion } from "../../../../db/transacciones.js";

function errorHttp(statusCode, codigo, mensaje) {
  const error = new Error(mensaje);
  error.statusCode = statusCode;
  error.codigo = codigo;
  error.exponer = true;
  return error;
}

function proyectarClienteParaPromotor(cliente) {
  return {
    cliente_id: cliente.cliente_id,
    codigo_cliente: cliente.codigo_cliente,
    nombre: cliente.nombre,
    activo: cliente.activo,
  };
}

function proyectarProductoParaPromotor(producto) {
  return {
    producto_id: producto.producto_id,
    sku: producto.sku,
    familia_id: producto.familia_id,
    nombre_comercial: producto.nombre_comercial,
    descripcion: producto.descripcion,
    unidad_inventario: producto.unidad_inventario,
    cantidad_minima: producto.cantidad_minima,
    activo: producto.activo,
  };
}

const esquemaCrearPromotor = z
  .object({
    codigo_promotor: z
      .string()
      .trim()
      .regex(/^PRM-\d{3,}$/, "El código debe cumplir el formato PRM-XXX."),
    nombre: z.string().trim().min(1).max(120),
    activo: z.union([z.literal(0), z.literal(1)]).optional(),
  })
  .strict();

const esquemaVincularCuentaExterna = z
  .object({
    canal: z.enum(["WHATSAPP", "TELEGRAM"]),
    identificador_externo: z.string().trim().min(1).max(120),
    codigo_promotor: z.string().trim().min(1),
    nota: z.string().trim().max(300).nullable().optional(),
  })
  .strict();

const esquemaRecepcionMensaje = z
  .object({
    texto_original: z.string().trim().min(1),
    referencia_temporal: z.string().trim().min(1).optional(),
    promotor_codigo: z.string().trim().optional(),
  })
  .strict();

const esquemaSeleccionExtraccion = z
  .object({
    extraccion_id: z.number().int().positive(),
  })
  .strict();

/**
 * Controladores de negocio con proyección de campos y control de propiedad por rol.
 */
export function crearControladoresOperativos(db, { servicioPromotores }) {
  const repoClientes = crearRepositorioClientes(db);
  const repoProductos = crearRepositorioProductos(db);
  const repoPedidos = crearRepositorioPedidos(db);
  const repoPromotores = crearRepositorioPromotores(db);
  const repoMensajes = crearRepositorioMensajes(db);
  const repoHistorial = crearRepositorioHistorial(db);

  function listarClientes(req, res) {
    const esPromotor = req.usuario.rol === "PROMOTOR";
    const clientes = repoClientes.listar({
      activo: esPromotor ? true : undefined,
      busqueda:
        typeof req.query.busqueda === "string" ? req.query.busqueda : undefined,
    });

    return res.status(200).json({
      ok: true,
      clientes: esPromotor
        ? clientes.map(proyectarClienteParaPromotor)
        : clientes,
    });
  }

  function listarProductos(req, res) {
    const esPromotor = req.usuario.rol === "PROMOTOR";
    const productos = repoProductos.listar({
      activo: esPromotor ? true : undefined,
      busqueda:
        typeof req.query.busqueda === "string" ? req.query.busqueda : undefined,
    });

    return res.status(200).json({
      ok: true,
      productos: esPromotor
        ? productos.map(proyectarProductoParaPromotor)
        : productos,
    });
  }

  function listarPedidos(req, res) {
    const esPromotor = req.usuario.rol === "PROMOTOR";
    const promotorCodigo = esPromotor
      ? req.usuario.promotor_codigo
      : typeof req.query.promotor_codigo === "string"
        ? req.query.promotor_codigo
        : undefined;

    const pedidos = repoPedidos.listar({
      promotor_codigo: promotorCodigo,
      estado:
        typeof req.query.estado === "string" ? req.query.estado : undefined,
    });

    return res.status(200).json({ ok: true, pedidos });
  }

  function listarHistorial(req, res) {
    if (req.usuario.rol === "PROMOTOR") {
      const mensajes = repoMensajes.listarMensajes({
        promotor_id: req.usuario.promotor_id,
      });
      const extracciones = repoMensajes.listarExtracciones({
        promotor_id: req.usuario.promotor_id,
      });
      const pedidos = repoPedidos.listar({
        promotor_codigo: req.usuario.promotor_codigo,
      });

      return res.status(200).json({
        ok: true,
        historial: {
          mensajes,
          extracciones,
          pedidos,
        },
      });
    }

    const historial = repoHistorial.listar({
      entidad:
        typeof req.query.entidad === "string" ? req.query.entidad : undefined,
      accion:
        typeof req.query.accion === "string" ? req.query.accion : undefined,
    });

    return res.status(200).json({ ok: true, historial });
  }

  function listarPromotores(req, res) {
    if (req.usuario.rol === "PROMOTOR") {
      const propio = repoPromotores.buscarPorId(req.usuario.promotor_id);
      return res.status(200).json({
        ok: true,
        promotores: propio ? [propio] : [],
      });
    }

    const promotores = repoPromotores.listar();
    return res.status(200).json({ ok: true, promotores });
  }

  function crearPromotor(req, res, next) {
    const parsed = esquemaCrearPromotor.safeParse(req.body);
    if (!parsed.success) {
      return next(
        errorHttp(
          400,
          "VALIDACION_FALLIDA",
          parsed.error.issues.map((i) => i.message).join("; ")
        )
      );
    }

    try {
      const promotor = repoPromotores.crear(parsed.data);
      return res.status(201).json({ ok: true, promotor });
    } catch (error) {
      if (String(error?.message).includes("UNIQUE")) {
        return next(
          errorHttp(409, "PROMOTOR_DUPLICADO", "El código de promotor ya existe.")
        );
      }
      return next(error);
    }
  }

  function vincularCuentaExterna(req, res, next) {
    const parsed = esquemaVincularCuentaExterna.safeParse(req.body);
    if (!parsed.success) {
      return next(
        errorHttp(
          400,
          "VALIDACION_FALLIDA",
          parsed.error.issues.map((i) => i.message).join("; ")
        )
      );
    }

    try {
      const cuenta = servicioPromotores.vincularORevalidarCuentaExterna({
        ...parsed.data,
        usuario_id: req.usuario.usuario_id,
      });
      return res.status(200).json({ ok: true, cuenta });
    } catch (error) {
      return next(error);
    }
  }

  function recibirMensajeSpa(req, res, next) {
    const parsed = esquemaRecepcionMensaje.safeParse(req.body);
    if (!parsed.success) {
      return next(
        errorHttp(
          400,
          "VALIDACION_FALLIDA",
          parsed.error.issues.map((i) => i.message).join("; ")
        )
      );
    }

    try {
      let promotor;
      if (req.usuario.rol === "PROMOTOR") {
        // Ignora cualquier promotor_codigo enviado por el navegador: resuelve desde sesión.
        promotor = servicioPromotores.validarPromotorActivoPorId(
          req.usuario.promotor_id
        );
      } else {
        // Recepción asistida por ADMINISTRADOR u OPERADOR_OPERACIONES (D2)
        promotor = servicioPromotores.validarPromotorActivoPorCodigo(
          parsed.data.promotor_codigo
        );
      }

      const ahoraIso = new Date().toISOString();
      const mensaje = ejecutarTransaccion(db, () => {
        const creado = repoMensajes.crearMensaje({
          canal: "SPA",
          promotor_id: promotor.promotor_id,
          recibido_por_usuario_id: req.usuario.usuario_id,
          texto_original: parsed.data.texto_original,
          referencia_temporal:
            parsed.data.referencia_temporal ?? ahoraIso.slice(0, 10),
          recibido_en: ahoraIso,
        });

        repoHistorial.registrar({
          entidad: "MENSAJES_RECIBIDOS",
          entidad_id: creado.mensaje_id,
          accion: "RECIBIR_MENSAJE_SPA",
          valor_anterior: null,
          valor_nuevo: JSON.stringify({
            promotor_codigo: promotor.codigo_promotor,
            recibido_por_usuario_id: req.usuario.usuario_id,
          }),
          nota:
            req.usuario.rol === "PROMOTOR"
              ? "Recepción directa de promotor"
              : "Recepción asistida",
          usuario_id: req.usuario.usuario_id,
          fecha_hora: ahoraIso,
        });

        return creado;
      });

      return res.status(201).json({ ok: true, mensaje });
    } catch (error) {
      return next(error);
    }
  }

  function seleccionarExtraccion(req, res, next) {
    const mensajeId = Number(req.params.id);
    if (!Number.isInteger(mensajeId) || mensajeId <= 0) {
      return next(errorHttp(400, "ID_INVALIDO", "ID de mensaje inválido."));
    }

    const parsed = esquemaSeleccionExtraccion.safeParse(req.body);
    if (!parsed.success) {
      return next(
        errorHttp(400, "VALIDACION_FALLIDA", "extraccion_id es obligatorio.")
      );
    }

    try {
      const ahoraIso = new Date().toISOString();
      const actualizado = ejecutarTransaccion(db, () => {
        const mensaje = repoMensajes.seleccionarExtraccionVigente({
          mensaje_id: mensajeId,
          extraccion_seleccionada_id: parsed.data.extraccion_id,
          seleccionada_por_usuario_id: req.usuario.usuario_id,
          fecha_seleccion: ahoraIso,
        });

        if (!mensaje) {
          throw errorHttp(404, "NO_ENCONTRADO", "Mensaje no encontrado.");
        }

        repoHistorial.registrar({
          entidad: "MENSAJES_RECIBIDOS",
          entidad_id: mensajeId,
          accion: "SELECCIONAR_EXTRACCION",
          valor_anterior: null,
          valor_nuevo: JSON.stringify({
            extraccion_seleccionada_id: parsed.data.extraccion_id,
          }),
          nota: "Selección de extracción vigente",
          usuario_id: req.usuario.usuario_id,
          fecha_hora: ahoraIso,
        });

        return mensaje;
      });

      return res.status(200).json({ ok: true, mensaje: actualizado });
    } catch (error) {
      if (String(error?.message).includes("EXITOSA")) {
        return next(
          errorHttp(400, "EXTRACCION_INVALIDA", error.message)
        );
      }
      return next(error);
    }
  }

  return {
    listarClientes,
    listarProductos,
    listarPedidos,
    listarHistorial,
    listarPromotores,
    crearPromotor,
    vincularCuentaExterna,
    recibirMensajeSpa,
    seleccionarExtraccion,
  };
}
