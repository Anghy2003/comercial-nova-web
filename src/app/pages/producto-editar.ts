import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiService, mensajeError } from '../core/api.service';
import { AuthService } from '../core/auth.service';
import { Categoria, Movimiento, Producto, ProductoInput } from '../core/models';
import { Icono, iconoCategoria } from '../shared/icono';
import { prepararImagen } from '../shared/imagen';
import { FechaPipe, TIPOS_MOVIMIENTO, estadoStock, usd } from '../shared/formato';

interface Diferencia {
  campo: string;
  mio: string;
  actual: string;
}

/** CU-06 Crear o editar un producto con bloqueo optimista (P2): si otro usuario guardó antes, la API responde 409. */
@Component({
  selector: 'app-producto-editar',
  imports: [FormsModule, RouterLink, Icono, FechaPipe],
  template: `
    <div class="pagina">
      <div class="pagina-cabecera">
        <div>
          <p class="gris migas"><a routerLink="/productos">Productos</a> › {{ esNuevo() ? 'Nuevo producto' : original()?.nombre }}</p>
          <h1>{{ esNuevo() ? 'Nuevo producto' : 'Editar producto' }}</h1>
        </div>
      </div>

      @if (conflicto(); as c) {
        <div class="aviso aviso-amarillo conflicto">
          <app-icono nombre="alerta" [tam]="20" />
          <div class="conflicto-cuerpo">
            <strong>Otro usuario modificó este producto</strong>
            <span>Alguien guardó cambios mientras lo editabas (ahora va en la versión {{ c.version }}). Tus cambios no se guardaron para no borrar los suyos.</span>
            @if (diferencias().length) {
              <table class="tabla comparacion">
                <thead><tr><th>Campo</th><th>Tu cambio</th><th>Versión actual</th></tr></thead>
                <tbody>
                  @for (d of diferencias(); track d.campo) { <tr><td>{{ d.campo }}</td><td class="mio">{{ d.mio }}</td><td>{{ d.actual }}</td></tr> }
                </tbody>
              </table>
            }
            <div class="acciones">
              <button class="btn btn-secundario btn-chico" routerLink="/productos">Descartar mis cambios</button>
              <button class="btn btn-primario btn-chico" (click)="recargar()"><app-icono nombre="recargar" [tam]="16" /> Recargar datos</button>
            </div>
          </div>
        </div>
      }
      @if (error()) { <div class="aviso aviso-rojo">{{ error() }}</div> }
      @if (exito()) { <div class="aviso aviso-verde"><app-icono nombre="ok" [tam]="18" /> {{ exito() }}</div> }

      @if (cargando()) {
        <div class="esqueleto" style="height:320px"></div>
      } @else {
        <div class="rejilla">
          <div class="principal">
          <form class="tarjeta formulario" (ngSubmit)="guardar()">
            <div class="tarjeta-cabecera">
              <h2>Datos del producto</h2>
              @if (!esNuevo()) { <span class="pill pill-gris">Versión {{ datos.version }}</span> }
            </div>
            <div class="rejilla-2">
              <div class="campo">
                <label>Nombre del producto *</label>
                <input class="input" name="nombre" [(ngModel)]="datos.nombre" required [class.invalido]="errores()['nombre']" />
                @if (errores()['nombre']) { <span class="ayuda-error">{{ errores()['nombre'] }}</span> }
              </div>
              <div class="campo">
                <label>Código *</label>
                <input class="input mono" name="codigo" [(ngModel)]="datos.codigo" required [class.invalido]="errores()['codigo']" />
                @if (errores()['codigo']) { <span class="ayuda-error">{{ errores()['codigo'] }}</span> }
              </div>
              <div class="campo">
                <label>Categoría *</label>
                <select class="input" name="categoria" [(ngModel)]="datos.categoria_id" required>
                  @for (c of categorias(); track c.id) { <option [ngValue]="c.id">{{ c.nombre }}</option> }
                </select>
              </div>
              <div class="campo">
                <label>Precio (USD) *</label>
                <input class="input" type="number" min="0" step="0.01" name="precio" [(ngModel)]="datos.precio" required [class.invalido]="errores()['precio']" />
                @if (errores()['precio']) { <span class="ayuda-error">{{ errores()['precio'] }}</span> }
              </div>
              <div class="campo">
                <label>IVA</label>
                <select class="input" name="iva" [(ngModel)]="datos.porcentaje_iva">
                  <option [ngValue]="15">15 %</option>
                  <option [ngValue]="0">0 %</option>
                </select>
              </div>
              <div class="campo activo">
                <label class="interruptor"><input type="checkbox" name="activo" [(ngModel)]="datos.activo" /> Activo</label>
              </div>
            </div>
            <div class="pie">
              <a routerLink="/productos" class="btn btn-secundario">Cancelar</a>
              <button type="submit" class="btn btn-primario" [disabled]="guardando() || !!conflicto()">{{ guardando() ? 'Guardando…' : 'Guardar cambios' }}</button>
            </div>
          </form>

          @if (!esNuevo() && auth.puede('inventario.ver')) {
            <section class="tarjeta">
              <div class="tarjeta-cabecera">
                <div><h2>Últimos movimientos</h2><p class="gris sub">Entradas, ventas, anulaciones y ajustes de este producto</p></div>
                <a class="btn btn-secundario btn-chico" routerLink="/inventario/kardex" [queryParams]="{ producto: id() }">Ver kardex completo</a>
              </div>
              @if (cargandoMov()) {
                @for (i of [1, 2, 3]; track i) { <div class="esqueleto" style="height:40px;margin-bottom:8px"></div> }
              } @else if (movimientos().length === 0) {
                <p class="gris sin-mov">Este producto todavía no tiene movimientos.</p>
              } @else {
                <div class="desplazable">
                  <table class="tabla">
                    <thead><tr><th>Fecha</th><th>Tipo</th><th>Detalle</th><th class="num">Cantidad</th><th class="num">Stock</th><th>Usuario</th></tr></thead>
                    <tbody>
                      @for (m of movimientos(); track m.id) {
                        <tr>
                          <td class="nowrap">{{ m.created_at | fecha }}</td>
                          <td><span class="pill" [class]="tipos[m.tipo].clase">{{ tipos[m.tipo].texto }}</span></td>
                          <td>
                            @if (m.factura) { <a [routerLink]="['/ventas/facturas', m.factura.id]" class="mono enlace">{{ m.factura.numero }}</a> }
                            @else { <span class="gris">{{ m.motivo || '—' }}</span> }
                          </td>
                          <td class="num" [class.positivo]="m.cantidad > 0" [class.negativo]="m.cantidad < 0"><strong>{{ m.cantidad > 0 ? '+' : '' }}{{ m.cantidad }}</strong></td>
                          <td class="num">{{ m.stock_resultante }}</td>
                          <td class="gris">{{ m.usuario?.name }}</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
            </section>
          }
          </div>

          <div class="lateral">
          <div class="tarjeta foto-tarjeta">
            <h2>Foto del producto</h2>
            <label class="foto" [class.con-foto]="vistaImagen()" (dragover)="$event.preventDefault()" (drop)="soltar($event)">
              @if (vistaImagen(); as src) {
                <img [src]="src" alt="Foto del producto" />
              } @else {
                <app-icono [nombre]="iconoCat()" [tam]="56" />
                <span class="gris">Arrastra una foto o haz clic para elegirla</span>
              }
              <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" (change)="elegir($event)" hidden />
            </label>
            @if (errorFoto()) { <span class="ayuda-error">{{ errorFoto() }}</span> }
            <div class="foto-acciones">
              <label class="btn btn-secundario btn-chico">
                <app-icono nombre="mas" [tam]="16" /> {{ vistaImagen() ? 'Cambiar foto' : 'Subir foto' }}
                <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" (change)="elegir($event)" hidden />
              </label>
              @if (vistaImagen()) { <button type="button" class="btn btn-peligro btn-chico" (click)="quitarFoto()">Quitar</button> }
            </div>
            <p class="gris nota">JPG, PNG o WEBP. Se achica sola a 800 px. Se guarda al presionar «Guardar cambios».</p>
          </div>

          @if (!esNuevo() && original(); as p) {
            <div class="tarjeta stock">
              <h2>Stock</h2>
              <div class="stock-valor"><strong>{{ p.stock }}</strong> unidades</div>
              <span class="pill" [class]="estado(p.stock).clase">{{ estado(p.stock).texto }}</span>
              <div class="barra"><div [style.width.%]="nivel(p.stock)"></div></div>
              <p class="gris nota"><app-icono nombre="ayuda" [tam]="16" /> El stock solo cambia con ventas y movimientos de inventario, no desde este formulario.</p>
              @if (auth.puede('inventario.ajustar')) {
                <a class="btn btn-secundario btn-chico" routerLink="/inventario" [queryParams]="{ producto: p.id, registrar: 1 }"><app-icono nombre="inventario" [tam]="16" /> Registrar entrada o ajuste</a>
              }
            </div>
          } @else if (esNuevo()) {
            <div class="aviso aviso-azul"><app-icono nombre="ayuda" [tam]="18" /> El producto se crea con stock 0. Luego registra su entrada de mercadería en Inventario.</div>
          }
          </div>
        </div>
      }
    </div>
  `,
  styles: `
    .migas { margin: 0 0 4px; font-size: 13px; }
    .rejilla { display: grid; grid-template-columns: 1fr 320px; gap: 20px; align-items: start; }
    .formulario { display: flex; flex-direction: column; gap: 16px; }
    .activo { justify-content: flex-end; }
    .pie { display: flex; justify-content: flex-end; gap: 10px; border-top: 1px solid var(--borde); padding-top: 16px; }
    .lateral, .principal { display: flex; flex-direction: column; gap: 20px; min-width: 0; }
    .sub { margin: 2px 0 0; font-size: 13px; }
    .sin-mov { margin: 0; font-size: 14px; }
    .desplazable { overflow-x: auto; }
    .nowrap { white-space: nowrap; }
    .enlace { color: var(--azul); font-weight: 600; }
    .positivo { color: var(--verde); } .negativo { color: var(--rojo); }
    .foto-tarjeta { display: flex; flex-direction: column; gap: 12px; }
    .foto { aspect-ratio: 1; border: 2px dashed var(--borde); border-radius: 14px; background: #f8f9fb; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 16px; text-align: center; color: #9aa6ba; cursor: pointer; overflow: hidden; font-size: 13px; }
    .foto:hover { border-color: var(--azul); }
    .foto.con-foto { border-style: solid; background: #fff; padding: 0; }
    .foto img { width: 100%; height: 100%; object-fit: contain; }
    .foto-acciones { display: flex; gap: 8px; }
    .stock { display: flex; flex-direction: column; gap: 10px; }
    .stock-valor strong { font-size: 40px; color: var(--azul); }
    .barra { height: 8px; border-radius: 99px; background: #eef1f6; overflow: hidden; }
    .barra div { height: 100%; background: var(--naranja); }
    .nota { display: flex; gap: 6px; font-size: 13px; margin: 0; }
    .conflicto { align-items: flex-start; }
    .conflicto-cuerpo { flex: 1; display: flex; flex-direction: column; gap: 10px; }
    .comparacion { background: #fff; border-radius: 10px; overflow: hidden; }
    .comparacion td { height: 40px; }
    .mio { color: var(--naranja-oscuro); font-weight: 600; }
    .acciones { display: flex; justify-content: flex-end; gap: 8px; }
    @media (max-width: 1000px) { .rejilla { grid-template-columns: 1fr; } }
  `,
})
export class ProductoEditarPage implements OnInit {
  private api = inject(ApiService);
  private router = inject(Router);
  auth = inject(AuthService);
  id = input<string>(); // viene de la ruta /productos/:id

  categorias = signal<Categoria[]>([]);
  original = signal<Producto | null>(null);
  conflicto = signal<Producto | null>(null);
  cargando = signal(true);
  guardando = signal(false);
  error = signal('');
  exito = signal('');
  errores = signal<Record<string, string>>({});
  /** Foto nueva elegida (data URI), null si se quitó, undefined si no se tocó. */
  imagenNueva = signal<string | null | undefined>(undefined);
  errorFoto = signal('');
  vistaImagen = computed(() => (this.imagenNueva() === undefined ? (this.original()?.imagen ?? null) : this.imagenNueva()));
  iconoCat = computed(() => iconoCategoria(this.original()?.categoria?.nombre ?? ''));
  esNuevo = computed(() => !this.id());
  estado = estadoStock;
  tipos = TIPOS_MOVIMIENTO;
  movimientos = signal<Movimiento[]>([]);
  cargandoMov = signal(true);
  datos: ProductoInput = { categoria_id: 0, codigo: '', nombre: '', precio: 0, porcentaje_iva: 15, activo: true, version: 1 };
  private enviado: ProductoInput | null = null;

  diferencias = computed<Diferencia[]>(() => {
    const actual = this.conflicto();
    const mio = this.enviado;
    if (!actual || !mio) return [];
    const lista: Diferencia[] = [];
    if (mio.nombre !== actual.nombre) lista.push({ campo: 'Nombre', mio: mio.nombre, actual: actual.nombre });
    if (mio.codigo !== actual.codigo) lista.push({ campo: 'Código', mio: mio.codigo, actual: actual.codigo });
    if (+mio.precio !== +actual.precio) lista.push({ campo: 'Precio', mio: usd(mio.precio), actual: usd(actual.precio) });
    if (+mio.porcentaje_iva !== +actual.porcentaje_iva) lista.push({ campo: 'IVA', mio: `${mio.porcentaje_iva} %`, actual: `${+actual.porcentaje_iva} %` });
    if (mio.categoria_id !== actual.categoria?.id) lista.push({ campo: 'Categoría', mio: this.nombreCategoria(mio.categoria_id), actual: actual.categoria?.nombre ?? '' });
    if (mio.activo !== actual.activo) lista.push({ campo: 'Activo', mio: mio.activo ? 'Sí' : 'No', actual: actual.activo ? 'Sí' : 'No' });
    return lista;
  });

  ngOnInit(): void {
    this.api.categorias().subscribe({
      next: (c) => {
        this.categorias.set(c);
        if (this.esNuevo()) {
          this.datos.categoria_id = c[0]?.id ?? 0;
          this.cargando.set(false);
        }
      },
      error: (e) => this.error.set(mensajeError(e)),
    });
    if (!this.esNuevo()) {
      this.cargarProducto();
      if (this.auth.puede('inventario.ver')) this.cargarMovimientos();
    }
  }

  /** Los 8 movimientos más recientes del producto (la API los da del más nuevo al más antiguo). */
  private cargarMovimientos(): void {
    this.cargandoMov.set(true);
    this.api.movimientos({ producto_id: +this.id()! }, 1).subscribe({
      next: (r) => {
        this.movimientos.set(r.data.slice(0, 8));
        this.cargandoMov.set(false);
      },
      error: () => this.cargandoMov.set(false),
    });
  }

  recargar(): void {
    this.conflicto.set(null);
    this.enviado = null;
    this.cargarProducto();
  }

  guardar(): void {
    this.guardando.set(true);
    this.error.set('');
    this.exito.set('');
    this.errores.set({});
    const datos: ProductoInput = { ...this.datos, precio: +this.datos.precio, porcentaje_iva: +this.datos.porcentaje_iva };
    // Solo se envía la foto si cambió: así no se manda la imagen completa en cada guardado.
    if (this.imagenNueva() !== undefined) datos.imagen = this.imagenNueva();
    this.enviado = datos;
    const id = this.id();
    const peticion = id ? this.api.actualizarProducto(+id, datos) : this.api.crearProducto(datos);
    peticion.subscribe({
      next: (p) => {
        this.guardando.set(false);
        if (!id) {
          this.router.navigate(['/productos', p.id]);
          return;
        }
        this.cargarDesde(p);
        this.exito.set('Cambios guardados. El producto ahora va en la versión ' + p.version + '.');
      },
      error: (e: HttpErrorResponse) => {
        this.guardando.set(false);
        if (e.status === 409 && id) {
          // P2: alguien guardó antes. Traemos la versión actual para comparar.
          this.api.producto(+id).subscribe((actual) => this.conflicto.set(actual));
        } else if (e.status === 422 && e.error?.errors) {
          const m: Record<string, string> = {};
          for (const [k, v] of Object.entries(e.error.errors as Record<string, string[]>)) m[k] = v[0];
          this.errores.set(m);
        } else this.error.set(mensajeError(e));
      },
    });
  }

  async elegir(e: Event): Promise<void> {
    const input = e.target as HTMLInputElement;
    const archivo = input.files?.[0];
    input.value = '';
    if (archivo) await this.cargarFoto(archivo);
  }

  async soltar(e: DragEvent): Promise<void> {
    e.preventDefault();
    const archivo = e.dataTransfer?.files?.[0];
    if (archivo) await this.cargarFoto(archivo);
  }

  quitarFoto(): void {
    this.errorFoto.set('');
    this.imagenNueva.set(this.original()?.imagen ? null : undefined);
  }

  private async cargarFoto(archivo: File): Promise<void> {
    this.errorFoto.set('');
    try {
      this.imagenNueva.set(await prepararImagen(archivo));
    } catch (err) {
      this.errorFoto.set((err as Error).message);
    }
  }

  nivel(stock: number): number {
    return Math.min(100, (stock / 20) * 100);
  }

  private cargarProducto(): void {
    this.cargando.set(true);
    this.api.producto(+this.id()!).subscribe({
      next: (p) => this.cargarDesde(p),
      error: (e) => {
        this.error.set(mensajeError(e));
        this.cargando.set(false);
      },
    });
  }

  private cargarDesde(p: Producto): void {
    this.original.set(p);
    this.imagenNueva.set(undefined);
    this.datos = {
      categoria_id: p.categoria?.id ?? 0,
      codigo: p.codigo,
      nombre: p.nombre,
      precio: +p.precio,
      porcentaje_iva: +p.porcentaje_iva,
      activo: p.activo,
      version: p.version,
    };
    this.cargando.set(false);
  }

  private nombreCategoria(id: number): string {
    return this.categorias().find((c) => c.id === id)?.nombre ?? '';
  }
}
