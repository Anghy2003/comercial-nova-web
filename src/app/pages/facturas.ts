import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiService, mensajeError } from '../core/api.service';
import { AuthService } from '../core/auth.service';
import { Factura, Paginado } from '../core/models';
import { Icono } from '../shared/icono';
import { FORMAS_PAGO, FechaPipe, UsdPipe } from '../shared/formato';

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

  constructor() {
    this.cargar();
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
