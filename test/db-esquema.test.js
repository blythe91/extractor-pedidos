import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { abrirBaseDatos, verificarIntegridad } from "../db/conexion.js";
import { TABLAS_MODELO_V1_2, VERSION_ESQUEMA } from "../db/esquema.js";
import {
  inicializarBaseDatos,
  migrarBaseDatos,
} from "../db/migraciones.js";

function crearDbTemporal() {
  const dir = mkdtempSync(join(tmpdir(), "gg-sqlite-"));
  const ruta = join(dir, "test.sqlite");
  const db = abrirBaseDatos(ruta);
  inicializarBaseDatos(db);
  return {
    db,
    ruta,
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

function insertarBaseMinima(db) {
  const famRes = db
    .prepare(
      "INSERT INTO FAMILIAS_PRODUCTO (codigo_familia, nombre) VALUES (?, ?);"
    )
    .run("FAM-EMB", "Embutidos");
  const familiaId = Number(famRes.lastInsertRowid);

  const prodPropioRes = db
    .prepare(
      `INSERT INTO PRODUCTOS (sku, familia_id, tipo_producto, nombre_comercial, unidad_inventario)
       VALUES (?, ?, 'PROPIO', ?, ?);`
    )
    .run("GG-JAM-001", familiaId, "Jamón Cocido 1kg", "kilogramos");
  const productoPropioId = Number(prodPropioRes.lastInsertRowid);

  const prodAliadoRes = db
    .prepare(
      `INSERT INTO PRODUCTOS (sku, familia_id, tipo_producto, nombre_comercial, unidad_inventario)
       VALUES (?, ?, 'ALIADO', ?, ?);`
    )
    .run("AL-QSO-001", familiaId, "Queso Blanco Aliado", "kilogramos");
  const productoAliadoId = Number(prodAliadoRes.lastInsertRowid);

  const almRes = db
    .prepare("INSERT INTO ALMACENES (nombre) VALUES (?);")
    .run("Almacén Principal");
  const almacenId = Number(almRes.lastInsertRowid);

  const usrRes = db
    .prepare("INSERT INTO USUARIOS (nombre, rol) VALUES (?, ?);")
    .run("Admin Prueba", "ADMINISTRADOR");
  const usuarioId = Number(usrRes.lastInsertRowid);

  return {
    familiaId,
    productoPropioId,
    productoAliadoId,
    almacenId,
    usuarioId,
  };
}

describe("Esquema SQLite Green Gold v1.2", () => {
  it("1. crea las 21 tablas del modelo, activa foreign_keys y pasa integridad", () => {
    const ctx = crearDbTemporal();
    try {
      const tablas = ctx.db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%';"
        )
        .all()
        .map((r) => r.name);

      for (const tabla of TABLAS_MODELO_V1_2) {
        assert.ok(tablas.includes(tabla), `Falta la tabla ${tabla}`);
      }
      assert.ok(tablas.includes("ESQUEMA_MIGRACIONES"));

      const fk = ctx.db.prepare("PRAGMA foreign_keys;").get();
      assert.equal(fk.foreign_keys, 1);

      const integridad = verificarIntegridad(ctx.db);
      assert.equal(integridad.ok, true);
    } finally {
      ctx.limpiar();
    }
  });

  it("2. rechaza violaciones de integridad de claves foráneas", () => {
    const ctx = crearDbTemporal();
    try {
      assert.throws(() => {
        ctx.db
          .prepare(
            `INSERT INTO PRODUCTOS (sku, familia_id, tipo_producto, nombre_comercial, unidad_inventario)
             VALUES ('GG-ERR-001', 99999, 'PROPIO', 'Producto Huérfano', 'kilogramos');`
          )
          .run();
      }, /FOREIGN KEY constraint failed/i);
    } finally {
      ctx.limpiar();
    }
  });

  it("3. rechaza SKU duplicados y SKU nulo", () => {
    const ctx = crearDbTemporal();
    try {
      const { familiaId } = insertarBaseMinima(ctx.db);

      assert.throws(() => {
        ctx.db
          .prepare(
            `INSERT INTO PRODUCTOS (sku, familia_id, tipo_producto, nombre_comercial, unidad_inventario)
             VALUES ('GG-JAM-001', ?, 'PROPIO', 'Duplicado', 'kilogramos');`
          )
          .run(familiaId);
      }, /UNIQUE constraint failed/i);

      assert.throws(() => {
        ctx.db
          .prepare(
            `INSERT INTO PRODUCTOS (sku, familia_id, tipo_producto, nombre_comercial, unidad_inventario)
             VALUES (NULL, ?, 'PROPIO', 'Sin SKU', 'kilogramos');`
          )
          .run(familiaId);
      }, /NOT NULL constraint failed/i);
    } finally {
      ctx.limpiar();
    }
  });

  it("4. rechaza productos sin familia", () => {
    const ctx = crearDbTemporal();
    try {
      assert.throws(() => {
        ctx.db
          .prepare(
            `INSERT INTO PRODUCTOS (sku, familia_id, tipo_producto, nombre_comercial, unidad_inventario)
             VALUES ('GG-NOFAM-1', NULL, 'PROPIO', 'Sin Familia', 'unidades');`
          )
          .run();
      }, /NOT NULL constraint failed/i);
    } finally {
      ctx.limpiar();
    }
  });

  it("5. permite pedidos sin cliente confirmado (cliente_id = NULL) conservando snapshots", () => {
    const ctx = crearDbTemporal();
    try {
      const extId = crearExtraccionVigente(ctx.db, "PRM-001");
      const res = ctx.db
        .prepare(
          `INSERT INTO PEDIDOS (
             codigo_pedido, promotor_codigo, cliente_id, cliente_nombre_snapshot,
             fecha_pedido, estado, extraccion_id
           ) VALUES ('PED-001', 'PRM-001', NULL, 'Cliente Provisional', '2026-12-23', 'PENDIENTE_REVISION', ?);`
        )
        .run(extId);

      const pedido = ctx.db
        .prepare("SELECT * FROM PEDIDOS WHERE pedido_id = ?;")
        .get(Number(res.lastInsertRowid));
      assert.equal(pedido.cliente_id, null);
      assert.equal(pedido.cliente_nombre_snapshot, "Cliente Provisional");
    } finally {
      ctx.limpiar();
    }
  });

  it("6. impide más de un proveedor activo para un mismo SKU aliado pero permite historial finalizado", () => {
    const ctx = crearDbTemporal();
    try {
      const { productoAliadoId } = insertarBaseMinima(ctx.db);
      const p1 = Number(
        ctx.db
          .prepare("INSERT INTO PROVEEDORES (nombre) VALUES ('Proveedor Uno');")
          .run().lastInsertRowid
      );
      const p2 = Number(
        ctx.db
          .prepare("INSERT INTO PROVEEDORES (nombre) VALUES ('Proveedor Dos');")
          .run().lastInsertRowid
      );

      ctx.db
        .prepare(
          `INSERT INTO PRODUCTO_PROVEEDOR (producto_id, proveedor_id, fecha_inicio, fecha_fin, estado)
           VALUES (?, ?, '2026-01-01', '2026-06-01', 'FINALIZADA');`
        )
        .run(productoAliadoId, p1);

      ctx.db
        .prepare(
          `INSERT INTO PRODUCTO_PROVEEDOR (producto_id, proveedor_id, fecha_inicio, estado)
           VALUES (?, ?, '2026-06-02', 'ACTIVA');`
        )
        .run(productoAliadoId, p1);

      assert.throws(() => {
        ctx.db
          .prepare(
            `INSERT INTO PRODUCTO_PROVEEDOR (producto_id, proveedor_id, fecha_inicio, estado)
             VALUES (?, ?, '2026-06-03', 'ACTIVA');`
          )
          .run(productoAliadoId, p2);
      }, /UNIQUE constraint failed/i);
    } finally {
      ctx.limpiar();
    }
  });

  it("7. impide asignar proveedores a productos propios", () => {
    const ctx = crearDbTemporal();
    try {
      const { productoPropioId } = insertarBaseMinima(ctx.db);
      const provId = Number(
        ctx.db
          .prepare("INSERT INTO PROVEEDORES (nombre) VALUES ('Proveedor Aliado');")
          .run().lastInsertRowid
      );

      assert.throws(() => {
        ctx.db
          .prepare(
            `INSERT INTO PRODUCTO_PROVEEDOR (producto_id, proveedor_id, fecha_inicio, estado)
             VALUES (?, ?, '2026-12-23', 'ACTIVA');`
          )
          .run(productoPropioId, provId);
      }, /Solo productos ALIADO/i);
    } finally {
      ctx.limpiar();
    }
  });

  it("8. permite varios SKU dentro de una misma familia", () => {
    const ctx = crearDbTemporal();
    try {
      const { familiaId } = insertarBaseMinima(ctx.db);
      ctx.db
        .prepare(
          `INSERT INTO PRODUCTOS (sku, familia_id, tipo_producto, nombre_comercial, unidad_inventario)
           VALUES ('GG-JAM-002', ?, 'PROPIO', 'Jamón Ahumado 500g', 'paquetes');`
        )
        .run(familiaId);

      const filas = ctx.db
        .prepare("SELECT sku FROM PRODUCTOS WHERE familia_id = ?;")
        .all(familiaId);
      assert.equal(filas.length, 3);
    } finally {
      ctx.limpiar();
    }
  });

  it("9. permite inventarios independientes por SKU", () => {
    const ctx = crearDbTemporal();
    try {
      const { productoPropioId, productoAliadoId, almacenId } =
        insertarBaseMinima(ctx.db);

      ctx.db
        .prepare(
          "INSERT INTO INVENTARIO (producto_id, almacen_id, existencia_fisica, cantidad_reservada) VALUES (?, ?, 50, 10);"
        )
        .run(productoPropioId, almacenId);
      ctx.db
        .prepare(
          "INSERT INTO INVENTARIO (producto_id, almacen_id, existencia_fisica, cantidad_reservada) VALUES (?, ?, 12, 0);"
        )
        .run(productoAliadoId, almacenId);

      const inv1 = ctx.db
        .prepare("SELECT * FROM INVENTARIO WHERE producto_id = ? AND almacen_id = ?;")
        .get(productoPropioId, almacenId);
      const inv2 = ctx.db
        .prepare("SELECT * FROM INVENTARIO WHERE producto_id = ? AND almacen_id = ?;")
        .get(productoAliadoId, almacenId);

      assert.equal(inv1.existencia_fisica, 50);
      assert.equal(inv2.existencia_fisica, 12);
    } finally {
      ctx.limpiar();
    }
  });

  it("10. verifica la clave primaria compuesta (producto_id, almacen_id) de INVENTARIO", () => {
    const ctx = crearDbTemporal();
    try {
      const { productoPropioId, almacenId } = insertarBaseMinima(ctx.db);
      const almacen2 = Number(
        ctx.db
          .prepare("INSERT INTO ALMACENES (nombre) VALUES ('Almacén Secundario');")
          .run().lastInsertRowid
      );

      ctx.db
        .prepare(
          "INSERT INTO INVENTARIO (producto_id, almacen_id, existencia_fisica, cantidad_reservada) VALUES (?, ?, 20, 0);"
        )
        .run(productoPropioId, almacenId);
      ctx.db
        .prepare(
          "INSERT INTO INVENTARIO (producto_id, almacen_id, existencia_fisica, cantidad_reservada) VALUES (?, ?, 15, 0);"
        )
        .run(productoPropioId, almacen2);

      assert.throws(() => {
        ctx.db
          .prepare(
            "INSERT INTO INVENTARIO (producto_id, almacen_id, existencia_fisica, cantidad_reservada) VALUES (?, ?, 5, 0);"
          )
          .run(productoPropioId, almacenId);
      }, /UNIQUE constraint failed|PRIMARY KEY/i);
    } finally {
      ctx.limpiar();
    }
  });

  it("11. impide inventario físico negativo y reserva mayor que existencia física", () => {
    const ctx = crearDbTemporal();
    try {
      const { productoPropioId, almacenId } = insertarBaseMinima(ctx.db);

      assert.throws(() => {
        ctx.db
          .prepare(
            "INSERT INTO INVENTARIO (producto_id, almacen_id, existencia_fisica, cantidad_reservada) VALUES (?, ?, -1, 0);"
          )
          .run(productoPropioId, almacenId);
      }, /CHECK constraint failed/i);

      assert.throws(() => {
        ctx.db
          .prepare(
            "INSERT INTO INVENTARIO (producto_id, almacen_id, existencia_fisica, cantidad_reservada) VALUES (?, ?, 5, 6);"
          )
          .run(productoPropioId, almacenId);
      }, /CHECK constraint failed/i);
    } finally {
      ctx.limpiar();
    }
  });

  it("12. impide compromisos duplicados para una misma línea de pedido", () => {
    const ctx = crearDbTemporal();
    try {
      const { productoPropioId, almacenId } = insertarBaseMinima(ctx.db);
      const extId = crearExtraccionVigente(ctx.db, "PRM-001");
      const pedidoId = Number(
        ctx.db
          .prepare(
            "INSERT INTO PEDIDOS (codigo_pedido, promotor_codigo, fecha_pedido, estado, extraccion_id) VALUES ('PED-COMP-1', 'PRM-001', '2026-12-23', 'APROBADO', ?);"
          )
          .run(extId).lastInsertRowid
      );
      const detalleId = Number(
        ctx.db
          .prepare(
            "INSERT INTO DETALLE_PEDIDO (pedido_id, producto_id, producto_nombre_snapshot, sku_snapshot, cantidad_solicitada) VALUES (?, ?, 'Jamón Cocido', 'GG-JAM-001', 4);"
          )
          .run(pedidoId, productoPropioId).lastInsertRowid
      );

      ctx.db
        .prepare(
          "INSERT INTO COMPROMISOS_INVENTARIO (detalle_id, producto_id, almacen_id, cantidad_aprobada, cantidad_reservada, estado) VALUES (?, ?, ?, 4, 4, 'ACTIVO');"
        )
        .run(detalleId, productoPropioId, almacenId);

      assert.throws(() => {
        ctx.db
          .prepare(
            "INSERT INTO COMPROMISOS_INVENTARIO (detalle_id, producto_id, almacen_id, cantidad_aprobada, cantidad_reservada, estado) VALUES (?, ?, ?, 2, 2, 'ACTIVO');"
          )
          .run(detalleId, productoPropioId, almacenId);
      }, /UNIQUE constraint failed/i);
    } finally {
      ctx.limpiar();
    }
  });

  it("13. permite varias modalidades de venta por SKU", () => {
    const ctx = crearDbTemporal();
    try {
      const { productoPropioId } = insertarBaseMinima(ctx.db);

      ctx.db
        .prepare(
          "INSERT INTO MODALIDADES_VENTA (producto_id, tipo_modalidad, unidad_venta, requiere_revision_operativa) VALUES (?, 'PESO', 'kilogramos', 0);"
        )
        .run(productoPropioId);
      ctx.db
        .prepare(
          "INSERT INTO MODALIDADES_VENTA (producto_id, tipo_modalidad, unidad_venta, requiere_revision_operativa) VALUES (?, 'PIEZA_COMPLETA', 'piezas', 1);"
        )
        .run(productoPropioId);

      const modalidades = ctx.db
        .prepare("SELECT * FROM MODALIDADES_VENTA WHERE producto_id = ?;")
        .all(productoPropioId);
      assert.equal(modalidades.length, 2);
    } finally {
      ctx.limpiar();
    }
  });

  it("14. no genera conversiones automáticas entre unidad solicitada y cantidad_aprobada_inventario", () => {
    const ctx = crearDbTemporal();
    try {
      const { productoPropioId } = insertarBaseMinima(ctx.db);
      const modalidadId = Number(
        ctx.db
          .prepare(
            "INSERT INTO MODALIDADES_VENTA (producto_id, tipo_modalidad, unidad_venta, requiere_revision_operativa) VALUES (?, 'CAJA', 'cajas', 1);"
          )
          .run(productoPropioId).lastInsertRowid
      );
      const extId = crearExtraccionVigente(ctx.db, "PRM-002");
      const pedidoId = Number(
        ctx.db
          .prepare(
            "INSERT INTO PEDIDOS (codigo_pedido, promotor_codigo, fecha_pedido, estado, extraccion_id) VALUES ('PED-CONV-1', 'PRM-002', '2026-12-23', 'PENDIENTE_REVISION', ?);"
          )
          .run(extId).lastInsertRowid
      );
      const detalleId = Number(
        ctx.db
          .prepare(
            `INSERT INTO DETALLE_PEDIDO (
               pedido_id, producto_id, producto_nombre_snapshot, sku_snapshot,
               modalidad_id, cantidad_solicitada, unidad_solicitada
             ) VALUES (?, ?, 'Jamón Cocido', 'GG-JAM-001', ?, 3, 'cajas');`
          )
          .run(pedidoId, productoPropioId, modalidadId).lastInsertRowid
      );

      const linea = ctx.db
        .prepare("SELECT * FROM DETALLE_PEDIDO WHERE detalle_id = ?;")
        .get(detalleId);
      assert.equal(linea.cantidad_solicitada, 3);
      assert.equal(linea.unidad_solicitada, "cajas");
      assert.equal(linea.cantidad_aprobada_inventario, null);
    } finally {
      ctx.limpiar();
    }
  });

  it("15. conserva registros anteriores en HISTORIAL y MOVIMIENTOS_INVENTARIO (append-only)", () => {
    const ctx = crearDbTemporal();
    try {
      const { productoPropioId, almacenId, usuarioId } = insertarBaseMinima(
        ctx.db
      );

      const histId = Number(
        ctx.db
          .prepare(
            `INSERT INTO HISTORIAL (entidad, entidad_id, accion, valor_nuevo, usuario_id, fecha_hora)
             VALUES ('PEDIDOS', 1, 'CREADO', 'BORRADOR', ?, '2026-12-23T03:00:00-04:00');`
          )
          .run(usuarioId).lastInsertRowid
      );

      const movId = Number(
        ctx.db
          .prepare(
            `INSERT INTO MOVIMIENTOS_INVENTARIO (
               producto_id, almacen_id, tipo_movimiento, cantidad,
               fisico_anterior, fisico_resultante, reservado_anterior, reservado_resultante,
               usuario_id, fecha_hora
             ) VALUES (?, ?, 'ENTRADA', 10, 0, 10, 0, 0, ?, '2026-12-23T03:00:00-04:00');`
          )
          .run(productoPropioId, almacenId, usuarioId).lastInsertRowid
      );

      assert.throws(() => {
        ctx.db
          .prepare("UPDATE HISTORIAL SET accion = 'ALTERADO' WHERE historial_id = ?;")
          .run(histId);
      }, /solo adición/i);

      assert.throws(() => {
        ctx.db
          .prepare("DELETE FROM HISTORIAL WHERE historial_id = ?;")
          .run(histId);
      }, /solo adición/i);

      assert.throws(() => {
        ctx.db
          .prepare(
            "UPDATE MOVIMIENTOS_INVENTARIO SET cantidad = 999 WHERE movimiento_id = ?;"
          )
          .run(movId);
      }, /solo adición/i);

      assert.throws(() => {
        ctx.db
          .prepare(
            "DELETE FROM MOVIMIENTOS_INVENTARIO WHERE movimiento_id = ?;"
          )
          .run(movId);
      }, /solo adición/i);
    } finally {
      ctx.limpiar();
    }
  });

  it("16. migraciones son idempotentes y preservan datos existentes", () => {
    const ctx = crearDbTemporal();
    try {
      ctx.db
        .prepare("INSERT INTO ALMACENES (nombre) VALUES ('Almacén Persistente');")
        .run();

      const segunda = migrarBaseDatos(ctx.db);
      assert.equal(segunda.versionActual, VERSION_ESQUEMA);
      assert.deepEqual(segunda.migracionesAplicadas, []);

      const almacen = ctx.db
        .prepare("SELECT nombre FROM ALMACENES WHERE nombre = 'Almacén Persistente';")
        .get();
      assert.equal(almacen.nombre, "Almacén Persistente");

      const integridad = verificarIntegridad(ctx.db);
      assert.equal(integridad.ok, true);
    } finally {
      ctx.limpiar();
    }
  });

  it("17. rechaza UPDATE de PRODUCTO_PROVEEDOR que intente asociar un producto PROPIO", () => {
    const ctx = crearDbTemporal();
    try {
      const { productoPropioId, productoAliadoId } = insertarBaseMinima(ctx.db);
      const provId = Number(
        ctx.db
          .prepare("INSERT INTO PROVEEDORES (nombre) VALUES ('Proveedor Uno');")
          .run().lastInsertRowid
      );

      const ppId = Number(
        ctx.db
          .prepare(
            "INSERT INTO PRODUCTO_PROVEEDOR (producto_id, proveedor_id, fecha_inicio, estado) VALUES (?, ?, '2026-12-23', 'ACTIVA');"
          )
          .run(productoAliadoId, provId).lastInsertRowid
      );

      assert.throws(() => {
        ctx.db
          .prepare("UPDATE PRODUCTO_PROVEEDOR SET producto_id = ? WHERE producto_proveedor_id = ?;")
          .run(productoPropioId, ppId);
      }, /Solo productos ALIADO/i);
    } finally {
      ctx.limpiar();
    }
  });

  it("18. rechaza cambiar producto ALIADO a PROPIO cuando tiene historial de proveedor", () => {
    const ctx = crearDbTemporal();
    try {
      const { productoAliadoId } = insertarBaseMinima(ctx.db);
      const provId = Number(
        ctx.db
          .prepare("INSERT INTO PROVEEDORES (nombre) VALUES ('Proveedor Histórico');")
          .run().lastInsertRowid
      );

      ctx.db
        .prepare(
          "INSERT INTO PRODUCTO_PROVEEDOR (producto_id, proveedor_id, fecha_inicio, fecha_fin, estado) VALUES (?, ?, '2026-01-01', '2026-06-01', 'FINALIZADA');"
        )
        .run(productoAliadoId, provId);

      assert.throws(() => {
        ctx.db
          .prepare("UPDATE PRODUCTOS SET tipo_producto = 'PROPIO' WHERE producto_id = ?;")
          .run(productoAliadoId);
      }, /historial de proveedor/i);
    } finally {
      ctx.limpiar();
    }
  });

  it("19. rechaza INSERT y UPDATE en REGLAS_COMBO cuando producto_aliado_id no es ALIADO", () => {
    const ctx = crearDbTemporal();
    try {
      const { productoPropioId, productoAliadoId } = insertarBaseMinima(ctx.db);

      assert.throws(() => {
        ctx.db
          .prepare(
            "INSERT INTO REGLAS_COMBO (producto_aliado_id, nombre_combo, precio_combo_cop, vigente_desde) VALUES (?, 'Combo Inválido', 15000, '2026-12-23');"
          )
          .run(productoPropioId);
      }, /ALIADO/i);

      const comboId = Number(
        ctx.db
          .prepare(
            "INSERT INTO REGLAS_COMBO (producto_aliado_id, nombre_combo, precio_combo_cop, vigente_desde) VALUES (?, 'Combo Válido', 15000, '2026-12-23');"
          )
          .run(productoAliadoId).lastInsertRowid
      );

      assert.throws(() => {
        ctx.db
          .prepare("UPDATE REGLAS_COMBO SET producto_aliado_id = ? WHERE regla_combo_id = ?;")
          .run(productoPropioId, comboId);
      }, /ALIADO/i);
    } finally {
      ctx.limpiar();
    }
  });

  it("20. rechaza INSERT y UPDATE en DETALLE_COMBO cuando producto_propio_id no es PROPIO", () => {
    const ctx = crearDbTemporal();
    try {
      const { productoPropioId, productoAliadoId } = insertarBaseMinima(ctx.db);
      const comboId = Number(
        ctx.db
          .prepare(
            "INSERT INTO REGLAS_COMBO (producto_aliado_id, nombre_combo, precio_combo_cop, vigente_desde) VALUES (?, 'Combo Base', 15000, '2026-12-23');"
          )
          .run(productoAliadoId).lastInsertRowid
      );

      assert.throws(() => {
        ctx.db
          .prepare(
            "INSERT INTO DETALLE_COMBO (regla_combo_id, producto_propio_id, cantidad_minima) VALUES (?, ?, 2);"
          )
          .run(comboId, productoAliadoId);
      }, /PROPIO/i);

      const detId = Number(
        ctx.db
          .prepare(
            "INSERT INTO DETALLE_COMBO (regla_combo_id, producto_propio_id, cantidad_minima) VALUES (?, ?, 2);"
          )
          .run(comboId, productoPropioId).lastInsertRowid
      );

      assert.throws(() => {
        ctx.db
          .prepare("UPDATE DETALLE_COMBO SET producto_propio_id = ? WHERE detalle_combo_id = ?;")
          .run(productoAliadoId, detId);
      }, /PROPIO/i);
    } finally {
      ctx.limpiar();
    }
  });

  it("21. rechaza cambios de tipo_producto cuando existan referencias en REGLAS_COMBO o DETALLE_COMBO", () => {
    const ctx = crearDbTemporal();
    try {
      const { productoPropioId, productoAliadoId } = insertarBaseMinima(ctx.db);
      const comboId = Number(
        ctx.db
          .prepare(
            "INSERT INTO REGLAS_COMBO (producto_aliado_id, nombre_combo, precio_combo_cop, vigente_desde) VALUES (?, 'Combo Protegido', 18000, '2026-12-23');"
          )
          .run(productoAliadoId).lastInsertRowid
      );
      ctx.db
        .prepare(
          "INSERT INTO DETALLE_COMBO (regla_combo_id, producto_propio_id, cantidad_minima) VALUES (?, ?, 1);"
        )
        .run(comboId, productoPropioId);

      assert.throws(() => {
        ctx.db
          .prepare("UPDATE PRODUCTOS SET tipo_producto = 'PROPIO' WHERE producto_id = ?;")
          .run(productoAliadoId);
      }, /REGLAS_COMBO/i);

      assert.throws(() => {
        ctx.db
          .prepare("UPDATE PRODUCTOS SET tipo_producto = 'ALIADO' WHERE producto_id = ?;")
          .run(productoPropioId);
      }, /DETALLE_COMBO/i);
    } finally {
      ctx.limpiar();
    }
  });

  it("22. rechaza excepciones autorizadas por usuarios con rol PROMOTOR", () => {
    const ctx = crearDbTemporal();
    try {
      const promotorId = Number(
        ctx.db
          .prepare("INSERT INTO USUARIOS (nombre, rol) VALUES ('Promotor Uno', 'PROMOTOR');")
          .run().lastInsertRowid
      );
      const extId = crearExtraccionVigente(ctx.db, "PRM-001");
      const pedidoId = Number(
        ctx.db
          .prepare(
            "INSERT INTO PEDIDOS (codigo_pedido, promotor_codigo, fecha_pedido, estado, extraccion_id) VALUES ('PED-EXC-1', 'PRM-001', '2026-12-23', 'PENDIENTE_REVISION', ?);"
          )
          .run(extId).lastInsertRowid
      );

      assert.throws(() => {
        ctx.db
          .prepare(
            `INSERT INTO EXCEPCIONES_PEDIDO (
               pedido_id, tipo_excepcion, motivo, autorizado_por_usuario_id, fecha_autorizacion
             ) VALUES (?, 'CANTIDAD_MINIMA', 'Prueba no autorizada', ?, '2026-12-23T03:00:00-04:00');`
          )
          .run(pedidoId, promotorId);
      }, /ADMINISTRADOR u OPERADOR_OPERACIONES/i);
    } finally {
      ctx.limpiar();
    }
  });

  it("23. verifica restricciones de PAGOS para COP, USD y VES según el JSON", () => {
    const ctx = crearDbTemporal();
    try {
      const { usuarioId } = insertarBaseMinima(ctx.db);
      const extId = crearExtraccionVigente(ctx.db, "PRM-001");
      const pedidoId = Number(
        ctx.db
          .prepare(
            "INSERT INTO PEDIDOS (codigo_pedido, promotor_codigo, fecha_pedido, estado, extraccion_id) VALUES ('PED-PAG-1', 'PRM-001', '2026-12-23', 'APROBADO', ?);"
          )
          .run(extId).lastInsertRowid
      );
      const tasaUsdId = Number(
        ctx.db
          .prepare(
            "INSERT INTO TASAS_CAMBIO (moneda_origen, moneda_destino, valor_tasa, vigente_desde, registrado_por_usuario_id) VALUES ('USD', 'COP', '4200', '2026-12-23', ?);"
          )
          .run(usuarioId).lastInsertRowid
      );
      const tasaVesId = Number(
        ctx.db
          .prepare(
            "INSERT INTO TASAS_CAMBIO (moneda_origen, moneda_destino, valor_tasa, vigente_desde, registrado_por_usuario_id) VALUES ('VES', 'COP', '80', '2026-12-23', ?);"
          )
          .run(usuarioId).lastInsertRowid
      );

      ctx.db
        .prepare(
          "INSERT INTO PAGOS (pedido_id, moneda, monto_recibido, tasa_id, tasa_aplicada_snapshot, equivalente_cop, fecha_hora_pago, registrado_por_usuario_id) VALUES (?, 'COP', 50000, NULL, '1', 50000, '2026-12-23T03:00:00-04:00', ?);"
        )
        .run(pedidoId, usuarioId);
      ctx.db
        .prepare(
          "INSERT INTO PAGOS (pedido_id, moneda, monto_recibido, tasa_id, tasa_aplicada_snapshot, equivalente_cop, fecha_hora_pago, registrado_por_usuario_id) VALUES (?, 'USD', 1000, ?, '4200', 42000, '2026-12-23T03:05:00-04:00', ?);"
        )
        .run(pedidoId, tasaUsdId, usuarioId);
      ctx.db
        .prepare(
          "INSERT INTO PAGOS (pedido_id, moneda, monto_recibido, tasa_id, tasa_aplicada_snapshot, equivalente_cop, fecha_hora_pago, registrado_por_usuario_id) VALUES (?, 'VES', 10000, ?, '80', 8000, '2026-12-23T03:10:00-04:00', ?);"
        )
        .run(pedidoId, tasaVesId, usuarioId);

      assert.throws(() => {
        ctx.db
          .prepare(
            "INSERT INTO PAGOS (pedido_id, moneda, monto_recibido, tasa_id, tasa_aplicada_snapshot, equivalente_cop, fecha_hora_pago, registrado_por_usuario_id) VALUES (?, 'COP', 10000, ?, '1', 10000, '2026-12-23T03:15:00-04:00', ?);"
          )
          .run(pedidoId, tasaUsdId, usuarioId);
      }, /CHECK constraint failed/i);

      assert.throws(() => {
        ctx.db
          .prepare(
            "INSERT INTO PAGOS (pedido_id, moneda, monto_recibido, tasa_id, tasa_aplicada_snapshot, equivalente_cop, fecha_hora_pago, registrado_por_usuario_id) VALUES (?, 'EUR', 1000, NULL, '4500', 45000, '2026-12-23T03:20:00-04:00', ?);"
          )
          .run(pedidoId, usuarioId);
      }, /CHECK constraint failed/i);
    } finally {
      ctx.limpiar();
    }
  });

  it("24. rechaza porcentajes individuales de descuento superiores al 8%", () => {
    const ctx = crearDbTemporal();
    try {
      const { productoPropioId } = insertarBaseMinima(ctx.db);
      const extId = crearExtraccionVigente(ctx.db, "PRM-001");
      const pedidoId = Number(
        ctx.db
          .prepare(
            "INSERT INTO PEDIDOS (codigo_pedido, promotor_codigo, fecha_pedido, estado, extraccion_id) VALUES ('PED-DESC-1', 'PRM-001', '2026-12-23', 'BORRADOR', ?);"
          )
          .run(extId).lastInsertRowid
      );

      assert.throws(() => {
        ctx.db
          .prepare(
            "INSERT INTO REGLAS_DESCUENTO (producto_id, tipo_descuento, habilitado, porcentaje) VALUES (?, 'VOLUMEN', 1, 8.5);"
          )
          .run(productoPropioId);
      }, /CHECK constraint failed/i);

      assert.throws(() => {
        ctx.db
          .prepare(
            "INSERT INTO DETALLE_PEDIDO (pedido_id, producto_id, producto_nombre_snapshot, cantidad_solicitada, descuento_etiqueta_pct) VALUES (?, ?, 'Jamón Cocido', 2, 9);"
          )
          .run(pedidoId, productoPropioId);
      }, /CHECK constraint failed/i);
    } finally {
      ctx.limpiar();
    }
  });

  it("25. ejecuta rollback completo ante migración fallida sin registrar la versión", () => {
    const dir = mkdtempSync(join(tmpdir(), "gg-sqlite-fail-"));
    const ruta = join(dir, "fallo.sqlite");
    const db = abrirBaseDatos(ruta);
    try {
      // Simulamos una tabla previa incompatible que hará fallar la creación de índices de 1.2.0.
      db.exec("CREATE TABLE PRODUCTOS (producto_id INTEGER PRIMARY KEY);");

      assert.throws(() => {
        migrarBaseDatos(db);
      }, /no such column: familia_id/i);

      const tablas = db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%';")
        .all()
        .map((r) => r.name);

      assert.ok(tablas.includes("PRODUCTOS"), "Debe conservar la tabla preexistente");
      assert.equal(
        tablas.includes("USUARIOS"),
        false,
        "El rollback debe revertir la creación de las demás tablas de la migración fallida"
      );

      const versiones = db.prepare("SELECT version FROM ESQUEMA_MIGRACIONES;").all();
      assert.equal(versiones.length, 0, "La versión fallida no debe quedar registrada");
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
