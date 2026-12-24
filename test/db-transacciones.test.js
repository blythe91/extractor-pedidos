import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { abrirBaseDatos, verificarIntegridad } from "../db/conexion.js";
import { inicializarBaseDatos } from "../db/migraciones.js";
import { ejecutarTransaccion } from "../db/transacciones.js";
import { crearRepositorioClientes } from "../db/repositorios/clientes.js";
import { crearRepositorioUsuarios } from "../db/repositorios/usuarios.js";
import { crearRepositorioPedidos } from "../db/repositorios/pedidos.js";
import { crearRepositorioHistorial } from "../db/repositorios/historial.js";

function crearDbTemp() {
  const dir = mkdtempSync(join(tmpdir(), "gg-tx-"));
  const ruta = join(dir, "tx.sqlite");
  const db = abrirBaseDatos(ruta);
  inicializarBaseDatos(db);
  return {
    db,
    limpiar() {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

function crearExtraccionVigente(db, codigoPromotor = "PRM-001") {
  let prom = db
    .prepare("SELECT promotor_id FROM PROMOTORES WHERE codigo_promotor = ?;")
    .get(codigoPromotor);
  if (!prom) {
    const res = db
      .prepare(
        "INSERT INTO PROMOTORES (codigo_promotor, nombre, activo, creado_en) VALUES (?, ?, 1, '2026-12-23T00:00:00Z');"
      )
      .run(codigoPromotor, `Promotor ${codigoPromotor}`);
    prom = { promotor_id: Number(res.lastInsertRowid) };
  }
  let admin = db
    .prepare("SELECT usuario_id FROM USUARIOS WHERE rol = 'ADMINISTRADOR' AND activo = 1 LIMIT 1;")
    .get();
  if (!admin) {
    const res = db
      .prepare("INSERT INTO USUARIOS (nombre, rol, activo) VALUES ('Admin Fixture', 'ADMINISTRADOR', 1);")
      .run();
    admin = { usuario_id: Number(res.lastInsertRowid) };
  }
  const msgId = Number(
    db
      .prepare(
        "INSERT INTO MENSAJES_RECIBIDOS (canal, promotor_id, recibido_por_usuario_id, texto_original, referencia_temporal, recibido_en) VALUES ('SPA', ?, ?, 'Pedido fixture', '2026-12-23', '2026-12-23T00:00:00Z');"
      )
      .run(prom.promotor_id, admin.usuario_id).lastInsertRowid
  );
  const extId = Number(
    db
      .prepare(
        "INSERT INTO EXTRACCIONES (mensaje_id, estado, modelo_ia, resultado_json, solicitada_por_usuario_id, creada_en) VALUES (?, 'EXITOSA', 'gemini-3.5-flash-lite', '{}', ?, '2026-12-23T00:00:01Z');"
      )
      .run(msgId, admin.usuario_id).lastInsertRowid
  );
  db.prepare(
    "UPDATE MENSAJES_RECIBIDOS SET extraccion_seleccionada_id = ?, seleccionada_por_usuario_id = ?, fecha_seleccion = '2026-12-23T00:00:02Z' WHERE mensaje_id = ?;"
  ).run(extId, admin.usuario_id, msgId);
  return extId;
}

describe("Mecanismo de transacciones (db/transacciones.js)", () => {
  it("1. transacción exitosa persiste todos los registros y devuelve el resultado", () => {
    const ctx = crearDbTemp();
    try {
      const clientes = crearRepositorioClientes(ctx.db);
      const usuarios = crearRepositorioUsuarios(ctx.db);
      const pedidos = crearRepositorioPedidos(ctx.db);
      const historial = crearRepositorioHistorial(ctx.db);

      const extId = crearExtraccionVigente(ctx.db, "PRM-001");
      const res = ejecutarTransaccion(ctx.db, () => {
        const usr = usuarios.crear({ nombre: "Admin Tx", rol: "ADMINISTRADOR" });
        const cli = clientes.crear({ codigo_cliente: "CLI-TX-1", nombre: "Cliente Tx" });
        const ped = pedidos.crear({
          codigo_pedido: "PED-TX-1",
          promotor_codigo: "PRM-001",
          cliente_id: cli.cliente_id,
          fecha_pedido: "2026-12-23",
          estado: "BORRADOR",
          extraccion_id: extId,
        });
        pedidos.agregarDetalle({
          pedido_id: ped.pedido_id,
          producto_nombre_snapshot: "Jamón",
          cantidad_solicitada: 2,
        });
        historial.registrar({
          entidad: "PEDIDOS",
          entidad_id: ped.pedido_id,
          accion: "CREADO",
          usuario_id: usr.usuario_id,
          fecha_hora: "2026-12-23T04:00:00-04:00",
        });
        return ped.pedido_id;
      });

      assert.ok(res > 0);
      assert.equal(clientes.listar().length, 1);
      assert.equal(pedidos.listar().length, 1);
      assert.equal(pedidos.listarDetalles(res).length, 1);
      assert.equal(historial.listarPorPedido(res).length, 1);
      assert.equal(verificarIntegridad(ctx.db).ok, true);
    } finally {
      ctx.limpiar();
    }
  });

  it("2. error en el segundo paso revierte todo y propaga el error original", () => {
    const ctx = crearDbTemp();
    try {
      const clientes = crearRepositorioClientes(ctx.db);
      const errorOriginal = new Error("Fallo simulado en paso 2");

      assert.throws(
        () =>
          ejecutarTransaccion(ctx.db, () => {
            clientes.crear({ codigo_cliente: "CLI-RB-1", nombre: "No Persistir" });
            throw errorOriginal;
          }),
        (err) => err === errorOriginal
      );

      assert.equal(clientes.listar().length, 0);
    } finally {
      ctx.limpiar();
    }
  });

  it("3. error al final de la operación revierte todo y mantiene utilizable la conexión", () => {
    const ctx = crearDbTemp();
    try {
      const clientes = crearRepositorioClientes(ctx.db);
      const pedidos = crearRepositorioPedidos(ctx.db);

      assert.throws(() =>
        ejecutarTransaccion(ctx.db, () => {
          const cli = clientes.crear({ codigo_cliente: "CLI-RB-2", nombre: "Temporal" });
          pedidos.crear({
            codigo_pedido: "PED-RB-2",
            promotor_codigo: "PRM-001",
            cliente_id: cli.cliente_id,
            fecha_pedido: "2026-12-23",
            estado: "ESTADO_INVALIDO",
          });
        })
      );

      assert.equal(clientes.listar().length, 0);
      assert.equal(pedidos.listar().length, 0);

      // La conexión sigue abierta y utilizable tras el rollback
      const nuevo = clientes.crear({ codigo_cliente: "CLI-OK", nombre: "Válido" });
      assert.equal(nuevo.codigo_cliente, "CLI-OK");
    } finally {
      ctx.limpiar();
    }
  });

  it("4. soporta transacciones anidadas con SAVEPOINT y rollback parcial", () => {
    const ctx = crearDbTemp();
    try {
      const clientes = crearRepositorioClientes(ctx.db);

      ejecutarTransaccion(ctx.db, () => {
        clientes.crear({ codigo_cliente: "CLI-OUT", nombre: "Exterior" });

        assert.throws(() =>
          ejecutarTransaccion(ctx.db, () => {
            clientes.crear({ codigo_cliente: "CLI-IN-FAIL", nombre: "Interior Fallido" });
            throw new Error("Rollback parcial");
          })
        );

        ejecutarTransaccion(ctx.db, () => {
          clientes.crear({ codigo_cliente: "CLI-IN-OK", nombre: "Interior Exitoso" });
        });
      });

      const lista = clientes.listar();
      assert.equal(lista.length, 2);
      assert.deepEqual(
        lista.map((c) => c.codigo_cliente),
        ["CLI-OUT", "CLI-IN-OK"]
      );
    } finally {
      ctx.limpiar();
    }
  });

  it("5. rechaza funciones asíncronas dentro de la transacción y revierte cambios", () => {
    const ctx = crearDbTemp();
    try {
      const clientes = crearRepositorioClientes(ctx.db);

      assert.throws(
        () =>
          ejecutarTransaccion(ctx.db, async () => {
            clientes.crear({ codigo_cliente: "CLI-ASYNC", nombre: "Async" });
          }),
        /operaciones asíncronas/i
      );

      assert.equal(clientes.listar().length, 0);
    } finally {
      ctx.limpiar();
    }
  });

  it("6. si la transacción exterior falla tras un SAVEPOINT exitoso, revierte ambos y la conexión sigue usable", () => {
    const ctx = crearDbTemp();
    try {
      const clientes = crearRepositorioClientes(ctx.db);
      const errorExterior = new Error("Fallo posterior al savepoint");

      assert.throws(
        () =>
          ejecutarTransaccion(ctx.db, () => {
            clientes.crear({ codigo_cliente: "CLI-EXT", nombre: "Exterior" });

            ejecutarTransaccion(ctx.db, () => {
              clientes.crear({ codigo_cliente: "CLI-INT", nombre: "Savepoint Exitoso" });
            });

            throw errorExterior;
          }),
        (err) => err === errorExterior
      );

      assert.deepEqual(clientes.listar(), []);

      const recuperado = clientes.crear({
        codigo_cliente: "CLI-POST",
        nombre: "Posterior al Rollback",
      });
      assert.equal(recuperado.codigo_cliente, "CLI-POST");
    } finally {
      ctx.limpiar();
    }
  });
});
