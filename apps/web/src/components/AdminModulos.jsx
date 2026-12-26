import { useEffect, useMemo, useState } from "react";
import { solicitarApi } from "../api.js";
import {
  esCorreoElectronicoValido,
  esTelefonoCelularValido,
  normalizarCorreoElectronico,
  normalizarTelefonoCelular,
  ROLES_USUARIO_PERMITIDOS,
  TIPOS_PRODUCTO_PERMITIDOS,
  UNIDADES_INVENTARIO_PERMITIDAS,
} from "../../../../src/catalogos.js";
import {
  BadgeEstado,
  EstadoLista,
  ModalBase,
  ModalConfirmacion,
  ModalDetalle,
  Paginacion,
} from "./UiComunes.jsx";

const TAMANO_PAGINA = 10;

function paginarLocal(items, pagina) {
  const total = items.length;
  const totalPaginas = Math.max(1, Math.ceil(total / TAMANO_PAGINA));
  const paginaSegura = Math.min(Math.max(1, pagina), totalPaginas);
  const inicio = (paginaSegura - 1) * TAMANO_PAGINA;
  return {
    items: items.slice(inicio, inicio + TAMANO_PAGINA),
    pagina: paginaSegura,
    totalPaginas,
    total,
  };
}

export function ClientesVista({ usuario, onSesionExpirada }) {
  const esAdmin = usuario.rol === "ADMINISTRADOR";
  const esPromotor = usuario.rol === "PROMOTOR";
  const [clientes, setClientes] = useState([]);
  const [busqueda, setBusqueda] = useState("");
  const [activoFiltro, setActivoFiltro] = useState("");
  const [pagina, setPagina] = useState(1);
  const [cargando, setCargando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [errorLista, setErrorLista] = useState("");
  const [avisoGlobal, setAvisoGlobal] = useState("");

  // Modales
  const [modalFormAbierto, setModalFormAbierto] = useState(false);
  const [editandoId, setEditandoId] = useState(null);
  const [errorForm, setErrorForm] = useState("");
  const [codigo, setCodigo] = useState("");
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [direccion, setDireccion] = useState("");
  const [notas, setNotas] = useState("");

  const [detalleCliente, setDetalleCliente] = useState(null);
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [procesandoConfirm, setProcesandoConfirm] = useState(false);

  async function cargar() {
    setCargando(true);
    setErrorLista("");
    try {
      const params = new URLSearchParams();
      if (busqueda.trim()) params.set("busqueda", busqueda.trim());
      if (!esPromotor && activoFiltro !== "") params.set("activo", activoFiltro);
      const q = params.toString();
      const res = await solicitarApi(`/api/clientes${q ? `?${q}` : ""}`);
      setClientes(res.clientes ?? []);
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setErrorLista(err.message);
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    setPagina(1);
    cargar();
  }, [activoFiltro]);

  const paginado = useMemo(() => paginarLocal(clientes, pagina), [clientes, pagina]);

  function abrirNuevo() {
    setEditandoId(null);
    setCodigo("");
    setNombre("");
    setTelefono("");
    setDireccion("");
    setNotas("");
    setErrorForm("");
    setModalFormAbierto(true);
  }

  function abrirEditar(c) {
    setDetalleCliente(null);
    setEditandoId(c.cliente_id);
    setCodigo(c.codigo_cliente);
    setNombre(c.nombre);
    setTelefono(c.telefono ?? "");
    setDireccion(c.direccion_predeterminada ?? "");
    setNotas(c.notas ?? "");
    setErrorForm("");
    setModalFormAbierto(true);
  }

  async function guardar(e) {
    e.preventDefault();
    setErrorForm("");
    if (!editandoId && !codigo.trim()) {
      setErrorForm("El código de cliente es obligatorio.");
      return;
    }
    if (!nombre.trim()) {
      setErrorForm("El nombre del cliente es obligatorio.");
      return;
    }

    setGuardando(true);
    try {
      if (editandoId) {
        await solicitarApi(`/api/clientes/${editandoId}`, {
          method: "PATCH",
          body: {
            nombre: nombre.trim(),
            telefono: telefono.trim() || null,
            direccion_predeterminada: direccion.trim() || null,
            notas: notas.trim() || null,
          },
        });
        setAvisoGlobal("Cliente actualizado correctamente.");
      } else {
        await solicitarApi("/api/clientes", {
          method: "POST",
          body: {
            codigo_cliente: codigo.trim(),
            nombre: nombre.trim(),
            telefono: telefono.trim() || null,
            direccion_predeterminada: direccion.trim() || null,
            notas: notas.trim() || null,
          },
        });
        setAvisoGlobal("Cliente registrado correctamente.");
      }
      setModalFormAbierto(false);
      await cargar();
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setErrorForm(err.message);
    } finally {
      setGuardando(false);
    }
  }

  async function ejecutarCambioEstado() {
    if (!confirmTarget) return;
    const nuevoEstado = confirmTarget.activo === 1 ? 0 : 1;
    setProcesandoConfirm(true);
    setErrorLista("");
    try {
      await solicitarApi(`/api/clientes/${confirmTarget.cliente_id}`, {
        method: "PATCH",
        body: { activo: nuevoEstado },
      });
      setAvisoGlobal(
        nuevoEstado === 1
          ? `Cliente ${confirmTarget.codigo_cliente} activado.`
          : `Cliente ${confirmTarget.codigo_cliente} desactivado.`
      );
      setConfirmTarget(null);
      setDetalleCliente(null);
      await cargar();
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setErrorLista(err.message);
    } finally {
      setProcesandoConfirm(false);
    }
  }

  return (
    <section className="card">
      <div className="section-header">
        <h2>Clientes</h2>
        {esAdmin && (
          <button type="button" className="btn" onClick={abrirNuevo}>
            + Nuevo cliente
          </button>
        )}
      </div>

      {avisoGlobal && <div className="alert alert-ok">{avisoGlobal}</div>}

      <form
        className="filter-bar"
        onSubmit={(e) => {
          e.preventDefault();
          setPagina(1);
          cargar();
        }}
      >
        <input
          className="filter-grow"
          type="text"
          placeholder="Buscar por código o nombre..."
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
        />
        {!esPromotor && (
          <select
            value={activoFiltro}
            onChange={(e) => setActivoFiltro(e.target.value)}
            aria-label="Filtrar por estado"
          >
            <option value="">Todos los estados</option>
            <option value="1">Activos</option>
            <option value="0">Inactivos</option>
          </select>
        )}
        <button className="btn btn-sec" type="submit" disabled={cargando}>
          Buscar
        </button>
      </form>

      <EstadoLista
        cargando={cargando}
        vacio={clientes.length === 0}
        error={errorLista}
        textoCargando="Cargando clientes..."
        textoVacio="No hay clientes registrados con los filtros actuales."
      />

      {!cargando && clientes.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Nombre</th>
                  {!esPromotor && <th className="col-hide-sm">Teléfono</th>}
                  <th>Estado</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {paginado.items.map((c) => (
                  <tr key={c.cliente_id}>
                    <td>
                      <code>{c.codigo_cliente}</code>
                    </td>
                    <td>{c.nombre}</td>
                    {!esPromotor && (
                      <td className="col-hide-sm muted">
                        {c.telefono ?? "Sin teléfono"}
                      </td>
                    )}
                    <td>
                      <BadgeEstado
                        texto={c.activo === 1 ? "Activo" : "Inactivo"}
                        variante={c.activo === 1 ? "ok" : "err"}
                      />
                    </td>
                    <td>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn btn-sec btn-sm"
                          onClick={() => setDetalleCliente(c)}
                        >
                          Ver detalle
                        </button>
                        {esAdmin && (
                          <>
                            <button
                              type="button"
                              className="btn btn-sec btn-sm"
                              onClick={() => abrirEditar(c)}
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              className="btn btn-sec btn-sm"
                              onClick={() => setConfirmTarget(c)}
                            >
                              {c.activo === 1 ? "Desactivar" : "Activar"}
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Paginacion
            pagina={paginado.pagina}
            totalPaginas={paginado.totalPaginas}
            total={paginado.total}
            cargando={cargando}
            onCambiarPagina={setPagina}
          />
        </>
      )}

      <ModalBase
        abierto={modalFormAbierto}
        titulo={editandoId ? "Editar Cliente" : "Nuevo Cliente"}
        onCerrar={() => !guardando && setModalFormAbierto(false)}
      >
        {errorForm && <div className="alert alert-err">{errorForm}</div>}
        <form id="form-cliente" onSubmit={guardar} className="form-grid">
          <div className="field">
            <label htmlFor="cli-codigo">Código de cliente</label>
            <input
              id="cli-codigo"
              type="text"
              value={codigo}
              onChange={(e) => setCodigo(e.target.value)}
              disabled={Boolean(editandoId) || guardando}
              placeholder="Ej.: CLI-001"
            />
          </div>
          <div className="field">
            <label htmlFor="cli-nombre">Nombre comercial / razón social</label>
            <input
              id="cli-nombre"
              type="text"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              disabled={guardando}
            />
          </div>
          <div className="field">
            <label htmlFor="cli-tel">Teléfono (opcional)</label>
            <input
              id="cli-tel"
              type="text"
              value={telefono}
              onChange={(e) => setTelefono(e.target.value)}
              disabled={guardando}
            />
          </div>
          <div className="field">
            <label htmlFor="cli-dir">Dirección predeterminada (opcional)</label>
            <input
              id="cli-dir"
              type="text"
              value={direccion}
              onChange={(e) => setDireccion(e.target.value)}
              disabled={guardando}
            />
          </div>
          <div className="field field-full">
            <label htmlFor="cli-notas">Notas (opcional)</label>
            <textarea
              id="cli-notas"
              rows={2}
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              disabled={guardando}
            />
          </div>
        </form>
        <div className="row-actions" style={{ justifyContent: "flex-end", marginTop: "1rem" }}>
          <button
            type="button"
            className="btn btn-sec"
            disabled={guardando}
            onClick={() => setModalFormAbierto(false)}
          >
            Cancelar
          </button>
          <button type="submit" form="form-cliente" className="btn" disabled={guardando}>
            {guardando ? "Guardando..." : editandoId ? "Guardar cambios" : "Registrar cliente"}
          </button>
        </div>
      </ModalBase>

      <ModalDetalle
        abierto={Boolean(detalleCliente)}
        titulo={detalleCliente ? `Cliente ${detalleCliente.codigo_cliente}` : ""}
        onCerrar={() => setDetalleCliente(null)}
        secciones={
          detalleCliente
            ? [
                {
                  titulo: "Información del cliente",
                  campos: [
                    { etiqueta: "Código", valor: detalleCliente.codigo_cliente },
                    { etiqueta: "Nombre", valor: detalleCliente.nombre },
                    {
                      etiqueta: "Estado",
                      valor: detalleCliente.activo === 1 ? "Activo" : "Inactivo",
                    },
                    ...(!esPromotor
                      ? [
                          { etiqueta: "Teléfono", valor: detalleCliente.telefono },
                          {
                            etiqueta: "Dirección predeterminada",
                            valor: detalleCliente.direccion_predeterminada,
                          },
                          { etiqueta: "Notas", valor: detalleCliente.notas },
                        ]
                      : []),
                  ],
                },
              ]
            : []
        }
        acciones={
          esAdmin &&
          detalleCliente && (
            <>
              <button
                type="button"
                className="btn btn-sec"
                onClick={() => abrirEditar(detalleCliente)}
              >
                Editar
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => setConfirmTarget(detalleCliente)}
              >
                {detalleCliente.activo === 1 ? "Desactivar" : "Activar"}
              </button>
            </>
          )
        }
      />

      <ModalConfirmacion
        abierto={Boolean(confirmTarget)}
        titulo={
          confirmTarget?.activo === 1 ? "Confirmar desactivación" : "Confirmar activación"
        }
        detalleRegistro={
          confirmTarget
            ? `${confirmTarget.codigo_cliente} — ${confirmTarget.nombre}`
            : null
        }
        descripcion={
          confirmTarget?.activo === 1
            ? "El cliente quedará inactivo y no aparecerá para consultas de promotores ni nuevas asignaciones."
            : "El cliente volverá a estar activo en el catálogo."
        }
        textoConfirmar={confirmTarget?.activo === 1 ? "Desactivar" : "Activar"}
        peligroso={confirmTarget?.activo === 1}
        procesando={procesandoConfirm}
        onCancelar={() => setConfirmTarget(null)}
        onConfirmar={ejecutarCambioEstado}
      />
    </section>
  );
}

export function ProductosVista({ usuario, onSesionExpirada }) {
  const esAdmin = usuario.rol === "ADMINISTRADOR";
  const esPromotor = usuario.rol === "PROMOTOR";
  const [productos, setProductos] = useState([]);
  const [familias, setFamilias] = useState([]);
  const [busqueda, setBusqueda] = useState("");
  const [familiaFiltro, setFamiliaFiltro] = useState("");
  const [tipoFiltro, setTipoFiltro] = useState("");
  const [activoFiltro, setActivoFiltro] = useState("");
  const [pagina, setPagina] = useState(1);
  const [cargando, setCargando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [errorLista, setErrorLista] = useState("");
  const [avisoGlobal, setAvisoGlobal] = useState("");

  // Modal Producto
  const [modalProdAbierto, setModalProdAbierto] = useState(false);
  const [editandoId, setEditandoId] = useState(null);
  const [errorProd, setErrorProd] = useState("");
  const [sku, setSku] = useState("");
  const [familiaId, setFamiliaId] = useState("");
  const [tipoProducto, setTipoProducto] = useState("PROPIO");
  const [nombreComercial, setNombreComercial] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [unidadInventario, setUnidadInventario] = useState("kilogramos");
  const [cantidadMinima, setCantidadMinima] = useState("");

  // Modal Familia
  const [modalFamAbierto, setModalFamAbierto] = useState(false);
  const [errorFam, setErrorFam] = useState("");
  const [codFamNuevo, setCodFamNuevo] = useState("");
  const [nomFamNuevo, setNomFamNuevo] = useState("");
  const [descFamNuevo, setDescFamNuevo] = useState("");

  const [detalleProd, setDetalleProd] = useState(null);
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [procesandoConfirm, setProcesandoConfirm] = useState(false);

  async function cargar() {
    setCargando(true);
    setErrorLista("");
    try {
      const params = new URLSearchParams();
      if (busqueda.trim()) params.set("busqueda", busqueda.trim());
      if (familiaFiltro) params.set("familia_id", familiaFiltro);
      if (!esPromotor && tipoFiltro) params.set("tipo_producto", tipoFiltro);
      if (!esPromotor && activoFiltro !== "") params.set("activo", activoFiltro);
      const q = params.toString();
      const promesas = [solicitarApi(`/api/productos${q ? `?${q}` : ""}`)];
      if (!esPromotor) {
        promesas.push(solicitarApi("/api/familias?activo=1"));
      }
      const [resProd, resFam] = await Promise.all(promesas);
      setProductos(resProd.productos ?? []);
      if (resFam) {
        const fams = resFam.familias ?? [];
        setFamilias(fams);
        if (fams.length > 0 && !fams.some((f) => String(f.familia_id) === familiaId)) {
          setFamiliaId(String(fams[0].familia_id));
        } else if (fams.length === 0) {
          setFamiliaId("");
        }
      }
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setErrorLista(err.message);
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    setPagina(1);
    cargar();
  }, [familiaFiltro, tipoFiltro, activoFiltro]);

  const paginado = useMemo(() => paginarLocal(productos, pagina), [productos, pagina]);
  const mapaFamilias = useMemo(
    () => new Map(familias.map((f) => [f.familia_id, `${f.codigo_familia} — ${f.nombre}`])),
    [familias]
  );

  function abrirNuevoProducto() {
    setEditandoId(null);
    setSku("");
    setFamiliaId(familias[0] ? String(familias[0].familia_id) : "");
    setTipoProducto("PROPIO");
    setNombreComercial("");
    setDescripcion("");
    setUnidadInventario("kilogramos");
    setCantidadMinima("");
    setErrorProd("");
    setModalProdAbierto(true);
  }

  function abrirEditarProducto(p) {
    setDetalleProd(null);
    setEditandoId(p.producto_id);
    setSku(p.sku);
    setFamiliaId(String(p.familia_id));
    setTipoProducto(p.tipo_producto);
    setNombreComercial(p.nombre_comercial);
    setDescripcion(p.descripcion ?? "");
    setUnidadInventario(p.unidad_inventario);
    setCantidadMinima(p.cantidad_minima !== null ? String(p.cantidad_minima) : "");
    setErrorProd("");
    setModalProdAbierto(true);
  }

  async function guardarProducto(e) {
    e.preventDefault();
    setErrorProd("");

    if (!editandoId && !sku.trim()) {
      setErrorProd("El SKU es obligatorio.");
      return;
    }
    if (!familiaId) {
      setErrorProd("Selecciona una familia de producto activa.");
      return;
    }
    if (!nombreComercial.trim()) {
      setErrorProd("El nombre comercial es obligatorio.");
      return;
    }
    if (!UNIDADES_INVENTARIO_PERMITIDAS.includes(unidadInventario)) {
      setErrorProd(
        `Unidad de inventario no permitida. Selecciona una de: ${UNIDADES_INVENTARIO_PERMITIDAS.join(", ")}.`
      );
      return;
    }

    let cantMinNum = null;
    if (String(cantidadMinima).trim() !== "") {
      cantMinNum = Number(cantidadMinima);
      if (!Number.isFinite(cantMinNum) || cantMinNum <= 0) {
        setErrorProd("La cantidad mínima debe ser un número positivo.");
        return;
      }
    }

    setGuardando(true);
    try {
      if (editandoId) {
        await solicitarApi(`/api/productos/${editandoId}`, {
          method: "PATCH",
          body: {
            familia_id: Number(familiaId),
            tipo_producto: tipoProducto,
            nombre_comercial: nombreComercial.trim(),
            descripcion: descripcion.trim() || null,
            unidad_inventario: unidadInventario,
            cantidad_minima: cantMinNum,
          },
        });
        setAvisoGlobal("Producto actualizado correctamente.");
      } else {
        await solicitarApi("/api/productos", {
          method: "POST",
          body: {
            sku: sku.trim(),
            familia_id: Number(familiaId),
            tipo_producto: tipoProducto,
            nombre_comercial: nombreComercial.trim(),
            descripcion: descripcion.trim() || null,
            unidad_inventario: unidadInventario,
            cantidad_minima: cantMinNum,
          },
        });
        setAvisoGlobal("Producto registrado correctamente.");
      }
      setModalProdAbierto(false);
      await cargar();
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setErrorProd(err.message);
    } finally {
      setGuardando(false);
    }
  }

  async function guardarFamilia(e) {
    e.preventDefault();
    setErrorFam("");
    if (!codFamNuevo.trim() || !nomFamNuevo.trim()) {
      setErrorFam("Código y nombre de familia son obligatorios.");
      return;
    }
    setGuardando(true);
    try {
      const res = await solicitarApi("/api/familias", {
        method: "POST",
        body: {
          codigo_familia: codFamNuevo.trim(),
          nombre: nomFamNuevo.trim(),
          descripcion: descFamNuevo.trim() || null,
        },
      });
      setCodFamNuevo("");
      setNomFamNuevo("");
      setDescFamNuevo("");
      setFamiliaId(String(res.familia.familia_id));
      setModalFamAbierto(false);
      setAvisoGlobal(`Familia ${res.familia.nombre} creada correctamente.`);
      await cargar();
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setErrorFam(err.message);
    } finally {
      setGuardando(false);
    }
  }

  async function ejecutarCambioEstado() {
    if (!confirmTarget) return;
    const nuevoEstado = confirmTarget.activo === 1 ? 0 : 1;
    setProcesandoConfirm(true);
    setErrorLista("");
    try {
      await solicitarApi(`/api/productos/${confirmTarget.producto_id}`, {
        method: "PATCH",
        body: { activo: nuevoEstado },
      });
      setAvisoGlobal(
        nuevoEstado === 1
          ? `Producto ${confirmTarget.sku} activado.`
          : `Producto ${confirmTarget.sku} desactivado.`
      );
      setConfirmTarget(null);
      setDetalleProd(null);
      await cargar();
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setErrorLista(err.message);
    } finally {
      setProcesandoConfirm(false);
    }
  }

  return (
    <section className="card">
      <div className="section-header">
        <h2>Productos</h2>
        {esAdmin && (
          <div className="row-actions">
            <button
              type="button"
              className="btn btn-sec"
              onClick={() => {
                setErrorFam("");
                setModalFamAbierto(true);
              }}
            >
              + Nueva familia
            </button>
            <button type="button" className="btn" onClick={abrirNuevoProducto}>
              + Nuevo producto
            </button>
          </div>
        )}
      </div>

      {avisoGlobal && <div className="alert alert-ok">{avisoGlobal}</div>}

      <form
        className="filter-bar"
        onSubmit={(e) => {
          e.preventDefault();
          setPagina(1);
          cargar();
        }}
      >
        <input
          className="filter-grow"
          type="text"
          placeholder="Buscar por SKU o nombre..."
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
        />
        {!esPromotor && (
          <>
            <select
              value={familiaFiltro}
              onChange={(e) => setFamiliaFiltro(e.target.value)}
              aria-label="Filtrar por familia"
            >
              <option value="">Todas las familias</option>
              {familias.map((f) => (
                <option key={f.familia_id} value={f.familia_id}>
                  {f.nombre}
                </option>
              ))}
            </select>
            <select
              value={tipoFiltro}
              onChange={(e) => setTipoFiltro(e.target.value)}
              aria-label="Filtrar por tipo"
            >
              <option value="">Todos los tipos</option>
              {TIPOS_PRODUCTO_PERMITIDOS.map((tipo) => (
                <option key={tipo} value={tipo}>
                  {tipo}
                </option>
              ))}
            </select>
            <select
              value={activoFiltro}
              onChange={(e) => setActivoFiltro(e.target.value)}
              aria-label="Filtrar por estado"
            >
              <option value="">Todos los estados</option>
              <option value="1">Activos</option>
              <option value="0">Inactivos</option>
            </select>
          </>
        )}
        <button className="btn btn-sec" type="submit" disabled={cargando}>
          Buscar
        </button>
      </form>

      <EstadoLista
        cargando={cargando}
        vacio={productos.length === 0}
        error={errorLista}
        textoCargando="Cargando productos..."
        textoVacio="No hay productos registrados con estos filtros."
      />

      {!cargando && productos.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Nombre</th>
                  {!esPromotor && <th className="col-hide-sm">Tipo</th>}
                  <th className="col-hide-md">Unidad</th>
                  <th>Estado</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {paginado.items.map((p) => (
                  <tr key={p.producto_id}>
                    <td>
                      <code>{p.sku}</code>
                    </td>
                    <td>{p.nombre_comercial}</td>
                    {!esPromotor && <td className="col-hide-sm">{p.tipo_producto}</td>}
                    <td className="col-hide-md muted">{p.unidad_inventario}</td>
                    <td>
                      <BadgeEstado
                        texto={p.activo === 1 ? "Activo" : "Inactivo"}
                        variante={p.activo === 1 ? "ok" : "err"}
                      />
                    </td>
                    <td>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn btn-sec btn-sm"
                          onClick={() => setDetalleProd(p)}
                        >
                          Ver detalle
                        </button>
                        {esAdmin && (
                          <>
                            <button
                              type="button"
                              className="btn btn-sec btn-sm"
                              onClick={() => abrirEditarProducto(p)}
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              className="btn btn-sec btn-sm"
                              onClick={() => setConfirmTarget(p)}
                            >
                              {p.activo === 1 ? "Desactivar" : "Activar"}
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Paginacion
            pagina={paginado.pagina}
            totalPaginas={paginado.totalPaginas}
            total={paginado.total}
            cargando={cargando}
            onCambiarPagina={setPagina}
          />
        </>
      )}

      <ModalBase
        abierto={modalProdAbierto}
        titulo={editandoId ? "Editar Producto" : "Nuevo Producto"}
        onCerrar={() => !guardando && setModalProdAbierto(false)}
      >
        {errorProd && <div className="alert alert-err">{errorProd}</div>}
        <form id="form-producto" onSubmit={guardarProducto} className="form-grid">
          <div className="field">
            <label htmlFor="prod-sku">SKU único</label>
            <input
              id="prod-sku"
              type="text"
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              disabled={Boolean(editandoId) || guardando}
              placeholder="Ej.: GG-SAL-001"
            />
          </div>
          <div className="field">
            <label htmlFor="prod-fam">Familia de producto</label>
            <select
              id="prod-fam"
              value={familiaId}
              onChange={(e) => setFamiliaId(e.target.value)}
              disabled={guardando || familias.length === 0}
            >
              <option value="">
                {familias.length === 0
                  ? "-- Sin familias activas --"
                  : "-- Selecciona familia --"}
              </option>
              {familias.map((f) => (
                <option key={f.familia_id} value={f.familia_id}>
                  {f.codigo_familia} — {f.nombre}
                </option>
              ))}
            </select>
            {familias.length === 0 && (
              <div className="field-error">
                No hay familias activas.{" "}
                <button
                  type="button"
                  className="btn btn-sec btn-sm"
                  onClick={() => {
                    setModalProdAbierto(false);
                    setModalFamAbierto(true);
                  }}
                >
                  Crear familia
                </button>
              </div>
            )}
          </div>
          <div className="field">
            <label htmlFor="prod-tipo">Tipo de producto</label>
            <select
              id="prod-tipo"
              value={tipoProducto}
              onChange={(e) => setTipoProducto(e.target.value)}
              disabled={guardando}
            >
              {TIPOS_PRODUCTO_PERMITIDOS.map((tipo) => (
                <option key={tipo} value={tipo}>
                  {tipo}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="prod-nom">Nombre comercial</label>
            <input
              id="prod-nom"
              type="text"
              value={nombreComercial}
              onChange={(e) => setNombreComercial(e.target.value)}
              disabled={guardando}
            />
          </div>
          <div className="field">
            <label htmlFor="prod-uni">Unidad de inventario</label>
            <select
              id="prod-uni"
              value={unidadInventario}
              onChange={(e) => setUnidadInventario(e.target.value)}
              disabled={guardando}
            >
              {!UNIDADES_INVENTARIO_PERMITIDAS.includes(unidadInventario) &&
                unidadInventario && (
                  <option value={unidadInventario} disabled>
                    {unidadInventario} (histórica — selecciona una unidad autorizada)
                  </option>
                )}
              {UNIDADES_INVENTARIO_PERMITIDAS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="prod-min">Cantidad mínima (opcional)</label>
            <input
              id="prod-min"
              type="number"
              step="any"
              value={cantidadMinima}
              onChange={(e) => setCantidadMinima(e.target.value)}
              disabled={guardando}
            />
          </div>
          <div className="field field-full">
            <label htmlFor="prod-desc">Descripción (opcional)</label>
            <textarea
              id="prod-desc"
              rows={2}
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              disabled={guardando}
            />
          </div>
        </form>
        <div className="row-actions" style={{ justifyContent: "flex-end", marginTop: "1rem" }}>
          <button
            type="button"
            className="btn btn-sec"
            disabled={guardando}
            onClick={() => setModalProdAbierto(false)}
          >
            Cancelar
          </button>
          <button type="submit" form="form-producto" className="btn" disabled={guardando}>
            {guardando
              ? "Guardando..."
              : editandoId
                ? "Guardar cambios"
                : "Registrar producto"}
          </button>
        </div>
      </ModalBase>

      <ModalBase
        abierto={modalFamAbierto}
        titulo="Nueva Familia de Producto"
        onCerrar={() => !guardando && setModalFamAbierto(false)}
        ancho="480px"
      >
        {errorFam && <div className="alert alert-err">{errorFam}</div>}
        <form id="form-familia" onSubmit={guardarFamilia}>
          <div className="field">
            <label htmlFor="fam-cod">Código de familia</label>
            <input
              id="fam-cod"
              type="text"
              placeholder="Ej.: FAM-EMB"
              value={codFamNuevo}
              onChange={(e) => setCodFamNuevo(e.target.value)}
              disabled={guardando}
            />
          </div>
          <div className="field">
            <label htmlFor="fam-nom">Nombre</label>
            <input
              id="fam-nom"
              type="text"
              value={nomFamNuevo}
              onChange={(e) => setNomFamNuevo(e.target.value)}
              disabled={guardando}
            />
          </div>
          <div className="field">
            <label htmlFor="fam-desc">Descripción (opcional)</label>
            <input
              id="fam-desc"
              type="text"
              value={descFamNuevo}
              onChange={(e) => setDescFamNuevo(e.target.value)}
              disabled={guardando}
            />
          </div>
        </form>
        <div className="row-actions" style={{ justifyContent: "flex-end", marginTop: "1rem" }}>
          <button
            type="button"
            className="btn btn-sec"
            disabled={guardando}
            onClick={() => setModalFamAbierto(false)}
          >
            Cancelar
          </button>
          <button type="submit" form="form-familia" className="btn" disabled={guardando}>
            {guardando ? "Guardando..." : "Crear familia"}
          </button>
        </div>
      </ModalBase>

      <ModalDetalle
        abierto={Boolean(detalleProd)}
        titulo={detalleProd ? `Producto ${detalleProd.sku}` : ""}
        onCerrar={() => setDetalleProd(null)}
        secciones={
          detalleProd
            ? [
                {
                  titulo: "Información comercial",
                  campos: [
                    { etiqueta: "SKU", valor: detalleProd.sku },
                    { etiqueta: "Nombre comercial", valor: detalleProd.nombre_comercial },
                    {
                      etiqueta: "Familia",
                      valor:
                        mapaFamilias.get(detalleProd.familia_id) ??
                        `Familia #${detalleProd.familia_id}`,
                    },
                    ...(!esPromotor
                      ? [{ etiqueta: "Tipo de producto", valor: detalleProd.tipo_producto }]
                      : []),
                    {
                      etiqueta: "Unidad de inventario",
                      valor: detalleProd.unidad_inventario,
                    },
                    {
                      etiqueta: "Cantidad mínima",
                      valor: detalleProd.cantidad_minima,
                    },
                    {
                      etiqueta: "Estado",
                      valor: detalleProd.activo === 1 ? "Activo" : "Inactivo",
                    },
                    { etiqueta: "Descripción", valor: detalleProd.descripcion },
                  ],
                },
              ]
            : []
        }
        acciones={
          esAdmin &&
          detalleProd && (
            <>
              <button
                type="button"
                className="btn btn-sec"
                onClick={() => abrirEditarProducto(detalleProd)}
              >
                Editar
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => setConfirmTarget(detalleProd)}
              >
                {detalleProd.activo === 1 ? "Desactivar" : "Activar"}
              </button>
            </>
          )
        }
      />

      <ModalConfirmacion
        abierto={Boolean(confirmTarget)}
        titulo={
          confirmTarget?.activo === 1 ? "Confirmar desactivación" : "Confirmar activación"
        }
        detalleRegistro={
          confirmTarget
            ? `${confirmTarget.sku} — ${confirmTarget.nombre_comercial}`
            : null
        }
        descripcion={
          confirmTarget?.activo === 1
            ? "El producto quedará inactivo y dejará de mostrarse a los promotores."
            : "El producto volverá a estar activo en el catálogo."
        }
        textoConfirmar={confirmTarget?.activo === 1 ? "Desactivar" : "Activar"}
        peligroso={confirmTarget?.activo === 1}
        procesando={procesandoConfirm}
        onCancelar={() => setConfirmTarget(null)}
        onConfirmar={ejecutarCambioEstado}
      />
    </section>
  );
}

export function PromotoresVista({ usuario, onSesionExpirada }) {
  const esAdmin = usuario.rol === "ADMINISTRADOR";
  const [promotores, setPromotores] = useState([]);
  const [busqueda, setBusqueda] = useState("");
  const [activoFiltro, setActivoFiltro] = useState("");
  const [pagina, setPagina] = useState(1);
  const [cargando, setCargando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [errorLista, setErrorLista] = useState("");
  const [avisoGlobal, setAvisoGlobal] = useState("");

  const [modalFormAbierto, setModalFormAbierto] = useState(false);
  const [editandoId, setEditandoId] = useState(null);
  const [errorForm, setErrorForm] = useState("");
  const [codigo, setCodigo] = useState("");
  const [nombre, setNombre] = useState("");
  const [correoElectronico, setCorreoElectronico] = useState("");
  const [telefonoCelular, setTelefonoCelular] = useState("");

  const [detalleProm, setDetalleProm] = useState(null);
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [procesandoConfirm, setProcesandoConfirm] = useState(false);

  async function cargar() {
    setCargando(true);
    setErrorLista("");
    try {
      const params = new URLSearchParams();
      if (busqueda.trim()) params.set("busqueda", busqueda.trim());
      if (activoFiltro !== "") params.set("activo", activoFiltro);
      const q = params.toString();
      const res = await solicitarApi(`/api/promotores${q ? `?${q}` : ""}`);
      setPromotores(res.promotores ?? []);
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setErrorLista(err.message);
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    setPagina(1);
    cargar();
  }, [activoFiltro]);

  const paginado = useMemo(() => paginarLocal(promotores, pagina), [promotores, pagina]);

  function abrirNuevo() {
    setEditandoId(null);
    setCodigo("");
    setNombre("");
    setCorreoElectronico("");
    setTelefonoCelular("");
    setErrorForm("");
    setModalFormAbierto(true);
  }

  function abrirEditar(p) {
    setDetalleProm(null);
    setEditandoId(p.promotor_id);
    setCodigo(p.codigo_promotor);
    setNombre(p.nombre);
    setCorreoElectronico(p.correo_electronico ?? "");
    setTelefonoCelular(p.telefono_celular ?? "");
    setErrorForm("");
    setModalFormAbierto(true);
  }

  async function guardar(e) {
    e.preventDefault();
    setErrorForm("");

    if (!editandoId && !/^PRM-\d{3,}$/.test(codigo.trim())) {
      setErrorForm("El código debe cumplir el formato PRM- seguido de 3 o más dígitos.");
      return;
    }
    if (!nombre.trim()) {
      setErrorForm("El nombre del promotor es obligatorio.");
      return;
    }
    if (!esCorreoElectronicoValido(correoElectronico)) {
      setErrorForm("El correo electrónico no tiene un formato válido.");
      return;
    }
    if (!esTelefonoCelularValido(telefonoCelular)) {
      setErrorForm(
        "El teléfono celular debe contener entre 7 y 15 dígitos (opcionalmente precedido por +)."
      );
      return;
    }

    const correoNormalizado = normalizarCorreoElectronico(correoElectronico);
    const telefonoNormalizado = normalizarTelefonoCelular(telefonoCelular);

    setGuardando(true);
    try {
      if (editandoId) {
        await solicitarApi(`/api/promotores/${editandoId}`, {
          method: "PATCH",
          body: {
            nombre: nombre.trim(),
            correo_electronico: correoNormalizado,
            telefono_celular: telefonoNormalizado,
          },
        });
        setAvisoGlobal("Promotor actualizado correctamente.");
      } else {
        await solicitarApi("/api/promotores", {
          method: "POST",
          body: {
            codigo_promotor: codigo.trim(),
            nombre: nombre.trim(),
            correo_electronico: correoNormalizado,
            telefono_celular: telefonoNormalizado,
          },
        });
        setAvisoGlobal("Promotor registrado correctamente.");
      }
      setModalFormAbierto(false);
      await cargar();
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setErrorForm(err.message);
    } finally {
      setGuardando(false);
    }
  }

  async function ejecutarCambioEstado() {
    if (!confirmTarget) return;
    const nuevoEstado = confirmTarget.activo === 1 ? 0 : 1;
    setProcesandoConfirm(true);
    setErrorLista("");
    try {
      await solicitarApi(`/api/promotores/${confirmTarget.promotor_id}`, {
        method: "PATCH",
        body: { activo: nuevoEstado },
      });
      setAvisoGlobal(
        nuevoEstado === 1
          ? `Promotor ${confirmTarget.codigo_promotor} activado.`
          : `Promotor ${confirmTarget.codigo_promotor} desactivado.`
      );
      setConfirmTarget(null);
      setDetalleProm(null);
      await cargar();
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setErrorLista(err.message);
    } finally {
      setProcesandoConfirm(false);
    }
  }

  return (
    <section className="card">
      <div className="section-header">
        <h2>Promotores</h2>
        {esAdmin && (
          <button type="button" className="btn" onClick={abrirNuevo}>
            + Nuevo promotor
          </button>
        )}
      </div>

      {avisoGlobal && <div className="alert alert-ok">{avisoGlobal}</div>}

      <form
        className="filter-bar"
        onSubmit={(e) => {
          e.preventDefault();
          setPagina(1);
          cargar();
        }}
      >
        <input
          className="filter-grow"
          type="text"
          placeholder="Buscar por código PRM- o nombre..."
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
        />
        <select
          value={activoFiltro}
          onChange={(e) => setActivoFiltro(e.target.value)}
          aria-label="Filtrar por estado"
        >
          <option value="">Todos los estados</option>
          <option value="1">Activos</option>
          <option value="0">Inactivos</option>
        </select>
        <button className="btn btn-sec" type="submit" disabled={cargando}>
          Buscar
        </button>
      </form>

      <EstadoLista
        cargando={cargando}
        vacio={promotores.length === 0}
        error={errorLista}
        textoCargando="Cargando promotores..."
        textoVacio="No hay promotores registrados."
      />

      {!cargando && promotores.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Nombre</th>
                  {esAdmin && <th className="col-hide-sm">Contacto</th>}
                  <th>Estado</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {paginado.items.map((p) => (
                  <tr key={p.promotor_id}>
                    <td>
                      <code>{p.codigo_promotor}</code>
                    </td>
                    <td>{p.nombre}</td>
                    {esAdmin && (
                      <td className="col-hide-sm muted">
                        {p.correo_electronico ?? "Sin correo"}
                        <br />
                        {p.telefono_celular ?? "Sin celular"}
                      </td>
                    )}
                    <td>
                      <BadgeEstado
                        texto={p.activo === 1 ? "Activo" : "Inactivo"}
                        variante={p.activo === 1 ? "ok" : "err"}
                      />
                    </td>
                    <td>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn btn-sec btn-sm"
                          onClick={() => setDetalleProm(p)}
                        >
                          Ver detalle
                        </button>
                        {esAdmin && (
                          <>
                            <button
                              type="button"
                              className="btn btn-sec btn-sm"
                              onClick={() => abrirEditar(p)}
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              className="btn btn-sec btn-sm"
                              onClick={() => setConfirmTarget(p)}
                            >
                              {p.activo === 1 ? "Desactivar" : "Activar"}
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Paginacion
            pagina={paginado.pagina}
            totalPaginas={paginado.totalPaginas}
            total={paginado.total}
            cargando={cargando}
            onCambiarPagina={setPagina}
          />
        </>
      )}

      <ModalBase
        abierto={modalFormAbierto}
        titulo={editandoId ? "Editar Promotor" : "Nuevo Promotor"}
        onCerrar={() => !guardando && setModalFormAbierto(false)}
      >
        {errorForm && <div className="alert alert-err">{errorForm}</div>}
        <form id="form-promotor" onSubmit={guardar} className="form-grid">
          <div className="field">
            <label htmlFor="prm-cod">Código (formato PRM-XXX)</label>
            <input
              id="prm-cod"
              type="text"
              value={codigo}
              onChange={(e) => setCodigo(e.target.value)}
              disabled={Boolean(editandoId) || guardando}
              placeholder="Ej.: PRM-001"
            />
          </div>
          <div className="field">
            <label htmlFor="prm-nom">Nombre del promotor</label>
            <input
              id="prm-nom"
              type="text"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              disabled={guardando}
            />
          </div>
          <div className="field">
            <label htmlFor="prm-correo">Correo electrónico personal (opcional)</label>
            <input
              id="prm-correo"
              type="email"
              value={correoElectronico}
              onChange={(e) => setCorreoElectronico(e.target.value)}
              disabled={guardando}
              placeholder="promotor@ejemplo.com"
            />
          </div>
          <div className="field">
            <label htmlFor="prm-tel">Teléfono celular personal (opcional)</label>
            <input
              id="prm-tel"
              type="tel"
              value={telefonoCelular}
              onChange={(e) => setTelefonoCelular(e.target.value)}
              disabled={guardando}
              placeholder="Ej.: +58 414 1234567"
            />
          </div>
        </form>
        <div className="row-actions" style={{ justifyContent: "flex-end", marginTop: "1rem" }}>
          <button
            type="button"
            className="btn btn-sec"
            disabled={guardando}
            onClick={() => setModalFormAbierto(false)}
          >
            Cancelar
          </button>
          <button type="submit" form="form-promotor" className="btn" disabled={guardando}>
            {guardando ? "Guardando..." : editandoId ? "Guardar cambios" : "Registrar promotor"}
          </button>
        </div>
      </ModalBase>

      <ModalDetalle
        abierto={Boolean(detalleProm)}
        titulo={detalleProm ? `Promotor ${detalleProm.codigo_promotor}` : ""}
        onCerrar={() => setDetalleProm(null)}
        secciones={
          detalleProm
            ? [
                {
                  titulo: "Identidad comercial",
                  campos: [
                    { etiqueta: "Código", valor: detalleProm.codigo_promotor },
                    { etiqueta: "Nombre", valor: detalleProm.nombre },
                    {
                      etiqueta: "Estado",
                      valor: detalleProm.activo === 1 ? "Activo" : "Inactivo",
                    },
                    ...(esAdmin
                      ? [
                          {
                            etiqueta: "Correo electrónico",
                            valor: detalleProm.correo_electronico,
                          },
                          {
                            etiqueta: "Teléfono celular",
                            valor: detalleProm.telefono_celular,
                          },
                        ]
                      : []),
                  ],
                },
              ]
            : []
        }
        acciones={
          esAdmin &&
          detalleProm && (
            <>
              <button
                type="button"
                className="btn btn-sec"
                onClick={() => abrirEditar(detalleProm)}
              >
                Editar
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => setConfirmTarget(detalleProm)}
              >
                {detalleProm.activo === 1 ? "Desactivar" : "Activar"}
              </button>
            </>
          )
        }
      />

      <ModalConfirmacion
        abierto={Boolean(confirmTarget)}
        titulo={
          confirmTarget?.activo === 1 ? "Confirmar desactivación" : "Confirmar activación"
        }
        detalleRegistro={
          confirmTarget
            ? `${confirmTarget.codigo_promotor} — ${confirmTarget.nombre}`
            : null
        }
        descripcion={
          confirmTarget?.activo === 1
            ? "El promotor quedará inactivo y no podrá recibir nuevos pedidos ni iniciar sesión si está asociado a un usuario."
            : "El promotor volverá a estar activo para operar."
        }
        textoConfirmar={confirmTarget?.activo === 1 ? "Desactivar" : "Activar"}
        peligroso={confirmTarget?.activo === 1}
        procesando={procesandoConfirm}
        onCancelar={() => setConfirmTarget(null)}
        onConfirmar={ejecutarCambioEstado}
      />
    </section>
  );
}

export function UsuariosVista({ usuarioActual, onSesionExpirada }) {
  const [usuarios, setUsuarios] = useState([]);
  const [promotores, setPromotores] = useState([]);
  const [busqueda, setBusqueda] = useState("");
  const [rolFiltro, setRolFiltro] = useState("");
  const [activoFiltro, setActivoFiltro] = useState("");
  const [pagina, setPagina] = useState(1);
  const [cargando, setCargando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [errorLista, setErrorLista] = useState("");
  const [avisoGlobal, setAvisoGlobal] = useState("");

  // Modal Crear/Editar
  const [modalFormAbierto, setModalFormAbierto] = useState(false);
  const [editandoId, setEditandoId] = useState(null);
  const [errorForm, setErrorForm] = useState("");
  const [nombre, setNombre] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [rol, setRol] = useState("OPERADOR_OPERACIONES");
  const [promotorId, setPromotorId] = useState("");
  const [correoElectronico, setCorreoElectronico] = useState("");
  const [telefonoCelular, setTelefonoCelular] = useState("");

  // Modal Contraseña
  const [usuarioPassword, setUsuarioPassword] = useState(null);
  const [nuevaPassword, setNuevaPassword] = useState("");
  const [errorPassword, setErrorPassword] = useState("");

  // Modal Detalle y Confirmación
  const [detalleUsuario, setDetalleUsuario] = useState(null);
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [procesandoConfirm, setProcesandoConfirm] = useState(false);

  async function cargar() {
    setCargando(true);
    setErrorLista("");
    try {
      const params = new URLSearchParams();
      if (rolFiltro) params.set("rol", rolFiltro);
      if (activoFiltro !== "") params.set("activo", activoFiltro);
      const q = params.toString();
      const [resUsr, resProm] = await Promise.all([
        solicitarApi(`/api/usuarios${q ? `?${q}` : ""}`),
        solicitarApi("/api/promotores"),
      ]);
      setUsuarios(resUsr.usuarios ?? []);
      setPromotores(resProm.promotores ?? []);
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setErrorLista(err.message);
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    setPagina(1);
    cargar();
  }, [rolFiltro, activoFiltro]);

  const usuariosFiltrados = useMemo(() => {
    if (!busqueda.trim()) return usuarios;
    const q = busqueda.trim().toLowerCase();
    return usuarios.filter(
      (u) =>
        u.nombre.toLowerCase().includes(q) ||
        (u.username ?? "").toLowerCase().includes(q) ||
        (u.promotor_codigo ?? "").toLowerCase().includes(q) ||
        (u.correo_electronico ?? "").toLowerCase().includes(q)
    );
  }, [usuarios, busqueda]);

  const paginado = useMemo(
    () => paginarLocal(usuariosFiltrados, pagina),
    [usuariosFiltrados, pagina]
  );

  function abrirNuevo() {
    setEditandoId(null);
    setNombre("");
    setUsername("");
    setPassword("");
    setRol("OPERADOR_OPERACIONES");
    setPromotorId("");
    setCorreoElectronico("");
    setTelefonoCelular("");
    setErrorForm("");
    setModalFormAbierto(true);
  }

  function abrirEditar(u) {
    setDetalleUsuario(null);
    setEditandoId(u.usuario_id);
    setNombre(u.nombre);
    setUsername(u.username ?? "");
    setPassword("");
    setRol(u.rol);
    setPromotorId(u.promotor_id ? String(u.promotor_id) : "");
    setCorreoElectronico(u.correo_electronico ?? "");
    setTelefonoCelular(u.telefono_celular ?? "");
    setErrorForm("");
    setModalFormAbierto(true);
  }

  async function guardarUsuario(e) {
    e.preventDefault();
    setErrorForm("");

    if (!nombre.trim()) {
      setErrorForm("El nombre es obligatorio.");
      return;
    }
    if (rol === "PROMOTOR" && !promotorId) {
      setErrorForm("Un usuario con rol PROMOTOR debe asociarse a un promotor.");
      return;
    }
    if (!esCorreoElectronicoValido(correoElectronico)) {
      setErrorForm("El correo electrónico no tiene un formato válido.");
      return;
    }
    if (!esTelefonoCelularValido(telefonoCelular)) {
      setErrorForm(
        "El teléfono celular debe contener entre 7 y 15 dígitos (opcionalmente precedido por +)."
      );
      return;
    }

    const correoNormalizado = normalizarCorreoElectronico(correoElectronico);
    const telefonoNormalizado = normalizarTelefonoCelular(telefonoCelular);

    setGuardando(true);
    try {
      if (editandoId) {
        await solicitarApi(`/api/usuarios/${editandoId}`, {
          method: "PATCH",
          body: {
            nombre: nombre.trim(),
            rol,
            promotor_id: rol === "PROMOTOR" ? Number(promotorId) : null,
            correo_electronico: correoNormalizado,
            telefono_celular: telefonoNormalizado,
          },
        });
        setAvisoGlobal("Usuario actualizado correctamente.");
      } else {
        if (username.trim().length < 3 || password.length < 8) {
          setErrorForm("Usuario mínimo 3 caracteres y contraseña mínimo 8 caracteres.");
          setGuardando(false);
          return;
        }
        await solicitarApi("/api/usuarios", {
          method: "POST",
          body: {
            nombre: nombre.trim(),
            username: username.trim(),
            password,
            rol,
            promotor_id: rol === "PROMOTOR" ? Number(promotorId) : null,
            correo_electronico: correoNormalizado,
            telefono_celular: telefonoNormalizado,
          },
        });
        setAvisoGlobal("Usuario creado correctamente.");
      }
      setModalFormAbierto(false);
      await cargar();
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setErrorForm(err.message);
    } finally {
      setGuardando(false);
    }
  }

  async function guardarNuevaPassword(e) {
    e.preventDefault();
    setErrorPassword("");
    if (nuevaPassword.length < 8) {
      setErrorPassword("La nueva contraseña debe tener al menos 8 caracteres.");
      return;
    }
    setGuardando(true);
    try {
      await solicitarApi(`/api/usuarios/${usuarioPassword.usuario_id}/password`, {
        method: "PATCH",
        body: { password: nuevaPassword },
      });
      setAvisoGlobal(
        `Contraseña de ${usuarioPassword.username} actualizada y sesiones previas revocadas.`
      );
      setUsuarioPassword(null);
      setNuevaPassword("");
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setErrorPassword(err.message);
    } finally {
      setGuardando(false);
    }
  }

  async function ejecutarCambioEstado() {
    if (!confirmTarget) return;
    setProcesandoConfirm(true);
    setErrorLista("");
    try {
      if (confirmTarget.activo === 1) {
        await solicitarApi(`/api/usuarios/${confirmTarget.usuario_id}/desactivar`, {
          method: "POST",
          body: {},
        });
        setAvisoGlobal(`Usuario ${confirmTarget.username} desactivado.`);
      } else {
        await solicitarApi(`/api/usuarios/${confirmTarget.usuario_id}`, {
          method: "PATCH",
          body: { activo: 1 },
        });
        setAvisoGlobal(`Usuario ${confirmTarget.username} activado.`);
      }
      setConfirmTarget(null);
      setDetalleUsuario(null);
      await cargar();
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setErrorLista(err.message);
    } finally {
      setProcesandoConfirm(false);
    }
  }

  return (
    <section className="card">
      <div className="section-header">
        <h2>Usuarios del Sistema</h2>
        <button type="button" className="btn" onClick={abrirNuevo}>
          + Nuevo usuario
        </button>
      </div>

      {avisoGlobal && <div className="alert alert-ok">{avisoGlobal}</div>}

      <div className="filter-bar">
        <input
          className="filter-grow"
          type="text"
          placeholder="Buscar por nombre, username, correo o PRM..."
          value={busqueda}
          onChange={(e) => {
            setBusqueda(e.target.value);
            setPagina(1);
          }}
        />
        <select
          value={rolFiltro}
          onChange={(e) => setRolFiltro(e.target.value)}
          aria-label="Filtrar por rol"
        >
          <option value="">Todos los roles</option>
          {ROLES_USUARIO_PERMITIDOS.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <select
          value={activoFiltro}
          onChange={(e) => setActivoFiltro(e.target.value)}
          aria-label="Filtrar por estado"
        >
          <option value="">Todos los estados</option>
          <option value="1">Activos</option>
          <option value="0">Inactivos</option>
        </select>
      </div>

      <EstadoLista
        cargando={cargando}
        vacio={usuariosFiltrados.length === 0}
        error={errorLista}
        textoCargando="Cargando usuarios..."
        textoVacio="No hay usuarios que coincidan con la búsqueda."
      />

      {!cargando && usuariosFiltrados.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Usuario</th>
                  <th>Rol</th>
                  <th className="col-hide-md">Contacto</th>
                  <th>Estado</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {paginado.items.map((u) => (
                  <tr key={u.usuario_id}>
                    <td>
                      <strong>{u.username ?? "Sin acceso web"}</strong>
                      <div className="muted">{u.nombre}</div>
                    </td>
                    <td>
                      {u.rol}
                      {u.promotor_codigo && (
                        <div className="muted">{u.promotor_codigo}</div>
                      )}
                    </td>
                    <td className="col-hide-md muted">
                      {u.correo_electronico ?? "Sin correo"}
                      <br />
                      {u.telefono_celular ?? "Sin celular"}
                    </td>
                    <td>
                      <BadgeEstado
                        texto={u.activo === 1 ? "Activo" : "Inactivo"}
                        variante={u.activo === 1 ? "ok" : "err"}
                      />
                    </td>
                    <td>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn btn-sec btn-sm"
                          onClick={() => setDetalleUsuario(u)}
                        >
                          Ver detalle
                        </button>
                        <button
                          type="button"
                          className="btn btn-sec btn-sm"
                          onClick={() => abrirEditar(u)}
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          className="btn btn-sec btn-sm"
                          onClick={() => {
                            setUsuarioPassword(u);
                            setNuevaPassword("");
                            setErrorPassword("");
                          }}
                        >
                          Contraseña
                        </button>
                        {u.usuario_id !== usuarioActual.usuario_id && (
                          <button
                            type="button"
                            className="btn btn-sec btn-sm"
                            onClick={() => setConfirmTarget(u)}
                          >
                            {u.activo === 1 ? "Desactivar" : "Activar"}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Paginacion
            pagina={paginado.pagina}
            totalPaginas={paginado.totalPaginas}
            total={paginado.total}
            cargando={cargando}
            onCambiarPagina={setPagina}
          />
        </>
      )}

      <ModalBase
        abierto={modalFormAbierto}
        titulo={editandoId ? `Editar Usuario (${username})` : "Nuevo Usuario"}
        onCerrar={() => !guardando && setModalFormAbierto(false)}
      >
        {errorForm && <div className="alert alert-err">{errorForm}</div>}
        <form id="form-usuario" onSubmit={guardarUsuario} className="form-grid">
          <div className="field">
            <label htmlFor="usr-nom">Nombre completo</label>
            <input
              id="usr-nom"
              type="text"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              disabled={guardando}
            />
          </div>
          {!editandoId && (
            <>
              <div className="field">
                <label htmlFor="usr-user">Nombre de usuario</label>
                <input
                  id="usr-user"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  disabled={guardando}
                />
              </div>
              <div className="field">
                <label htmlFor="usr-pass">Contraseña inicial (mín. 8 caracteres)</label>
                <input
                  id="usr-pass"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={guardando}
                />
              </div>
            </>
          )}
          <div className="field">
            <label htmlFor="usr-correo">Correo electrónico personal (opcional)</label>
            <input
              id="usr-correo"
              type="email"
              value={correoElectronico}
              onChange={(e) => setCorreoElectronico(e.target.value)}
              disabled={guardando}
              placeholder="usuario@ejemplo.com"
            />
          </div>
          <div className="field">
            <label htmlFor="usr-tel">Teléfono celular personal (opcional)</label>
            <input
              id="usr-tel"
              type="tel"
              value={telefonoCelular}
              onChange={(e) => setTelefonoCelular(e.target.value)}
              disabled={guardando}
              placeholder="Ej.: +58 414 1234567"
            />
          </div>
          <div className="field">
            <label htmlFor="usr-rol">Rol</label>
            <select
              id="usr-rol"
              value={rol}
              onChange={(e) => setRol(e.target.value)}
              disabled={guardando}
            >
              {ROLES_USUARIO_PERMITIDOS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          {rol === "PROMOTOR" && (
            <div className="field">
              <label htmlFor="usr-prm">Promotor asociado</label>
              <select
                id="usr-prm"
                value={promotorId}
                onChange={(e) => setPromotorId(e.target.value)}
                disabled={guardando}
              >
                <option value="">-- Selecciona promotor --</option>
                {promotores.map((p) => (
                  <option key={p.promotor_id} value={p.promotor_id}>
                    {p.codigo_promotor} — {p.nombre}
                  </option>
                ))}
              </select>
            </div>
          )}
        </form>
        <div className="row-actions" style={{ justifyContent: "flex-end", marginTop: "1rem" }}>
          <button
            type="button"
            className="btn btn-sec"
            disabled={guardando}
            onClick={() => setModalFormAbierto(false)}
          >
            Cancelar
          </button>
          <button type="submit" form="form-usuario" className="btn" disabled={guardando}>
            {guardando ? "Guardando..." : editandoId ? "Guardar cambios" : "Crear usuario"}
          </button>
        </div>
      </ModalBase>

      <ModalBase
        abierto={Boolean(usuarioPassword)}
        titulo={
          usuarioPassword ? `Actualizar Contraseña (${usuarioPassword.username})` : ""
        }
        onCerrar={() => !guardando && setUsuarioPassword(null)}
        ancho="460px"
      >
        {errorPassword && <div className="alert alert-err">{errorPassword}</div>}
        <form id="form-password" onSubmit={guardarNuevaPassword}>
          <div className="field">
            <label htmlFor="usr-new-pass">Nueva contraseña (mín. 8 caracteres)</label>
            <input
              id="usr-new-pass"
              type="password"
              autoComplete="new-password"
              value={nuevaPassword}
              onChange={(e) => setNuevaPassword(e.target.value)}
              disabled={guardando}
            />
          </div>
        </form>
        <div className="row-actions" style={{ justifyContent: "flex-end", marginTop: "1rem" }}>
          <button
            type="button"
            className="btn btn-sec"
            disabled={guardando}
            onClick={() => setUsuarioPassword(null)}
          >
            Cancelar
          </button>
          <button type="submit" form="form-password" className="btn" disabled={guardando}>
            {guardando ? "Actualizando..." : "Actualizar contraseña"}
          </button>
        </div>
      </ModalBase>

      <ModalDetalle
        abierto={Boolean(detalleUsuario)}
        titulo={detalleUsuario ? `Usuario ${detalleUsuario.username ?? detalleUsuario.nombre}` : ""}
        onCerrar={() => setDetalleUsuario(null)}
        secciones={
          detalleUsuario
            ? [
                {
                  titulo: "Cuenta y permisos",
                  campos: [
                    { etiqueta: "ID", valor: detalleUsuario.usuario_id },
                    { etiqueta: "Nombre", valor: detalleUsuario.nombre },
                    { etiqueta: "Username", valor: detalleUsuario.username },
                    { etiqueta: "Rol", valor: detalleUsuario.rol },
                    {
                      etiqueta: "Promotor asociado",
                      valor: detalleUsuario.promotor_codigo,
                    },
                    {
                      etiqueta: "Estado",
                      valor: detalleUsuario.activo === 1 ? "Activo" : "Inactivo",
                    },
                  ],
                },
                {
                  titulo: "Contacto personal",
                  campos: [
                    {
                      etiqueta: "Correo electrónico",
                      valor: detalleUsuario.correo_electronico,
                    },
                    {
                      etiqueta: "Teléfono celular",
                      valor: detalleUsuario.telefono_celular,
                    },
                  ],
                },
              ]
            : []
        }
        acciones={
          detalleUsuario && (
            <>
              <button
                type="button"
                className="btn btn-sec"
                onClick={() => abrirEditar(detalleUsuario)}
              >
                Editar
              </button>
              <button
                type="button"
                className="btn btn-sec"
                onClick={() => {
                  const u = detalleUsuario;
                  setDetalleUsuario(null);
                  setUsuarioPassword(u);
                  setNuevaPassword("");
                  setErrorPassword("");
                }}
              >
                Contraseña
              </button>
              {detalleUsuario.usuario_id !== usuarioActual.usuario_id && (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => setConfirmTarget(detalleUsuario)}
                >
                  {detalleUsuario.activo === 1 ? "Desactivar" : "Activar"}
                </button>
              )}
            </>
          )
        }
      />

      <ModalConfirmacion
        abierto={Boolean(confirmTarget)}
        titulo={
          confirmTarget?.activo === 1 ? "Confirmar desactivación" : "Confirmar activación"
        }
        detalleRegistro={
          confirmTarget
            ? `${confirmTarget.username ?? confirmTarget.nombre} (${confirmTarget.rol})`
            : null
        }
        descripcion={
          confirmTarget?.activo === 1
            ? "El usuario no podrá iniciar sesión y todas sus sesiones activas serán revocadas inmediatamente."
            : "El usuario podrá volver a iniciar sesión en el sistema."
        }
        textoConfirmar={confirmTarget?.activo === 1 ? "Desactivar" : "Activar"}
        peligroso={confirmTarget?.activo === 1}
        procesando={procesandoConfirm}
        onCancelar={() => setConfirmTarget(null)}
        onConfirmar={ejecutarCambioEstado}
      />
    </section>
  );
}
