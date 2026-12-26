import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { crearServicioPromotores } from "../apps/api/src/servicios/promotores.js";
import { abrirBaseDatos, verificarIntegridad } from "../db/conexion.js";
import { DDL_ESQUEMA_V1_2, TABLAS_MODELO_V1_3, VERSION_ESQUEMA } from "../db/esquema.js";
import { inicializarBaseDatos } from "../db/migraciones.js";

function crearDbV12Previa() {
  const dir = mkdtempSync(join(tmpdir(), "gg-mig-13-"));
  const ruta = join(dir, "mig13.sqlite");
  const db = abrirBaseDatos(ruta);

  db.exec(`
    CREATE TABLE IF NOT EXISTS ESQUEMA_MIGRACIONES (
      version TEXT PRIMARY KEY,
      descripcion TEXT NOT NULL,
      aplicada_en TEXT NOT NULL
    );
  `);
  db.exec("BEGIN IMMEDIATE;");
  db.exec(DDL_ESQUEMA_V1_2);
  db.prepare(
    "INSERT INTO ESQUEMA_MIGRACIONES (version, descripcion, aplicada_en) VALUES (?, ?, ?);"
  ).run("1.2.0", "Esquema v1.2", "2026-12-01T00:00:00Z");

  // Usuario v1.2 sin credenciales y pedido histórico v1.2 sin extraccion_id
  db.exec(
    "INSERT INTO USUARIOS (nombre, rol, activo) VALUES ('Operador Antiguo', 'OPERADOR_OPERACIONES', 1);"
  );
  db.exec(
    "INSERT INTO USUARIOS (nombre, rol, activo) VALUES ('Admin Antiguo', 'ADMINISTRADOR', 1);"
  );
  db.exec(
    "INSERT INTO PEDIDOS (codigo_pedido, promotor_codigo, fecha_pedido, estado) VALUES ('PED-HIST-1', 'PRM-001', '2026-12-01', 'BORRADOR');"
  );
  db.exec("COMMIT;");

  return {
    db,
    limpiar() {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

describe("Migración SQLite 1.3.0 e integridad de identidad/extracciones", () => {
  it("1. migra desde v1.2.0 preservando usuarios sin credenciales y pedidos históricos", () => {
    const ctx = crearDbV12Previa();
    try {
      const res1 = inicializarBaseDatos(ctx.db);
      assert.equal(res1.versionActual, VERSION_ESQUEMA);
      assert.deepEqual(res1.migracionesAplicadas, ["1.3.0", "1.3.1", "1.3.2"]);

      // Idempotencia
      const res2 = inicializarBaseDatos(ctx.db);
      assert.deepEqual(res2.migracionesAplicadas, []);

      const tablas = ctx.db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%';"
        )
        .all()
        .map((f) => f.name);
      for (const tabla of TABLAS_MODELO_V1_3) {
        assert.ok(tablas.includes(tabla), `Falta tabla ${tabla}`);
      }

      const op = ctx.db
        .prepare("SELECT * FROM USUARIOS WHERE nombre = 'Operador Antiguo';")
        .get();
      assert.equal(op.username, null);
      assert.equal(op.password_hash, null);
      assert.equal(op.activo, 1);

      const hist = ctx.db
        .prepare("SELECT * FROM PEDIDOS WHERE codigo_pedido = 'PED-HIST-1';")
        .get();
      assert.equal(hist.extraccion_id, null);

      // Pedido histórico sigue siendo editable sin exigir extracción retroactiva
      ctx.db
        .prepare(
          "UPDATE PEDIDOS SET estado = 'APROBADO', promotor_codigo = 'PRM-002' WHERE codigo_pedido = 'PED-HIST-1';"
        )
        .run();

      const integridad = verificarIntegridad(ctx.db);
      assert.equal(integridad.ok, true);
    } finally {
      ctx.limpiar();
    }
  });

  it("2. valida estrictamente codigo_promotor (PRM- seguido de >=3 dígitos)", () => {
    const ctx = crearDbV12Previa();
    try {
      inicializarBaseDatos(ctx.db);

      ctx.db
        .prepare(
          "INSERT INTO PROMOTORES (codigo_promotor, nombre, creado_en) VALUES ('PRM-001', 'Uno', '2026-12-24');"
        )
        .run();
      ctx.db
        .prepare(
          "INSERT INTO PROMOTORES (codigo_promotor, nombre, creado_en) VALUES ('PRM-1234', 'Dos', '2026-12-24');"
        )
        .run();

      for (const invalido of [
        "prm-001",
        "PRM-01",
        "PRM-001a",
        "PRM-001 ",
        " PRM-001",
        "PRM-001!",
      ]) {
        assert.throws(() => {
          ctx.db
            .prepare(
              "INSERT INTO PROMOTORES (codigo_promotor, nombre, creado_en) VALUES (?, 'Inv', '2026-12-24');"
            )
            .run(invalido);
        }, /CHECK constraint failed/i);
      }
    } finally {
      ctx.limpiar();
    }
  });

  it("3. garantiza extracción de origen permanente en PEDIDOS (escenario E1 -> P1 -> E2 -> P2)", () => {
    const ctx = crearDbV12Previa();
    try {
      inicializarBaseDatos(ctx.db);

      const admin = ctx.db
        .prepare("SELECT usuario_id FROM USUARIOS WHERE rol = 'ADMINISTRADOR' LIMIT 1;")
        .get();
      const inactivoId = Number(
        ctx.db
          .prepare(
            "INSERT INTO USUARIOS (nombre, rol, activo) VALUES ('Admin Inactivo', 'ADMINISTRADOR', 0);"
          )
          .run().lastInsertRowid
      );

      const p1Id = Number(
        ctx.db
          .prepare(
            "INSERT INTO PROMOTORES (codigo_promotor, nombre, creado_en) VALUES ('PRM-010', 'Prom 10', '2026-12-24');"
          )
          .run().lastInsertRowid
      );
      const p2Id = Number(
        ctx.db
          .prepare(
            "INSERT INTO PROMOTORES (codigo_promotor, nombre, creado_en) VALUES ('PRM-020', 'Prom 20', '2026-12-24');"
          )
          .run().lastInsertRowid
      );

      const m1Id = Number(
        ctx.db
          .prepare(
            "INSERT INTO MENSAJES_RECIBIDOS (canal, promotor_id, recibido_por_usuario_id, texto_original, referencia_temporal, recibido_en) VALUES ('SPA', ?, ?, 'M1 texto', '2026-12-24', '2026-12-24');"
          )
          .run(p1Id, admin.usuario_id).lastInsertRowid
      );
      const m2Id = Number(
        ctx.db
          .prepare(
            "INSERT INTO MENSAJES_RECIBIDOS (canal, promotor_id, recibido_por_usuario_id, texto_original, referencia_temporal, recibido_en) VALUES ('SPA', ?, ?, 'M2 texto', '2026-12-24', '2026-12-24');"
          )
          .run(p2Id, admin.usuario_id).lastInsertRowid
      );

      const e1Id = Number(
        ctx.db
          .prepare(
            "INSERT INTO EXTRACCIONES (mensaje_id, estado, modelo_ia, creada_en) VALUES (?, 'EXITOSA', 'gemini', '2026-12-24');"
          )
          .run(m1Id).lastInsertRowid
      );
      const e2Id = Number(
        ctx.db
          .prepare(
            "INSERT INTO EXTRACCIONES (mensaje_id, estado, modelo_ia, creada_en) VALUES (?, 'EXITOSA', 'gemini', '2026-12-24');"
          )
          .run(m1Id).lastInsertRowid
      );
      const eErrorId = Number(
        ctx.db
          .prepare(
            "INSERT INTO EXTRACCIONES (mensaje_id, estado, modelo_ia, creada_en) VALUES (?, 'ERROR', 'gemini', '2026-12-24');"
          )
          .run(m1Id).lastInsertRowid
      );
      const eOtroMsgId = Number(
        ctx.db
          .prepare(
            "INSERT INTO EXTRACCIONES (mensaje_id, estado, modelo_ia, creada_en) VALUES (?, 'EXITOSA', 'gemini', '2026-12-24');"
          )
          .run(m2Id).lastInsertRowid
      );

      // Rechaza selección por usuario inactivo, extracción ERROR o de otro mensaje
      assert.throws(() => {
        ctx.db
          .prepare(
            "UPDATE MENSAJES_RECIBIDOS SET extraccion_seleccionada_id = ?, seleccionada_por_usuario_id = ?, fecha_seleccion = '2026-12-24' WHERE mensaje_id = ?;"
          )
          .run(e1Id, inactivoId, m1Id);
      }, /activos pueden seleccionar/i);

      assert.throws(() => {
        ctx.db
          .prepare(
            "UPDATE MENSAJES_RECIBIDOS SET extraccion_seleccionada_id = ?, seleccionada_por_usuario_id = ?, fecha_seleccion = '2026-12-24' WHERE mensaje_id = ?;"
          )
          .run(eErrorId, admin.usuario_id, m1Id);
      }, /EXITOSA/i);

      assert.throws(() => {
        ctx.db
          .prepare(
            "UPDATE MENSAJES_RECIBIDOS SET extraccion_seleccionada_id = ?, seleccionada_por_usuario_id = ?, fecha_seleccion = '2026-12-24' WHERE mensaje_id = ?;"
          )
          .run(eOtroMsgId, admin.usuario_id, m1Id);
      });

      // Seleccionar E1 y crear P1
      ctx.db
        .prepare(
          "UPDATE MENSAJES_RECIBIDOS SET extraccion_seleccionada_id = ?, seleccionada_por_usuario_id = ?, fecha_seleccion = '2026-12-24' WHERE mensaje_id = ?;"
        )
        .run(e1Id, admin.usuario_id, m1Id);

      // Rechaza pedido sin extracción o con promotor distinto
      assert.throws(() => {
        ctx.db
          .prepare(
            "INSERT INTO PEDIDOS (codigo_pedido, promotor_codigo, fecha_pedido, estado) VALUES ('PED-SIN', 'PRM-010', '2026-12-24', 'BORRADOR');"
          )
          .run();
      }, /requiere una extracción vigente/i);

      assert.throws(() => {
        ctx.db
          .prepare(
            "INSERT INTO PEDIDOS (codigo_pedido, promotor_codigo, fecha_pedido, estado, extraccion_id) VALUES ('PED-OTRO', 'PRM-020', '2026-12-24', 'BORRADOR', ?);"
          )
          .run(e1Id);
      }, /mismo promotor/i);

      ctx.db
        .prepare(
          "INSERT INTO PEDIDOS (codigo_pedido, promotor_codigo, fecha_pedido, estado, extraccion_id) VALUES ('P1', 'PRM-010', '2026-12-24', 'BORRADOR', ?);"
        )
        .run(e1Id);

      // Reprocesar M1 -> seleccionar E2 como nueva extracción vigente
      ctx.db
        .prepare(
          "UPDATE MENSAJES_RECIBIDOS SET extraccion_seleccionada_id = ?, seleccionada_por_usuario_id = ?, fecha_seleccion = '2026-12-24' WHERE mensaje_id = ?;"
        )
        .run(e2Id, admin.usuario_id, m1Id);

      // P1 conserva E1 y sigue permitiendo actualizar estado
      ctx.db
        .prepare("UPDATE PEDIDOS SET estado = 'APROBADO' WHERE codigo_pedido = 'P1';")
        .run();

      // Crear P2 con E2
      ctx.db
        .prepare(
          "INSERT INTO PEDIDOS (codigo_pedido, promotor_codigo, fecha_pedido, estado, extraccion_id) VALUES ('P2', 'PRM-010', '2026-12-24', 'BORRADOR', ?);"
        )
        .run(e2Id);

      // Prohibido cambiar o eliminar extraccion_id de P1, o cambiar su promotor_codigo
      assert.throws(() => {
        ctx.db
          .prepare("UPDATE PEDIDOS SET extraccion_id = ? WHERE codigo_pedido = 'P1';")
          .run(e2Id);
      }, /permanente e inmutable/i);

      assert.throws(() => {
        ctx.db
          .prepare("UPDATE PEDIDOS SET extraccion_id = NULL WHERE codigo_pedido = 'P1';")
          .run();
      }, /No se puede eliminar/i);

      assert.throws(() => {
        ctx.db
          .prepare(
            "UPDATE PEDIDOS SET promotor_codigo = 'PRM-020' WHERE codigo_pedido = 'P1';"
          )
          .run();
      }, /correspondencia histórica/i);

      const p1 = ctx.db
        .prepare("SELECT extraccion_id, estado FROM PEDIDOS WHERE codigo_pedido = 'P1';")
        .get();
      const p2 = ctx.db
        .prepare("SELECT extraccion_id FROM PEDIDOS WHERE codigo_pedido = 'P2';")
        .get();
      assert.equal(p1.extraccion_id, e1Id);
      assert.equal(p1.estado, "APROBADO");
      assert.equal(p2.extraccion_id, e2Id);
    } finally {
      ctx.limpiar();
    }
  });

  it("4. vincula cuentas externas independientes y suspende al vencer 30 días", () => {
    const ctx = crearDbV12Previa();
    try {
      inicializarBaseDatos(ctx.db);
      const admin = ctx.db
        .prepare("SELECT usuario_id FROM USUARIOS WHERE rol = 'ADMINISTRADOR' LIMIT 1;")
        .get();
      ctx.db
        .prepare(
          "INSERT INTO PROMOTORES (codigo_promotor, nombre, creado_en) VALUES ('PRM-030', 'Prom 30', '2026-12-01');"
        )
        .run();

      let fechaActual = new Date("2026-12-01T10:00:00Z");
      const servicio = crearServicioPromotores(ctx.db, {
        ahora: () => fechaActual,
      });

      const wa = servicio.vincularORevalidarCuentaExterna({
        canal: "WHATSAPP",
        identificador_externo: "+584140000030",
        codigo_promotor: "PRM-030",
        usuario_id: admin.usuario_id,
      });
      const tg = servicio.vincularORevalidarCuentaExterna({
        canal: "TELEGRAM",
        identificador_externo: "tg_prom_30",
        codigo_promotor: "PRM-030",
        usuario_id: admin.usuario_id,
      });
      assert.equal(wa.estado, "ACTIVA");
      assert.equal(tg.estado, "ACTIVA");

      // Día 15: vigente
      fechaActual = new Date("2026-12-16T10:00:00Z");
      assert.equal(
        servicio.verificarCuentaExternaVigente({
          canal: "WHATSAPP",
          identificador_externo: "+584140000030",
        }).vigente,
        true
      );

      // Día 31: vencida -> suspende
      fechaActual = new Date("2027-01-01T10:00:00Z");
      const vencida = servicio.verificarCuentaExternaVigente(
        {
          canal: "WHATSAPP",
          identificador_externo: "+584140000030",
        },
        { usuario_id: admin.usuario_id }
      );
      assert.equal(vencida.vigente, false);
      assert.equal(vencida.motivo, "REVALIDACION_VENCIDA");
      assert.equal(vencida.cuenta.estado, "PENDIENTE_REVALIDACION");

      // Revalidación restaura vigencia
      const revalidada = servicio.vincularORevalidarCuentaExterna({
        canal: "WHATSAPP",
        identificador_externo: "+584140000030",
        codigo_promotor: "PRM-030",
        usuario_id: admin.usuario_id,
      });
      assert.equal(revalidada.estado, "ACTIVA");
    } finally {
      ctx.limpiar();
    }
  });
});
