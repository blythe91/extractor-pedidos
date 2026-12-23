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
  "familia_id",
  "tipo_producto",
  "nombre_comercial",
  "descripcion",
  "unidad_inventario",
  "cantidad_minima",
  "activo",
]);

/**
 * Repositorio de acceso a datos para la tabla PRODUCTOS.
 */
export function crearRepositorioProductos(db) {
  validarConexion(db);

  function buscarPorId(productoId) {
    return (
      db
        .prepare("SELECT * FROM PRODUCTOS WHERE producto_id = ?;")
        .get(productoId) ?? null
    );
  }

  function buscarPorSku(sku) {
    return (
      db.prepare("SELECT * FROM PRODUCTOS WHERE sku = ?;").get(sku) ?? null
    );
  }

  function crear({
    sku,
    familia_id,
    tipo_producto,
    nombre_comercial,
    descripcion = null,
    unidad_inventario,
    cantidad_minima = null,
    activo = 1,
  }) {
    const res = db
      .prepare(
        `INSERT INTO PRODUCTOS (
          sku, familia_id, tipo_producto, nombre_comercial, descripcion,
          unidad_inventario, cantidad_minima, activo
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`
      )
      .run(
        sku,
        familia_id,
        tipo_producto,
        nombre_comercial,
        descripcion ?? null,
        unidad_inventario,
        cantidad_minima ?? null,
        activo
      );

    return buscarPorId(Number(res.lastInsertRowid));
  }

  function listar({ familia_id, tipo_producto, activo, busqueda } = {}) {
    const condiciones = [];
    const params = [];

    if (familia_id !== undefined) {
      condiciones.push("familia_id = ?");
      params.push(familia_id);
    }

    if (tipo_producto !== undefined) {
      condiciones.push("tipo_producto = ?");
      params.push(tipo_producto);
    }

    if (activo !== undefined) {
      condiciones.push("activo = ?");
      params.push(activo ? 1 : 0);
    }

    if (busqueda !== undefined && String(busqueda).trim() !== "") {
      condiciones.push("(nombre_comercial LIKE ? OR sku LIKE ?)");
      const patron = `%${String(busqueda).trim()}%`;
      params.push(patron, patron);
    }

    const where = condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";
    return db
      .prepare(`SELECT * FROM PRODUCTOS ${where} ORDER BY producto_id ASC;`)
      .all(...params);
  }

  function listarPorFamilia(familiaId, { activo } = {}) {
    return listar({ familia_id: familiaId, activo });
  }

  function listarPorTipo(tipoProducto, { activo } = {}) {
    return listar({ tipo_producto: tipoProducto, activo });
  }

  function actualizar(productoId, cambios) {
    const { asignaciones, valores } = construirActualizacion(
      cambios,
      CAMPOS_ACTUALIZABLES
    );

    const res = db
      .prepare(
        `UPDATE PRODUCTOS SET ${asignaciones.join(", ")} WHERE producto_id = ?;`
      )
      .run(...valores, productoId);

    if (res.changes === 0) {
      return null;
    }

    return buscarPorId(productoId);
  }

  function desactivar(productoId) {
    return actualizar(productoId, { activo: 0 });
  }

  return {
    crear,
    buscarPorId,
    buscarPorSku,
    listar,
    listarPorFamilia,
    listarPorTipo,
    actualizar,
    desactivar,
  };
}
