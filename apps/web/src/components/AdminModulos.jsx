import { useEffect, useState } from "react";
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

function badgeActivo(activo) {
  return activo === 1 ? "badge badge-ok" : "badge badge-err";
}

export function ClientesVista({ usuario, onSesionExpirada }) {
  const esAdmin = usuario.rol === "ADMINISTRADOR";
  const esPromotor = usuario.rol === "PROMOTOR";
  const [clientes, setClientes] = useState([]);
  const [busqueda, setBusqueda] = useState("");
  const [activoFiltro, setActivoFiltro] = useState("");
  const [cargando, setCargando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [editandoId, setEditandoId] = useState(null);
  const [codigo, setCodigo] = useState("");
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [direccion, setDireccion] = useState("");
  const [notas, setNotas] = useState("");

  async function cargar() {
    setCargando(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (busqueda.trim()) params.set("busqueda", busqueda.trim());
      if (!esPromotor && activoFiltro !== "") params.set("activo", activoFiltro);
      const q = params.toString();
      const res = await solicitarApi(`/api/clientes${q ? `?${q}` : ""}`);
      setClientes(res.clientes ?? []);
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setError(err.message);
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  function limpiarForm() {
    setEditandoId(null);
    setCodigo("");
    setNombre("");
    setTelefono("");
    setDireccion("");
    setNotas("");
  }

  function seleccionarParaEditar(c) {
    setEditandoId(c.cliente_id);
    setCodigo(c.codigo_cliente);
    setNombre(c.nombre);
    setTelefono(c.telefono ?? "");
    setDireccion(c.direccion_predeterminada ?? "");
    setNotas(c.notas ?? "");
    setError("");
    setAviso("");
  }

  async function guardar(e) {
    e.preventDefault();
    setError("");
    setAviso("");

    if (!editandoId && !codigo.trim()) {
      setError("El código de cliente es obligatorio.");
      return;
    }
    if (!nombre.trim()) {
      setError("El nombre del cliente es obligatorio.");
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
        setAviso("Cliente actualizado correctamente.");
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
        setAviso("Cliente registrado correctamente.");
      }
      limpiarForm();
      await cargar();
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setError(err.message);
    } finally {
      setGuardando(false);
    }
  }

  async function alternarEstado(c) {
    const nuevoEstado = c.activo === 1 ? 0 : 1;
    if (
      nuevoEstado === 0 &&
      !window.confirm(`¿Deseas desactivar al cliente ${c.codigo_cliente} — ${c.nombre}?`)
    ) {
      return;
    }
    setError("");
    setAviso("");
    try {
      await solicitarApi(`/api/clientes/${c.cliente_id}`, {
        method: "PATCH",
        body: { activo: nuevoEstado },
      });
      setAviso(
        nuevoEstado === 1 ? "Cliente activado correctamente." : "Cliente desactivado."
      );
      await cargar();
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setError(err.message);
    }
  }

  return (
    <div className={esAdmin ? "grid-2" : undefined}>
      <section className="card">
        <h2>Clientes</h2>
        <div className="row-actions" style={{ marginBottom: "0.75rem" }}>
          <input
            type="text"
            placeholder="Buscar código o nombre..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            style={{ flex: 1, minWidth: "140px", padding: "0.4rem" }}
          />
          {!esPromotor && (
            <select
              value={activoFiltro}
              onChange={(e) => setActivoFiltro(e.target.value)}
              style={{ padding: "0.4rem" }}
            >
              <option value="">Todos</option>
              <option value="1">Activos</option>
              <option value="0">Inactivos</option>
            </select>
          )}
          <button className="btn btn-sec" type="button" onClick={cargar} disabled={cargando}>
            Filtrar
          </button>
        </div>

        {error && !esAdmin && <div className="alert alert-err">{error}</div>}
        {cargando ? (
          <p className="muted">Cargando clientes...</p>
        ) : clientes.length === 0 ? (
          <p className="muted">No hay clientes registrados con los filtros actuales.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Código</th>
                <th>Nombre</th>
                {!esPromotor && <th>Contacto / Dirección</th>}
                <th>Estado</th>
                {esAdmin && <th></th>}
              </tr>
            </thead>
            <tbody>
              {clientes.map((c) => (
                <tr key={c.cliente_id}>
                  <td>
                    <code>{c.codigo_cliente}</code>
                  </td>
                  <td>{c.nombre}</td>
                  {!esPromotor && (
                    <td className="muted">
                      {c.telefono ?? "Sin teléfono"}
                      {c.direccion_predeterminada ? ` · ${c.direccion_predeterminada}` : ""}
                    </td>
                  )}
                  <td>
                    <span className={badgeActivo(c.activo)}>
                      {c.activo === 1 ? "Activo" : "Inactivo"}
                    </span>
                  </td>
                  {esAdmin && (
                    <td className="row-actions">
                      <button
                        className="btn btn-sec"
                        type="button"
                        onClick={() => seleccionarParaEditar(c)}
                      >
                        Editar
                      </button>
                      <button
                        className="btn btn-sec"
                        type="button"
                        onClick={() => alternarEstado(c)}
                      >
                        {c.activo === 1 ? "Desactivar" : "Activar"}
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {esAdmin && (
        <section className="card">
          <h3>{editandoId ? "Editar Cliente" : "Nuevo Cliente"}</h3>
          {error && <div className="alert alert-err">{error}</div>}
          {aviso && <div className="alert alert-ok">{aviso}</div>}
          <form onSubmit={guardar}>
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
            <div className="field">
              <label htmlFor="cli-notas">Notas (opcional)</label>
              <textarea
                id="cli-notas"
                rows={2}
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                disabled={guardando}
              />
            </div>
            <div className="row-actions">
              <button className="btn" type="submit" disabled={guardando}>
                {guardando
                  ? "Guardando..."
                  : editandoId
                    ? "Guardar cambios"
                    : "Registrar cliente"}
              </button>
              {editandoId && (
                <button className="btn btn-sec" type="button" onClick={limpiarForm}>
                  Cancelar
                </button>
              )}
            </div>
          </form>
        </section>
      )}
    </div>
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
  const [cargando, setCargando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [editandoId, setEditandoId] = useState(null);
  const [sku, setSku] = useState("");
  const [familiaId, setFamiliaId] = useState("");
  const [tipoProducto, setTipoProducto] = useState("PROPIO");
  const [nombreComercial, setNombreComercial] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [unidadInventario, setUnidadInventario] = useState("kilogramos");
  const [cantidadMinima, setCantidadMinima] = useState("");
  const [codFamNuevo, setCodFamNuevo] = useState("");
  const [nomFamNuevo, setNomFamNuevo] = useState("");

  async function cargar() {
    setCargando(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (busqueda.trim()) params.set("busqueda", busqueda.trim());
      if (familiaFiltro) params.set("familia_id", familiaFiltro);
      if (!esPromotor && tipoFiltro) params.set("tipo_producto", tipoFiltro);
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
      else setError(err.message);
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  function limpiarForm() {
    setEditandoId(null);
    setSku("");
    setTipoProducto("PROPIO");
    setNombreComercial("");
    setDescripcion("");
    setUnidadInventario("kilogramos");
    setCantidadMinima("");
  }

  function seleccionarParaEditar(p) {
    setEditandoId(p.producto_id);
    setSku(p.sku);
    setFamiliaId(String(p.familia_id));
    setTipoProducto(p.tipo_producto);
    setNombreComercial(p.nombre_comercial);
    setDescripcion(p.descripcion ?? "");
    setUnidadInventario(p.unidad_inventario);
    setCantidadMinima(p.cantidad_minima !== null ? String(p.cantidad_minima) : "");
    setError("");
    setAviso("");
  }

  async function guardarProducto(e) {
    e.preventDefault();
    setError("");
    setAviso("");

    if (!editandoId && !sku.trim()) {
      setError("El SKU es obligatorio.");
      return;
    }
    if (!familiaId) {
      setError("Selecciona una familia de producto.");
      return;
    }
    if (!nombreComercial.trim() || !unidadInventario.trim()) {
      setError("Nombre comercial y unidad de inventario son obligatorios.");
      return;
    }
    if (!UNIDADES_INVENTARIO_PERMITIDAS.includes(unidadInventario)) {
      setError(
        `Unidad de inventario no permitida. Selecciona una de: ${UNIDADES_INVENTARIO_PERMITIDAS.join(", ")}.`
      );
      return;
    }

    let cantMinNum = null;
    if (String(cantidadMinima).trim() !== "") {
      cantMinNum = Number(cantidadMinima);
      if (!Number.isFinite(cantMinNum) || cantMinNum <= 0) {
        setError("La cantidad mínima debe ser un número positivo.");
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
            unidad_inventario: unidadInventario.trim(),
            cantidad_minima: cantMinNum,
          },
        });
        setAviso("Producto actualizado correctamente.");
      } else {
        await solicitarApi("/api/productos", {
          method: "POST",
          body: {
            sku: sku.trim(),
            familia_id: Number(familiaId),
            tipo_producto: tipoProducto,
            nombre_comercial: nombreComercial.trim(),
            descripcion: descripcion.trim() || null,
            unidad_inventario: unidadInventario.trim(),
            cantidad_minima: cantMinNum,
          },
        });
        setAviso("Producto registrado correctamente.");
      }
      limpiarForm();
      await cargar();
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setError(err.message);
    } finally {
      setGuardando(false);
    }
  }

  async function crearFamiliaRapida(e) {
    e.preventDefault();
    setError("");
    setAviso("");
    if (!codFamNuevo.trim() || !nomFamNuevo.trim()) {
      setError("Código y nombre de familia son obligatorios.");
      return;
    }
    try {
      const res = await solicitarApi("/api/familias", {
        method: "POST",
        body: {
          codigo_familia: codFamNuevo.trim(),
          nombre: nomFamNuevo.trim(),
        },
      });
      setCodFamNuevo("");
      setNomFamNuevo("");
      setFamiliaId(String(res.familia.familia_id));
      setAviso(`Familia ${res.familia.nombre} creada.`);
      await cargar();
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setError(err.message);
    }
  }

  async function alternarEstado(p) {
    const nuevoEstado = p.activo === 1 ? 0 : 1;
    if (
      nuevoEstado === 0 &&
      !window.confirm(`¿Deseas desactivar el producto ${p.sku} — ${p.nombre_comercial}?`)
    ) {
      return;
    }
    setError("");
    setAviso("");
    try {
      await solicitarApi(`/api/productos/${p.producto_id}`, {
        method: "PATCH",
        body: { activo: nuevoEstado },
      });
      setAviso(
        nuevoEstado === 1 ? "Producto activado." : "Producto desactivado."
      );
      await cargar();
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setError(err.message);
    }
  }

  return (
    <div className={esAdmin ? "grid-2" : undefined}>
      <section className="card">
        <h2>Productos</h2>
        <div className="row-actions" style={{ marginBottom: "0.75rem" }}>
          <input
            type="text"
            placeholder="Buscar SKU o nombre..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            style={{ flex: 1, minWidth: "130px", padding: "0.4rem" }}
          />
          {!esPromotor && (
            <>
              <select
                value={familiaFiltro}
                onChange={(e) => setFamiliaFiltro(e.target.value)}
                style={{ padding: "0.4rem" }}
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
                style={{ padding: "0.4rem" }}
              >
                <option value="">Todos los tipos</option>
                {TIPOS_PRODUCTO_PERMITIDOS.map((tipo) => (
                  <option key={tipo} value={tipo}>
                    {tipo}
                  </option>
                ))}
              </select>
            </>
          )}
          <button className="btn btn-sec" type="button" onClick={cargar} disabled={cargando}>
            Filtrar
          </button>
        </div>

        {error && !esAdmin && <div className="alert alert-err">{error}</div>}
        {cargando ? (
          <p className="muted">Cargando productos...</p>
        ) : productos.length === 0 ? (
          <p className="muted">No hay productos registrados con estos filtros.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>SKU</th>
                <th>Nombre</th>
                {!esPromotor && <th>Tipo</th>}
                <th>Unidad / Mín.</th>
                <th>Estado</th>
                {esAdmin && <th></th>}
              </tr>
            </thead>
            <tbody>
              {productos.map((p) => (
                <tr key={p.producto_id}>
                  <td>
                    <code>{p.sku}</code>
                  </td>
                  <td>{p.nombre_comercial}</td>
                  {!esPromotor && <td>{p.tipo_producto}</td>}
                  <td className="muted">
                    {p.unidad_inventario}
                    {p.cantidad_minima !== null ? ` (mín. ${p.cantidad_minima})` : ""}
                  </td>
                  <td>
                    <span className={badgeActivo(p.activo)}>
                      {p.activo === 1 ? "Activo" : "Inactivo"}
                    </span>
                  </td>
                  {esAdmin && (
                    <td className="row-actions">
                      <button
                        className="btn btn-sec"
                        type="button"
                        onClick={() => seleccionarParaEditar(p)}
                      >
                        Editar
                      </button>
                      <button
                        className="btn btn-sec"
                        type="button"
                        onClick={() => alternarEstado(p)}
                      >
                        {p.activo === 1 ? "Desactivar" : "Activar"}
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {esAdmin && (
        <div>
          <section className="card">
            <h3>{editandoId ? "Editar Producto" : "Nuevo Producto"}</h3>
            {error && <div className="alert alert-err">{error}</div>}
            {aviso && <div className="alert alert-ok">{aviso}</div>}
            <form onSubmit={guardarProducto}>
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
                      ? "-- Sin familias activas registradas --"
                      : "-- Selecciona familia --"}
                  </option>
                  {familias.map((f) => (
                    <option key={f.familia_id} value={f.familia_id}>
                      {f.codigo_familia} — {f.nombre}
                    </option>
                  ))}
                </select>
                {familias.length === 0 && (
                  <p className="muted" style={{ marginTop: "0.25rem" }}>
                    No hay familias activas. Crea una familia primero en{" "}
                    <a href="#nueva-familia-auxiliar">Nueva Familia Auxiliar</a>.
                  </p>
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
              <div className="field">
                <label htmlFor="prod-desc">Descripción (opcional)</label>
                <textarea
                  id="prod-desc"
                  rows={2}
                  value={descripcion}
                  onChange={(e) => setDescripcion(e.target.value)}
                  disabled={guardando}
                />
              </div>
              <div className="row-actions">
                <button className="btn" type="submit" disabled={guardando}>
                  {guardando
                    ? "Guardando..."
                    : editandoId
                      ? "Guardar cambios"
                      : "Registrar producto"}
                </button>
                {editandoId && (
                  <button className="btn btn-sec" type="button" onClick={limpiarForm}>
                    Cancelar
                  </button>
                )}
              </div>
            </form>
          </section>

          <section className="card" id="nueva-familia-auxiliar">
            <h4>Nueva Familia Auxiliar</h4>
            <form onSubmit={crearFamiliaRapida} className="row-actions">
              <input
                type="text"
                placeholder="Código (ej. FAM-EMB)"
                value={codFamNuevo}
                onChange={(e) => setCodFamNuevo(e.target.value)}
                style={{ flex: 1, padding: "0.4rem" }}
              />
              <input
                type="text"
                placeholder="Nombre"
                value={nomFamNuevo}
                onChange={(e) => setNomFamNuevo(e.target.value)}
                style={{ flex: 1, padding: "0.4rem" }}
              />
              <button className="btn btn-sec" type="submit">
                Crear familia
              </button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

export function PromotoresVista({ usuario, onSesionExpirada }) {
  const esAdmin = usuario.rol === "ADMINISTRADOR";
  const [promotores, setPromotores] = useState([]);
  const [busqueda, setBusqueda] = useState("");
  const [cargando, setCargando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [editandoId, setEditandoId] = useState(null);
  const [codigo, setCodigo] = useState("");
  const [nombre, setNombre] = useState("");
  const [correoElectronico, setCorreoElectronico] = useState("");
  const [telefonoCelular, setTelefonoCelular] = useState("");

  async function cargar() {
    setCargando(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (busqueda.trim()) params.set("busqueda", busqueda.trim());
      const q = params.toString();
      const res = await solicitarApi(`/api/promotores${q ? `?${q}` : ""}`);
      setPromotores(res.promotores ?? []);
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setError(err.message);
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  function limpiarForm() {
    setEditandoId(null);
    setCodigo("");
    setNombre("");
    setCorreoElectronico("");
    setTelefonoCelular("");
  }

  async function guardar(e) {
    e.preventDefault();
    setError("");
    setAviso("");

    if (!editandoId && !/^PRM-\d{3,}$/.test(codigo.trim())) {
      setError("El código debe cumplir el formato PRM- seguido de 3 o más dígitos.");
      return;
    }
    if (!nombre.trim()) {
      setError("El nombre del promotor es obligatorio.");
      return;
    }
    if (!esCorreoElectronicoValido(correoElectronico)) {
      setError("El correo electrónico no tiene un formato válido.");
      return;
    }
    if (!esTelefonoCelularValido(telefonoCelular)) {
      setError(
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
        setAviso("Promotor actualizado correctamente.");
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
        setAviso("Promotor registrado correctamente.");
      }
      limpiarForm();
      await cargar();
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setError(err.message);
    } finally {
      setGuardando(false);
    }
  }

  async function alternarEstado(p) {
    const nuevoEstado = p.activo === 1 ? 0 : 1;
    if (
      nuevoEstado === 0 &&
      !window.confirm(`¿Deseas desactivar al promotor ${p.codigo_promotor} — ${p.nombre}?`)
    ) {
      return;
    }
    setError("");
    setAviso("");
    try {
      await solicitarApi(`/api/promotores/${p.promotor_id}`, {
        method: "PATCH",
        body: { activo: nuevoEstado },
      });
      setAviso(
        nuevoEstado === 1 ? "Promotor activado." : "Promotor desactivado."
      );
      await cargar();
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setError(err.message);
    }
  }

  return (
    <div className={esAdmin ? "grid-2" : undefined}>
      <section className="card">
        <h2>Promotores</h2>
        <div className="row-actions" style={{ marginBottom: "0.75rem" }}>
          <input
            type="text"
            placeholder="Buscar por código PRM- o nombre..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            style={{ flex: 1, padding: "0.4rem" }}
          />
          <button className="btn btn-sec" type="button" onClick={cargar} disabled={cargando}>
            Buscar
          </button>
        </div>

        {cargando ? (
          <p className="muted">Cargando promotores...</p>
        ) : promotores.length === 0 ? (
          <p className="muted">No hay promotores registrados.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Código</th>
                <th>Nombre</th>
                {esAdmin && <th>Contacto</th>}
                <th>Estado</th>
                {esAdmin && <th></th>}
              </tr>
            </thead>
            <tbody>
              {promotores.map((p) => (
                <tr key={p.promotor_id}>
                  <td>
                    <code>{p.codigo_promotor}</code>
                  </td>
                  <td>{p.nombre}</td>
                  {esAdmin && (
                    <td className="muted">
                      {p.correo_electronico ?? "Sin correo"}
                      <br />
                      {p.telefono_celular ?? "Sin celular"}
                    </td>
                  )}
                  <td>
                    <span className={badgeActivo(p.activo)}>
                      {p.activo === 1 ? "Activo" : "Inactivo"}
                    </span>
                  </td>
                  {esAdmin && (
                    <td className="row-actions">
                      <button
                        className="btn btn-sec"
                        type="button"
                        onClick={() => {
                          setEditandoId(p.promotor_id);
                          setCodigo(p.codigo_promotor);
                          setNombre(p.nombre);
                          setCorreoElectronico(p.correo_electronico ?? "");
                          setTelefonoCelular(p.telefono_celular ?? "");
                          setError("");
                          setAviso("");
                        }}
                      >
                        Editar
                      </button>
                      <button
                        className="btn btn-sec"
                        type="button"
                        onClick={() => alternarEstado(p)}
                      >
                        {p.activo === 1 ? "Desactivar" : "Activar"}
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {esAdmin && (
        <section className="card">
          <h3>{editandoId ? "Editar Promotor" : "Nuevo Promotor"}</h3>
          {error && <div className="alert alert-err">{error}</div>}
          {aviso && <div className="alert alert-ok">{aviso}</div>}
          <form onSubmit={guardar}>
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
            <div className="row-actions">
              <button className="btn" type="submit" disabled={guardando}>
                {guardando
                  ? "Guardando..."
                  : editandoId
                    ? "Guardar cambios"
                    : "Registrar promotor"}
              </button>
              {editandoId && (
                <button className="btn btn-sec" type="button" onClick={limpiarForm}>
                  Cancelar
                </button>
              )}
            </div>
          </form>
        </section>
      )}
    </div>
  );
}

export function UsuariosVista({ usuarioActual, onSesionExpirada }) {
  const [usuarios, setUsuarios] = useState([]);
  const [promotores, setPromotores] = useState([]);
  const [busqueda, setBusqueda] = useState("");
  const [rolFiltro, setRolFiltro] = useState("");
  const [cargando, setCargando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [editandoId, setEditandoId] = useState(null);
  const [nombre, setNombre] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [rol, setRol] = useState("OPERADOR_OPERACIONES");
  const [promotorId, setPromotorId] = useState("");
  const [correoElectronico, setCorreoElectronico] = useState("");
  const [telefonoCelular, setTelefonoCelular] = useState("");
  const [passwordCambioId, setPasswordCambioId] = useState(null);
  const [nuevaPassword, setNuevaPassword] = useState("");

  async function cargar() {
    setCargando(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (rolFiltro) params.set("rol", rolFiltro);
      const q = params.toString();
      const [resUsr, resProm] = await Promise.all([
        solicitarApi(`/api/usuarios${q ? `?${q}` : ""}`),
        solicitarApi("/api/promotores"),
      ]);
      setUsuarios(resUsr.usuarios ?? []);
      setPromotores(resProm.promotores ?? []);
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setError(err.message);
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargar();
  }, [rolFiltro]);

  function limpiarForm() {
    setEditandoId(null);
    setNombre("");
    setUsername("");
    setPassword("");
    setRol("OPERADOR_OPERACIONES");
    setPromotorId("");
    setCorreoElectronico("");
    setTelefonoCelular("");
  }

  async function guardarUsuario(e) {
    e.preventDefault();
    setError("");
    setAviso("");

    if (!nombre.trim()) {
      setError("El nombre es obligatorio.");
      return;
    }
    if (rol === "PROMOTOR" && !promotorId) {
      setError("Un usuario con rol PROMOTOR debe asociarse a un promotor.");
      return;
    }
    if (!esCorreoElectronicoValido(correoElectronico)) {
      setError("El correo electrónico no tiene un formato válido.");
      return;
    }
    if (!esTelefonoCelularValido(telefonoCelular)) {
      setError(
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
        setAviso("Usuario actualizado correctamente.");
      } else {
        if (username.trim().length < 3 || password.length < 8) {
          setError("Usuario mínimo 3 caracteres y contraseña mínimo 8 caracteres.");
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
        setAviso("Usuario creado correctamente.");
      }
      limpiarForm();
      await cargar();
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setError(err.message);
    } finally {
      setGuardando(false);
    }
  }

  async function cambiarEstadoUsuario(u) {
    if (u.activo === 1) {
      if (
        !window.confirm(
          `¿Deseas desactivar al usuario ${u.username}? Se revocarán sus sesiones activas.`
        )
      ) {
        return;
      }
      try {
        await solicitarApi(`/api/usuarios/${u.usuario_id}/desactivar`, {
          method: "POST",
          body: {},
        });
        setAviso(`Usuario ${u.username} desactivado.`);
        await cargar();
      } catch (err) {
        if (err.status === 401) onSesionExpirada();
        else setError(err.message);
      }
    } else {
      try {
        await solicitarApi(`/api/usuarios/${u.usuario_id}`, {
          method: "PATCH",
          body: { activo: 1 },
        });
        setAviso(`Usuario ${u.username} activado.`);
        await cargar();
      } catch (err) {
        if (err.status === 401) onSesionExpirada();
        else setError(err.message);
      }
    }
  }

  async function guardarNuevaPassword(e) {
    e.preventDefault();
    setError("");
    setAviso("");
    if (nuevaPassword.length < 8) {
      setError("La nueva contraseña debe tener al menos 8 caracteres.");
      return;
    }
    try {
      await solicitarApi(`/api/usuarios/${passwordCambioId}/password`, {
        method: "PATCH",
        body: { password: nuevaPassword },
      });
      setPasswordCambioId(null);
      setNuevaPassword("");
      setAviso("Contraseña actualizada y sesiones previas revocadas.");
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setError(err.message);
    }
  }

  const usuariosFiltrados = usuarios.filter((u) => {
    if (!busqueda.trim()) return true;
    const q = busqueda.trim().toLowerCase();
    return (
      u.nombre.toLowerCase().includes(q) ||
      u.username.toLowerCase().includes(q) ||
      (u.promotor_codigo ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="grid-2">
      <section className="card">
        <h2>Usuarios del Sistema</h2>
        <div className="row-actions" style={{ marginBottom: "0.75rem" }}>
          <input
            type="text"
            placeholder="Buscar nombre, username o PRM..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            style={{ flex: 1, minWidth: "140px", padding: "0.4rem" }}
          />
          <select
            value={rolFiltro}
            onChange={(e) => setRolFiltro(e.target.value)}
            style={{ padding: "0.4rem" }}
          >
            <option value="">Todos los roles</option>
            {ROLES_USUARIO_PERMITIDOS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>

        {cargando ? (
          <p className="muted">Cargando usuarios...</p>
        ) : usuariosFiltrados.length === 0 ? (
          <p className="muted">No hay usuarios que coincidan con la búsqueda.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Usuario</th>
                <th>Rol</th>
                <th>Estado</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {usuariosFiltrados.map((u) => (
                <tr key={u.usuario_id}>
                  <td>
                    <strong>{u.username}</strong>
                    <div className="muted">{u.nombre}</div>
                    {(u.correo_electronico || u.telefono_celular) && (
                      <div className="muted">
                        {u.correo_electronico ?? "Sin correo"} ·{" "}
                        {u.telefono_celular ?? "Sin celular"}
                      </div>
                    )}
                  </td>
                  <td>
                    {u.rol}
                    {u.promotor_codigo && (
                      <div className="muted">{u.promotor_codigo}</div>
                    )}
                  </td>
                  <td>
                    <span className={badgeActivo(u.activo)}>
                      {u.activo === 1 ? "Activo" : "Inactivo"}
                    </span>
                  </td>
                  <td className="row-actions">
                    <button
                      className="btn btn-sec"
                      type="button"
                      onClick={() => {
                        setEditandoId(u.usuario_id);
                        setNombre(u.nombre);
                        setUsername(u.username);
                        setRol(u.rol);
                        setPromotorId(u.promotor_id ? String(u.promotor_id) : "");
                        setCorreoElectronico(u.correo_electronico ?? "");
                        setTelefonoCelular(u.telefono_celular ?? "");
                        setError("");
                        setAviso("");
                      }}
                    >
                      Editar
                    </button>
                    <button
                      className="btn btn-sec"
                      type="button"
                      onClick={() => {
                        setPasswordCambioId(u.usuario_id);
                        setNuevaPassword("");
                        setError("");
                        setAviso("");
                      }}
                    >
                      Contraseña
                    </button>
                    {u.usuario_id !== usuarioActual.usuario_id && (
                      <button
                        className="btn btn-sec"
                        type="button"
                        onClick={() => cambiarEstadoUsuario(u)}
                      >
                        {u.activo === 1 ? "Desactivar" : "Activar"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <div>
        <section className="card">
          <h3>{editandoId ? `Editar Usuario (${username})` : "Nuevo Usuario"}</h3>
          {error && <div className="alert alert-err">{error}</div>}
          {aviso && <div className="alert alert-ok">{aviso}</div>}
          <form onSubmit={guardarUsuario}>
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
            <div className="row-actions">
              <button className="btn" type="submit" disabled={guardando}>
                {guardando
                  ? "Guardando..."
                  : editandoId
                    ? "Guardar cambios"
                    : "Crear usuario"}
              </button>
              {editandoId && (
                <button className="btn btn-sec" type="button" onClick={limpiarForm}>
                  Cancelar
                </button>
              )}
            </div>
          </form>
        </section>

        {passwordCambioId && (
          <section className="card">
            <h4>Actualizar Contraseña (Usuario #{passwordCambioId})</h4>
            <form onSubmit={guardarNuevaPassword}>
              <div className="field">
                <label htmlFor="usr-new-pass">Nueva contraseña (mín. 8 caracteres)</label>
                <input
                  id="usr-new-pass"
                  type="password"
                  autoComplete="new-password"
                  value={nuevaPassword}
                  onChange={(e) => setNuevaPassword(e.target.value)}
                />
              </div>
              <div className="row-actions">
                <button className="btn" type="submit">
                  Actualizar contraseña
                </button>
                <button
                  className="btn btn-sec"
                  type="button"
                  onClick={() => {
                    setPasswordCambioId(null);
                    setNuevaPassword("");
                  }}
                >
                  Cancelar
                </button>
              </div>
            </form>
          </section>
        )}
      </div>
    </div>
  );
}
