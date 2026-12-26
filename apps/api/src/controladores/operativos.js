import { z } from "zod";
import { crearRepositorioClientes } from "../../../../db/repositorios/clientes.js";
import { crearRepositorioFamilias } from "../../../../db/repositorios/familias.js";
import { crearRepositorioHistorial } from "../../../../db/repositorios/historial.js";
import { crearRepositorioMensajes } from "../../../../db/repositorios/mensajes.js";
import { crearRepositorioPedidos } from "../../../../db/repositorios/pedidos.js";
import { crearRepositorioProductos } from "../../../../db/repositorios/productos.js";
import { crearRepositorioPromotores } from "../../../../db/repositorios/promotores.js";
import { ejecutarTransaccion } from "../../../../db/transacciones.js";
import {
  esCorreoElectronicoValido,
  esTelefonoCelularValido,
  normalizarCorreoElectronico,
  normalizarTelefonoCelular,
  TIPOS_PRODUCTO_PERMITIDOS,
  UNIDADES_INVENTARIO_PERMITIDAS,
} from "../../../../src/catalogos.js";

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

const esquemaCorreoOpcional = z
  .string()
  .nullable()
  .optional()
  .refine((v) => v === undefined || esCorreoElectronicoValido(v), {
    message: "El correo electrónico no tiene un formato válido.",
  })
  .transform((v) => (v === undefined ? undefined : normalizarCorreoElectronico(v)));

const esquemaTelefonoOpcional = z
  .string()
  .nullable()
  .optional()
  .refine((v) => v === undefined || esTelefonoCelularValido(v), {
    message:
      "El teléfono celular debe contener entre 7 y 15 dígitos (opcionalmente precedido por +).",
  })
  .transform((v) => (v === undefined ? undefined : normalizarTelefonoCelular(v)));

function proyectarPromotorSinContacto(promotor) {
  return {
    promotor_id: promotor.promotor_id,
    codigo_promotor: promotor.codigo_promotor,
    nombre: promotor.nombre,
    activo: promotor.activo,
    creado_en: promotor.creado_en,
  };
}

const esquemaCrearPromotor = z
  .object({
    codigo_promotor: z
      .string()
      .trim()
      .regex(/^PRM-\d{3,}$/, "El código debe cumplir el formato PRM-XXX."),
    nombre: z.string().trim().min(1).max(120),
    correo_electronico: esquemaCorreoOpcional,
    telefono_celular: esquemaTelefonoOpcional,
    activo: z.union([z.literal(0), z.literal(1)]).optional(),
  })
  .strict();

const esquemaActualizarPromotor = z
  .object({
    nombre: z.string().trim().min(1).max(120).optional(),
    correo_electronico: esquemaCorreoOpcional,
    telefono_celular: esquemaTelefonoOpcional,
    activo: z.union([z.literal(0), z.literal(1)]).optional(),
  })
  .strict();

const esquemaCrearCliente = z
  .object({
    codigo_cliente: z.string().trim().min(1).max(60),
    nombre: z.string().trim().min(1).max(150),
    telefono: z.string().trim().max(40).nullable().optional(),
    direccion_predeterminada: z.string().trim().max(300).nullable().optional(),
    notas: z.string().trim().max(500).nullable().optional(),
    activo: z.union([z.literal(0), z.literal(1)]).optional(),
  })
  .strict();

const esquemaActualizarCliente = z
  .object({
    nombre: z.string().trim().min(1).max(150).optional(),
    telefono: z.string().trim().max(40).nullable().optional(),
    direccion_predeterminada: z.string().trim().max(300).nullable().optional(),
    notas: z.string().trim().max(500).nullable().optional(),
    activo: z.union([z.literal(0), z.literal(1)]).optional(),
  })
  .strict();

const esquemaCrearFamilia = z
  .object({
    codigo_familia: z.string().trim().min(1).max(60),
    nombre: z.string().trim().min(1).max(120),
    descripcion: z.string().trim().max(300).nullable().optional(),
    activo: z.union([z.literal(0), z.literal(1)]).optional(),
  })
  .strict();

const esquemaCrearProducto = z
  .object({
    sku: z.string().trim().min(1).max(60),
    familia_id: z.number().int().positive(),
    tipo_producto: z.enum(TIPOS_PRODUCTO_PERMITIDOS),
    nombre_comercial: z.string().trim().min(1).max(150),
    descripcion: z.string().trim().max(500).nullable().optional(),
    unidad_inventario: z.enum(UNIDADES_INVENTARIO_PERMITIDAS),
    cantidad_minima: z.number().positive().nullable().optional(),
    activo: z.union([z.literal(0), z.literal(1)]).optional(),
  })
  .strict();

const esquemaActualizarProducto = z
  .object({
    familia_id: z.number().int().positive().optional(),
    tipo_producto: z.enum(TIPOS_PRODUCTO_PERMITIDOS).optional(),
    nombre_comercial: z.string().trim().min(1).max(150).optional(),
    descripcion: z.string().trim().max(500).nullable().optional(),
    unidad_inventario: z.enum(UNIDADES_INVENTARIO_PERMITIDAS).optional(),
    cantidad_minima: z.number().positive().nullable().optional(),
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
    referencia_temporal: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha de referencia debe tener formato YYYY-MM-DD.")
      .refine((fecha) => {
        const d = new Date(`${fecha}T00:00:00.000Z`);
        return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === fecha;
      }, "La fecha de referencia no es una fecha válida.")
      .nullable()
      .optional(),
    promotor_codigo: z.string().trim().optional(),
  })
  .strict();

const esquemaSeleccionExtraccion = z
  .object({
    extraccion_id: z.number().int().positive(),
  })
  .strict();

const esquemaCrearPedidos = z
  .object({
    nota: z.string().trim().max(300).nullable().optional(),
  })
  .strict();

/**
 * Controladores de negocio con proyección de campos y control de propiedad por rol.
 */
export function crearControladoresOperativos(
  db,
  { servicioPromotores, servicioExtracciones, servicioPedidos }
) {
  const repoClientes = crearRepositorioClientes(db);
  const repoFamilias = crearRepositorioFamilias(db);
  const repoProductos = crearRepositorioProductos(db);
  const repoPedidos = crearRepositorioPedidos(db);
  const repoPromotores = crearRepositorioPromotores(db);
  const repoMensajes = crearRepositorioMensajes(db);
  const repoHistorial = crearRepositorioHistorial(db);

  function listarClientes(req, res) {
    const esPromotor = req.usuario.rol === "PROMOTOR";
    const activoQuery =
      req.query.activo === "1" || req.query.activo === "true"
        ? true
        : req.query.activo === "0" || req.query.activo === "false"
          ? false
          : undefined;
    const clientes = repoClientes.listar({
      activo: esPromotor ? true : activoQuery,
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

  function crearCliente(req, res, next) {
    const parsed = esquemaCrearCliente.safeParse(req.body);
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
      const ahoraIso = new Date().toISOString();
      const cliente = ejecutarTransaccion(db, () => {
        const creado = repoClientes.crear(parsed.data);
        repoHistorial.registrar({
          entidad: "CLIENTES",
          entidad_id: creado.cliente_id,
          accion: "CREAR_CLIENTE",
          valor_anterior: null,
          valor_nuevo: JSON.stringify(creado),
          nota: `Alta de cliente ${creado.codigo_cliente}`,
          usuario_id: req.usuario.usuario_id,
          fecha_hora: ahoraIso,
        });
        return creado;
      });
      return res.status(201).json({ ok: true, cliente });
    } catch (error) {
      if (String(error?.message).includes("UNIQUE")) {
        return next(
          errorHttp(409, "CLIENTE_DUPLICADO", "El código de cliente ya existe.")
        );
      }
      return next(error);
    }
  }

  function actualizarCliente(req, res, next) {
    const clienteId = Number(req.params.id);
    if (!Number.isInteger(clienteId) || clienteId <= 0) {
      return next(errorHttp(400, "ID_INVALIDO", "ID de cliente inválido."));
    }

    const parsed = esquemaActualizarCliente.safeParse(req.body);
    if (!parsed.success || Object.keys(parsed.data).length === 0) {
      return next(
        errorHttp(
          400,
          "VALIDACION_FALLIDA",
          parsed.error?.issues?.map((i) => i.message).join("; ") ||
            "Datos de actualización inválidos."
        )
      );
    }

    const anterior = repoClientes.buscarPorId(clienteId);
    if (!anterior) {
      return next(errorHttp(404, "NO_ENCONTRADO", "Cliente no encontrado."));
    }

    const ahoraIso = new Date().toISOString();
    const cliente = ejecutarTransaccion(db, () => {
      const actualizado = repoClientes.actualizar(clienteId, parsed.data);
      repoHistorial.registrar({
        entidad: "CLIENTES",
        entidad_id: clienteId,
        accion: "ACTUALIZAR_CLIENTE",
        valor_anterior: JSON.stringify(anterior),
        valor_nuevo: JSON.stringify(actualizado),
        nota: `Actualización de cliente ${actualizado.codigo_cliente}`,
        usuario_id: req.usuario.usuario_id,
        fecha_hora: ahoraIso,
      });
      return actualizado;
    });

    return res.status(200).json({ ok: true, cliente });
  }

  function listarFamilias(req, res) {
    const activo =
      req.query.activo === "1" || req.query.activo === "true"
        ? true
        : req.query.activo === "0" || req.query.activo === "false"
          ? false
          : undefined;
    const familias = repoFamilias.listar({
      activo,
      busqueda:
        typeof req.query.busqueda === "string" ? req.query.busqueda : undefined,
    });
    return res.status(200).json({ ok: true, familias });
  }

  function crearFamilia(req, res, next) {
    const parsed = esquemaCrearFamilia.safeParse(req.body);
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
      const ahoraIso = new Date().toISOString();
      const familia = ejecutarTransaccion(db, () => {
        const creada = repoFamilias.crear(parsed.data);
        repoHistorial.registrar({
          entidad: "FAMILIAS_PRODUCTO",
          entidad_id: creada.familia_id,
          accion: "CREAR_FAMILIA",
          valor_anterior: null,
          valor_nuevo: JSON.stringify(creada),
          nota: `Alta de familia ${creada.codigo_familia}`,
          usuario_id: req.usuario.usuario_id,
          fecha_hora: ahoraIso,
        });
        return creada;
      });
      return res.status(201).json({ ok: true, familia });
    } catch (error) {
      if (String(error?.message).includes("UNIQUE")) {
        return next(
          errorHttp(409, "FAMILIA_DUPLICADA", "El código o nombre de familia ya existe.")
        );
      }
      return next(error);
    }
  }

  function listarProductos(req, res) {
    const esPromotor = req.usuario.rol === "PROMOTOR";
    const familiaId =
      req.query.familia_id !== undefined && req.query.familia_id !== ""
        ? Number(req.query.familia_id)
        : undefined;
    const activoQuery =
      req.query.activo === "1" || req.query.activo === "true"
        ? true
        : req.query.activo === "0" || req.query.activo === "false"
          ? false
          : undefined;
    const tipoQuery =
      !esPromotor &&
      (req.query.tipo_producto === "PROPIO" || req.query.tipo_producto === "ALIADO")
        ? req.query.tipo_producto
        : undefined;

    const productos = repoProductos.listar({
      familia_id:
        Number.isInteger(familiaId) && familiaId > 0 ? familiaId : undefined,
      tipo_producto: tipoQuery,
      activo: esPromotor ? true : activoQuery,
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

  function crearProducto(req, res, next) {
    const parsed = esquemaCrearProducto.safeParse(req.body);
    if (!parsed.success) {
      return next(
        errorHttp(
          400,
          "VALIDACION_FALLIDA",
          parsed.error.issues.map((i) => i.message).join("; ")
        )
      );
    }

    const familia = repoFamilias.buscarPorId(parsed.data.familia_id);
    if (!familia || familia.activo !== 1) {
      return next(
        errorHttp(
          400,
          "FAMILIA_INVALIDA",
          "La familia de producto indicada no existe o está inactiva."
        )
      );
    }

    try {
      const ahoraIso = new Date().toISOString();
      const producto = ejecutarTransaccion(db, () => {
        const creado = repoProductos.crear(parsed.data);
        repoHistorial.registrar({
          entidad: "PRODUCTOS",
          entidad_id: creado.producto_id,
          accion: "CREAR_PRODUCTO",
          valor_anterior: null,
          valor_nuevo: JSON.stringify(creado),
          nota: `Alta de producto ${creado.sku}`,
          usuario_id: req.usuario.usuario_id,
          fecha_hora: ahoraIso,
        });
        return creado;
      });
      return res.status(201).json({ ok: true, producto });
    } catch (error) {
      if (String(error?.message).includes("UNIQUE")) {
        return next(
          errorHttp(409, "SKU_DUPLICADO", "El SKU del producto ya existe.")
        );
      }
      return next(error);
    }
  }

  function actualizarProducto(req, res, next) {
    const productoId = Number(req.params.id);
    if (!Number.isInteger(productoId) || productoId <= 0) {
      return next(errorHttp(400, "ID_INVALIDO", "ID de producto inválido."));
    }

    const parsed = esquemaActualizarProducto.safeParse(req.body);
    if (!parsed.success || Object.keys(parsed.data).length === 0) {
      return next(
        errorHttp(
          400,
          "VALIDACION_FALLIDA",
          parsed.error?.issues?.map((i) => i.message).join("; ") ||
            "Datos de actualización inválidos."
        )
      );
    }

    const anterior = repoProductos.buscarPorId(productoId);
    if (!anterior) {
      return next(errorHttp(404, "NO_ENCONTRADO", "Producto no encontrado."));
    }

    if (parsed.data.familia_id !== undefined) {
      const familia = repoFamilias.buscarPorId(parsed.data.familia_id);
      if (!familia || familia.activo !== 1) {
        return next(
          errorHttp(
            400,
            "FAMILIA_INVALIDA",
            "La familia de producto indicada no existe o está inactiva."
          )
        );
      }
    }

    try {
      const ahoraIso = new Date().toISOString();
      const producto = ejecutarTransaccion(db, () => {
        const actualizado = repoProductos.actualizar(productoId, parsed.data);
        repoHistorial.registrar({
          entidad: "PRODUCTOS",
          entidad_id: productoId,
          accion: "ACTUALIZAR_PRODUCTO",
          valor_anterior: JSON.stringify(anterior),
          valor_nuevo: JSON.stringify(actualizado),
          nota: `Actualización de producto ${actualizado.sku}`,
          usuario_id: req.usuario.usuario_id,
          fecha_hora: ahoraIso,
        });
        return actualizado;
      });
      return res.status(200).json({ ok: true, producto });
    } catch (error) {
      const msg = String(error?.message ?? "");
      if (
        msg.includes("No se puede cambiar") ||
        msg.includes("FOREIGN KEY") ||
        msg.includes("constraint")
      ) {
        return next(
          errorHttp(409, "INTEGRIDAD_CATALOGO", error.message)
        );
      }
      return next(error);
    }
  }

  function listarPedidos(req, res) {
    const resultado = servicioPedidos.listarPedidos({
      usuario: req.usuario,
      promotorCodigo:
        typeof req.query.promotor_codigo === "string" &&
        req.query.promotor_codigo.trim() !== ""
          ? req.query.promotor_codigo.trim()
          : undefined,
      estado:
        typeof req.query.estado === "string" && req.query.estado.trim() !== ""
          ? req.query.estado.trim()
          : undefined,
      busqueda:
        typeof req.query.busqueda === "string" ? req.query.busqueda : undefined,
      extraccionId:
        req.query.extraccion_id !== undefined
          ? Number(req.query.extraccion_id)
          : undefined,
      pagina: req.query.pagina,
      limite: req.query.limite,
    });

    return res.status(200).json({ ok: true, ...resultado });
  }

  function obtenerPedido(req, res, next) {
    const pedidoId = Number(req.params.id);
    if (!Number.isInteger(pedidoId) || pedidoId <= 0) {
      return next(errorHttp(400, "ID_INVALIDO", "ID de pedido inválido."));
    }

    try {
      const resultado = servicioPedidos.obtenerPedidoDetalle({
        pedidoId,
        usuario: req.usuario,
      });
      return res.status(200).json({ ok: true, ...resultado });
    } catch (error) {
      return next(error);
    }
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
        promotores: propio ? [proyectarPromotorSinContacto(propio)] : [],
      });
    }

    const activoQuery =
      req.query.activo === "1" || req.query.activo === "true"
        ? true
        : req.query.activo === "0" || req.query.activo === "false"
          ? false
          : undefined;
    const promotores = repoPromotores.listar({
      activo: activoQuery,
      busqueda:
        typeof req.query.busqueda === "string" ? req.query.busqueda : undefined,
    });
    const esAdmin = req.usuario.rol === "ADMINISTRADOR";
    return res.status(200).json({
      ok: true,
      promotores: esAdmin ? promotores : promotores.map(proyectarPromotorSinContacto),
    });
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
      const ahoraIso = new Date().toISOString();
      const promotor = ejecutarTransaccion(db, () => {
        const creado = repoPromotores.crear(parsed.data);
        repoHistorial.registrar({
          entidad: "PROMOTORES",
          entidad_id: creado.promotor_id,
          accion: "CREAR_PROMOTOR",
          valor_anterior: null,
          valor_nuevo: JSON.stringify(creado),
          nota: `Alta de promotor ${creado.codigo_promotor}`,
          usuario_id: req.usuario.usuario_id,
          fecha_hora: ahoraIso,
        });
        return creado;
      });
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

  function actualizarPromotor(req, res, next) {
    const promotorId = Number(req.params.id);
    if (!Number.isInteger(promotorId) || promotorId <= 0) {
      return next(errorHttp(400, "ID_INVALIDO", "ID de promotor inválido."));
    }

    const parsed = esquemaActualizarPromotor.safeParse(req.body);
    if (!parsed.success || Object.keys(parsed.data).length === 0) {
      return next(
        errorHttp(
          400,
          "VALIDACION_FALLIDA",
          parsed.error?.issues?.map((i) => i.message).join("; ") ||
            "Datos de actualización inválidos."
        )
      );
    }

    const anterior = repoPromotores.buscarPorId(promotorId);
    if (!anterior) {
      return next(errorHttp(404, "NO_ENCONTRADO", "Promotor no encontrado."));
    }

    const ahoraIso = new Date().toISOString();
    const promotor = ejecutarTransaccion(db, () => {
      const actualizado = repoPromotores.actualizar(promotorId, parsed.data);
      repoHistorial.registrar({
        entidad: "PROMOTORES",
        entidad_id: promotorId,
        accion: "ACTUALIZAR_PROMOTOR",
        valor_anterior: JSON.stringify(anterior),
        valor_nuevo: JSON.stringify(actualizado),
        nota: `Actualización de promotor ${actualizado.codigo_promotor}`,
        usuario_id: req.usuario.usuario_id,
        fecha_hora: ahoraIso,
      });
      return actualizado;
    });

    return res.status(200).json({ ok: true, promotor });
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

  async function recibirMensajeSpa(req, res, next) {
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
      const claveIdempotencia = req.get("idempotency-key");
      const resultado = await servicioExtracciones.recibirYExtraerMensaje({
        usuario: req.usuario,
        claveIdempotencia,
        textoOriginal: parsed.data.texto_original,
        referenciaTemporalCliente: parsed.data.referencia_temporal ?? null,
        promotorCodigoBody: parsed.data.promotor_codigo,
      });

      return res.status(resultado.statusCode).json({
        ok: true,
        ...(resultado.idempotente ? { idempotente: true } : {}),
        mensaje: resultado.mensaje,
        extraccion: resultado.extraccion,
      });
    } catch (error) {
      return next(error);
    }
  }

  function listarMensajes(req, res) {
    const promotorId =
      req.query.promotor_id !== undefined && req.query.promotor_id !== ""
        ? Number(req.query.promotor_id)
        : undefined;

    const resultado = servicioExtracciones.listarMensajes({
      usuario: req.usuario,
      promotorId:
        Number.isInteger(promotorId) && promotorId > 0 ? promotorId : undefined,
      canal:
        typeof req.query.canal === "string" && req.query.canal.trim() !== ""
          ? req.query.canal.trim()
          : undefined,
      busqueda:
        typeof req.query.busqueda === "string" ? req.query.busqueda : undefined,
      estadoExtraccion:
        typeof req.query.estado_extraccion === "string" &&
        req.query.estado_extraccion.trim() !== ""
          ? req.query.estado_extraccion.trim()
          : undefined,
      pagina: req.query.pagina,
      limite: req.query.limite,
    });

    return res.status(200).json({ ok: true, ...resultado });
  }

  function obtenerMensaje(req, res, next) {
    const mensajeId = Number(req.params.id);
    if (!Number.isInteger(mensajeId) || mensajeId <= 0) {
      return next(errorHttp(400, "ID_INVALIDO", "ID de mensaje inválido."));
    }

    try {
      const resultado = servicioExtracciones.obtenerMensajeDetalle({
        mensajeId,
        usuario: req.usuario,
      });
      return res.status(200).json({ ok: true, ...resultado });
    } catch (error) {
      return next(error);
    }
  }

  async function reprocesarMensaje(req, res, next) {
    const mensajeId = Number(req.params.id);
    if (!Number.isInteger(mensajeId) || mensajeId <= 0) {
      return next(errorHttp(400, "ID_INVALIDO", "ID de mensaje inválido."));
    }

    try {
      const resultado = await servicioExtracciones.reprocesarMensaje({
        mensajeId,
        usuario: req.usuario,
      });
      return res.status(201).json({ ok: true, ...resultado });
    } catch (error) {
      return next(error);
    }
  }

  function crearPedidosDesdeExtraccion(req, res, next) {
    const mensajeId = Number(req.params.id);
    if (!Number.isInteger(mensajeId) || mensajeId <= 0) {
      return next(errorHttp(400, "ID_INVALIDO", "ID de mensaje inválido."));
    }

    const cuerpo = req.body ?? {};
    const parsed = esquemaCrearPedidos.safeParse(cuerpo);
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
      const resultado = servicioPedidos.crearPedidosDesdeExtraccion({
        mensajeId,
        usuario: req.usuario,
        nota: parsed.data.nota ?? null,
      });
      return res.status(resultado.idempotente ? 200 : 201).json({
        ok: true,
        ...(resultado.idempotente ? { idempotente: true } : {}),
        pedidos: resultado.pedidos,
      });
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
    crearCliente,
    actualizarCliente,
    listarFamilias,
    crearFamilia,
    listarProductos,
    crearProducto,
    actualizarProducto,
    listarPedidos,
    obtenerPedido,
    listarHistorial,
    listarPromotores,
    crearPromotor,
    actualizarPromotor,
    vincularCuentaExterna,
    listarMensajes,
    obtenerMensaje,
    recibirMensajeSpa,
    reprocesarMensaje,
    seleccionarExtraccion,
    crearPedidosDesdeExtraccion,
  };
}
