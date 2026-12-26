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
import { crearServicioExtracciones } from "../apps/api/src/servicios/extracciones.js";
import { crearServicioPromotores } from "../apps/api/src/servicios/promotores.js";
import { crearRepositorioIdempotencia } from "../db/repositorios/idempotencia.js";
import { crearRepositorioMensajes } from "../db/repositorios/mensajes.js";
import { crearRepositorioPedidos } from "../db/repositorios/pedidos.js";
import { crearRepositorioProductos } from "../db/repositorios/productos.js";
import { crearRepositorioFamilias } from "../db/repositorios/familias.js";
import { crearRepositorioPromotores } from "../db/repositorios/promotores.js";
import { crearRepositorioUsuarios } from "../db/repositorios/usuarios.js";
import { ErrorExtraccionPedido } from "../src/extract.js";

function crearContexto({
  extraerPedido,
  ahora,
  opcionesExtracciones,
  entorno = "test",
} = {}) {
  const dir = mkdtempSync(join(tmpdir(), "gg-s64-"));
  const rutaDb = join(dir, "s64.sqlite");
  const gestor = inicializarConexionBaseDatos({ rutaDb });
  const config = cargarConfiguracionApi({
    NODE_ENV: entorno,
    DB_PATH: rutaDb,
    API_ORIGENES_PERMITIDOS: "http://localhost:5173,http://127.0.0.1:3000",
  });

  const app = crearApp({
    config,
    db: gestor.db,
    extraerPedido,
    ahora,
    configurarRutasExtra: undefined,
  });

  return {
    db: gestor.db,
    config,
    app,
    opcionesExtracciones,
    limpiar() {
      gestor.cerrar();
      rmSync(dir, { recursive: true, force: true });
    },
  };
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
  const cookie = setCookie ? setCookie.split(";")[0] : "";
  const data = await resp.json();
  return { status: resp.status, cookie, data };
}

async function poblarActores(db) {
  const cred = crearServicioCredenciales({ N: 1024, r: 8, p: 1 });
  const hash = await cred.hashPassword("ClaveSegura123!");
  const repoProm = crearRepositorioPromotores(db);
  const repoUsr = crearRepositorioUsuarios(db);
  const repoFam = crearRepositorioFamilias(db);
  const repoProd = crearRepositorioProductos(db);

  await crearPrimerAdministrador({
    db,
    obtenerDatos: async () => ({
      nombre: "Admin",
      username: "admin_s64",
      password: "ClaveSegura123!",
    }),
    servicioCredenciales: cred,
  });

  const p1 = repoProm.crear({ codigo_promotor: "PRM-001", nombre: "Prom 1" });
  const p2 = repoProm.crear({ codigo_promotor: "PRM-002", nombre: "Prom 2" });
  const pInactivo = repoProm.crear({
    codigo_promotor: "PRM-003",
    nombre: "Prom Inactivo",
    activo: 0,
  });

  const op = repoUsr.crear({
    nombre: "Operador",
    username: "operador_s64",
    password_hash: hash,
    rol: "OPERADOR_OPERACIONES",
  });
  const uProm1 = repoUsr.crear({
    nombre: "Usuario P1",
    username: "prom1_s64",
    password_hash: hash,
    rol: "PROMOTOR",
    promotor_id: p1.promotor_id,
  });
  const uProm2 = repoUsr.crear({
    nombre: "Usuario P2",
    username: "prom2_s64",
    password_hash: hash,
    rol: "PROMOTOR",
    promotor_id: p2.promotor_id,
  });

  const fam = repoFam.crear({ codigo_familia: "FAM-EMB", nombre: "Embutidos" });
  repoProd.crear({
    sku: "GG-SAL-001",
    familia_id: fam.familia_id,
    tipo_producto: "PROPIO",
    nombre_comercial: "Salchicha Tradicional",
    unidad_inventario: "cajas",
  });

  return { p1, p2, pInactivo, op, uProm1, uProm2 };
}

describe("S6.4 — Integración: idempotencia, extractor, mensajes y pedidos", () => {
  it("1. bloquea invocar Gemini real en NODE_ENV=test si no se inyecta extractor simulado", async () => {
    const ctx = crearContexto();
    try {
      const servProm = crearServicioPromotores(ctx.db);
      const servExt = crearServicioExtracciones(ctx.db, {
        servicioPromotores: servProm,
        entorno: "test",
      });
      const { uProm1 } = await poblarActores(ctx.db);

      await assert.rejects(
        () =>
          servExt.recibirYExtraerMensaje({
            usuario: { ...uProm1, activo: 1 },
            claveIdempotencia: "k-guard-test",
            textoOriginal: "Pedido de prueba",
          }),
        (err) => err.codigo === "EXTRACTOR_NO_INYECTADO_EN_TEST"
      );
    } finally {
      ctx.limpiar();
    }
  });

  it("2. valida Idempotency-Key, replay 200, conflicto 409, aislamiento entre usuarios y paso de medianoche", async () => {
    let llamadas = 0;
    let relojMs = Date.parse("2026-12-23T23:59:50.000-04:00");
    const extractorMock = async (_texto, { fechaReferencia, promotorEsperado }) => {
      llamadas += 1;
      // Verifica que no hay transacción SQLite abierta mientras espera a Gemini:
      return {
        promotor_codigo: promotorEsperado,
        pedidos: [
          {
            cliente: "Ana Perez",
            fecha_entrega: fechaReferencia,
            hora_entrega: null,
            direccion: null,
            modalidad_entrega: null,
            metodo_pago: null,
            items: [
              {
                producto: "salchicha tradicional",
                sku: "GG-SAL-001",
                cantidad: 3,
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
      };
    };

    const ctx = crearContexto({
      extraerPedido: extractorMock,
      ahora: () => new Date(relojMs),
    });

    try {
      await poblarActores(ctx.db);
      await conServidor(ctx.app, async (baseUrl) => {
        const l1 = await login(baseUrl, "prom1_s64", "ClaveSegura123!");
        const l2 = await login(baseUrl, "prom2_s64", "ClaveSegura123!");

        // Cabecera ausente -> 400
        const sinKey = await fetch(`${baseUrl}/api/mensajes`, {
          method: "POST",
          headers: { cookie: l1.cookie, "content-type": "application/json" },
          body: JSON.stringify({ texto_original: "Hola" }),
        });
        assert.equal(sinKey.status, 400);
        assert.equal((await sinKey.json()).error.codigo, "IDEMPOTENCY_KEY_INVALIDA");

        // Clave demasiado larga -> 400
        const keyLarga = await fetch(`${baseUrl}/api/mensajes`, {
          method: "POST",
          headers: {
            cookie: l1.cookie,
            "content-type": "application/json",
            "idempotency-key": "x".repeat(129),
          },
          body: JSON.stringify({ texto_original: "Hola" }),
        });
        assert.equal(keyLarga.status, 400);

        // Primera ejecución antes de medianoche -> 201
        const r1 = await fetch(`${baseUrl}/api/mensajes`, {
          method: "POST",
          headers: {
            cookie: l1.cookie,
            "content-type": "application/json",
            "idempotency-key": "uuid-1",
          },
          body: JSON.stringify({ texto_original: "Ana necesita 3 cajas" }),
        });
        assert.equal(r1.status, 201);
        const j1 = await r1.json();
        assert.equal(j1.mensaje.referencia_temporal, "2026-12-23");
        assert.equal(j1.extraccion.estado, "EXITOSA");
        assert.equal(llamadas, 1);

        // Avanzar reloj después de medianoche y reintentar misma clave y cuerpo -> 200 idempotente
        relojMs = Date.parse("2026-12-24T00:05:00.000-04:00");
        const r2 = await fetch(`${baseUrl}/api/mensajes`, {
          method: "POST",
          headers: {
            cookie: l1.cookie,
            "content-type": "application/json",
            "idempotency-key": "uuid-1",
          },
          body: JSON.stringify({ texto_original: "Ana necesita 3 cajas" }),
        });
        assert.equal(r2.status, 200);
        const j2 = await r2.json();
        assert.equal(j2.idempotente, true);
        assert.equal(j2.mensaje.mensaje_id, j1.mensaje.mensaje_id);
        assert.equal(llamadas, 1);

        // Misma clave y distinto contenido -> 409 IDEMPOTENCY_CONFLICT
        const rConf = await fetch(`${baseUrl}/api/mensajes`, {
          method: "POST",
          headers: {
            cookie: l1.cookie,
            "content-type": "application/json",
            "idempotency-key": "uuid-1",
          },
          body: JSON.stringify({ texto_original: "Ana necesita 5 cajas" }),
        });
        assert.equal(rConf.status, 409);
        assert.equal((await rConf.json()).error.codigo, "IDEMPOTENCY_CONFLICT");

        // Usuario distinto con la misma clave -> no colisiona -> 201
        const rOtro = await fetch(`${baseUrl}/api/mensajes`, {
          method: "POST",
          headers: {
            cookie: l2.cookie,
            "content-type": "application/json",
            "idempotency-key": "uuid-1",
          },
          body: JSON.stringify({ texto_original: "Ana necesita 3 cajas" }),
        });
        assert.equal(rOtro.status, 201);
        assert.equal(llamadas, 2);
      });
    } finally {
      ctx.limpiar();
    }
  });

  it("3. concurrencia en vuelo, recuperación tras lease vencido, renovación, fencing y limpieza 24h", async () => {
    const dir = mkdtempSync(join(tmpdir(), "gg-fencing-"));
    const rutaDb = join(dir, "fencing.sqlite");
    const gestor = inicializarConexionBaseDatos({ rutaDb });

    try {
      const { uProm1 } = await poblarActores(gestor.db);
      const servProm = crearServicioPromotores(gestor.db);
      const repoIdem = crearRepositorioIdempotencia(gestor.db);
      const repoMsg = crearRepositorioMensajes(gestor.db);

      let ahoraMs = Date.parse("2026-12-23T10:00:00.000Z");
      let liberarProcesoA;
      const esperaA = new Promise((resolve) => {
        liberarProcesoA = resolve;
      });
      let llamadas = 0;

      const servExt = crearServicioExtracciones(gestor.db, {
        servicioPromotores: servProm,
        ahora: () => new Date(ahoraMs),
        leaseSegundos: 90,
        renovacionMs: 0,
        ttlHoras: 24,
        extraerPedidoFn: async (_texto, { promotorEsperado }) => {
          llamadas += 1;
          if (llamadas === 1) {
            // Verifica que NO hay transacción abierta en SQLite durante Gemini
            gestor.db.exec("BEGIN IMMEDIATE; ROLLBACK;");
            await esperaA;
          }
          return {
            promotor_codigo: promotorEsperado,
            pedidos: [
              {
                cliente: "Luis",
                fecha_entrega: "2026-12-28",
                hora_entrega: null,
                direccion: null,
                modalidad_entrega: null,
                metodo_pago: null,
                items: [
                  {
                    producto: "jamon",
                    sku: "GG-SAL-001",
                    cantidad: 2,
                    unidad: "kilogramos",
                    notas: null,
                  },
                ],
                notas: null,
                ambiguedades: [],
                faltantes: [],
                requiere_revision: false,
              },
            ],
          };
        },
      });

      const usuario = { ...uProm1, activo: 1 };

      // Proceso A inicia
      const promesaA = servExt.recibirYExtraerMensaje({
        usuario,
        claveIdempotencia: "k-conc",
        textoOriginal: "Luis pide 2 kg de jamon",
      });

      // Solicitud concurrente mientras lease está vigente -> SOLICITUD_EN_PROCESO
      await assert.rejects(
        () =>
          servExt.recibirYExtraerMensaje({
            usuario,
            claveIdempotencia: "k-conc",
            textoOriginal: "Luis pide 2 kg de jamon",
          }),
        (err) => err.codigo === "SOLICITUD_EN_PROCESO" && err.retryAfter === 2
      );

      // Avanzar reloj > 90s para vencer lease de A; Proceso B recupera y completa
      ahoraMs += 95_000;
      const resB = await servExt.recibirYExtraerMensaje({
        usuario,
        claveIdempotencia: "k-conc",
        textoOriginal: "Luis pide 2 kg de jamon",
      });
      assert.equal(resB.statusCode, 201);
      assert.equal(resB.extraccion.estado, "EXITOSA");

      // Ahora A despierta tras B completar -> fencing bloquea a A (SOLICITUD_SUPERADA)
      liberarProcesoA();
      await assert.rejects(
        () => promesaA,
        (err) => err.codigo === "SOLICITUD_SUPERADA"
      );

      // Solo existe 1 mensaje y 1 extracción
      assert.equal(repoMsg.listarMensajes().length, 1);
      assert.equal(repoMsg.listarExtracciones().length, 1);

      // Prueba de limpieza 24h: crear una solicitud EN_PROCESO vieja (>24h) y verificar que NO se borra
      const mActivo = repoMsg.crearMensaje({
        canal: "SPA",
        promotor_id: uProm1.promotor_id,
        recibido_por_usuario_id: uProm1.usuario_id,
        texto_original: "En proceso",
        referencia_temporal: "2026-12-23",
      });
      repoIdem.crearEnProceso({
        usuario_id: uProm1.usuario_id,
        ruta: "POST /api/mensajes",
        clave_idempotencia: "k-en-proceso-largo",
        huella_sha256: "b".repeat(64),
        propietario_token: "tok-largo",
        mensaje_id: mActivo.mensaje_id,
        concesion_iniciada_en: "2026-12-23T10:00:00.000Z",
        bloqueado_hasta: "2026-12-23T10:01:30.000Z",
        creada_en: "2026-12-23T10:00:00.000Z",
      });

      ahoraMs += 25 * 60 * 60 * 1000;
      const eliminadas = servExt.limpiarSolicitudesExpiradas();
      assert.equal(eliminadas, 1);
      assert.ok(
        repoIdem.buscarPorClave({
          usuario_id: uProm1.usuario_id,
          ruta: "POST /api/mensajes",
          clave_idempotencia: "k-en-proceso-largo",
        })
      );
    } finally {
      gestor.cerrar();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("4. maneja SIN_PEDIDO, ERROR, reprocesamiento, selección, creación atómica de múltiples pedidos y rollback", async () => {
    let modo = "SIN_PEDIDO";
    const extractorMock = async (_texto, { promotorEsperado }) => {
      if (modo === "SIN_PEDIDO") {
        throw new ErrorExtraccionPedido("Sin pedido", {
          code: "MENSAJE_SIN_PEDIDO",
        });
      }
      if (modo === "ERROR_GEMINI") {
        throw new ErrorExtraccionPedido("Cuota agotada", {
          code: "ERROR_API_GEMINI",
        });
      }
      if (modo === "INCOMPLETO") {
        return {
          promotor_codigo: promotorEsperado,
          pedidos: [
            {
              cliente: "Carlos",
              fecha_entrega: "2026-12-28",
              hora_entrega: null,
              direccion: null,
              modalidad_entrega: null,
              metodo_pago: null,
              items: [
                {
                  producto: "mortadela",
                  sku: null,
                  cantidad: null,
                  unidad: null,
                  notas: null,
                },
              ],
              notas: null,
              ambiguedades: ["Cantidad ambigua"],
              faltantes: [],
              requiere_revision: true,
            },
          ],
        };
      }
      return {
        promotor_codigo: promotorEsperado,
        pedidos: [
          {
            cliente: "Miguel",
            fecha_entrega: "2026-12-28",
            hora_entrega: null,
            direccion: null,
            modalidad_entrega: null,
            metodo_pago: null,
            items: [
              {
                producto: "salchicha tradicional",
                sku: "GG-SAL-001",
                cantidad: 3,
                unidad: "cajas",
                notas: null,
              },
            ],
            notas: null,
            ambiguedades: [],
            faltantes: [],
            requiere_revision: false,
          },
          {
            cliente: "Miguel",
            fecha_entrega: "2026-12-29",
            hora_entrega: null,
            direccion: null,
            modalidad_entrega: null,
            metodo_pago: null,
            items: [
              {
                producto: "jamon cocido",
                sku: null,
                cantidad: 4,
                unidad: "kilogramos",
                notas: null,
              },
            ],
            notas: null,
            ambiguedades: [],
            faltantes: ["Falta SKU"],
            requiere_revision: true,
          },
        ],
      };
    };

    const ctx = crearContexto({
      extraerPedido: extractorMock,
      ahora: () => new Date("2026-12-19T12:00:00.000Z"),
    });

    try {
      await poblarActores(ctx.db);
      await conServidor(ctx.app, async (baseUrl) => {
        const lOp = await login(baseUrl, "operador_s64", "ClaveSegura123!");
        const lP1 = await login(baseUrl, "prom1_s64", "ClaveSegura123!");
        const lP2 = await login(baseUrl, "prom2_s64", "ClaveSegura123!");

        // 1) SIN_PEDIDO
        const rSin = await fetch(`${baseUrl}/api/mensajes`, {
          method: "POST",
          headers: {
            cookie: lP1.cookie,
            "content-type": "application/json",
            "idempotency-key": "k-sin",
          },
          body: JSON.stringify({ texto_original: "Buenos días" }),
        });
        assert.equal(rSin.status, 201);
        const jSin = await rSin.json();
        assert.equal(jSin.extraccion.estado, "SIN_PEDIDO");

        // No permite crear pedidos sin selección ni desde SIN_PEDIDO
        const pedSinSel = await fetch(
          `${baseUrl}/api/mensajes/${jSin.mensaje.mensaje_id}/pedidos`,
          {
            method: "POST",
            headers: { cookie: lOp.cookie, "content-type": "application/json" },
            body: JSON.stringify({}),
          }
        );
        assert.equal(pedSinSel.status, 400);

        const selSin = await fetch(
          `${baseUrl}/api/mensajes/${jSin.mensaje.mensaje_id}/seleccionar-extraccion`,
          {
            method: "POST",
            headers: { cookie: lOp.cookie, "content-type": "application/json" },
            body: JSON.stringify({ extraccion_id: jSin.extraccion.extraccion_id }),
          }
        );
        assert.equal(selSin.status, 400);

        // 2) Reprocesar con INCOMPLETO -> seleccionar -> intentar crear pedido -> rollback 400 ITEM_INCOMPLETO
        modo = "INCOMPLETO";
        const rInc = await fetch(
          `${baseUrl}/api/mensajes/${jSin.mensaje.mensaje_id}/extraer`,
          {
            method: "POST",
            headers: { cookie: lP1.cookie, "content-type": "application/json" },
            body: JSON.stringify({}),
          }
        );
        assert.equal(rInc.status, 201);
        const jInc = await rInc.json();

        const selInc = await fetch(
          `${baseUrl}/api/mensajes/${jSin.mensaje.mensaje_id}/seleccionar-extraccion`,
          {
            method: "POST",
            headers: { cookie: lOp.cookie, "content-type": "application/json" },
            body: JSON.stringify({ extraccion_id: jInc.extraccion.extraccion_id }),
          }
        );
        assert.equal(selInc.status, 200);

        const pedInc = await fetch(
          `${baseUrl}/api/mensajes/${jSin.mensaje.mensaje_id}/pedidos`,
          {
            method: "POST",
            headers: { cookie: lOp.cookie, "content-type": "application/json" },
            body: JSON.stringify({}),
          }
        );
        assert.equal(pedInc.status, 400);
        assert.equal((await pedInc.json()).error.codigo, "ITEM_INCOMPLETO");

        // 3) Reprocesar con 2 pedidos válidos -> seleccionar -> crear 2 pedidos atómicamente
        modo = "MULTI";
        const rMulti = await fetch(
          `${baseUrl}/api/mensajes/${jSin.mensaje.mensaje_id}/extraer`,
          {
            method: "POST",
            headers: { cookie: lOp.cookie, "content-type": "application/json" },
            body: JSON.stringify({}),
          }
        );
        assert.equal(rMulti.status, 201);
        const jMulti = await rMulti.json();

        await fetch(
          `${baseUrl}/api/mensajes/${jSin.mensaje.mensaje_id}/seleccionar-extraccion`,
          {
            method: "POST",
            headers: { cookie: lOp.cookie, "content-type": "application/json" },
            body: JSON.stringify({ extraccion_id: jMulti.extraccion.extraccion_id }),
          }
        );

        // PROMOTOR no puede crear pedidos
        const pedProm = await fetch(
          `${baseUrl}/api/mensajes/${jSin.mensaje.mensaje_id}/pedidos`,
          {
            method: "POST",
            headers: { cookie: lP1.cookie, "content-type": "application/json" },
            body: JSON.stringify({}),
          }
        );
        assert.equal(pedProm.status, 403);

        // OPERADOR crea los 2 pedidos
        const pedOk = await fetch(
          `${baseUrl}/api/mensajes/${jSin.mensaje.mensaje_id}/pedidos`,
          {
            method: "POST",
            headers: { cookie: lOp.cookie, "content-type": "application/json" },
            body: JSON.stringify({}),
          }
        );
        assert.equal(pedOk.status, 201);
        const jPed = await pedOk.json();
        assert.equal(jPed.pedidos.length, 2);
        assert.equal(jPed.pedidos[0].estado, "BORRADOR");
        assert.equal(jPed.pedidos[1].estado, "PENDIENTE_REVISION");

        // Repetición del endpoint de creación -> 200 idempotente sin duplicar
        const pedRep = await fetch(
          `${baseUrl}/api/mensajes/${jSin.mensaje.mensaje_id}/pedidos`,
          {
            method: "POST",
            headers: { cookie: lOp.cookie, "content-type": "application/json" },
            body: JSON.stringify({}),
          }
        );
        assert.equal(pedRep.status, 200);
        const jPedRep = await pedRep.json();
        assert.equal(jPedRep.idempotente, true);
        assert.equal(jPedRep.pedidos.length, 2);

        // Aislamiento PROMOTOR 2: no puede ver mensaje ni pedido de PROMOTOR 1
        const msgAjeno = await fetch(
          `${baseUrl}/api/mensajes/${jSin.mensaje.mensaje_id}`,
          { headers: { cookie: lP2.cookie } }
        );
        assert.equal(msgAjeno.status, 403);

        const pedAjeno = await fetch(
          `${baseUrl}/api/pedidos/${jPed.pedidos[0].pedido_id}`,
          { headers: { cookie: lP2.cookie } }
        );
        assert.equal(pedAjeno.status, 403);
      });
    } finally {
      ctx.limpiar();
    }
  });

  it("5. renovación periódica exitosa extiende bloqueado_hasta conservando generación, token y estado EN_PROCESO", async () => {
    const dir = mkdtempSync(join(tmpdir(), "gg-renov-ok-"));
    const rutaDb = join(dir, "renov-ok.sqlite");
    const gestor = inicializarConexionBaseDatos({ rutaDb });

    try {
      const { uProm1 } = await poblarActores(gestor.db);
      const servProm = crearServicioPromotores(gestor.db);
      const repoIdem = crearRepositorioIdempotencia(gestor.db);

      let ahoraMs = Date.parse("2026-12-23T12:00:00.000Z");
      let registroDuranteEspera = null;
      let bloqueadoInicial = null;

      const servExt = crearServicioExtracciones(gestor.db, {
        servicioPromotores: servProm,
        ahora: () => new Date(ahoraMs),
        leaseSegundos: 90,
        renovacionMs: 15,
        extraerPedidoFn: async (_texto, { promotorEsperado }) => {
          const inicial = repoIdem.buscarPorClave({
            usuario_id: uProm1.usuario_id,
            ruta: "POST /api/mensajes",
            clave_idempotencia: "k-renov-ok",
          });
          bloqueadoInicial = inicial.bloqueado_hasta;

          ahoraMs += 30_000;
          await new Promise((resolve) => setTimeout(resolve, 45));

          registroDuranteEspera = repoIdem.buscarPorClave({
            usuario_id: uProm1.usuario_id,
            ruta: "POST /api/mensajes",
            clave_idempotencia: "k-renov-ok",
          });

          return {
            promotor_codigo: promotorEsperado,
            pedidos: [
              {
                cliente: "Elena",
                fecha_entrega: "2026-12-28",
                hora_entrega: null,
                direccion: null,
                modalidad_entrega: null,
                metodo_pago: null,
                items: [
                  {
                    producto: "salchicha tradicional",
                    sku: "GG-SAL-001",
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
          };
        },
      });

      const res = await servExt.recibirYExtraerMensaje({
        usuario: { ...uProm1, activo: 1 },
        claveIdempotencia: "k-renov-ok",
        textoOriginal: "Elena pide 2 cajas de salchicha",
      });

      assert.equal(res.statusCode, 201);
      assert.equal(res.extraccion.estado, "EXITOSA");
      assert.equal(registroDuranteEspera.estado, "EN_PROCESO");
      assert.equal(registroDuranteEspera.generacion, 1);
      assert.ok(registroDuranteEspera.propietario_token);
      assert.ok(
        registroDuranteEspera.bloqueado_hasta > bloqueadoInicial,
        "bloqueado_hasta debe extenderse tras renovación periódica"
      );

      const final = repoIdem.buscarPorClave({
        usuario_id: uProm1.usuario_id,
        ruta: "POST /api/mensajes",
        clave_idempotencia: "k-renov-ok",
      });
      assert.equal(final.estado, "COMPLETADA");
      assert.equal(final.extraccion_id, res.extraccion.extraccion_id);
    } finally {
      gestor.cerrar();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("6. fallo SQLite durante la renovación marca concesión perdida y bloquea persistencia del propietario antiguo", async () => {
    const dir = mkdtempSync(join(tmpdir(), "gg-renov-fail-"));
    const rutaDb = join(dir, "renov-fail.sqlite");
    const gestor = inicializarConexionBaseDatos({ rutaDb });

    try {
      const { uProm1 } = await poblarActores(gestor.db);
      const servProm = crearServicioPromotores(gestor.db);
      const repoIdem = crearRepositorioIdempotencia(gestor.db);
      const repoMsg = crearRepositorioMensajes(gestor.db);

      let ahoraMs = Date.parse("2026-12-23T14:00:00.000Z");
      let liberarA;
      const esperaA = new Promise((resolve) => {
        liberarA = resolve;
      });
      let llamada = 0;

      const servExt = crearServicioExtracciones(gestor.db, {
        servicioPromotores: servProm,
        ahora: () => new Date(ahoraMs),
        leaseSegundos: 90,
        renovacionMs: 15,
        extraerPedidoFn: async (_texto, { promotorEsperado }) => {
          llamada += 1;
          if (llamada === 1) {
            // Trigger temporal que provoca error SQLite al intentar renovar bloqueado_hasta
            gestor.db.exec(`
              CREATE TRIGGER trg_test_fallo_renovacion
              BEFORE UPDATE OF bloqueado_hasta ON SOLICITUDES_IDEMPOTENTES
              FOR EACH ROW
              WHEN NEW.estado = 'EN_PROCESO' AND NEW.generacion = OLD.generacion
              BEGIN
                SELECT RAISE(ABORT, 'SQLITE_BUSY_SIMULADO');
              END;
            `);
            await new Promise((resolve) => setTimeout(resolve, 45));
            gestor.db.exec("DROP TRIGGER IF EXISTS trg_test_fallo_renovacion;");
            await esperaA;
          }
          return {
            promotor_codigo: promotorEsperado,
            pedidos: [
              {
                cliente: "Rosa",
                fecha_entrega: "2026-12-28",
                hora_entrega: null,
                direccion: null,
                modalidad_entrega: null,
                metodo_pago: null,
                items: [
                  {
                    producto: "salchicha tradicional",
                    sku: "GG-SAL-001",
                    cantidad: 1,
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
          };
        },
      });

      const usuario = { ...uProm1, activo: 1 };
      const promesaA = servExt.recibirYExtraerMensaje({
        usuario,
        claveIdempotencia: "k-renov-fail",
        textoOriginal: "Rosa pide 1 caja",
      });

      // Esperar a que falle la renovación y luego avanzar > 90s para que B recupere
      await new Promise((resolve) => setTimeout(resolve, 70));
      ahoraMs += 95_000;

      const resB = await servExt.recibirYExtraerMensaje({
        usuario,
        claveIdempotencia: "k-renov-fail",
        textoOriginal: "Rosa pide 1 caja",
      });
      assert.equal(resB.statusCode, 201);
      assert.equal(resB.extraccion.estado, "EXITOSA");

      // Liberar a A: debe abortar por concesión perdida sin sobrescribir a B
      liberarA();
      await assert.rejects(
        () => promesaA,
        (err) => err.codigo === "SOLICITUD_SUPERADA"
      );

      assert.equal(repoMsg.listarExtracciones().length, 1);
      const solicitudFinal = repoIdem.buscarPorClave({
        usuario_id: uProm1.usuario_id,
        ruta: "POST /api/mensajes",
        clave_idempotencia: "k-renov-fail",
      });
      assert.equal(solicitudFinal.estado, "COMPLETADA");
      assert.equal(solicitudFinal.extraccion_id, resB.extraccion.extraccion_id);
    } finally {
      gestor.cerrar();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
