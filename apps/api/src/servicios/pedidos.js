import { crearRepositorioHistorial } from "../../../../db/repositorios/historial.js";
import { crearRepositorioMensajes } from "../../../../db/repositorios/mensajes.js";
import { crearRepositorioPedidos } from "../../../../db/repositorios/pedidos.js";
import { crearRepositorioProductos } from "../../../../db/repositorios/productos.js";
import { ejecutarTransaccion } from "../../../../db/transacciones.js";
import { calcularRequiereRevision } from "../../../../src/extract.js";
import { validarRespuestaFinal } from "../../../../src/validar.js";

function errorHttp(statusCode, codigo, mensaje) {
  const error = new Error(mensaje);
  error.statusCode = statusCode;
  error.codigo = codigo;
  error.exponer = true;
  return error;
}

/**
 * Servicio transaccional para creación y consulta de pedidos desde extracciones seleccionadas.
 */
export function crearServicioPedidos(db, { ahora = () => new Date() } = {}) {
  const repoMensajes = crearRepositorioMensajes(db);
  const repoPedidos = crearRepositorioPedidos(db);
  const repoProductos = crearRepositorioProductos(db);
  const repoHistorial = crearRepositorioHistorial(db);

  function crearPedidosDesdeExtraccion({ mensajeId, usuario, nota = null }) {
    if (
      !usuario ||
      usuario.activo !== 1 ||
      (usuario.rol !== "ADMINISTRADOR" &&
        usuario.rol !== "OPERADOR_OPERACIONES")
    ) {
      throw errorHttp(
        403,
        "PERMISO_DENEGADO",
        "Solo ADMINISTRADOR u OPERADOR_OPERACIONES activos pueden crear pedidos."
      );
    }

    return ejecutarTransaccion(db, () => {
      const mensaje = repoMensajes.buscarMensajePorId(mensajeId);
      if (!mensaje) {
        throw errorHttp(404, "NO_ENCONTRADO", "Mensaje no encontrado.");
      }

      if (!mensaje.extraccion_seleccionada_id) {
        throw errorHttp(
          400,
          "EXTRACCION_NO_SELECCIONADA",
          "El mensaje no tiene una extracción vigente seleccionada."
        );
      }

      const extraccion = repoMensajes.buscarExtraccionPorId(
        mensaje.extraccion_seleccionada_id
      );

      if (
        !extraccion ||
        extraccion.mensaje_id !== mensaje.mensaje_id ||
        extraccion.estado !== "EXITOSA"
      ) {
        throw errorHttp(
          400,
          "EXTRACCION_INVALIDA",
          "La extracción seleccionada no es válida o no está en estado EXITOSA."
        );
      }

      let datosCrudos;
      try {
        datosCrudos = JSON.parse(extraccion.resultado_json);
      } catch {
        throw errorHttp(
          400,
          "EXTRACCION_INVALIDA",
          "El resultado de la extracción no contiene JSON válido."
        );
      }

      const validacion = validarRespuestaFinal(datosCrudos);
      if (!validacion.success || validacion.data.pedidos.length === 0) {
        throw errorHttp(
          400,
          "EXTRACCION_SIN_PEDIDOS",
          "La extracción seleccionada no contiene pedidos válidos."
        );
      }

      const resultado = validacion.data;
      const existentes = repoPedidos.listarPorExtraccion(
        extraccion.extraccion_id
      );

      if (existentes.length === resultado.pedidos.length) {
        return {
          idempotente: true,
          pedidos: existentes.map((p) =>
            repoPedidos.buscarConDetalles(p.pedido_id)
          ),
        };
      }

      const indicesExistentes = new Set(
        existentes.map((p) => p.indice_extraccion)
      );

      for (let i = 0; i < resultado.pedidos.length; i++) {
        if (indicesExistentes.has(i)) {
          continue;
        }
        const pedido = resultado.pedidos[i];
        if (!Array.isArray(pedido.items) || pedido.items.length === 0) {
          throw errorHttp(
            400,
            "ITEM_INCOMPLETO",
            `El pedido #${i + 1} no contiene ítems para registrar.`
          );
        }
        for (const item of pedido.items) {
          if (
            typeof item.producto !== "string" ||
            !item.producto.trim() ||
            typeof item.cantidad !== "number" ||
            item.cantidad <= 0
          ) {
            throw errorHttp(
              400,
              "ITEM_INCOMPLETO",
              `El pedido #${i + 1} tiene ítems sin producto o cantidad numérica válida; requiere aclaración antes de crear el pedido.`
            );
          }
        }
      }

      const ahoraIso = ahora().toISOString();
      const fechaCompacta = mensaje.referencia_temporal.replaceAll("-", "");
      const promotorCoincide =
        resultado.promotor_codigo === mensaje.codigo_promotor;

      const creados = [];

      for (let idx = 0; idx < resultado.pedidos.length; idx++) {
        if (indicesExistentes.has(idx)) {
          const yaCreado = existentes.find((p) => p.indice_extraccion === idx);
          if (yaCreado) {
            creados.push(repoPedidos.buscarConDetalles(yaCreado.pedido_id));
          }
          continue;
        }

        const pedidoExtraido = resultado.pedidos[idx];
        const requiereRevision = calcularRequiereRevision(pedidoExtraido, {
          fechaReferencia: mensaje.referencia_temporal,
          promotorCoincide,
        });

        const estadoInicial = requiereRevision
          ? "PENDIENTE_REVISION"
          : "BORRADOR";

        const codigoPedido = `PED-${fechaCompacta}-${extraccion.extraccion_id}-${idx + 1}`;

        const pedidoCreado = repoPedidos.crear({
          codigo_pedido: codigoPedido,
          promotor_codigo: mensaje.codigo_promotor,
          cliente_id: null,
          cliente_nombre_snapshot: pedidoExtraido.cliente,
          cliente_telefono_snapshot: null,
          fecha_pedido: mensaje.referencia_temporal,
          fecha_entrega: pedidoExtraido.fecha_entrega,
          hora_entrega: pedidoExtraido.hora_entrega,
          direccion_entrega_snapshot: pedidoExtraido.direccion,
          modalidad_entrega: pedidoExtraido.modalidad_entrega,
          metodo_pago_preferido: pedidoExtraido.metodo_pago,
          estado: estadoInicial,
          notas: pedidoExtraido.notas,
          ambiguedades:
            pedidoExtraido.ambiguedades.length > 0
              ? JSON.stringify(pedidoExtraido.ambiguedades)
              : null,
          faltantes:
            pedidoExtraido.faltantes.length > 0
              ? JSON.stringify(pedidoExtraido.faltantes)
              : null,
          extraccion_id: extraccion.extraccion_id,
          indice_extraccion: idx,
        });

        for (const item of pedidoExtraido.items) {
          const productoCatalogo =
            item.sku !== null ? repoProductos.buscarPorSku(item.sku) : null;

          repoPedidos.agregarDetalle({
            pedido_id: pedidoCreado.pedido_id,
            producto_id: productoCatalogo ? productoCatalogo.producto_id : null,
            producto_nombre_snapshot: item.producto,
            sku_snapshot: item.sku,
            modalidad_id: null,
            cantidad_solicitada: item.cantidad,
            unidad_solicitada: item.unidad,
            notas: item.notas,
          });
        }

        repoHistorial.registrar({
          entidad: "PEDIDOS",
          entidad_id: pedidoCreado.pedido_id,
          accion: "CREAR_PEDIDO_DESDE_EXTRACCION",
          valor_anterior: null,
          valor_nuevo: JSON.stringify({
            codigo_pedido: pedidoCreado.codigo_pedido,
            mensaje_id: mensaje.mensaje_id,
            extraccion_id: extraccion.extraccion_id,
            indice_extraccion: idx,
            estado: estadoInicial,
          }),
          nota:
            nota ??
            `Pedido creado desde mensaje #${mensaje.mensaje_id}, extracción #${extraccion.extraccion_id}`,
          usuario_id: usuario.usuario_id,
          fecha_hora: ahoraIso,
        });

        creados.push(repoPedidos.buscarConDetalles(pedidoCreado.pedido_id));
      }

      return {
        idempotente: false,
        pedidos: creados,
      };
    });
  }

  function listarPedidos({
    usuario,
    promotorCodigo,
    estado,
    busqueda,
    extraccionId,
    pagina = 1,
    limite = 20,
  }) {
    const limiteSeguro = Math.min(Math.max(1, Number(limite) || 20), 100);
    const paginaSegura = Math.max(1, Number(pagina) || 1);
    const offset = (paginaSegura - 1) * limiteSeguro;

    const codigoFiltrado =
      usuario.rol === "PROMOTOR" ? usuario.promotor_codigo : promotorCodigo;

    const { items, total } = repoPedidos.listarPaginado({
      promotor_codigo: codigoFiltrado,
      estado,
      busqueda,
      extraccion_id: extraccionId,
      limite: limiteSeguro,
      offset,
    });

    return {
      pedidos: items,
      paginacion: {
        pagina: paginaSegura,
        limite: limiteSeguro,
        total,
        total_paginas: Math.max(1, Math.ceil(total / limiteSeguro)),
      },
    };
  }

  function obtenerPedidoDetalle({ pedidoId, usuario }) {
    const pedido = repoPedidos.buscarConDetalles(pedidoId);
    if (!pedido) {
      throw errorHttp(404, "NO_ENCONTRADO", "Pedido no encontrado.");
    }

    if (
      usuario.rol === "PROMOTOR" &&
      pedido.promotor_codigo !== usuario.promotor_codigo
    ) {
      throw errorHttp(
        403,
        "PERMISO_DENEGADO",
        "No tienes permisos para consultar este pedido."
      );
    }

    const historial = repoHistorial.listarPorPedido(pedidoId);

    return {
      pedido,
      historial,
    };
  }

  return {
    crearPedidosDesdeExtraccion,
    listarPedidos,
    obtenerPedidoDetalle,
  };
}
