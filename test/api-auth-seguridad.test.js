import assert from "node:assert/strict";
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
import { crearEnrutadorApi } from "../apps/api/src/rutas/index.js";
import { crearRepositorioClientes } from "../db/repositorios/clientes.js";
import { crearRepositorioFamilias } from "../db/repositorios/familias.js";
import { crearRepositorioMensajes } from "../db/repositorios/mensajes.js";
import { crearRepositorioPedidos } from "../db/repositorios/pedidos.js";
import { crearRepositorioProductos } from "../db/repositorios/productos.js";
import { crearRepositorioPromotores } from "../db/repositorios/promotores.js";
import { crearRepositorioUsuarios } from "../db/repositorios/usuarios.js";

function crearExtractorStub() {
  return async (_texto, { fechaReferencia, promotorEsperado }) => ({
    promotor_codigo: promotorEsperado,
    pedidos: [
      {
        cliente: "Cliente Prueba",
        fecha_entrega: fechaReferencia ?? "2026-12-23",
        hora_entrega: null,
        direccion: null,
        modalidad_entrega: null,
        metodo_pago: null,
        items: [
          {
            producto: "salchicha tradicional",
            sku: "GG-001",
            cantidad: 2,
            unidad: "cajas",
            notas: null,
          },
        ],
        notas: null,
        ambiguedades: [],
        faltantes: [],
        requiere_revision: false,
      },
    ],
  });
}

function crearContextoApi({ entorno = "test", ahora } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "gg-auth-"));
  const rutaDb = join(dir, "auth.sqlite");
  const gestor = inicializarConexionBaseDatos({ rutaDb });
  const config = cargarConfiguracionApi({
    NODE_ENV: entorno,
    DB_PATH: rutaDb,
    API_ORIGENES_PERMITIDOS: "http://localhost:5173,http://127.0.0.1:3000",
  });
  const extractorStub = crearExtractorStub();

  const app = crearApp({
    config,
    db: gestor.db,
    extraerPedido: extractorStub,
    configurarRutasExtra(instancia) {
      if (ahora) {
        instancia.use(
          "/api-reloj",
          crearEnrutadorApi(config, {
            db: gestor.db,
            ahora,
            extraerPedido: extractorStub,
          })
        );
      }
    },
  });

  return {
    db: gestor.db,
    config,
    app,
    limpiar() {
      gestor.cerrar();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

async function conServidor(app, fn) {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

async function hacerLogin(baseUrl, username, password, prefijo = "/api") {
  const resp = await fetch(`${baseUrl}${prefijo}/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  const setCookie = resp.headers.get("set-cookie");
  const cookie = setCookie ? setCookie.split(";")[0] : "";
  return { resp, cookie, setCookie, cuerpo: await resp.json() };
}

describe("S6.3 — Autenticación, sesiones, CSRF, roles y proyecciones", () => {
  it("1. crearPrimerAdministrador crea admin inicial con scrypt y bloquea duplicados", async () => {
    const ctx = crearContextoApi();
    try {
      const r1 = await crearPrimerAdministrador({
        db: ctx.db,
        obtenerDatos: async () => ({
          nombre: "Admin Principal",
          username: "admin",
          password: "ClaveSegura123!",
        }),
      });
      assert.equal(r1.creado, true);
      assert.equal(r1.usuario.rol, "ADMINISTRADOR");
      assert.equal(r1.usuario.password_hash, undefined);

      const filaDb = ctx.db
        .prepare("SELECT password_hash FROM USUARIOS WHERE usuario_id = ?;")
        .get(r1.usuario.usuario_id);
      assert.ok(filaDb.password_hash.startsWith("scrypt$v1$32768$8$1$"));
      assert.ok(!filaDb.password_hash.includes("ClaveSegura123!"));

      const r2 = await crearPrimerAdministrador({
        db: ctx.db,
        obtenerDatos: async () => ({
          nombre: "Otro Admin",
          username: "admin2",
          password: "OtraClave123!",
        }),
      });
      assert.equal(r2.creado, false);
      assert.equal(r2.motivo, "ADMIN_EXISTENTE");
    } finally {
      ctx.limpiar();
    }
  });

  it("2. servicio de credenciales controla saturación de concurrencia (503 Retry-After: 1)", async () => {
    let liberar;
    const bloqueo = new Promise((resolve) => {
      liberar = resolve;
    });
    const servicio = crearServicioCredenciales({
      maxActivas: 4,
      maxCola: 8,
      ejecutorScrypt: async () => {
        await bloqueo;
        return Buffer.alloc(64, 1);
      },
    });

    const promesas = [];
    for (let i = 0; i < 12; i += 1) {
      promesas.push(servicio.hashPassword("clave-prueba"));
    }

    await assert.rejects(
      () => servicio.hashPassword("excedente"),
      (err) => err.statusCode === 503 && err.retryAfter === 1
    );

    liberar();
    await Promise.all(promesas);
  });

  it("3. login, cookies seguras, expiración, logout y revocación administrativa", async () => {
    let fechaActual = new Date("2026-12-24T08:00:00Z");
    const ctx = crearContextoApi({
      entorno: "test",
      ahora: () => fechaActual,
    });
    try {
      await crearPrimerAdministrador({
        db: ctx.db,
        obtenerDatos: async () => ({
          nombre: "Admin",
          username: "admin",
          password: "ClaveAdmin123!",
        }),
      });

      const servCred = crearServicioCredenciales();
      const hashOp = await servCred.hashPassword("ClaveOp123!");
      const repoUsr = crearRepositorioUsuarios(ctx.db);
      const op = repoUsr.crear({
        nombre: "Operador",
        username: "operador1",
        password_hash: hashOp,
        rol: "OPERADOR_OPERACIONES",
      });

      await conServidor(ctx.app, async (baseUrl) => {
        // Error genérico ante usuario inexistente o contraseña incorrecta
        const mal1 = await hacerLogin(baseUrl, "noexiste", "cualquiera");
        const mal2 = await hacerLogin(baseUrl, "admin", "incorrecta");
        assert.equal(mal1.resp.status, 401);
        assert.equal(mal2.resp.status, 401);
        assert.deepEqual(mal1.cuerpo, mal2.cuerpo);

        // Login correcto
        const okAdmin = await hacerLogin(baseUrl, "admin", "ClaveAdmin123!", "/api-reloj");
        assert.equal(okAdmin.resp.status, 200);
        assert.ok(okAdmin.setCookie.includes("HttpOnly"));
        assert.ok(okAdmin.setCookie.includes("SameSite=Lax"));
        assert.ok(okAdmin.setCookie.includes("Path=/"));

        const me = await fetch(`${baseUrl}/api-reloj/auth/me`, {
          headers: { cookie: okAdmin.cookie },
        });
        assert.equal(me.status, 200);

        // Login de operador y revocación por administrador
        const okOp = await hacerLogin(baseUrl, "operador1", "ClaveOp123!", "/api-reloj");
        const sesionesResp = await fetch(`${baseUrl}/api-reloj/sesiones?activas=1`, {
          headers: { cookie: okAdmin.cookie },
        });
        const sesionesJson = await sesionesResp.json();
        const sesionOp = sesionesJson.sesiones.find(
          (s) => s.usuario_id === op.usuario_id
        );

        const revResp = await fetch(
          `${baseUrl}/api-reloj/sesiones/${sesionOp.sesion_id}`,
          {
            method: "DELETE",
            headers: { cookie: okAdmin.cookie },
          }
        );
        assert.equal(revResp.status, 200);

        // Token revocado falla inmediatamente
        const meOpDespues = await fetch(`${baseUrl}/api-reloj/auth/me`, {
          headers: { cookie: okOp.cookie },
        });
        assert.equal(meOpDespues.status, 401);

        // Expiración a las 8h+1s
        fechaActual = new Date("2026-12-24T16:00:01Z");
        const meExpirado = await fetch(`${baseUrl}/api-reloj/auth/me`, {
          headers: { cookie: okAdmin.cookie },
        });
        assert.equal(meExpirado.status, 401);
      });
    } finally {
      ctx.limpiar();
    }
  });

  it("4. desactivar usuario revoca sus sesiones activas inmediatamente", async () => {
    const ctx = crearContextoApi();
    try {
      await crearPrimerAdministrador({
        db: ctx.db,
        obtenerDatos: async () => ({
          nombre: "Admin",
          username: "admin",
          password: "ClaveAdmin123!",
        }),
      });
      const servCred = crearServicioCredenciales();
      const op = crearRepositorioUsuarios(ctx.db).crear({
        nombre: "Operador",
        username: "op_desact",
        password_hash: await servCred.hashPassword("ClaveOp123!"),
        rol: "OPERADOR_OPERACIONES",
      });

      await conServidor(ctx.app, async (baseUrl) => {
        const loginAdmin = await hacerLogin(baseUrl, "admin", "ClaveAdmin123!");
        const loginOp = await hacerLogin(baseUrl, "op_desact", "ClaveOp123!");
        assert.equal(loginOp.resp.status, 200);

        const desact = await fetch(
          `${baseUrl}/api/usuarios/${op.usuario_id}/desactivar`,
          {
            method: "POST",
            headers: {
              cookie: loginAdmin.cookie,
              "content-type": "application/json",
            },
            body: "{}",
          }
        );
        assert.equal(desact.status, 200);

        const meOp = await fetch(`${baseUrl}/api/auth/me`, {
          headers: { cookie: loginOp.cookie },
        });
        assert.equal(meOp.status, 401);

        const reLogin = await hacerLogin(baseUrl, "op_desact", "ClaveOp123!");
        assert.equal(reLogin.resp.status, 401);
      });
    } finally {
      ctx.limpiar();
    }
  });

  it("5. aplica roles, proyecciones mínimas de CLIENTES/PRODUCTOS y aislamiento de PROMOTOR", async () => {
    const ctx = crearContextoApi();
    try {
      await crearPrimerAdministrador({
        db: ctx.db,
        obtenerDatos: async () => ({
          nombre: "Admin",
          username: "admin",
          password: "ClaveAdmin123!",
        }),
      });

      const servCred = crearServicioCredenciales();
      const repoProm = crearRepositorioPromotores(ctx.db);
      const p1 = repoProm.crear({ codigo_promotor: "PRM-001", nombre: "Prom 1" });
      const p2 = repoProm.crear({ codigo_promotor: "PRM-002", nombre: "Prom 2" });

      const repoUsr = crearRepositorioUsuarios(ctx.db);
      repoUsr.crear({
        nombre: "Operador",
        username: "operador",
        password_hash: await servCred.hashPassword("ClaveOp123!"),
        rol: "OPERADOR_OPERACIONES",
      });
      repoUsr.crear({
        nombre: "User Prom 1",
        username: "prom1",
        password_hash: await servCred.hashPassword("ClaveProm123!"),
        rol: "PROMOTOR",
        promotor_id: p1.promotor_id,
      });

      // Clientes activos e inactivos
      const repoCli = crearRepositorioClientes(ctx.db);
      repoCli.crear({
        codigo_cliente: "CLI-1",
        nombre: "Cliente Activo",
        telefono: "0414-9999999",
        direccion_predeterminada: "Calle Secreta",
        notas: "Nota interna",
        activo: 1,
      });
      repoCli.crear({
        codigo_cliente: "CLI-2",
        nombre: "Cliente Inactivo",
        activo: 0,
      });

      // Productos activos e inactivos
      const fam = crearRepositorioFamilias(ctx.db).crear({
        codigo_familia: "EMB",
        nombre: "Embutidos",
      });
      const repoProd = crearRepositorioProductos(ctx.db);
      repoProd.crear({
        sku: "GG-001",
        familia_id: fam.familia_id,
        tipo_producto: "PROPIO",
        nombre_comercial: "Jamón",
        unidad_inventario: "kilogramos",
        activo: 1,
      });
      repoProd.crear({
        sku: "GG-002",
        familia_id: fam.familia_id,
        tipo_producto: "ALIADO",
        nombre_comercial: "Queso Inactivo",
        unidad_inventario: "kilogramos",
        activo: 0,
      });

      // Mensajes, extracciones y pedidos de P1 y P2
      const repoMsg = crearRepositorioMensajes(ctx.db);
      const m1 = repoMsg.crearMensaje({
        canal: "SPA",
        promotor_id: p1.promotor_id,
        texto_original: "Pedido P1",
        referencia_temporal: "2026-12-24",
      });
      const m2 = repoMsg.crearMensaje({
        canal: "SPA",
        promotor_id: p2.promotor_id,
        texto_original: "Pedido P2",
        referencia_temporal: "2026-12-24",
      });
      const e1 = repoMsg.crearExtraccion({
        mensaje_id: m1.mensaje_id,
        estado: "EXITOSA",
        modelo_ia: "gemini",
      });
      const e2 = repoMsg.crearExtraccion({
        mensaje_id: m2.mensaje_id,
        estado: "EXITOSA",
        modelo_ia: "gemini",
      });
      const admin = repoUsr.listarPorRol("ADMINISTRADOR")[0];
      repoMsg.seleccionarExtraccionVigente({
        mensaje_id: m1.mensaje_id,
        extraccion_seleccionada_id: e1.extraccion_id,
        seleccionada_por_usuario_id: admin.usuario_id,
      });
      repoMsg.seleccionarExtraccionVigente({
        mensaje_id: m2.mensaje_id,
        extraccion_seleccionada_id: e2.extraccion_id,
        seleccionada_por_usuario_id: admin.usuario_id,
      });

      const repoPed = crearRepositorioPedidos(ctx.db);
      repoPed.crear({
        codigo_pedido: "PED-P1",
        promotor_codigo: "PRM-001",
        fecha_pedido: "2026-12-24",
        extraccion_id: e1.extraccion_id,
      });
      repoPed.crear({
        codigo_pedido: "PED-P2",
        promotor_codigo: "PRM-002",
        fecha_pedido: "2026-12-24",
        extraccion_id: e2.extraccion_id,
      });

      await conServidor(ctx.app, async (baseUrl) => {
        const loginProm = await hacerLogin(baseUrl, "prom1", "ClaveProm123!");
        const loginOp = await hacerLogin(baseUrl, "operador", "ClaveOp123!");

        // PROMOTOR solo ve clientes activos y campos permitidos
        const cliResp = await fetch(`${baseUrl}/api/clientes`, {
          headers: { cookie: loginProm.cookie },
        });
        const cliJson = await cliResp.json();
        assert.equal(cliJson.clientes.length, 1);
        assert.deepEqual(Object.keys(cliJson.clientes[0]).sort(), [
          "activo",
          "cliente_id",
          "codigo_cliente",
          "nombre",
        ]);
        assert.equal(cliJson.clientes[0].telefono, undefined);
        assert.equal(cliJson.clientes[0].direccion_predeterminada, undefined);
        assert.equal(cliJson.clientes[0].notas, undefined);

        // PROMOTOR solo ve productos activos y campos permitidos
        const prodResp = await fetch(`${baseUrl}/api/productos`, {
          headers: { cookie: loginProm.cookie },
        });
        const prodJson = await prodResp.json();
        assert.equal(prodJson.productos.length, 1);
        assert.equal(prodJson.productos[0].tipo_producto, undefined);
        assert.equal(prodJson.productos[0].sku, "GG-001");

        // PROMOTOR solo ve sus propios pedidos e historial
        const pedResp = await fetch(
          `${baseUrl}/api/pedidos?promotor_codigo=PRM-002`,
          { headers: { cookie: loginProm.cookie } }
        );
        const pedJson = await pedResp.json();
        assert.equal(pedJson.pedidos.length, 1);
        assert.equal(pedJson.pedidos[0].codigo_pedido, "PED-P1");

        const histProm = await fetch(`${baseUrl}/api/historial`, {
          headers: { cookie: loginProm.cookie },
        });
        const histPromJson = await histProm.json();
        assert.equal(histPromJson.historial.mensajes.length, 1);
        assert.equal(histPromJson.historial.pedidos.length, 1);

        // PROMOTOR envía mensaje: aunque envíe PRM-002 en body, se atribuye a PRM-001
        const msgProm = await fetch(`${baseUrl}/api/mensajes`, {
          method: "POST",
          headers: {
            cookie: loginProm.cookie,
            "content-type": "application/json",
            "idempotency-key": "test-auth-msg-1",
          },
          body: JSON.stringify({
            texto_original: "Nuevo pedido",
            promotor_codigo: "PRM-002",
          }),
        });
        assert.equal(msgProm.status, 201);
        const msgPromJson = await msgProm.json();
        assert.equal(msgPromJson.mensaje.codigo_promotor, "PRM-001");

        // PROMOTOR bloqueado en selección de extracción y administración
        const selProm = await fetch(
          `${baseUrl}/api/mensajes/${m1.mensaje_id}/seleccionar-extraccion`,
          {
            method: "POST",
            headers: {
              cookie: loginProm.cookie,
              "content-type": "application/json",
            },
            body: JSON.stringify({ extraccion_id: e1.extraccion_id }),
          }
        );
        assert.equal(selProm.status, 403);

        // OPERADOR puede hacer recepción asistida y rechaza promotor inválido antes de Gemini
        const msgOpInv = await fetch(`${baseUrl}/api/mensajes`, {
          method: "POST",
          headers: {
            cookie: loginOp.cookie,
            "content-type": "application/json",
            "idempotency-key": "test-auth-msg-2",
          },
          body: JSON.stringify({
            texto_original: "Pedido asistido",
            promotor_codigo: "PRM-999",
          }),
        });
        assert.equal(msgOpInv.status, 400);
        assert.equal((await msgOpInv.json()).error.codigo, "PROMOTOR_INVALIDO");

        const msgOpOk = await fetch(`${baseUrl}/api/mensajes`, {
          method: "POST",
          headers: {
            cookie: loginOp.cookie,
            "content-type": "application/json",
            "idempotency-key": "test-auth-msg-3",
          },
          body: JSON.stringify({
            texto_original: "Pedido asistido válido",
            promotor_codigo: "PRM-002",
          }),
        });
        assert.equal(msgOpOk.status, 201);

        // OPERADOR bloqueado en /api/usuarios
        const usrOp = await fetch(`${baseUrl}/api/usuarios`, {
          headers: { cookie: loginOp.cookie },
        });
        assert.equal(usrOp.status, 403);
      });
    } finally {
      ctx.limpiar();
    }
  });

  it("6. protege CSRF (Origin, Referer, DELETE con/sin cuerpo) y aplica rate limit en login", async () => {
    const ctx = crearContextoApi({ entorno: "development" });
    try {
      await crearPrimerAdministrador({
        db: ctx.db,
        obtenerDatos: async () => ({
          nombre: "Admin",
          username: "admin",
          password: "ClaveAdmin123!",
        }),
      });

      await conServidor(ctx.app, async (baseUrl) => {
        // Sin Origin ni Referer en development -> 403 CSRF
        const sinOrigen = await fetch(`${baseUrl}/api/auth/logout`, {
          method: "POST",
        });
        assert.equal(sinOrigen.status, 403);

        // Origin externo -> 403 CSRF
        const origenExt = await fetch(`${baseUrl}/api/auth/logout`, {
          method: "POST",
          headers: { origin: "https://evil.example" },
        });
        assert.equal(origenExt.status, 403);

        // Referer válido permite mutación; login con Origin válido funciona
        const loginOk = await fetch(`${baseUrl}/api/auth/login`, {
          method: "POST",
          headers: {
            origin: "http://localhost:5173",
            "content-type": "application/json",
          },
          body: JSON.stringify({ username: "admin", password: "ClaveAdmin123!" }),
        });
        assert.equal(loginOk.status, 200);
        const cookie = loginOk.headers.get("set-cookie").split(";")[0];

        // DELETE con cuerpo rechazado (400) y DELETE sin cuerpo con Referer válido permitido
        const delConCuerpo = await fetch(`${baseUrl}/api/sesiones/999`, {
          method: "DELETE",
          headers: {
            cookie,
            referer: "http://localhost:5173/admin",
            "content-type": "application/json",
          },
          body: JSON.stringify({ extra: true }),
        });
        assert.equal(delConCuerpo.status, 400);

        const delSinCuerpo = await fetch(`${baseUrl}/api/sesiones/999`, {
          method: "DELETE",
          headers: {
            cookie,
            referer: "http://localhost:5173/admin",
          },
        });
        assert.equal(delSinCuerpo.status, 404);

        // Content-Type no JSON con cuerpo -> 415
        const formLogin = await fetch(`${baseUrl}/api/auth/login`, {
          method: "POST",
          headers: {
            origin: "http://localhost:5173",
            "content-type": "application/x-www-form-urlencoded",
          },
          body: "username=admin&password=x",
        });
        assert.equal(formLogin.status, 415);

        // Rate limit: 10 intentos fallidos -> 11ro devuelve 429
        for (let i = 0; i < 10; i += 1) {
          const r = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: {
              origin: "http://localhost:5173",
              "content-type": "application/json",
            },
            body: JSON.stringify({ username: "atacado", password: "mal" }),
          });
          assert.equal(r.status, 401);
        }

        const bloqueado = await fetch(`${baseUrl}/api/auth/login`, {
          method: "POST",
          headers: {
            origin: "http://localhost:5173",
            "content-type": "application/json",
          },
          body: JSON.stringify({ username: "atacado", password: "mal" }),
        });
        assert.equal(bloqueado.status, 429);
      });
    } finally {
      ctx.limpiar();
    }
  });
});
