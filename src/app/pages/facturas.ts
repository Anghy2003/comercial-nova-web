import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiService, mensajeError } from '../core/api.service';
import { AuthService } from '../core/auth.service';
import { Factura, Paginado } from '../core/models';
import { Icono } from '../shared/icono';
import { FORMAS_PAGO, FechaPipe, UsdPipe, diaISO, diaLocal } from '../shared/formato';

/** CU-04 Consultar facturas: listado con filtros y paginado desde GET /api/ventas. */
@Component({
  selector: 'app-facturas',
  imports: [FormsModule, RouterLink, Icono, UsdPipe, FechaPipe],
  template: `
    <div class="pagina">
      <div class="pagina-cabecera">
        <div>
          <p class="gris migas">Ventas › Facturas</p>
          <h1>Facturas</h1>
        </div>
        @if (auth.puede('ventas.crear')) {
          <a routerLink="/ventas/nueva" class="btn btn-cobro"><app-icono nombre="mas" [tam]="18" /> Nueva venta</a>
        }
      </div>

      @if (!auth.puede('ventas.ver_todas')) {
        <div class="aviso aviso-azul"><app-icono nombre="ayuda" [tam]="18" /> Ves solo las facturas que tú emitiste.</div>
      }
      @if (error()) { <div class="aviso aviso-rojo">{{ error() }}</div> }

      <!-- Resumen del mes: emitidas vs. anuladas -->
      <section class="tarjeta resumen">
        <div class="resumen-cabecera">
          <h2>Resumen de {{ nombreMes() }}</h2>
          <div class="meses">
            <button class="btn btn-secundario btn-chico" (click)="moverMes(-1)" aria-label="Mes anterior">‹</button>
            <button class="btn btn-secundario btn-chico" (click)="moverMes(1)" [disabled]="esMesActual()" aria-label="Mes siguiente">›</button>
          </div>
        </div>
        @if (cargandoMes()) {
          <div class="esqueleto" style="height:76px"></div>
        } @else {
          <div class="cifras">
            <div><span class="gris">Total vendido</span><strong class="grande">{{ resumen().vendido | usd }}</strong></div>
            <div><span class="gris">Facturas emitidas</span><strong>{{ resumen().emitidas }}</strong></div>
            <div><span class="gris">Anuladas</span><strong [class.rojo]="resumen().anuladas > 0">{{ resumen().anuladas }}</strong><span class="gris chico">{{ resumen().anulado | usd }}</span></div>
            <div><span class="gris">Ticket promedio</span><strong>{{ resumen().promedio | usd }}</strong></div>
          </div>
          @if (resumen().emitidas + resumen().anuladas > 0) {
            <div class="proporcion" role="img" [attr.aria-label]="resumen().emitidas + ' emitidas y ' + resumen().anuladas + ' anuladas'">
              <span class="p-emitida" [style.flex-grow]="resumen().emitidas"></span>
              @if (resumen().anuladas) { <span class="p-anulada" [style.flex-grow]="resumen().anuladas"></span> }
            </div>
            <div class="leyenda">
              <span><i class="p-emitida"></i> Emitidas {{ porcentaje(resumen().emitidas) }} %</span>
              <span><i class="p-anulada"></i> Anuladas {{ porcentaje(resumen().anuladas) }} %</span>
            </div>
          } @else {
            <p class="gris sin-ventas">No hay facturas en {{ nombreMes() }}.</p>
          }
        }
      </section>

      <div class="tarjeta">
        <div class="pestanas">
          @for (e of estados; track e.valor) {
            <button [class.activa]="estado() === e.valor" (click)="estado.set(e.valor); buscar()">{{ e.texto }}</button>
          }
        </div>

        <div class="filtros">
          <div class="buscador">
            <app-icono nombre="buscar" [tam]="18" />
            <input class="input" placeholder="Número de factura (ej. 000000634)" [(ngModel)]="numero" (keyup.enter)="buscar()" maxlength="17" />
          </div>
          <label class="fecha-filtro">Desde <input class="input" type="date" [(ngModel)]="desde" (change)="buscar()" /></label>
          <label class="fecha-filtro">Hasta <input class="input" type="date" [(ngModel)]="hasta" (change)="buscar()" /></label>
          <button class="btn btn-secundario" (click)="buscar()">Buscar</button>
          @if (numero || desde || hasta) { <button class="btn btn-secundario" (click)="limpiar()">Limpiar</button> }
        </div>

        @if (cargando()) {
          @for (i of [1, 2, 3, 4, 5]; track i) { <div class="esqueleto" style="height:48px;margin-bottom:8px"></div> }
        } @else if (!resultado()?.data?.length) {
          <div class="vacio"><app-icono nombre="factura" [tam]="40" /><p>No hay facturas con esos filtros.</p></div>
        } @else {
          <div class="desplazable">
            <table class="tabla">
              <thead>
                <tr><th>Número</th><th>Fecha</th><th>Cliente</th><th>Vendedor</th><th>Pago</th><th class="num">Total</th><th>Estado</th></tr>
              </thead>
              <tbody>
                @for (f of resultado()!.data; track f.id) {
                  <tr class="clic" (click)="abrir(f)">
                    <td><span class="mono fuerte">{{ f.numero }}</span></td>
                    <td>{{ f.fecha_emision | fecha }}</td>
                    <td><strong>{{ f.cliente?.nombre }}</strong><br /><span class="gris mono">{{ f.cliente?.identificacion }}</span></td>
                    <td>{{ f.vendedor?.name }}</td>
                    <td>{{ formas[f.forma_pago] }}</td>
                    <td class="num"><strong [class.tachado]="f.estado === 'anulada'">{{ f.total | usd }}</strong></td>
                    <td><span class="pill" [class]="f.estado === 'emitida' ? 'pill-verde' : 'pill-rojo'">{{ f.estado === 'emitida' ? 'Emitida' : 'Anulada' }}</span></td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <div class="paginacion">
            <span class="gris">{{ resultado()!.meta.total }} facturas · página {{ resultado()!.meta.current_page }} de {{ resultado()!.meta.last_page }}</span>
            <div>
              <button class="btn btn-secundario btn-chico" [disabled]="pagina() <= 1" (click)="ir(pagina() - 1)">Anterior</button>
              <button class="btn btn-secundario btn-chico" [disabled]="pagina() >= resultado()!.meta.last_page" (click)="ir(pagina() + 1)">Siguiente</button>
            </div>
          </div>
        }
      </div>
    </div>
  `,
  styles: `
    .migas { margin: 0 0 4px; font-size: 13px; }
    .filtros { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; margin-bottom: 16px; }
    .filtros .buscador { flex: 1; min-width: 240px; }
    .fecha-filtro { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--texto-2); }
    .fecha-filtro .input { width: 150px; }
    .desplazable { overflow-x: auto; }
    .fuerte { font-weight: 600; color: var(--azul); }
    .tachado { text-decoration: line-through; color: var(--texto-2); }
    .paginacion { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding-top: 14px; flex-wrap: wrap; }
    .paginacion div { display: flex; gap: 8px; }

    .resumen-cabecera { display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; }
    .resumen-cabecera h2::first-letter { text-transform: uppercase; }
    .meses { display: flex; gap: 6px; }
    .meses .btn { width: 34px; justify-content: center; font-size: 18px; line-height: 1; }
    .cifras { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; }
    .cifras div { display: flex; flex-direction: column; gap: 4px; }
    .cifras .gris { font-size: 13px; }
    .cifras strong { font-size: 20px; font-variant-numeric: tabular-nums; }
    .cifras strong.grande { font-size: 24px; color: var(--azul); }
    .cifras strong.rojo { color: var(--rojo); }
    .cifras .chico { font-size: 12.5px; }
    .proporcion { display: flex; gap: 3px; height: 10px; border-radius: 5px; overflow: hidden; margin-top: 18px; }
    .proporcion span { flex-basis: 0; }
    .p-emitida { background: var(--verde); } .p-anulada { background: var(--rojo); }
    .leyenda { display: flex; gap: 20px; margin-top: 10px; font-size: 13px; color: var(--texto-2); }
    .leyenda span { display: flex; align-items: center; gap: 6px; }
    .leyenda i { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }
    .sin-ventas { margin: 14px 0 0; font-size: 13.5px; }
    @media (max-width: 700px) { .cifras { grid-template-columns: 1fr 1fr; } }
  `,
})
export class FacturasPage {
  private api = inject(ApiService);
  private router = inject(Router);
  auth = inject(AuthService);

  formas = FORMAS_PAGO;
  estados = [
    { valor: '', texto: 'Todas' },
    { valor: 'emitida', texto: 'Emitidas' },
    { valor: 'anulada', texto: 'Anuladas' },
  ];
  estado = signal('');
  numero = '';
  desde = '';
  hasta = '';
  pagina = signal(1);
  resultado = signal<Paginado<Factura> | null>(null);
  cargando = signal(true);
  error = signal('');

  // Resumen mensual (mes calendario, hora local)
  mes = signal(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  facturasMes = signal<Factura[]>([]);
  cargandoMes = signal(true);
  nombreMes = computed(() => this.mes().toLocaleDateString('es-EC', { month: 'long', year: 'numeric' }));
  esMesActual = computed(() => {
    const h = new Date();
    return this.mes().getFullYear() === h.getFullYear() && this.mes().getMonth() === h.getMonth();
  });
  resumen = computed(() => {
    const emitidas = this.facturasMes().filter((f) => f.estado === 'emitida');
    const anuladas = this.facturasMes().filter((f) => f.estado === 'anulada');
    const vendido = emitidas.reduce((s, f) => s + +f.total, 0);
    return {
      vendido,
      emitidas: emitidas.length,
      anuladas: anuladas.length,
      anulado: anuladas.reduce((s, f) => s + +f.total, 0),
      promedio: emitidas.length ? vendido / emitidas.length : 0,
    };
  });

  constructor() {
    this.cargar();
    this.cargarMes();
  }

  porcentaje(n: number): number {
    const total = this.resumen().emitidas + this.resumen().anuladas;
    return total ? Math.round((n / total) * 100) : 0;
  }

  moverMes(n: number): void {
    const m = this.mes();
    this.mes.set(new Date(m.getFullYear(), m.getMonth() + n, 1));
    this.cargarMes();
  }

  /** Pide un día de más a cada lado (la API filtra en UTC) y se queda con las del mes en hora local. */
  private cargarMes(): void {
    const m = this.mes();
    const inicio = new Date(m.getFullYear(), m.getMonth(), 1);
    const fin = new Date(m.getFullYear(), m.getMonth() + 1, 0);
    const prefijo = diaISO(inicio).slice(0, 7);
    this.cargandoMes.set(true);
    this.api
      .facturasTodas({ desde: diaISO(new Date(inicio.getTime() - 864e5)), hasta: diaISO(new Date(fin.getTime() + 864e5)) })
      .subscribe({
        next: (fs) => {
          this.facturasMes.set(fs.filter((f) => diaLocal(f.fecha_emision).startsWith(prefijo)));
          this.cargandoMes.set(false);
        },
        error: () => {
          this.facturasMes.set([]);
          this.cargandoMes.set(false);
        },
      });
  }

  buscar(): void {
    this.pagina.set(1);
    this.cargar();
  }

  limpiar(): void {
    this.numero = this.desde = this.hasta = '';
    this.buscar();
  }

  ir(n: number): void {
    this.pagina.set(n);
    this.cargar();
  }

  abrir(f: Factura): void {
    this.router.navigate(['/ventas/facturas', f.id]);
  }

  private cargar(): void {
    if (this.desde && this.hasta && this.hasta < this.desde) {
      this.error.set('La fecha «Hasta» no puede ser anterior a «Desde».');
      return;
    }
    this.cargando.set(true);
    this.error.set('');
    const filtros = { numero: this.numero.trim(), estado: this.estado(), desde: this.desde, hasta: this.hasta };
    this.api.facturas(filtros, this.pagina()).subscribe({
      next: (r) => {
        this.resultado.set(r);
        this.cargando.set(false);
      },
      error: (e) => {
        this.error.set(mensajeError(e));
        this.cargando.set(false);
      },
    });
  }
}
