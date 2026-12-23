import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  escribirCache,
  generarClaveCache,
  leerCache,
  obtenerRutaCache,
} from "../src/cache.js";
import { extraerPedido } from "../src/extract.js";
import { validarRespuestaFinal } from "../src/validar.js";

const RESPUESTA_GEMINI_VALIDA = {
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
};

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
        if (item instanceof Error) {
          throw item;
        }
        return { text: typeof item === "string" ? item : JSON.stringify(item) };
      },
    },
  };
}

describe("Caché local e integración con extraerPedido", () => {
  it("1. primera llamada guarda en caché y segunda llamada idéntica no llama a Gemini", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gg-cache-"));
    try {
      const mock = crearClienteMock([RESPUESTA_GEMINI_VALIDA]);
      const mensaje = "PRM-001\nAna Perez quiere 3 cajas de salchicha tradicional para el 23 de diciembre.";

      const primero = await extraerPedido(mensaje, {
        fechaReferencia: "2026-12-19",
        directorioCache: dir,
        usarCache: true,
        clienteGemini: mock,
      });
      assert.equal(mock.llamadas, 1);

      const segundo = await extraerPedido(mensaje, {
        fechaReferencia: "2026-12-19",
        directorioCache: dir,
        usarCache: true,
        clienteGemini: mock,
      });
      assert.equal(mock.llamadas, 1, "La segunda llamada debe usar la caché");
      assert.deepEqual(segundo, primero);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("2. cambiar mensaje, referencia temporal, modelo o instrucción genera claves distintas", () => {
    const base = {
      modelo: "gemini-3.5-flash-lite",
      temperatura: 0,
      systemInstruction: "sistema v1",
      contents: "2026-12-19 | PRM-001 hola",
      responseJsonSchema: { type: "object" },
    };

    const kBase = generarClaveCache(base);
    const kMensaje = generarClaveCache({ ...base, contents: "2026-12-19 | PRM-001 otro" });
    const kFecha = generarClaveCache({ ...base, contents: "2026-12-20 | PRM-001 hola" });
    const kModelo = generarClaveCache({ ...base, modelo: "otro-modelo" });
    const kPrompt = generarClaveCache({ ...base, systemInstruction: "sistema v2" });

    const unicas = new Set([kBase, kMensaje, kFecha, kModelo, kPrompt]);
    assert.equal(unicas.size, 5);
  });

  it("3. archivo corrupto se ignora y se vuelve a consultar Gemini", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gg-cache-corrupto-"));
    try {
      const mock = crearClienteMock([RESPUESTA_GEMINI_VALIDA]);
      const mensaje = "PRM-001\nAna Perez quiere 3 cajas de salchicha tradicional.";

      // Primera llamada para obtener el archivo de caché
      await extraerPedido(mensaje, {
        fechaReferencia: "2026-12-19",
        directorioCache: dir,
        usarCache: true,
        clienteGemini: mock,
      });
      assert.equal(mock.llamadas, 1);

      // Corrompemos el archivo en caché
      const archivos = await import("node:fs/promises").then((fs) => fs.readdir(dir));
      await writeFile(join(dir, archivos[0]), "{ json corrupto !!!", "utf8");

      const recuperado = await extraerPedido(mensaje, {
        fechaReferencia: "2026-12-19",
        directorioCache: dir,
        usarCache: true,
        clienteGemini: mock,
      });
      assert.equal(mock.llamadas, 2, "Debe volver a llamar a Gemini si el archivo está corrupto");
      assert.equal(recuperado.promotor_codigo, "PRM-001");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("4. resultado almacenado inválido se ignora al leer caché", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gg-cache-invalido-"));
    try {
      const clave = generarClaveCache({
        modelo: "m",
        temperatura: 0,
        systemInstruction: "s",
        contents: "c",
        responseJsonSchema: {},
      });

      await escribirCache(clave, { promotor_codigo: "INVALIDO", pedidos: [] }, {
        directorio: dir,
        habilitada: true,
      });

      const leido = await leerCache(clave, {
        directorio: dir,
        habilitada: true,
        validar: validarRespuestaFinal,
      });
      assert.equal(leido, null);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("5. caché deshabilitada siempre consulta Gemini", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gg-cache-off-"));
    try {
      const mock = crearClienteMock([RESPUESTA_GEMINI_VALIDA, RESPUESTA_GEMINI_VALIDA]);
      const mensaje = "PRM-001\nAna Perez quiere 3 cajas de salchicha tradicional.";

      await extraerPedido(mensaje, {
        fechaReferencia: "2026-12-19",
        directorioCache: dir,
        usarCache: false,
        clienteGemini: mock,
      });
      await extraerPedido(mensaje, {
        fechaReferencia: "2026-12-19",
        directorioCache: dir,
        usarCache: false,
        clienteGemini: mock,
      });

      assert.equal(mock.llamadas, 2);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("6. escrituras simultáneas sobre la misma clave no dejan archivos corruptos", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gg-cache-concurrent-"));
    try {
      const clave = "clave-concurrente";
      const resultado = {
        ...RESPUESTA_GEMINI_VALIDA,
        pedidos: [{ ...RESPUESTA_GEMINI_VALIDA.pedidos[0], requiere_revision: true }],
      };

      await Promise.all(
        Array.from({ length: 10 }, () =>
          escribirCache(clave, resultado, { directorio: dir, habilitada: true })
        )
      );

      const leido = await leerCache(clave, {
        directorio: dir,
        habilitada: true,
        validar: validarRespuestaFinal,
      });
      assert.deepEqual(leido, resultado);

      const rutaFinal = obtenerRutaCache(clave, dir);
      assert.ok(rutaFinal.endsWith(`${clave}.json`));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("7. una respuesta inválida nunca queda almacenada en caché", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gg-cache-no-invalido-"));
    try {
      const mock = crearClienteMock(["{ no es json valido"]);
      const mensaje = "PRM-001\nAna Perez quiere 3 cajas de salchicha tradicional.";

      await assert.rejects(
        () =>
          extraerPedido(mensaje, {
            fechaReferencia: "2026-12-19",
            directorioCache: dir,
            usarCache: true,
            clienteGemini: mock,
          }),
        (err) => err.code === "JSON_INVALIDO"
      );

      const archivos = await import("node:fs/promises").then((fs) => fs.readdir(dir));
      assert.equal(archivos.length, 0, "No debe guardar respuestas inválidas en caché");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("8. mensaje sin pedido válido se guarda en caché, lanza MENSAJE_SIN_PEDIDO y no reconsulta Gemini", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gg-cache-sin-pedido-"));
    try {
      const respuestaSinPedido = {
        promotor_codigo: "PRM-001",
        pedidos: [],
      };
      const mock = crearClienteMock([respuestaSinPedido]);
      const mensaje = "PRM-001\nBuenos dias, mañana van a trabajar?";

      await assert.rejects(
        () =>
          extraerPedido(mensaje, {
            fechaReferencia: "2026-12-19",
            directorioCache: dir,
            usarCache: true,
            clienteGemini: mock,
          }),
        (err) => err.code === "MENSAJE_SIN_PEDIDO"
      );
      assert.equal(mock.llamadas, 1);

      const archivos = await import("node:fs/promises").then((fs) => fs.readdir(dir));
      assert.equal(archivos.length, 1, "Debe almacenar en caché la respuesta sin pedido válida");

      await assert.rejects(
        () =>
          extraerPedido(mensaje, {
            fechaReferencia: "2026-12-19",
            directorioCache: dir,
            usarCache: true,
            clienteGemini: mock,
          }),
        (err) => err.code === "MENSAJE_SIN_PEDIDO"
      );
      assert.equal(mock.llamadas, 1, "La segunda ejecución debe leer de caché sin llamar a Gemini");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("9. respuesta sin pedido con esquema inválido no se almacena en caché", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gg-cache-sin-pedido-inv-"));
    try {
      const mock = crearClienteMock([
        { promotor_codigo: "PRM-001", pedidos: [], campo_extra: true },
      ]);
      const mensaje = "PRM-001\nBuenos dias, consulta general.";

      await assert.rejects(
        () =>
          extraerPedido(mensaje, {
            fechaReferencia: "2026-12-19",
            directorioCache: dir,
            usarCache: true,
            clienteGemini: mock,
          }),
        (err) => err.code === "VALIDACION_INVALIDA"
      );

      const archivos = await import("node:fs/promises").then((fs) => fs.readdir(dir));
      assert.equal(archivos.length, 0, "No debe guardar respuestas inválidas en caché");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
