function validarConexion(db) {
  if (!db || typeof db.prepare !== "function") {
    throw new TypeError("Se requiere una instancia válida de DatabaseSync.");
  }
}

/**
 * Repositorio síncrono de acceso a datos para SOLICITUDES_IDEMPOTENTES.
 */
export function crearRepositorioIdempotencia(db) {
  validarConexion(db);

  function buscarPorId(solicitudId) {
    return (
      db
        .prepare("SELECT * FROM SOLICITUDES_IDEMPOTENTES WHERE solicitud_id = ?;")
        .get(solicitudId) ?? null
    );
  }

  function buscarPorClave({ usuario_id, ruta, clave_idempotencia }) {
    return (
      db
        .prepare(
          `SELECT *
           FROM SOLICITUDES_IDEMPOTENTES
           WHERE usuario_id = ? AND ruta = ? AND clave_idempotencia = ?;`
        )
        .get(usuario_id, ruta, clave_idempotencia) ?? null
    );
  }

  function crearEnProceso({
    usuario_id,
    ruta,
    clave_idempotencia,
    huella_sha256,
    generacion = 1,
    propietario_token,
    mensaje_id,
    concesion_iniciada_en,
    bloqueado_hasta,
    creada_en,
    actualizada_en = creada_en,
  }) {
    const res = db
      .prepare(
        `INSERT INTO SOLICITUDES_IDEMPOTENTES (
          usuario_id, ruta, clave_idempotencia, huella_sha256,
          estado, generacion, propietario_token, mensaje_id,
          extraccion_id, codigo_http, concesion_iniciada_en,
          bloqueado_hasta, creada_en, actualizada_en, expira_en
        ) VALUES (?, ?, ?, ?, 'EN_PROCESO', ?, ?, ?, NULL, NULL, ?, ?, ?, ?, NULL);`
      )
      .run(
        usuario_id,
        ruta,
        clave_idempotencia,
        huella_sha256,
        generacion,
        propietario_token,
        mensaje_id,
        concesion_iniciada_en,
        bloqueado_hasta,
        creada_en,
        actualizada_en
      );

    return buscarPorId(Number(res.lastInsertRowid));
  }

  function reclamarRecuperacion({
    solicitud_id,
    generacion_esperada,
    propietario_token,
    concesion_iniciada_en,
    bloqueado_hasta,
    actualizada_en,
  }) {
    const res = db
      .prepare(
        `UPDATE SOLICITUDES_IDEMPOTENTES
         SET generacion = generacion + 1,
             propietario_token = ?,
             concesion_iniciada_en = ?,
             bloqueado_hasta = ?,
             actualizada_en = ?
         WHERE solicitud_id = ?
           AND estado = 'EN_PROCESO'
           AND generacion = ?;`
      )
      .run(
        propietario_token,
        concesion_iniciada_en,
        bloqueado_hasta,
        actualizada_en,
        solicitud_id,
        generacion_esperada
      );

    if (res.changes !== 1) {
      return null;
    }

    return buscarPorId(solicitud_id);
  }

  function renovarConcesion({
    solicitud_id,
    generacion,
    propietario_token,
    bloqueado_hasta,
    actualizada_en,
  }) {
    const res = db
      .prepare(
        `UPDATE SOLICITUDES_IDEMPOTENTES
         SET bloqueado_hasta = ?,
             actualizada_en = ?
         WHERE solicitud_id = ?
           AND estado = 'EN_PROCESO'
           AND generacion = ?
           AND propietario_token = ?;`
      )
      .run(
        bloqueado_hasta,
        actualizada_en,
        solicitud_id,
        generacion,
        propietario_token
      );

    return res.changes === 1;
  }

  function completarConFencing({
    solicitud_id,
    generacion,
    propietario_token,
    extraccion_id,
    codigo_http = 201,
    actualizada_en,
    expira_en,
  }) {
    const res = db
      .prepare(
        `UPDATE SOLICITUDES_IDEMPOTENTES
         SET estado = 'COMPLETADA',
             extraccion_id = ?,
             codigo_http = ?,
             propietario_token = NULL,
             bloqueado_hasta = NULL,
             actualizada_en = ?,
             expira_en = ?
         WHERE solicitud_id = ?
           AND estado = 'EN_PROCESO'
           AND generacion = ?
           AND propietario_token = ?;`
      )
      .run(
        extraccion_id,
        codigo_http,
        actualizada_en,
        expira_en,
        solicitud_id,
        generacion,
        propietario_token
      );

    return res.changes === 1;
  }

  function eliminarExpiradaPorClave({
    usuario_id,
    ruta,
    clave_idempotencia,
    ahoraIso,
  }) {
    const res = db
      .prepare(
        `DELETE FROM SOLICITUDES_IDEMPOTENTES
         WHERE usuario_id = ?
           AND ruta = ?
           AND clave_idempotencia = ?
           AND estado = 'COMPLETADA'
           AND expira_en IS NOT NULL
           AND expira_en <= ?;`
      )
      .run(usuario_id, ruta, clave_idempotencia, ahoraIso);

    return res.changes;
  }

  function eliminarExpiradas(ahoraIso) {
    const res = db
      .prepare(
        `DELETE FROM SOLICITUDES_IDEMPOTENTES
         WHERE estado = 'COMPLETADA'
           AND expira_en IS NOT NULL
           AND expira_en <= ?;`
      )
      .run(ahoraIso);

    return res.changes;
  }

  return {
    buscarPorId,
    buscarPorClave,
    crearEnProceso,
    reclamarRecuperacion,
    renovarConcesion,
    completarConFencing,
    eliminarExpiradaPorClave,
    eliminarExpiradas,
  };
}
