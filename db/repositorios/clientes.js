function validarConexion(db) {
  if (!db || typeof db.prepare !== "function") {
    throw new TypeError("Se requiere una instancia válida de DatabaseSync.");
  }
}

function construirActualizacion(cambios, camposPermitidos) {
  if (!cambios || typeof cambios !== "object" || Array.isArray(cambios)) {
    throw new Error("Los cambios deben enviarse como un objeto.");
  }

  const asignaciones = [];
  const valores = [];

  for (const [clave, valor] of Object.entries(cambios)) {
    if (!camposPermitidos.has(clave)) {
      throw new Error(`Campo no permitido para actualización: ${clave}`);
    }
    if (valor === undefined) {
      continue;
    }
    asignaciones.push(`${clave} = ?`);
    valores.push(valor);
  }

  if (asignaciones.length === 0) {
    throw new Error("Debes proporcionar al menos un campo válido para actualizar.");
  }

  return { asignaciones, valores };
}

const CAMPOS_ACTUALIZABLES = new Set([
  "nombre",
  "telefono",
  "direccion_predeterminada",
  "notas",
  "activo",
]);

/**
 * Repositorio de acceso a datos para la tabla CLIENTES.
 */
export function crearRepositorioClientes(db) {
  validarConexion(db);

  function buscarPorId(clienteId) {
    return (
      db.prepare("SELECT * FROM CLIENTES WHERE cliente_id = ?;").get(clienteId) ??
      null
    );
  }

  function buscarPorCodigo(codigoCliente) {
    return (
      db
        .prepare("SELECT * FROM CLIENTES WHERE codigo_cliente = ?;")
        .get(codigoCliente) ?? null
    );
  }

  function crear({
    codigo_cliente,
    nombre,
    telefono = null,
    direccion_predeterminada = null,
    notas = null,
    activo = 1,
  }) {
    const res = db
      .prepare(
        `INSERT INTO CLIENTES (
          codigo_cliente, nombre, telefono, direccion_predeterminada, notas, activo
        ) VALUES (?, ?, ?, ?, ?, ?);`
      )
      .run(
        codigo_cliente,
        nombre,
        telefono ?? null,
        direccion_predeterminada ?? null,
        notas ?? null,
        activo
      );

    return buscarPorId(Number(res.lastInsertRowid));
  }

  function listar({ activo, codigo, busqueda } = {}) {
    const condiciones = [];
    const params = [];

    if (activo !== undefined) {
      condiciones.push("activo = ?");
      params.push(activo ? 1 : 0);
    }

    if (codigo !== undefined) {
      condiciones.push("codigo_cliente = ?");
      params.push(codigo);
    }

    if (busqueda !== undefined && String(busqueda).trim() !== "") {
      condiciones.push("(nombre LIKE ? OR codigo_cliente LIKE ?)");
      const patron = `%${String(busqueda).trim()}%`;
      params.push(patron, patron);
    }

    const where = condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";
    return db
      .prepare(`SELECT * FROM CLIENTES ${where} ORDER BY cliente_id ASC;`)
      .all(...params);
  }

  function actualizar(clienteId, cambios) {
    const { asignaciones, valores } = construirActualizacion(
      cambios,
      CAMPOS_ACTUALIZABLES
    );

    const res = db
      .prepare(
        `UPDATE CLIENTES SET ${asignaciones.join(", ")} WHERE cliente_id = ?;`
      )
      .run(...valores, clienteId);

    if (res.changes === 0) {
      return null;
    }

    return buscarPorId(clienteId);
  }

  function desactivar(clienteId) {
    return actualizar(clienteId, { activo: 0 });
  }

  return {
    crear,
    buscarPorId,
    buscarPorCodigo,
    listar,
    actualizar,
    desactivar,
  };
}
