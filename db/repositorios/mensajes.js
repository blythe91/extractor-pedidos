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

  return {
    crearMensaje,
    buscarMensajePorId,
    listarMensajes,
    crearExtraccion,
    buscarExtraccionPorId,
    listarExtracciones,
    seleccionarExtraccionVigente,
  };
}
