import { createHash, randomUUID } from "node:crypto";
import { crearRepositorioHistorial } from "../../../../db/repositorios/historial.js";
import { crearRepositorioIdempotencia } from "../../../../db/repositorios/idempotencia.js";
import { crearRepositorioMensajes } from "../../../../db/repositorios/mensajes.js";
import { ejecutarTransaccion } from "../../../../db/transacciones.js";
import { CONFIG } from "../../../../src/config.js";
import {
  extraerPedido,
  obtenerFechaReferenciaActual,
} from "../../../../src/extract.js";

export const REGEX_CLAVE_IDEMPOTENCIA = /^[A-Za-z0-9._:-]{1,128}$/;
export const RUTA_IDEMPOTENCIA_MENSAJES = "POST /api/mensajes";
export const LEASE_SEGUNDOS_DEFECTO = 90;
export const RENOVACION_MS_DEFECTO = 30_000;
export const TTL_HORAS_DEFECTO = 24;

function errorHttp(statusCode, codigo, mensaje, { retryAfter } = {}) {
  const error = new Error(mensaje);
  error.statusCode = statusCode;
  error.codigo = codigo;
  error.exponer = true;
  if (retryAfter !== undefined) {
    error.retryAfter = retryAfter;
  }
  return error;
}

export function normalizarTextoMensaje(texto) {
  return String(texto).replace(/\r\n?/g, "\n").normalize("NFC").trim();
}

function serializarCanonico(valor) {
  if (Array.isArray(valor)) {
    return `[${valor.map(serializarCanonico).join(",")}]`;
  }
  if (valor && typeof valor === "object") {
    const claves = Object.keys(valor).sort();
    return `{${claves
      .map((k) => `${JSON.stringify(k)}:${serializarCanonico(valor[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(valor);
}

export function calcularHuellaSolicitud({
  canal = "SPA",
  promotor_id,
  referencia_temporal = null,
  texto_original,
}) {
  const canonico = serializarCanonico({
    canal,
    promotor_id,
    referencia_temporal: referencia_temporal ?? null,
    texto_original,
  });
  return createHash("sha256").update(canonico, "utf8").digest("hex");
}

function sumarSegundosIso(fechaBase, segundos) {
  return new Date(fechaBase.getTime() + segundos * 1000).toISOString();
}

function sumarHorasIso(fechaBase, horas) {
  return new Date(fechaBase.getTime() + horas * 60 * 60 * 1000).toISOString();
}

export function formatearExtraccionRespuesta(extraccion) {
  if (!extraccion) {
    return null;
  }

  let resultado = null;
  if (extraccion.estado === "EXITOSA" && extraccion.resultado_json) {
    try {
      resultado = JSON.parse(extraccion.resultado_json);
    } catch {
      resultado = null;
    }
  }

  return {
    ...extraccion,
    resultado,
  };
}

/**
 * Servicio de recepción idempotente de mensajes, extracción con Gemini (inyectable),
 * renovación de concesión, fencing durable y reprocesamiento explícito.
 */
export function crearServicioExtracciones(
  db,
  {
    servicioPromotores,
    extraerPedidoFn = extraerPedido,
    modeloIa = CONFIG.modelo,
    ahora = () => new Date(),
    generarToken = () => randomUUID(),
    leaseSegundos = LEASE_SEGUNDOS_DEFECTO,
    renovacionMs = RENOVACION_MS_DEFECTO,
    ttlHoras = TTL_HORAS_DEFECTO,
    entorno = process.env.NODE_ENV ?? "development",
    permitirExtractorRealEnTest = false,
  }
) {
  const repoMensajes = crearRepositorioMensajes(db);
  const repoIdempotencia = crearRepositorioIdempotencia(db);
  const repoHistorial = crearRepositorioHistorial(db);

  async function ejecutarExtractorSeguro(texto, { fechaReferencia, promotorEsperado }) {
    if (
      entorno === "test" &&
      !permitirExtractorRealEnTest &&
      extraerPedidoFn === extraerPedido
    ) {
      throw errorHttp(
        500,
        "EXTRACTOR_NO_INYECTADO_EN_TEST",
        "No se permite invocar a Gemini real en entorno de pruebas sin inyectar un extractor simulado."
      );
    }

    return extraerPedidoFn(texto, {
      fechaReferencia,
      promotorEsperado,
    });
  }

  function clasificarResultadoExtractor(resultado, error) {
    if (!error) {
      return {
        estado: "EXITOSA",
        resultado_json: JSON.stringify(resultado),
        error_codigo: null,
        cantidad_pedidos: Array.isArray(resultado?.pedidos)
          ? resultado.pedidos.length
          : 0,
      };
    }

    if (error?.code === "MENSAJE_SIN_PEDIDO") {
      return {
        estado: "SIN_PEDIDO",
        resultado_json: null,
        error_codigo: "MENSAJE_SIN_PEDIDO",
        cantidad_pedidos: 0,
      };
    }

    const codigoSimbolico =
      typeof error?.code === "string" && error.code.trim() !== ""
        ? error.code.trim().slice(0, 64)
        : "ERROR_EXTRACCION";

    return {
      estado: "ERROR",
      resultado_json: null,
      error_codigo: codigoSimbolico,
      cantidad_pedidos: 0,
    };
  }

  async function recibirYExtraerMensaje({
    usuario,
    claveIdempotencia,
    textoOriginal,
    referenciaTemporalCliente = null,
    promotorCodigoBody,
  }) {
    if (
      typeof claveIdempotencia !== "string" ||
      !REGEX_CLAVE_IDEMPOTENCIA.test(claveIdempotencia.trim())
    ) {
      throw errorHttp(
        400,
        "IDEMPOTENCY_KEY_INVALIDA",
        "La cabecera Idempotency-Key es obligatoria (1 a 128 caracteres válidos)."
      );
    }

    const claveLimpia = claveIdempotencia.trim();
    const promotor =
      usuario.rol === "PROMOTOR"
        ? servicioPromotores.validarPromotorActivoPorId(usuario.promotor_id)
        : servicioPromotores.validarPromotorActivoPorCodigo(promotorCodigoBody);

    const textoNormalizado = normalizarTextoMensaje(textoOriginal);
    if (!textoNormalizado) {
      throw errorHttp(
        400,
        "VALIDACION_FALLIDA",
        "El texto del mensaje es obligatorio."
      );
    }

    const huella = calcularHuellaSolicitud({
      canal: "SPA",
      promotor_id: promotor.promotor_id,
      referencia_temporal: referenciaTemporalCliente,
      texto_original: textoNormalizado,
    });

    // Tx 1: adquirir o recuperar solicitud idempotente y persistir mensaje nuevo si aplica.
    const inicio = ejecutarTransaccion(db, () => {
      const fechaAhora = ahora();
      const ahoraIso = fechaAhora.toISOString();

      repoIdempotencia.eliminarExpiradaPorClave({
        usuario_id: usuario.usuario_id,
        ruta: RUTA_IDEMPOTENCIA_MENSAJES,
        clave_idempotencia: claveLimpia,
        ahoraIso,
      });

      const existente = repoIdempotencia.buscarPorClave({
        usuario_id: usuario.usuario_id,
        ruta: RUTA_IDEMPOTENCIA_MENSAJES,
        clave_idempotencia: claveLimpia,
      });

      if (existente) {
        if (existente.huella_sha256 !== huella) {
          throw errorHttp(
            409,
            "IDEMPOTENCY_CONFLICT",
            "La clave de idempotencia ya fue utilizada con un contenido diferente."
          );
        }

        if (existente.estado === "COMPLETADA") {
          const mensajeExistente = repoMensajes.buscarMensajePorId(
            existente.mensaje_id
          );
          if (
            usuario.rol === "PROMOTOR" &&
            mensajeExistente?.promotor_id !== usuario.promotor_id
          ) {
            throw errorHttp(
              403,
              "PERMISO_DENEGADO",
              "No tienes permisos para consultar este mensaje."
            );
          }

          const extraccionExistente = repoMensajes.buscarExtraccionPorId(
            existente.extraccion_id
          );

          return {
            tipo: "REPLAY",
            mensaje: mensajeExistente,
            extraccion: formatearExtraccionRespuesta(extraccionExistente),
          };
        }

        if (existente.bloqueado_hasta > ahoraIso) {
          throw errorHttp(
            409,
            "SOLICITUD_EN_PROCESO",
            "La solicitud sigue en proceso. Reintenta en unos segundos.",
            { retryAfter: 2 }
          );
        }

        const nuevoToken = generarToken();
        const nuevaConcesion = ahoraIso;
        const nuevoVencimiento = sumarSegundosIso(fechaAhora, leaseSegundos);

        const recuperada = repoIdempotencia.reclamarRecuperacion({
          solicitud_id: existente.solicitud_id,
          generacion_esperada: existente.generacion,
          propietario_token: nuevoToken,
          concesion_iniciada_en: nuevaConcesion,
          bloqueado_hasta: nuevoVencimiento,
          actualizada_en: ahoraIso,
        });

        if (!recuperada) {
          throw errorHttp(
            409,
            "SOLICITUD_EN_PROCESO",
            "La solicitud está siendo recuperada por otra petición.",
            { retryAfter: 2 }
          );
        }

        return {
          tipo: "EJECUTAR",
          solicitud: recuperada,
          mensaje: repoMensajes.buscarMensajePorId(recuperada.mensaje_id),
        };
      }

      const referenciaEfectiva =
        referenciaTemporalCliente ?? obtenerFechaReferenciaActual(fechaAhora);

      const mensajeCreado = repoMensajes.crearMensaje({
        canal: "SPA",
        promotor_id: promotor.promotor_id,
        recibido_por_usuario_id: usuario.usuario_id,
        texto_original: textoNormalizado,
        referencia_temporal: referenciaEfectiva,
        recibido_en: ahoraIso,
      });

      repoHistorial.registrar({
        entidad: "MENSAJES_RECIBIDOS",
        entidad_id: mensajeCreado.mensaje_id,
        accion: "RECIBIR_MENSAJE_SPA",
        valor_anterior: null,
        valor_nuevo: JSON.stringify({
          promotor_codigo: promotor.codigo_promotor,
          recibido_por_usuario_id: usuario.usuario_id,
        }),
        nota:
          usuario.rol === "PROMOTOR"
            ? "Recepción directa de promotor"
            : "Recepción asistida",
        usuario_id: usuario.usuario_id,
        fecha_hora: ahoraIso,
      });

      const token = generarToken();
      const bloqueadoHasta = sumarSegundosIso(fechaAhora, leaseSegundos);
      const solicitud = repoIdempotencia.crearEnProceso({
        usuario_id: usuario.usuario_id,
        ruta: RUTA_IDEMPOTENCIA_MENSAJES,
        clave_idempotencia: claveLimpia,
        huella_sha256: huella,
        generacion: 1,
        propietario_token: token,
        mensaje_id: mensajeCreado.mensaje_id,
        concesion_iniciada_en: ahoraIso,
        bloqueado_hasta: bloqueadoHasta,
        creada_en: ahoraIso,
        actualizada_en: ahoraIso,
      });

      return {
        tipo: "EJECUTAR",
        solicitud,
        mensaje: mensajeCreado,
      };
    });

    if (inicio.tipo === "REPLAY") {
      return {
        statusCode: 200,
        idempotente: true,
        mensaje: inicio.mensaje,
        extraccion: inicio.extraccion,
      };
    }

    const { solicitud, mensaje } = inicio;
    let concesionPerdida = false;
    let temporizador = null;

    if (renovacionMs > 0) {
      temporizador = setInterval(() => {
        try {
          const fechaRenov = ahora();
          const ok = repoIdempotencia.renovarConcesion({
            solicitud_id: solicitud.solicitud_id,
            generacion: solicitud.generacion,
            propietario_token: solicitud.propietario_token,
            bloqueado_hasta: sumarSegundosIso(fechaRenov, leaseSegundos),
            actualizada_en: fechaRenov.toISOString(),
          });
          if (!ok) {
            concesionPerdida = true;
            clearInterval(temporizador);
          }
        } catch {
          // Si falla la renovación en SQLite, no permitir que continúe escribiendo al perder concesión.
          concesionPerdida = true;
          clearInterval(temporizador);
        }
      }, renovacionMs);
      temporizador.unref?.();
    }

    let resultadoExtractor = null;
    let errorExtractor = null;

    try {
      resultadoExtractor = await ejecutarExtractorSeguro(
        mensaje.texto_original,
        {
          fechaReferencia: mensaje.referencia_temporal,
          promotorEsperado: mensaje.codigo_promotor,
        }
      );
    } catch (error) {
      if (error?.codigo === "EXTRACTOR_NO_INYECTADO_EN_TEST") {
        throw error;
      }
      errorExtractor = error;
    } finally {
      if (temporizador) {
        clearInterval(temporizador);
      }
    }

    if (concesionPerdida) {
      console.warn(
        `[extracciones] Concesión perdida antes de persistir solicitud ${solicitud.solicitud_id}.`
      );
      throw errorHttp(
        409,
        "SOLICITUD_SUPERADA",
        "La concesión de procesamiento fue superada por otra recuperación."
      );
    }

    const clasificacion = clasificarResultadoExtractor(
      resultadoExtractor,
      errorExtractor
    );

    // Tx 2: verificar fencing antes de insertar extracción e historial.
    const resultadoFinal = ejecutarTransaccion(db, () => {
      const actual = repoIdempotencia.buscarPorId(solicitud.solicitud_id);
      if (
        !actual ||
        actual.estado !== "EN_PROCESO" ||
        actual.generacion !== solicitud.generacion ||
        actual.propietario_token !== solicitud.propietario_token
      ) {
        throw errorHttp(
          409,
          "SOLICITUD_SUPERADA",
          "La solicitud ya fue completada o recuperada por otro proceso."
        );
      }

      const fechaFin = ahora();
      const finIso = fechaFin.toISOString();

      const extraccion = repoMensajes.crearExtraccion({
        mensaje_id: mensaje.mensaje_id,
        estado: clasificacion.estado,
        modelo_ia: modeloIa,
        resultado_json: clasificacion.resultado_json,
        error_codigo: clasificacion.error_codigo,
        solicitada_por_usuario_id: usuario.usuario_id,
        creada_en: finIso,
      });

      repoHistorial.registrar({
        entidad: "EXTRACCIONES",
        entidad_id: extraccion.extraccion_id,
        accion: "GENERAR_EXTRACCION",
        valor_anterior: null,
        valor_nuevo: JSON.stringify({
          mensaje_id: mensaje.mensaje_id,
          estado: extraccion.estado,
          error_codigo: extraccion.error_codigo,
          cantidad_pedidos: clasificacion.cantidad_pedidos,
        }),
        nota: "Extracción inicial de mensaje SPA",
        usuario_id: usuario.usuario_id,
        fecha_hora: finIso,
      });

      const completada = repoIdempotencia.completarConFencing({
        solicitud_id: solicitud.solicitud_id,
        generacion: solicitud.generacion,
        propietario_token: solicitud.propietario_token,
        extraccion_id: extraccion.extraccion_id,
        codigo_http: 201,
        actualizada_en: finIso,
        expira_en: sumarHorasIso(fechaFin, ttlHoras),
      });

      if (!completada) {
        throw errorHttp(
          409,
          "SOLICITUD_SUPERADA",
          "No se pudo completar la solicitud porque la concesión dejó de estar vigente."
        );
      }

      return {
        mensaje: repoMensajes.buscarMensajePorId(mensaje.mensaje_id),
        extraccion: formatearExtraccionRespuesta(extraccion),
      };
    });

    return {
      statusCode: 201,
      idempotente: false,
      ...resultadoFinal,
    };
  }

  async function reprocesarMensaje({ mensajeId, usuario }) {
    const mensaje = repoMensajes.buscarMensajePorId(mensajeId);
    if (!mensaje) {
      throw errorHttp(404, "NO_ENCONTRADO", "Mensaje no encontrado.");
    }

    if (
      usuario.rol === "PROMOTOR" &&
      mensaje.promotor_id !== usuario.promotor_id
    ) {
      throw errorHttp(
        403,
        "PERMISO_DENEGADO",
        "No tienes permisos para reprocesar este mensaje."
      );
    }

    servicioPromotores.validarPromotorActivoPorId(mensaje.promotor_id);

    let resultadoExtractor = null;
    let errorExtractor = null;

    try {
      resultadoExtractor = await ejecutarExtractorSeguro(
        mensaje.texto_original,
        {
          fechaReferencia: mensaje.referencia_temporal,
          promotorEsperado: mensaje.codigo_promotor,
        }
      );
    } catch (error) {
      if (error?.codigo === "EXTRACTOR_NO_INYECTADO_EN_TEST") {
        throw error;
      }
      errorExtractor = error;
    }

    const clasificacion = clasificarResultadoExtractor(
      resultadoExtractor,
      errorExtractor
    );

    const ahoraIso = ahora().toISOString();
    const extraccion = ejecutarTransaccion(db, () => {
      const creada = repoMensajes.crearExtraccion({
        mensaje_id: mensaje.mensaje_id,
        estado: clasificacion.estado,
        modelo_ia: modeloIa,
        resultado_json: clasificacion.resultado_json,
        error_codigo: clasificacion.error_codigo,
        solicitada_por_usuario_id: usuario.usuario_id,
        creada_en: ahoraIso,
      });

      repoHistorial.registrar({
        entidad: "EXTRACCIONES",
        entidad_id: creada.extraccion_id,
        accion: "REPROCESAR_EXTRACCION",
        valor_anterior: null,
        valor_nuevo: JSON.stringify({
          mensaje_id: mensaje.mensaje_id,
          estado: creada.estado,
          error_codigo: creada.error_codigo,
          cantidad_pedidos: clasificacion.cantidad_pedidos,
        }),
        nota: "Reprocesamiento explícito de mensaje",
        usuario_id: usuario.usuario_id,
        fecha_hora: ahoraIso,
      });

      return creada;
    });

    return {
      mensaje: repoMensajes.buscarMensajePorId(mensaje.mensaje_id),
      extraccion: formatearExtraccionRespuesta(extraccion),
    };
  }

  function listarMensajes({
    usuario,
    promotorId,
    canal,
    busqueda,
    estadoExtraccion,
    pagina = 1,
    limite = 20,
  }) {
    const limiteSeguro = Math.min(Math.max(1, Number(limite) || 20), 100);
    const paginaSegura = Math.max(1, Number(pagina) || 1);
    const offset = (paginaSegura - 1) * limiteSeguro;

    const promotorFiltro =
      usuario.rol === "PROMOTOR" ? usuario.promotor_id : promotorId;

    const { items, total } = repoMensajes.listarMensajesPaginado({
      promotor_id: promotorFiltro,
      canal,
      busqueda,
      estado_extraccion: estadoExtraccion,
      limite: limiteSeguro,
      offset,
    });

    return {
      mensajes: items,
      paginacion: {
        pagina: paginaSegura,
        limite: limiteSeguro,
        total,
        total_paginas: Math.max(1, Math.ceil(total / limiteSeguro)),
      },
    };
  }

  function obtenerMensajeDetalle({ mensajeId, usuario }) {
    const mensaje = repoMensajes.buscarMensajePorId(mensajeId);
    if (!mensaje) {
      throw errorHttp(404, "NO_ENCONTRADO", "Mensaje no encontrado.");
    }

    if (
      usuario.rol === "PROMOTOR" &&
      mensaje.promotor_id !== usuario.promotor_id
    ) {
      throw errorHttp(
        403,
        "PERMISO_DENEGADO",
        "No tienes permisos para consultar este mensaje."
      );
    }

    const extracciones = repoMensajes
      .listarExtracciones({ mensaje_id: mensajeId })
      .map(formatearExtraccionRespuesta);

    return {
      mensaje,
      extracciones,
    };
  }

  function limpiarSolicitudesExpiradas() {
    return repoIdempotencia.eliminarExpiradas(ahora().toISOString());
  }

  return {
    recibirYExtraerMensaje,
    reprocesarMensaje,
    listarMensajes,
    obtenerMensajeDetalle,
    limpiarSolicitudesExpiradas,
  };
}
