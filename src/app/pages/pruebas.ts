import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable } from 'rxjs';
import { ApiService, mensajeError } from '../core/api.service';
import { Producto, PruebaConcurrencia, ResultadoPrueba } from '../core/models';
import { Confirmar } from '../shared/confirmar';
import { Icono } from '../shared/icono';

type Clave = 'venta' | 'edicion';

/** Lo que cambia entre las dos pruebas: textos, valor por defecto y la llamada a la API. */
interface Definicion {
  clave: Clave;
  titulo: string;
  descripcion: string;
  aviso: string;
  porDefecto: number;
  unidad: [string, string]; // singular, plural
}

/** Estado de una prueba en pantalla. */
interface Estado {
  producto: number | null;
  peticiones: number;
  corriendo: boolean;
  segundos: number;
  resultado: PruebaConcurrencia | null;
  error: string;
}

const DEFINICIONES: Definicion[] = [
  {
    clave: 'venta',
    titulo: 'Venta de la última unidad',
    descripcion: 'Varios vendedores intentan vender al mismo tiempo la única unidad que queda de un producto. Solo uno debe lograrlo; los demás deben recibir "stock insuficiente".',
    aviso: 'Cambia datos reales: deja el stock del producto en 0 y registra una factura a nombre de uno de los vendedores.',
    porDefecto: 20,
    unidad: ['venta', 'ventas'],
  },
  {
    clave: 'edicion',
    titulo: 'Edición simultánea',
    descripcion: 'Varios usuarios guardan al mismo tiempo el mismo producto, todos con la misma versión. Solo se debe aceptar un cambio; los demás deben recibir el aviso de que otro usuario lo modificó.',
    aviso: 'Sube en uno la versión del producto. No cambia su precio ni su stock.',
    porDefecto: 10,
    unidad: ['cambio', 'cambios'],
  },
];

/** P1 y P2: ejecuta en el servidor las pruebas de concurrencia de José y muestra qué pasó con cada petición. */
@Component({
  selector: 'app-pruebas',
  imports: [FormsModule, Icono],
  template: `
    <div class="pagina">
      <header class="cabecera">
        <h1>Pruebas de concurrencia</h1>
        <p>
          Comprueban los dos problemas críticos del caso: vender la última unidad y editar el mismo producto a la vez.
          El servidor envía todas las peticiones al mismo tiempo, por la misma API que usa el sistema, y aquí se ve qué pasó con cada una.
        </p>
      </header>

      @if (errorProductos()) { <div class="aviso aviso-rojo">{{ errorProductos() }}</div> }

      @for (d of definiciones; track d.clave) {
        @let e = estado[d.clave]();
        <section class="panel">
          <!-- Izquierda: qué hace y cómo se ejecuta -->
          <div class="control">
            <h2>{{ d.titulo }}</h2>
            <p class="descripcion">{{ d.descripcion }}</p>

            <div class="campo">
              <label [for]="'producto-' + d.clave">Producto</label>
              <select class="input" [id]="'producto-' + d.clave" [ngModel]="e.producto" (ngModelChange)="cambiar(d.clave, { producto: $event })"
                      [disabled]="e.corriendo || !productos().length">
                @for (p of productos(); track p.id) {
                  <option [ngValue]="p.id">{{ p.codigo }} · {{ p.nombre }}</option>
                }
              </select>
            </div>
            <div class="campo">
              <label [for]="'peticiones-' + d.clave">Peticiones al mismo tiempo</label>
              <input class="input" type="number" min="2" max="50" [id]="'peticiones-' + d.clave" [ngModel]="e.peticiones"
                     (ngModelChange)="cambiar(d.clave, { peticiones: $event })" [disabled]="e.corriendo" />
              <span class="ayuda">Entre 2 y 50.</span>
            </div>

            <p class="aviso-datos"><app-icono nombre="alerta" [tam]="16" /> {{ d.aviso }}</p>

            <button type="button" class="btn btn-primario ejecutar" (click)="ejecutar(d)" [disabled]="e.corriendo || !e.producto || !valido(e.peticiones)">
              @if (e.corriendo) { <span class="girando"></span> Enviando {{ e.peticiones }} {{ d.unidad[1] }}… {{ e.segundos }} s }
              @else { <app-icono nombre="rayo" [tam]="17" /> Ejecutar prueba }
            </button>
          </div>

          <!-- Derecha: resultado -->
          <div class="resultado">
            @if (e.error) {
              <div class="aviso aviso-rojo">{{ e.error }}</div>
            } @else if (!e.resultado) {
              <div class="espera">
                <strong>{{ e.corriendo ? 'Ejecutando…' : 'Todavía no se ejecuta' }}</strong>
                <p>Resultado esperado: <b>1</b> petición aceptada y <b>{{ (valido(e.peticiones) ? e.peticiones : d.porDefecto) - 1 }}</b> rechazadas por el control de concurrencia.</p>
              </div>
            } @else {
              @let r = e.resultado!;
              <div class="veredicto" [class.ok]="r.correcta">
                <app-icono [nombre]="r.correcta ? 'ok' : 'alerta'" [tam]="20" />
                <div>
                  <strong>{{ r.correcta ? 'Prueba correcta' : 'Revisar el resultado' }}</strong>
                  <p>
                    {{ r.aceptadas === 1 ? 'Se aceptó' : 'Se aceptaron' }} {{ r.aceptadas }} de {{ r.peticiones }} {{ d.unidad[1] }}
                    @if (d.clave === 'venta') { y el stock pasó de {{ r.stock_inicial }} a {{ r.stock_final }}. }
                    @else { y la versión pasó de {{ r.version_inicial }} a {{ r.version_final }}. }
                    @if (r.errores > 0) {
                      {{ r.errores }} {{ r.errores === 1 ? 'petición terminó' : 'peticiones terminaron' }} con un error del servidor, no por el control de concurrencia.
                    }
                  </p>
                </div>
              </div>

              <dl class="cifras">
                <div><dt>Aceptadas</dt><dd class="verde">{{ r.aceptadas }}</dd></div>
                <div><dt>Rechazadas (409)</dt><dd>{{ r.rechazadas }}</dd></div>
                <div><dt>Errores</dt><dd [class.rojo]="r.errores > 0">{{ r.errores }}</dd></div>
                @if (d.clave === 'venta') {
                  <div><dt>Stock</dt><dd>{{ r.stock_inicial }} → {{ r.stock_final }}</dd></div>
                } @else {
                  <div><dt>Versión</dt><dd>{{ r.version_inicial }} → {{ r.version_final }}</dd></div>
                }
              </dl>
              <p class="producto-usado">
                {{ r.producto.codigo }} · {{ r.producto.nombre }}
                @if (r.facturas?.length) { · factura {{ r.facturas!.join(', ') }} }
              </p>

              <div class="desplazable">
                <table class="detalle">
                  <thead><tr><th class="num">#</th><th>Usuario</th><th>Resultado</th><th>Tiempo</th><th>Respuesta del servidor</th></tr></thead>
                  <tbody>
                    @for (x of ordenados(r); track x.numero) {
                      <tr>
                        <td class="num gris">{{ x.numero }}</td>
                        <td class="recorta">{{ x.usuario.name }}</td>
                        <td><span class="pill" [class]="tipo(x).clase">{{ tipo(x).texto }}</span></td>
                        <td>
                          <div class="tiempo">
                            <span class="barrita"><i [style.width.%]="x.duracion_ms ? (x.duracion_ms / maximo(r)) * 100 : 0"></i></span>
                            <span class="ms">{{ x.duracion_ms === null ? '—' : x.duracion_ms + ' ms' }}</span>
                          </div>
                        </td>
                        <td class="mensaje" [title]="x.mensaje ?? ''">{{ respuesta(x) }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          </div>
        </section>
      }
    </div>
  `,
  styles: `
    .pagina { gap: 18px; }
    .cabecera h1 { margin: 0; font-size: 24px; font-weight: 700; letter-spacing: -0.02em; }
    .cabecera p { margin: 6px 0 0; color: var(--texto-2); font-size: 14px; line-height: 1.55; max-width: 820px; }

    .panel {
      display: grid; grid-template-columns: 320px minmax(0, 1fr); background: #fff; border: 1px solid var(--borde); border-radius: 14px; overflow: hidden;
    }
    .control { padding: 22px; border-right: 1px solid var(--borde); display: flex; flex-direction: column; gap: 14px; background: #fcfcfd; }
    .control h2 { margin: 0; font-size: 16px; font-weight: 650; }
    .descripcion { margin: -6px 0 2px; font-size: 13.5px; color: var(--texto-2); line-height: 1.5; }
    .campo { display: flex; flex-direction: column; gap: 6px; }
    .campo label { font-size: 13px; font-weight: 600; }
    .campo .ayuda { font-size: 12px; color: var(--texto-2); }
    .aviso-datos { display: flex; gap: 8px; align-items: flex-start; margin: 2px 0 0; font-size: 12.5px; line-height: 1.45; color: #7a3f06; }
    .aviso-datos app-icono { flex: none; margin-top: 1px; color: var(--naranja-oscuro); }
    .ejecutar { height: 44px; justify-content: center; margin-top: auto; }
    .girando { width: 15px; height: 15px; border-radius: 50%; border: 2px solid rgba(255,255,255,.4); border-top-color: #fff; animation: girar .8s linear infinite; }
    @keyframes girar { to { transform: rotate(360deg); } }

    .resultado { padding: 22px; min-width: 0; display: flex; flex-direction: column; gap: 14px; }
    .espera { margin: auto 0; text-align: center; color: var(--texto-2); padding: 30px 10px; }
    .espera strong { display: block; color: var(--texto); font-size: 14.5px; margin-bottom: 6px; }
    .espera p { margin: 0; font-size: 13.5px; }
    .espera b { color: var(--texto); }

    .veredicto { display: flex; gap: 12px; align-items: flex-start; padding: 14px 16px; border-radius: 10px; background: var(--naranja-suave); color: #7a3f06; border: 1px solid #f8d2a8; }
    .veredicto.ok { background: var(--verde-suave); color: #14532d; border-color: #b5e4c6; }
    .veredicto app-icono { flex: none; margin-top: 1px; }
    .veredicto strong { font-size: 14.5px; }
    .veredicto p { margin: 3px 0 0; font-size: 13.5px; line-height: 1.5; }

    .cifras { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); margin: 0; border: 1px solid var(--borde); border-radius: 10px; overflow: hidden; }
    .cifras div { padding: 10px 14px; border-left: 1px solid var(--borde); margin-left: -1px; }
    .cifras dt { font-size: 12px; color: var(--texto-2); }
    .cifras dd { margin: 2px 0 0; font-size: 20px; font-weight: 700; font-variant-numeric: tabular-nums; }
    .cifras .verde { color: var(--verde); }
    .cifras .rojo { color: var(--rojo); }
    .producto-usado { margin: -4px 0 0; font-size: 12.5px; color: var(--texto-2); }

    .desplazable { overflow-x: auto; }
    .detalle { width: 100%; border-collapse: collapse; font-size: 13px; }
    .detalle th { text-align: left; font-size: 12px; font-weight: 600; color: var(--texto-2); padding: 0 8px 8px; border-bottom: 1px solid var(--borde); white-space: nowrap; }
    .detalle td { padding: 8px; border-bottom: 1px solid #f0f2f5; white-space: nowrap; }
    .detalle tr:last-child td { border-bottom: 0; }
    .detalle .num { text-align: right; width: 28px; font-variant-numeric: tabular-nums; }
    .recorta { max-width: 170px; overflow: hidden; text-overflow: ellipsis; }
    .tiempo { display: flex; align-items: center; gap: 8px; }
    .barrita { width: 70px; height: 5px; border-radius: 3px; background: #eef1f5; overflow: hidden; flex: none; }
    .barrita i { display: block; height: 100%; background: #9db0cf; border-radius: 3px; }
    .ms { font-variant-numeric: tabular-nums; color: var(--texto-2); font-size: 12.5px; min-width: 56px; }
    .mensaje { max-width: 340px; overflow: hidden; text-overflow: ellipsis; color: var(--texto-2); }

    @media (max-width: 1000px) {
      .panel { grid-template-columns: 1fr; }
      .control { border-right: 0; border-bottom: 1px solid var(--borde); }
    }
    @media (max-width: 600px) {
      .cifras { grid-template-columns: 1fr 1fr; }
      .cifras div { border-top: 1px solid var(--borde); margin-top: -1px; }
      .control, .resultado { padding: 16px; }
      .barrita { display: none; }
      .ms { min-width: 0; }
    }
  `,
})
export class PruebasPage {
  private api = inject(ApiService);
  private confirmar = inject(Confirmar);
  definiciones = DEFINICIONES;
  productos = signal<Producto[]>([]);
  errorProductos = signal('');
  estado: Record<Clave, ReturnType<typeof signal<Estado>>> = {
    venta: signal<Estado>({ producto: null, peticiones: 20, corriendo: false, segundos: 0, resultado: null, error: '' }),
    edicion: signal<Estado>({ producto: null, peticiones: 10, corriendo: false, segundos: 0, resultado: null, error: '' }),
  };
  private relojes: ReturnType<typeof setInterval>[] = [];

  constructor() {
    this.cargarProductos(true);
    inject(DestroyRef).onDestroy(() => this.relojes.forEach(clearInterval));
  }

  /** Solo productos activos (la API rechaza los inactivos). La primera vez elige el primero, como hace la API. */
  private cargarProductos(primeraVez = false): void {
    this.api.productos().subscribe({
      next: (lista) => {
        const activos = lista.filter((p) => p.activo).sort((a, b) => a.id - b.id);
        this.productos.set(activos);
        if (primeraVez && activos.length) {
          for (const d of this.definiciones) this.cambiar(d.clave, { producto: activos[0].id });
        }
      },
      error: (e) => this.errorProductos.set(mensajeError(e)),
    });
  }

  cambiar(clave: Clave, cambios: Partial<Estado>): void {
    this.estado[clave].update((e) => ({ ...e, ...cambios }));
  }

  valido(n: number): boolean {
    return Number.isInteger(+n) && +n >= 2 && +n <= 50;
  }

  async ejecutar(d: Definicion): Promise<void> {
    const e = this.estado[d.clave]();
    const producto = this.productos().find((p) => p.id === e.producto);
    if (!producto || !this.valido(e.peticiones)) return;
    const si = await this.confirmar.preguntar(
      `¿Ejecutar "${d.titulo}"?`,
      `Se enviarán ${e.peticiones} ${d.unidad[1]} al mismo tiempo con ${producto.nombre}. ${d.aviso}`,
      'Ejecutar prueba',
      true,
    );
    if (!si) return;

    this.cambiar(d.clave, { corriendo: true, segundos: 0, resultado: null, error: '' });
    const reloj = setInterval(() => this.cambiar(d.clave, { segundos: this.estado[d.clave]().segundos + 1 }), 1000);
    this.relojes.push(reloj);
    const peticion: Observable<PruebaConcurrencia> = d.clave === 'venta'
      ? this.api.pruebaVentaSimultanea(producto.id, +e.peticiones)
      : this.api.pruebaEdicionSimultanea(producto.id, +e.peticiones);
    peticion.subscribe({
      next: (r) => {
        clearInterval(reloj);
        this.cambiar(d.clave, { corriendo: false, resultado: r });
        this.cargarProductos(); // el stock o la versión cambiaron
      },
      error: (err) => {
        clearInterval(reloj);
        this.cambiar(d.clave, { corriendo: false, error: mensajeError(err) });
      },
    });
  }

  ordenados(r: PruebaConcurrencia): ResultadoPrueba[] {
    return [...r.resultados].sort((a, b) => a.numero - b.numero);
  }

  maximo(r: PruebaConcurrencia): number {
    return Math.max(1, ...r.resultados.map((x) => x.duracion_ms ?? 0));
  }

  tipo(x: ResultadoPrueba): { texto: string; clase: string } {
    if (x.status === 200 || x.status === 201) return { texto: 'Aceptada', clase: 'pill-verde' };
    if (x.status === 409) return { texto: 'Rechazada', clase: 'pill-gris' };
    return { texto: x.status ? `Error ${x.status}` : 'Sin respuesta', clase: 'pill-rojo' };
  }

  /** Texto corto para la tabla (el completo queda en el tooltip). */
  respuesta(x: ResultadoPrueba): string {
    if (x.status === 201 && x.factura) return `Factura ${x.factura}`;
    if (x.status === 200 || x.status === 201) return 'Guardado';
    const m = x.mensaje ?? '';
    if (/database is locked/i.test(m)) return 'La base de datos estaba ocupada (SQLite local)';
    if (/timed out/i.test(m)) return 'El servidor no respondió a tiempo';
    return m;
  }
}
