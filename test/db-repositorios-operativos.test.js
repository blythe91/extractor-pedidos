import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { abrirBaseDatos, verificarIntegridad } from "../db/conexion.js";
import { inicializarBaseDatos } from "../db/migraciones.js";
import { crearRepositorioUsuarios } from "../db/repositorios/usuarios.js";
import { crearRepositorioFamilias } from "../db/repositorios/familias.js";
import { crearRepositorioProductos } from "../db/repositorios/productos.js";
import { crearRepositorioPedidos } from "../db/repositorios/pedidos.js";
import { crearRepositorioExcepciones } from "../db/repositorios/excepciones.js";
import { crearRepositorioInventario } from "../db/repositorios/inventario.js";
import { crearRepositorioTasasCambio } from "../db/repositorios/tasas-cambio.js";
import { crearRepositorioPagos } from "../db/repositorios/pagos.js";
import { crearRepositorioHistorial } from "../db/repositorios/historial.js";

function crearDbTemp() {
  const dir = mkdtempSync(join(tmpdir(), "gg-rep-op-"));
  const ruta = join(dir, "operativos.sqlite");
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

describe("Repositorios operativos, financieros e historial", () => {
  it("1. pedidos: cliente_id NULL, JOIN con detalles, filtros y actualización parcial", () => {
    const ctx = crearDbTemp();
    try {
      const fam = crearRepositorioFamilias(ctx.db).crear({
        codigo_familia: "EMB",
        nombre: "Embutidos",
      });
      const prod = crearRepositorioProductos(ctx.db).crear({
        sku: "GG-SAL-001",
        familia_id: fam.familia_id,
        tipo_producto: "PROPIO",
        nombre_comercial: "Salchicha Tradicional",
        unidad_inventario: "cajas",
      });
      const repo = crearRepositorioPedidos(ctx.db);

      const p1 = repo.crear({
        codigo_pedido: "PED-001",
        promotor_codigo: "PRM-001",
        cliente_id: null,
        cliente_nombre_snapshot: "Ana Pérez",
        fecha_pedido: "2026-12-19",
        fecha_entrega: "2026-12-23",
        estado: "PENDIENTE_REVISION",
        extraccion_id: crearExtraccionVigente(ctx.db, "PRM-001"),
      });
      repo.agregarDetalle({
        pedido_id: p1.pedido_id,
        producto_id: prod.producto_id,
        producto_nombre_snapshot: "salchicha tradicional",
        sku_snapshot: "GG-SAL-001",
        cantidad_solicitada: 3,
        unidad_solicitada: "cajas",
      });

      const completo = repo.buscarConDetalles(p1.pedido_id);
      assert.equal(completo.cliente_id, null);
      assert.equal(completo.detalles.length, 1);
      assert.equal(completo.detalles[0].sku_snapshot, "GG-SAL-001");

      assert.equal(repo.listar({ cliente_id: null, promotor_codigo: "PRM-001" }).length, 1);
      assert.equal(
        repo.listar({ fecha_desde: "2026-12-19", fecha_hasta: "2026-12-20" }).length,
        1
      );
      assert.equal(repo.actualizar(p1.pedido_id, { estado: "APROBADO" }).estado, "APROBADO");
    } finally {
      ctx.limpiar();
    }
  });

  it("2. excepciones: registro, consulta de pendientes y bloqueo de rol PROMOTOR", () => {
    const ctx = crearDbTemp();
    try {
      const usuarios = crearRepositorioUsuarios(ctx.db);
      const admin = usuarios.crear({ nombre: "Admin", rol: "ADMINISTRADOR" });
      const promotor = usuarios.crear({ nombre: "Promotor", rol: "PROMOTOR" });

      const ped = crearRepositorioPedidos(ctx.db).crear({
        codigo_pedido: "PED-EXC-1",
        promotor_codigo: "PRM-001",
        fecha_pedido: "2026-12-23",
        estado: "PENDIENTE_REVISION",
        extraccion_id: crearExtraccionVigente(ctx.db, "PRM-001"),
      });

      const excepciones = crearRepositorioExcepciones(ctx.db);
      assert.throws(
        () =>
          excepciones.registrar({
            pedido_id: ped.pedido_id,
            tipo_excepcion: "CANTIDAD_MINIMA",
            motivo: "No autorizado",
            autorizado_por_usuario_id: promotor.usuario_id,
            fecha_autorizacion: "2026-12-23T04:00:00-04:00",
          }),
        /ADMINISTRADOR u OPERADOR_OPERACIONES/i
      );

      excepciones.registrar({
        pedido_id: ped.pedido_id,
        tipo_excepcion: "CANTIDAD_MINIMA",
        cantidad_solicitada: 1,
        cantidad_autorizada: 1,
        motivo: "Autorizado por gerencia",
        autorizado_por_usuario_id: admin.usuario_id,
        fecha_autorizacion: "2026-12-23T04:00:00-04:00",
      });

      assert.equal(excepciones.listarPendientes().length, 1);
      assert.equal(excepciones.listarPorAutorizador(admin.usuario_id).length, 1);
    } finally {
      ctx.limpiar();
    }
  });

  it("3. inventario: almacenes, existencias, disponibilidad, compromisos y movimientos inmutables", () => {
    const ctx = crearDbTemp();
    try {
      const admin = crearRepositorioUsuarios(ctx.db).crear({
        nombre: "Operador",
        rol: "OPERADOR_OPERACIONES",
      });
      const fam = crearRepositorioFamilias(ctx.db).crear({
        codigo_familia: "EMB",
        nombre: "Embutidos",
      });
      const prod = crearRepositorioProductos(ctx.db).crear({
        sku: "GG-MOR-001",
        familia_id: fam.familia_id,
        tipo_producto: "PROPIO",
        nombre_comercial: "Mortadela",
        unidad_inventario: "kilogramos",
      });
      const pedidos = crearRepositorioPedidos(ctx.db);
      const ped = pedidos.crear({
        codigo_pedido: "PED-INV-1",
        promotor_codigo: "PRM-002",
        fecha_pedido: "2026-12-23",
        estado: "APROBADO",
        extraccion_id: crearExtraccionVigente(ctx.db, "PRM-002"),
      });
      const det = pedidos.agregarDetalle({
        pedido_id: ped.pedido_id,
        producto_id: prod.producto_id,
        producto_nombre_snapshot: "mortadela",
        sku_snapshot: "GG-MOR-001",
        cantidad_solicitada: 5,
      });

      const inv = crearRepositorioInventario(ctx.db);
      const alm = inv.crearAlmacen({ nombre: "Almacén Principal" });
      const saldo = inv.registrarExistencia({
        producto_id: prod.producto_id,
        almacen_id: alm.almacen_id,
        existencia_fisica: 20,
        cantidad_reservada: 5,
      });
      assert.equal(saldo.disponible, 15);

      const comp = inv.registrarCompromiso({
        detalle_id: det.detalle_id,
        producto_id: prod.producto_id,
        almacen_id: alm.almacen_id,
        cantidad_aprobada: 5,
        cantidad_reservada: 5,
      });
      assert.equal(inv.listarCompromisosPorPedido(ped.pedido_id).length, 1);

      const mov = inv.registrarMovimiento({
        producto_id: prod.producto_id,
        almacen_id: alm.almacen_id,
        pedido_id: ped.pedido_id,
        compromiso_id: comp.compromiso_id,
        tipo_movimiento: "RESERVA_PEDIDO",
        cantidad: 5,
        fisico_anterior: 20,
        fisico_resultante: 20,
        reservado_anterior: 0,
        reservado_resultante: 5,
        usuario_id: admin.usuario_id,
        fecha_hora: "2026-12-23T04:05:00-04:00",
      });

      assert.equal(inv.listarMovimientosPorPedido(ped.pedido_id).length, 1);
      assert.equal(mov.fisico_resultante, 20);
      assert.throws(
        () => ctx.db.prepare("DELETE FROM MOVIMIENTOS_INVENTARIO;").run(),
        /solo adición/i
      );
    } finally {
      ctx.limpiar();
    }
  });

  it("4. tasas de cambio, pagos parciales multi-moneda e historial inmutable", () => {
    const ctx = crearDbTemp();
    try {
      const admin = crearRepositorioUsuarios(ctx.db).crear({
        nombre: "Admin Finanzas",
        rol: "ADMINISTRADOR",
      });
      const ped = crearRepositorioPedidos(ctx.db).crear({
        codigo_pedido: "PED-FIN-1",
        promotor_codigo: "PRM-003",
        fecha_pedido: "2026-12-23",
        estado: "APROBADO",
        extraccion_id: crearExtraccionVigente(ctx.db, "PRM-003"),
      });

      const tasas = crearRepositorioTasasCambio(ctx.db);
      tasas.registrar({
        moneda_origen: "USD",
        valor_tasa: "4100",
        vigente_desde: "2026-12-20T00:00:00-04:00",
        registrado_por_usuario_id: admin.usuario_id,
      });
      const tasaUsd = tasas.registrar({
        moneda_origen: "USD",
        valor_tasa: "4200",
        vigente_desde: "2026-12-23T00:00:00-04:00",
        registrado_por_usuario_id: admin.usuario_id,
      });

      assert.equal(
        tasas.consultarVigente("USD", "2026-12-23T04:00:00-04:00").tasa_id,
        tasaUsd.tasa_id
      );
      assert.equal(tasas.listarHistorial("USD").length, 2);

      const pagos = crearRepositorioPagos(ctx.db);
      pagos.registrar({
        pedido_id: ped.pedido_id,
        moneda: "COP",
        monto_recibido: 100000,
        tasa_id: null,
        tasa_aplicada_snapshot: "1",
        equivalente_cop: 100000,
        fecha_hora_pago: "2026-12-23T04:10:00-04:00",
        registrado_por_usuario_id: admin.usuario_id,
      });
      pagos.registrar({
        pedido_id: ped.pedido_id,
        moneda: "USD",
        monto_recibido: 2000,
        tasa_id: tasaUsd.tasa_id,
        tasa_aplicada_snapshot: "4200",
        equivalente_cop: 84000,
        fecha_hora_pago: "2026-12-23T04:15:00-04:00",
        registrado_por_usuario_id: admin.usuario_id,
      });

      assert.equal(pagos.listarPorPedido(ped.pedido_id).length, 2);
      assert.equal(pagos.listarPorMoneda("USD").length, 1);

      const historial = crearRepositorioHistorial(ctx.db);
      historial.registrar({
        entidad: "PEDIDOS",
        entidad_id: ped.pedido_id,
        accion: "PAGO_REGISTRADO",
        usuario_id: admin.usuario_id,
        fecha_hora: "2026-12-23T04:15:00-04:00",
      });
      assert.equal(historial.listarPorPedido(ped.pedido_id).length, 1);
      assert.equal(historial.listarPorUsuario(admin.usuario_id).length, 1);
      assert.throws(() => ctx.db.prepare("DELETE FROM HISTORIAL;").run(), /solo adición/i);
      assert.equal(verificarIntegridad(ctx.db).ok, true);
    } finally {
      ctx.limpiar();
    }
  });

  it("5. pedidos: buscarPorCodigo, buscarConDetalles sin ítems e inexistente, y actualizarDetalle", () => {
    const ctx = crearDbTemp();
    try {
      const fam = crearRepositorioFamilias(ctx.db).crear({
        codigo_familia: "EMB-S",
        nombre: "Embutidos",
      });
      const prod = crearRepositorioProductos(ctx.db).crear({
        sku: "GG-DET-1",
        familia_id: fam.familia_id,
        tipo_producto: "PROPIO",
        nombre_comercial: "Salchicha",
        unidad_inventario: "cajas",
      });
      const repo = crearRepositorioPedidos(ctx.db);

      const ped = repo.crear({
        codigo_pedido: "PED-SIN-DET",
        promotor_codigo: "PRM-001",
        fecha_pedido: "2026-12-23",
        estado: "BORRADOR",
        extraccion_id: crearExtraccionVigente(ctx.db, "PRM-001"),
      });

      assert.equal(repo.buscarPorCodigo("PED-SIN-DET").pedido_id, ped.pedido_id);
      assert.equal(repo.buscarPorCodigo("NO-EXISTE"), null);
      assert.equal(repo.buscarConDetalles(9999), null);

      const sinDetalles = repo.buscarConDetalles(ped.pedido_id);
      assert.deepEqual(sinDetalles.detalles, []);

      const det = repo.agregarDetalle({
        pedido_id: ped.pedido_id,
        producto_id: prod.producto_id,
        producto_nombre_snapshot: "salchicha",
        cantidad_solicitada: 2,
      });
      const detAct = repo.actualizarDetalle(det.detalle_id, {
        precio_unitario_original_cop: 10000,
        descuento_volumen_pct: 3,
        descuento_total_pct: 3,
        precio_unitario_final_cop: 9700,
        subtotal_cop: 19400,
      });
      assert.equal(detAct.subtotal_cop, 19400);
      assert.equal(repo.actualizarDetalle(9999, { notas: "x" }), null);
    } finally {
      ctx.limpiar();
    }
  });

  it("6. métodos secundarios de excepciones, inventario, pagos, tasas-cambio e historial", () => {
    const ctx = crearDbTemp();
    try {
      const admin = crearRepositorioUsuarios(ctx.db).crear({
        nombre: "Admin",
        rol: "ADMINISTRADOR",
      });
      const fam = crearRepositorioFamilias(ctx.db).crear({
        codigo_familia: "INV-S",
        nombre: "Inventario",
      });
      const prod = crearRepositorioProductos(ctx.db).crear({
        sku: "GG-INV-S",
        familia_id: fam.familia_id,
        tipo_producto: "PROPIO",
        nombre_comercial: "Jamón",
        unidad_inventario: "kilogramos",
      });
      const pedidos = crearRepositorioPedidos(ctx.db);
      const ped = pedidos.crear({
        codigo_pedido: "PED-SEC-1",
        promotor_codigo: "PRM-001",
        fecha_pedido: "2026-12-23",
        estado: "APROBADO",
        extraccion_id: crearExtraccionVigente(ctx.db, "PRM-001"),
      });
      const det = pedidos.agregarDetalle({
        pedido_id: ped.pedido_id,
        producto_id: prod.producto_id,
        producto_nombre_snapshot: "jamón",
        cantidad_solicitada: 5,
      });

      // Excepciones: buscarPorId, listarPorPedido, listarPorTipo
      const excepciones = crearRepositorioExcepciones(ctx.db);
      const exc = excepciones.registrar({
        pedido_id: ped.pedido_id,
        detalle_id: det.detalle_id,
        tipo_excepcion: "FALTA_INVENTARIO",
        motivo: "Reposición pendiente",
        autorizado_por_usuario_id: admin.usuario_id,
        fecha_autorizacion: "2026-12-23T04:00:00-04:00",
      });
      assert.equal(excepciones.buscarPorId(exc.excepcion_id).tipo_excepcion, "FALTA_INVENTARIO");
      assert.equal(excepciones.buscarPorId(9999), null);
      assert.equal(excepciones.listarPorPedido(ped.pedido_id).length, 1);
      assert.equal(excepciones.listarPorTipo("FALTA_INVENTARIO").length, 1);

      // Inventario: actualizarAlmacen, desactivarAlmacen, actualizarExistencia, actualizarCompromiso
      const inv = crearRepositorioInventario(ctx.db);
      const alm = inv.crearAlmacen({ nombre: "Almacén A" });
      assert.equal(inv.actualizarAlmacen(alm.almacen_id, { nombre: "Almacén B" }).nombre, "Almacén B");

      inv.registrarExistencia({
        producto_id: prod.producto_id,
        almacen_id: alm.almacen_id,
        existencia_fisica: 30,
        cantidad_reservada: 0,
      });
      const saldoAct = inv.actualizarExistencia(prod.producto_id, alm.almacen_id, {
        cantidad_reservada: 5,
      });
      assert.equal(saldoAct.disponible, 25);

      const comp = inv.registrarCompromiso({
        detalle_id: det.detalle_id,
        producto_id: prod.producto_id,
        almacen_id: alm.almacen_id,
        cantidad_aprobada: 5,
        cantidad_reservada: 5,
      });
      assert.equal(inv.buscarCompromisoPorDetalle(det.detalle_id).compromiso_id, comp.compromiso_id);
      assert.equal(
        inv.actualizarCompromiso(comp.compromiso_id, {
          cantidad_reservada: 0,
          cantidad_despachada: 5,
          estado: "CUMPLIDO",
        }).estado,
        "CUMPLIDO"
      );
      assert.equal(inv.desactivarAlmacen(alm.almacen_id).activo, 0);

      // Tasas y Pagos: buscarPorId, listarPorRangoFechas y error sin fechaReferencia
      const tasas = crearRepositorioTasasCambio(ctx.db);
      const tasa = tasas.registrar({
        moneda_origen: "USD",
        valor_tasa: "4200",
        vigente_desde: "2026-12-23T00:00:00-04:00",
        registrado_por_usuario_id: admin.usuario_id,
      });
      assert.throws(() => tasas.consultarVigente("USD"), /fechaReferencia/);
      assert.equal(
        tasas.listarPorRangoFechas("2026-12-22T00:00:00-04:00", "2026-12-24T00:00:00-04:00", {
          moneda_origen: "USD",
        }).length,
        1
      );
      assert.deepEqual(
        tasas.listarPorRangoFechas("2026-12-01T00:00:00-04:00", "2026-12-02T00:00:00-04:00"),
        []
      );

      const pagos = crearRepositorioPagos(ctx.db);
      const pago = pagos.registrar({
        pedido_id: ped.pedido_id,
        moneda: "USD",
        monto_recibido: 1000,
        tasa_id: tasa.tasa_id,
        tasa_aplicada_snapshot: "4200",
        equivalente_cop: 42000,
        fecha_hora_pago: "2026-12-23T04:10:00-04:00",
        registrado_por_usuario_id: admin.usuario_id,
      });
      assert.equal(pagos.buscarPorId(pago.pago_id).moneda, "USD");
      assert.equal(pagos.buscarPorId(9999), null);
      assert.equal(
        pagos.listarPorRangoFechas("2026-12-23T00:00:00-04:00", "2026-12-23T23:59:59-04:00").length,
        1
      );

      // Historial: buscarPorId y listarPorEntidad
      const historial = crearRepositorioHistorial(ctx.db);
      const ev = historial.registrar({
        entidad: "COMPROMISOS_INVENTARIO",
        entidad_id: comp.compromiso_id,
        accion: "CUMPLIDO",
        usuario_id: admin.usuario_id,
        fecha_hora: "2026-12-23T04:15:00-04:00",
      });
      assert.equal(historial.buscarPorId(ev.historial_id).accion, "CUMPLIDO");
      assert.equal(historial.buscarPorId(9999), null);
      assert.equal(historial.listarPorEntidad("COMPROMISOS_INVENTARIO", comp.compromiso_id).length, 1);
    } finally {
      ctx.limpiar();
    }
  });
});
