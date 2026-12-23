import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const RUTA_CASOS_DEFECTO = resolve(__dirname, "..", "data", "cases.json");

export const ESTADO_COMPARACION = Object.freeze({
  CORRECTO: "correcto",
  INCORRECTO: "incorrecto",
  NO_EVALUABLE: "no_evaluable",
  NO_RESUELTO: "no_resuelto",
});

const MESES_ES = Object.freeze({
  enero: 1,
  febrero: 2,
  marzo: 3,
  abril: 4,
  mayo: 5,
  junio: 6,
  julio: 7,
  agosto: 8,
  septiembre: 9,
  setiembre: 9,
  octubre: 10,
  noviembre: 11,
  diciembre: 12,
});

// Patrones semánticos locales para clasificar situaciones en ambigüedades y faltantes.
const REGLAS_SITUACIONES = [
  {
    clave: "sku_desconocido",
    probar: (texto) => /\bsku\b/.test(texto),
  },
  {
    clave: "cliente_no_identificado",
    probar: (texto) =>
      /\bcliente\b/.test(texto) &&
      /(no.*identific|falta|nombre|sin.*confirm|desconoc)/.test(texto) ||
      /^nombre del cliente\.?$/.test(texto),
  },
  {
    clave: "fecha_entrega_ausente",
    probar: (texto) =>
      /\bfecha\b/.test(texto) &&
      /(entrega|falta|pendiente|no.*sabe|sin.*fecha|ausente)/.test(texto),
  },
  {
    clave: "unidad_desconocida",
    probar: (texto) =>
      /\bunidad(?:es)?\b|\bpresentacion(?:es)?\b|\bbandejas?\b|\bbolsa grande\b/.test(
        texto
      ),
  },
  {
    clave: "cantidad_incierta",
    probar: (texto) =>
      (/\bcantidad(?:es)?\b/.test(texto) &&
        /(no.*confirm|contradict|ambig|duda|varias|entre|\bo\b|\bu\b|\by\b)/.test(
          texto
        )) ||
      /no ha confirmado.*(kilo|kilogramo|caja|paquete|unidad|pieza)/.test(
        texto
      ) ||
      /no esta confirmado.*cantidad/.test(texto),
  },
  {
    clave: "producto_ambiguo",
    probar: (texto) =>
      /\bproducto\b/.test(texto) &&
      /(identific|ambig|rojo|siempre|no.*claro|vago|desconoc)/.test(texto),
  },
];

// Carga los casos de prueba desde un archivo JSON local.
export function cargarCasosPrueba(rutaArchivo = RUTA_CASOS_DEFECTO) {
  const contenido = readFileSync(rutaArchivo, "utf8");
  return JSON.parse(contenido);
}

// Normaliza texto eliminando tildes, pasando a minúsculas y colapsando espacios.
export function normalizarTexto(valor) {
  if (valor === null || valor === undefined) {
    return null;
  }

  const texto = String(valor)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");

  return texto.length > 0 ? texto : null;
}

function esFechaCalendarioValida(year, month, day) {
  const iso = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const fecha = new Date(`${iso}T00:00:00.000Z`);
  return (
    !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === iso
  );
}

function sumarDiasIso(fechaIso, dias) {
  const [y, m, d] = fechaIso.split("-").map(Number);
  const fecha = new Date(Date.UTC(y, m - 1, d + dias));
  return fecha.toISOString().slice(0, 10);
}

// Normaliza distintas representaciones de fecha al formato ISO YYYY-MM-DD.
export function normalizarFecha(valor, fechaReferencia = "2026-12-19") {
  if (valor === null || valor === undefined) {
    return null;
  }

  if (typeof valor !== "string") {
    return null;
  }

  const limpia = normalizarTexto(valor);
  if (!limpia) {
    return null;
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(limpia)) {
    const [y, m, d] = limpia.split("-").map(Number);
    return esFechaCalendarioValida(y, m, d) ? limpia : null;
  }

  const matchDmy = limpia.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (matchDmy) {
    const day = Number(matchDmy[1]);
    const month = Number(matchDmy[2]);
    const year = Number(matchDmy[3]);
    if (!esFechaCalendarioValida(year, month, day)) {
      return null;
    }
    return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  const matchTexto = limpia.match(
    /^(\d{1,2}) de ([a-z]+)(?: de (\d{4}))?$/
  );
  if (matchTexto) {
    const day = Number(matchTexto[1]);
    const month = MESES_ES[matchTexto[2]];
    const yearRef = Number(fechaReferencia.slice(0, 4));
    const year = matchTexto[3] ? Number(matchTexto[3]) : yearRef;
    if (!month || !esFechaCalendarioValida(year, month, day)) {
      return null;
    }
    return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  if (limpia === "hoy") {
    return fechaReferencia;
  }
  if (limpia === "manana") {
    return sumarDiasIso(fechaReferencia, 1);
  }
  if (limpia === "pasado manana") {
    return sumarDiasIso(fechaReferencia, 2);
  }

  return null;
}

function crearResultadoCampo(estado, esperado, obtenido, detalle = null) {
  return {
    estado,
    esperado: esperado ?? null,
    obtenido: obtenido ?? null,
    detalle,
  };
}

// Compara cliente ignorando mayúsculas, tildes y espacios sobrantes (sin abreviaciones).
export function compararCliente(esperado, obtenido) {
  if (esperado === null) {
    return obtenido === null
      ? crearResultadoCampo(ESTADO_COMPARACION.CORRECTO, null, null)
      : crearResultadoCampo(
          ESTADO_COMPARACION.INCORRECTO,
          null,
          obtenido,
          "Se esperaba cliente null, pero se obtuvo un valor."
        );
  }

  if (obtenido === null || obtenido === undefined) {
    return crearResultadoCampo(
      ESTADO_COMPARACION.INCORRECTO,
      esperado,
      null,
      "Falta el nombre del cliente."
    );
  }

  const coincide = normalizarTexto(esperado) === normalizarTexto(obtenido);
  return crearResultadoCampo(
    coincide ? ESTADO_COMPARACION.CORRECTO : ESTADO_COMPARACION.INCORRECTO,
    esperado,
    obtenido,
    coincide ? null : "El nombre del cliente no coincide exactamente."
  );
}

// Compara nombre de producto con la misma normalización que cliente (sin equivalencias).
export function compararProducto(esperado, obtenido) {
  if (esperado === null) {
    return obtenido === null
      ? crearResultadoCampo(ESTADO_COMPARACION.CORRECTO, null, null)
      : crearResultadoCampo(
          ESTADO_COMPARACION.INCORRECTO,
          null,
          obtenido,
          "Se esperaba producto null, pero se obtuvo un valor."
        );
  }

  if (obtenido === null || obtenido === undefined) {
    return crearResultadoCampo(
      ESTADO_COMPARACION.INCORRECTO,
      esperado,
      null,
      "Falta el nombre del producto."
    );
  }

  const coincide = normalizarTexto(esperado) === normalizarTexto(obtenido);
  return crearResultadoCampo(
    coincide ? ESTADO_COMPARACION.CORRECTO : ESTADO_COMPARACION.INCORRECTO,
    esperado,
    obtenido,
    coincide ? null : "El nombre del producto no coincide."
  );
}

// Compara fechas normalizadas a ISO YYYY-MM-DD (sin tolerancia de días).
export function compararFecha(
  esperado,
  obtenido,
  fechaReferencia = "2026-12-19"
) {
  if (esperado === null) {
    return obtenido === null
      ? crearResultadoCampo(ESTADO_COMPARACION.CORRECTO, null, null)
      : crearResultadoCampo(
          ESTADO_COMPARACION.INCORRECTO,
          null,
          obtenido,
          "Se esperaba fecha_entrega null, pero se obtuvo un valor."
        );
  }

  const espNorm = normalizarFecha(esperado, fechaReferencia);
  const obtNorm = normalizarFecha(obtenido, fechaReferencia);

  if (obtNorm === null) {
    return crearResultadoCampo(
      ESTADO_COMPARACION.INCORRECTO,
      esperado,
      obtenido ?? null,
      "La fecha obtenida falta o no tiene un formato válido."
    );
  }

  const coincide = espNorm === obtNorm;
  return crearResultadoCampo(
    coincide ? ESTADO_COMPARACION.CORRECTO : ESTADO_COMPARACION.INCORRECTO,
    espNorm,
    obtNorm,
    coincide ? null : "La fecha de entrega no coincide."
  );
}

// Compara cantidades numéricas con tolerancia del 5% (mínimo 0.01).
export function compararCantidad(esperado, obtenido) {
  if (esperado === null) {
    return obtenido === null
      ? crearResultadoCampo(ESTADO_COMPARACION.CORRECTO, null, null)
      : crearResultadoCampo(
          ESTADO_COMPARACION.INCORRECTO,
          null,
          obtenido,
          "Se esperaba cantidad null; no se acepta un valor numérico inventado."
        );
  }

  if (typeof obtenido !== "number" || Number.isNaN(obtenido)) {
    return crearResultadoCampo(
      ESTADO_COMPARACION.INCORRECTO,
      esperado,
      obtenido ?? null,
      "Se esperaba una cantidad numérica."
    );
  }

  const tolerancia = Math.max(0.01, Math.abs(esperado) * 0.05);
  const diferencia = Math.abs(obtenido - esperado);
  const coincide = diferencia <= tolerancia;

  return crearResultadoCampo(
    coincide ? ESTADO_COMPARACION.CORRECTO : ESTADO_COMPARACION.INCORRECTO,
    esperado,
    obtenido,
    coincide
      ? null
      : `Diferencia (${diferencia.toFixed(4)}) supera la tolerancia (${tolerancia.toFixed(4)}).`
  );
}

// Compara unidades comerciales sin conversiones ni equivalencias.
export function compararUnidad(esperado, obtenido) {
  if (esperado === null) {
    return obtenido === null
      ? crearResultadoCampo(ESTADO_COMPARACION.CORRECTO, null, null)
      : crearResultadoCampo(
          ESTADO_COMPARACION.INCORRECTO,
          null,
          obtenido,
          "Se esperaba unidad null, pero se obtuvo un valor."
        );
  }

  if (obtenido === null || obtenido === undefined) {
    return crearResultadoCampo(
      ESTADO_COMPARACION.INCORRECTO,
      esperado,
      null,
      "Falta la unidad comercial."
    );
  }

  const coincide = normalizarTexto(esperado) === normalizarTexto(obtenido);
  return crearResultadoCampo(
    coincide ? ESTADO_COMPARACION.CORRECTO : ESTADO_COMPARACION.INCORRECTO,
    esperado,
    obtenido,
    coincide ? null : "La unidad comercial no coincide."
  );
}

// Compara SKU verificando presencia obligatoria de la propiedad.
export function compararSku(esperado, obtenido, tienePropiedadSku = true) {
  if (!tienePropiedadSku) {
    return crearResultadoCampo(
      ESTADO_COMPARACION.INCORRECTO,
      esperado,
      undefined,
      "El producto no incluye la propiedad obligatoria sku."
    );
  }

  if (esperado === null) {
    return obtenido === null
      ? crearResultadoCampo(ESTADO_COMPARACION.CORRECTO, null, null)
      : crearResultadoCampo(
          ESTADO_COMPARACION.INCORRECTO,
          null,
          obtenido,
          "Se esperaba sku null; no debe inventarse ni deducirse."
        );
  }

  if (obtenido === null || obtenido === undefined) {
    return crearResultadoCampo(
      ESTADO_COMPARACION.INCORRECTO,
      esperado,
      null,
      "Falta el código SKU esperado."
    );
  }

  const coincide = normalizarTexto(esperado) === normalizarTexto(obtenido);
  return crearResultadoCampo(
    coincide ? ESTADO_COMPARACION.CORRECTO : ESTADO_COMPARACION.INCORRECTO,
    esperado,
    obtenido,
    coincide ? null : "El código SKU no coincide con el esperado."
  );
}

// Compara un campo de texto opcional; rechaza valores inventados si se esperaba null.
export function compararCampoOpcional(esperado, obtenido) {
  if (esperado === null) {
    return obtenido === null
      ? crearResultadoCampo(ESTADO_COMPARACION.CORRECTO, null, null)
      : crearResultadoCampo(
          ESTADO_COMPARACION.INCORRECTO,
          null,
          obtenido,
          "Se esperaba null; se obtuvo información no solicitada."
        );
  }

  if (obtenido === null || obtenido === undefined) {
    return crearResultadoCampo(
      ESTADO_COMPARACION.INCORRECTO,
      esperado,
      null,
      "Falta el valor esperado en campo opcional."
    );
  }

  const coincide = normalizarTexto(esperado) === normalizarTexto(obtenido);
  return crearResultadoCampo(
    coincide ? ESTADO_COMPARACION.CORRECTO : ESTADO_COMPARACION.INCORRECTO,
    esperado,
    obtenido,
    coincide ? null : "El valor del campo opcional no coincide."
  );
}

// Clasifica una descripción textual en una situación canónica conocida, o null si no es resoluble.
export function clasificarSituacionTexto(texto) {
  const norm = normalizarTexto(texto);
  if (!norm) {
    return null;
  }

  for (const regla of REGLAS_SITUACIONES) {
    if (regla.probar(norm)) {
      return regla.clave;
    }
  }

  return null;
}

// Compara listas de ambigüedades o faltantes mediante situaciones semánticas locales.
export function compararListaSituaciones(esperada = [], obtenida = []) {
  const listaEsp = Array.isArray(esperada) ? esperada : [];
  const listaObt = Array.isArray(obtenida) ? obtenida : [];

  if (listaEsp.length === 0 && listaObt.length === 0) {
    return crearResultadoCampo(ESTADO_COMPARACION.CORRECTO, listaEsp, listaObt);
  }

  if (listaEsp.length === 0 && listaObt.length > 0) {
    return crearResultadoCampo(
      ESTADO_COMPARACION.INCORRECTO,
      listaEsp,
      listaObt,
      "Se reportaron situaciones no esperadas."
    );
  }

  if (listaEsp.length > 0 && listaObt.length === 0) {
    return crearResultadoCampo(
      ESTADO_COMPARACION.INCORRECTO,
      listaEsp,
      listaObt,
      "No se detectaron las situaciones esperadas."
    );
  }

  const espSituaciones = listaEsp.map(clasificarSituacionTexto);
  const obtSituaciones = listaObt.map(clasificarSituacionTexto);

  if (espSituaciones.includes(null) || obtSituaciones.includes(null)) {
    // Si son literalmente equivalentes tras normalizar, se consideran correctas.
    const espNorm = listaEsp.map(normalizarTexto).sort();
    const obtNorm = listaObt.map(normalizarTexto).sort();
    if (
      espNorm.length === obtNorm.length &&
      espNorm.every((v, idx) => v === obtNorm[idx])
    ) {
      return crearResultadoCampo(ESTADO_COMPARACION.CORRECTO, listaEsp, listaObt);
    }

    return crearResultadoCampo(
      ESTADO_COMPARACION.NO_RESUELTO,
      listaEsp,
      listaObt,
      "No es posible determinar con seguridad si las descripciones representan la misma situación."
    );
  }

  const setEsp = new Set(espSituaciones);
  const setObt = new Set(obtSituaciones);
  const coincide =
    setEsp.size === setObt.size && [...setEsp].every((s) => setObt.has(s));

  return crearResultadoCampo(
    coincide ? ESTADO_COMPARACION.CORRECTO : ESTADO_COMPARACION.INCORRECTO,
    listaEsp,
    listaObt,
    coincide
      ? null
      : `Situaciones esperadas [${[...setEsp].join(", ")}], obtenidas [${[...setObt].join(", ")}].`
  );
}

// Compara un producto individual esperado frente al obtenido.
export function compararItem(itemEsperado, itemObtenido) {
  if (!itemObtenido || typeof itemObtenido !== "object") {
    return {
      campos: {
        producto: crearResultadoCampo(
          ESTADO_COMPARACION.INCORRECTO,
          itemEsperado.producto,
          null,
          "Ítem faltante en el resultado obtenido."
        ),
        sku: crearResultadoCampo(
          ESTADO_COMPARACION.INCORRECTO,
          itemEsperado.sku,
          null,
          "Ítem faltante en el resultado obtenido."
        ),
        cantidad: crearResultadoCampo(
          ESTADO_COMPARACION.INCORRECTO,
          itemEsperado.cantidad,
          null,
          "Ítem faltante en el resultado obtenido."
        ),
        unidad: crearResultadoCampo(
          ESTADO_COMPARACION.INCORRECTO,
          itemEsperado.unidad,
          null,
          "Ítem faltante en el resultado obtenido."
        ),
        notas:
          itemEsperado.notas === null
            ? crearResultadoCampo(ESTADO_COMPARACION.NO_EVALUABLE, null, null)
            : crearResultadoCampo(
                ESTADO_COMPARACION.INCORRECTO,
                itemEsperado.notas,
                null,
                "Ítem faltante en el resultado obtenido."
              ),
      },
      es_correcto: false,
    };
  }

  const tienePropSku = Object.hasOwn(itemObtenido, "sku");
  const notasRes =
    itemEsperado.notas === null && itemObtenido.notas === null
      ? crearResultadoCampo(ESTADO_COMPARACION.NO_EVALUABLE, null, null)
      : compararCampoOpcional(itemEsperado.notas, itemObtenido.notas ?? null);

  const campos = {
    producto: compararProducto(itemEsperado.producto, itemObtenido.producto),
    sku: compararSku(itemEsperado.sku, itemObtenido.sku, tienePropSku),
    cantidad: compararCantidad(itemEsperado.cantidad, itemObtenido.cantidad),
    unidad: compararUnidad(itemEsperado.unidad, itemObtenido.unidad),
    notas: notasRes,
  };

  const es_correcto = Object.values(campos).every(
    (c) =>
      c.estado === ESTADO_COMPARACION.CORRECTO ||
      c.estado === ESTADO_COMPARACION.NO_EVALUABLE
  );

  return { campos, es_correcto };
}

function evaluarCampoOpcionalPedido(esperado, obtenido) {
  if (esperado === null && (obtenido === null || obtenido === undefined)) {
    return crearResultadoCampo(ESTADO_COMPARACION.NO_EVALUABLE, null, null);
  }
  return compararCampoOpcional(esperado, obtenido ?? null);
}

// Compara un pedido completo esperado contra uno obtenido.
export function compararPedido(
  pedidoEsperado,
  pedidoObtenido,
  { fechaReferencia = "2026-12-19" } = {}
) {
  const camposPedido = {
    cliente: compararCliente(pedidoEsperado.cliente, pedidoObtenido?.cliente),
    fecha_entrega: compararFecha(
      pedidoEsperado.fecha_entrega,
      pedidoObtenido?.fecha_entrega,
      fechaReferencia
    ),
    hora_entrega: evaluarCampoOpcionalPedido(
      pedidoEsperado.hora_entrega,
      pedidoObtenido?.hora_entrega
    ),
    direccion: evaluarCampoOpcionalPedido(
      pedidoEsperado.direccion,
      pedidoObtenido?.direccion
    ),
    modalidad_entrega: evaluarCampoOpcionalPedido(
      pedidoEsperado.modalidad_entrega,
      pedidoObtenido?.modalidad_entrega
    ),
    metodo_pago: evaluarCampoOpcionalPedido(
      pedidoEsperado.metodo_pago,
      pedidoObtenido?.metodo_pago
    ),
    notas: evaluarCampoOpcionalPedido(
      pedidoEsperado.notas,
      pedidoObtenido?.notas
    ),
    ambiguedades: compararListaSituaciones(
      pedidoEsperado.ambiguedades,
      pedidoObtenido?.ambiguedades
    ),
    faltantes: compararListaSituaciones(
      pedidoEsperado.faltantes,
      pedidoObtenido?.faltantes
    ),
    requiere_revision:
      typeof pedidoObtenido?.requiere_revision === "boolean" &&
      pedidoEsperado.requiere_revision === pedidoObtenido.requiere_revision
        ? crearResultadoCampo(
            ESTADO_COMPARACION.CORRECTO,
            pedidoEsperado.requiere_revision,
            pedidoObtenido.requiere_revision
          )
        : crearResultadoCampo(
            ESTADO_COMPARACION.INCORRECTO,
            pedidoEsperado.requiere_revision,
            pedidoObtenido?.requiere_revision ?? null,
            "requiere_revision no coincide."
          ),
  };

  const itemsEsperados = Array.isArray(pedidoEsperado.items)
    ? pedidoEsperado.items
    : [];
  const itemsObtenidos = Array.isArray(pedidoObtenido?.items)
    ? pedidoObtenido.items
    : [];

  const maxItems = Math.max(itemsEsperados.length, itemsObtenidos.length);
  const itemsComparados = [];

  for (let i = 0; i < maxItems; i++) {
    const itemEsp = itemsEsperados[i];
    const itemObt = itemsObtenidos[i];

    if (itemEsp) {
      itemsComparados.push(compararItem(itemEsp, itemObt));
    } else {
      itemsComparados.push({
        campos: {
          producto: crearResultadoCampo(
            ESTADO_COMPARACION.INCORRECTO,
            null,
            itemObt?.producto ?? null,
            "Se extrajo un producto adicional no esperado."
          ),
          sku: crearResultadoCampo(
            ESTADO_COMPARACION.INCORRECTO,
            null,
            itemObt?.sku ?? null,
            "Se extrajo un producto adicional no esperado."
          ),
          cantidad: crearResultadoCampo(
            ESTADO_COMPARACION.INCORRECTO,
            null,
            itemObt?.cantidad ?? null,
            "Se extrajo un producto adicional no esperado."
          ),
          unidad: crearResultadoCampo(
            ESTADO_COMPARACION.INCORRECTO,
            null,
            itemObt?.unidad ?? null,
            "Se extrajo un producto adicional no esperado."
          ),
          notas: crearResultadoCampo(ESTADO_COMPARACION.NO_EVALUABLE, null, null),
        },
        es_correcto: false,
      });
    }
  }

  let camposEvaluables = 0;
  let camposCorrectos = 0;
  let camposIncorrectos = 0;
  let camposNoResueltos = 0;
  let camposNoEvaluables = 0;

  const contabilizar = (res) => {
    if (res.estado === ESTADO_COMPARACION.NO_EVALUABLE) {
      camposNoEvaluables += 1;
      return;
    }
    camposEvaluables += 1;
    if (res.estado === ESTADO_COMPARACION.CORRECTO) {
      camposCorrectos += 1;
    } else if (res.estado === ESTADO_COMPARACION.NO_RESUELTO) {
      camposNoResueltos += 1;
    } else {
      camposIncorrectos += 1;
    }
  };

  for (const res of Object.values(camposPedido)) {
    contabilizar(res);
  }
  for (const itemComp of itemsComparados) {
    for (const res of Object.values(itemComp.campos)) {
      contabilizar(res);
    }
  }

  const pedidoCompletamenteCorrecto =
    camposEvaluables > 0 &&
    camposIncorrectos === 0 &&
    camposNoResueltos === 0 &&
    itemsEsperados.length === itemsObtenidos.length;

  return {
    campos: camposPedido,
    items: itemsComparados,
    resumen: {
      campos_evaluables: camposEvaluables,
      campos_correctos: camposCorrectos,
      campos_incorrectos: camposIncorrectos,
      campos_no_resueltos: camposNoResueltos,
      campos_no_evaluables: camposNoEvaluables,
      pedido_completamente_correcto: pedidoCompletamenteCorrecto,
    },
  };
}

// Construye la evaluación de un pedido adicional devuelto por Gemini que no era esperado.
function crearEvaluacionPedidoAdicional(pedidoObtenido) {
  const detalle = "Se extrajo un pedido adicional no esperado.";
  const evaluarOpcionalAdicional = (valor) =>
    valor === null || valor === undefined
      ? crearResultadoCampo(ESTADO_COMPARACION.NO_EVALUABLE, null, null)
      : crearResultadoCampo(ESTADO_COMPARACION.INCORRECTO, null, valor, detalle);

  const evaluarListaAdicional = (lista) =>
    Array.isArray(lista) && lista.length > 0
      ? crearResultadoCampo(ESTADO_COMPARACION.INCORRECTO, [], lista, detalle)
      : crearResultadoCampo(ESTADO_COMPARACION.NO_EVALUABLE, [], []);

  const camposPedido = {
    cliente: crearResultadoCampo(
      ESTADO_COMPARACION.INCORRECTO,
      null,
      pedidoObtenido?.cliente ?? null,
      detalle
    ),
    fecha_entrega: crearResultadoCampo(
      ESTADO_COMPARACION.INCORRECTO,
      null,
      pedidoObtenido?.fecha_entrega ?? null,
      detalle
    ),
    hora_entrega: evaluarOpcionalAdicional(pedidoObtenido?.hora_entrega),
    direccion: evaluarOpcionalAdicional(pedidoObtenido?.direccion),
    modalidad_entrega: evaluarOpcionalAdicional(
      pedidoObtenido?.modalidad_entrega
    ),
    metodo_pago: evaluarOpcionalAdicional(pedidoObtenido?.metodo_pago),
    notas: evaluarOpcionalAdicional(pedidoObtenido?.notas),
    ambiguedades: evaluarListaAdicional(pedidoObtenido?.ambiguedades),
    faltantes: evaluarListaAdicional(pedidoObtenido?.faltantes),
    requiere_revision: crearResultadoCampo(
      ESTADO_COMPARACION.INCORRECTO,
      null,
      pedidoObtenido?.requiere_revision ?? null,
      detalle
    ),
  };

  const itemsObtenidos = Array.isArray(pedidoObtenido?.items)
    ? pedidoObtenido.items
    : [];
  const itemsComparados = itemsObtenidos.map((itemObt) => ({
    campos: {
      producto: crearResultadoCampo(
        ESTADO_COMPARACION.INCORRECTO,
        null,
        itemObt?.producto ?? null,
        detalle
      ),
      sku: crearResultadoCampo(
        ESTADO_COMPARACION.INCORRECTO,
        null,
        itemObt?.sku ?? null,
        detalle
      ),
      cantidad: crearResultadoCampo(
        ESTADO_COMPARACION.INCORRECTO,
        null,
        itemObt?.cantidad ?? null,
        detalle
      ),
      unidad: crearResultadoCampo(
        ESTADO_COMPARACION.INCORRECTO,
        null,
        itemObt?.unidad ?? null,
        detalle
      ),
      notas: evaluarOpcionalAdicional(itemObt?.notas),
    },
    es_correcto: false,
  }));

  let camposEvaluables = 0;
  let camposIncorrectos = 0;
  let camposNoEvaluables = 0;

  const contabilizar = (res) => {
    if (res.estado === ESTADO_COMPARACION.NO_EVALUABLE) {
      camposNoEvaluables += 1;
      return;
    }
    camposEvaluables += 1;
    camposIncorrectos += 1;
  };

  for (const res of Object.values(camposPedido)) {
    contabilizar(res);
  }
  for (const itemComp of itemsComparados) {
    for (const res of Object.values(itemComp.campos)) {
      contabilizar(res);
    }
  }

  return {
    adicional_no_esperado: true,
    campos: camposPedido,
    items: itemsComparados,
    resumen: {
      campos_evaluables: camposEvaluables,
      campos_correctos: 0,
      campos_incorrectos: camposIncorrectos,
      campos_no_resueltos: 0,
      campos_no_evaluables: camposNoEvaluables,
      pedido_completamente_correcto: false,
      pedido_adicional_no_esperado: true,
    },
  };
}

// Evalúa un caso completo (promotor_codigo + pedidos múltiples o caso sin pedidos).
export function evaluarCaso(
  caso,
  resultadoObtenido,
  { fechaReferencia = "2026-12-19" } = {}
) {
  const esperado = caso.esperado;
  const pedidosEsperados = Array.isArray(esperado.pedidos) ? esperado.pedidos : [];
  const pedidosObtenidos = Array.isArray(resultadoObtenido?.pedidos)
    ? resultadoObtenido.pedidos
    : [];

  const promotorRes =
    esperado.promotor_codigo === resultadoObtenido?.promotor_codigo
      ? crearResultadoCampo(
          ESTADO_COMPARACION.CORRECTO,
          esperado.promotor_codigo,
          resultadoObtenido?.promotor_codigo
        )
      : crearResultadoCampo(
          ESTADO_COMPARACION.INCORRECTO,
          esperado.promotor_codigo,
          resultadoObtenido?.promotor_codigo ?? null,
          "El código de promotor no coincide."
        );

  const cantidadPedidosCoincide =
    pedidosEsperados.length === pedidosObtenidos.length;

  const cantidadPedidosRes = cantidadPedidosCoincide
    ? crearResultadoCampo(
        ESTADO_COMPARACION.CORRECTO,
        pedidosEsperados.length,
        pedidosObtenidos.length
      )
    : crearResultadoCampo(
        ESTADO_COMPARACION.INCORRECTO,
        pedidosEsperados.length,
        pedidosObtenidos.length,
        `Se esperaban ${pedidosEsperados.length} pedido(s), pero se obtuvieron ${pedidosObtenidos.length}.`
      );

  const maxPedidos = Math.max(pedidosEsperados.length, pedidosObtenidos.length);
  const pedidosEvaluados = [];
  for (let i = 0; i < maxPedidos; i++) {
    if (i < pedidosEsperados.length) {
      pedidosEvaluados.push(
        compararPedido(pedidosEsperados[i], pedidosObtenidos[i], {
          fechaReferencia,
        })
      );
    } else {
      pedidosEvaluados.push(
        crearEvaluacionPedidoAdicional(pedidosObtenidos[i])
      );
    }
  }

  return {
    caso_id: caso.id,
    descripcion: caso.descripcion,
    promotor_codigo: promotorRes,
    cantidad_pedidos: cantidadPedidosRes,
    pedidos: pedidosEvaluados,
  };
}

// Evalúa un conjunto de casos y genera el informe estructurado de métricas.
export function evaluarResultados(
  datosCasos,
  resultadosPorCasoId = {},
  { modo = "sin_ejecucion_real", fechaEjecucion = null } = {}
) {
  const fechaReferencia = datosCasos.fecha_referencia ?? "2026-12-19";
  const casos = Array.isArray(datosCasos.casos) ? datosCasos.casos : [];
  const totalPedidosEsperados = casos.reduce(
    (acc, c) => acc + (c.esperado?.pedidos?.length ?? 0),
    0
  );

  const precisionPorCampo = {};
  const registrarCampo = (nombre, res) => {
    if (!precisionPorCampo[nombre]) {
      precisionPorCampo[nombre] = {
        correctos: 0,
        incorrectos: 0,
        no_resueltos: 0,
        no_evaluables: 0,
        evaluables: 0,
        precision: null,
      };
    }

    const bucket = precisionPorCampo[nombre];
    if (res.estado === ESTADO_COMPARACION.NO_EVALUABLE) {
      bucket.no_evaluables += 1;
      return;
    }

    bucket.evaluables += 1;
    if (res.estado === ESTADO_COMPARACION.CORRECTO) {
      bucket.correctos += 1;
    } else if (res.estado === ESTADO_COMPARACION.NO_RESUELTO) {
      bucket.no_resueltos += 1;
    } else {
      bucket.incorrectos += 1;
    }
  };

  let camposEvaluablesGlobal = 0;
  let camposCorrectosGlobal = 0;
  let pedidosEvaluadosTotal = 0;
  let pedidosCompletamenteCorrectos = 0;
  const erroresEncontrados = [];
  const comparacionesNoResueltas = [];
  const detallesPorCaso = [];

  for (const caso of casos) {
    const obtenido = resultadosPorCasoId[caso.id];
    if (!obtenido) {
      continue;
    }

    const evalCaso = evaluarCaso(caso, obtenido, { fechaReferencia });
    detallesPorCaso.push(evalCaso);

    registrarCampo("promotor_codigo", evalCaso.promotor_codigo);
    registrarCampo("cantidad_pedidos", evalCaso.cantidad_pedidos);

    for (const r of [evalCaso.promotor_codigo, evalCaso.cantidad_pedidos]) {
      if (r.estado !== ESTADO_COMPARACION.NO_EVALUABLE) {
        camposEvaluablesGlobal += 1;
        if (r.estado === ESTADO_COMPARACION.CORRECTO) {
          camposCorrectosGlobal += 1;
        } else {
          erroresEncontrados.push({
            caso_id: caso.id,
            detalle: r.detalle,
            esperado: r.esperado,
            obtenido: r.obtenido,
          });
        }
      }
    }

    for (const [idxPed, evalPed] of evalCaso.pedidos.entries()) {
      pedidosEvaluadosTotal += 1;
      const cantidadPedidosOk =
        evalCaso.cantidad_pedidos.estado === ESTADO_COMPARACION.CORRECTO;
      const promotorOk =
        evalCaso.promotor_codigo.estado === ESTADO_COMPARACION.CORRECTO;

      if (
        evalPed.resumen.pedido_completamente_correcto &&
        cantidadPedidosOk &&
        promotorOk
      ) {
        pedidosCompletamenteCorrectos += 1;
      }

      for (const [nombreCampo, res] of Object.entries(evalPed.campos)) {
        registrarCampo(nombreCampo, res);
        if (res.estado !== ESTADO_COMPARACION.NO_EVALUABLE) {
          camposEvaluablesGlobal += 1;
          if (res.estado === ESTADO_COMPARACION.CORRECTO) {
            camposCorrectosGlobal += 1;
          } else if (res.estado === ESTADO_COMPARACION.NO_RESUELTO) {
            comparacionesNoResueltas.push({
              caso_id: caso.id,
              pedido_indice: idxPed,
              campo: nombreCampo,
              detalle: res.detalle,
              esperado: res.esperado,
              obtenido: res.obtenido,
            });
          } else {
            erroresEncontrados.push({
              caso_id: caso.id,
              pedido_indice: idxPed,
              campo: nombreCampo,
              detalle: res.detalle,
              esperado: res.esperado,
              obtenido: res.obtenido,
            });
          }
        }
      }

      for (const [idxItem, evalItem] of evalPed.items.entries()) {
        for (const [nombreCampo, res] of Object.entries(evalItem.campos)) {
          const clave = nombreCampo === "notas" ? "notas_item" : nombreCampo;
          registrarCampo(clave, res);
          if (res.estado !== ESTADO_COMPARACION.NO_EVALUABLE) {
            camposEvaluablesGlobal += 1;
            if (res.estado === ESTADO_COMPARACION.CORRECTO) {
              camposCorrectosGlobal += 1;
            } else {
              erroresEncontrados.push({
                caso_id: caso.id,
                pedido_indice: idxPed,
                item_indice: idxItem,
                campo: clave,
                detalle: res.detalle,
                esperado: res.esperado,
                obtenido: res.obtenido,
              });
            }
          }
        }
      }
    }
  }

  for (const bucket of Object.values(precisionPorCampo)) {
    bucket.precision =
      bucket.evaluables > 0
        ? Number(((bucket.correctos / bucket.evaluables) * 100).toFixed(2))
        : null;
  }

  const precisionGlobal =
    camposEvaluablesGlobal > 0
      ? Number(((camposCorrectosGlobal / camposEvaluablesGlobal) * 100).toFixed(2))
      : null;

  const porcentajePedidosCorrectos =
    pedidosEvaluadosTotal > 0
      ? Number(
          ((pedidosCompletamenteCorrectos / pedidosEvaluadosTotal) * 100).toFixed(2)
        )
      : null;

  return {
    estado_ejecucion: modo,
    fecha_ejecucion: fechaEjecucion,
    fecha_referencia: fechaReferencia,
    total_casos: casos.length,
    total_pedidos_esperados: totalPedidosEsperados,
    total_pedidos_evaluados: pedidosEvaluadosTotal,
    precision_por_campo: precisionPorCampo,
    precision_global: {
      campos_correctos: camposCorrectosGlobal,
      campos_evaluables: camposEvaluablesGlobal,
      porcentaje: precisionGlobal,
      nota:
        camposEvaluablesGlobal === 0
          ? "No existen campos evaluables; la precisión no puede calcularse."
          : null,
    },
    pedidos_completamente_correctos: {
      correctos: pedidosCompletamenteCorrectos,
      total_evaluados: pedidosEvaluadosTotal,
      porcentaje: porcentajePedidosCorrectos,
    },
    errores_encontrados: erroresEncontrados,
    comparaciones_no_resueltas: comparacionesNoResueltas,
    detalles_por_caso: detallesPorCaso,
  };
}
