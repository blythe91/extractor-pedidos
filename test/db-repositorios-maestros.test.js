import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { abrirBaseDatos, verificarIntegridad } from "../db/conexion.js";
import { inicializarBaseDatos } from "../db/migraciones.js";
import { crearRepositorioClientes } from "../db/repositorios/clientes.js";
import { crearRepositorioUsuarios } from "../db/repositorios/usuarios.js";
import { crearRepositorioFamilias } from "../db/repositorios/familias.js";
import { crearRepositorioProductos } from "../db/repositorios/productos.js";
import { crearRepositorioModalidades } from "../db/repositorios/modalidades.js";
import { crearRepositorioProveedores } from "../db/repositorios/proveedores.js";
import { crearRepositorioPrecios } from "../db/repositorios/precios.js";
import { crearRepositorioDescuentos } from "../db/repositorios/descuentos.js";
import { crearRepositorioCombos } from "../db/repositorios/combos.js";

function crearDbTemp() {
  const dir = mkdtempSync(join(tmpdir(), "gg-rep-m-"));
  const ruta = join(dir, "maestros.sqlite");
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

describe("Repositorios maestros y comerciales", () => {
  it("1. clientes: CRUD, búsqueda por código, filtros, actualización parcial y desactivación", () => {
    const ctx = crearDbTemp();
    try {
      const repo = crearRepositorioClientes(ctx.db);
      assert.deepEqual(repo.listar(), []);
      assert.equal(repo.buscarPorId(999), null);

      const c1 = repo.crear({
        codigo_cliente: "CLI-001",
        nombre: "Ana Pérez",
        telefono: "0414-0000001",
      });
      const c2 = repo.crear({
        codigo_cliente: "CLI-002",
        nombre: "Carlos Ruiz",
      });

      assert.equal(repo.buscarPorCodigo("CLI-001").cliente_id, c1.cliente_id);
      assert.equal(repo.listar({ busqueda: "Ana" }).length, 1);
      assert.equal(repo.listar({ activo: true }).length, 2);

      const act = repo.actualizar(c1.cliente_id, {
        direccion_predeterminada: "Av. Principal",
        telefono: null,
      });
      assert.equal(act.nombre, "Ana Pérez");
      assert.equal(act.telefono, null);
      assert.equal(act.direccion_predeterminada, "Av. Principal");

      assert.equal(repo.actualizar(999, { nombre: "No Existe" }), null);
      assert.throws(() => repo.actualizar(c1.cliente_id, {}), /al menos un campo/);
      assert.throws(
        () => repo.actualizar(c1.cliente_id, { codigo_cliente: "OTRO" }),
        /no permitido/
      );
      assert.throws(
        () => repo.crear({ codigo_cliente: "CLI-001", nombre: "Duplicado" }),
        /UNIQUE/i
      );

      const des = repo.desactivar(c2.cliente_id);
      assert.equal(des.activo, 0);
      assert.equal(repo.listar({ activo: true }).length, 1);
    } finally {
      ctx.limpiar();
    }
  });

  it("2. usuarios: CRUD, filtro por rol y desactivación", () => {
    const ctx = crearDbTemp();
    try {
      const repo = crearRepositorioUsuarios(ctx.db);
      const u1 = repo.crear({ nombre: "Admin", rol: "ADMINISTRADOR" });
      const u2 = repo.crear({ nombre: "Operador", rol: "OPERADOR_OPERACIONES" });
      repo.crear({ nombre: "Promotor", rol: "PROMOTOR" });

      assert.equal(repo.buscarPorId(u1.usuario_id).rol, "ADMINISTRADOR");
      assert.equal(repo.listarPorRol("OPERADOR_OPERACIONES").length, 1);
      assert.equal(repo.actualizar(u2.usuario_id, { nombre: "Operador 1" }).nombre, "Operador 1");
      assert.equal(repo.desactivar(u2.usuario_id).activo, 0);
      assert.equal(repo.listarPorRol("OPERADOR_OPERACIONES", { activo: true }).length, 0);
    } finally {
      ctx.limpiar();
    }
  });

  it("3. familias y productos: CRUD, SKU único, consultas por familia y tipo", () => {
    const ctx = crearDbTemp();
    try {
      const familias = crearRepositorioFamilias(ctx.db);
      const productos = crearRepositorioProductos(ctx.db);

      const fam = familias.crear({ codigo_familia: "EMB", nombre: "Embutidos" });
      const p1 = productos.crear({
        sku: "GG-JAM-001",
        familia_id: fam.familia_id,
        tipo_producto: "PROPIO",
        nombre_comercial: "Jamón Cocido",
        unidad_inventario: "kilogramos",
      });
      const p2 = productos.crear({
        sku: "AL-QSO-001",
        familia_id: fam.familia_id,
        tipo_producto: "ALIADO",
        nombre_comercial: "Queso Blanco",
        unidad_inventario: "kilogramos",
      });

      assert.equal(productos.buscarPorSku("GG-JAM-001").producto_id, p1.producto_id);
      assert.equal(familias.listarProductos(fam.familia_id).length, 2);
      assert.equal(productos.listarPorFamilia(fam.familia_id).length, 2);
      assert.equal(productos.listarPorTipo("ALIADO").length, 1);
      assert.equal(productos.actualizar(p1.producto_id, { cantidad_minima: 5 }).cantidad_minima, 5);
      assert.equal(productos.desactivar(p2.producto_id).activo, 0);
      assert.equal(familias.desactivar(fam.familia_id).activo, 0);
    } finally {
      ctx.limpiar();
    }
  });

  it("4. modalidades: CRUD, listado por SKU, unicidad y desactivación", () => {
    const ctx = crearDbTemp();
    try {
      const fam = crearRepositorioFamilias(ctx.db).crear({
        codigo_familia: "EMB",
        nombre: "Embutidos",
      });
      const prod = crearRepositorioProductos(ctx.db).crear({
        sku: "GG-PAN-001",
        familia_id: fam.familia_id,
        tipo_producto: "PROPIO",
        nombre_comercial: "Panceta",
        unidad_inventario: "kilogramos",
      });
      const repo = crearRepositorioModalidades(ctx.db);

      const m1 = repo.crear({
        producto_id: prod.producto_id,
        tipo_modalidad: "PESO",
        unidad_venta: "kilogramos",
      });
      repo.crear({
        producto_id: prod.producto_id,
        tipo_modalidad: "PIEZA_COMPLETA",
        unidad_venta: "piezas",
        requiere_revision_operativa: 1,
      });

      assert.equal(repo.listarPorProducto(prod.producto_id).length, 2);
      assert.throws(
        () =>
          repo.crear({
            producto_id: prod.producto_id,
            tipo_modalidad: "PESO",
            unidad_venta: "kilogramos",
          }),
        /UNIQUE/i
      );
      assert.equal(repo.desactivar(m1.modalidad_id).activa, 0);
    } finally {
      ctx.limpiar();
    }
  });

  it("5. proveedores: historial, un proveedor activo por SKU aliado y bloqueo a PROPIO", () => {
    const ctx = crearDbTemp();
    try {
      const fam = crearRepositorioFamilias(ctx.db).crear({
        codigo_familia: "ALI",
        nombre: "Aliados",
      });
      const productos = crearRepositorioProductos(ctx.db);
      const propio = productos.crear({
        sku: "GG-001",
        familia_id: fam.familia_id,
        tipo_producto: "PROPIO",
        nombre_comercial: "Chorizo",
        unidad_inventario: "paquetes",
      });
      const aliado = productos.crear({
        sku: "AL-001",
        familia_id: fam.familia_id,
        tipo_producto: "ALIADO",
        nombre_comercial: "Queso",
        unidad_inventario: "kilogramos",
      });

      const repo = crearRepositorioProveedores(ctx.db);
      const pr1 = repo.crear({ nombre: "Lácteos Táchira" });
      const pr2 = repo.crear({ nombre: "Distribuidora Andes" });

      assert.throws(
        () =>
          repo.asignarAProducto({
            producto_id: propio.producto_id,
            proveedor_id: pr1.proveedor_id,
            fecha_inicio: "2026-01-01",
          }),
        /ALIADO/i
      );

      const asig1 = repo.asignarAProducto({
        producto_id: aliado.producto_id,
        proveedor_id: pr1.proveedor_id,
        fecha_inicio: "2026-01-01",
      });
      assert.throws(
        () =>
          repo.asignarAProducto({
            producto_id: aliado.producto_id,
            proveedor_id: pr2.proveedor_id,
            fecha_inicio: "2026-02-01",
          }),
        /UNIQUE/i
      );

      repo.finalizarAsignacion(asig1.producto_proveedor_id, { fecha_fin: "2026-06-01" });
      repo.asignarAProducto({
        producto_id: aliado.producto_id,
        proveedor_id: pr2.proveedor_id,
        fecha_inicio: "2026-06-02",
      });

      assert.equal(repo.obtenerProveedorActual(aliado.producto_id).proveedor_id, pr2.proveedor_id);
      assert.equal(repo.listarHistorialPorProducto(aliado.producto_id).length, 2);
      assert.equal(repo.listarAsignacionesActivas().length, 1);
      assert.equal(repo.listarProductosPorProveedor(pr2.proveedor_id).length, 1);
    } finally {
      ctx.limpiar();
    }
  });

  it("6. precios, descuentos y combos: vigencia por fecha, reglas por SKU y componentes", () => {
    const ctx = crearDbTemp();
    try {
      const fam = crearRepositorioFamilias(ctx.db).crear({
        codigo_familia: "GEN",
        nombre: "General",
      });
      const productos = crearRepositorioProductos(ctx.db);
      const propio = productos.crear({
        sku: "GG-100",
        familia_id: fam.familia_id,
        tipo_producto: "PROPIO",
        nombre_comercial: "Jamón",
        unidad_inventario: "kilogramos",
      });
      const aliado = productos.crear({
        sku: "AL-100",
        familia_id: fam.familia_id,
        tipo_producto: "ALIADO",
        nombre_comercial: "Queso",
        unidad_inventario: "kilogramos",
      });

      const precios = crearRepositorioPrecios(ctx.db);
      precios.crear({
        producto_id: propio.producto_id,
        tipo_condicion: "MAYORISTA",
        precio_unitario_cop: 20000,
        vigente_desde: "2026-01-01",
        vigente_hasta: "2026-06-30",
      });
      precios.crear({
        producto_id: propio.producto_id,
        tipo_condicion: "MAYORISTA",
        precio_unitario_cop: 22000,
        vigente_desde: "2026-07-01",
      });

      assert.equal(
        precios.consultarVigentes(propio.producto_id, "2026-05-01")[0].precio_unitario_cop,
        20000
      );
      assert.equal(
        precios.consultarVigentes(propio.producto_id, "2026-12-23")[0].precio_unitario_cop,
        22000
      );
      assert.equal(precios.listarHistorialPorProducto(propio.producto_id).length, 2);

      const descuentos = crearRepositorioDescuentos(ctx.db);
      const d1 = descuentos.crear({
        producto_id: propio.producto_id,
        tipo_descuento: "VOLUMEN",
        habilitado: 1,
        porcentaje: 3,
        cantidad_minima: 10,
      });
      assert.equal(descuentos.listarHabilitadasPorProducto(propio.producto_id).length, 1);
      assert.equal(descuentos.desactivar(d1.regla_descuento_id).habilitado, 0);

      const combos = crearRepositorioCombos(ctx.db);
      const combo = combos.crear({
        producto_aliado_id: aliado.producto_id,
        nombre_combo: "Combo Desayuno",
        precio_combo_cop: 18000,
        vigente_desde: "2026-01-01",
      });
      combos.agregarComponente({
        regla_combo_id: combo.regla_combo_id,
        producto_propio_id: propio.producto_id,
        cantidad_minima: 2,
      });

      assert.equal(combos.listarComponentes(combo.regla_combo_id).length, 1);
      assert.equal(combos.listarCombosPorProductoPropio(propio.producto_id).length, 1);
      assert.equal(combos.listarPorProductoAliado(aliado.producto_id).length, 1);
      assert.equal(verificarIntegridad(ctx.db).ok, true);
    } finally {
      ctx.limpiar();
    }
  });

  it("7. métodos secundarios de familias, modalidades, proveedores, precios, combos y contrato de booleanos", () => {
    const ctx = crearDbTemp();
    try {
      const familias = crearRepositorioFamilias(ctx.db);
      const productos = crearRepositorioProductos(ctx.db);
      const modalidades = crearRepositorioModalidades(ctx.db);
      const proveedores = crearRepositorioProveedores(ctx.db);
      const precios = crearRepositorioPrecios(ctx.db);
      const combos = crearRepositorioCombos(ctx.db);

      // Familias: buscarPorCodigo y actualizar
      const fam = familias.crear({ codigo_familia: "FAM-SEC", nombre: "Inicial" });
      assert.equal(familias.buscarPorCodigo("FAM-SEC").familia_id, fam.familia_id);
      assert.equal(familias.buscarPorCodigo("NO-EXISTE"), null);
      assert.equal(
        familias.actualizar(fam.familia_id, { nombre: "Actualizada", descripcion: "Desc" }).nombre,
        "Actualizada"
      );

      const propio = productos.crear({
        sku: "GG-SEC-1",
        familia_id: fam.familia_id,
        tipo_producto: "PROPIO",
        nombre_comercial: "Propio Sec",
        unidad_inventario: "kilogramos",
      });
      const aliado = productos.crear({
        sku: "AL-SEC-1",
        familia_id: fam.familia_id,
        tipo_producto: "ALIADO",
        nombre_comercial: "Aliado Sec",
        unidad_inventario: "kilogramos",
      });

      // Modalidades: buscarPorId y actualizar
      const mod = modalidades.crear({
        producto_id: propio.producto_id,
        tipo_modalidad: "PESO",
        unidad_venta: "kilogramos",
      });
      assert.equal(modalidades.buscarPorId(mod.modalidad_id).unidad_venta, "kilogramos");
      assert.equal(modalidades.buscarPorId(9999), null);
      assert.equal(
        modalidades.actualizar(mod.modalidad_id, { descripcion: "Por kilo" }).descripcion,
        "Por kilo"
      );

      // Proveedores: actualizar y desactivar
      const prov = proveedores.crear({ nombre: "Prov Original" });
      assert.equal(proveedores.actualizar(prov.proveedor_id, { telefono: "0414-999" }).telefono, "0414-999");
      assert.equal(proveedores.desactivar(prov.proveedor_id).activo, 0);
      assert.deepEqual(proveedores.listar({ activo: true }), []);

      // Precios: desactivar y error sin fechaReferencia
      const cond = precios.crear({
        producto_id: propio.producto_id,
        tipo_condicion: "MAYORISTA",
        precio_unitario_cop: 25000,
        vigente_desde: "2026-01-01",
      });
      assert.throws(() => precios.consultarVigentes(propio.producto_id), /fechaReferencia/);
      assert.equal(precios.desactivar(cond.condicion_precio_id).activo, 0);
      assert.deepEqual(precios.consultarVigentes(propio.producto_id, "2026-12-23"), []);

      // Combos: actualizar, actualizarComponente y desactivar
      const combo = combos.crear({
        producto_aliado_id: aliado.producto_id,
        nombre_combo: "Combo Orig",
        precio_combo_cop: 15000,
        vigente_desde: "2026-01-01",
      });
      const comp = combos.agregarComponente({
        regla_combo_id: combo.regla_combo_id,
        producto_propio_id: propio.producto_id,
        cantidad_minima: 2,
      });
      assert.equal(combos.actualizar(combo.regla_combo_id, { precio_combo_cop: 16500 }).precio_combo_cop, 16500);
      assert.equal(combos.actualizarComponente(comp.detalle_combo_id, { cantidad_minima: 4 }).cantidad_minima, 4);
      assert.equal(combos.desactivar(combo.regla_combo_id).activo, 0);

      // Contrato de booleanos: 0/1 en creación/actualización, true/false admitidos en filtros
      assert.equal(familias.listar({ activo: true }).length, 1);
      assert.equal(familias.listar({ activo: false }).length, 0);
      const famInactiva = familias.crear({
        codigo_familia: "FAM-BOOL-0",
        nombre: "Inactiva",
        activo: 0,
      });
      assert.equal(famInactiva.activo, 0);
      assert.equal(familias.listar({ activo: false }).length, 1);
    } finally {
      ctx.limpiar();
    }
  });
});
