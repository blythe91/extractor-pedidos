export const VERSION_ESQUEMA = "1.2.0";

export const TABLAS_MODELO_V1_2 = Object.freeze([
  "USUARIOS",
  "CLIENTES",
  "PROVEEDORES",
  "FAMILIAS_PRODUCTO",
  "PRODUCTOS",
  "MODALIDADES_VENTA",
  "PRODUCTO_PROVEEDOR",
  "CONDICIONES_PRECIO",
  "REGLAS_DESCUENTO",
  "REGLAS_COMBO",
  "DETALLE_COMBO",
  "ALMACENES",
  "PEDIDOS",
  "DETALLE_PEDIDO",
  "EXCEPCIONES_PEDIDO",
  "INVENTARIO",
  "COMPROMISOS_INVENTARIO",
  "MOVIMIENTOS_INVENTARIO",
  "TASAS_CAMBIO",
  "PAGOS",
  "HISTORIAL",
]);

export const DDL_ESQUEMA_V1_2 = `
CREATE TABLE IF NOT EXISTS USUARIOS (
  usuario_id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL CHECK (length(trim(nombre)) > 0),
  rol TEXT NOT NULL CHECK (length(trim(rol)) > 0),
  activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1))
);

CREATE TABLE IF NOT EXISTS CLIENTES (
  cliente_id INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo_cliente TEXT NOT NULL UNIQUE CHECK (length(trim(codigo_cliente)) > 0),
  nombre TEXT NOT NULL CHECK (length(trim(nombre)) > 0),
  telefono TEXT NULL,
  direccion_predeterminada TEXT NULL,
  notas TEXT NULL,
  activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1))
);

CREATE TABLE IF NOT EXISTS PROVEEDORES (
  proveedor_id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL CHECK (length(trim(nombre)) > 0),
  identificacion TEXT NULL UNIQUE,
  telefono TEXT NULL,
  direccion TEXT NULL,
  notas TEXT NULL,
  activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1))
);

CREATE TABLE IF NOT EXISTS FAMILIAS_PRODUCTO (
  familia_id INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo_familia TEXT NOT NULL UNIQUE CHECK (length(trim(codigo_familia)) > 0),
  nombre TEXT NOT NULL CHECK (length(trim(nombre)) > 0),
  descripcion TEXT NULL,
  activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1))
);

CREATE TABLE IF NOT EXISTS PRODUCTOS (
  producto_id INTEGER PRIMARY KEY AUTOINCREMENT,
  sku TEXT NOT NULL UNIQUE CHECK (length(trim(sku)) > 0),
  familia_id INTEGER NOT NULL,
  tipo_producto TEXT NOT NULL CHECK (tipo_producto IN ('PROPIO', 'ALIADO')),
  nombre_comercial TEXT NOT NULL CHECK (length(trim(nombre_comercial)) > 0),
  descripcion TEXT NULL,
  unidad_inventario TEXT NOT NULL CHECK (length(trim(unidad_inventario)) > 0),
  cantidad_minima NUMERIC NULL CHECK (cantidad_minima IS NULL OR cantidad_minima > 0),
  activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1)),
  FOREIGN KEY (familia_id) REFERENCES FAMILIAS_PRODUCTO(familia_id)
);

CREATE TABLE IF NOT EXISTS MODALIDADES_VENTA (
  modalidad_id INTEGER PRIMARY KEY AUTOINCREMENT,
  producto_id INTEGER NOT NULL,
  tipo_modalidad TEXT NOT NULL CHECK (tipo_modalidad IN ('PESO', 'UNIDAD', 'PAQUETE', 'CAJA', 'PIEZA_COMPLETA', 'OTRA')),
  unidad_venta TEXT NOT NULL CHECK (length(trim(unidad_venta)) > 0),
  descripcion TEXT NULL,
  requiere_revision_operativa INTEGER NOT NULL DEFAULT 0 CHECK (requiere_revision_operativa IN (0, 1)),
  activa INTEGER NOT NULL DEFAULT 1 CHECK (activa IN (0, 1)),
  UNIQUE (producto_id, unidad_venta, tipo_modalidad),
  FOREIGN KEY (producto_id) REFERENCES PRODUCTOS(producto_id)
);

CREATE TABLE IF NOT EXISTS PRODUCTO_PROVEEDOR (
  producto_proveedor_id INTEGER PRIMARY KEY AUTOINCREMENT,
  producto_id INTEGER NOT NULL,
  proveedor_id INTEGER NOT NULL,
  fecha_inicio TEXT NOT NULL CHECK (length(trim(fecha_inicio)) > 0),
  fecha_fin TEXT NULL,
  estado TEXT NOT NULL CHECK (estado IN ('ACTIVA', 'FINALIZADA')),
  FOREIGN KEY (producto_id) REFERENCES PRODUCTOS(producto_id),
  FOREIGN KEY (proveedor_id) REFERENCES PROVEEDORES(proveedor_id)
);

CREATE TABLE IF NOT EXISTS CONDICIONES_PRECIO (
  condicion_precio_id INTEGER PRIMARY KEY AUTOINCREMENT,
  producto_id INTEGER NOT NULL,
  tipo_condicion TEXT NOT NULL CHECK (tipo_condicion IN ('MAYORISTA', 'PUBLICO', 'COMBO')),
  precio_unitario_cop INTEGER NOT NULL CHECK (precio_unitario_cop >= 0),
  vigente_desde TEXT NOT NULL CHECK (length(trim(vigente_desde)) > 0),
  vigente_hasta TEXT NULL,
  activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1)),
  FOREIGN KEY (producto_id) REFERENCES PRODUCTOS(producto_id)
);

CREATE TABLE IF NOT EXISTS REGLAS_DESCUENTO (
  regla_descuento_id INTEGER PRIMARY KEY AUTOINCREMENT,
  producto_id INTEGER NOT NULL,
  tipo_descuento TEXT NOT NULL CHECK (tipo_descuento IN ('ETIQUETA_EMPAQUE', 'PIEZA_COMPLETA', 'VOLUMEN')),
  habilitado INTEGER NOT NULL DEFAULT 0 CHECK (habilitado IN (0, 1)),
  porcentaje NUMERIC NOT NULL DEFAULT 0 CHECK (porcentaje >= 0 AND porcentaje <= 8),
  cantidad_minima NUMERIC NULL CHECK (cantidad_minima IS NULL OR cantidad_minima > 0),
  condiciones TEXT NULL,
  vigente_desde TEXT NULL,
  vigente_hasta TEXT NULL,
  UNIQUE (producto_id, tipo_descuento),
  FOREIGN KEY (producto_id) REFERENCES PRODUCTOS(producto_id)
);

CREATE TABLE IF NOT EXISTS REGLAS_COMBO (
  regla_combo_id INTEGER PRIMARY KEY AUTOINCREMENT,
  producto_aliado_id INTEGER NOT NULL,
  nombre_combo TEXT NOT NULL CHECK (length(trim(nombre_combo)) > 0),
  precio_combo_cop INTEGER NOT NULL CHECK (precio_combo_cop >= 0),
  vigente_desde TEXT NOT NULL CHECK (length(trim(vigente_desde)) > 0),
  vigente_hasta TEXT NULL,
  activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1)),
  FOREIGN KEY (producto_aliado_id) REFERENCES PRODUCTOS(producto_id)
);

CREATE TABLE IF NOT EXISTS DETALLE_COMBO (
  detalle_combo_id INTEGER PRIMARY KEY AUTOINCREMENT,
  regla_combo_id INTEGER NOT NULL,
  producto_propio_id INTEGER NOT NULL,
  cantidad_minima NUMERIC NOT NULL CHECK (cantidad_minima > 0),
  FOREIGN KEY (regla_combo_id) REFERENCES REGLAS_COMBO(regla_combo_id),
  FOREIGN KEY (producto_propio_id) REFERENCES PRODUCTOS(producto_id)
);

CREATE TABLE IF NOT EXISTS ALMACENES (
  almacen_id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL UNIQUE CHECK (length(trim(nombre)) > 0),
  activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1))
);

CREATE TABLE IF NOT EXISTS PEDIDOS (
  pedido_id INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo_pedido TEXT NOT NULL UNIQUE CHECK (length(trim(codigo_pedido)) > 0),
  promotor_codigo TEXT NOT NULL CHECK (length(trim(promotor_codigo)) > 0),
  cliente_id INTEGER NULL,
  cliente_nombre_snapshot TEXT NULL,
  cliente_telefono_snapshot TEXT NULL,
  fecha_pedido TEXT NOT NULL CHECK (length(trim(fecha_pedido)) > 0),
  fecha_entrega TEXT NULL,
  hora_entrega TEXT NULL,
  direccion_entrega_snapshot TEXT NULL,
  modalidad_entrega TEXT NULL,
  metodo_pago_preferido TEXT NULL,
  estado TEXT NOT NULL CHECK (estado IN ('BORRADOR', 'PENDIENTE_REVISION', 'APROBADO', 'EN_PREPARACION', 'PARCIALMENTE_DESPACHADO', 'DESPACHADO', 'CANCELADO')),
  notas TEXT NULL,
  ambiguedades TEXT NULL,
  faltantes TEXT NULL,
  FOREIGN KEY (cliente_id) REFERENCES CLIENTES(cliente_id)
);

CREATE TABLE IF NOT EXISTS DETALLE_PEDIDO (
  detalle_id INTEGER PRIMARY KEY AUTOINCREMENT,
  pedido_id INTEGER NOT NULL,
  producto_id INTEGER NULL,
  producto_nombre_snapshot TEXT NOT NULL CHECK (length(trim(producto_nombre_snapshot)) > 0),
  sku_snapshot TEXT NULL,
  modalidad_id INTEGER NULL,
  cantidad_solicitada NUMERIC NOT NULL CHECK (cantidad_solicitada > 0),
  unidad_solicitada TEXT NULL,
  cantidad_aprobada_inventario NUMERIC NULL CHECK (cantidad_aprobada_inventario IS NULL OR cantidad_aprobada_inventario >= 0),
  precio_unitario_original_cop INTEGER NULL CHECK (precio_unitario_original_cop IS NULL OR precio_unitario_original_cop >= 0),
  descuento_etiqueta_pct NUMERIC NOT NULL DEFAULT 0 CHECK (descuento_etiqueta_pct >= 0 AND descuento_etiqueta_pct <= 8),
  descuento_pieza_pct NUMERIC NOT NULL DEFAULT 0 CHECK (descuento_pieza_pct >= 0 AND descuento_pieza_pct <= 8),
  descuento_volumen_pct NUMERIC NOT NULL DEFAULT 0 CHECK (descuento_volumen_pct >= 0 AND descuento_volumen_pct <= 8),
  descuento_total_pct NUMERIC NULL CHECK (descuento_total_pct IS NULL OR (descuento_total_pct >= 0 AND descuento_total_pct <= 8)),
  precio_unitario_final_cop INTEGER NULL CHECK (precio_unitario_final_cop IS NULL OR precio_unitario_final_cop >= 0),
  subtotal_cop INTEGER NULL CHECK (subtotal_cop IS NULL OR subtotal_cop >= 0),
  condicion_precio_id INTEGER NULL,
  regla_combo_id INTEGER NULL,
  notas TEXT NULL,
  FOREIGN KEY (pedido_id) REFERENCES PEDIDOS(pedido_id),
  FOREIGN KEY (producto_id) REFERENCES PRODUCTOS(producto_id),
  FOREIGN KEY (modalidad_id) REFERENCES MODALIDADES_VENTA(modalidad_id),
  FOREIGN KEY (condicion_precio_id) REFERENCES CONDICIONES_PRECIO(condicion_precio_id),
  FOREIGN KEY (regla_combo_id) REFERENCES REGLAS_COMBO(regla_combo_id)
);

CREATE TABLE IF NOT EXISTS EXCEPCIONES_PEDIDO (
  excepcion_id INTEGER PRIMARY KEY AUTOINCREMENT,
  pedido_id INTEGER NOT NULL,
  detalle_id INTEGER NULL,
  tipo_excepcion TEXT NOT NULL CHECK (tipo_excepcion IN ('CANTIDAD_MINIMA', 'FALTA_INVENTARIO', 'OTRA')),
  cantidad_solicitada NUMERIC NULL,
  cantidad_disponible NUMERIC NULL,
  cantidad_autorizada NUMERIC NULL,
  cantidad_faltante NUMERIC NULL,
  motivo TEXT NOT NULL CHECK (length(trim(motivo)) > 0),
  autorizado_por_usuario_id INTEGER NOT NULL,
  fecha_autorizacion TEXT NOT NULL CHECK (length(trim(fecha_autorizacion)) > 0),
  FOREIGN KEY (pedido_id) REFERENCES PEDIDOS(pedido_id),
  FOREIGN KEY (detalle_id) REFERENCES DETALLE_PEDIDO(detalle_id),
  FOREIGN KEY (autorizado_por_usuario_id) REFERENCES USUARIOS(usuario_id)
);

CREATE TABLE IF NOT EXISTS INVENTARIO (
  producto_id INTEGER NOT NULL,
  almacen_id INTEGER NOT NULL,
  existencia_fisica NUMERIC NOT NULL DEFAULT 0 CHECK (existencia_fisica >= 0),
  cantidad_reservada NUMERIC NOT NULL DEFAULT 0 CHECK (cantidad_reservada >= 0 AND cantidad_reservada <= existencia_fisica),
  PRIMARY KEY (producto_id, almacen_id),
  FOREIGN KEY (producto_id) REFERENCES PRODUCTOS(producto_id),
  FOREIGN KEY (almacen_id) REFERENCES ALMACENES(almacen_id)
);

CREATE TABLE IF NOT EXISTS COMPROMISOS_INVENTARIO (
  compromiso_id INTEGER PRIMARY KEY AUTOINCREMENT,
  detalle_id INTEGER NOT NULL UNIQUE,
  producto_id INTEGER NOT NULL,
  almacen_id INTEGER NOT NULL,
  cantidad_aprobada NUMERIC NOT NULL CHECK (cantidad_aprobada >= 0),
  cantidad_reservada NUMERIC NOT NULL DEFAULT 0 CHECK (cantidad_reservada >= 0),
  cantidad_pendiente_reposicion NUMERIC NOT NULL DEFAULT 0 CHECK (cantidad_pendiente_reposicion >= 0),
  cantidad_despachada NUMERIC NOT NULL DEFAULT 0 CHECK (cantidad_despachada >= 0),
  estado TEXT NOT NULL CHECK (estado IN ('ACTIVO', 'CUMPLIDO', 'CANCELADO')),
  FOREIGN KEY (detalle_id) REFERENCES DETALLE_PEDIDO(detalle_id),
  FOREIGN KEY (producto_id) REFERENCES PRODUCTOS(producto_id),
  FOREIGN KEY (almacen_id) REFERENCES ALMACENES(almacen_id)
);

CREATE TABLE IF NOT EXISTS MOVIMIENTOS_INVENTARIO (
  movimiento_id INTEGER PRIMARY KEY AUTOINCREMENT,
  producto_id INTEGER NOT NULL,
  almacen_id INTEGER NOT NULL,
  pedido_id INTEGER NULL,
  compromiso_id INTEGER NULL,
  tipo_movimiento TEXT NOT NULL CHECK (tipo_movimiento IN ('ENTRADA', 'RESERVA_PEDIDO', 'LIBERACION_RESERVA', 'ASIGNACION_REPOSICION', 'DESPACHO', 'DEVOLUCION_FISICA', 'AJUSTE_AUTORIZADO', 'REVERSO_RESERVA_CANCELACION')),
  cantidad NUMERIC NOT NULL,
  fisico_anterior NUMERIC NOT NULL CHECK (fisico_anterior >= 0),
  fisico_resultante NUMERIC NOT NULL CHECK (fisico_resultante >= 0),
  reservado_anterior NUMERIC NOT NULL CHECK (reservado_anterior >= 0),
  reservado_resultante NUMERIC NOT NULL CHECK (reservado_resultante >= 0),
  nota TEXT NULL,
  usuario_id INTEGER NOT NULL,
  fecha_hora TEXT NOT NULL CHECK (length(trim(fecha_hora)) > 0),
  FOREIGN KEY (producto_id) REFERENCES PRODUCTOS(producto_id),
  FOREIGN KEY (almacen_id) REFERENCES ALMACENES(almacen_id),
  FOREIGN KEY (pedido_id) REFERENCES PEDIDOS(pedido_id),
  FOREIGN KEY (compromiso_id) REFERENCES COMPROMISOS_INVENTARIO(compromiso_id),
  FOREIGN KEY (usuario_id) REFERENCES USUARIOS(usuario_id)
);

CREATE TABLE IF NOT EXISTS TASAS_CAMBIO (
  tasa_id INTEGER PRIMARY KEY AUTOINCREMENT,
  moneda_origen TEXT NOT NULL CHECK (moneda_origen IN ('USD', 'VES')),
  moneda_destino TEXT NOT NULL DEFAULT 'COP' CHECK (moneda_destino = 'COP'),
  valor_tasa TEXT NOT NULL CHECK (length(trim(valor_tasa)) > 0),
  vigente_desde TEXT NOT NULL CHECK (length(trim(vigente_desde)) > 0),
  registrado_por_usuario_id INTEGER NOT NULL,
  nota TEXT NULL,
  FOREIGN KEY (registrado_por_usuario_id) REFERENCES USUARIOS(usuario_id)
);

CREATE TABLE IF NOT EXISTS PAGOS (
  pago_id INTEGER PRIMARY KEY AUTOINCREMENT,
  pedido_id INTEGER NOT NULL,
  moneda TEXT NOT NULL CHECK (moneda IN ('COP', 'USD', 'VES')),
  monto_recibido INTEGER NOT NULL CHECK (monto_recibido > 0),
  tasa_id INTEGER NULL,
  tasa_aplicada_snapshot TEXT NOT NULL CHECK (length(trim(tasa_aplicada_snapshot)) > 0),
  equivalente_cop INTEGER NOT NULL CHECK (equivalente_cop >= 0),
  fecha_hora_pago TEXT NOT NULL CHECK (length(trim(fecha_hora_pago)) > 0),
  registrado_por_usuario_id INTEGER NOT NULL,
  referencia TEXT NULL,
  CHECK ((moneda = 'COP' AND tasa_id IS NULL) OR moneda IN ('USD', 'VES')),
  FOREIGN KEY (pedido_id) REFERENCES PEDIDOS(pedido_id),
  FOREIGN KEY (tasa_id) REFERENCES TASAS_CAMBIO(tasa_id),
  FOREIGN KEY (registrado_por_usuario_id) REFERENCES USUARIOS(usuario_id)
);

CREATE TABLE IF NOT EXISTS HISTORIAL (
  historial_id INTEGER PRIMARY KEY AUTOINCREMENT,
  entidad TEXT NOT NULL CHECK (length(trim(entidad)) > 0),
  entidad_id INTEGER NOT NULL,
  accion TEXT NOT NULL CHECK (length(trim(accion)) > 0),
  valor_anterior TEXT NULL,
  valor_nuevo TEXT NULL,
  nota TEXT NULL,
  usuario_id INTEGER NOT NULL,
  fecha_hora TEXT NOT NULL CHECK (length(trim(fecha_hora)) > 0),
  FOREIGN KEY (usuario_id) REFERENCES USUARIOS(usuario_id)
);

-- Índices para relaciones frecuentes y unicidad parcial
CREATE INDEX IF NOT EXISTS idx_productos_familia ON PRODUCTOS(familia_id);
CREATE INDEX IF NOT EXISTS idx_modalidades_producto ON MODALIDADES_VENTA(producto_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_producto_proveedor_activo_unico
  ON PRODUCTO_PROVEEDOR(producto_id)
  WHERE estado = 'ACTIVA';
CREATE INDEX IF NOT EXISTS idx_producto_proveedor_proveedor ON PRODUCTO_PROVEEDOR(proveedor_id);
CREATE INDEX IF NOT EXISTS idx_condiciones_precio_producto ON CONDICIONES_PRECIO(producto_id, activo);
CREATE INDEX IF NOT EXISTS idx_reglas_combo_aliado ON REGLAS_COMBO(producto_aliado_id, activo);
CREATE INDEX IF NOT EXISTS idx_detalle_combo_regla ON DETALLE_COMBO(regla_combo_id);
CREATE INDEX IF NOT EXISTS idx_pedidos_cliente ON PEDIDOS(cliente_id);
CREATE INDEX IF NOT EXISTS idx_pedidos_promotor ON PEDIDOS(promotor_codigo);
CREATE INDEX IF NOT EXISTS idx_pedidos_estado_fecha ON PEDIDOS(estado, fecha_pedido);
CREATE INDEX IF NOT EXISTS idx_detalle_pedido_pedido ON DETALLE_PEDIDO(pedido_id);
CREATE INDEX IF NOT EXISTS idx_detalle_pedido_producto ON DETALLE_PEDIDO(producto_id);
CREATE INDEX IF NOT EXISTS idx_excepciones_pedido ON EXCEPCIONES_PEDIDO(pedido_id);
CREATE INDEX IF NOT EXISTS idx_compromisos_producto_almacen ON COMPROMISOS_INVENTARIO(producto_id, almacen_id);
CREATE INDEX IF NOT EXISTS idx_movimientos_producto_almacen ON MOVIMIENTOS_INVENTARIO(producto_id, almacen_id, fecha_hora);
CREATE INDEX IF NOT EXISTS idx_movimientos_pedido ON MOVIMIENTOS_INVENTARIO(pedido_id);
CREATE INDEX IF NOT EXISTS idx_tasas_cambio_origen_fecha ON TASAS_CAMBIO(moneda_origen, vigente_desde);
CREATE INDEX IF NOT EXISTS idx_pagos_pedido ON PAGOS(pedido_id);
CREATE INDEX IF NOT EXISTS idx_historial_entidad ON HISTORIAL(entidad, entidad_id, fecha_hora);

-- Triggers de integridad de negocio
CREATE TRIGGER IF NOT EXISTS trg_producto_proveedor_solo_aliado_insert
BEFORE INSERT ON PRODUCTO_PROVEEDOR
FOR EACH ROW
BEGIN
  SELECT CASE
    WHEN (SELECT tipo_producto FROM PRODUCTOS WHERE producto_id = NEW.producto_id) != 'ALIADO'
    THEN RAISE(ABORT, 'Solo productos ALIADO pueden tener proveedor asignado.')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_producto_proveedor_solo_aliado_update
BEFORE UPDATE ON PRODUCTO_PROVEEDOR
FOR EACH ROW
BEGIN
  SELECT CASE
    WHEN (SELECT tipo_producto FROM PRODUCTOS WHERE producto_id = NEW.producto_id) != 'ALIADO'
    THEN RAISE(ABORT, 'Solo productos ALIADO pueden tener proveedor asignado.')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_productos_no_cambiar_aliado_con_proveedor
BEFORE UPDATE OF tipo_producto ON PRODUCTOS
FOR EACH ROW
WHEN OLD.tipo_producto = 'ALIADO' AND NEW.tipo_producto != 'ALIADO'
BEGIN
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM PRODUCTO_PROVEEDOR WHERE producto_id = NEW.producto_id)
    THEN RAISE(ABORT, 'No se puede cambiar a PROPIO un SKU con historial de proveedor.')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_productos_no_cambiar_tipo_en_reglas_combo
BEFORE UPDATE OF tipo_producto ON PRODUCTOS
FOR EACH ROW
WHEN OLD.tipo_producto = 'ALIADO' AND NEW.tipo_producto != 'ALIADO'
BEGIN
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM REGLAS_COMBO WHERE producto_aliado_id = NEW.producto_id)
    THEN RAISE(ABORT, 'No se puede cambiar el tipo de producto porque está referenciado en REGLAS_COMBO.')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_productos_no_cambiar_tipo_en_detalle_combo
BEFORE UPDATE OF tipo_producto ON PRODUCTOS
FOR EACH ROW
WHEN OLD.tipo_producto = 'PROPIO' AND NEW.tipo_producto != 'PROPIO'
BEGIN
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM DETALLE_COMBO WHERE producto_propio_id = NEW.producto_id)
    THEN RAISE(ABORT, 'No se puede cambiar el tipo de producto porque está referenciado en DETALLE_COMBO.')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_reglas_combo_solo_aliado_insert
BEFORE INSERT ON REGLAS_COMBO
FOR EACH ROW
BEGIN
  SELECT CASE
    WHEN (SELECT tipo_producto FROM PRODUCTOS WHERE producto_id = NEW.producto_aliado_id) != 'ALIADO'
    THEN RAISE(ABORT, 'producto_aliado_id debe corresponder a un SKU tipo ALIADO.')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_reglas_combo_solo_aliado_update
BEFORE UPDATE ON REGLAS_COMBO
FOR EACH ROW
BEGIN
  SELECT CASE
    WHEN (SELECT tipo_producto FROM PRODUCTOS WHERE producto_id = NEW.producto_aliado_id) != 'ALIADO'
    THEN RAISE(ABORT, 'producto_aliado_id debe corresponder a un SKU tipo ALIADO.')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_detalle_combo_solo_propio_insert
BEFORE INSERT ON DETALLE_COMBO
FOR EACH ROW
BEGIN
  SELECT CASE
    WHEN (SELECT tipo_producto FROM PRODUCTOS WHERE producto_id = NEW.producto_propio_id) != 'PROPIO'
    THEN RAISE(ABORT, 'producto_propio_id debe corresponder a un SKU tipo PROPIO.')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_detalle_combo_solo_propio_update
BEFORE UPDATE ON DETALLE_COMBO
FOR EACH ROW
BEGIN
  SELECT CASE
    WHEN (SELECT tipo_producto FROM PRODUCTOS WHERE producto_id = NEW.producto_propio_id) != 'PROPIO'
    THEN RAISE(ABORT, 'producto_propio_id debe corresponder a un SKU tipo PROPIO.')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_excepciones_rol_autorizado_insert
BEFORE INSERT ON EXCEPCIONES_PEDIDO
FOR EACH ROW
BEGIN
  SELECT CASE
    WHEN (SELECT rol FROM USUARIOS WHERE usuario_id = NEW.autorizado_por_usuario_id) NOT IN ('ADMINISTRADOR', 'OPERADOR_OPERACIONES')
    THEN RAISE(ABORT, 'Solo ADMINISTRADOR u OPERADOR_OPERACIONES pueden autorizar excepciones.')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_excepciones_rol_autorizado_update
BEFORE UPDATE ON EXCEPCIONES_PEDIDO
FOR EACH ROW
BEGIN
  SELECT CASE
    WHEN (SELECT rol FROM USUARIOS WHERE usuario_id = NEW.autorizado_por_usuario_id) NOT IN ('ADMINISTRADOR', 'OPERADOR_OPERACIONES')
    THEN RAISE(ABORT, 'Solo ADMINISTRADOR u OPERADOR_OPERACIONES pueden autorizar excepciones.')
  END;
END;

-- Protección append-only para HISTORIAL y MOVIMIENTOS_INVENTARIO
CREATE TRIGGER IF NOT EXISTS trg_historial_no_update
BEFORE UPDATE ON HISTORIAL
FOR EACH ROW
BEGIN
  SELECT RAISE(ABORT, 'HISTORIAL es de solo adición y no permite modificaciones.');
END;

CREATE TRIGGER IF NOT EXISTS trg_historial_no_delete
BEFORE DELETE ON HISTORIAL
FOR EACH ROW
BEGIN
  SELECT RAISE(ABORT, 'HISTORIAL es de solo adición y no permite eliminaciones.');
END;

CREATE TRIGGER IF NOT EXISTS trg_movimientos_inventario_no_update
BEFORE UPDATE ON MOVIMIENTOS_INVENTARIO
FOR EACH ROW
BEGIN
  SELECT RAISE(ABORT, 'MOVIMIENTOS_INVENTARIO es de solo adición y no permite modificaciones.');
END;

CREATE TRIGGER IF NOT EXISTS trg_movimientos_inventario_no_delete
BEFORE DELETE ON MOVIMIENTOS_INVENTARIO
FOR EACH ROW
BEGIN
  SELECT RAISE(ABORT, 'MOVIMIENTOS_INVENTARIO es de solo adición y no permite eliminaciones.');
END;
`;
