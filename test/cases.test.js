import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Resolvemos la ruta absoluta a data/cases.json a partir de la ubicación de este archivo
const __dirname = dirname(fileURLToPath(import.meta.url));
const casesPath = resolve(__dirname, '..', 'data', 'cases.json');

const CAMPOS_PEDIDO = [
  'cliente',
  'fecha_entrega',
  'hora_entrega',
  'direccion',
  'modalidad_entrega',
  'metodo_pago',
  'items',
  'notas',
  'ambiguedades',
  'faltantes',
  'requiere_revision',
];

const CAMPOS_ITEM = ['producto', 'sku', 'cantidad', 'unidad', 'notas'];

const FORMATO_PROMOTOR = /^PRM-\d{3,}$/;

function cargarCasos() {
  const contenido = readFileSync(casesPath, 'utf8');
  return JSON.parse(contenido);
}

describe('Validación de data/cases.json', () => {
  const datos = cargarCasos();

  it('1. carga correctamente el archivo data/cases.json', () => {
    assert.equal(typeof datos, 'object');
    assert.notEqual(datos, null);
    assert.ok(Array.isArray(datos.casos), 'Debe existir el arreglo "casos"');
  });

  it('2. contiene exactamente 15 casos', () => {
    assert.equal(datos.casos.length, 15);
  });

  it('3. tiene identificadores únicos en todos los casos', () => {
    const ids = datos.casos.map((caso) => caso.id);
    const idsUnicos = new Set(ids);

    assert.equal(idsUnicos.size, ids.length, 'Los id de los casos deben ser únicos');
  });

  it('4. cada caso tiene un mensaje no vacío', () => {
    for (const caso of datos.casos) {
      assert.equal(typeof caso.mensaje, 'string', `Caso ${caso.id}: mensaje debe ser texto`);
      assert.ok(caso.mensaje.trim().length > 0, `Caso ${caso.id}: mensaje no puede estar vacío`);
    }
  });

  it('5. cada caso tiene un código de promotor válido (PRM- seguido de 3 o más dígitos)', () => {
    for (const caso of datos.casos) {
      const codigo = caso.esperado?.promotor_codigo;
      assert.equal(typeof codigo, 'string', `Caso ${caso.id}: promotor_codigo debe ser texto`);
      assert.match(codigo, FORMATO_PROMOTOR, `Caso ${caso.id}: formato de promotor inválido`);
      assert.ok(
        caso.mensaje.startsWith(codigo),
        `Caso ${caso.id}: el mensaje debe iniciar con el código ${codigo}`,
      );
    }
  });

  it('6. cada caso tiene un objeto esperado', () => {
    for (const caso of datos.casos) {
      assert.equal(typeof caso.esperado, 'object', `Caso ${caso.id}: esperado debe ser objeto`);
      assert.notEqual(caso.esperado, null, `Caso ${caso.id}: esperado no puede ser null`);
      assert.ok(!Array.isArray(caso.esperado), `Caso ${caso.id}: esperado no debe ser arreglo`);
    }
  });

  it('7. cada caso tiene un arreglo pedidos', () => {
    for (const caso of datos.casos) {
      assert.ok(
        Array.isArray(caso.esperado.pedidos),
        `Caso ${caso.id}: esperado.pedidos debe ser un arreglo`,
      );
    }
  });

  it('8. cada pedido contiene todos los campos estructurales esperados', () => {
    for (const caso of datos.casos) {
      for (const [indice, pedido] of caso.esperado.pedidos.entries()) {
        for (const campo of CAMPOS_PEDIDO) {
          assert.ok(
            Object.hasOwn(pedido, campo),
            `Caso ${caso.id}, pedido ${indice}: falta el campo "${campo}"`,
          );
        }
        assert.ok(Array.isArray(pedido.items), `Caso ${caso.id}, pedido ${indice}: items debe ser arreglo`);
        assert.ok(
          Array.isArray(pedido.ambiguedades),
          `Caso ${caso.id}, pedido ${indice}: ambiguedades debe ser arreglo`,
        );
        assert.ok(
          Array.isArray(pedido.faltantes),
          `Caso ${caso.id}, pedido ${indice}: faltantes debe ser arreglo`,
        );
      }
    }
  });

  it('9. cada producto de cada pedido contiene los campos estructurales esperados', () => {
    for (const caso of datos.casos) {
      for (const [indicePedido, pedido] of caso.esperado.pedidos.entries()) {
        for (const [indiceItem, item] of pedido.items.entries()) {
          for (const campo of CAMPOS_ITEM) {
            assert.ok(
              Object.hasOwn(item, campo),
              `Caso ${caso.id}, pedido ${indicePedido}, item ${indiceItem}: falta el campo "${campo}"`,
            );
          }
        }
      }
    }
  });

  it('10. el caso 13 contiene exactamente dos pedidos independientes', () => {
    const caso13 = datos.casos.find((caso) => caso.id === 13);
    assert.ok(caso13, 'Debe existir el caso 13');
    assert.equal(caso13.esperado.pedidos.length, 2);
  });

  it('11. el caso 15 está clasificado como consulta_no_pedido y tiene pedidos vacío', () => {
    const caso15 = datos.casos.find((caso) => caso.id === 15);
    assert.ok(caso15, 'Debe existir el caso 15');
    assert.equal(caso15.esperado.tipo, 'consulta_no_pedido');
    assert.deepEqual(caso15.esperado.pedidos, []);
  });

  it('12. todos los pedidos tienen requiere_revision como valor booleano', () => {
    for (const caso of datos.casos) {
      for (const [indice, pedido] of caso.esperado.pedidos.entries()) {
        assert.equal(
          typeof pedido.requiere_revision,
          'boolean',
          `Caso ${caso.id}, pedido ${indice}: requiere_revision debe ser booleano`,
        );
      }
    }
  });
});
