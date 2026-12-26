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
  "rol",
  "activo",
  "username",
  "password_hash",
  "promotor_id",
  "correo_electronico",
  "telefono_celular",
  "actualizado_en",
]);

const COLUMNAS_SEGURAS = `
  u.usuario_id,
  u.nombre,
  u.rol,
  u.activo,
  u.username,
  u.promotor_id,
  u.correo_electronico,
  u.telefono_celular,
  u.actualizado_en,
  p.codigo_promotor AS promotor_codigo
`;

/**
 * Repositorio de acceso a datos para la tabla USUARIOS.
 */
export function crearRepositorioUsuarios(db) {
  validarConexion(db);

  function buscarPorId(usuarioId) {
    return (
      db
        .prepare(
          `SELECT ${COLUMNAS_SEGURAS}
           FROM USUARIOS u
           LEFT JOIN PROMOTORES p ON p.promotor_id = u.promotor_id
           WHERE u.usuario_id = ?;`
        )
        .get(usuarioId) ?? null
    );
  }

  function buscarPorUsernameConCredenciales(username) {
    if (typeof username !== "string" || username.trim() === "") {
      return null;
    }
    return (
      db
        .prepare(
          `SELECT u.*, p.codigo_promotor AS promotor_codigo, p.activo AS promotor_activo
           FROM USUARIOS u
           LEFT JOIN PROMOTORES p ON p.promotor_id = u.promotor_id
           WHERE lower(trim(u.username)) = lower(trim(?));`
        )
        .get(username) ?? null
    );
  }

  function crear({
    nombre,
    rol,
    activo = 1,
    username = null,
    password_hash = null,
    promotor_id = null,
    correo_electronico = null,
    telefono_celular = null,
    actualizado_en = null,
  }) {
    const res = db
      .prepare(
        `INSERT INTO USUARIOS (
          nombre, rol, activo, username, password_hash, promotor_id,
          correo_electronico, telefono_celular, actualizado_en
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`
      )
      .run(
        nombre,
        rol,
        activo,
        username ?? null,
        password_hash ?? null,
        promotor_id ?? null,
        correo_electronico ?? null,
        telefono_celular ?? null,
        actualizado_en ?? null
      );

    return buscarPorId(Number(res.lastInsertRowid));
  }

  function listar({ rol, activo, busqueda } = {}) {
    const condiciones = [];
    const params = [];

    if (rol !== undefined) {
      condiciones.push("u.rol = ?");
      params.push(rol);
    }

    if (activo !== undefined) {
      condiciones.push("u.activo = ?");
      params.push(activo ? 1 : 0);
    }

    if (busqueda !== undefined && String(busqueda).trim() !== "") {
      condiciones.push("(u.nombre LIKE ? OR u.username LIKE ?)");
      const patron = `%${String(busqueda).trim()}%`;
      params.push(patron, patron);
    }

    const where = condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";
    return db
      .prepare(
        `SELECT ${COLUMNAS_SEGURAS}
         FROM USUARIOS u
         LEFT JOIN PROMOTORES p ON p.promotor_id = u.promotor_id
         ${where}
         ORDER BY u.usuario_id ASC;`
      )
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
    buscarPorUsernameConCredenciales,
    listar,
    listarPorRol,
    actualizar,
    desactivar,
  };
}
