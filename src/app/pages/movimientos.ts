import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ApiService, mensajeError } from '../core/api.service';
import { AuthService } from '../core/auth.service';
import { Movimiento, Paginado, Producto } from '../core/models';
import { Icono } from '../shared/icono';
import { FechaPipe, TIPOS_MOVIMIENTO } from '../shared/formato';

/** CU-10 Kardex: historial de stock y registro de entradas de mercadería y ajustes. */
@Component({
  selector: 'app-movimientos',
  imports: [FormsModule, RouterLink, Icono, FechaPipe],
  template: `
    <div class="pagina">
      <div class="pagina-cabecera">
        <div>
          <p class="gris migas">Inventario › Movimientos</p>
          <h1>Movimientos de inventario</h1>
        </div>
        @if (auth.puede('inventario.ajustar')) {
          <button class="btn btn-primario" (click)="abrirModal()"><app-icono nombre="mas" [tam]="18" /> Registrar movimiento</button>
        }
      </div>

      @if (exito()) { <div class="aviso aviso-verde"><app-icono nombre="ok" [tam]="18" /> {{ exito() }}</div> }
      @if (error()) { <div class="aviso aviso-rojo">{{ error() }}</div> }

      <div class="tarjeta">
        <div class="pestanas">
          @for (t of tipos; track t.valor) {
            <button [class.activa]="tipo() === t.valor" (click)="tipo.set(t.valor); buscar()">{{ t.texto }}</button>
          }
        </div>

        <div class="filtros">
          <select class="input producto-filtro" [(ngModel)]="productoId" (change)="buscar()" aria-label="Producto">
            <option [ngValue]="null">Todos los productos</option>
            @for (p of productos(); track p.id) { <option [ngValue]="p.id">{{ p.nombre }} ({{ p.codigo }})</option> }
          </select>
          <label class="fecha-filtro">Desde <input class="input" type="date" [(ngModel)]="desde" (change)="buscar()" /></label>
          <label class="fecha-filtro">Hasta <input class="input" type="date" [(ngModel)]="hasta" (change)="buscar()" /></label>
          @if (productoId || desde || hasta) { <button class="btn btn-secundario" (click)="limpiar()">Limpiar</button> }
        </div>

        @if (cargando()) {
          @for (i of [1, 2, 3, 4, 5]; track i) { <div class="esqueleto" style="height:48px;margin-bottom:8px"></div> }
        } @else if (!resultado()?.data?.length) {
          <div class="vacio"><app-icono nombre="inventario" [tam]="40" /><p>No hay movimientos con esos filtros.</p></div>
        } @else {
          <div class="desplazable">
            <table class="tabla">
              <thead>
                <tr><th>Fecha</th><th>Producto</th><th>Tipo</th><th class="num">Cantidad</th><th class="num">Stock después</th><th>Usuario</th><th>Referencia</th></tr>
              </thead>
              <tbody>
                @for (m of resultado()!.data; track m.id) {
                  <tr>
                    <td class="nowrap">{{ m.created_at | fecha }}</td>
                    <td><strong>{{ m.producto?.nombre }}</strong><br /><span class="gris mono">{{ m.producto?.codigo }}</span></td>
                    <td><span class="pill" [class]="info(m.tipo).clase">{{ info(m.tipo).texto }}</span></td>
                    <td class="num"><strong [class.mas]="m.cantidad > 0" [class.menos]="m.cantidad < 0">{{ m.cantidad > 0 ? '+' : '' }}{{ m.cantidad }}</strong></td>
                    <td class="num">{{ m.stock_resultante }}</td>
                    <td>{{ m.usuario?.name }}</td>
                    <td><div class="referencia">
                      @if (m.factura) {
                        <a [routerLink]="['/ventas/facturas', m.factura.id]" class="mono">Factura {{ m.factura.numero }}</a>
                      }
                      @if (m.motivo) { <span class="gris">{{ m.motivo }}</span> }
                    </div></td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <div class="paginacion">
            <span class="gris">{{ resultado()!.meta.total }} movimientos · página {{ resultado()!.meta.current_page }} de {{ resultado()!.meta.last_page }}</span>
            <div>
              <button class="btn btn-secundario btn-chico" [disabled]="pagina() <= 1" (click)="ir(pagina() - 1)">Anterior</button>
              <button class="btn btn-secundario btn-chico" [disabled]="pagina() >= resultado()!.meta.last_page" (click)="ir(pagina() + 1)">Siguiente</button>
            </div>
          </div>
        }
      </div>
    </div>

    @if (modal()) {
      <div class="modal-fondo" (click)="modal.set(false)">
        <form class="modal" role="dialog" aria-modal="true" (click)="$event.stopPropagation()" (ngSubmit)="guardar()">
          <div class="modal-cabecera"><h2>Registrar movimiento</h2>
            <button type="button" class="btn btn-icono btn-secundario" (click)="modal.set(false)" aria-label="Cerrar"><app-icono nombre="cerrar" [tam]="18" /></button>
          </div>
          <div class="modal-cuerpo">
            <div class="pagos">
              <button type="button" [class.activo]="nTipo() === 'entrada'" (click)="nTipo.set('entrada')">Entrada de mercadería</button>
              <button type="button" [class.activo]="nTipo() === 'ajuste'" (click)="nTipo.set('ajuste')">Ajuste de stock</button>
            </div>
            <p class="gris nota">
              @if (nTipo() === 'entrada') { Suma las unidades que llegaron del proveedor. }
              @else { Corrige el stock después de un conteo físico, una pérdida o un producto dañado. }
            </p>

            <div class="campo">
              <label for="producto">Producto *</label>
              <select id="producto" class="input" name="producto" [ngModel]="nProducto()" (ngModelChange)="nProducto.set($event)" required>
                <option [ngValue]="null" disabled>Elige un producto</option>
                @for (p of productos(); track p.id) { <option [ngValue]="p.id">{{ p.nombre }} ({{ p.codigo }}) · stock {{ p.stock }}</option> }
              </select>
            </div>

            <div class="rejilla-2">
              @if (nTipo() === 'ajuste') {
                <div class="campo">
                  <label>Sentido</label>
                  <div class="pagos">
                    <button type="button" [class.activo]="nSigno() === 1" (click)="nSigno.set(1)">Aumentar</button>
                    <button type="button" [class.activo]="nSigno() === -1" (click)="nSigno.set(-1)">Disminuir</button>
                  </div>
                </div>
              }
              <div class="campo">
                <label for="cantidad">Cantidad *</label>
                <input id="cantidad" class="input" type="number" min="1" max="100000" step="1" name="cantidad" [ngModel]="nCantidad()" (ngModelChange)="nCantidad.set($event)" required />
              </div>
            </div>

            <div class="campo">
              <label for="motivo">Motivo {{ nTipo() === 'ajuste' ? '*' : '(opcional)' }}</label>
              <input id="motivo" class="input" name="motivo" [(ngModel)]="nMotivo" maxlength="255"
                [placeholder]="nTipo() === 'entrada' ? 'Ej. Factura de compra 001-002-000123' : 'Ej. Conteo físico de fin de mes'" />
            </div>

            @if (elegido(); as p) {
              <div class="resumen">
                <span>Stock actual <strong>{{ p.stock }}</strong></span>
                <app-icono nombre="flecha-der" [tam]="18" />
                <span>Quedará <strong [class.menos]="quedara() < 0">{{ quedara() }}</strong></span>
              </div>
            }
            @if (errorModal()) { <span class="ayuda-error">{{ errorModal() }}</span> }
          </div>
          <div class="modal-pie">
            <button type="button" class="btn btn-secundario" (click)="modal.set(false)">Cancelar</button>
            <button type="submit" class="btn btn-primario" [disabled]="!valido() || guardando()">{{ guardando() ? 'Guardando…' : 'Registrar' }}</button>
          </div>
        </form>
      </div>
    }
  `,
  styles: `
    .migas { margin: 0 0 4px; font-size: 13px; }
    .filtros { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; margin-bottom: 16px; }
    .producto-filtro { flex: 1; min-width: 240px; max-width: 420px; }
    .fecha-filtro { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--texto-2); }
    .fecha-filtro .input { width: 150px; }
    .desplazable { overflow-x: auto; }
    .nowrap { white-space: nowrap; }
    .mas { color: var(--verde); }
    .menos { color: var(--rojo); }
    .referencia { display: flex; flex-direction: column; gap: 2px; font-size: 13px; max-width: 280px; }
    .tabla td strong { white-space: nowrap; }
    .referencia a { color: var(--azul); font-weight: 600; }
    .paginacion { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding-top: 14px; flex-wrap: wrap; }
    .paginacion div { display: flex; gap: 8px; }
    .pagos { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; background: #eef1f6; padding: 4px; border-radius: 10px; }
    .pagos button { border: 0; background: none; padding: 9px 4px; border-radius: 8px; font: inherit; font-weight: 600; color: var(--texto-2); cursor: pointer; }
    .pagos button.activo { background: var(--azul); color: #fff; }
    .nota { margin: -4px 0 0; font-size: 13px; }
    .resumen { display: flex; align-items: center; gap: 12px; background: #f8f9fb; border-radius: 10px; padding: 12px 14px; color: var(--texto-2); }
    .resumen strong { color: var(--texto); font-size: 18px; margin-left: 4px; }
  `,
})
export class MovimientosPage {
  private api = inject(ApiService);
  auth = inject(AuthService);

  tipos = [
    { valor: '', texto: 'Todos' },
    { valor: 'entrada', texto: 'Entradas' },
    { valor: 'ajuste', texto: 'Ajustes' },
    { valor: 'venta', texto: 'Ventas' },
    { valor: 'anulacion', texto: 'Anulaciones' },
  ];
  productos = signal<Producto[]>([]);
  tipo = signal('');
  productoId: number | null = null;
  desde = '';
  hasta = '';
  pagina = signal(1);
  resultado = signal<Paginado<Movimiento> | null>(null);
  cargando = signal(true);
  error = signal('');
  exito = signal('');

  // Formulario de entrada / ajuste
  modal = signal(false);
  nTipo = signal<'entrada' | 'ajuste'>('entrada');
  nProducto = signal<number | null>(null);
  nCantidad = signal<number | null>(null);
  nSigno = signal<1 | -1>(1);
  nMotivo = '';
  guardando = signal(false);
  errorModal = signal('');

  elegido = computed(() => this.productos().find((p) => p.id === this.nProducto()) ?? null);
  cantidadConSigno = computed(() => {
    const n = Math.trunc(+(this.nCantidad() ?? 0));
    return this.nTipo() === 'entrada' ? n : n * this.nSigno();
  });
  quedara = computed(() => (this.elegido()?.stock ?? 0) + this.cantidadConSigno());
  valido = computed(() => {
    const n = +(this.nCantidad() ?? 0);
    return !!this.nProducto() && Number.isInteger(n) && n >= 1 && n <= 100000 && this.quedara() >= 0;
  });

  constructor() {
    const q = inject(ActivatedRoute).snapshot.queryParamMap;
    const producto = Number(q.get('producto')) || null;
    this.productoId = producto;
    this.cargarProductos();
    this.cargar();
    if (producto && q.get('registrar') && this.auth.puede('inventario.ajustar')) {
      this.abrirModal();
      this.nProducto.set(producto);
    }
  }

  info(tipo: string) {
    return TIPOS_MOVIMIENTO[tipo] ?? { texto: tipo, clase: 'pill-gris' };
  }

  buscar(): void {
    this.pagina.set(1);
    this.cargar();
  }

  limpiar(): void {
    this.productoId = null;
    this.desde = this.hasta = '';
    this.buscar();
  }

  ir(n: number): void {
    this.pagina.set(n);
    this.cargar();
  }

  abrirModal(): void {
    this.nTipo.set('entrada');
    this.nProducto.set(this.productoId);
    this.nCantidad.set(null);
    this.nSigno.set(1);
    this.nMotivo = '';
    this.errorModal.set('');
    this.modal.set(true);
  }

  guardar(): void {
    if (!this.valido()) return;
    if (this.nTipo() === 'ajuste' && !this.nMotivo.trim()) {
      this.errorModal.set('Escribe el motivo del ajuste (por ejemplo, conteo físico).');
      return;
    }
    this.guardando.set(true);
    this.errorModal.set('');
    this.api
      .registrarMovimiento({
        producto_id: this.nProducto()!,
        tipo: this.nTipo(),
        cantidad: this.cantidadConSigno(),
        motivo: this.nMotivo.trim() || null,
      })
      .subscribe({
        next: (m) => {
          this.guardando.set(false);
          this.modal.set(false);
          this.exito.set(`${this.info(m.tipo).texto} registrada: ${m.producto?.nombre} ahora tiene ${m.stock_resultante} unidades.`);
          this.cargarProductos();
          this.buscar();
        },
        error: (e: HttpErrorResponse) => {
          this.guardando.set(false);
          // 409: otro usuario vendió mientras tanto y el ajuste dejaría el stock negativo.
          this.errorModal.set(mensajeError(e));
          if (e.status === 409) this.cargarProductos();
        },
      });
  }

  private cargarProductos(): void {
    this.api.productos().subscribe({ next: (p) => this.productos.set(p), error: () => undefined });
  }

  private cargar(): void {
    if (this.desde && this.hasta && this.hasta < this.desde) {
      this.error.set('La fecha «Hasta» no puede ser anterior a «Desde».');
      return;
    }
    this.cargando.set(true);
    this.error.set('');
    const filtros = { tipo: this.tipo(), producto_id: this.productoId, desde: this.desde, hasta: this.hasta };
    this.api.movimientos(filtros, this.pagina()).subscribe({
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
