function validarConexion(db) {
  if (!db || typeof db.prepare !== "function") {
    throw new TypeError("Se requiere una instancia válida de DatabaseSync.");
  }
}

/**
 * Repositorio de acceso a datos para la tabla SESIONES.
 * Almacena únicamente hashes SHA-256 de tokens, nunca tokens en claro.
 */
export function crearRepositorioSesiones(db) {
  validarConexion(db);

  function buscarPorId(sesionId) {
    return (
      db
        .prepare("SELECT * FROM SESIONES WHERE sesion_id = ?;")
        .get(sesionId) ?? null
    );
  }

  function crear({
    token_hash,
    usuario_id,
    creada_en,
    expira_en,
    ultima_actividad_en = creada_en,
  }) {
    const res = db
      .prepare(
        `INSERT INTO SESIONES (
          token_hash, usuario_id, creada_en, expira_en, ultima_actividad_en
        ) VALUES (?, ?, ?, ?, ?);`
      )
      .run(token_hash, usuario_id, creada_en, expira_en, ultima_actividad_en);

    return buscarPorId(Number(res.lastInsertRowid));
  }

  function buscarActivaConUsuarioPorTokenHash(tokenHash, ahoraIso) {
    return (
      db
        .prepare(
          `SELECT
            s.sesion_id,
            s.usuario_id,
            s.creada_en,
            s.expira_en,
            s.ultima_actividad_en,
            s.revocada_en,
            u.nombre AS usuario_nombre,
            u.username AS usuario_username,
            u.rol AS usuario_rol,
            u.activo AS usuario_activo,
            u.promotor_id AS usuario_promotor_id,
            p.codigo_promotor AS promotor_codigo,
            p.activo AS promotor_activo
           FROM SESIONES s
           INNER JOIN USUARIOS u ON u.usuario_id = s.usuario_id
           LEFT JOIN PROMOTORES p ON p.promotor_id = u.promotor_id
           WHERE s.token_hash = ?
             AND s.revocada_en IS NULL
             AND s.expira_en > ?
             AND u.activo = 1;`
        )
        .get(tokenHash, ahoraIso) ?? null
    );
  }

  function actualizarUltimaActividad(sesionId, ahoraIso) {
    const res = db
      .prepare(
        "UPDATE SESIONES SET ultima_actividad_en = ? WHERE sesion_id = ? AND revocada_en IS NULL;"
      )
      .run(ahoraIso, sesionId);
    return res.changes > 0;
  }

  function revocarPorId(sesionId, motivo = "REVOCACION_ADMINISTRATIVA", ahoraIso = new Date().toISOString()) {
    const res = db
      .prepare(
        `UPDATE SESIONES
         SET revocada_en = ?, motivo_revocacion = ?
         WHERE sesion_id = ? AND revocada_en IS NULL;`
      )
      .run(ahoraIso, motivo, sesionId);
    return res.changes > 0;
  }

  function revocarPorTokenHash(tokenHash, motivo = "LOGOUT", ahoraIso = new Date().toISOString()) {
    const res = db
      .prepare(
        `UPDATE SESIONES
         SET revocada_en = ?, motivo_revocacion = ?
         WHERE token_hash = ? AND revocada_en IS NULL;`
      )
      .run(ahoraIso, motivo, tokenHash);
    return res.changes > 0;
  }

  function revocarPorUsuario(usuarioId, motivo = "REVOCACION_USUARIO", ahoraIso = new Date().toISOString()) {
    const res = db
      .prepare(
        `UPDATE SESIONES
         SET revocada_en = ?, motivo_revocacion = ?
         WHERE usuario_id = ? AND revocada_en IS NULL;`
      )
      .run(ahoraIso, motivo, usuarioId);
    return res.changes;
  }

  function listar({ usuario_id, soloActivas = false, ahoraIso = new Date().toISOString() } = {}) {
    const condiciones = [];
    const params = [];

    if (usuario_id !== undefined) {
      condiciones.push("s.usuario_id = ?");
      params.push(usuario_id);
    }

    if (soloActivas) {
      condiciones.push("s.revocada_en IS NULL");
      condiciones.push("s.expira_en > ?");
      params.push(ahoraIso);
    }

    const where =
      condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";

    return db
      .prepare(
        `SELECT
          s.sesion_id,
          s.usuario_id,
          s.creada_en,
          s.expira_en,
          s.ultima_actividad_en,
          s.revocada_en,
          s.motivo_revocacion,
          u.nombre AS usuario_nombre,
          u.username AS usuario_username,
          u.rol AS usuario_rol
         FROM SESIONES s
         INNER JOIN USUARIOS u ON u.usuario_id = s.usuario_id
         ${where}
         ORDER BY s.sesion_id DESC;`
      )
      .all(...params);
  }

  return {
    crear,
    buscarPorId,
    buscarActivaConUsuarioPorTokenHash,
    actualizarUltimaActividad,
    revocarPorId,
    revocarPorTokenHash,
    revocarPorUsuario,
    listar,
  };
}
