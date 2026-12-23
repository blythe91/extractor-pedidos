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
  "codigo_familia",
  "nombre",
  "descripcion",
  "activo",
]);

/**
 * Repositorio de acceso a datos para la tabla FAMILIAS_PRODUCTO.
 */
export function crearRepositorioFamilias(db) {
  validarConexion(db);

  function buscarPorId(familiaId) {
    return (
      db
        .prepare("SELECT * FROM FAMILIAS_PRODUCTO WHERE familia_id = ?;")
        .get(familiaId) ?? null
    );
  }

  function buscarPorCodigo(codigoFamilia) {
    return (
      db
        .prepare("SELECT * FROM FAMILIAS_PRODUCTO WHERE codigo_familia = ?;")
        .get(codigoFamilia) ?? null
    );
  }

  function crear({ codigo_familia, nombre, descripcion = null, activo = 1 }) {
    const res = db
      .prepare(
        `INSERT INTO FAMILIAS_PRODUCTO (codigo_familia, nombre, descripcion, activo)
         VALUES (?, ?, ?, ?);`
      )
      .run(codigo_familia, nombre, descripcion ?? null, activo);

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
      condiciones.push("(nombre LIKE ? OR codigo_familia LIKE ?)");
      const patron = `%${String(busqueda).trim()}%`;
      params.push(patron, patron);
    }

    const where = condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";
    return db
      .prepare(`SELECT * FROM FAMILIAS_PRODUCTO ${where} ORDER BY familia_id ASC;`)
      .all(...params);
  }

  function actualizar(familiaId, cambios) {
    const { asignaciones, valores } = construirActualizacion(
      cambios,
      CAMPOS_ACTUALIZABLES
    );

    const res = db
      .prepare(
        `UPDATE FAMILIAS_PRODUCTO SET ${asignaciones.join(", ")} WHERE familia_id = ?;`
      )
      .run(...valores, familiaId);

    if (res.changes === 0) {
      return null;
    }

    return buscarPorId(familiaId);
  }

  function desactivar(familiaId) {
    return actualizar(familiaId, { activo: 0 });
  }

  function listarProductos(familiaId, { activo, tipo_producto } = {}) {
    const condiciones = ["p.familia_id = ?"];
    const params = [familiaId];

    if (activo !== undefined) {
      condiciones.push("p.activo = ?");
      params.push(activo ? 1 : 0);
    }

    if (tipo_producto !== undefined) {
      condiciones.push("p.tipo_producto = ?");
      params.push(tipo_producto);
    }

    return db
      .prepare(
        `SELECT p.*, f.codigo_familia, f.nombre AS familia_nombre
         FROM PRODUCTOS p
         INNER JOIN FAMILIAS_PRODUCTO f ON f.familia_id = p.familia_id
         WHERE ${condiciones.join(" AND ")}
         ORDER BY p.producto_id ASC;`
      )
      .all(...params);
  }

  return {
    crear,
    buscarPorId,
    buscarPorCodigo,
    listar,
    actualizar,
    desactivar,
    listarProductos,
  };
}
