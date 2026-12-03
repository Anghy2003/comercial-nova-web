import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiService, mensajeError } from '../core/api.service';
import { AuthService } from '../core/auth.service';
import { Movimiento, Producto } from '../core/models';
import { Icono, iconoCategoria } from '../shared/icono';
import { FechaPipe, UsdPipe, estadoStock } from '../shared/formato';

interface FilaKardex {
  m: Movimiento;
  concepto: string;
  entrada: number;
  salida: number;
}

/**
 * CU-10 Kardex por producto: cada movimiento en orden de fecha con sus entradas, salidas y el saldo
 * que quedó. El saldo lo calcula la API en cada movimiento (stock_resultante).
 */
@Component({
  selector: 'app-kardex',
  imports: [FormsModule, RouterLink, Icono, FechaPipe, UsdPipe],
  template: `
    <div class="pagina">
      <div class="pagina-cabecera no-imprimir">
        <div>
          <p class="gris migas">Inventario › Kardex</p>
          <h1>Kardex de producto</h1>
        </div>
        @if (producto()) {
          <div class="acciones">
            <button class="btn btn-secundario" (click)="imprimir()"><app-icono nombre="factura" [tam]="18" /> Imprimir</button>
            @if (auth.puede('inventario.ajustar')) {
              <a class="btn btn-primario" routerLink="/inventario" [queryParams]="{ producto: producto()!.id, registrar: 1 }"><app-icono nombre="mas" [tam]="18" /> Entrada o ajuste</a>
            }
          </div>
        }
      </div>

      <div class="tarjeta filtros no-imprimir">
        <div class="campo producto-campo">
          <label for="producto">Producto</label>
          <select id="producto" class="input" [ngModel]="productoId()" (ngModelChange)="elegir($event)">
            <option [ngValue]="null" disabled>Elige un producto para ver su kardex</option>
            @for (p of productos(); track p.id) { <option [ngValue]="p.id">{{ p.codigo }} · {{ p.nombre }}</option> }
          </select>
        </div>
        <div class="campo"><label for="desde">Desde</label><input id="desde" class="input" type="date" [(ngModel)]="desde" (change)="cargar()" /></div>
        <div class="campo"><label for="hasta">Hasta</label><input id="hasta" class="input" type="date" [(ngModel)]="hasta" (change)="cargar()" /></div>
        @if (desde || hasta) { <button class="btn btn-secundario" (click)="desde = ''; hasta = ''; cargar()">Todo el historial</button> }
      </div>

      @if (error()) { <div class="aviso aviso-rojo">{{ error() }}</div> }

      @if (!productoId()) {
        <div class="tarjeta vacio"><app-icono nombre="inventario" [tam]="44" /><p>Elige un producto para ver todas sus entradas, salidas y el saldo de stock.</p></div>
      } @else if (producto(); as p) {
        <div class="tarjeta ficha">
          <div class="ficha-foto">
            @if (p.imagen) { <img [src]="p.imagen" alt="" /> } @else { <app-icono [nombre]="icono(p.categoria?.nombre ?? '')" [tam]="36" /> }
          </div>
          <div class="ficha-datos">
            <span class="gris mono">{{ p.codigo }} · {{ p.categoria?.nombre }}</span>
            <h2>{{ p.nombre }}</h2>
            <span class="gris">Precio de venta {{ p.precio | usd }} + IVA {{ +p.porcentaje_iva }} %</span>
          </div>
          <div class="ficha-stock">
            <span class="gris">Stock actual</span>
            <strong>{{ p.stock }}</strong>
            <span class="pill" [class]="estado(p.stock).clase">{{ estado(p.stock).texto }}</span>
          </div>
        </div>

        <div class="resumen">
          <div class="tarjeta"><span class="gris">Saldo inicial</span><strong>{{ cargando() ? '—' : saldoInicial() }}</strong></div>
          <div class="tarjeta"><span class="gris">Total entradas</span><strong class="mas">{{ cargando() ? '—' : '+' + totalEntradas() }}</strong></div>
          <div class="tarjeta"><span class="gris">Total salidas</span><strong class="menos">{{ cargando() ? '—' : '−' + totalSalidas() }}</strong></div>
          <div class="tarjeta"><span class="gris">Saldo final</span><strong>{{ cargando() ? '—' : saldoFinal() }}</strong></div>
        </div>

        <div class="tarjeta">
          <div class="tarjeta-cabecera">
            <h2>Movimientos {{ desde || hasta ? 'del ' + (desde ? dmy(desde) : 'inicio') + ' al ' + (hasta ? dmy(hasta) : 'día de hoy') : '(todo el historial)' }}</h2>
            <span class="gris">{{ filas().length }} movimientos</span>
          </div>
          @if (cargando()) {
            @for (i of [1, 2, 3, 4]; track i) { <div class="esqueleto" style="height:44px;margin-bottom:8px"></div> }
          } @else if (!filas().length) {
            <div class="vacio"><app-icono nombre="inventario" [tam]="36" /><p>Este producto no tiene movimientos en ese rango de fechas.</p></div>
          } @else {
            <div class="desplazable">
              <table class="tabla kardex">
                <thead>
                  <tr>
                    <th>Fecha</th><th>Concepto</th><th>Documento / detalle</th><th>Usuario</th>
                    <th class="num">Entradas</th><th class="num">Salidas</th><th class="num">Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  @if (desde) {
                    <tr class="fila-saldo"><td colspan="6">Saldo anterior al {{ dmy(desde) }}</td><td class="num"><strong>{{ saldoInicial() }}</strong></td></tr>
                  }
                  @for (f of filas(); track f.m.id) {
                    <tr>
                      <td class="nowrap">{{ f.m.created_at | fecha }}</td>
                      <td>{{ f.concepto }}</td>
                      <td class="detalle">
                        @if (f.m.factura) { <a class="mono" [routerLink]="['/ventas/facturas', f.m.factura.id]">Factura {{ f.m.factura.numero }}</a> }
                        @if (f.m.motivo) { <span class="gris">{{ f.m.motivo }}</span> }
                      </td>
                      <td>{{ f.m.usuario?.name }}</td>
                      <td class="num mas">{{ f.entrada || '' }}</td>
                      <td class="num menos">{{ f.salida || '' }}</td>
                      <td class="num"><strong>{{ f.m.stock_resultante }}</strong></td>
                    </tr>
                  }
                </tbody>
                <tfoot>
                  <tr>
                    <td colspan="4"><strong>Totales</strong></td>
                    <td class="num mas"><strong>{{ totalEntradas() }}</strong></td>
                    <td class="num menos"><strong>{{ totalSalidas() }}</strong></td>
                    <td class="num"><strong>{{ saldoFinal() }}</strong></td>
                  </tr>
                </tfoot>
              </table>
            </div>
            @if (descuadre()) {
              <div class="aviso aviso-amarillo"><app-icono nombre="alerta" [tam]="18" /> El saldo final no coincide con la suma de entradas y salidas. Revisa los movimientos de este producto.</div>
            }
          }
        </div>
      }
    </div>
  `,
  styles: `
    .migas { margin: 0 0 4px; font-size: 13px; }
    .acciones { display: flex; gap: 10px; flex-wrap: wrap; }
    .filtros { display: flex; gap: 12px; align-items: flex-end; flex-wrap: wrap; }
    .producto-campo { flex: 1; min-width: 260px; }
    .filtros .campo .input[type=date] { width: 160px; }
    .ficha { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; }
    .ficha-foto { width: 72px; height: 72px; border-radius: 14px; border: 1px solid var(--borde); background: #f3f5f9; display: grid; place-items: center; color: #8592a8; overflow: hidden; flex: none; }
    .ficha-foto img { width: 100%; height: 100%; object-fit: contain; background: #fff; }
    .ficha-datos { flex: 1; min-width: 220px; display: flex; flex-direction: column; gap: 4px; }
    .ficha-datos h2 { margin: 0; }
    .ficha-stock { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
    .ficha-stock strong { font-size: 34px; color: var(--azul); line-height: 1; }
    .resumen { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 16px; }
    .resumen .tarjeta { display: flex; flex-direction: column; gap: 6px; padding: 16px 20px; }
    .resumen strong { font-size: 26px; }
    .mas { color: var(--verde); }
    .menos { color: var(--rojo); }
    .desplazable { overflow-x: auto; }
    .nowrap { white-space: nowrap; }
    .detalle { font-size: 13px; }
    .detalle a { display: block; color: var(--azul); font-weight: 600; }
    .detalle span { display: block; max-width: 320px; }
    .kardex td { height: 46px; }
    .fila-saldo td { background: #f8f9fb; color: var(--texto-2); font-style: italic; }
    tfoot td { background: #f8f9fb; border-top: 2px solid var(--borde); }
    @media print {
      .resumen .tarjeta, .ficha { border: 1px solid #ddd !important; }
    }
  `,
})
export class KardexPage {
  private api = inject(ApiService);
  private router = inject(Router);
  auth = inject(AuthService);

  productos = signal<Producto[]>([]);
  productoId = signal<number | null>(null);
  movimientos = signal<Movimiento[]>([]);
  cargando = signal(false);
  error = signal('');
  desde = '';
  hasta = '';
  estado = estadoStock;
  icono = iconoCategoria;

  producto = computed(() => this.productos().find((p) => p.id === this.productoId()) ?? null);

  /**
   * Movimientos en el orden en que la API los registró (id), que es el orden en que calculó cada saldo.
   * En el uso normal coincide con el orden por fecha.
   */
  filas = computed<FilaKardex[]>(() =>
    [...this.movimientos()]
      .sort((a, b) => a.id - b.id)
      .map((m) => ({
        m,
        concepto: this.concepto(m),
        entrada: m.cantidad > 0 ? m.cantidad : 0,
        salida: m.cantidad < 0 ? -m.cantidad : 0,
      })),
  );
  totalEntradas = computed(() => this.filas().reduce((s, f) => s + f.entrada, 0));
  totalSalidas = computed(() => this.filas().reduce((s, f) => s + f.salida, 0));
  /** Saldo antes del primer movimiento del rango (0 si se ve todo el historial). */
  saldoInicial = computed(() => {
    const primero = this.filas()[0];
    return primero ? primero.m.stock_resultante - primero.m.cantidad : (this.producto()?.stock ?? 0);
  });
  saldoFinal = computed(() => {
    const f = this.filas();
    return f.length ? f[f.length - 1].m.stock_resultante : this.saldoInicial();
  });
  descuadre = computed(() => this.saldoInicial() + this.totalEntradas() - this.totalSalidas() !== this.saldoFinal());

  constructor() {
    const id = Number(inject(ActivatedRoute).snapshot.queryParamMap.get('producto')) || null;
    this.api.productos().subscribe({
      next: (lista) => {
        this.productos.set([...lista].sort((a, b) => a.codigo.localeCompare(b.codigo)));
        if (id) this.elegir(id);
      },
      error: (e) => this.error.set(mensajeError(e)),
    });
  }

  elegir(id: number): void {
    this.productoId.set(id);
    this.router.navigate([], { queryParams: { producto: id }, replaceUrl: true });
    this.cargar();
  }

  /** "2026-10-01" → "01/10/2026" */
  dmy(iso: string): string {
    return iso.split('-').reverse().join('/');
  }

  imprimir(): void {
    window.print();
  }

  cargar(): void {
    const id = this.productoId();
    if (!id) return;
    if (this.desde && this.hasta && this.hasta < this.desde) {
      this.error.set('La fecha «Hasta» no puede ser anterior a «Desde».');
      return;
    }
    this.error.set('');
    this.cargando.set(true);
    this.api.kardex(id, this.desde, this.hasta).subscribe({
      next: (m) => {
        this.movimientos.set(m);
        this.cargando.set(false);
      },
      error: (e) => {
        this.error.set(mensajeError(e));
        this.cargando.set(false);
      },
    });
  }

  private concepto(m: Movimiento): string {
    if (m.tipo === 'venta') return 'Venta';
    if (m.tipo === 'anulacion') return 'Anulación de venta';
    if (m.tipo === 'entrada') return m.motivo === 'Inventario inicial' ? 'Inventario inicial' : 'Entrada de mercadería';
    return m.cantidad > 0 ? 'Ajuste (aumento)' : 'Ajuste (disminución)';
  }
}
