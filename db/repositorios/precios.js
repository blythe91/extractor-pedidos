function validarConexion(db) {
  if (!db || typeof db.prepare !== "function") {
    throw new TypeError("Se requiere una instancia válida de DatabaseSync.");
  }
}

/**
 * Repositorio de acceso a datos para la tabla CONDICIONES_PRECIO.
 */
export function crearRepositorioPrecios(db) {
  validarConexion(db);

  function buscarPorId(condicionPrecioId) {
    return (
      db
        .prepare("SELECT * FROM CONDICIONES_PRECIO WHERE condicion_precio_id = ?;")
        .get(condicionPrecioId) ?? null
    );
  }

  function crear({
    producto_id,
    tipo_condicion,
    precio_unitario_cop,
    vigente_desde,
    vigente_hasta = null,
    activo = 1,
  }) {
    const res = db
      .prepare(
        `INSERT INTO CONDICIONES_PRECIO (
          producto_id, tipo_condicion, precio_unitario_cop,
          vigente_desde, vigente_hasta, activo
        ) VALUES (?, ?, ?, ?, ?, ?);`
      )
      .run(
        producto_id,
        tipo_condicion,
        precio_unitario_cop,
        vigente_desde,
        vigente_hasta ?? null,
        activo
      );

    return buscarPorId(Number(res.lastInsertRowid));
  }

  function listar({ producto_id, tipo_condicion, activo } = {}) {
    const condiciones = [];
    const params = [];

    if (producto_id !== undefined) {
      condiciones.push("producto_id = ?");
      params.push(producto_id);
    }

    if (tipo_condicion !== undefined) {
      condiciones.push("tipo_condicion = ?");
      params.push(tipo_condicion);
    }

    if (activo !== undefined) {
      condiciones.push("activo = ?");
      params.push(activo ? 1 : 0);
    }

    const where = condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";
    return db
      .prepare(
        `SELECT * FROM CONDICIONES_PRECIO ${where} ORDER BY condicion_precio_id ASC;`
      )
      .all(...params);
  }

  function listarPorProducto(productoId, { tipo_condicion, activo } = {}) {
    return listar({ producto_id: productoId, tipo_condicion, activo });
  }

  function consultarVigentes(productoId, fechaReferencia, { tipo_condicion } = {}) {
    if (typeof fechaReferencia !== "string" || !fechaReferencia.trim()) {
      throw new Error(
        "Debes proporcionar fechaReferencia explícita para consultar precios vigentes."
      );
    }

    const condiciones = [
      "producto_id = ?",
      "activo = 1",
      "vigente_desde <= ?",
      "(vigente_hasta IS NULL OR vigente_hasta >= ?)",
    ];
    const params = [productoId, fechaReferencia, fechaReferencia];

    if (tipo_condicion !== undefined) {
      condiciones.push("tipo_condicion = ?");
      params.push(tipo_condicion);
    }

    return db
      .prepare(
        `SELECT * FROM CONDICIONES_PRECIO
         WHERE ${condiciones.join(" AND ")}
         ORDER BY vigente_desde DESC, condicion_precio_id DESC;`
      )
      .all(...params);
  }

  function listarHistorialPorProducto(productoId, { tipo_condicion } = {}) {
    const condiciones = ["producto_id = ?"];
    const params = [productoId];

    if (tipo_condicion !== undefined) {
      condiciones.push("tipo_condicion = ?");
      params.push(tipo_condicion);
    }

    return db
      .prepare(
        `SELECT * FROM CONDICIONES_PRECIO
         WHERE ${condiciones.join(" AND ")}
         ORDER BY vigente_desde ASC, condicion_precio_id ASC;`
      )
      .all(...params);
  }

  function desactivar(condicionPrecioId) {
    const res = db
      .prepare(
        "UPDATE CONDICIONES_PRECIO SET activo = 0 WHERE condicion_precio_id = ?;"
      )
      .run(condicionPrecioId);

    if (res.changes === 0) {
      return null;
    }

    return buscarPorId(condicionPrecioId);
  }

  return {
    crear,
    buscarPorId,
    listar,
    listarPorProducto,
    consultarVigentes,
    listarHistorialPorProducto,
    desactivar,
  };
}
