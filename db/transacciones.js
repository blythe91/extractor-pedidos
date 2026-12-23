const profundidadPorConexion = new WeakMap();

/**
 * Ejecuta una función síncrona dentro de una transacción SQLite.
 * Soporta anidamiento mediante SAVEPOINT sin cerrar la conexión compartida.
 */
export function ejecutarTransaccion(db, fn) {
  if (!db || typeof db.exec !== "function") {
    throw new TypeError("Se requiere una instancia válida de DatabaseSync.");
  }

  if (typeof fn !== "function") {
    throw new TypeError("Se requiere una función síncrona para ejecutar la transacción.");
  }

  const profundidadActual = profundidadPorConexion.get(db) ?? 0;
  const esRaiz = profundidadActual === 0;
  const nombreSavepoint = `sp_gg_${profundidadActual}`;

  if (esRaiz) {
    db.exec("BEGIN IMMEDIATE;");
  } else {
    db.exec(`SAVEPOINT ${nombreSavepoint};`);
  }

  profundidadPorConexion.set(db, profundidadActual + 1);

  try {
    const resultado = fn();

    if (resultado && typeof resultado.then === "function") {
      throw new Error(
        "No se permiten operaciones asíncronas dentro de ejecutarTransaccion."
      );
    }

    if (esRaiz) {
      db.exec("COMMIT;");
    } else {
      db.exec(`RELEASE SAVEPOINT ${nombreSavepoint};`);
    }

    return resultado;
  } catch (error) {
    try {
      if (esRaiz) {
        db.exec("ROLLBACK;");
      } else {
        db.exec(`ROLLBACK TO SAVEPOINT ${nombreSavepoint};`);
        db.exec(`RELEASE SAVEPOINT ${nombreSavepoint};`);
      }
    } catch {
      // Preservar el error original si el rollback falla por cierre previo.
    }

    throw error;
  } finally {
    if (profundidadActual === 0) {
      profundidadPorConexion.delete(db);
    } else {
      profundidadPorConexion.set(db, profundidadActual);
    }
  }
}
