import { Pipe, PipeTransform } from '@angular/core';

const dinero = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 });

/** 1234.5 → "$1.234,50" */
export function usd(valor: number | string | null | undefined): string {
  const n = typeof valor === 'string' ? parseFloat(valor) : (valor ?? 0);
  return dinero.format(isNaN(n) ? 0 : n).replace('US$', '$');
}

@Pipe({ name: 'usd' })
export class UsdPipe implements PipeTransform {
  transform(valor: number | string | null | undefined): string {
    return usd(valor);
  }
}

/** Estado del stock para las etiquetas de color (P1). */
export function estadoStock(stock: number): { clase: string; texto: string } {
  if (stock <= 0) return { clase: 'pill-rojo', texto: 'Agotado' };
  if (stock <= 5) return { clase: 'pill-naranja', texto: `Quedan ${stock}` };
  return { clase: 'pill-verde', texto: `${stock} disponibles` };
}

export const TIPOS_IDENTIFICACION = [
  { valor: 'CEDULA', texto: 'Cédula' },
  { valor: 'RUC', texto: 'RUC' },
  { valor: 'PASAPORTE', texto: 'Pasaporte' },
] as const;

/** "2026-12-02T18:30:00Z" → "02/12/2026 13:30" (hora de Ecuador del navegador). */
export function fecha(valor: string | null | undefined, conHora = true): string {
  if (!valor) return '';
  const d = new Date(valor);
  if (isNaN(d.getTime())) return valor;
  return d.toLocaleString('es-EC', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    ...(conHora ? { hour: '2-digit', minute: '2-digit', hour12: false } : {}),
  });
}

@Pipe({ name: 'fecha' })
export class FechaPipe implements PipeTransform {
  transform(valor: string | null | undefined, conHora = true): string {
    return fecha(valor, conHora);
  }
}

/** Fecha local de hoy en formato YYYY-MM-DD (para filtros de la API). */
export function hoyISO(): string {
  return diaISO(new Date());
}

/** Fecha local de cualquier día en formato YYYY-MM-DD. */
export function diaISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Fecha local (YYYY-MM-DD) de un momento que la API manda en UTC. */
export function diaLocal(valor: string): string {
  return diaISO(new Date(valor));
}

/** El día de hoy movido n días (negativo = hacia atrás). */
export function sumarDias(n: number, base = new Date()): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + n);
  return d;
}

export const FORMAS_PAGO: Record<string, string> = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia' };

export const TIPOS_MOVIMIENTO: Record<string, { texto: string; clase: string }> = {
  entrada: { texto: 'Entrada', clase: 'pill-verde' },
  ajuste: { texto: 'Ajuste', clase: 'pill-naranja' },
  venta: { texto: 'Venta', clase: 'pill-azul' },
  anulacion: { texto: 'Anulación', clase: 'pill-gris' },
};
