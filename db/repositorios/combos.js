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

const CAMPOS_COMBO_ACTUALIZABLES = new Set([
  "nombre_combo",
  "precio_combo_cop",
  "vigente_desde",
  "vigente_hasta",
  "activo",
]);

const CAMPOS_COMPONENTE_ACTUALIZABLES = new Set([
  "producto_propio_id",
  "cantidad_minima",
]);

/**
 * Repositorio de acceso a datos para REGLAS_COMBO y DETALLE_COMBO.
 */
export function crearRepositorioCombos(db) {
  validarConexion(db);

  function buscarPorId(reglaComboId) {
    return (
      db
        .prepare("SELECT * FROM REGLAS_COMBO WHERE regla_combo_id = ?;")
        .get(reglaComboId) ?? null
    );
  }

  function crear({
    producto_aliado_id,
    nombre_combo,
    precio_combo_cop,
    vigente_desde,
    vigente_hasta = null,
    activo = 1,
  }) {
    const res = db
      .prepare(
        `INSERT INTO REGLAS_COMBO (
          producto_aliado_id, nombre_combo, precio_combo_cop,
          vigente_desde, vigente_hasta, activo
        ) VALUES (?, ?, ?, ?, ?, ?);`
      )
      .run(
        producto_aliado_id,
        nombre_combo,
        precio_combo_cop,
        vigente_desde,
        vigente_hasta ?? null,
        activo
      );

    return buscarPorId(Number(res.lastInsertRowid));
  }

  function listar({ producto_aliado_id, activo } = {}) {
    const condiciones = [];
    const params = [];

    if (producto_aliado_id !== undefined) {
      condiciones.push("producto_aliado_id = ?");
      params.push(producto_aliado_id);
    }

    if (activo !== undefined) {
      condiciones.push("activo = ?");
      params.push(activo ? 1 : 0);
    }

    const where = condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";
    return db
      .prepare(`SELECT * FROM REGLAS_COMBO ${where} ORDER BY regla_combo_id ASC;`)
      .all(...params);
  }

  function listarPorProductoAliado(productoAliadoId, { activo } = {}) {
    return listar({ producto_aliado_id: productoAliadoId, activo });
  }

  function actualizar(reglaComboId, cambios) {
    const { asignaciones, valores } = construirActualizacion(
      cambios,
      CAMPOS_COMBO_ACTUALIZABLES
    );

    const res = db
      .prepare(
        `UPDATE REGLAS_COMBO SET ${asignaciones.join(", ")} WHERE regla_combo_id = ?;`
      )
      .run(...valores, reglaComboId);

    if (res.changes === 0) {
      return null;
    }

    return buscarPorId(reglaComboId);
  }

  function desactivar(reglaComboId) {
    return actualizar(reglaComboId, { activo: 0 });
  }

  function buscarComponentePorId(detalleComboId) {
    return (
      db
        .prepare("SELECT * FROM DETALLE_COMBO WHERE detalle_combo_id = ?;")
        .get(detalleComboId) ?? null
    );
  }

  function agregarComponente({
    regla_combo_id,
    producto_propio_id,
    cantidad_minima,
  }) {
    const res = db
      .prepare(
        `INSERT INTO DETALLE_COMBO (
          regla_combo_id, producto_propio_id, cantidad_minima
        ) VALUES (?, ?, ?);`
      )
      .run(regla_combo_id, producto_propio_id, cantidad_minima);

    return buscarComponentePorId(Number(res.lastInsertRowid));
  }

  function listarComponentes(reglaComboId) {
    return db
      .prepare(
        `SELECT dc.*, p.sku, p.nombre_comercial, p.tipo_producto, p.unidad_inventario
         FROM DETALLE_COMBO dc
         INNER JOIN PRODUCTOS p ON p.producto_id = dc.producto_propio_id
         WHERE dc.regla_combo_id = ?
         ORDER BY dc.detalle_combo_id ASC;`
      )
      .all(reglaComboId);
  }

  function actualizarComponente(detalleComboId, cambios) {
    const { asignaciones, valores } = construirActualizacion(
      cambios,
      CAMPOS_COMPONENTE_ACTUALIZABLES
    );

    const res = db
      .prepare(
        `UPDATE DETALLE_COMBO SET ${asignaciones.join(", ")} WHERE detalle_combo_id = ?;`
      )
      .run(...valores, detalleComboId);

    if (res.changes === 0) {
      return null;
    }

    return buscarComponentePorId(detalleComboId);
  }

  function listarCombosPorProductoPropio(productoPropioId, { activo } = {}) {
    const condiciones = ["dc.producto_propio_id = ?"];
    const params = [productoPropioId];

    if (activo !== undefined) {
      condiciones.push("rc.activo = ?");
      params.push(activo ? 1 : 0);
    }

    return db
      .prepare(
        `SELECT rc.*, dc.detalle_combo_id, dc.cantidad_minima,
                p.sku AS aliado_sku, p.nombre_comercial AS aliado_nombre
         FROM DETALLE_COMBO dc
         INNER JOIN REGLAS_COMBO rc ON rc.regla_combo_id = dc.regla_combo_id
         INNER JOIN PRODUCTOS p ON p.producto_id = rc.producto_aliado_id
         WHERE ${condiciones.join(" AND ")}
         ORDER BY rc.regla_combo_id ASC;`
      )
      .all(...params);
  }

  return {
    crear,
    buscarPorId,
    listar,
    listarPorProductoAliado,
    actualizar,
    desactivar,
    buscarComponentePorId,
    agregarComponente,
    listarComponentes,
    actualizarComponente,
    listarCombosPorProductoPropio,
  };
}
