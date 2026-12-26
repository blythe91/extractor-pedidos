import { useEffect, useId, useRef } from "react";

export function BadgeEstado({ texto, variante = "ok" }) {
  const clase =
    variante === "err"
      ? "badge badge-err"
      : variante === "warn"
        ? "badge badge-warn"
        : variante === "neutral"
          ? "badge badge-neutral"
          : "badge badge-ok";
  return <span className={clase}>{texto}</span>;
}

export function EstadoLista({
  cargando,
  vacio,
  error,
  textoCargando = "Cargando registros...",
  textoVacio = "No hay registros para mostrar.",
}) {
  if (error) {
    return (
      <div className="alert alert-err" role="alert">
        {error}
      </div>
    );
  }
  if (cargando) {
    return <p className="muted">{textoCargando}</p>;
  }
  if (vacio) {
    return <p className="muted">{textoVacio}</p>;
  }
  return null;
}

export function Paginacion({
  pagina,
  totalPaginas,
  total,
  cargando = false,
  onCambiarPagina,
}) {
  return (
    <div className="pagination">
      <span className="muted">
        Página {pagina} de {totalPaginas} ({total} registro{total === 1 ? "" : "s"})
      </span>
      <div className="row-actions">
        <button
          className="btn btn-sec"
          type="button"
          disabled={pagina <= 1 || cargando}
          onClick={() => onCambiarPagina(pagina - 1)}
        >
          Anterior
        </button>
        <button
          className="btn btn-sec"
          type="button"
          disabled={pagina >= totalPaginas || cargando}
          onClick={() => onCambiarPagina(pagina + 1)}
        >
          Siguiente
        </button>
      </div>
    </div>
  );
}

export function ModalBase({
  abierto,
  titulo,
  onCerrar,
  children,
  pie = null,
  ancho = "600px",
}) {
  const tituloId = useId();
  const dialogRef = useRef(null);
  const ultimoFocoRef = useRef(null);

  useEffect(() => {
    if (!abierto) return;
    ultimoFocoRef.current = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusTimer = setTimeout(() => {
      const foco = dialogRef.current?.querySelector(
        'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])'
      );
      if (foco) foco.focus();
      else dialogRef.current?.focus();
    }, 0);

    function manejarTeclado(e) {
      if (e.key === "Escape") {
        onCerrar();
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const enfocables = dialogRef.current.querySelectorAll(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (enfocables.length === 0) return;
        const primero = enfocables[0];
        const ultimo = enfocables[enfocables.length - 1];
        if (e.shiftKey && document.activeElement === primero) {
          e.preventDefault();
          ultimo.focus();
        } else if (!e.shiftKey && document.activeElement === ultimo) {
          e.preventDefault();
          primero.focus();
        }
      }
    }

    document.addEventListener("keydown", manejarTeclado);
    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener("keydown", manejarTeclado);
      document.body.style.overflow = prevOverflow;
      if (ultimoFocoRef.current && typeof ultimoFocoRef.current.focus === "function") {
        ultimoFocoRef.current.focus();
      }
    };
  }, [abierto, onCerrar]);

  if (!abierto) return null;

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCerrar();
      }}
    >
      <div
        ref={dialogRef}
        className="modal-card"
        style={{ maxWidth: ancho }}
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        tabIndex={-1}
      >
        <div className="modal-header">
          <h3 id={tituloId}>{titulo}</h3>
          <button
            type="button"
            className="btn-icon"
            aria-label="Cerrar ventana"
            onClick={onCerrar}
          >
            ×
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {pie && <div className="modal-footer">{pie}</div>}
      </div>
    </div>
  );
}

export function ModalConfirmacion({
  abierto,
  titulo,
  descripcion,
  detalleRegistro = null,
  textoConfirmar = "Confirmar",
  peligroso = true,
  procesando = false,
  onCancelar,
  onConfirmar,
}) {
  return (
    <ModalBase
      abierto={abierto}
      titulo={titulo}
      onCerrar={procesando ? () => {} : onCancelar}
      ancho="480px"
      pie={
        <div className="row-actions" style={{ justifyContent: "flex-end", width: "100%" }}>
          <button
            type="button"
            className="btn btn-sec"
            disabled={procesando}
            onClick={onCancelar}
          >
            Cancelar
          </button>
          <button
            type="button"
            className={peligroso ? "btn btn-danger" : "btn"}
            disabled={procesando}
            onClick={onConfirmar}
          >
            {procesando ? "Procesando..." : textoConfirmar}
          </button>
        </div>
      }
    >
      {detalleRegistro && (
        <p className="confirm-target">
          <strong>Registro:</strong> {detalleRegistro}
        </p>
      )}
      <p>{descripcion}</p>
    </ModalBase>
  );
}

export function ModalDetalle({
  abierto,
  titulo,
  onCerrar,
  secciones = [],
  acciones = null,
  children = null,
}) {
  return (
    <ModalBase
      abierto={abierto}
      titulo={titulo}
      onCerrar={onCerrar}
      ancho="680px"
      pie={
        <div className="modal-footer-split">
          <div className="row-actions">{acciones}</div>
          <button type="button" className="btn btn-sec" onClick={onCerrar}>
            Cerrar
          </button>
        </div>
      }
    >
      {secciones.map((sec, idx) => (
        <section key={idx} className="detail-section">
          {sec.titulo && <h4>{sec.titulo}</h4>}
          <dl className="detail-grid">
            {sec.campos.map((c, j) => (
              <div key={j} className="detail-item">
                <dt>{c.etiqueta}</dt>
                <dd>{c.valor ?? <span className="muted">—</span>}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      {children}
    </ModalBase>
  );
}
