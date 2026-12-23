function validarConexion(db) {
  if (!db || typeof db.prepare !== "function") {
    throw new TypeError("Se requiere una instancia válida de DatabaseSync.");
  }
}

/**
 * Repositorio de acceso a datos para la tabla TASAS_CAMBIO.
 */
export function crearRepositorioTasasCambio(db) {
  validarConexion(db);

  function buscarPorId(tasaId) {
    return (
      db.prepare("SELECT * FROM TASAS_CAMBIO WHERE tasa_id = ?;").get(tasaId) ??
      null
    );
  }

  function registrar({
    moneda_origen,
    moneda_destino = "COP",
    valor_tasa,
    vigente_desde,
    registrado_por_usuario_id,
    nota = null,
  }) {
    const res = db
      .prepare(
        `INSERT INTO TASAS_CAMBIO (
          moneda_origen, moneda_destino, valor_tasa, vigente_desde,
          registrado_por_usuario_id, nota
        ) VALUES (?, ?, ?, ?, ?, ?);`
      )
      .run(
        moneda_origen,
        moneda_destino,
        valor_tasa,
        vigente_desde,
        registrado_por_usuario_id,
        nota ?? null
      );

    return buscarPorId(Number(res.lastInsertRowid));
  }

  function listar({ moneda_origen, fecha_desde, fecha_hasta } = {}) {
    const condiciones = [];
    const params = [];

    if (moneda_origen !== undefined) {
      condiciones.push("moneda_origen = ?");
      params.push(moneda_origen);
    }

    if (fecha_desde !== undefined) {
      condiciones.push("vigente_desde >= ?");
      params.push(fecha_desde);
    }

    if (fecha_hasta !== undefined) {
      condiciones.push("vigente_desde <= ?");
      params.push(fecha_hasta);
    }

    const where = condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";
    return db
      .prepare(`SELECT * FROM TASAS_CAMBIO ${where} ORDER BY tasa_id ASC;`)
      .all(...params);
  }

  function listarPorMoneda(monedaOrigen) {
    return listar({ moneda_origen: monedaOrigen });
  }

  function consultarVigente(monedaOrigen, fechaReferencia) {
    if (typeof fechaReferencia !== "string" || !fechaReferencia.trim()) {
      throw new Error(
        "Debes proporcionar fechaReferencia explícita para consultar la tasa vigente."
      );
    }

    return (
      db
        .prepare(
          `SELECT * FROM TASAS_CAMBIO
           WHERE moneda_origen = ? AND vigente_desde <= ?
           ORDER BY vigente_desde DESC, tasa_id DESC
           LIMIT 1;`
        )
        .get(monedaOrigen, fechaReferencia) ?? null
    );
  }

  function listarHistorial(monedaOrigen) {
    const condiciones = [];
    const params = [];

    if (monedaOrigen !== undefined) {
      condiciones.push("moneda_origen = ?");
      params.push(monedaOrigen);
    }

    const where = condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";
    return db
      .prepare(
        `SELECT * FROM TASAS_CAMBIO ${where} ORDER BY vigente_desde ASC, tasa_id ASC;`
      )
      .all(...params);
  }

  function listarPorRangoFechas(fechaDesde, fechaHasta, { moneda_origen } = {}) {
    return listar({
      moneda_origen,
      fecha_desde: fechaDesde,
      fecha_hasta: fechaHasta,
    });
  }

  return {
    registrar,
    buscarPorId,
    listar,
    listarPorMoneda,
    consultarVigente,
    listarHistorial,
    listarPorRangoFechas,
  };
}
