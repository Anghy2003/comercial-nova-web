/** Formas de los datos tal como los devuelve la API (ver Swagger). */

export interface Usuario {
  id: number;
  name: string;
  email: string;
  activo: boolean;
  roles: string[];
  permisos: string[];
  created_at?: string;
  updated_at?: string;
}

export interface Categoria {
  id: number;
  nombre: string;
}

export interface Producto {
  id: number;
  codigo: string;
  nombre: string;
  precio: string; // decimal con 2 cifras, ej. "19.90"
  porcentaje_iva: string; // "15.00" o "0.00"
  stock: number;
  version: number;
  activo: boolean;
  /** Foto del producto como data URI en base 64 (data:image/webp;base64,...) o null. */
  imagen: string | null;
  categoria: Categoria | null;
  updated_at?: string;
}

export interface ProductoInput {
  categoria_id: number;
  codigo: string;
  nombre: string;
  precio: number;
  porcentaje_iva: number;
  activo: boolean;
  version?: number;
  /** Si no se envía se conserva la foto guardada; null la elimina. */
  imagen?: string | null;
}

export type TipoIdentificacion = 'CEDULA' | 'RUC' | 'PASAPORTE';

export interface Cliente {
  id: number;
  tipo_identificacion: TipoIdentificacion;
  identificacion: string;
  nombre: string;
  email: string | null;
  telefono: string | null;
  direccion: string | null;
  activo: boolean;
}

export type ClienteInput = Omit<Cliente, 'id'>;

export interface UsuarioInput {
  name: string;
  email: string;
  password?: string;
  password_confirmation?: string;
  roles: string[];
  activo: boolean;
}

/** Identificación que el SRI usa para "Consumidor final". */
export const CONSUMIDOR_FINAL = { tipo_identificacion: 'RUC' as const, identificacion: '9999999999999', nombre: 'CONSUMIDOR FINAL' };

export interface Rol {
  id: number;
  name: string;
  permisos: string[];
  users_count?: number;
}

export interface PermisoGrupo {
  recurso: string;
  permisos: { id: number; name: string; accion: string }[];
}

export interface Paginado<T> {
  data: T[];
  meta: { current_page: number; last_page: number; per_page: number; total: number };
}

export type FormaPago = 'efectivo' | 'tarjeta' | 'transferencia';
export type EstadoFactura = 'emitida' | 'anulada';

/** Venta que se envía a POST /api/ventas. Precios, IVA y totales los calcula la API. */
export interface VentaInput {
  cliente_id: number;
  forma_pago: FormaPago;
  observacion?: string | null;
  items: { producto_id: number; cantidad: number }[];
}

export interface DetalleFactura {
  id: number;
  producto_id: number;
  codigo_producto: string;
  descripcion: string;
  cantidad: number;
  precio_unitario: string;
  descuento: string;
  subtotal: string;
  porcentaje_iva: string;
  valor_iva: string;
  total: string;
}

/** Factura que emite cada venta (GET /api/ventas). */
export interface Factura {
  id: number;
  numero: string; // 001-001-000000001
  fecha_emision: string;
  estado: EstadoFactura;
  forma_pago: FormaPago;
  subtotal_iva_0: string;
  subtotal_iva_15: string;
  descuento: string;
  iva: string;
  total: string;
  observacion: string | null;
  cliente?: Cliente;
  vendedor?: { id: number; name: string };
  detalles?: DetalleFactura[];
}

/** Producto sin stock suficiente que devuelve la API en el 409 de una venta (P1). */
export interface Faltante {
  producto_id: number;
  codigo: string;
  nombre: string;
  stock_disponible: number;
  cantidad_solicitada: number;
}

export type TipoMovimiento = 'entrada' | 'ajuste' | 'venta' | 'anulacion';

/** Movimiento del kardex: cantidad con signo y stock que quedó después. */
export interface Movimiento {
  id: number;
  tipo: TipoMovimiento;
  cantidad: number;
  stock_resultante: number;
  motivo: string | null;
  producto?: { id: number; codigo: string; nombre: string };
  usuario?: { id: number; name: string };
  factura?: { id: number; numero: string } | null;
  created_at: string;
}

export interface MovimientoInput {
  producto_id: number;
  tipo: 'entrada' | 'ajuste';
  cantidad: number;
  motivo?: string | null;
}

/** Respuesta de error de Laravel. */
export interface ErrorApi {
  message: string;
  errors?: Record<string, string[]>;
}

/** Una de las peticiones simultáneas que lanzó el servidor en una prueba de concurrencia. */
export interface ResultadoPrueba {
  numero: number;
  usuario: { id: number; name: string };
  /** 200/201 aceptada, 409 rechazada por el control de concurrencia, 0 sin respuesta; otro = error. */
  status: number;
  duracion_ms: number | null;
  mensaje: string | null;
  factura?: string | null;
}

/** Resumen de POST /pruebas/venta-simultanea o /pruebas/edicion-simultanea. */
export interface PruebaConcurrencia {
  producto: { id: number; codigo: string; nombre: string };
  peticiones: number;
  aceptadas: number;
  rechazadas: number;
  errores: number;
  /** true cuando se aceptó exactamente una y el resto recibió 409. */
  correcta: boolean;
  stock_inicial?: number;
  stock_final?: number;
  version_inicial?: number;
  version_final?: number;
  facturas?: string[];
  resultados: ResultadoPrueba[];
}
