function validarConexion(db) {
  if (!db || typeof db.prepare !== "function") {
    throw new TypeError("Se requiere una instancia válida de DatabaseSync.");
  }
}

/**
 * Repositorio para CONFIGURACION_SISTEMA.
 */
export function crearRepositorioConfiguracion(db) {
  validarConexion(db);

  function obtener(clave) {
    return (
      db
        .prepare("SELECT * FROM CONFIGURACION_SISTEMA WHERE clave = ?;")
        .get(clave) ?? null
    );
  }

  function establecer(
    clave,
    valor,
    actualizadoPorUsuarioId = null,
    actualizadoEn = new Date().toISOString()
  ) {
    db.prepare(
      `INSERT INTO CONFIGURACION_SISTEMA (
        clave, valor, actualizado_por_usuario_id, actualizado_en
      ) VALUES (?, ?, ?, ?)
      ON CONFLICT(clave) DO UPDATE SET
        valor = excluded.valor,
        actualizado_por_usuario_id = excluded.actualizado_por_usuario_id,
        actualizado_en = excluded.actualizado_en;`
    ).run(clave, String(valor), actualizadoPorUsuarioId, actualizadoEn);

    return obtener(clave);
  }

  function listar() {
    return db
      .prepare("SELECT * FROM CONFIGURACION_SISTEMA ORDER BY clave ASC;")
      .all();
  }

  return {
    obtener,
    establecer,
    listar,
  };
}
