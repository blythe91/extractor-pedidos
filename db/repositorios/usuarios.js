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

const CAMPOS_ACTUALIZABLES = new Set(["nombre", "rol", "activo"]);

/**
 * Repositorio de acceso a datos para la tabla USUARIOS.
 */
export function crearRepositorioUsuarios(db) {
  validarConexion(db);

  function buscarPorId(usuarioId) {
    return (
      db.prepare("SELECT * FROM USUARIOS WHERE usuario_id = ?;").get(usuarioId) ??
      null
    );
  }

  function crear({ nombre, rol, activo = 1 }) {
    const res = db
      .prepare("INSERT INTO USUARIOS (nombre, rol, activo) VALUES (?, ?, ?);")
      .run(nombre, rol, activo);

    return buscarPorId(Number(res.lastInsertRowid));
  }

  function listar({ rol, activo, busqueda } = {}) {
    const condiciones = [];
    const params = [];

    if (rol !== undefined) {
      condiciones.push("rol = ?");
      params.push(rol);
    }

    if (activo !== undefined) {
      condiciones.push("activo = ?");
      params.push(activo ? 1 : 0);
    }

    if (busqueda !== undefined && String(busqueda).trim() !== "") {
      condiciones.push("nombre LIKE ?");
      params.push(`%${String(busqueda).trim()}%`);
    }

    const where = condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";
    return db
      .prepare(`SELECT * FROM USUARIOS ${where} ORDER BY usuario_id ASC;`)
      .all(...params);
  }

  function listarPorRol(rol, { activo } = {}) {
    return listar({ rol, activo });
  }

  function actualizar(usuarioId, cambios) {
    const { asignaciones, valores } = construirActualizacion(
      cambios,
      CAMPOS_ACTUALIZABLES
    );

    const res = db
      .prepare(
        `UPDATE USUARIOS SET ${asignaciones.join(", ")} WHERE usuario_id = ?;`
      )
      .run(...valores, usuarioId);

    if (res.changes === 0) {
      return null;
    }

    return buscarPorId(usuarioId);
  }

  function desactivar(usuarioId) {
    return actualizar(usuarioId, { activo: 0 });
  }

  return {
    crear,
    buscarPorId,
    listar,
    listarPorRol,
    actualizar,
    desactivar,
  };
}
