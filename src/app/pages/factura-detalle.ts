import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService, mensajeError } from '../core/api.service';
import { AuthService } from '../core/auth.service';
import { Factura } from '../core/models';
import { Icono } from '../shared/icono';
import { FORMAS_PAGO, FechaPipe, TIPOS_IDENTIFICACION, UsdPipe } from '../shared/formato';

/** Detalle de una factura (encabezado + detalle), impresión y anulación (devuelve el stock). */
@Component({
  selector: 'app-factura-detalle',
  imports: [FormsModule, RouterLink, Icono, UsdPipe, FechaPipe],
  template: `
    <div class="pagina">
      <div class="pagina-cabecera no-imprimir">
        <div>
          <p class="gris migas"><a routerLink="/ventas/facturas">Facturas</a> › {{ factura()?.numero }}</p>
          <h1>Factura {{ factura()?.numero }}</h1>
        </div>
        @if (factura(); as f) {
          <div class="acciones">
            <button class="btn btn-secundario" (click)="imprimir()"><app-icono nombre="factura" [tam]="18" /> Imprimir</button>
            @if (f.estado === 'emitida' && auth.puede('ventas.anular')) {
              <button class="btn btn-peligro" (click)="abrirAnular()"><app-icono nombre="cerrar" [tam]="18" /> Anular factura</button>
            }
          </div>
        }
      </div>

      @if (exito()) { <div class="aviso aviso-verde no-imprimir"><app-icono nombre="ok" [tam]="18" /> {{ exito() }}</div> }
      @if (error()) { <div class="aviso aviso-rojo no-imprimir">{{ error() }}</div> }

      @if (cargando()) {
        <div class="esqueleto" style="height:520px"></div>
      } @else if (factura(); as f) {
        @if (f.estado === 'anulada') {
          <div class="aviso aviso-rojo"><app-icono nombre="alerta" [tam]="18" /><div><strong>Factura anulada</strong>Las unidades volvieron al inventario. Se conserva como respaldo.</div></div>
        }

        <article class="tarjeta hoja" [class.anulada]="f.estado === 'anulada'">
          <header class="hoja-cabecera">
            <div class="emisor">
              <img src="img/logo.png" alt="Comercial Nova" />
              <p><strong>COMERCIAL NOVA</strong><br />Venta de tecnología<br />Cuenca, Ecuador</p>
            </div>
            <div class="caja-numero">
              <span class="etiqueta">FACTURA</span>
              <strong class="mono">N.º {{ f.numero }}</strong>
              <dl>
                <div><dt>Fecha de emisión</dt><dd>{{ f.fecha_emision | fecha }}</dd></div>
                <div><dt>Forma de pago</dt><dd>{{ formas[f.forma_pago] }}</dd></div>
                <div><dt>Vendedor</dt><dd>{{ f.vendedor?.name }}</dd></div>
                <div><dt>Estado</dt><dd><span class="pill" [class]="f.estado === 'emitida' ? 'pill-verde' : 'pill-rojo'">{{ f.estado === 'emitida' ? 'Emitida' : 'Anulada' }}</span></dd></div>
              </dl>
            </div>
          </header>

          <section class="cliente">
            <span class="etiqueta">CLIENTE</span>
            <div class="cliente-datos">
              <div><dt>Nombre / Razón social</dt><dd>{{ f.cliente?.nombre }}</dd></div>
              <div><dt>{{ tipoIdent(f.cliente?.tipo_identificacion) }}</dt><dd class="mono">{{ f.cliente?.identificacion }}</dd></div>
              @if (f.cliente?.direccion) { <div><dt>Dirección</dt><dd>{{ f.cliente?.direccion }}</dd></div> }
              @if (f.cliente?.telefono) { <div><dt>Teléfono</dt><dd>{{ f.cliente?.telefono }}</dd></div> }
              @if (f.cliente?.email) { <div><dt>Correo</dt><dd>{{ f.cliente?.email }}</dd></div> }
            </div>
          </section>

          <div class="desplazable">
            <table class="tabla detalle">
              <thead>
                <tr><th>Código</th><th>Descripción</th><th class="num">Cant.</th><th class="num">P. unitario</th><th class="num">Desc.</th><th class="num">IVA</th><th class="num">Subtotal</th></tr>
              </thead>
              <tbody>
                @for (d of f.detalles ?? []; track d.id) {
                  <tr>
                    <td class="mono">{{ d.codigo_producto }}</td>
                    <td>{{ d.descripcion }}</td>
                    <td class="num">{{ d.cantidad }}</td>
                    <td class="num">{{ d.precio_unitario | usd }}</td>
                    <td class="num">{{ d.descuento | usd }}</td>
                    <td class="num">{{ +d.porcentaje_iva }} %</td>
                    <td class="num">{{ d.subtotal | usd }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>

          <footer class="hoja-pie">
            <div class="observacion">
              @if (f.observacion) { <span class="etiqueta">OBSERVACIÓN</span><p>{{ f.observacion }}</p> }
            </div>
            <dl class="totales">
              <div><dt>Subtotal IVA 0 %</dt><dd>{{ f.subtotal_iva_0 | usd }}</dd></div>
              <div><dt>Subtotal IVA 15 %</dt><dd>{{ f.subtotal_iva_15 | usd }}</dd></div>
              <div><dt>Descuento</dt><dd>{{ f.descuento | usd }}</dd></div>
              <div><dt>IVA 15 %</dt><dd>{{ f.iva | usd }}</dd></div>
              <div class="total"><dt>TOTAL</dt><dd>{{ f.total | usd }}</dd></div>
            </dl>
          </footer>
        </article>
      }
    </div>

    @if (anulando()) {
      <div class="modal-fondo" (click)="anulando.set(false)">
        <form class="modal" role="dialog" aria-modal="true" (click)="$event.stopPropagation()" (ngSubmit)="anular()">
          <div class="modal-cabecera"><h2>Anular factura {{ factura()?.numero }}</h2>
            <button type="button" class="btn btn-icono btn-secundario" (click)="anulando.set(false)" aria-label="Cerrar"><app-icono nombre="cerrar" [tam]="18" /></button>
          </div>
          <div class="modal-cuerpo">
            <div class="aviso aviso-amarillo"><app-icono nombre="alerta" [tam]="18" /><span>La factura no se borra: queda marcada como <b>anulada</b> y {{ unidades() === 1 ? 'su unidad vuelve' : 'sus ' + unidades() + ' unidades vuelven' }} al inventario. No se puede deshacer.</span></div>
            <div class="campo">
              <label for="motivo">Motivo de la anulación *</label>
              <textarea id="motivo" class="input" name="motivo" rows="3" [(ngModel)]="motivo" maxlength="255" placeholder="Ej. El cliente devolvió el producto" required></textarea>
            </div>
            @if (errorAnular()) { <span class="ayuda-error">{{ errorAnular() }}</span> }
          </div>
          <div class="modal-pie">
            <button type="button" class="btn btn-secundario" (click)="anulando.set(false)">Cancelar</button>
            <button type="submit" class="btn btn-peligro" [disabled]="!motivo.trim() || enviando()">{{ enviando() ? 'Anulando…' : 'Anular factura' }}</button>
          </div>
        </form>
      </div>
    }
  `,
  styles: `
    .migas { margin: 0 0 4px; font-size: 13px; }
    .acciones { display: flex; gap: 10px; flex-wrap: wrap; }
    .hoja { display: flex; flex-direction: column; gap: 24px; padding: 32px; max-width: 980px; }
    .hoja.anulada { position: relative; overflow: hidden; }
    .hoja.anulada::after { content: 'ANULADA'; position: absolute; top: 42%; left: 50%; transform: translate(-50%, -50%) rotate(-18deg); font-size: 88px; font-weight: 800; color: rgba(220, 38, 38, 0.1); letter-spacing: .1em; pointer-events: none; }
    .hoja-cabecera { display: flex; justify-content: space-between; gap: 24px; flex-wrap: wrap; }
    .emisor img { height: 44px; margin-bottom: 10px; }
    .emisor p { margin: 0; color: var(--texto-2); font-size: 13.5px; line-height: 1.5; }
    .emisor strong { color: var(--texto); }
    .caja-numero { border: 1px solid var(--borde); border-radius: 12px; padding: 16px 18px; min-width: 300px; display: flex; flex-direction: column; gap: 6px; }
    .caja-numero > strong { font-size: 18px; color: var(--azul); }
    .etiqueta { font-size: 11px; font-weight: 700; letter-spacing: .08em; color: var(--texto-2); }
    dl { margin: 0; }
    .caja-numero dl { display: flex; flex-direction: column; gap: 4px; margin-top: 6px; }
    .caja-numero dl div { display: flex; justify-content: space-between; gap: 12px; font-size: 13px; }
    dt { color: var(--texto-2); } dd { margin: 0; }
    .cliente { background: #f8f9fb; border-radius: 12px; padding: 14px 18px; display: flex; flex-direction: column; gap: 10px; }
    .cliente-datos { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px 24px; font-size: 14px; }
    .cliente-datos dt { font-size: 12px; }
    .cliente-datos dd { font-weight: 600; }
    .desplazable { overflow-x: auto; }
    .detalle td { height: 44px; }
    .hoja-pie { display: flex; justify-content: space-between; gap: 24px; flex-wrap: wrap; }
    .observacion p { margin: 6px 0 0; max-width: 420px; }
    .totales { width: 300px; display: flex; flex-direction: column; gap: 6px; }
    .totales div { display: flex; justify-content: space-between; }
    .totales dd { font-variant-numeric: tabular-nums; }
    .totales .total { border-top: 2px solid var(--texto); padding-top: 8px; margin-top: 4px; font-size: 18px; font-weight: 700; }
    .totales .total dt { color: var(--texto); }
    textarea.input { height: auto; padding: 10px 12px; resize: vertical; }
    @media (max-width: 700px) { .hoja { padding: 18px; } .caja-numero { min-width: 0; width: 100%; } .totales { width: 100%; } }
  `,
})
export class FacturaDetallePage implements OnInit {
  private api = inject(ApiService);
  auth = inject(AuthService);
  id = input<string>(); // viene de la ruta /ventas/facturas/:id

  formas = FORMAS_PAGO;
  factura = signal<Factura | null>(null);
  cargando = signal(true);
  error = signal('');
  exito = signal('');
  anulando = signal(false);
  enviando = signal(false);
  errorAnular = signal('');
  motivo = '';

  ngOnInit(): void {
    this.cargar();
  }

  tipoIdent(tipo: string | undefined): string {
    return TIPOS_IDENTIFICACION.find((t) => t.valor === tipo)?.texto ?? 'Identificación';
  }

  unidades(): number {
    return (this.factura()?.detalles ?? []).reduce((s, d) => s + d.cantidad, 0);
  }

  imprimir(): void {
    window.print();
  }

  abrirAnular(): void {
    this.motivo = '';
    this.errorAnular.set('');
    this.anulando.set(true);
  }

  anular(): void {
    const f = this.factura();
    if (!f || !this.motivo.trim()) return;
    this.enviando.set(true);
    this.errorAnular.set('');
    this.api.anularFactura(f.id, this.motivo.trim()).subscribe({
      next: (r) => {
        this.enviando.set(false);
        this.anulando.set(false);
        this.factura.set({ ...f, ...r, detalles: r.detalles ?? f.detalles });
        this.exito.set(`La factura ${f.numero} quedó anulada y su stock volvió al inventario.`);
      },
      error: (e: HttpErrorResponse) => {
        this.enviando.set(false);
        if (e.status === 409) {
          // Otro usuario la anuló primero: se muestra el estado real.
          this.anulando.set(false);
          this.error.set(mensajeError(e));
          this.cargar();
        } else this.errorAnular.set(mensajeError(e));
      },
    });
  }

  private cargar(): void {
    this.cargando.set(true);
    this.api.factura(+this.id()!).subscribe({
      next: (f) => {
        this.factura.set(f);
        this.cargando.set(false);
      },
      error: (e: HttpErrorResponse) => {
        this.error.set(e.status === 404 ? 'La factura no existe o no tienes permiso para verla.' : mensajeError(e));
        this.cargando.set(false);
      },
    });
  }
}
