import "dotenv/config";
import readline from "node:readline";
import { Writable } from "node:stream";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { crearRepositorioHistorial } from "../../../../db/repositorios/historial.js";
import { crearRepositorioUsuarios } from "../../../../db/repositorios/usuarios.js";
import { ejecutarTransaccion } from "../../../../db/transacciones.js";
import { cargarConfiguracionApi } from "../configuracion/index.js";
import { inicializarConexionBaseDatos } from "../servicios/base-datos.js";
import { crearServicioCredenciales } from "../servicios/credenciales.js";

const esquemaAdmin = z.object({
  nombre: z.string().trim().min(1, "El nombre es obligatorio.").max(120),
  username: z
    .string()
    .trim()
    .min(3, "El usuario debe tener al menos 3 caracteres.")
    .max(60),
  password: z
    .string()
    .min(8, "La contraseña debe tener al menos 8 caracteres.")
    .max(256),
});

function leerPregunta(rl, texto) {
  return new Promise((resolve) => rl.question(texto, resolve));
}

function leerPasswordOculta(texto) {
  return new Promise((resolve) => {
    let silenciado = false;
    const salida = new Writable({
      write(chunk, encoding, callback) {
        if (!silenciado) {
          process.stdout.write(chunk, encoding);
        }
        callback();
      },
    });

    const rl = readline.createInterface({
      input: process.stdin,
      output: salida,
      terminal: Boolean(process.stdin.isTTY),
    });

    process.stdout.write(texto);
    silenciado = true;
    rl.question("", (respuesta) => {
      silenciado = false;
      process.stdout.write("\n");
      rl.close();
      resolve(respuesta);
    });
  });
}

/**
 * Crea el primer usuario ADMINISTRADOR en la base de datos si no existe ninguno activo con credenciales.
 */
export async function crearPrimerAdministrador({
  db,
  obtenerDatos,
  servicioCredenciales = crearServicioCredenciales(),
} = {}) {
  const repoUsuarios = crearRepositorioUsuarios(db);
  const repoHistorial = crearRepositorioHistorial(db);

  const adminsActivos = repoUsuarios
    .listarPorRol("ADMINISTRADOR", { activo: true })
    .filter((u) => Boolean(u.username));

  if (adminsActivos.length > 0) {
    return {
      creado: false,
      motivo: "ADMIN_EXISTENTE",
      mensaje:
        "Ya existe al menos un ADMINISTRADOR activo con credenciales web. Si perdiste el acceso, solicita a un administrador existente que restablezca la clave o realiza recuperación controlada en SQLite.",
    };
  }

  const datosCrudos = await obtenerDatos();
  const parsed = esquemaAdmin.safeParse(datosCrudos);
  if (!parsed.success) {
    const detalle = parsed.error.issues.map((i) => i.message).join("; ");
    throw new Error(`Datos inválidos para crear administrador: ${detalle}`);
  }

  const duplicado = repoUsuarios.buscarPorUsernameConCredenciales(
    parsed.data.username
  );
  if (duplicado) {
    throw new Error("El nombre de usuario ya está registrado.");
  }

  const passwordHash = await servicioCredenciales.hashPassword(
    parsed.data.password
  );
  const ahoraIso = new Date().toISOString();

  const usuario = ejecutarTransaccion(db, () => {
    const creado = repoUsuarios.crear({
      nombre: parsed.data.nombre,
      username: parsed.data.username,
      password_hash: passwordHash,
      rol: "ADMINISTRADOR",
      activo: 1,
      actualizado_en: ahoraIso,
    });

    repoHistorial.registrar({
      entidad: "USUARIOS",
      entidad_id: creado.usuario_id,
      accion: "CREAR_ADMIN_INICIAL",
      valor_anterior: null,
      valor_nuevo: JSON.stringify(creado),
      nota: "Creación interactiva del primer administrador",
      usuario_id: creado.usuario_id,
      fecha_hora: ahoraIso,
    });

    return creado;
  });

  return {
    creado: true,
    usuario,
  };
}

async function ejecutarCli() {
  const config = cargarConfiguracionApi();
  const gestor = inicializarConexionBaseDatos({ rutaDb: config.dbRuta });

  try {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    const resultado = await crearPrimerAdministrador({
      db: gestor.db,
      async obtenerDatos() {
        try {
          const nombre = await leerPregunta(rl, "Nombre del administrador: ");
          const username = await leerPregunta(rl, "Usuario (username): ");
          rl.close();
          const password = await leerPasswordOculta("Contraseña (mín. 8 caracteres): ");
          const confirmacion = await leerPasswordOculta("Confirmar contraseña: ");
          if (password !== confirmacion) {
            throw new Error("Las contraseñas no coinciden.");
          }
          return { nombre, username, password };
        } catch (error) {
          rl.close();
          throw error;
        }
      },
    });

    if (!resultado.creado) {
      console.log(`[crear-admin] ${resultado.mensaje}`);
      process.exitCode = 1;
      return;
    }

    console.log(
      `[crear-admin] Administrador '${resultado.usuario.username}' creado correctamente (ID ${resultado.usuario.usuario_id}).`
    );
  } finally {
    gestor.cerrar();
  }
}

const esEjecucionDirecta =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (esEjecucionDirecta) {
  ejecutarCli().catch((error) => {
    console.error(`[crear-admin] Error: ${error.message}`);
    process.exitCode = 1;
  });
}
