import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "node:test";

const raiz = process.cwd();
const leer = (rel) => readFileSync(resolve(raiz, rel), "utf8");

describe("S6.5 — Refactorización SPA: modales, acordeón, accesibilidad y responsive", () => {
  it("1. UiComunes define modales accesibles con role=dialog, aria-modal, Escape y control de foco", () => {
    const src = leer("apps/web/src/components/UiComunes.jsx");
    assert.ok(src.includes("export function ModalBase"));
    assert.ok(src.includes("export function ModalConfirmacion"));
    assert.ok(src.includes("export function ModalDetalle"));
    assert.ok(src.includes("export function Paginacion"));
    assert.ok(src.includes("export function EstadoLista"));
    assert.ok(src.includes('role="dialog"'));
    assert.ok(src.includes('aria-modal="true"'));
    assert.ok(src.includes('e.key === "Escape"'));
  });

  it("2. AdminModulos y App no usan window.confirm ni localStorage/sessionStorage", () => {
    const admin = leer("apps/web/src/components/AdminModulos.jsx");
    const app = leer("apps/web/src/App.jsx");
    for (const codigo of [admin, app]) {
      assert.equal(codigo.includes("window.confirm"), false);
      assert.equal(codigo.includes("localStorage"), false);
      assert.equal(codigo.includes("sessionStorage"), false);
    }
    assert.ok(admin.includes("<ModalBase"));
    assert.ok(admin.includes("<ModalDetalle"));
    assert.ok(admin.includes("<ModalConfirmacion"));
    assert.ok(admin.includes("<Paginacion"));
  });

  it("3. App implementa acordeón en MensajesVista, ModalDetalle en PedidosVista y menú móvil", () => {
    const app = leer("apps/web/src/App.jsx");
    assert.ok(app.includes("accordion-row"));
    assert.ok(app.includes("aria-expanded={abierto}"));
    assert.ok(app.includes("e.stopPropagation()"));
    assert.ok(app.includes("<ModalDetalle"));
    assert.ok(app.includes("nav-toggle"));
    assert.ok(app.includes("menuAbierto"));
  });

  it("4. styles.css incluye diseño responsive para tablet (<=768px), móvil (<=640px) y tablas/modales contenidos", () => {
    const css = leer("apps/web/src/styles.css");
    assert.ok(css.includes("@media (max-width: 768px)"));
    assert.ok(css.includes("@media (max-width: 640px)"));
    assert.ok(css.includes("overflow-x: hidden"));
    assert.ok(css.includes(".table-wrap"));
    assert.ok(css.includes(".modal-body"));
    assert.ok(css.includes("min-height: 40px"));
  });
});
