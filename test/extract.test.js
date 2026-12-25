import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { extraerPedido } from "../src/extract.js";

function crearClienteMock(respuestas) {
  let llamadas = 0;
  return {
    get llamadas() {
      return llamadas;
    },
    models: {
      async generateContent() {
        const idx = Math.min(llamadas, respuestas.length - 1);
        llamadas += 1;
        const item = respuestas[idx];
        return { text: typeof item === "string" ? item : JSON.stringify(item) };
      },
    },
  };
}

describe("Integración de extraerPedido con Gemini simulado (sin API real)", () => {
  it("1. código de promotor inválido se rechaza antes de invocar Gemini con PROMOTOR_INVALIDO", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gg-extract-prm-"));
    try {
      const mock = crearClienteMock([]);
      await assert.rejects(
        () =>
          extraerPedido("Hola, necesito 3 cajas de salchicha.", {
            fechaReferencia: "2026-12-19",
            directorioCache: dir,
            usarCache: true,
            clienteGemini: mock,
          }),
        (err) => err.code === "PROMOTOR_INVALIDO"
      );
      assert.equal(mock.llamadas, 0, "No debe invocar a Gemini si el código es inválido");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("2. mensaje válido sin pedido produce MENSAJE_SIN_PEDIDO", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gg-extract-sin-"));
    try {
      const mock = crearClienteMock([{ promotor_codigo: "PRM-001", pedidos: [] }]);
      await assert.rejects(
        () =>
          extraerPedido("PRM-001\nBuenos dias, que productos tienen disponibles?", {
            fechaReferencia: "2026-12-19",
            directorioCache: dir,
            usarCache: true,
            clienteGemini: mock,
          }),
        (err) => err.code === "MENSAJE_SIN_PEDIDO"
      );
      assert.equal(mock.llamadas, 1);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("3. discrepancia entre código de promotor del mensaje y el devuelto por Gemini marca revisión y conserva el código original", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gg-extract-discrep-"));
    try {
      const mock = crearClienteMock([
        {
          promotor_codigo: "PRM-999",
          pedidos: [
            {
              cliente: "Ana Perez",
              fecha_entrega: "2026-12-23",
              hora_entrega: null,
              direccion: null,
              modalidad_entrega: null,
              metodo_pago: null,
              items: [
                {
                  producto: "salchicha tradicional",
                  sku: "GG-SAL-001",
                  cantidad: 3,
                  unidad: "cajas",
                  notas: null,
                },
              ],
              notas: null,
              ambiguedades: [],
              faltantes: [],
            },
          ],
        },
      ]);

      const resultado = await extraerPedido(
        "PRM-001\nAna Perez quiere 3 cajas de salchicha tradicional para el 23 de diciembre.",
        {
          fechaReferencia: "2026-12-19",
          directorioCache: dir,
          usarCache: true,
          clienteGemini: mock,
        }
      );

      assert.equal(resultado.promotor_codigo, "PRM-001");
      assert.equal(resultado.pedidos[0].requiere_revision, true);
      assert.ok(
        resultado.pedidos[0].ambiguedades.some((a) => a.includes("PRM-999") && a.includes("PRM-001"))
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("4. mensaje con dos pedidos independientes devuelve ambos pedidos separados", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gg-extract-multi-"));
    try {
      const mock = crearClienteMock([
        {
          promotor_codigo: "PRM-003",
          pedidos: [
            {
              cliente: "Miguel",
              fecha_entrega: "2026-12-20",
              hora_entrega: null,
              direccion: null,
              modalidad_entrega: null,
              metodo_pago: null,
              items: [
                {
                  producto: "jamon cocido",
                  sku: null,
                  cantidad: 3,
                  unidad: "kilogramos",
                  notas: null,
                },
              ],
              notas: "Primera entrega.",
              ambiguedades: [],
              faltantes: [],
            },
            {
              cliente: "Miguel",
              fecha_entrega: "2026-12-25",
              hora_entrega: null,
              direccion: null,
              modalidad_entrega: null,
              metodo_pago: null,
              items: [
                {
                  producto: "mortadela",
                  sku: "GG-MOR-001",
                  cantidad: 2,
                  unidad: "kilogramos",
                  notas: null,
                },
              ],
              notas: "Segunda entrega.",
              ambiguedades: [],
              faltantes: [],
            },
          ],
        },
      ]);

      const resultado = await extraerPedido(
        "PRM-003\nMiguel necesita 3 kilos de jamon cocido para mañana y 2 kilos de mortadela para el viernes.",
        {
          fechaReferencia: "2026-12-19",
          directorioCache: dir,
          usarCache: true,
          clienteGemini: mock,
        }
      );

      assert.equal(resultado.promotor_codigo, "PRM-003");
      assert.equal(resultado.pedidos.length, 2);
      assert.equal(resultado.pedidos[0].fecha_entrega, "2026-12-20");
      assert.equal(resultado.pedidos[0].items[0].producto, "jamon cocido");
      assert.equal(resultado.pedidos[0].requiere_revision, true);
      assert.equal(resultado.pedidos[1].fecha_entrega, "2026-12-25");
      assert.equal(resultado.pedidos[1].items[0].producto, "mortadela");
      assert.equal(resultado.pedidos[1].requiere_revision, false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("5. la caché evita una segunda llamada cuando se repite un mensaje válido ya procesado", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gg-extract-cache-"));
    try {
      const mock = crearClienteMock([
        {
          promotor_codigo: "PRM-001",
          pedidos: [
            {
              cliente: "Ana Perez",
              fecha_entrega: "2026-12-23",
              hora_entrega: null,
              direccion: null,
              modalidad_entrega: null,
              metodo_pago: null,
              items: [
                {
                  producto: "salchicha tradicional",
                  sku: null,
                  cantidad: 3,
                  unidad: "cajas",
                  notas: null,
                },
              ],
              notas: null,
              ambiguedades: [],
              faltantes: [],
            },
          ],
        },
      ]);
      const mensaje = "PRM-001\nAna Perez quiere 3 cajas de salchicha tradicional para el 23 de diciembre.";

      const primero = await extraerPedido(mensaje, {
        fechaReferencia: "2026-12-19",
        directorioCache: dir,
        usarCache: true,
        clienteGemini: mock,
      });
      const segundo = await extraerPedido(mensaje, {
        fechaReferencia: "2026-12-19",
        directorioCache: dir,
        usarCache: true,
        clienteGemini: mock,
      });

      assert.equal(mock.llamadas, 1);
      assert.deepEqual(segundo, primero);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("6. con promotorEsperado válido acepta mensaje sin PRM al inicio y atribuye esa identidad", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gg-extract-exp-ok-"));
    try {
      const mock = crearClienteMock([
        {
          promotor_codigo: "PRM-007",
          pedidos: [
            {
              cliente: "Ana Perez",
              fecha_entrega: "2026-12-23",
              hora_entrega: null,
              direccion: null,
              modalidad_entrega: null,
              metodo_pago: null,
              items: [
                {
                  producto: "salchicha tradicional",
                  sku: "GG-SAL-001",
                  cantidad: 3,
                  unidad: "cajas",
                  notas: null,
                },
              ],
              notas: null,
              ambiguedades: [],
              faltantes: [],
            },
          ],
        },
      ]);

      const resultado = await extraerPedido(
        "Ana Perez necesita 3 cajas de salchicha tradicional para el 23 de diciembre.",
        {
          fechaReferencia: "2026-12-19",
          promotorEsperado: "PRM-007",
          directorioCache: dir,
          usarCache: true,
          clienteGemini: mock,
        }
      );

      assert.equal(mock.llamadas, 1);
      assert.equal(resultado.promotor_codigo, "PRM-007");
      assert.equal(resultado.pedidos.length, 1);
      assert.equal(resultado.pedidos[0].requiere_revision, false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("7. con promotorEsperado inválido rechaza con PROMOTOR_INVALIDO antes de llamar a Gemini", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gg-extract-exp-inv-"));
    try {
      const mock = crearClienteMock([]);
      for (const valorInvalido of ["", "INVALIDO", "PRM-12", null]) {
        await assert.rejects(
          () =>
            extraerPedido("Ana Perez necesita 3 cajas de salchicha.", {
              fechaReferencia: "2026-12-19",
              promotorEsperado: valorInvalido,
              directorioCache: dir,
              usarCache: true,
              clienteGemini: mock,
            }),
          (err) => err.code === "PROMOTOR_INVALIDO"
        );
      }
      assert.equal(mock.llamadas, 0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("8. si el mensaje contiene un PRM diferente a promotorEsperado falla con PROMOTOR_DISCREPANTE sin llamar a Gemini", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gg-extract-exp-disc-"));
    try {
      const mock = crearClienteMock([]);
      for (const textoDiscrepante of [
        "PRM-002\nAna Perez necesita 3 cajas de salchicha.",
        "Hola, soy prm-002 y Ana Perez necesita 3 cajas de salchicha.",
      ]) {
        await assert.rejects(
          () =>
            extraerPedido(textoDiscrepante, {
              fechaReferencia: "2026-12-19",
              promotorEsperado: "PRM-001",
              directorioCache: dir,
              usarCache: true,
              clienteGemini: mock,
            }),
          (err) => err.code === "PROMOTOR_DISCREPANTE"
        );
      }
      assert.equal(mock.llamadas, 0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("9. con promotorEsperado coincidente en el texto procesa normalmente y no permite sustitución por Gemini", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gg-extract-exp-same-"));
    try {
      const mock = crearClienteMock([
        {
          promotor_codigo: "PRM-999",
          pedidos: [
            {
              cliente: "Ana Perez",
              fecha_entrega: "2026-12-23",
              hora_entrega: null,
              direccion: null,
              modalidad_entrega: null,
              metodo_pago: null,
              items: [
                {
                  producto: "salchicha tradicional",
                  sku: "GG-SAL-001",
                  cantidad: 3,
                  unidad: "cajas",
                  notas: null,
                },
              ],
              notas: null,
              ambiguedades: [],
              faltantes: [],
            },
          ],
        },
      ]);

      const resultado = await extraerPedido(
        "PRM-001\nAna Perez necesita 3 cajas de salchicha tradicional para el 23 de diciembre.",
        {
          fechaReferencia: "2026-12-19",
          promotorEsperado: "PRM-001",
          directorioCache: dir,
          usarCache: true,
          clienteGemini: mock,
        }
      );

      assert.equal(resultado.promotor_codigo, "PRM-001");
      assert.equal(resultado.pedidos[0].requiere_revision, true);
      assert.ok(
        resultado.pedidos[0].ambiguedades.some(
          (a) => a.includes("PRM-999") && a.includes("PRM-001")
        )
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("10. el mismo mensaje sin PRM con distinto promotorEsperado no comparte caché cruzado", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gg-extract-exp-cache-"));
    try {
      const mock = crearClienteMock([
        {
          promotor_codigo: "PRM-001",
          pedidos: [
            {
              cliente: "Ana Perez",
              fecha_entrega: "2026-12-23",
              hora_entrega: null,
              direccion: null,
              modalidad_entrega: null,
              metodo_pago: null,
              items: [
                {
                  producto: "salchicha tradicional",
                  sku: "GG-SAL-001",
                  cantidad: 3,
                  unidad: "cajas",
                  notas: null,
                },
              ],
              notas: null,
              ambiguedades: [],
              faltantes: [],
            },
          ],
        },
        {
          promotor_codigo: "PRM-002",
          pedidos: [
            {
              cliente: "Ana Perez",
              fecha_entrega: "2026-12-23",
              hora_entrega: null,
              direccion: null,
              modalidad_entrega: null,
              metodo_pago: null,
              items: [
                {
                  producto: "salchicha tradicional",
                  sku: "GG-SAL-001",
                  cantidad: 3,
                  unidad: "cajas",
                  notas: null,
                },
              ],
              notas: null,
              ambiguedades: [],
              faltantes: [],
            },
          ],
        },
      ]);

      const mensaje = "Ana Perez necesita 3 cajas de salchicha tradicional para el 23 de diciembre.";
      const res1 = await extraerPedido(mensaje, {
        fechaReferencia: "2026-12-19",
        promotorEsperado: "PRM-001",
        directorioCache: dir,
        usarCache: true,
        clienteGemini: mock,
      });
      const res2 = await extraerPedido(mensaje, {
        fechaReferencia: "2026-12-19",
        promotorEsperado: "PRM-002",
        directorioCache: dir,
        usarCache: true,
        clienteGemini: mock,
      });

      assert.equal(mock.llamadas, 2);
      assert.equal(res1.promotor_codigo, "PRM-001");
      assert.equal(res2.promotor_codigo, "PRM-002");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
