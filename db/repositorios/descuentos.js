function validarConexion(db) {
  if (!db || typeof db.prepare !== "function") {
    throw new TypeError("Se requiere una instancia válida de DatabaseSync.");
  }
}

function construirActualizacion(cambios, camposPermitidos) {
  if (!cambios || typeof cambios !== "object" || Array.isArray(cambios)) {
    throw new Error("Los cambios deben enviarse como un objeto.");
  }

  const asignaciones = [];
  const valores = [];

  for (const [clave, valor] of Object.entries(cambios)) {
    if (!camposPermitidos.has(clave)) {
      throw new Error(`Campo no permitido para actualización: ${clave}`);
    }
    if (valor === undefined) {
      continue;
    }
    asignaciones.push(`${clave} = ?`);
    valores.push(valor);
  }

  if (asignaciones.length === 0) {
    throw new Error("Debes proporcionar al menos un campo válido para actualizar.");
  }

  return { asignaciones, valores };
}

const CAMPOS_ACTUALIZABLES = new Set([
  "habilitado",
  "porcentaje",
  "cantidad_minima",
  "condiciones",
  "vigente_desde",
  "vigente_hasta",
]);

/**
 * Repositorio de acceso a datos para la tabla REGLAS_DESCUENTO.
 */
export function crearRepositorioDescuentos(db) {
  validarConexion(db);

  function buscarPorId(reglaDescuentoId) {
    return (
      db
        .prepare("SELECT * FROM REGLAS_DESCUENTO WHERE regla_descuento_id = ?;")
        .get(reglaDescuentoId) ?? null
    );
  }

  function crear({
    producto_id,
    tipo_descuento,
    habilitado = 0,
    porcentaje = 0,
    cantidad_minima = null,
    condiciones = null,
    vigente_desde = null,
    vigente_hasta = null,
  }) {
    const res = db
      .prepare(
        `INSERT INTO REGLAS_DESCUENTO (
          producto_id, tipo_descuento, habilitado, porcentaje,
          cantidad_minima, condiciones, vigente_desde, vigente_hasta
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`
      )
      .run(
        producto_id,
        tipo_descuento,
        habilitado,
        porcentaje,
        cantidad_minima ?? null,
        condiciones ?? null,
        vigente_desde ?? null,
        vigente_hasta ?? null
      );

    return buscarPorId(Number(res.lastInsertRowid));
  }

  function listar({ producto_id, tipo_descuento, habilitado } = {}) {
    const condiciones = [];
    const params = [];

    if (producto_id !== undefined) {
      condiciones.push("producto_id = ?");
      params.push(producto_id);
    }

    if (tipo_descuento !== undefined) {
      condiciones.push("tipo_descuento = ?");
      params.push(tipo_descuento);
    }

    if (habilitado !== undefined) {
      condiciones.push("habilitado = ?");
      params.push(habilitado ? 1 : 0);
    }

    const where = condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";
    return db
      .prepare(
        `SELECT * FROM REGLAS_DESCUENTO ${where} ORDER BY regla_descuento_id ASC;`
      )
      .all(...params);
  }

  function listarPorProducto(productoId, { soloHabilitadas = false } = {}) {
    return listar({
      producto_id: productoId,
      ...(soloHabilitadas ? { habilitado: 1 } : {}),
    });
  }

  function listarHabilitadasPorProducto(productoId) {
    return listar({ producto_id: productoId, habilitado: 1 });
  }

  function actualizar(reglaDescuentoId, cambios) {
    const { asignaciones, valores } = construirActualizacion(
      cambios,
      CAMPOS_ACTUALIZABLES
    );

    const res = db
      .prepare(
        `UPDATE REGLAS_DESCUENTO SET ${asignaciones.join(", ")} WHERE regla_descuento_id = ?;`
      )
      .run(...valores, reglaDescuentoId);

    if (res.changes === 0) {
      return null;
    }

    return buscarPorId(reglaDescuentoId);
  }

  function desactivar(reglaDescuentoId) {
    return actualizar(reglaDescuentoId, { habilitado: 0 });
  }

  return {
    crear,
    buscarPorId,
    listar,
    listarPorProducto,
    listarHabilitadasPorProducto,
    actualizar,
    desactivar,
  };
}
