function validarConexion(db) {
  if (!db || typeof db.prepare !== "function") {
    throw new TypeError("Se requiere una instancia válida de DatabaseSync.");
  }
}

function construirActualizacion(cambios, camposPermitidos) {
  if (!cambios || typeof cambios !== "object" || Array.isArray(cambios)) {
    throw new Error("Los cambios deben enviarse como un objeto.");
  }

  const asignaciones = [];
  const valores = [];

  for (const [clave, valor] of Object.entries(cambios)) {
    if (!camposPermitidos.has(clave)) {
      throw new Error(`Campo no permitido para actualización: ${clave}`);
    }
    if (valor === undefined) {
      continue;
    }
    asignaciones.push(`${clave} = ?`);
    valores.push(valor);
  }

  if (asignaciones.length === 0) {
    throw new Error("Debes proporcionar al menos un campo válido para actualizar.");
  }

  return { asignaciones, valores };
}

const CAMPOS_PEDIDO_ACTUALIZABLES = new Set([
  "cliente_id",
  "cliente_nombre_snapshot",
  "cliente_telefono_snapshot",
  "fecha_entrega",
  "hora_entrega",
  "direccion_entrega_snapshot",
  "modalidad_entrega",
  "metodo_pago_preferido",
  "estado",
  "notas",
  "ambiguedades",
  "faltantes",
]);

const CAMPOS_DETALLE_ACTUALIZABLES = new Set([
  "producto_id",
  "sku_snapshot",
  "modalidad_id",
  "cantidad_aprobada_inventario",
  "precio_unitario_original_cop",
  "descuento_etiqueta_pct",
  "descuento_pieza_pct",
  "descuento_volumen_pct",
  "descuento_total_pct",
  "precio_unitario_final_cop",
  "subtotal_cop",
  "condicion_precio_id",
  "regla_combo_id",
  "notas",
]);

/**
 * Repositorio de acceso a datos para PEDIDOS y DETALLE_PEDIDO.
 */
export function crearRepositorioPedidos(db) {
  validarConexion(db);

  function buscarPorId(pedidoId) {
    return (
      db.prepare("SELECT * FROM PEDIDOS WHERE pedido_id = ?;").get(pedidoId) ??
      null
    );
  }

  function buscarPorCodigo(codigoPedido) {
    return (
      db
        .prepare("SELECT * FROM PEDIDOS WHERE codigo_pedido = ?;")
        .get(codigoPedido) ?? null
    );
  }

  function crear({
    codigo_pedido,
    promotor_codigo,
    cliente_id = null,
    cliente_nombre_snapshot = null,
    cliente_telefono_snapshot = null,
    fecha_pedido,
    fecha_entrega = null,
    hora_entrega = null,
    direccion_entrega_snapshot = null,
    modalidad_entrega = null,
    metodo_pago_preferido = null,
    estado = "BORRADOR",
    notas = null,
    ambiguedades = null,
    faltantes = null,
    extraccion_id = null,
    indice_extraccion = null,
  }) {
    const res = db
      .prepare(
        `INSERT INTO PEDIDOS (
          codigo_pedido, promotor_codigo, cliente_id, cliente_nombre_snapshot,
          cliente_telefono_snapshot, fecha_pedido, fecha_entrega, hora_entrega,
          direccion_entrega_snapshot, modalidad_entrega, metodo_pago_preferido,
          estado, notas, ambiguedades, faltantes, extraccion_id, indice_extraccion
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`
      )
      .run(
        codigo_pedido,
        promotor_codigo,
        cliente_id ?? null,
        cliente_nombre_snapshot ?? null,
        cliente_telefono_snapshot ?? null,
        fecha_pedido,
        fecha_entrega ?? null,
        hora_entrega ?? null,
        direccion_entrega_snapshot ?? null,
        modalidad_entrega ?? null,
        metodo_pago_preferido ?? null,
        estado,
        notas ?? null,
        ambiguedades ?? null,
        faltantes ?? null,
        extraccion_id ?? null,
        indice_extraccion ?? null
      );

    return buscarPorId(Number(res.lastInsertRowid));
  }

  function listar({
    cliente_id,
    promotor_codigo,
    estado,
    fecha_pedido,
    fecha_entrega,
    fecha_desde,
    fecha_hasta,
  } = {}) {
    const condiciones = [];
    const params = [];

    if (cliente_id !== undefined) {
      if (cliente_id === null) {
        condiciones.push("cliente_id IS NULL");
      } else {
        condiciones.push("cliente_id = ?");
        params.push(cliente_id);
      }
    }

    if (promotor_codigo !== undefined) {
      condiciones.push("promotor_codigo = ?");
      params.push(promotor_codigo);
    }

    if (estado !== undefined) {
      condiciones.push("estado = ?");
      params.push(estado);
    }

    if (fecha_pedido !== undefined) {
      condiciones.push("fecha_pedido = ?");
      params.push(fecha_pedido);
    }

    if (fecha_entrega !== undefined) {
      condiciones.push("fecha_entrega = ?");
      params.push(fecha_entrega);
    }

    if (fecha_desde !== undefined) {
      condiciones.push("fecha_pedido >= ?");
      params.push(fecha_desde);
    }

    if (fecha_hasta !== undefined) {
      condiciones.push("fecha_pedido <= ?");
      params.push(fecha_hasta);
    }

    const where = condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";
    return db
      .prepare(`SELECT * FROM PEDIDOS ${where} ORDER BY pedido_id ASC;`)
      .all(...params);
  }

  function actualizar(pedidoId, cambios) {
    const { asignaciones, valores } = construirActualizacion(
      cambios,
      CAMPOS_PEDIDO_ACTUALIZABLES
    );

    const res = db
      .prepare(
        `UPDATE PEDIDOS SET ${asignaciones.join(", ")} WHERE pedido_id = ?;`
      )
      .run(...valores, pedidoId);

    if (res.changes === 0) {
      return null;
    }

    return buscarPorId(pedidoId);
  }

  function buscarDetallePorId(detalleId) {
    return (
      db
        .prepare("SELECT * FROM DETALLE_PEDIDO WHERE detalle_id = ?;")
        .get(detalleId) ?? null
    );
  }

  function agregarDetalle({
    pedido_id,
    producto_id = null,
    producto_nombre_snapshot,
    sku_snapshot = null,
    modalidad_id = null,
    cantidad_solicitada,
    unidad_solicitada = null,
    cantidad_aprobada_inventario = null,
    precio_unitario_original_cop = null,
    descuento_etiqueta_pct = 0,
    descuento_pieza_pct = 0,
    descuento_volumen_pct = 0,
    descuento_total_pct = null,
    precio_unitario_final_cop = null,
    subtotal_cop = null,
    condicion_precio_id = null,
    regla_combo_id = null,
    notas = null,
  }) {
    const res = db
      .prepare(
        `INSERT INTO DETALLE_PEDIDO (
          pedido_id, producto_id, producto_nombre_snapshot, sku_snapshot,
          modalidad_id, cantidad_solicitada, unidad_solicitada,
          cantidad_aprobada_inventario, precio_unitario_original_cop,
          descuento_etiqueta_pct, descuento_pieza_pct, descuento_volumen_pct,
          descuento_total_pct, precio_unitario_final_cop, subtotal_cop,
          condicion_precio_id, regla_combo_id, notas
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`
      )
      .run(
        pedido_id,
        producto_id ?? null,
        producto_nombre_snapshot,
        sku_snapshot ?? null,
        modalidad_id ?? null,
        cantidad_solicitada,
        unidad_solicitada ?? null,
        cantidad_aprobada_inventario ?? null,
        precio_unitario_original_cop ?? null,
        descuento_etiqueta_pct,
        descuento_pieza_pct,
        descuento_volumen_pct,
        descuento_total_pct ?? null,
        precio_unitario_final_cop ?? null,
        subtotal_cop ?? null,
        condicion_precio_id ?? null,
        regla_combo_id ?? null,
        notas ?? null
      );

    return buscarDetallePorId(Number(res.lastInsertRowid));
  }

  function listarDetalles(pedidoId) {
    return db
      .prepare(
        `SELECT dp.*, p.sku AS producto_sku, p.nombre_comercial AS producto_nombre_catalogo,
                m.tipo_modalidad, m.unidad_venta
         FROM DETALLE_PEDIDO dp
         LEFT JOIN PRODUCTOS p ON p.producto_id = dp.producto_id
         LEFT JOIN MODALIDADES_VENTA m ON m.modalidad_id = dp.modalidad_id
         WHERE dp.pedido_id = ?
         ORDER BY dp.detalle_id ASC;`
      )
      .all(pedidoId);
  }

  function actualizarDetalle(detalleId, cambios) {
    const { asignaciones, valores } = construirActualizacion(
      cambios,
      CAMPOS_DETALLE_ACTUALIZABLES
    );

    const res = db
      .prepare(
        `UPDATE DETALLE_PEDIDO SET ${asignaciones.join(", ")} WHERE detalle_id = ?;`
      )
      .run(...valores, detalleId);

    if (res.changes === 0) {
      return null;
    }

    return buscarDetallePorId(detalleId);
  }

  function buscarConDetalles(pedidoId) {
    const filas = db
      .prepare(
        `SELECT
           p.pedido_id AS p_pedido_id,
           p.codigo_pedido AS p_codigo_pedido,
           p.promotor_codigo AS p_promotor_codigo,
           p.cliente_id AS p_cliente_id,
           p.cliente_nombre_snapshot AS p_cliente_nombre_snapshot,
           p.cliente_telefono_snapshot AS p_cliente_telefono_snapshot,
           p.fecha_pedido AS p_fecha_pedido,
           p.fecha_entrega AS p_fecha_entrega,
           p.hora_entrega AS p_hora_entrega,
           p.direccion_entrega_snapshot AS p_direccion_entrega_snapshot,
           p.modalidad_entrega AS p_modalidad_entrega,
           p.metodo_pago_preferido AS p_metodo_pago_preferido,
           p.estado AS p_estado,
           p.notas AS p_notas,
           p.ambiguedades AS p_ambiguedades,
           p.faltantes AS p_faltantes,
           p.extraccion_id AS p_extraccion_id,
           p.indice_extraccion AS p_indice_extraccion,
           e.mensaje_id AS e_mensaje_id,
           c.codigo_cliente AS c_codigo_cliente,
           c.nombre AS c_nombre_confirmado,
           dp.detalle_id AS d_detalle_id,
           dp.pedido_id AS d_pedido_id,
           dp.producto_id AS d_producto_id,
           dp.producto_nombre_snapshot AS d_producto_nombre_snapshot,
           dp.sku_snapshot AS d_sku_snapshot,
           dp.modalidad_id AS d_modalidad_id,
           dp.cantidad_solicitada AS d_cantidad_solicitada,
           dp.unidad_solicitada AS d_unidad_solicitada,
           dp.cantidad_aprobada_inventario AS d_cantidad_aprobada_inventario,
           dp.precio_unitario_original_cop AS d_precio_unitario_original_cop,
           dp.descuento_etiqueta_pct AS d_descuento_etiqueta_pct,
           dp.descuento_pieza_pct AS d_descuento_pieza_pct,
           dp.descuento_volumen_pct AS d_descuento_volumen_pct,
           dp.descuento_total_pct AS d_descuento_total_pct,
           dp.precio_unitario_final_cop AS d_precio_unitario_final_cop,
           dp.subtotal_cop AS d_subtotal_cop,
           dp.condicion_precio_id AS d_condicion_precio_id,
           dp.regla_combo_id AS d_regla_combo_id,
           dp.notas AS d_notas
         FROM PEDIDOS p
         LEFT JOIN CLIENTES c ON c.cliente_id = p.cliente_id
         LEFT JOIN EXTRACCIONES e ON e.extraccion_id = p.extraccion_id
         LEFT JOIN DETALLE_PEDIDO dp ON dp.pedido_id = p.pedido_id
         WHERE p.pedido_id = ?
         ORDER BY dp.detalle_id ASC;`
      )
      .all(pedidoId);

    if (filas.length === 0) {
      return null;
    }

    const primera = filas[0];
    const detalles = filas
      .filter((f) => f.d_detalle_id !== null)
      .map((f) => ({
        detalle_id: f.d_detalle_id,
        pedido_id: f.d_pedido_id,
        producto_id: f.d_producto_id,
        producto_nombre_snapshot: f.d_producto_nombre_snapshot,
        sku_snapshot: f.d_sku_snapshot,
        modalidad_id: f.d_modalidad_id,
        cantidad_solicitada: f.d_cantidad_solicitada,
        unidad_solicitada: f.d_unidad_solicitada,
        cantidad_aprobada_inventario: f.d_cantidad_aprobada_inventario,
        precio_unitario_original_cop: f.d_precio_unitario_original_cop,
        descuento_etiqueta_pct: f.d_descuento_etiqueta_pct,
        descuento_pieza_pct: f.d_descuento_pieza_pct,
        descuento_volumen_pct: f.d_descuento_volumen_pct,
        descuento_total_pct: f.d_descuento_total_pct,
        precio_unitario_final_cop: f.d_precio_unitario_final_cop,
        subtotal_cop: f.d_subtotal_cop,
        condicion_precio_id: f.d_condicion_precio_id,
        regla_combo_id: f.d_regla_combo_id,
        notas: f.d_notas,
      }));

    return {
      pedido_id: primera.p_pedido_id,
      codigo_pedido: primera.p_codigo_pedido,
      promotor_codigo: primera.p_promotor_codigo,
      cliente_id: primera.p_cliente_id,
      cliente_nombre_snapshot: primera.p_cliente_nombre_snapshot,
      cliente_telefono_snapshot: primera.p_cliente_telefono_snapshot,
      fecha_pedido: primera.p_fecha_pedido,
      fecha_entrega: primera.p_fecha_entrega,
      hora_entrega: primera.p_hora_entrega,
      direccion_entrega_snapshot: primera.p_direccion_entrega_snapshot,
      modalidad_entrega: primera.p_modalidad_entrega,
      metodo_pago_preferido: primera.p_metodo_pago_preferido,
      estado: primera.p_estado,
      notas: primera.p_notas,
      ambiguedades: primera.p_ambiguedades,
      faltantes: primera.p_faltantes,
      extraccion_id: primera.p_extraccion_id,
      indice_extraccion: primera.p_indice_extraccion,
      mensaje_id: primera.e_mensaje_id ?? null,
      codigo_cliente: primera.c_codigo_cliente,
      cliente_nombre_confirmado: primera.c_nombre_confirmado,
      detalles,
    };
  }

  function listarPorExtraccion(extraccionId) {
    return db
      .prepare(
        `SELECT * FROM PEDIDOS
         WHERE extraccion_id = ?
         ORDER BY indice_extraccion ASC, pedido_id ASC;`
      )
      .all(extraccionId);
  }

  function listarPaginado({
    promotor_codigo,
    estado,
    busqueda,
    extraccion_id,
    limite = 20,
    offset = 0,
  } = {}) {
    const condiciones = [];
    const params = [];

    if (promotor_codigo !== undefined) {
      condiciones.push("p.promotor_codigo = ?");
      params.push(promotor_codigo);
    }
    if (estado !== undefined) {
      condiciones.push("p.estado = ?");
      params.push(estado);
    }
    if (extraccion_id !== undefined) {
      condiciones.push("p.extraccion_id = ?");
      params.push(extraccion_id);
    }
    if (busqueda !== undefined && String(busqueda).trim() !== "") {
      condiciones.push(
        "(p.codigo_pedido LIKE ? OR p.cliente_nombre_snapshot LIKE ? OR p.promotor_codigo LIKE ?)"
      );
      const patron = `%${String(busqueda).trim()}%`;
      params.push(patron, patron, patron);
    }

    const where =
      condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";

    const totalFila = db
      .prepare(`SELECT COUNT(*) AS total FROM PEDIDOS p ${where};`)
      .get(...params);

    const items = db
      .prepare(
        `SELECT p.*, e.mensaje_id
         FROM PEDIDOS p
         LEFT JOIN EXTRACCIONES e ON e.extraccion_id = p.extraccion_id
         ${where}
         ORDER BY p.pedido_id DESC
         LIMIT ? OFFSET ?;`
      )
      .all(...params, limite, offset);

    return {
      items,
      total: Number(totalFila?.total ?? 0),
    };
  }

  return {
    crear,
    buscarPorId,
    buscarPorCodigo,
    buscarConDetalles,
    listar,
    listarPorExtraccion,
    listarPaginado,
    actualizar,
    agregarDetalle,
    buscarDetallePorId,
    listarDetalles,
    actualizarDetalle,
  };
}
