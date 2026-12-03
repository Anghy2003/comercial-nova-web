import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiService, mensajeError } from '../core/api.service';
import { AuthService } from '../core/auth.service';
import { CONSUMIDOR_FINAL, Cliente, ClienteInput, Factura } from '../core/models';
import { Confirmar } from '../shared/confirmar';
import { Icono } from '../shared/icono';
import { FORMAS_PAGO, FechaPipe, TIPOS_IDENTIFICACION, UsdPipe } from '../shared/formato';
import { errorEmail, errorIdentificacion, erroresCampos } from '../shared/validar';

/** CU-05 / CU-07: pantalla para registrar un cliente nuevo o ver y editar su ficha. */
@Component({
  selector: 'app-cliente-editar',
  imports: [FormsModule, RouterLink, Icono, UsdPipe, FechaPipe],
  template: `
    <div class="pagina">
      <div class="pagina-cabecera">
        <div>
          <p class="gris migas"><a routerLink="/clientes">Clientes</a> › {{ esNuevo() ? 'Nuevo cliente' : original()?.nombre }}</p>
          <h1>{{ esNuevo() ? 'Nuevo cliente' : 'Ficha del cliente' }}</h1>
        </div>
        @if (!esNuevo() && auth.puede('clientes.eliminar') && !esConsumidorFinal()) {
          <button class="btn btn-peligro" (click)="eliminar()"><app-icono nombre="basura" [tam]="16" /> Eliminar cliente</button>
        }
      </div>

      @if (error()) { <div class="aviso aviso-rojo">{{ error() }}</div> }
      @if (exito()) { <div class="aviso aviso-verde"><app-icono nombre="ok" [tam]="18" /> {{ exito() }}</div> }
      @if (esConsumidorFinal()) {
        <div class="aviso aviso-azul">Este es el cliente genérico «Consumidor final» que usan las ventas sin datos del comprador. No se puede eliminar.</div>
      }

      @if (cargando()) {
        <div class="esqueleto" style="height:360px"></div>
      } @else {
        <div class="rejilla" [class.sola]="!verCompras()">
        <form class="tarjeta formulario" (ngSubmit)="guardar()" novalidate>
          <div class="tarjeta-cabecera">
            <h2>Información del cliente</h2>
            @if (!esNuevo()) {
              <span class="pill" [class]="datos.activo ? 'pill-verde' : 'pill-gris'">{{ datos.activo ? 'Activo' : 'Inactivo' }}</span>
            }
          </div>
          <div class="rejilla-2">
            <div class="campo">
              <label for="tipo">Tipo de identificación *</label>
              <select id="tipo" class="input" name="tipo" [(ngModel)]="datos.tipo_identificacion" [disabled]="!editable()">
                @for (t of tipos; track t.valor) { <option [value]="t.valor">{{ t.texto }}</option> }
              </select>
            </div>
            <div class="campo">
              <label for="ident">Identificación *</label>
              <input id="ident" class="input mono" name="identificacion" [(ngModel)]="datos.identificacion" [disabled]="!editable()"
                [class.invalido]="mostrar('identificacion')" maxlength="20" inputmode="numeric" />
              @if (mostrar('identificacion')) { <span class="ayuda-error">{{ mostrar('identificacion') }}</span> }
            </div>
            <div class="campo completo">
              <label for="nombre">Nombre o razón social *</label>
              <input id="nombre" class="input" name="nombre" [(ngModel)]="datos.nombre" [disabled]="!editable()" maxlength="255" [class.invalido]="mostrar('nombre')" />
              @if (mostrar('nombre')) { <span class="ayuda-error">{{ mostrar('nombre') }}</span> }
            </div>
            <div class="campo">
              <label for="email">Correo electrónico</label>
              <input id="email" class="input" type="email" name="email" [(ngModel)]="datos.email" [disabled]="!editable()" maxlength="255" [class.invalido]="mostrar('email')" />
              @if (mostrar('email')) { <span class="ayuda-error">{{ mostrar('email') }}</span> }
            </div>
            <div class="campo">
              <label for="tel">Teléfono</label>
              <input id="tel" class="input" name="telefono" [(ngModel)]="datos.telefono" [disabled]="!editable()" maxlength="20" inputmode="tel" />
            </div>
            <div class="campo completo">
              <label for="dir">Dirección</label>
              <input id="dir" class="input" name="direccion" [(ngModel)]="datos.direccion" [disabled]="!editable()" maxlength="255" />
            </div>
            @if (!esNuevo()) {
              <label class="interruptor"><input type="checkbox" name="activo" [(ngModel)]="datos.activo" [disabled]="!editable() || esConsumidorFinal()" /> Cliente activo</label>
            }
          </div>
          <div class="pie">
            <a routerLink="/clientes" class="btn btn-secundario">{{ editable() ? 'Cancelar' : 'Volver' }}</a>
            @if (editable()) {
              <button type="submit" class="btn btn-primario" [disabled]="guardando()">{{ guardando() ? 'Guardando…' : esNuevo() ? 'Registrar cliente' : 'Guardar cambios' }}</button>
            }
          </div>
        </form>

        @if (verCompras()) {
          <div class="compras">
            <section class="tarjeta">
              <div class="tarjeta-cabecera"><h2>Resumen de compras</h2></div>
              @if (cargandoFacturas()) {
                <div class="esqueleto" style="height:64px"></div>
              } @else {
                <div class="cifras">
                  <div><span class="gris">Total comprado</span><strong class="grande">{{ resumen().total | usd }}</strong></div>
                  <div><span class="gris">Facturas</span><strong>{{ resumen().facturas }}</strong></div>
                  <div><span class="gris">Última compra</span><strong>{{ resumen().ultima ? (resumen().ultima | fecha: false) : '—' }}</strong></div>
                </div>
                @if (!auth.puede('ventas.ver_todas')) { <p class="gris nota">Solo cuenta las facturas que tú emitiste.</p> }
              }
            </section>

            <section class="tarjeta">
              <div class="tarjeta-cabecera">
                <h2>Facturas del cliente</h2>
                @if (facturas().length > 10) { <span class="gris chico">Mostrando las 10 más recientes</span> }
              </div>
              @if (cargandoFacturas()) {
                @for (i of [1, 2, 3]; track i) { <div class="esqueleto" style="height:40px;margin-bottom:8px"></div> }
              } @else if (facturas().length === 0) {
                <div class="vacio"><app-icono nombre="factura" [tam]="36" /><p>Este cliente todavía no tiene facturas.</p></div>
              } @else {
                <div class="desplazable">
                  <table class="tabla">
                    <thead><tr><th>Número</th><th>Fecha</th><th>Pago</th><th class="num">Total</th><th>Estado</th></tr></thead>
                    <tbody>
                      @for (f of facturas().slice(0, 10); track f.id) {
                        <tr class="clic" (click)="router.navigate(['/ventas/facturas', f.id])">
                          <td class="mono">{{ f.numero.slice(-9) }}</td>
                          <td class="nowrap">{{ f.fecha_emision | fecha: false }}</td>
                          <td>{{ formas[f.forma_pago] }}</td>
                          <td class="num"><strong [class.tachado]="f.estado === 'anulada'">{{ f.total | usd }}</strong></td>
                          <td><span class="pill" [class]="f.estado === 'emitida' ? 'pill-verde' : 'pill-rojo'">{{ f.estado === 'emitida' ? 'Emitida' : 'Anulada' }}</span></td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
            </section>
          </div>
        }
        </div>
      }
    </div>
  `,
  styles: `
    .migas { margin: 0 0 4px; font-size: 13px; }
    .formulario { display: flex; flex-direction: column; gap: 16px; }
    .rejilla { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 20px; align-items: start; }
    .rejilla.sola { grid-template-columns: minmax(0, 860px); }
    .compras { display: flex; flex-direction: column; gap: 20px; min-width: 0; }
    .cifras { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; }
    .cifras div { display: flex; flex-direction: column; gap: 4px; }
    .cifras .gris { font-size: 13px; }
    .cifras strong { font-size: 18px; font-variant-numeric: tabular-nums; }
    .cifras strong.grande { font-size: 22px; color: var(--azul); }
    .nota { margin: 12px 0 0; font-size: 12.5px; }
    .chico { font-size: 12.5px; }
    .desplazable { overflow-x: auto; }
    .nowrap { white-space: nowrap; }
    .tachado { text-decoration: line-through; color: var(--texto-2); }
    @media (max-width: 1100px) { .rejilla { grid-template-columns: minmax(0, 1fr); } }
    .completo { grid-column: 1 / -1; }
    .pie { display: flex; justify-content: flex-end; gap: 10px; border-top: 1px solid var(--borde); padding-top: 16px; }
  `,
})
export class ClienteEditarPage implements OnInit {
  private api = inject(ApiService);
  router = inject(Router);
  private confirmar = inject(Confirmar);
  auth = inject(AuthService);
  id = input<string>();

  tipos = TIPOS_IDENTIFICACION;
  original = signal<Cliente | null>(null);
  cargando = signal(false);
  guardando = signal(false);
  intentado = signal(false);
  error = signal('');
  exito = signal('');
  erroresApi = signal<Record<string, string>>({});
  esNuevo = computed(() => !this.id());
  esConsumidorFinal = computed(() => this.original()?.identificacion === CONSUMIDOR_FINAL.identificacion);
  editable = computed(() => (this.esNuevo() ? this.auth.puede('clientes.crear') : this.auth.puede('clientes.editar')));
  formas = FORMAS_PAGO;
  facturas = signal<Factura[]>([]);
  cargandoFacturas = signal(true);
  verCompras = computed(() => !this.esNuevo() && this.auth.puede('ventas.ver'));
  resumen = computed(() => {
    const emitidas = this.facturas().filter((f) => f.estado === 'emitida');
    return {
      total: emitidas.reduce((s, f) => s + +f.total, 0),
      facturas: emitidas.length,
      ultima: emitidas[0]?.fecha_emision ?? null, // la API las da de la más nueva a la más antigua
    };
  });
  datos: ClienteInput = { tipo_identificacion: 'CEDULA', identificacion: '', nombre: '', email: '', telefono: '', direccion: '', activo: true };

  ngOnInit(): void {
    if (this.esNuevo()) return;
    if (this.verCompras()) {
      this.api.facturasTodas({ cliente_id: +this.id()! }).subscribe({
        next: (fs) => {
          this.facturas.set(fs);
          this.cargandoFacturas.set(false);
        },
        error: () => this.cargandoFacturas.set(false),
      });
    }
    this.cargando.set(true);
    this.api.cliente(+this.id()!).subscribe({
      next: (c) => this.cargar(c),
      error: (e) => {
        this.error.set(mensajeError(e));
        this.cargando.set(false);
      },
    });
  }

  /** Error a mostrar en un campo: primero las reglas locales (después de intentar guardar), luego las de la API. */
  mostrar(campo: string): string {
    const api = this.erroresApi()[campo];
    if (api) return api;
    if (!this.intentado()) return '';
    if (campo === 'identificacion') return errorIdentificacion(this.datos.tipo_identificacion, this.datos.identificacion);
    if (campo === 'nombre') return this.datos.nombre.trim() ? '' : 'El nombre es obligatorio.';
    if (campo === 'email') return errorEmail(this.datos.email);
    return '';
  }

  guardar(): void {
    this.intentado.set(true);
    this.erroresApi.set({});
    this.error.set('');
    this.exito.set('');
    if (['identificacion', 'nombre', 'email'].some((c) => this.mostrar(c))) return;
    this.guardando.set(true);
    const limpio: ClienteInput = {
      ...this.datos,
      identificacion: this.datos.identificacion.trim(),
      nombre: this.datos.nombre.trim(),
      email: this.datos.email?.trim() || null,
      telefono: this.datos.telefono?.trim() || null,
      direccion: this.datos.direccion?.trim() || null,
    };
    const id = this.id();
    (id ? this.api.actualizarCliente(+id, limpio) : this.api.crearCliente(limpio)).subscribe({
      next: (c) => {
        this.guardando.set(false);
        if (!id) {
          this.router.navigate(['/clientes', c.id], { state: { creado: true } });
          return;
        }
        this.cargar(c);
        this.exito.set('Cambios guardados.');
      },
      error: (e) => {
        this.guardando.set(false);
        const campos = erroresCampos(e);
        if (campos) this.erroresApi.set(campos);
        else this.error.set(mensajeError(e));
      },
    });
  }

  async eliminar(): Promise<void> {
    const c = this.original();
    if (!c) return;
    const si = await this.confirmar.preguntar(
      'Eliminar cliente',
      `¿Seguro que quieres eliminar a «${c.nombre}»? Sus facturas se conservan, pero ya no aparecerá en la lista.`,
    );
    if (!si) return;
    this.api.eliminarCliente(c.id).subscribe({
      next: () => this.router.navigate(['/clientes']),
      error: (e) => this.error.set(mensajeError(e)),
    });
  }

  private cargar(c: Cliente): void {
    this.original.set(c);
    this.datos = { ...c, email: c.email ?? '', telefono: c.telefono ?? '', direccion: c.direccion ?? '' };
    this.cargando.set(false);
    if (history.state?.creado) this.exito.set('Cliente registrado.');
  }
}
