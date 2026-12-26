import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { abrirBaseDatos, verificarIntegridad } from "../db/conexion.js";
import {
  DDL_ESQUEMA_V1_2,
  TABLAS_MODELO_V1_3_1,
  VERSION_ESQUEMA,
} from "../db/esquema.js";
import { inicializarBaseDatos } from "../db/migraciones.js";
import { crearRepositorioIdempotencia } from "../db/repositorios/idempotencia.js";
import { crearRepositorioMensajes } from "../db/repositorios/mensajes.js";
import { crearRepositorioPromotores } from "../db/repositorios/promotores.js";
import { crearRepositorioUsuarios } from "../db/repositorios/usuarios.js";

describe("Migración SQLite 1.3.1 — Idempotencia durable y unicidad de pedidos", () => {
  it("1. migra desde v1.2.0 hasta 1.3.1 de forma idempotente manteniendo integridad y pedidos históricos", () => {
    const dir = mkdtempSync(join(tmpdir(), "gg-mig131-"));
    const rutaDb = join(dir, "mig131.sqlite");
    const db = abrirBaseDatos(rutaDb);
    try {
      db.exec("BEGIN IMMEDIATE;");
      db.exec(`
        CREATE TABLE IF NOT EXISTS ESQUEMA_MIGRACIONES (
          version TEXT PRIMARY KEY,
          descripcion TEXT NOT NULL,
          aplicada_en TEXT NOT NULL
        );
      `);
      db.exec(DDL_ESQUEMA_V1_2);
      db.prepare(
        "INSERT INTO ESQUEMA_MIGRACIONES (version, descripcion, aplicada_en) VALUES ('1.2.0', 'v1.2', '2026-12-20T00:00:00Z');"
      ).run();
      db.prepare(
        "INSERT INTO PEDIDOS (codigo_pedido, promotor_codigo, fecha_pedido, estado) VALUES ('PED-HIST-1', 'PRM-001', '2026-12-20', 'APROBADO');"
      ).run();
      db.exec("COMMIT;");

      const res1 = inicializarBaseDatos(db);
      assert.equal(res1.versionActual, VERSION_ESQUEMA);
      assert.deepEqual(res1.migracionesAplicadas, ["1.3.0", "1.3.1", "1.3.2"]);

      const res2 = inicializarBaseDatos(db);
      assert.deepEqual(res2.migracionesAplicadas, []);

      const tablas = db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%';"
        )
        .all()
        .map((f) => f.name);
      for (const tabla of TABLAS_MODELO_V1_3_1) {
        assert.ok(tablas.includes(tabla), `Falta tabla ${tabla}`);
      }

      const historico = db
        .prepare("SELECT * FROM PEDIDOS WHERE codigo_pedido = 'PED-HIST-1';")
        .get();
      assert.equal(historico.extraccion_id, null);
      assert.equal(historico.indice_extraccion, null);

      const integridad = verificarIntegridad(db);
      assert.equal(integridad.ok, true);
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("2. aplica restricciones CHECK, FK compuesta (extraccion_id, mensaje_id) y UNIQUE en SOLICITUDES_IDEMPOTENTES", () => {
    const dir = mkdtempSync(join(tmpdir(), "gg-idem-chk-"));
    const rutaDb = join(dir, "chk.sqlite");
    const db = abrirBaseDatos(rutaDb);
    try {
      inicializarBaseDatos(db);
      const repoUsr = crearRepositorioUsuarios(db);
      const repoProm = crearRepositorioPromotores(db);
      const repoMsg = crearRepositorioMensajes(db);
      const repoIdem = crearRepositorioIdempotencia(db);

      const usr = repoUsr.crear({
        nombre: "Admin",
        username: "admin131",
        password_hash: "hash",
        rol: "ADMINISTRADOR",
      });
      const prom = repoProm.crear({
        codigo_promotor: "PRM-001",
        nombre: "Prom 1",
      });
      const m1 = repoMsg.crearMensaje({
        canal: "SPA",
        promotor_id: prom.promotor_id,
        recibido_por_usuario_id: usr.usuario_id,
        texto_original: "Pedido 1",
        referencia_temporal: "2026-12-23",
      });
      const m2 = repoMsg.crearMensaje({
        canal: "SPA",
        promotor_id: prom.promotor_id,
        recibido_por_usuario_id: usr.usuario_id,
        texto_original: "Pedido 2",
        referencia_temporal: "2026-12-23",
      });
      const e2 = repoMsg.crearExtraccion({
        mensaje_id: m2.mensaje_id,
        estado: "EXITOSA",
        modelo_ia: "stub",
        resultado_json: "{}",
        solicitada_por_usuario_id: usr.usuario_id,
      });

      const sol = repoIdem.crearEnProceso({
        usuario_id: usr.usuario_id,
        ruta: "POST /api/mensajes",
        clave_idempotencia: "k-1",
        huella_sha256: "a".repeat(64),
        propietario_token: "tok-1",
        mensaje_id: m1.mensaje_id,
        concesion_iniciada_en: "2026-12-23T00:00:00.000Z",
        bloqueado_hasta: "2026-12-23T00:01:30.000Z",
        creada_en: "2026-12-23T00:00:00.000Z",
      });

      // No permite completar con una extracción de otro mensaje (FK compuesta)
      assert.throws(() => {
        repoIdem.completarConFencing({
          solicitud_id: sol.solicitud_id,
          generacion: 1,
          propietario_token: "tok-1",
          extraccion_id: e2.extraccion_id,
          codigo_http: 201,
          actualizada_en: "2026-12-23T00:00:05.000Z",
          expira_en: "2026-12-24T00:00:05.000Z",
        });
      });

      // No permite insertar clave duplicada para mismo usuario y ruta
      assert.throws(() => {
        repoIdem.crearEnProceso({
          usuario_id: usr.usuario_id,
          ruta: "POST /api/mensajes",
          clave_idempotencia: "k-1",
          huella_sha256: "a".repeat(64),
          propietario_token: "tok-2",
          mensaje_id: m1.mensaje_id,
          concesion_iniciada_en: "2026-12-23T00:00:00.000Z",
          bloqueado_hasta: "2026-12-23T00:01:30.000Z",
          creada_en: "2026-12-23T00:00:00.000Z",
        });
      });
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
