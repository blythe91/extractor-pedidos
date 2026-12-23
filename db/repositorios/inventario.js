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

const CAMPOS_ALMACEN_ACTUALIZABLES = new Set(["nombre", "activo"]);
const CAMPOS_EXISTENCIA_ACTUALIZABLES = new Set([
  "existencia_fisica",
  "cantidad_reservada",
]);
const CAMPOS_COMPROMISO_ACTUALIZABLES = new Set([
  "cantidad_aprobada",
  "cantidad_reservada",
  "cantidad_pendiente_reposicion",
  "cantidad_despachada",
  "estado",
]);

/**
 * Repositorio de acceso a datos para ALMACENES, INVENTARIO,
 * COMPROMISOS_INVENTARIO y MOVIMIENTOS_INVENTARIO.
 */
export function crearRepositorioInventario(db) {
  validarConexion(db);

  // --- ALMACENES ---
  function buscarAlmacenPorId(almacenId) {
    return (
      db
        .prepare("SELECT * FROM ALMACENES WHERE almacen_id = ?;")
        .get(almacenId) ?? null
    );
  }

  function crearAlmacen({ nombre, activo = 1 }) {
    const res = db
      .prepare("INSERT INTO ALMACENES (nombre, activo) VALUES (?, ?);")
      .run(nombre, activo);

    return buscarAlmacenPorId(Number(res.lastInsertRowid));
  }

  function listarAlmacenes({ activo } = {}) {
    if (activo !== undefined) {
      return db
        .prepare(
          "SELECT * FROM ALMACENES WHERE activo = ? ORDER BY almacen_id ASC;"
        )
        .all(activo ? 1 : 0);
    }
    return db.prepare("SELECT * FROM ALMACENES ORDER BY almacen_id ASC;").all();
  }

  function actualizarAlmacen(almacenId, cambios) {
    const { asignaciones, valores } = construirActualizacion(
      cambios,
      CAMPOS_ALMACEN_ACTUALIZABLES
    );

    const res = db
      .prepare(
        `UPDATE ALMACENES SET ${asignaciones.join(", ")} WHERE almacen_id = ?;`
      )
      .run(...valores, almacenId);

    if (res.changes === 0) {
      return null;
    }

    return buscarAlmacenPorId(almacenId);
  }

  function desactivarAlmacen(almacenId) {
    return actualizarAlmacen(almacenId, { activo: 0 });
  }

  // --- INVENTARIO (existencias) ---
  function consultarPorProductoYAlmacen(productoId, almacenId) {
    return (
      db
        .prepare(
          `SELECT i.*,
                  (i.existencia_fisica - i.cantidad_reservada) AS disponible,
                  p.sku, p.nombre_comercial, p.unidad_inventario,
                  a.nombre AS almacen_nombre
           FROM INVENTARIO i
           INNER JOIN PRODUCTOS p ON p.producto_id = i.producto_id
           INNER JOIN ALMACENES a ON a.almacen_id = i.almacen_id
           WHERE i.producto_id = ? AND i.almacen_id = ?;`
        )
        .get(productoId, almacenId) ?? null
    );
  }

  function registrarExistencia({
    producto_id,
    almacen_id,
    existencia_fisica = 0,
    cantidad_reservada = 0,
  }) {
    db.prepare(
      `INSERT INTO INVENTARIO (
        producto_id, almacen_id, existencia_fisica, cantidad_reservada
      ) VALUES (?, ?, ?, ?);`
    ).run(producto_id, almacen_id, existencia_fisica, cantidad_reservada);

    return consultarPorProductoYAlmacen(producto_id, almacen_id);
  }

  function listarInventario({ producto_id, almacen_id } = {}) {
    const condiciones = [];
    const params = [];

    if (producto_id !== undefined) {
      condiciones.push("i.producto_id = ?");
      params.push(producto_id);
    }

    if (almacen_id !== undefined) {
      condiciones.push("i.almacen_id = ?");
      params.push(almacen_id);
    }

    const where = condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";
    return db
      .prepare(
        `SELECT i.*,
                (i.existencia_fisica - i.cantidad_reservada) AS disponible,
                p.sku, p.nombre_comercial, p.unidad_inventario,
                a.nombre AS almacen_nombre
         FROM INVENTARIO i
         INNER JOIN PRODUCTOS p ON p.producto_id = i.producto_id
         INNER JOIN ALMACENES a ON a.almacen_id = i.almacen_id
         ${where}
         ORDER BY i.producto_id ASC, i.almacen_id ASC;`
      )
      .all(...params);
  }

  function actualizarExistencia(productoId, almacenId, cambios) {
    const { asignaciones, valores } = construirActualizacion(
      cambios,
      CAMPOS_EXISTENCIA_ACTUALIZABLES
    );

    const res = db
      .prepare(
        `UPDATE INVENTARIO
         SET ${asignaciones.join(", ")}
         WHERE producto_id = ? AND almacen_id = ?;`
      )
      .run(...valores, productoId, almacenId);

    if (res.changes === 0) {
      return null;
    }

    return consultarPorProductoYAlmacen(productoId, almacenId);
  }

  // --- COMPROMISOS_INVENTARIO ---
  function buscarCompromisoPorId(compromisoId) {
    return (
      db
        .prepare("SELECT * FROM COMPROMISOS_INVENTARIO WHERE compromiso_id = ?;")
        .get(compromisoId) ?? null
    );
  }

  function buscarCompromisoPorDetalle(detalleId) {
    return (
      db
        .prepare("SELECT * FROM COMPROMISOS_INVENTARIO WHERE detalle_id = ?;")
        .get(detalleId) ?? null
    );
  }

  function registrarCompromiso({
    detalle_id,
    producto_id,
    almacen_id,
    cantidad_aprobada,
    cantidad_reservada = 0,
    cantidad_pendiente_reposicion = 0,
    cantidad_despachada = 0,
    estado = "ACTIVO",
  }) {
    const res = db
      .prepare(
        `INSERT INTO COMPROMISOS_INVENTARIO (
          detalle_id, producto_id, almacen_id, cantidad_aprobada,
          cantidad_reservada, cantidad_pendiente_reposicion,
          cantidad_despachada, estado
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`
      )
      .run(
        detalle_id,
        producto_id,
        almacen_id,
        cantidad_aprobada,
        cantidad_reservada,
        cantidad_pendiente_reposicion,
        cantidad_despachada,
        estado
      );

    return buscarCompromisoPorId(Number(res.lastInsertRowid));
  }

  function listarCompromisos({ producto_id, almacen_id, estado } = {}) {
    const condiciones = [];
    const params = [];

    if (producto_id !== undefined) {
      condiciones.push("producto_id = ?");
      params.push(producto_id);
    }

    if (almacen_id !== undefined) {
      condiciones.push("almacen_id = ?");
      params.push(almacen_id);
    }

    if (estado !== undefined) {
      condiciones.push("estado = ?");
      params.push(estado);
    }

    const where = condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";
    return db
      .prepare(
        `SELECT * FROM COMPROMISOS_INVENTARIO ${where} ORDER BY compromiso_id ASC;`
      )
      .all(...params);
  }

  function listarCompromisosPorPedido(pedidoId) {
    return db
      .prepare(
        `SELECT ci.*, dp.pedido_id, dp.cantidad_solicitada, dp.sku_snapshot
         FROM COMPROMISOS_INVENTARIO ci
         INNER JOIN DETALLE_PEDIDO dp ON dp.detalle_id = ci.detalle_id
         WHERE dp.pedido_id = ?
         ORDER BY ci.compromiso_id ASC;`
      )
      .all(pedidoId);
  }

  function actualizarCompromiso(compromisoId, cambios) {
    const { asignaciones, valores } = construirActualizacion(
      cambios,
      CAMPOS_COMPROMISO_ACTUALIZABLES
    );

    const res = db
      .prepare(
        `UPDATE COMPROMISOS_INVENTARIO SET ${asignaciones.join(", ")} WHERE compromiso_id = ?;`
      )
      .run(...valores, compromisoId);

    if (res.changes === 0) {
      return null;
    }

    return buscarCompromisoPorId(compromisoId);
  }

  // --- MOVIMIENTOS_INVENTARIO (append-only) ---
  function buscarMovimientoPorId(movimientoId) {
    return (
      db
        .prepare("SELECT * FROM MOVIMIENTOS_INVENTARIO WHERE movimiento_id = ?;")
        .get(movimientoId) ?? null
    );
  }

  function registrarMovimiento({
    producto_id,
    almacen_id,
    pedido_id = null,
    compromiso_id = null,
    tipo_movimiento,
    cantidad,
    fisico_anterior,
    fisico_resultante,
    reservado_anterior,
    reservado_resultante,
    nota = null,
    usuario_id,
    fecha_hora,
  }) {
    const res = db
      .prepare(
        `INSERT INTO MOVIMIENTOS_INVENTARIO (
          producto_id, almacen_id, pedido_id, compromiso_id, tipo_movimiento,
          cantidad, fisico_anterior, fisico_resultante, reservado_anterior,
          reservado_resultante, nota, usuario_id, fecha_hora
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`
      )
      .run(
        producto_id,
        almacen_id,
        pedido_id ?? null,
        compromiso_id ?? null,
        tipo_movimiento,
        cantidad,
        fisico_anterior,
        fisico_resultante,
        reservado_anterior,
        reservado_resultante,
        nota ?? null,
        usuario_id,
        fecha_hora
      );

    return buscarMovimientoPorId(Number(res.lastInsertRowid));
  }

  function listarMovimientos({
    producto_id,
    almacen_id,
    pedido_id,
    tipo_movimiento,
  } = {}) {
    const condiciones = [];
    const params = [];

    if (producto_id !== undefined) {
      condiciones.push("producto_id = ?");
      params.push(producto_id);
    }

    if (almacen_id !== undefined) {
      condiciones.push("almacen_id = ?");
      params.push(almacen_id);
    }

    if (pedido_id !== undefined) {
      condiciones.push("pedido_id = ?");
      params.push(pedido_id);
    }

    if (tipo_movimiento !== undefined) {
      condiciones.push("tipo_movimiento = ?");
      params.push(tipo_movimiento);
    }

    const where = condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";
    return db
      .prepare(
        `SELECT * FROM MOVIMIENTOS_INVENTARIO ${where} ORDER BY movimiento_id ASC;`
      )
      .all(...params);
  }

  function listarMovimientosPorProducto(productoId) {
    return listarMovimientos({ producto_id: productoId });
  }

  function listarMovimientosPorAlmacen(almacenId) {
    return listarMovimientos({ almacen_id: almacenId });
  }

  function listarMovimientosPorPedido(pedidoId) {
    return listarMovimientos({ pedido_id: pedidoId });
  }

  return {
    crearAlmacen,
    buscarAlmacenPorId,
    listarAlmacenes,
    actualizarAlmacen,
    desactivarAlmacen,
    registrarExistencia,
    consultarPorProductoYAlmacen,
    listarInventario,
    actualizarExistencia,
    registrarCompromiso,
    buscarCompromisoPorId,
    buscarCompromisoPorDetalle,
    listarCompromisos,
    listarCompromisosPorPedido,
    actualizarCompromiso,
    registrarMovimiento,
    buscarMovimientoPorId,
    listarMovimientos,
    listarMovimientosPorProducto,
    listarMovimientosPorAlmacen,
    listarMovimientosPorPedido,
  };
}
