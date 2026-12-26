import { Fragment, useEffect, useState } from "react";
import { generarClaveIdempotencia, solicitarApi } from "./api.js";
import {
  ClientesVista,
  ProductosVista,
  PromotoresVista,
  UsuariosVista,
} from "./components/AdminModulos.jsx";
import {
  BadgeEstado,
  EstadoLista,
  ModalDetalle,
  Paginacion,
} from "./components/UiComunes.jsx";

function varianteExtraccion(estado) {
  if (estado === "EXITOSA") return "ok";
  if (estado === "SIN_PEDIDO") return "warn";
  return "err";
}

function variantePedido(estado) {
  if (estado === "PENDIENTE_REVISION") return "warn";
  if (estado === "CANCELADO") return "err";
  return "ok";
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
    solicitarApi("/api/promotores?activo=1")
      .then((res) => {
        if (!activo) return;
        const activos = res.promotores ?? [];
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
            <span className="muted">
              Clave idempotencia: {claveIdempotencia.slice(0, 12)}...
            </span>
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
              <BadgeEstado
                texto={respuesta.extraccion.estado}
                variante={varianteExtraccion(respuesta.extraccion.estado)}
              />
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
                  <div key={idx} className="ext-card" style={{ marginBottom: "0.6rem" }}>
                    <strong>Pedido #{idx + 1}</strong> · Cliente:{" "}
                    {p.cliente ?? <em>Sin identificar</em>} · Entrega:{" "}
                    {p.fecha_entrega ?? <em>Sin fecha</em>}{" "}
                    <BadgeEstado
                      texto={p.requiere_revision ? "Requiere revisión" : "Completo"}
                      variante={p.requiere_revision ? "warn" : "ok"}
                    />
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
  const esPromotor = usuario.rol === "PROMOTOR";
  const puedeGestionar =
    usuario.rol === "ADMINISTRADOR" || usuario.rol === "OPERADOR_OPERACIONES";

  const [mensajes, setMensajes] = useState([]);
  const [promotores, setPromotores] = useState([]);
  const [paginacion, setPaginacion] = useState({ pagina: 1, total_paginas: 1, total: 0 });
  const [busqueda, setBusqueda] = useState("");
  const [estadoFiltro, setEstadoFiltro] = useState("");
  const [canalFiltro, setCanalFiltro] = useState("");
  const [promotorFiltro, setPromotorFiltro] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");

  // Fila expandida en acordeón (una a la vez)
  const [expandidoId, setExpandidoId] = useState(null);
  const [detalleCargado, setDetalleCargado] = useState(null);
  const [cargandoDetalle, setCargandoDetalle] = useState(false);
  const [accionEnCurso, setAccionEnCurso] = useState("");

  async function cargarListado(pagina = 1) {
    setCargando(true);
    setError("");
    try {
      const params = new URLSearchParams({ pagina: String(pagina), limite: "10" });
      if (busqueda.trim()) params.set("busqueda", busqueda.trim());
      if (estadoFiltro) params.set("estado_extraccion", estadoFiltro);
      if (canalFiltro) params.set("canal", canalFiltro);
      if (!esPromotor && promotorFiltro) params.set("promotor_id", promotorFiltro);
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
    setCargandoDetalle(true);
    setError("");
    try {
      const res = await solicitarApi(`/api/mensajes/${id}`);
      setDetalleCargado(res);
      setExpandidoId(id);
    } catch (err) {
      if (err.status === 401) onSesionExpirada();
      else setError(err.message);
    } finally {
      setCargandoDetalle(false);
    }
  }

  useEffect(() => {
    if (!esPromotor) {
      solicitarApi("/api/promotores")
        .then((res) => setPromotores(res.promotores ?? []))
        .catch(() => {});
    }
  }, [esPromotor]);

  useEffect(() => {
    setExpandidoId(null);
    setDetalleCargado(null);
    cargarListado(1);
  }, [estadoFiltro, canalFiltro, promotorFiltro]);

  useEffect(() => {
    if (mensajeInicialId) {
      cargarDetalle(mensajeInicialId);
      onLimpiarMensajeInicial();
    }
  }, [mensajeInicialId]);

  function toggleFila(id) {
    if (expandidoId === id) {
      setExpandidoId(null);
      setDetalleCargado(null);
      return;
    }
    setAviso("");
    cargarDetalle(id);
  }

  async function reprocesar(mensajeId) {
    setAccionEnCurso(`rep-${mensajeId}`);
    setError("");
    setAviso("");
    try {
      await solicitarApi(`/api/mensajes/${mensajeId}/extraer`, {
        method: "POST",
        body: {},
      });
      setAviso(`Se generó una nueva extracción para el mensaje #${mensajeId}.`);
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
    setAccionEnCurso(`ped-${mensajeId}`);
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
    <section className="card">
      <div className="section-header">
        <h2>Mensajes Recibidos y Extracciones</h2>
        <span className="muted">Haz clic en una fila para desplegar el mensaje y sus extracciones</span>
      </div>

      {aviso && <div className="alert alert-ok">{aviso}</div>}

      <form
        className="filter-bar"
        onSubmit={(e) => {
          e.preventDefault();
          setExpandidoId(null);
          setDetalleCargado(null);
          cargarListado(1);
        }}
      >
        <input
          className="filter-grow"
          type="text"
          placeholder="Buscar texto o promotor..."
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
        />
        {!esPromotor && (
          <select
            value={promotorFiltro}
            onChange={(e) => setPromotorFiltro(e.target.value)}
            aria-label="Filtrar por promotor"
          >
            <option value="">Todos los promotores</option>
            {promotores.map((p) => (
              <option key={p.promotor_id} value={p.promotor_id}>
                {p.codigo_promotor} — {p.nombre}
              </option>
            ))}
          </select>
        )}
        <select
          value={canalFiltro}
          onChange={(e) => setCanalFiltro(e.target.value)}
          aria-label="Filtrar por canal"
        >
          <option value="">Todos los canales</option>
          <option value="SPA">SPA</option>
          <option value="WHATSAPP">WHATSAPP</option>
          <option value="TELEGRAM">TELEGRAM</option>
        </select>
        <select
          value={estadoFiltro}
          onChange={(e) => setEstadoFiltro(e.target.value)}
          aria-label="Filtrar por estado"
        >
          <option value="">Todos los estados</option>
          <option value="EXITOSA">Con extracción EXITOSA</option>
          <option value="SIN_PEDIDO">SIN_PEDIDO</option>
          <option value="ERROR">ERROR</option>
          <option value="SIN_SELECCION">Sin selección vigente</option>
        </select>
        <button className="btn btn-sec" type="submit" disabled={cargando}>
          Filtrar
        </button>
      </form>

      <EstadoLista
        cargando={cargando}
        vacio={mensajes.length === 0}
        error={error}
        textoCargando="Cargando mensajes..."
        textoVacio="No hay mensajes registrados con estos filtros."
      />

      {!cargando && mensajes.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th></th>
                  <th>ID</th>
                  <th className="col-hide-md">Fecha recepción</th>
                  <th>Promotor</th>
                  <th className="col-hide-sm">Canal</th>
                  <th>Último estado</th>
                  <th className="col-hide-sm">Vigente</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {mensajes.map((m) => {
                  const abierto = expandidoId === m.mensaje_id;
                  const detalle =
                    abierto && detalleCargado?.mensaje?.mensaje_id === m.mensaje_id
                      ? detalleCargado
                      : null;

                  return (
                    <Fragment key={m.mensaje_id}>
                      <tr
                        className="row-clickable"
                        onClick={() => toggleFila(m.mensaje_id)}
                      >
                        <td>
                          <button
                            type="button"
                            className="btn btn-sec btn-sm"
                            aria-expanded={abierto}
                            aria-label={abierto ? "Contraer fila" : "Expandir fila"}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleFila(m.mensaje_id);
                            }}
                          >
                            {abierto ? "▼" : "▶"}
                          </button>
                        </td>
                        <td>#{m.mensaje_id}</td>
                        <td className="col-hide-md muted">
                          {m.recibido_en?.slice(0, 16).replace("T", " ")}
                        </td>
                        <td>
                          <code>{m.codigo_promotor}</code>
                        </td>
                        <td className="col-hide-sm">{m.canal}</td>
                        <td>
                          {m.ultima_extraccion_estado ? (
                            <BadgeEstado
                              texto={m.ultima_extraccion_estado}
                              variante={varianteExtraccion(m.ultima_extraccion_estado)}
                            />
                          ) : (
                            <span className="muted">Sin extracción</span>
                          )}
                        </td>
                        <td className="col-hide-sm">
                          {m.extraccion_seleccionada_id ? (
                            <BadgeEstado
                              texto={`#${m.extraccion_seleccionada_id}`}
                              variante="ok"
                            />
                          ) : (
                            <span className="muted">Sin selección</span>
                          )}
                        </td>
                        <td>
                          <div
                            className="row-actions"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              className="btn btn-sec btn-sm"
                              disabled={accionEnCurso !== ""}
                              onClick={() => reprocesar(m.mensaje_id)}
                            >
                              {accionEnCurso === `rep-${m.mensaje_id}`
                                ? "Reprocesando..."
                                : "Reprocesar"}
                            </button>
                            {puedeGestionar && m.extraccion_seleccionada_id && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={accionEnCurso !== ""}
                                onClick={() => crearPedidos(m.mensaje_id)}
                              >
                                Crear pedidos
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>

                      {abierto && (
                        <tr className="accordion-row">
                          <td colSpan={8}>
                            <div className="accordion-panel">
                              {cargandoDetalle && !detalle ? (
                                <p className="muted">Cargando detalle de extracciones...</p>
                              ) : detalle ? (
                                <>
                                  <div>
                                    <strong>Mensaje original</strong>{" "}
                                    <span className="muted">
                                      (Ref. temporal: {detalle.mensaje.referencia_temporal} ·
                                      Recibido: {detalle.mensaje.recibido_en})
                                    </span>
                                    <pre className="msg-pre" style={{ marginTop: "0.35rem" }}>
                                      {detalle.mensaje.texto_original}
                                    </pre>
                                  </div>

                                  <div>
                                    <strong>
                                      Extracciones ({detalle.extracciones.length})
                                    </strong>
                                    {detalle.extracciones.length === 0 ? (
                                      <p className="muted">
                                        Este mensaje aún no tiene extracciones registradas.
                                      </p>
                                    ) : (
                                      <div
                                        style={{
                                          display: "flex",
                                          flexDirection: "column",
                                          gap: "0.65rem",
                                          marginTop: "0.4rem",
                                        }}
                                      >
                                        {detalle.extracciones.map((ex) => {
                                          const esVigente =
                                            detalle.mensaje.extraccion_seleccionada_id ===
                                            ex.extraccion_id;
                                          return (
                                            <div
                                              key={ex.extraccion_id}
                                              className={`ext-card ${
                                                esVigente ? "ext-card-vigente" : ""
                                              }`}
                                            >
                                              <div
                                                className="row-actions"
                                                style={{
                                                  justifyContent: "space-between",
                                                  alignItems: "center",
                                                  marginBottom: "0.4rem",
                                                }}
                                              >
                                                <span>
                                                  <strong>Extracción #{ex.extraccion_id}</strong>{" "}
                                                  <BadgeEstado
                                                    texto={ex.estado}
                                                    variante={varianteExtraccion(ex.estado)}
                                                  />{" "}
                                                  {esVigente && (
                                                    <BadgeEstado texto="Vigente" variante="ok" />
                                                  )}
                                                  <span className="muted">
                                                    {" "}
                                                    · {ex.modelo_ia} · {ex.creada_en}
                                                  </span>
                                                </span>
                                                {puedeGestionar &&
                                                  ex.estado === "EXITOSA" &&
                                                  !esVigente && (
                                                    <button
                                                      type="button"
                                                      className="btn btn-sec btn-sm"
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
                                                <div className="alert alert-err">
                                                  Código de resultado:{" "}
                                                  <strong>{ex.error_codigo}</strong>
                                                </div>
                                              )}

                                              {ex.resultado?.pedidos && (
                                                <div
                                                  style={{
                                                    display: "flex",
                                                    flexDirection: "column",
                                                    gap: "0.5rem",
                                                  }}
                                                >
                                                  {ex.resultado.pedidos.map((ped, idx) => (
                                                    <div
                                                      key={idx}
                                                      style={{
                                                        borderTop: "1px solid var(--border)",
                                                        paddingTop: "0.45rem",
                                                      }}
                                                    >
                                                      <strong>Pedido #{idx + 1}</strong> · Cliente:{" "}
                                                      {ped.cliente ?? <em>Sin identificar</em>} ·
                                                      Entrega:{" "}
                                                      {ped.fecha_entrega ?? <em>Sin fecha</em>}{" "}
                                                      <BadgeEstado
                                                        texto={
                                                          ped.requiere_revision
                                                            ? "Requiere revisión"
                                                            : "Completo"
                                                        }
                                                        variante={
                                                          ped.requiere_revision ? "warn" : "ok"
                                                        }
                                                      />
                                                      <ul>
                                                        {ped.items.map((it, j) => (
                                                          <li key={j}>
                                                            {it.cantidad ?? "?"}{" "}
                                                            {it.unidad ?? "sin unidad"} de{" "}
                                                            {it.producto ?? "sin producto"} (SKU:{" "}
                                                            {it.sku ?? "null"})
                                                          </li>
                                                        ))}
                                                      </ul>
                                                      {ped.ambiguedades?.length > 0 && (
                                                        <p className="muted">
                                                          <strong>Ambigüedades:</strong>{" "}
                                                          {ped.ambiguedades.join("; ")}
                                                        </p>
                                                      )}
                                                      {ped.faltantes?.length > 0 && (
                                                        <p className="muted">
                                                          <strong>Faltantes:</strong>{" "}
                                                          {ped.faltantes.join("; ")}
                                                        </p>
                                                      )}
                                                    </div>
                                                  ))}
                                                </div>
                                              )}
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </div>
                                </>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          <Paginacion
            pagina={paginacion.pagina}
            totalPaginas={paginacion.total_paginas}
            total={paginacion.total}
            cargando={cargando}
            onCambiarPagina={(nuevaPagina) => {
              setExpandidoId(null);
              setDetalleCargado(null);
              cargarListado(nuevaPagina);
            }}
          />
        </>
      )}
    </section>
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
  }, [estadoFiltro]);

  useEffect(() => {
    if (pedidoInicialId) {
      cargarDetalle(pedidoInicialId);
      onLimpiarPedidoInicial();
    }
  }, [pedidoInicialId]);

  return (
    <section className="card">
      <div className="section-header">
        <h2>Pedidos</h2>
      </div>

      <form
        className="filter-bar"
        onSubmit={(e) => {
          e.preventDefault();
          cargarListado(1);
        }}
      >
        <input
          className="filter-grow"
          type="text"
          placeholder="Buscar código, cliente o promotor..."
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
        />
        <select
          value={estadoFiltro}
          onChange={(e) => setEstadoFiltro(e.target.value)}
          aria-label="Filtrar por estado"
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
        <button className="btn btn-sec" type="submit" disabled={cargando}>
          Filtrar
        </button>
      </form>

      <EstadoLista
        cargando={cargando}
        vacio={pedidos.length === 0}
        error={error}
        textoCargando="Cargando pedidos..."
        textoVacio="No hay pedidos para mostrar."
      />

      {!cargando && pedidos.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Promotor</th>
                  <th>Cliente</th>
                  <th className="col-hide-sm">Entrega</th>
                  <th>Estado</th>
                  <th>Acciones</th>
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
                    <td className="col-hide-sm muted">{p.fecha_entrega ?? "Sin fecha"}</td>
                    <td>
                      <BadgeEstado texto={p.estado} variante={variantePedido(p.estado)} />
                    </td>
                    <td>
                      <button
                        className="btn btn-sec btn-sm"
                        type="button"
                        onClick={() => cargarDetalle(p.pedido_id)}
                      >
                        Ver detalle
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Paginacion
            pagina={paginacion.pagina}
            totalPaginas={paginacion.total_paginas}
            total={paginacion.total}
            cargando={cargando}
            onCambiarPagina={cargarListado}
          />
        </>
      )}

      <ModalDetalle
        abierto={Boolean(detalle)}
        titulo={detalle ? `Pedido ${detalle.pedido.codigo_pedido}` : ""}
        onCerrar={() => setDetalle(null)}
        secciones={
          detalle
            ? [
                {
                  titulo: "Datos generales y trazabilidad",
                  campos: [
                    { etiqueta: "Código", valor: detalle.pedido.codigo_pedido },
                    { etiqueta: "Estado", valor: detalle.pedido.estado },
                    { etiqueta: "Promotor", valor: detalle.pedido.promotor_codigo },
                    {
                      etiqueta: "Cliente",
                      valor: detalle.pedido.cliente_nombre_snapshot,
                    },
                    { etiqueta: "Fecha pedido", valor: detalle.pedido.fecha_pedido },
                    { etiqueta: "Fecha entrega", valor: detalle.pedido.fecha_entrega },
                    { etiqueta: "Hora entrega", valor: detalle.pedido.hora_entrega },
                    {
                      etiqueta: "Origen",
                      valor: `Mensaje #${detalle.pedido.mensaje_id ?? "histórico"} / Extracción #${
                        detalle.pedido.extraccion_id ?? "histórico"
                      }`,
                    },
                    { etiqueta: "Notas", valor: detalle.pedido.notas },
                  ],
                },
              ]
            : []
        }
      >
        {detalle && (
          <>
            <div className="detail-section">
              <h4>Partidas ({detalle.pedido.detalles.length})</h4>
              <div className="table-wrap">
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
              </div>
            </div>

            {detalle.historial?.length > 0 && (
              <div className="detail-section">
                <h4>Historial ({detalle.historial.length})</h4>
                <ul>
                  {detalle.historial.map((h) => (
                    <li key={h.historial_id} className="muted">
                      {h.fecha_hora} — {h.accion} ({h.usuario_nombre})
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </ModalDetalle>
    </section>
  );
}

export default function App() {
  const [usuario, setUsuario] = useState(null);
  const [verificando, setVerificando] = useState(true);
  const [sesionExpirada, setSesionExpirada] = useState(false);
  const [vista, setVista] = useState("recepcion");
  const [menuAbierto, setMenuAbierto] = useState(false);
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
    setMenuAbierto(false);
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

  function navegar(destino) {
    setVista(destino);
    setMenuAbierto(false);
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
        <div className="topbar-head">
          <div className="brand">Green Gold — Gestión de Pedidos</div>
          <button
            type="button"
            className="nav-toggle"
            aria-expanded={menuAbierto}
            aria-label="Abrir menú de navegación"
            onClick={() => setMenuAbierto((v) => !v)}
          >
            {menuAbierto ? "Cerrar menú" : "Menú"}
          </button>
        </div>

        <nav className={`nav ${menuAbierto ? "nav-abierta" : ""}`}>
          <button
            type="button"
            className={vista === "recepcion" ? "activo" : ""}
            onClick={() => navegar("recepcion")}
          >
            Recepción
          </button>
          <button
            type="button"
            className={vista === "mensajes" ? "activo" : ""}
            onClick={() => navegar("mensajes")}
          >
            Mensajes y Extracciones
          </button>
          <button
            type="button"
            className={vista === "pedidos" ? "activo" : ""}
            onClick={() => navegar("pedidos")}
          >
            Pedidos
          </button>
          <button
            type="button"
            className={vista === "clientes" ? "activo" : ""}
            onClick={() => navegar("clientes")}
          >
            Clientes
          </button>
          <button
            type="button"
            className={vista === "productos" ? "activo" : ""}
            onClick={() => navegar("productos")}
          >
            Productos
          </button>
          {(usuario.rol === "ADMINISTRADOR" ||
            usuario.rol === "OPERADOR_OPERACIONES") && (
            <button
              type="button"
              className={vista === "promotores" ? "activo" : ""}
              onClick={() => navegar("promotores")}
            >
              Promotores
            </button>
          )}
          {usuario.rol === "ADMINISTRADOR" && (
            <button
              type="button"
              className={vista === "usuarios" ? "activo" : ""}
              onClick={() => navegar("usuarios")}
            >
              Usuarios
            </button>
          )}
        </nav>

        <div className="user-bar">
          <span>
            {usuario.nombre} ({usuario.rol})
          </span>
          <button className="btn btn-sec btn-sm" type="button" onClick={cerrarSesion}>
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
