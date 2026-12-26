import { useEffect, useState } from "react";
import { ErrorApi, generarClaveIdempotencia, solicitarApi } from "./api.js";
import {
  ClientesVista,
  ProductosVista,
  PromotoresVista,
  UsuariosVista,
} from "./components/AdminModulos.jsx";

function badgeEstadoExtraccion(estado) {
  if (estado === "EXITOSA") return "badge badge-ok";
  if (estado === "SIN_PEDIDO") return "badge badge-warn";
  return "badge badge-err";
}

function badgeEstadoPedido(estado) {
  if (estado === "PENDIENTE_REVISION") return "badge badge-warn";
  if (estado === "CANCELADO") return "badge badge-err";
  return "badge badge-ok";
}

function LoginVista({ onLogin, sesionExpirada }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState(
    sesionExpirada ? "Tu sesión expiró. Inicia sesión nuevamente." : ""
  );

  async function manejarSubmit(e) {
    e.preventDefault();
    setError("");
    if (!username.trim() || !password) {
      setError("Ingresa usuario y contraseña.");
      return;
    }

    setCargando(true);
    try {
      const res = await solicitarApi("/api/auth/login", {
        method: "POST",
        body: { username: username.trim(), password },
      });
      onLogin(res.usuario);
    } catch (err) {
      setError(err.message);
    } finally {
      setCargando(false);
    }
  }

  return (
    <main className="main" style={{ maxWidth: "420px", marginTop: "3rem" }}>
      <section className="card">
        <h2>Green Gold — Acceso Interno</h2>
        <p className="muted">
          Inicia sesión con tu cuenta autorizada. Las sesiones se protegen mediante
          cookies seguras en el servidor.
        </p>
        {error && <div className="alert alert-err">{error}</div>}
        <form onSubmit={manejarSubmit}>
          <div className="field">
            <label htmlFor="login-username">Usuario</label>
            <input
              id="login-username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={cargando}
            />
          </div>
          <div className="field">
            <label htmlFor="login-password">Contraseña</label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={cargando}
            />
          </div>
          <button className="btn" type="submit" disabled={cargando}>
            {cargando ? "Verificando..." : "Iniciar sesión"}
          </button>
        </form>
      </section>
    </main>
  );
}

function RecepcionVista({ usuario, onSesionExpirada, onVerMensaje }) {
  const esPromotor = usuario.rol === "PROMOTOR";
  const [promotores, setPromotores] = useState([]);
  const [promotorCodigo, setPromotorCodigo] = useState(
    usuario.promotor_codigo ?? ""
  );
  const [texto, setTexto] = useState("");
  const [referenciaTemporal, setReferenciaTemporal] = useState("");
  const [claveIdempotencia, setClaveIdempotencia] = useState(() =>
    generarClaveIdempotencia()
  );
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [respuesta, setRespuesta] = useState(null);

  useEffect(() => {
    if (esPromotor) return;
    let activo = true;
    solicitarApi("/api/promotores")
      .then((res) => {
        if (!activo) return;
        const activos = (res.promotores ?? []).filter((p) => p.activo === 1);
        setPromotores(activos);
        if (activos.length > 0 && !promotorCodigo) {
          setPromotorCodigo(activos[0].codigo_promotor);
        }
      })
      .catch((err) => {
        if (err.status === 401) onSesionExpirada();
      });
    return () => {
      activo = false;
    };
  }, [esPromotor]);

  function cambiarTexto(nuevoTexto) {
    setTexto(nuevoTexto);
    setClaveIdempotencia(generarClaveIdempotencia());
  }

  function cambiarPromotor(nuevoCodigo) {
    setPromotorCodigo(nuevoCodigo);
    setClaveIdempotencia(generarClaveIdempotencia());
  }

  function cambiarReferencia(nuevaFecha) {
    setReferenciaTemporal(nuevaFecha);
    setClaveIdempotencia(generarClaveIdempotencia());
  }

  async function enviarMensaje(e) {
    e.preventDefault();
    setError("");

    if (!texto.trim()) {
      setError("Escribe o pega el mensaje del promotor antes de enviar.");
      return;
    }
    if (!esPromotor && !promotorCodigo) {
      setError("Selecciona un promotor activo.");
      return;
    }

    setEnviando(true);
    try {
      const cuerpo = {
        texto_original: texto,
        ...(referenciaTemporal.trim()
          ? { referencia_temporal: referenciaTemporal.trim() }
          : {}),
        ...(!esPromotor ? { promotor_codigo: promotorCodigo } : {}),
      };

      const res = await solicitarApi("/api/mensajes", {
        method: "POST",
        headers: { "Idempotency-Key": claveIdempotencia },
        body: cuerpo,
      });

      setRespuesta(res);
      setClaveIdempotencia(generarClaveIdempotencia());
    } catch (err) {
      if (err.status === 401) {
        onSesionExpirada();
        return;
      }
      setError(
        err.codigo === "SOLICITUD_EN_PROCESO"
          ? `${err.message} Puedes pulsar Enviar nuevamente usando la misma clave de idempotencia.`
          : err.message
      );
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="grid-2">
      <section className="card">
        <h2>Recepción de Mensaje</h2>
        <p className="muted">
          Pega el mensaje recibido del promotor. El sistema atribuye el promotor de
          forma segura y ejecuta la extracción con Gemini.
        </p>

        {error && <div className="alert alert-err">{error}</div>}

        <form onSubmit={enviarMensaje}>
          {esPromotor ? (
            <div className="field">
              <label>Promotor autenticado</label>
              <input
                type="text"
                value={usuario.promotor_codigo ?? "Sin asignar"}
                disabled
              />
            </div>
          ) : (
            <div className="field">
              <label htmlFor="rec-promotor">Promotor atribuido (recepción asistida)</label>
              <select
                id="rec-promotor"
                value={promotorCodigo}
                onChange={(e) => cambiarPromotor(e.target.value)}
                disabled={enviando}
              >
                <option value="">-- Selecciona promotor --</option>
                {promotores.map((p) => (
                  <option key={p.promotor_id} value={p.codigo_promotor}>
                    {p.codigo_promotor} — {p.nombre}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="field">
            <label htmlFor="rec-fecha">Fecha de referencia (opcional, YYYY-MM-DD)</label>
            <input
              id="rec-fecha"
              type="date"
              value={referenciaTemporal}
              onChange={(e) => cambiarReferencia(e.target.value)}
              disabled={enviando}
            />
          </div>

          <div className="field">
            <label htmlFor="rec-texto">Mensaje original</label>
            <textarea
              id="rec-texto"
              rows={6}
              placeholder="Ej.: Buenos días, Ana Pérez necesita 3 cajas de salchicha tradicional para el 2026-12-23..."
              value={texto}
              onChange={(e) => cambiarTexto(e.target.value)}
              disabled={enviando}
            />
          </div>

          <div className="row-actions" style={{ alignItems: "center" }}>
            <button className="btn" type="submit" disabled={enviando}>
              {enviando ? "Procesando extracción..." : "Enviar y extraer"}
            </button>
            <span className="muted">Clave idempotencia: {claveIdempotencia.slice(0, 12)}...</span>
          </div>
        </form>
      </section>

      <section className="card">
        <h3>Resultado de Extracción</h3>
        {!respuesta ? (
          <p className="muted">
            Envía un mensaje para visualizar el resultado estructurado, errores o
            indicadores de revisión.
          </p>
        ) : (
          <div>
            {respuesta.idempotente && (
              <div className="alert alert-ok">
                Respuesta recuperada de forma idempotente (sin duplicar mensaje ni
                reconsultar Gemini).
              </div>
            )}
            <p>
              <strong>Mensaje #{respuesta.mensaje.mensaje_id}</strong> · Promotor:{" "}
              <code>{respuesta.mensaje.codigo_promotor}</code> · Estado:{" "}
              <span className={badgeEstadoExtraccion(respuesta.extraccion.estado)}>
                {respuesta.extraccion.estado}
              </span>
            </p>
            {respuesta.extraccion.error_codigo && (
              <div className="alert alert-err">
                {respuesta.extraccion.estado === "ERROR" ? (
                  <>
                    El mensaje #{respuesta.mensaje.mensaje_id} fue recibido y guardado,
                    pero la extracción falló (código:{" "}
                    <strong>{respuesta.extraccion.error_codigo}</strong>). Puedes abrir el
                    detalle del mensaje y utilizar la opción{" "}
                    <strong>Reprocesar extracción</strong>.
                  </>
                ) : (
                  <>
                    El mensaje #{respuesta.mensaje.mensaje_id} fue guardado con estado{" "}
                    <strong>{respuesta.extraccion.estado}</strong> (código:{" "}
                    <strong>{respuesta.extraccion.error_codigo}</strong>).
                  </>
                )}
              </div>
            )}
            {respuesta.extraccion.resultado && (
              <div>
                <p className="muted">
                  Pedidos detectados: {respuesta.extraccion.resultado.pedidos.length}
                </p>
                {respuesta.extraccion.resultado.pedidos.map((p, idx) => (
                  <div
                    key={idx}
                    style={{
                      border: "1px solid var(--border)",
                      borderRadius: "6px",
                      padding: "0.6rem",
                      marginBottom: "0.6rem",
                    }}
                  >
                    <strong>Pedido #{idx + 1}</strong> · Cliente:{" "}
                    {p.cliente ?? <em>Sin identificar</em>} · Entrega:{" "}
                    {p.fecha_entrega ?? <em>Sin fecha</em>}{" "}
                    {p.requiere_revision ? (
                      <span className="badge badge-warn">Requiere revisión</span>
                    ) : (
                      <span className="badge badge-ok">Completo</span>
                    )}
                    <ul>
                      {p.items.map((it, j) => (
                        <li key={j}>
                          {it.cantidad ?? "?"} {it.unidad ?? "sin unidad"} de{" "}
                          {it.producto ?? "sin producto"} (SKU: {it.sku ?? "null"})
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
            <button
              className="btn btn-sec"
              type="button"
              onClick={() => onVerMensaje(respuesta.mensaje.mensaje_id)}
            >
              Ver detalle e historial del mensaje
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

function MensajesVista({
  usuario,
  mensajeInicialId,
  onLimpiarMensajeInicial,
  onSesionExpirada,
  onPedidoCreado,
}) {
  const puedeGestionar =
    usuario.rol === "ADMINISTRADOR" || usuario.rol === "OPERADOR_OPERACIONES";
  const [mensajes, setMensajes] = useState([]);
  const [paginacion, setPaginacion] = useState({ pagina: 1, total_paginas: 1, total: 0 });
  const [busqueda, setBusqueda] = useState("");
  const [estadoFiltro, setEstadoFiltro] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [detalle, setDetalle] = useState(null);
  const [accionEnCurso, setAccionEnCurso] = useState("");
  const [aviso, setAviso] = useState("");

  async function cargarListado(pagina = 1) {
    setCargando(true);
    setError("");
    try {
      const params = new URLSearchParams({ pagina: String(pagina), limite: "10" });
      if (busqueda.trim()) params.set("busqueda", busqueda.trim());
      if (estadoFiltro) params.set("estado_extraccion", estadoFiltro);
      const res = await solicitarApi(`/api/mensajes?${params.toString()}`);
      setMensajes(res.mensajes ?? []);
      setPaginacion(res.paginacion ?? { pagina: 1, total_paginas: 1, total: 0 });
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setError(err.message);
    } finally {
      setCargando(false);
    }
  }

  async function cargarDetalle(id) {
    setError("");
    setAviso("");
    try {
      const res = await solicitarApi(`/api/mensajes/${id}`);
      setDetalle(res);
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setError(err.message);
    }
  }

  useEffect(() => {
    cargarListado(1);
  }, []);

  useEffect(() => {
    if (mensajeInicialId) {
      cargarDetalle(mensajeInicialId);
      onLimpiarMensajeInicial();
    }
  }, [mensajeInicialId]);

  async function reprocesar(mensajeId) {
    setAccionEnCurso("reprocesar");
    setError("");
    setAviso("");
    try {
      await solicitarApi(`/api/mensajes/${mensajeId}/extraer`, {
        method: "POST",
        body: {},
      });
      setAviso("Se generó una nueva extracción para el mensaje.");
      await cargarDetalle(mensajeId);
      await cargarListado(paginacion.pagina);
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setError(err.message);
    } finally {
      setAccionEnCurso("");
    }
  }

  async function seleccionarExtraccion(mensajeId, extraccionId) {
    setAccionEnCurso(`sel-${extraccionId}`);
    setError("");
    setAviso("");
    try {
      await solicitarApi(`/api/mensajes/${mensajeId}/seleccionar-extraccion`, {
        method: "POST",
        body: { extraccion_id: extraccionId },
      });
      setAviso(`Extracción #${extraccionId} seleccionada como vigente.`);
      await cargarDetalle(mensajeId);
      await cargarListado(paginacion.pagina);
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setError(err.message);
    } finally {
      setAccionEnCurso("");
    }
  }

  async function crearPedidos(mensajeId) {
    setAccionEnCurso("crear-pedidos");
    setError("");
    setAviso("");
    try {
      const res = await solicitarApi(`/api/mensajes/${mensajeId}/pedidos`, {
        method: "POST",
        body: {},
      });
      setAviso(
        res.idempotente
          ? `Los pedidos de esta extracción ya existían (${res.pedidos.length}).`
          : `Se crearon ${res.pedidos.length} pedido(s) correctamente.`
      );
      if (res.pedidos?.[0]?.pedido_id) {
        onPedidoCreado(res.pedidos[0].pedido_id);
      }
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setError(err.message);
    } finally {
      setAccionEnCurso("");
    }
  }

  return (
    <div className="grid-2">
      <section className="card">
        <h2>Mensajes y Extracciones</h2>
        <div className="row-actions" style={{ marginBottom: "0.75rem" }}>
          <input
            type="text"
            placeholder="Buscar texto o promotor..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            style={{ flex: 1, minWidth: "140px", padding: "0.4rem" }}
          />
          <select
            value={estadoFiltro}
            onChange={(e) => setEstadoFiltro(e.target.value)}
            style={{ padding: "0.4rem" }}
          >
            <option value="">Todos los estados</option>
            <option value="EXITOSA">Con extracción EXITOSA</option>
            <option value="SIN_PEDIDO">SIN_PEDIDO</option>
            <option value="ERROR">ERROR</option>
            <option value="SIN_SELECCION">Sin selección vigente</option>
          </select>
          <button
            className="btn btn-sec"
            type="button"
            onClick={() => cargarListado(1)}
            disabled={cargando}
          >
            Filtrar
          </button>
        </div>

        {error && <div className="alert alert-err">{error}</div>}
        {aviso && <div className="alert alert-ok">{aviso}</div>}

        {cargando ? (
          <p className="muted">Cargando mensajes...</p>
        ) : mensajes.length === 0 ? (
          <p className="muted">No hay mensajes registrados con estos filtros.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Promotor</th>
                <th>Mensaje</th>
                <th>Estado</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {mensajes.map((m) => (
                <tr key={m.mensaje_id}>
                  <td>#{m.mensaje_id}</td>
                  <td>
                    <code>{m.codigo_promotor}</code>
                  </td>
                  <td>
                    {m.texto_original.slice(0, 70)}
                    {m.texto_original.length > 70 ? "..." : ""}
                  </td>
                  <td>
                    {m.ultima_extraccion_estado ? (
                      <span className={badgeEstadoExtraccion(m.ultima_extraccion_estado)}>
                        {m.ultima_extraccion_estado}
                      </span>
                    ) : (
                      <span className="muted">Sin extracción</span>
                    )}
                    {m.extraccion_seleccionada_id && (
                      <div className="muted">
                        Vigente: #{m.extraccion_seleccionada_id}
                      </div>
                    )}
                  </td>
                  <td>
                    <button
                      className="btn btn-sec"
                      type="button"
                      onClick={() => cargarDetalle(m.mensaje_id)}
                    >
                      Abrir
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <div className="pagination">
          <span className="muted">
            Página {paginacion.pagina} de {paginacion.total_paginas} ({paginacion.total} total)
          </span>
          <div className="row-actions">
            <button
              className="btn btn-sec"
              type="button"
              disabled={paginacion.pagina <= 1 || cargando}
              onClick={() => cargarListado(paginacion.pagina - 1)}
            >
              Anterior
            </button>
            <button
              className="btn btn-sec"
              type="button"
              disabled={paginacion.pagina >= paginacion.total_paginas || cargando}
              onClick={() => cargarListado(paginacion.pagina + 1)}
            >
              Siguiente
            </button>
          </div>
        </div>
      </section>

      <section className="card">
        <h3>Detalle del Mensaje</h3>
        {!detalle ? (
          <p className="muted">Selecciona un mensaje del listado para ver sus extracciones.</p>
        ) : (
          <div>
            <p>
              <strong>Mensaje #{detalle.mensaje.mensaje_id}</strong> · Promotor:{" "}
              <code>{detalle.mensaje.codigo_promotor}</code> · Ref. temporal:{" "}
              <code>{detalle.mensaje.referencia_temporal}</code>
            </p>
            <pre
              style={{
                background: "#f7f9f7",
                padding: "0.65rem",
                borderRadius: "6px",
                whiteSpace: "pre-wrap",
                fontSize: "0.85rem",
              }}
            >
              {detalle.mensaje.texto_original}
            </pre>

            <div className="row-actions" style={{ marginBottom: "0.85rem" }}>
              <button
                className="btn btn-sec"
                type="button"
                disabled={accionEnCurso !== ""}
                onClick={() => reprocesar(detalle.mensaje.mensaje_id)}
              >
                {accionEnCurso === "reprocesar"
                  ? "Reprocesando..."
                  : "Reprocesar extracción"}
              </button>
              {puedeGestionar && detalle.mensaje.extraccion_seleccionada_id && (
                <button
                  className="btn"
                  type="button"
                  disabled={accionEnCurso !== ""}
                  onClick={() => crearPedidos(detalle.mensaje.mensaje_id)}
                >
                  {accionEnCurso === "crear-pedidos"
                    ? "Creando pedidos..."
                    : `Crear pedidos (extracción #${detalle.mensaje.extraccion_seleccionada_id})`}
                </button>
              )}
            </div>

            <h4>Historial de Extracciones ({detalle.extracciones.length})</h4>
            {detalle.extracciones.map((ex) => {
              const esVigente =
                detalle.mensaje.extraccion_seleccionada_id === ex.extraccion_id;
              return (
                <div
                  key={ex.extraccion_id}
                  style={{
                    border: esVigente
                      ? "2px solid var(--primary)"
                      : "1px solid var(--border)",
                    borderRadius: "6px",
                    padding: "0.65rem",
                    marginBottom: "0.65rem",
                  }}
                >
                  <div
                    className="row-actions"
                    style={{ justifyContent: "space-between", alignItems: "center" }}
                  >
                    <span>
                      <strong>Extracción #{ex.extraccion_id}</strong>{" "}
                      <span className={badgeEstadoExtraccion(ex.estado)}>
                        {ex.estado}
                      </span>{" "}
                      {esVigente && <span className="badge badge-ok">Vigente</span>}
                    </span>
                    {puedeGestionar && ex.estado === "EXITOSA" && !esVigente && (
                      <button
                        className="btn btn-sec"
                        type="button"
                        disabled={accionEnCurso !== ""}
                        onClick={() =>
                          seleccionarExtraccion(
                            detalle.mensaje.mensaje_id,
                            ex.extraccion_id
                          )
                        }
                      >
                        Seleccionar vigente
                      </button>
                    )}
                  </div>
                  {ex.error_codigo && (
                    <p className="muted">Código: {ex.error_codigo}</p>
                  )}
                  {ex.resultado && (
                    <pre
                      style={{
                        background: "#f7f9f7",
                        padding: "0.5rem",
                        borderRadius: "4px",
                        overflowX: "auto",
                        fontSize: "0.78rem",
                      }}
                    >
                      {JSON.stringify(ex.resultado, null, 2)}
                    </pre>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

function PedidosVista({ pedidoInicialId, onLimpiarPedidoInicial, onSesionExpirada }) {
  const [pedidos, setPedidos] = useState([]);
  const [paginacion, setPaginacion] = useState({ pagina: 1, total_paginas: 1, total: 0 });
  const [busqueda, setBusqueda] = useState("");
  const [estadoFiltro, setEstadoFiltro] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [detalle, setDetalle] = useState(null);

  async function cargarListado(pagina = 1) {
    setCargando(true);
    setError("");
    try {
      const params = new URLSearchParams({ pagina: String(pagina), limite: "10" });
      if (busqueda.trim()) params.set("busqueda", busqueda.trim());
      if (estadoFiltro) params.set("estado", estadoFiltro);
      const res = await solicitarApi(`/api/pedidos?${params.toString()}`);
      setPedidos(res.pedidos ?? []);
      setPaginacion(res.paginacion ?? { pagina: 1, total_paginas: 1, total: 0 });
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setError(err.message);
    } finally {
      setCargando(false);
    }
  }

  async function cargarDetalle(id) {
    setError("");
    try {
      const res = await solicitarApi(`/api/pedidos/${id}`);
      setDetalle(res);
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setError(err.message);
    }
  }

  useEffect(() => {
    cargarListado(1);
  }, []);

  useEffect(() => {
    if (pedidoInicialId) {
      cargarDetalle(pedidoInicialId);
      onLimpiarPedidoInicial();
    }
  }, [pedidoInicialId]);

  return (
    <div className="grid-2">
      <section className="card">
        <h2>Pedidos</h2>
        <div className="row-actions" style={{ marginBottom: "0.75rem" }}>
          <input
            type="text"
            placeholder="Código, cliente o promotor..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            style={{ flex: 1, minWidth: "140px", padding: "0.4rem" }}
          />
          <select
            value={estadoFiltro}
            onChange={(e) => setEstadoFiltro(e.target.value)}
            style={{ padding: "0.4rem" }}
          >
            <option value="">Todos los estados</option>
            <option value="PENDIENTE_REVISION">PENDIENTE_REVISION</option>
            <option value="BORRADOR">BORRADOR</option>
            <option value="APROBADO">APROBADO</option>
            <option value="EN_PREPARACION">EN_PREPARACION</option>
            <option value="PARCIALMENTE_DESPACHADO">PARCIALMENTE_DESPACHADO</option>
            <option value="DESPACHADO">DESPACHADO</option>
            <option value="CANCELADO">CANCELADO</option>
          </select>
          <button
            className="btn btn-sec"
            type="button"
            onClick={() => cargarListado(1)}
            disabled={cargando}
          >
            Filtrar
          </button>
        </div>

        {error && <div className="alert alert-err">{error}</div>}

        {cargando ? (
          <p className="muted">Cargando pedidos...</p>
        ) : pedidos.length === 0 ? (
          <p className="muted">No hay pedidos para mostrar.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Código</th>
                <th>Promotor</th>
                <th>Cliente</th>
                <th>Estado</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {pedidos.map((p) => (
                <tr key={p.pedido_id}>
                  <td>
                    <code>{p.codigo_pedido}</code>
                  </td>
                  <td>{p.promotor_codigo}</td>
                  <td>{p.cliente_nombre_snapshot ?? <em>Sin cliente</em>}</td>
                  <td>
                    <span className={badgeEstadoPedido(p.estado)}>{p.estado}</span>
                  </td>
                  <td>
                    <button
                      className="btn btn-sec"
                      type="button"
                      onClick={() => cargarDetalle(p.pedido_id)}
                    >
                      Detalle
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <div className="pagination">
          <span className="muted">
            Página {paginacion.pagina} de {paginacion.total_paginas} ({paginacion.total} total)
          </span>
          <div className="row-actions">
            <button
              className="btn btn-sec"
              type="button"
              disabled={paginacion.pagina <= 1 || cargando}
              onClick={() => cargarListado(paginacion.pagina - 1)}
            >
              Anterior
            </button>
            <button
              className="btn btn-sec"
              type="button"
              disabled={paginacion.pagina >= paginacion.total_paginas || cargando}
              onClick={() => cargarListado(paginacion.pagina + 1)}
            >
              Siguiente
            </button>
          </div>
        </div>
      </section>

      <section className="card">
        <h3>Detalle del Pedido</h3>
        {!detalle ? (
          <p className="muted">Selecciona un pedido para consultar sus partidas y trazabilidad.</p>
        ) : (
          <div>
            <p>
              <strong>{detalle.pedido.codigo_pedido}</strong>{" "}
              <span className={badgeEstadoPedido(detalle.pedido.estado)}>
                {detalle.pedido.estado}
              </span>
            </p>
            <p className="muted">
              Promotor: <code>{detalle.pedido.promotor_codigo}</code> · Origen: Mensaje #
              {detalle.pedido.mensaje_id ?? "histórico"} / Extracción #
              {detalle.pedido.extraccion_id ?? "histórico"}
            </p>
            <p>
              <strong>Cliente:</strong>{" "}
              {detalle.pedido.cliente_nombre_snapshot ?? <em>Sin identificar</em>} ·{" "}
              <strong>Entrega:</strong> {detalle.pedido.fecha_entrega ?? "Sin fecha"}
            </p>

            <h4>Partidas ({detalle.pedido.detalles.length})</h4>
            <table>
              <thead>
                <tr>
                  <th>Producto</th>
                  <th>SKU</th>
                  <th>Cantidad</th>
                  <th>Unidad</th>
                </tr>
              </thead>
              <tbody>
                {detalle.pedido.detalles.map((d) => (
                  <tr key={d.detalle_id}>
                    <td>{d.producto_nombre_snapshot}</td>
                    <td>{d.sku_snapshot ?? <em>null</em>}</td>
                    <td>{d.cantidad_solicitada}</td>
                    <td>{d.unidad_solicitada ?? <em>sin unidad</em>}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {detalle.historial?.length > 0 && (
              <>
                <h4>Historial</h4>
                <ul>
                  {detalle.historial.map((h) => (
                    <li key={h.historial_id} className="muted">
                      {h.fecha_hora} — {h.accion} ({h.usuario_nombre})
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

export default function App() {
  const [usuario, setUsuario] = useState(null);
  const [verificando, setVerificando] = useState(true);
  const [sesionExpirada, setSesionExpirada] = useState(false);
  const [vista, setVista] = useState("recepcion");
  const [mensajeInicialId, setMensajeInicialId] = useState(null);
  const [pedidoInicialId, setPedidoInicialId] = useState(null);

  useEffect(() => {
    let activo = true;
    solicitarApi("/api/auth/me")
      .then((res) => {
        if (activo) {
          setUsuario(res.usuario);
          setSesionExpirada(false);
        }
      })
      .catch(() => {
        if (activo) setUsuario(null);
      })
      .finally(() => {
        if (activo) setVerificando(false);
      });
    return () => {
      activo = false;
    };
  }, []);

  function limpiarEstadoSesion() {
    setUsuario(null);
    setMensajeInicialId(null);
    setPedidoInicialId(null);
    setVista("recepcion");
  }

  async function cerrarSesion() {
    try {
      await solicitarApi("/api/auth/logout", { method: "POST" });
    } catch {
      // Limpiar estado local igualmente.
    }
    limpiarEstadoSesion();
    setSesionExpirada(false);
  }

  function manejarSesionExpirada() {
    limpiarEstadoSesion();
    setSesionExpirada(true);
  }

  if (verificando) {
    return (
      <main className="main">
        <p className="muted">Verificando sesión...</p>
      </main>
    );
  }

  if (!usuario) {
    return (
      <LoginVista
        onLogin={(u) => {
          setMensajeInicialId(null);
          setPedidoInicialId(null);
          setUsuario(u);
          setSesionExpirada(false);
          setVista("recepcion");
        }}
        sesionExpirada={sesionExpirada}
      />
    );
  }

  return (
    <div className="layout">
      <header className="topbar">
        <div className="brand">Green Gold — Gestión de Pedidos</div>
        <nav className="nav">
          <button
            type="button"
            className={vista === "recepcion" ? "activo" : ""}
            onClick={() => setVista("recepcion")}
          >
            Recepción
          </button>
          <button
            type="button"
            className={vista === "mensajes" ? "activo" : ""}
            onClick={() => setVista("mensajes")}
          >
            Mensajes y Extracciones
          </button>
          <button
            type="button"
            className={vista === "pedidos" ? "activo" : ""}
            onClick={() => setVista("pedidos")}
          >
            Pedidos
          </button>
          <button
            type="button"
            className={vista === "clientes" ? "activo" : ""}
            onClick={() => setVista("clientes")}
          >
            Clientes
          </button>
          <button
            type="button"
            className={vista === "productos" ? "activo" : ""}
            onClick={() => setVista("productos")}
          >
            Productos
          </button>
          {(usuario.rol === "ADMINISTRADOR" ||
            usuario.rol === "OPERADOR_OPERACIONES") && (
            <button
              type="button"
              className={vista === "promotores" ? "activo" : ""}
              onClick={() => setVista("promotores")}
            >
              Promotores
            </button>
          )}
          {usuario.rol === "ADMINISTRADOR" && (
            <button
              type="button"
              className={vista === "usuarios" ? "activo" : ""}
              onClick={() => setVista("usuarios")}
            >
              Usuarios
            </button>
          )}
        </nav>
        <div className="user-bar">
          <span>
            {usuario.nombre} ({usuario.rol})
          </span>
          <button className="btn btn-sec" type="button" onClick={cerrarSesion}>
            Salir
          </button>
        </div>
      </header>

      <main className="main">
        {vista === "recepcion" && (
          <RecepcionVista
            key={`rec-${usuario.usuario_id}`}
            usuario={usuario}
            onSesionExpirada={manejarSesionExpirada}
            onVerMensaje={(id) => {
              setMensajeInicialId(id);
              setVista("mensajes");
            }}
          />
        )}
        {vista === "mensajes" && (
          <MensajesVista
            key={`msg-${usuario.usuario_id}`}
            usuario={usuario}
            mensajeInicialId={mensajeInicialId}
            onLimpiarMensajeInicial={() => setMensajeInicialId(null)}
            onSesionExpirada={manejarSesionExpirada}
            onPedidoCreado={(id) => {
              setPedidoInicialId(id);
              setVista("pedidos");
            }}
          />
        )}
        {vista === "pedidos" && (
          <PedidosVista
            key={`ped-${usuario.usuario_id}`}
            pedidoInicialId={pedidoInicialId}
            onLimpiarPedidoInicial={() => setPedidoInicialId(null)}
            onSesionExpirada={manejarSesionExpirada}
          />
        )}
        {vista === "clientes" && (
          <ClientesVista
            key={`cli-${usuario.usuario_id}`}
            usuario={usuario}
            onSesionExpirada={manejarSesionExpirada}
          />
        )}
        {vista === "productos" && (
          <ProductosVista
            key={`prd-${usuario.usuario_id}`}
            usuario={usuario}
            onSesionExpirada={manejarSesionExpirada}
          />
        )}
        {vista === "promotores" &&
          (usuario.rol === "ADMINISTRADOR" ||
            usuario.rol === "OPERADOR_OPERACIONES") && (
            <PromotoresVista
              key={`prm-${usuario.usuario_id}`}
              usuario={usuario}
              onSesionExpirada={manejarSesionExpirada}
            />
          )}
        {vista === "usuarios" && usuario.rol === "ADMINISTRADOR" && (
          <UsuariosVista
            key={`usr-${usuario.usuario_id}`}
            usuarioActual={usuario}
            onSesionExpirada={manejarSesionExpirada}
          />
        )}
      </main>
    </div>
  );
}
