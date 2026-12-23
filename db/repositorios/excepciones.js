function validarConexion(db) {
  if (!db || typeof db.prepare !== "function") {
    throw new TypeError("Se requiere una instancia válida de DatabaseSync.");
  }
}

/**
 * Repositorio de acceso a datos para la tabla EXCEPCIONES_PEDIDO.
 */
export function crearRepositorioExcepciones(db) {
  validarConexion(db);

  function buscarPorId(excepcionId) {
    return (
      db
        .prepare("SELECT * FROM EXCEPCIONES_PEDIDO WHERE excepcion_id = ?;")
        .get(excepcionId) ?? null
    );
  }

  function registrar({
    pedido_id,
    detalle_id = null,
    tipo_excepcion,
    cantidad_solicitada = null,
    cantidad_disponible = null,
    cantidad_autorizada = null,
    cantidad_faltante = null,
    motivo,
    autorizado_por_usuario_id,
    fecha_autorizacion,
  }) {
    const res = db
      .prepare(
        `INSERT INTO EXCEPCIONES_PEDIDO (
          pedido_id, detalle_id, tipo_excepcion, cantidad_solicitada,
          cantidad_disponible, cantidad_autorizada, cantidad_faltante,
          motivo, autorizado_por_usuario_id, fecha_autorizacion
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`
      )
      .run(
        pedido_id,
        detalle_id ?? null,
        tipo_excepcion,
        cantidad_solicitada ?? null,
        cantidad_disponible ?? null,
        cantidad_autorizada ?? null,
        cantidad_faltante ?? null,
        motivo,
        autorizado_por_usuario_id,
        fecha_autorizacion
      );

    return buscarPorId(Number(res.lastInsertRowid));
  }

  function listar({
    pedido_id,
    detalle_id,
    tipo_excepcion,
    autorizado_por_usuario_id,
  } = {}) {
    const condiciones = [];
    const params = [];

    if (pedido_id !== undefined) {
      condiciones.push("e.pedido_id = ?");
      params.push(pedido_id);
    }

    if (detalle_id !== undefined) {
      condiciones.push("e.detalle_id = ?");
      params.push(detalle_id);
    }

    if (tipo_excepcion !== undefined) {
      condiciones.push("e.tipo_excepcion = ?");
      params.push(tipo_excepcion);
    }

    if (autorizado_por_usuario_id !== undefined) {
      condiciones.push("e.autorizado_por_usuario_id = ?");
      params.push(autorizado_por_usuario_id);
    }

    const where = condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";
    return db
      .prepare(
        `SELECT e.*, u.nombre AS autorizador_nombre, u.rol AS autorizador_rol
         FROM EXCEPCIONES_PEDIDO e
         INNER JOIN USUARIOS u ON u.usuario_id = e.autorizado_por_usuario_id
         ${where}
         ORDER BY e.excepcion_id ASC;`
      )
      .all(...params);
  }

  function listarPorPedido(pedidoId) {
    return listar({ pedido_id: pedidoId });
  }

  function listarPorTipo(tipoExcepcion) {
    return listar({ tipo_excepcion: tipoExcepcion });
  }

  function listarPorAutorizador(usuarioId) {
    return listar({ autorizado_por_usuario_id: usuarioId });
  }

  function listarPendientes() {
    return db
      .prepare(
        `SELECT e.*, p.codigo_pedido, p.estado AS estado_pedido
         FROM EXCEPCIONES_PEDIDO e
         INNER JOIN PEDIDOS p ON p.pedido_id = e.pedido_id
         WHERE p.estado IN ('BORRADOR', 'PENDIENTE_REVISION')
         ORDER BY e.excepcion_id ASC;`
      )
      .all();
  }

  return {
    registrar,
    buscarPorId,
    listar,
    listarPorPedido,
    listarPorTipo,
    listarPorAutorizador,
    listarPendientes,
  };
}
