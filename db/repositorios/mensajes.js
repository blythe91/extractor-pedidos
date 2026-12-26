function validarConexion(db) {
  if (!db || typeof db.prepare !== "function") {
    throw new TypeError("Se requiere una instancia válida de DatabaseSync.");
  }
}

/**
 * Repositorio de acceso a datos para MENSAJES_RECIBIDOS y EXTRACCIONES.
 */
export function crearRepositorioMensajes(db) {
  validarConexion(db);

  function buscarMensajePorId(mensajeId) {
    return (
      db
        .prepare(
          `SELECT m.*, p.codigo_promotor
           FROM MENSAJES_RECIBIDOS m
           INNER JOIN PROMOTORES p ON p.promotor_id = m.promotor_id
           WHERE m.mensaje_id = ?;`
        )
        .get(mensajeId) ?? null
    );
  }

  function crearMensaje({
    canal,
    promotor_id,
    cuenta_externa_id = null,
    recibido_por_usuario_id = null,
    texto_original,
    referencia_temporal,
    recibido_en = new Date().toISOString(),
  }) {
    const res = db
      .prepare(
        `INSERT INTO MENSAJES_RECIBIDOS (
          canal, promotor_id, cuenta_externa_id, recibido_por_usuario_id,
          texto_original, referencia_temporal, recibido_en
        ) VALUES (?, ?, ?, ?, ?, ?, ?);`
      )
      .run(
        canal,
        promotor_id,
        cuenta_externa_id,
        recibido_por_usuario_id,
        texto_original,
        referencia_temporal,
        recibido_en
      );

    return buscarMensajePorId(Number(res.lastInsertRowid));
  }

  function listarMensajes({ promotor_id, canal } = {}) {
    const condiciones = [];
    const params = [];

    if (promotor_id !== undefined) {
      condiciones.push("m.promotor_id = ?");
      params.push(promotor_id);
    }
    if (canal !== undefined) {
      condiciones.push("m.canal = ?");
      params.push(canal);
    }

    const where =
      condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";

    return db
      .prepare(
        `SELECT m.*, p.codigo_promotor
         FROM MENSAJES_RECIBIDOS m
         INNER JOIN PROMOTORES p ON p.promotor_id = m.promotor_id
         ${where}
         ORDER BY m.mensaje_id DESC;`
      )
      .all(...params);
  }

  function buscarExtraccionPorId(extraccionId) {
    return (
      db
        .prepare("SELECT * FROM EXTRACCIONES WHERE extraccion_id = ?;")
        .get(extraccionId) ?? null
    );
  }

  function crearExtraccion({
    mensaje_id,
    estado,
    modelo_ia,
    resultado_json = null,
    error_codigo = null,
    solicitada_por_usuario_id = null,
    creada_en = new Date().toISOString(),
  }) {
    const res = db
      .prepare(
        `INSERT INTO EXTRACCIONES (
          mensaje_id, estado, modelo_ia, resultado_json, error_codigo,
          solicitada_por_usuario_id, creada_en
        ) VALUES (?, ?, ?, ?, ?, ?, ?);`
      )
      .run(
        mensaje_id,
        estado,
        modelo_ia,
        resultado_json,
        error_codigo,
        solicitada_por_usuario_id,
        creada_en
      );

    return buscarExtraccionPorId(Number(res.lastInsertRowid));
  }

  function listarExtracciones({ mensaje_id, promotor_id } = {}) {
    const condiciones = [];
    const params = [];

    if (mensaje_id !== undefined) {
      condiciones.push("e.mensaje_id = ?");
      params.push(mensaje_id);
    }
    if (promotor_id !== undefined) {
      condiciones.push("m.promotor_id = ?");
      params.push(promotor_id);
    }

    const where =
      condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";

    return db
      .prepare(
        `SELECT e.*, m.promotor_id, p.codigo_promotor
         FROM EXTRACCIONES e
         INNER JOIN MENSAJES_RECIBIDOS m ON m.mensaje_id = e.mensaje_id
         INNER JOIN PROMOTORES p ON p.promotor_id = m.promotor_id
         ${where}
         ORDER BY e.extraccion_id ASC;`
      )
      .all(...params);
  }

  function seleccionarExtraccionVigente({
    mensaje_id,
    extraccion_seleccionada_id,
    seleccionada_por_usuario_id,
    fecha_seleccion = new Date().toISOString(),
  }) {
    const res = db
      .prepare(
        `UPDATE MENSAJES_RECIBIDOS
         SET extraccion_seleccionada_id = ?,
             seleccionada_por_usuario_id = ?,
             fecha_seleccion = ?
         WHERE mensaje_id = ?;`
      )
      .run(
        extraccion_seleccionada_id,
        seleccionada_por_usuario_id,
        fecha_seleccion,
        mensaje_id
      );

    if (res.changes === 0) {
      return null;
    }

    return buscarMensajePorId(mensaje_id);
  }

  function listarMensajesPaginado({
    promotor_id,
    canal,
    busqueda,
    estado_extraccion,
    limite = 20,
    offset = 0,
  } = {}) {
    const condiciones = [];
    const params = [];

    if (promotor_id !== undefined) {
      condiciones.push("m.promotor_id = ?");
      params.push(promotor_id);
    }
    if (canal !== undefined) {
      condiciones.push("m.canal = ?");
      params.push(canal);
    }
    if (busqueda !== undefined && String(busqueda).trim() !== "") {
      condiciones.push(
        "(m.texto_original LIKE ? OR p.codigo_promotor LIKE ? OR p.nombre LIKE ?)"
      );
      const patron = `%${String(busqueda).trim()}%`;
      params.push(patron, patron, patron);
    }
    if (estado_extraccion !== undefined) {
      if (estado_extraccion === "SIN_SELECCION") {
        condiciones.push("m.extraccion_seleccionada_id IS NULL");
      } else {
        condiciones.push(
          `EXISTS (
            SELECT 1 FROM EXTRACCIONES ex
            WHERE ex.mensaje_id = m.mensaje_id AND ex.estado = ?
          )`
        );
        params.push(estado_extraccion);
      }
    }

    const where =
      condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";

    const totalFila = db
      .prepare(
        `SELECT COUNT(*) AS total
         FROM MENSAJES_RECIBIDOS m
         INNER JOIN PROMOTORES p ON p.promotor_id = m.promotor_id
         ${where};`
      )
      .get(...params);

    const items = db
      .prepare(
        `SELECT m.*,
                p.codigo_promotor,
                p.nombre AS promotor_nombre,
                es.estado AS extraccion_vigente_estado,
                (SELECT COUNT(*) FROM EXTRACCIONES e WHERE e.mensaje_id = m.mensaje_id) AS total_extracciones,
                (SELECT e2.estado FROM EXTRACCIONES e2 WHERE e2.mensaje_id = m.mensaje_id ORDER BY e2.extraccion_id DESC LIMIT 1) AS ultima_extraccion_estado
         FROM MENSAJES_RECIBIDOS m
         INNER JOIN PROMOTORES p ON p.promotor_id = m.promotor_id
         LEFT JOIN EXTRACCIONES es ON es.extraccion_id = m.extraccion_seleccionada_id
         ${where}
         ORDER BY m.mensaje_id DESC
         LIMIT ? OFFSET ?;`
      )
      .all(...params, limite, offset);

    return {
      items,
      total: Number(totalFila?.total ?? 0),
    };
  }

  return {
    crearMensaje,
    buscarMensajePorId,
    listarMensajes,
    listarMensajesPaginado,
    crearExtraccion,
    buscarExtraccionPorId,
    listarExtracciones,
    seleccionarExtraccionVigente,
  };
}
