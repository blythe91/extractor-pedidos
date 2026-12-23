function validarConexion(db) {
  if (!db || typeof db.prepare !== "function") {
    throw new TypeError("Se requiere una instancia válida de DatabaseSync.");
  }
}

/**
 * Repositorio de acceso a datos para la tabla PAGOS.
 */
export function crearRepositorioPagos(db) {
  validarConexion(db);

  function buscarPorId(pagoId) {
    return (
      db.prepare("SELECT * FROM PAGOS WHERE pago_id = ?;").get(pagoId) ?? null
    );
  }

  function registrar({
    pedido_id,
    moneda,
    monto_recibido,
    tasa_id = null,
    tasa_aplicada_snapshot,
    equivalente_cop,
    fecha_hora_pago,
    registrado_por_usuario_id,
    referencia = null,
  }) {
    const res = db
      .prepare(
        `INSERT INTO PAGOS (
          pedido_id, moneda, monto_recibido, tasa_id,
          tasa_aplicada_snapshot, equivalente_cop, fecha_hora_pago,
          registrado_por_usuario_id, referencia
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`
      )
      .run(
        pedido_id,
        moneda,
        monto_recibido,
        tasa_id ?? null,
        tasa_aplicada_snapshot,
        equivalente_cop,
        fecha_hora_pago,
        registrado_por_usuario_id,
        referencia ?? null
      );

    return buscarPorId(Number(res.lastInsertRowid));
  }

  function listar({ pedido_id, moneda, fecha_desde, fecha_hasta } = {}) {
    const condiciones = [];
    const params = [];

    if (pedido_id !== undefined) {
      condiciones.push("pg.pedido_id = ?");
      params.push(pedido_id);
    }

    if (moneda !== undefined) {
      condiciones.push("pg.moneda = ?");
      params.push(moneda);
    }

    if (fecha_desde !== undefined) {
      condiciones.push("pg.fecha_hora_pago >= ?");
      params.push(fecha_desde);
    }

    if (fecha_hasta !== undefined) {
      condiciones.push("pg.fecha_hora_pago <= ?");
      params.push(fecha_hasta);
    }

    const where = condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";
    return db
      .prepare(
        `SELECT pg.*, tc.valor_tasa AS tasa_registrada, tc.vigente_desde AS tasa_vigente_desde
         FROM PAGOS pg
         LEFT JOIN TASAS_CAMBIO tc ON tc.tasa_id = pg.tasa_id
         ${where}
         ORDER BY pg.pago_id ASC;`
      )
      .all(...params);
  }

  function listarPorPedido(pedidoId) {
    return listar({ pedido_id: pedidoId });
  }

  function listarPorMoneda(moneda) {
    return listar({ moneda });
  }

  function listarPorRangoFechas(fechaDesde, fechaHasta) {
    return listar({ fecha_desde: fechaDesde, fecha_hasta: fechaHasta });
  }

  return {
    registrar,
    buscarPorId,
    listar,
    listarPorPedido,
    listarPorMoneda,
    listarPorRangoFechas,
  };
}
