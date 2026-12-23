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
  "tipo_modalidad",
  "unidad_venta",
  "descripcion",
  "requiere_revision_operativa",
  "activa",
]);

/**
 * Repositorio de acceso a datos para la tabla MODALIDADES_VENTA.
 */
export function crearRepositorioModalidades(db) {
  validarConexion(db);

  function buscarPorId(modalidadId) {
    return (
      db
        .prepare("SELECT * FROM MODALIDADES_VENTA WHERE modalidad_id = ?;")
        .get(modalidadId) ?? null
    );
  }

  function crear({
    producto_id,
    tipo_modalidad,
    unidad_venta,
    descripcion = null,
    requiere_revision_operativa = 0,
    activa = 1,
  }) {
    const res = db
      .prepare(
        `INSERT INTO MODALIDADES_VENTA (
          producto_id, tipo_modalidad, unidad_venta, descripcion,
          requiere_revision_operativa, activa
        ) VALUES (?, ?, ?, ?, ?, ?);`
      )
      .run(
        producto_id,
        tipo_modalidad,
        unidad_venta,
        descripcion ?? null,
        requiere_revision_operativa,
        activa
      );

    return buscarPorId(Number(res.lastInsertRowid));
  }

  function listar({ producto_id, tipo_modalidad, activa } = {}) {
    const condiciones = [];
    const params = [];

    if (producto_id !== undefined) {
      condiciones.push("producto_id = ?");
      params.push(producto_id);
    }

    if (tipo_modalidad !== undefined) {
      condiciones.push("tipo_modalidad = ?");
      params.push(tipo_modalidad);
    }

    if (activa !== undefined) {
      condiciones.push("activa = ?");
      params.push(activa ? 1 : 0);
    }

    const where = condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";
    return db
      .prepare(`SELECT * FROM MODALIDADES_VENTA ${where} ORDER BY modalidad_id ASC;`)
      .all(...params);
  }

  function listarPorProducto(productoId, { activa } = {}) {
    return listar({ producto_id: productoId, activa });
  }

  function actualizar(modalidadId, cambios) {
    const { asignaciones, valores } = construirActualizacion(
      cambios,
      CAMPOS_ACTUALIZABLES
    );

    const res = db
      .prepare(
        `UPDATE MODALIDADES_VENTA SET ${asignaciones.join(", ")} WHERE modalidad_id = ?;`
      )
      .run(...valores, modalidadId);

    if (res.changes === 0) {
      return null;
    }

    return buscarPorId(modalidadId);
  }

  function desactivar(modalidadId) {
    return actualizar(modalidadId, { activa: 0 });
  }

  return {
    crear,
    buscarPorId,
    listar,
    listarPorProducto,
    actualizar,
    desactivar,
  };
}
