function validarConexion(db) {
  if (!db || typeof db.prepare !== "function") {
    throw new TypeError("Se requiere una instancia válida de DatabaseSync.");
  }
}

/**
 * Repositorio de acceso a datos para la tabla CUENTAS_EXTERNAS_PROMOTOR.
 */
export function crearRepositorioCuentasExternas(db) {
  validarConexion(db);

  function buscarPorId(cuentaExternaId) {
    return (
      db
        .prepare(
          `SELECT c.*, p.codigo_promotor, p.nombre AS promotor_nombre, p.activo AS promotor_activo
           FROM CUENTAS_EXTERNAS_PROMOTOR c
           INNER JOIN PROMOTORES p ON p.promotor_id = c.promotor_id
           WHERE c.cuenta_externa_id = ?;`
        )
        .get(cuentaExternaId) ?? null
    );
  }

  function buscarPorCanalEIdentificador(canal, identificadorExterno) {
    return (
      db
        .prepare(
          `SELECT c.*, p.codigo_promotor, p.nombre AS promotor_nombre, p.activo AS promotor_activo
           FROM CUENTAS_EXTERNAS_PROMOTOR c
           INNER JOIN PROMOTORES p ON p.promotor_id = c.promotor_id
           WHERE c.canal = ? AND c.identificador_externo = ?;`
        )
        .get(canal, identificadorExterno) ?? null
    );
  }

  function crear({
    promotor_id,
    canal,
    identificador_externo,
    estado = "ACTIVA",
    ultima_validacion_en = null,
    proxima_revalidacion_en = null,
    vinculada_por_usuario_id = null,
    creada_en = new Date().toISOString(),
  }) {
    const res = db
      .prepare(
        `INSERT INTO CUENTAS_EXTERNAS_PROMOTOR (
          promotor_id, canal, identificador_externo, estado,
          ultima_validacion_en, proxima_revalidacion_en,
          vinculada_por_usuario_id, creada_en
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`
      )
      .run(
        promotor_id,
        canal,
        identificador_externo,
        estado,
        ultima_validacion_en,
        proxima_revalidacion_en,
        vinculada_por_usuario_id,
        creada_en
      );

    return buscarPorId(Number(res.lastInsertRowid));
  }

  function actualizarEstadoYValidacion(
    cuentaExternaId,
    { estado, ultima_validacion_en, proxima_revalidacion_en, promotor_id }
  ) {
    const asignaciones = [];
    const params = [];

    if (estado !== undefined) {
      asignaciones.push("estado = ?");
      params.push(estado);
    }
    if (ultima_validacion_en !== undefined) {
      asignaciones.push("ultima_validacion_en = ?");
      params.push(ultima_validacion_en);
    }
    if (proxima_revalidacion_en !== undefined) {
      asignaciones.push("proxima_revalidacion_en = ?");
      params.push(proxima_revalidacion_en);
    }
    if (promotor_id !== undefined) {
      asignaciones.push("promotor_id = ?");
      params.push(promotor_id);
    }

    if (asignaciones.length === 0) {
      throw new Error("Debe indicar al menos un campo para actualizar.");
    }

    const res = db
      .prepare(
        `UPDATE CUENTAS_EXTERNAS_PROMOTOR
         SET ${asignaciones.join(", ")}
         WHERE cuenta_externa_id = ?;`
      )
      .run(...params, cuentaExternaId);

    if (res.changes === 0) {
      return null;
    }

    return buscarPorId(cuentaExternaId);
  }

  function listar({ promotor_id, canal, estado } = {}) {
    const condiciones = [];
    const params = [];

    if (promotor_id !== undefined) {
      condiciones.push("c.promotor_id = ?");
      params.push(promotor_id);
    }
    if (canal !== undefined) {
      condiciones.push("c.canal = ?");
      params.push(canal);
    }
    if (estado !== undefined) {
      condiciones.push("c.estado = ?");
      params.push(estado);
    }

    const where =
      condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";

    return db
      .prepare(
        `SELECT c.*, p.codigo_promotor, p.nombre AS promotor_nombre, p.activo AS promotor_activo
         FROM CUENTAS_EXTERNAS_PROMOTOR c
         INNER JOIN PROMOTORES p ON p.promotor_id = c.promotor_id
         ${where}
         ORDER BY c.cuenta_externa_id ASC;`
      )
      .all(...params);
  }

  return {
    crear,
    buscarPorId,
    buscarPorCanalEIdentificador,
    actualizarEstadoYValidacion,
    listar,
  };
}
