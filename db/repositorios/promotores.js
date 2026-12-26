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
  "nombre",
  "activo",
  "correo_electronico",
  "telefono_celular",
]);

/**
 * Repositorio de acceso a datos para la tabla PROMOTORES.
 */
export function crearRepositorioPromotores(db) {
  validarConexion(db);

  function buscarPorId(promotorId) {
    return (
      db
        .prepare("SELECT * FROM PROMOTORES WHERE promotor_id = ?;")
        .get(promotorId) ?? null
    );
  }

  function buscarPorCodigo(codigoPromotor) {
    return (
      db
        .prepare("SELECT * FROM PROMOTORES WHERE codigo_promotor = ?;")
        .get(codigoPromotor) ?? null
    );
  }

  function crear({
    codigo_promotor,
    nombre,
    correo_electronico = null,
    telefono_celular = null,
    activo = 1,
    creado_en = new Date().toISOString(),
  }) {
    const res = db
      .prepare(
        `INSERT INTO PROMOTORES (
          codigo_promotor, nombre, correo_electronico, telefono_celular, activo, creado_en
        ) VALUES (?, ?, ?, ?, ?, ?);`
      )
      .run(
        codigo_promotor,
        nombre,
        correo_electronico ?? null,
        telefono_celular ?? null,
        activo,
        creado_en
      );

    return buscarPorId(Number(res.lastInsertRowid));
  }

  function listar({ activo, busqueda } = {}) {
    const condiciones = [];
    const params = [];

    if (activo !== undefined) {
      condiciones.push("activo = ?");
      params.push(activo ? 1 : 0);
    }

    if (busqueda !== undefined && String(busqueda).trim() !== "") {
      condiciones.push("(codigo_promotor LIKE ? OR nombre LIKE ?)");
      const patron = `%${String(busqueda).trim()}%`;
      params.push(patron, patron);
    }

    const where =
      condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";
    return db
      .prepare(`SELECT * FROM PROMOTORES ${where} ORDER BY promotor_id ASC;`)
      .all(...params);
  }

  function actualizar(promotorId, cambios) {
    const { asignaciones, valores } = construirActualizacion(
      cambios,
      CAMPOS_ACTUALIZABLES
    );
    const res = db
      .prepare(
        `UPDATE PROMOTORES SET ${asignaciones.join(", ")} WHERE promotor_id = ?;`
      )
      .run(...valores, promotorId);

    if (res.changes === 0) {
      return null;
    }

    return buscarPorId(promotorId);
  }

  function desactivar(promotorId) {
    return actualizar(promotorId, { activo: 0 });
  }

  return {
    crear,
    buscarPorId,
    buscarPorCodigo,
    listar,
    actualizar,
    desactivar,
  };
}
