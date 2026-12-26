import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { crearApp } from "../apps/api/src/app.js";
import { cargarConfiguracionApi } from "../apps/api/src/configuracion/index.js";
import { crearPrimerAdministrador } from "../apps/api/src/scripts/crear-admin.js";
import { inicializarConexionBaseDatos } from "../apps/api/src/servicios/base-datos.js";
import { crearServicioCredenciales } from "../apps/api/src/servicios/credenciales.js";
import { crearRepositorioFamilias } from "../db/repositorios/familias.js";
import { crearRepositorioPromotores } from "../db/repositorios/promotores.js";
import { crearRepositorioUsuarios } from "../db/repositorios/usuarios.js";
import {
  esperarSaludApi,
  iniciarDemoUnificada,
  RUTA_DB_DEMO,
} from "../scripts/dev-demo.js";

function crearProcesoFalso({ autoExitCode = null } = {}) {
  const proc = new EventEmitter();
  proc.exitCode = null;
  proc.killed = false;
  proc.senales = [];
  proc.kill = (senal = "SIGTERM") => {
    proc.senales.push(senal);
    proc.killed = true;
    proc.exitCode = 0;
    queueMicrotask(() => proc.emit("exit", 0, senal));
  };
  if (autoExitCode !== null) {
    queueMicrotask(() => {
      proc.exitCode = autoExitCode;
      proc.emit("exit", autoExitCode, null);
    });
  }
  return proc;
}

async function conServidor(app, fn) {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    return await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function login(baseUrl, username, password) {
  const resp = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  const setCookie = resp.headers.get("set-cookie");
  return {
    status: resp.status,
    cookie: setCookie ? setCookie.split(";")[0] : "",
  };
}

describe("S6.5 — Arranque unificado dev:demo y CRUD de administración", () => {
  it("1. iniciarDemoUnificada usa data/visualizacion-s64.sqlite, espera salud de API antes de Vite y cierra ordenadamente", async () => {
    const orden = [];
    const procesos = [];

    const spawnMock = (_exec, args, opts) => {
      const esApi = args[0].endsWith("servidor.js");
      orden.push(esApi ? "spawn_api" : "spawn_web");
      if (esApi) {
        assert.equal(opts.env.DB_PATH, RUTA_DB_DEMO);
        assert.equal(opts.env.PORT, "3000");
      }
      const p = crearProcesoFalso();
      procesos.push(p);
      return p;
    };

    const fetchMock = async (url) => {
      orden.push(`health:${url}`);
      return { ok: true };
    };

    const logs = [];
    const demo = await iniciarDemoUnificada({
      spawnFn: spawnMock,
      fetchFn: fetchMock,
      registrarSenales: false,
      logger: { log: (m) => logs.push(m), error: (m) => logs.push(m) },
    });

    assert.deepEqual(orden, [
      "spawn_api",
      "health:http://127.0.0.1:3000/api/health",
      "spawn_web",
    ]);
    assert.ok(logs.some((l) => l.includes(RUTA_DB_DEMO)));

    await demo.cerrarTodo(null);
    assert.equal(procesos[0].senales[0], "SIGTERM");
    assert.equal(procesos[1].senales[0], "SIGTERM");
  });

  it("2. esperarSaludApi falla rápido si la API termina antes de responder /api/health", async () => {
    await assert.rejects(
      () =>
        esperarSaludApi("http://127.0.0.1:3000/api/health", {
          intentosMax: 5,
          intervaloMs: 5,
          estaApiActiva: () => false,
          fetchFn: async () => ({ ok: false }),
        }),
      /finalizó antes de estar disponible/
    );
  });

  it("3. CRUD completo de Usuarios, Promotores, Clientes, Familias y Productos con RBAC estricto", async () => {
    const dir = mkdtempSync(join(tmpdir(), "gg-s65-"));
    const rutaDb = join(dir, "s65.sqlite");
    const gestor = inicializarConexionBaseDatos({ rutaDb });

    try {
      const config = cargarConfiguracionApi({
        NODE_ENV: "test",
        DB_PATH: rutaDb,
        API_ORIGENES_PERMITIDOS: "http://127.0.0.1:5173",
      });
      const cred = crearServicioCredenciales({ N: 1024, r: 8, p: 1 });
      const hash = await cred.hashPassword("ClaveSegura123!");

      await crearPrimerAdministrador({
        db: gestor.db,
        obtenerDatos: async () => ({
          nombre: "Admin S65",
          username: "admin_s65",
          password: "ClaveSegura123!",
        }),
        servicioCredenciales: cred,
      });

      const repoProm = crearRepositorioPromotores(gestor.db);
      const repoUsr = crearRepositorioUsuarios(gestor.db);
      const pBase = repoProm.crear({
        codigo_promotor: "PRM-001",
        nombre: "Prom Base",
      });
      repoUsr.crear({
        nombre: "Operador S65",
        username: "operador_s65",
        password_hash: hash,
        rol: "OPERADOR_OPERACIONES",
      });
      repoUsr.crear({
        nombre: "Promotor S65",
        username: "promotor_s65",
        password_hash: hash,
        rol: "PROMOTOR",
        promotor_id: pBase.promotor_id,
      });

      const app = crearApp({
        config,
        db: gestor.db,
        extraerPedido: async () => {
          throw new Error("No debe invocarse Gemini en pruebas CRUD");
        },
      });

      await conServidor(app, async (baseUrl) => {
        const lAdmin = await login(baseUrl, "admin_s65", "ClaveSegura123!");
        const lOp = await login(baseUrl, "operador_s65", "ClaveSegura123!");
        const lProm = await login(baseUrl, "promotor_s65", "ClaveSegura123!");

        // PROMOTOR y OPERADOR no pueden crear clientes, productos, promotores ni usuarios
        for (const cookie of [lOp.cookie, lProm.cookie]) {
          const rCli = await fetch(`${baseUrl}/api/clientes`, {
            method: "POST",
            headers: { cookie, "content-type": "application/json" },
            body: JSON.stringify({ codigo_cliente: "C-1", nombre: "X" }),
          });
          assert.equal(rCli.status, 403);

          const rPrd = await fetch(`${baseUrl}/api/productos`, {
            method: "POST",
            headers: { cookie, "content-type": "application/json" },
            body: JSON.stringify({
              sku: "SKU-1",
              familia_id: 1,
              tipo_producto: "PROPIO",
              nombre_comercial: "X",
              unidad_inventario: "cajas",
            }),
          });
          assert.equal(rPrd.status, 403);

          const rPrm = await fetch(`${baseUrl}/api/promotores`, {
            method: "POST",
            headers: { cookie, "content-type": "application/json" },
            body: JSON.stringify({ codigo_promotor: "PRM-099", nombre: "X" }),
          });
          assert.equal(rPrm.status, 403);
        }

        // Promotores: formato inválido -> 400, crear -> 201, editar/desactivar -> 200
        const prmInv = await fetch(`${baseUrl}/api/promotores`, {
          method: "POST",
          headers: { cookie: lAdmin.cookie, "content-type": "application/json" },
          body: JSON.stringify({ codigo_promotor: "PRM-12", nombre: "Malo" }),
        });
        assert.equal(prmInv.status, 400);

        const prmOk = await fetch(`${baseUrl}/api/promotores`, {
          method: "POST",
          headers: { cookie: lAdmin.cookie, "content-type": "application/json" },
          body: JSON.stringify({ codigo_promotor: "PRM-002", nombre: "Ana Prom" }),
        });
        assert.equal(prmOk.status, 201);
        const { promotor } = await prmOk.json();

        const prmEdit = await fetch(
          `${baseUrl}/api/promotores/${promotor.promotor_id}`,
          {
            method: "PATCH",
            headers: { cookie: lAdmin.cookie, "content-type": "application/json" },
            body: JSON.stringify({ nombre: "Ana Editada", activo: 0 }),
          }
        );
        assert.equal(prmEdit.status, 200);
        assert.equal((await prmEdit.json()).promotor.activo, 0);

        // Clientes: crear -> 201, duplicado -> 409, editar/desactivar -> 200
        const cliOk = await fetch(`${baseUrl}/api/clientes`, {
          method: "POST",
          headers: { cookie: lAdmin.cookie, "content-type": "application/json" },
          body: JSON.stringify({
            codigo_cliente: "CLI-001",
            nombre: "Distribuidora Norte",
            telefono: "0414-0000000",
            direccion_predeterminada: "San Cristóbal",
          }),
        });
        assert.equal(cliOk.status, 201);
        const { cliente } = await cliOk.json();

        const cliDup = await fetch(`${baseUrl}/api/clientes`, {
          method: "POST",
          headers: { cookie: lAdmin.cookie, "content-type": "application/json" },
          body: JSON.stringify({ codigo_cliente: "CLI-001", nombre: "Otro" }),
        });
        assert.equal(cliDup.status, 409);

        // PROMOTOR ve cliente activo con proyección mínima (sin teléfono ni dirección)
        const cliProm = await fetch(`${baseUrl}/api/clientes`, {
          headers: { cookie: lProm.cookie },
        });
        const cliPromJson = await cliProm.json();
        assert.equal(cliPromJson.clientes.length, 1);
        assert.equal(cliPromJson.clientes[0].telefono, undefined);

        // Desactivar cliente -> PROMOTOR ya no lo ve
        await fetch(`${baseUrl}/api/clientes/${cliente.cliente_id}`, {
          method: "PATCH",
          headers: { cookie: lAdmin.cookie, "content-type": "application/json" },
          body: JSON.stringify({ activo: 0 }),
        });
        const cliPromDes = await fetch(`${baseUrl}/api/clientes`, {
          headers: { cookie: lProm.cookie },
        });
        assert.equal((await cliPromDes.json()).clientes.length, 0);

        // Familias y Productos: crear -> 201, SKU duplicado -> 409, filtros y proyección PROMOTOR
        const famResp = await fetch(`${baseUrl}/api/familias`, {
          method: "POST",
          headers: { cookie: lAdmin.cookie, "content-type": "application/json" },
          body: JSON.stringify({ codigo_familia: "FAM-EMB", nombre: "Embutidos" }),
        });
        assert.equal(famResp.status, 201);
        const { familia } = await famResp.json();

        const prodResp = await fetch(`${baseUrl}/api/productos`, {
          method: "POST",
          headers: { cookie: lAdmin.cookie, "content-type": "application/json" },
          body: JSON.stringify({
            sku: "GG-SAL-010",
            familia_id: familia.familia_id,
            tipo_producto: "PROPIO",
            nombre_comercial: "Salchicha Viena",
            unidad_inventario: "kilogramos",
            cantidad_minima: 5,
          }),
        });
        assert.equal(prodResp.status, 201);
        const { producto } = await prodResp.json();

        const prodDup = await fetch(`${baseUrl}/api/productos`, {
          method: "POST",
          headers: { cookie: lAdmin.cookie, "content-type": "application/json" },
          body: JSON.stringify({
            sku: "GG-SAL-010",
            familia_id: familia.familia_id,
            tipo_producto: "PROPIO",
            nombre_comercial: "Duplicado",
            unidad_inventario: "kilogramos",
          }),
        });
        assert.equal(prodDup.status, 409);

        // PROMOTOR ve producto activo sin tipo_producto
        const prodProm = await fetch(`${baseUrl}/api/productos`, {
          headers: { cookie: lProm.cookie },
        });
        const prodPromJson = await prodProm.json();
        assert.equal(prodPromJson.productos.length, 1);
        assert.equal(prodPromJson.productos[0].tipo_producto, undefined);

        // Editar y desactivar producto
        const prodUpd = await fetch(
          `${baseUrl}/api/productos/${producto.producto_id}`,
          {
            method: "PATCH",
            headers: { cookie: lAdmin.cookie, "content-type": "application/json" },
            body: JSON.stringify({ nombre_comercial: "Salchicha Viena 2", activo: 0 }),
          }
        );
        assert.equal(prodUpd.status, 200);
        assert.equal((await prodUpd.json()).producto.activo, 0);

        // Usuarios: admin crea, actualiza rol/estado y cambia contraseña sin exponer password_hash
        const usrResp = await fetch(`${baseUrl}/api/usuarios`, {
          method: "POST",
          headers: { cookie: lAdmin.cookie, "content-type": "application/json" },
          body: JSON.stringify({
            nombre: "Nuevo Op",
            username: "nuevo_op",
            password: "ClaveInicial123!",
            rol: "OPERADOR_OPERACIONES",
            correo_electronico: "  Nuevo.Op@Ejemplo.COM ",
            telefono_celular: " +58 (414) 123-4567 ",
          }),
        });
        assert.equal(usrResp.status, 201);
        const { usuario: nuevoUsr } = await usrResp.json();
        assert.equal(nuevoUsr.password_hash, undefined);
        assert.equal(nuevoUsr.correo_electronico, "nuevo.op@ejemplo.com");
        assert.equal(nuevoUsr.telefono_celular, "+584141234567");

        // Editar solo nombre de usuario debe conservar correo y teléfono existentes
        const usrEdit = await fetch(`${baseUrl}/api/usuarios/${nuevoUsr.usuario_id}`, {
          method: "PATCH",
          headers: { cookie: lAdmin.cookie, "content-type": "application/json" },
          body: JSON.stringify({ nombre: "Nuevo Op Editado" }),
        });
        assert.equal(usrEdit.status, 200);
        const usrEditJson = await usrEdit.json();
        assert.equal(usrEditJson.usuario.correo_electronico, "nuevo.op@ejemplo.com");
        assert.equal(usrEditJson.usuario.telefono_celular, "+584141234567");

        // Rechazar correo y teléfono inválidos en usuarios y promotores
        const usrBadEmail = await fetch(`${baseUrl}/api/usuarios`, {
          method: "POST",
          headers: { cookie: lAdmin.cookie, "content-type": "application/json" },
          body: JSON.stringify({
            nombre: "Malo",
            username: "usr_malo",
            password: "ClaveInicial123!",
            rol: "OPERADOR_OPERACIONES",
            correo_electronico: "correo-invalido",
          }),
        });
        assert.equal(usrBadEmail.status, 400);

        const prmContacto = await fetch(`${baseUrl}/api/promotores`, {
          method: "POST",
          headers: { cookie: lAdmin.cookie, "content-type": "application/json" },
          body: JSON.stringify({
            codigo_promotor: "PRM-010",
            nombre: "Prom Contacto",
            correo_electronico: " Prom10@Ejemplo.COM ",
            telefono_celular: "0414-765-4321",
          }),
        });
        assert.equal(prmContacto.status, 201);
        const prmContactoJson = await prmContacto.json();
        assert.equal(prmContactoJson.promotor.correo_electronico, "prom10@ejemplo.com");
        assert.equal(prmContactoJson.promotor.telefono_celular, "04147654321");

        // OPERADOR no debe recibir correo ni teléfono personal en GET /api/promotores
        const prmOpList = await fetch(`${baseUrl}/api/promotores`, {
          headers: { cookie: lOp.cookie },
        });
        const prmOpJson = await prmOpList.json();
        assert.equal(prmOpJson.promotores[0].correo_electronico, undefined);
        assert.equal(prmOpJson.promotores[0].telefono_celular, undefined);

        // Productos: rechazar unidad_inventario fuera de catálogo y familia inactiva
        const prodBadUnit = await fetch(`${baseUrl}/api/productos`, {
          method: "POST",
          headers: { cookie: lAdmin.cookie, "content-type": "application/json" },
          body: JSON.stringify({
            sku: "GG-BAD-UNIT",
            familia_id: familia.familia_id,
            tipo_producto: "PROPIO",
            nombre_comercial: "Prod Unidad Mala",
            unidad_inventario: "toneladas",
          }),
        });
        assert.equal(prodBadUnit.status, 400);

        const famInactiva = crearRepositorioFamilias(gestor.db).crear({
          codigo_familia: "FAM-INA",
          nombre: "Inactiva",
          activo: 0,
        });
        const prodFamIna = await fetch(`${baseUrl}/api/productos`, {
          method: "POST",
          headers: { cookie: lAdmin.cookie, "content-type": "application/json" },
          body: JSON.stringify({
            sku: "GG-FAM-INA",
            familia_id: famInactiva.familia_id,
            tipo_producto: "PROPIO",
            nombre_comercial: "Prod Fam Inactiva",
            unidad_inventario: "kilogramos",
          }),
        });
        assert.equal(prodFamIna.status, 400);
        assert.equal((await prodFamIna.json()).error.codigo, "FAMILIA_INVALIDA");

        // Limpiar correo y teléfono con null explícito en usuario
        const usrNullContacto = await fetch(
          `${baseUrl}/api/usuarios/${nuevoUsr.usuario_id}`,
          {
            method: "PATCH",
            headers: { cookie: lAdmin.cookie, "content-type": "application/json" },
            body: JSON.stringify({
              correo_electronico: null,
              telefono_celular: null,
            }),
          }
        );
        assert.equal(usrNullContacto.status, 200);
        const usrNullJson = await usrNullContacto.json();
        assert.equal(usrNullJson.usuario.correo_electronico, null);
        assert.equal(usrNullJson.usuario.telefono_celular, null);

        // Cambiar rol a PROMOTOR sin promotor_id debe devolver 400 PROMOTOR_REQUERIDO
        const usrRolSinProm = await fetch(
          `${baseUrl}/api/usuarios/${nuevoUsr.usuario_id}`,
          {
            method: "PATCH",
            headers: { cookie: lAdmin.cookie, "content-type": "application/json" },
            body: JSON.stringify({ rol: "PROMOTOR" }),
          }
        );
        assert.equal(usrRolSinProm.status, 400);
        assert.equal((await usrRolSinProm.json()).error.codigo, "PROMOTOR_REQUERIDO");

        // Rechazar propiedades desconocidas (.strict())
        const usrExtraKey = await fetch(`${baseUrl}/api/usuarios`, {
          method: "POST",
          headers: { cookie: lAdmin.cookie, "content-type": "application/json" },
          body: JSON.stringify({
            nombre: "Extra",
            username: "extra_usr",
            password: "ClaveInicial123!",
            rol: "OPERADOR_OPERACIONES",
            campo_desconocido: "x",
          }),
        });
        assert.equal(usrExtraKey.status, 400);
      });
    } finally {
      gestor.cerrar();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
