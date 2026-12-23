function validarConexion(db) {
  if (!db || typeof db.prepare !== "function") {
    throw new TypeError("Se requiere una instancia válida de DatabaseSync.");
  }
}

/**
 * Repositorio de acceso a datos append-only para la tabla HISTORIAL.
 * No admite actualización, eliminación ni desactivación.
 */
export function crearRepositorioHistorial(db) {
  validarConexion(db);

  function buscarPorId(historialId) {
    return (
      db
        .prepare("SELECT * FROM HISTORIAL WHERE historial_id = ?;")
        .get(historialId) ?? null
    );
  }

  function registrar({
    entidad,
    entidad_id,
    accion,
    valor_anterior = null,
    valor_nuevo = null,
    nota = null,
    usuario_id,
    fecha_hora,
  }) {
    const res = db
      .prepare(
        `INSERT INTO HISTORIAL (
          entidad, entidad_id, accion, valor_anterior, valor_nuevo,
          nota, usuario_id, fecha_hora
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`
      )
      .run(
        entidad,
        entidad_id,
        accion,
        valor_anterior ?? null,
        valor_nuevo ?? null,
        nota ?? null,
        usuario_id,
        fecha_hora
      );

    return buscarPorId(Number(res.lastInsertRowid));
  }

  function listar({ entidad, entidad_id, usuario_id, accion } = {}) {
    const condiciones = [];
    const params = [];

    if (entidad !== undefined) {
      condiciones.push("h.entidad = ?");
      params.push(entidad);
    }

    if (entidad_id !== undefined) {
      condiciones.push("h.entidad_id = ?");
      params.push(entidad_id);
    }

    if (usuario_id !== undefined) {
      condiciones.push("h.usuario_id = ?");
      params.push(usuario_id);
    }

    if (accion !== undefined) {
      condiciones.push("h.accion = ?");
      params.push(accion);
    }

    const where = condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";
    return db
      .prepare(
        `SELECT h.*, u.nombre AS usuario_nombre, u.rol AS usuario_rol
         FROM HISTORIAL h
         INNER JOIN USUARIOS u ON u.usuario_id = h.usuario_id
         ${where}
         ORDER BY h.historial_id ASC;`
      )
      .all(...params);
  }

  function listarPorEntidad(entidad, entidadId) {
    return listar({ entidad, entidad_id: entidadId });
  }

  function listarPorPedido(pedidoId) {
    return listar({ entidad: "PEDIDOS", entidad_id: pedidoId });
  }

  function listarPorUsuario(usuarioId) {
    return listar({ usuario_id: usuarioId });
  }

  return {
    registrar,
    buscarPorId,
    listar,
    listarPorEntidad,
    listarPorPedido,
    listarPorUsuario,
  };
}
