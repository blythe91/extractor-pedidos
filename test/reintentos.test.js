import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  calcularEsperaMs,
  ejecutarConReintentos,
  esErrorTemporal,
} from "../src/reintentos.js";
import { extraerPedido } from "../src/extract.js";

describe("Reintentos con espera exponencial y jitter", () => {
  it("1. error temporal en el primer intento y éxito en el segundo", async () => {
    const esperas = [];
    let intentos = 0;

    const resultado = await ejecutarConReintentos(
      async () => {
        intentos += 1;
        if (intentos === 1) {
          const err = new Error("Rate limit");
          err.status = 429;
          throw err;
        }
        return "ok";
      },
      {
        esperar: async (ms) => esperas.push(ms),
        randomFn: () => 0.5,
      }
    );

    assert.equal(resultado, "ok");
    assert.equal(intentos, 2);
    assert.deepEqual(esperas, [1150]);
  });

  it("2. dos errores temporales y éxito en el tercer intento con backoff exponencial", async () => {
    const esperas = [];
    let intentos = 0;

    const resultado = await ejecutarConReintentos(
      async () => {
        intentos += 1;
        if (intentos <= 2) {
          const err = new Error("Service unavailable");
          err.status = 503;
          throw err;
        }
        return "ok-3";
      },
      {
        esperar: async (ms) => esperas.push(ms),
        randomFn: () => 0,
      }
    );

    assert.equal(resultado, "ok-3");
    assert.equal(intentos, 3);
    assert.deepEqual(esperas, [1000, 2000]);
  });

  it("3. tres fallos temporales agotan los intentos y propagan el error original", async () => {
    const esperas = [];
    let intentos = 0;
    const errorOriginal = Object.assign(new Error("Timeout de red"), {
      code: "ETIMEDOUT",
    });

    await assert.rejects(
      () =>
        ejecutarConReintentos(
          async () => {
            intentos += 1;
            throw errorOriginal;
          },
          {
            esperar: async (ms) => esperas.push(ms),
            randomFn: () => 1,
          }
        ),
      (err) => err === errorOriginal
    );

    assert.equal(intentos, 3);
    assert.equal(esperas.length, 2);
    assert.ok(esperas[0] >= 1000 && esperas[0] <= 1300);
    assert.ok(esperas[1] >= 2000 && esperas[1] <= 2300);
  });

  it("4. respeta Retry-After del proveedor cuando es mayor a la espera calculada", () => {
    const err = new Error("Too many requests");
    err.status = 429;
    err.headers = new Headers({ "retry-after": "5" });

    const espera = calcularEsperaMs(1, err, { randomFn: () => 0 });
    assert.equal(espera, 5000);
  });

  it("5. detecta errores temporales anidados en cause y no reintenta permanentes", async () => {
    const conCausaTemporal = new Error("Fallo de conexión", {
      cause: Object.assign(new Error("Reset"), { code: "ECONNRESET" }),
    });
    assert.equal(esErrorTemporal(conCausaTemporal), true);

    const err401 = Object.assign(new Error("API key inválida"), { status: 401 });
    assert.equal(esErrorTemporal(err401), false);

    const errAbort = Object.assign(new Error("Cancelado"), { name: "AbortError" });
    assert.equal(esErrorTemporal(errAbort), false);

    let intentos = 0;
    await assert.rejects(
      () =>
        ejecutarConReintentos(
          async () => {
            intentos += 1;
            throw err401;
          },
          { esperar: async () => {} }
        ),
      (err) => err === err401
    );
    assert.equal(intentos, 1);
  });

  it("6. error de validación Zod o JSON en extraerPedido no provoca reintentos", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gg-reintentos-validacion-"));
    try {
      let llamadas = 0;
      const mock = {
        models: {
          async generateContent() {
            llamadas += 1;
            return { text: JSON.stringify({ promotor_codigo: "INVALIDO", pedidos: [] }) };
          },
        },
      };

      await assert.rejects(
        () =>
          extraerPedido("PRM-001\nAna Perez quiere 3 cajas de salchicha.", {
            fechaReferencia: "2026-12-19",
            directorioCache: dir,
            usarCache: true,
            clienteGemini: mock,
            esperar: async () => {},
          }),
        (err) => err.code === "VALIDACION_INVALIDA"
      );

      assert.equal(llamadas, 1, "Un error de validación no debe reintentarse");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
