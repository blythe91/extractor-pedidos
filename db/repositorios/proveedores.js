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
  "identificacion",
  "telefono",
  "direccion",
  "notas",
  "activo",
]);

/**
 * Repositorio de acceso a datos para PROVEEDORES y PRODUCTO_PROVEEDOR.
 */
export function crearRepositorioProveedores(db) {
  validarConexion(db);

  function buscarPorId(proveedorId) {
    return (
      db
        .prepare("SELECT * FROM PROVEEDORES WHERE proveedor_id = ?;")
        .get(proveedorId) ?? null
    );
  }

  function crear({
    nombre,
    identificacion = null,
    telefono = null,
    direccion = null,
    notas = null,
    activo = 1,
  }) {
    const res = db
      .prepare(
        `INSERT INTO PROVEEDORES (
          nombre, identificacion, telefono, direccion, notas, activo
        ) VALUES (?, ?, ?, ?, ?, ?);`
      )
      .run(
        nombre,
        identificacion ?? null,
        telefono ?? null,
        direccion ?? null,
        notas ?? null,
        activo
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
      condiciones.push("(nombre LIKE ? OR identificacion LIKE ?)");
      const patron = `%${String(busqueda).trim()}%`;
      params.push(patron, patron);
    }

    const where = condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";
    return db
      .prepare(`SELECT * FROM PROVEEDORES ${where} ORDER BY proveedor_id ASC;`)
      .all(...params);
  }

  function actualizar(proveedorId, cambios) {
    const { asignaciones, valores } = construirActualizacion(
      cambios,
      CAMPOS_ACTUALIZABLES
    );

    const res = db
      .prepare(
        `UPDATE PROVEEDORES SET ${asignaciones.join(", ")} WHERE proveedor_id = ?;`
      )
      .run(...valores, proveedorId);

    if (res.changes === 0) {
      return null;
    }

    return buscarPorId(proveedorId);
  }

  function desactivar(proveedorId) {
    return actualizar(proveedorId, { activo: 0 });
  }

  function buscarAsignacionPorId(productoProveedorId) {
    return (
      db
        .prepare(
          "SELECT * FROM PRODUCTO_PROVEEDOR WHERE producto_proveedor_id = ?;"
        )
        .get(productoProveedorId) ?? null
    );
  }

  function asignarAProducto({
    producto_id,
    proveedor_id,
    fecha_inicio,
    fecha_fin = null,
    estado = "ACTIVA",
  }) {
    const res = db
      .prepare(
        `INSERT INTO PRODUCTO_PROVEEDOR (
          producto_id, proveedor_id, fecha_inicio, fecha_fin, estado
        ) VALUES (?, ?, ?, ?, ?);`
      )
      .run(producto_id, proveedor_id, fecha_inicio, fecha_fin ?? null, estado);

    return buscarAsignacionPorId(Number(res.lastInsertRowid));
  }

  function finalizarAsignacion(productoProveedorId, { fecha_fin }) {
    const res = db
      .prepare(
        `UPDATE PRODUCTO_PROVEEDOR
         SET estado = 'FINALIZADA', fecha_fin = ?
         WHERE producto_proveedor_id = ?;`
      )
      .run(fecha_fin, productoProveedorId);

    if (res.changes === 0) {
      return null;
    }

    return buscarAsignacionPorId(productoProveedorId);
  }

  function obtenerProveedorActual(productoId) {
    return (
      db
        .prepare(
          `SELECT pp.*, pr.nombre AS proveedor_nombre, pr.identificacion, pr.telefono, pr.activo AS proveedor_activo
           FROM PRODUCTO_PROVEEDOR pp
           INNER JOIN PROVEEDORES pr ON pr.proveedor_id = pp.proveedor_id
           WHERE pp.producto_id = ? AND pp.estado = 'ACTIVA';`
        )
        .get(productoId) ?? null
    );
  }

  function listarHistorialPorProducto(productoId) {
    return db
      .prepare(
        `SELECT pp.*, pr.nombre AS proveedor_nombre
         FROM PRODUCTO_PROVEEDOR pp
         INNER JOIN PROVEEDORES pr ON pr.proveedor_id = pp.proveedor_id
         WHERE pp.producto_id = ?
         ORDER BY pp.fecha_inicio ASC, pp.producto_proveedor_id ASC;`
      )
      .all(productoId);
  }

  function listarProductosPorProveedor(proveedorId, { estado } = {}) {
    const condiciones = ["pp.proveedor_id = ?"];
    const params = [proveedorId];

    if (estado !== undefined) {
      condiciones.push("pp.estado = ?");
      params.push(estado);
    }

    return db
      .prepare(
        `SELECT p.*, pp.producto_proveedor_id, pp.fecha_inicio, pp.fecha_fin, pp.estado AS estado_asignacion
         FROM PRODUCTO_PROVEEDOR pp
         INNER JOIN PRODUCTOS p ON p.producto_id = pp.producto_id
         WHERE ${condiciones.join(" AND ")}
         ORDER BY p.producto_id ASC, pp.producto_proveedor_id ASC;`
      )
      .all(...params);
  }

  function listarAsignacionesActivas() {
    return db
      .prepare(
        `SELECT pp.*, p.sku, p.nombre_comercial, pr.nombre AS proveedor_nombre
         FROM PRODUCTO_PROVEEDOR pp
         INNER JOIN PRODUCTOS p ON p.producto_id = pp.producto_id
         INNER JOIN PROVEEDORES pr ON pr.proveedor_id = pp.proveedor_id
         WHERE pp.estado = 'ACTIVA'
         ORDER BY pp.producto_proveedor_id ASC;`
      )
      .all();
  }

  return {
    crear,
    buscarPorId,
    listar,
    actualizar,
    desactivar,
    buscarAsignacionPorId,
    asignarAProducto,
    finalizarAsignacion,
    obtenerProveedorActual,
    listarHistorialPorProducto,
    listarProductosPorProveedor,
    listarAsignacionesActivas,
  };
}
