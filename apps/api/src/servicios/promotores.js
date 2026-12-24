import { crearRepositorioConfiguracion } from "../../../../db/repositorios/configuracion.js";
import { crearRepositorioCuentasExternas } from "../../../../db/repositorios/cuentas-externas.js";
import { crearRepositorioHistorial } from "../../../../db/repositorios/historial.js";
import { crearRepositorioPromotores } from "../../../../db/repositorios/promotores.js";
import { ejecutarTransaccion } from "../../../../db/transacciones.js";

export const REGEX_CODIGO_PROMOTOR = /^PRM-\d{3,}$/;
export const DIAS_REVALIDACION_DEFECTO = 30;

function crearErrorPromotor(codigo, mensaje, statusCode = 400) {
  const error = new Error(mensaje);
  error.codigo = codigo;
  error.statusCode = statusCode;
  error.exponer = true;
  return error;
}

function sumarDiasIso(fechaBase, dias) {
  const copia = new Date(fechaBase.getTime());
  copia.setUTCDate(copia.getUTCDate() + dias);
  return copia.toISOString();
}

/**
 * Servicio de validación de promotores y vinculación/revalidación de cuentas externas.
 */
export function crearServicioPromotores(db, { ahora = () => new Date() } = {}) {
  const repoPromotores = crearRepositorioPromotores(db);
  const repoCuentasExternas = crearRepositorioCuentasExternas(db);
  const repoConfig = crearRepositorioConfiguracion(db);
  const repoHistorial = crearRepositorioHistorial(db);

  function obtenerDiasRevalidacion() {
    const fila = repoConfig.obtener("revalidacion_externa_dias");
    const dias = Number(fila?.valor);
    if (!Number.isInteger(dias) || dias <= 0) {
      return DIAS_REVALIDACION_DEFECTO;
    }
    return dias;
  }

  /**
   * Valida formato PRM-XXX, existencia y estado activo antes de invocar Gemini.
   */
  function validarPromotorActivoPorCodigo(codigoPromotor) {
    if (
      typeof codigoPromotor !== "string" ||
      !REGEX_CODIGO_PROMOTOR.test(codigoPromotor)
    ) {
      throw crearErrorPromotor(
        "PROMOTOR_INVALIDO",
        "El código de promotor es inválido.",
        400
      );
    }

    const promotor = repoPromotores.buscarPorCodigo(codigoPromotor);
    if (!promotor || promotor.activo !== 1) {
      throw crearErrorPromotor(
        "PROMOTOR_INVALIDO",
        "El promotor no existe o está inactivo.",
        400
      );
    }

    return promotor;
  }

  function validarPromotorActivoPorId(promotorId) {
    const promotor = repoPromotores.buscarPorId(promotorId);
    if (!promotor || promotor.activo !== 1) {
      throw crearErrorPromotor(
        "PROMOTOR_INVALIDO",
        "El promotor no existe o está inactivo.",
        400
      );
    }
    return promotor;
  }

  /**
   * Vincula o revalida una cuenta externa (WHATSAPP o TELEGRAM) tras validar código PRM-XXX.
   */
  function vincularORevalidarCuentaExterna({
    canal,
    identificador_externo,
    codigo_promotor,
    usuario_id = null,
    nota = null,
  }) {
    if (canal !== "WHATSAPP" && canal !== "TELEGRAM") {
      throw crearErrorPromotor("CANAL_INVALIDO", "Canal externo no permitido.", 400);
    }

    if (
      typeof identificador_externo !== "string" ||
      identificador_externo.trim() === ""
    ) {
      throw crearErrorPromotor(
        "IDENTIFICADOR_EXTERNO_INVALIDO",
        "El identificador externo es obligatorio.",
        400
      );
    }

    const identificadorLimpio = identificador_externo.trim();
    const promotor = validarPromotorActivoPorCodigo(codigo_promotor);
    const fechaActual = ahora();
    const ahoraIso = fechaActual.toISOString();
    const diasRevalidacion = obtenerDiasRevalidacion();
    const proximaRevalidacionIso = sumarDiasIso(fechaActual, diasRevalidacion);

    return ejecutarTransaccion(db, () => {
      const existente = repoCuentasExternas.buscarPorCanalEIdentificador(
        canal,
        identificadorLimpio
      );

      let cuenta;
      let accion;

      if (!existente) {
        cuenta = repoCuentasExternas.crear({
          promotor_id: promotor.promotor_id,
          canal,
          identificador_externo: identificadorLimpio,
          estado: "ACTIVA",
          ultima_validacion_en: ahoraIso,
          proxima_revalidacion_en: proximaRevalidacionIso,
          vinculada_por_usuario_id: usuario_id,
          creada_en: ahoraIso,
        });
        accion = "VINCULAR_CUENTA_EXTERNA";
      } else {
        cuenta = repoCuentasExternas.actualizarEstadoYValidacion(
          existente.cuenta_externa_id,
          {
            promotor_id: promotor.promotor_id,
            estado: "ACTIVA",
            ultima_validacion_en: ahoraIso,
            proxima_revalidacion_en: proximaRevalidacionIso,
          }
        );
        accion = "REVALIDAR_CUENTA_EXTERNA";
      }

      if (usuario_id !== null) {
        repoHistorial.registrar({
          entidad: "CUENTAS_EXTERNAS_PROMOTOR",
          entidad_id: cuenta.cuenta_externa_id,
          accion,
          valor_anterior: existente ? JSON.stringify(existente) : null,
          valor_nuevo: JSON.stringify(cuenta),
          nota: nota ?? `Canal ${canal} vinculado a ${promotor.codigo_promotor}`,
          usuario_id,
          fecha_hora: ahoraIso,
        });
      }

      return cuenta;
    });
  }

  /**
   * Verifica si una cuenta externa está vinculada, activa y dentro de su ventana de 30 días.
   * Si está vencida, la suspende como PENDIENTE_REVALIDACION y bloquea nuevas extracciones.
   */
  function verificarCuentaExternaVigente(
    { canal, identificador_externo },
    { usuario_id = null } = {}
  ) {
    const cuenta = repoCuentasExternas.buscarPorCanalEIdentificador(
      canal,
      identificador_externo
    );

    if (!cuenta) {
      return {
        vigente: false,
        motivo: "VINCULACION_REQUERIDA",
        cuenta: null,
      };
    }

    if (cuenta.promotor_activo !== 1) {
      return {
        vigente: false,
        motivo: "PROMOTOR_INVALIDO",
        cuenta,
      };
    }

    if (cuenta.estado !== "ACTIVA") {
      return {
        vigente: false,
        motivo: "VINCULACION_NO_ACTIVA",
        cuenta,
      };
    }

    const ahoraIso = ahora().toISOString();
    if (
      !cuenta.proxima_revalidacion_en ||
      cuenta.proxima_revalidacion_en <= ahoraIso
    ) {
      const suspendida = ejecutarTransaccion(db, () => {
        const actualizada = repoCuentasExternas.actualizarEstadoYValidacion(
          cuenta.cuenta_externa_id,
          { estado: "PENDIENTE_REVALIDACION" }
        );

        if (usuario_id !== null) {
          repoHistorial.registrar({
            entidad: "CUENTAS_EXTERNAS_PROMOTOR",
            entidad_id: cuenta.cuenta_externa_id,
            accion: "SUSPENDER_POR_REVALIDACION_VENCIDA",
            valor_anterior: JSON.stringify({ estado: cuenta.estado }),
            valor_nuevo: JSON.stringify({ estado: "PENDIENTE_REVALIDACION" }),
            nota: "Plazo de revalidación vencido",
            usuario_id,
            fecha_hora: ahoraIso,
          });
        }

        return actualizada;
      });

      return {
        vigente: false,
        motivo: "REVALIDACION_VENCIDA",
        cuenta: suspendida,
      };
    }

    return {
      vigente: true,
      motivo: null,
      cuenta,
    };
  }

  return {
    obtenerDiasRevalidacion,
    validarPromotorActivoPorCodigo,
    validarPromotorActivoPorId,
    vincularORevalidarCuentaExterna,
    verificarCuentaExternaVigente,
  };
}
