import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Observable, catchError, forkJoin, map, of } from 'rxjs';
import { ApiService, mensajeError } from '../core/api.service';
import { AuthService } from '../core/auth.service';
import { Cliente, Factura, Movimiento, Producto } from '../core/models';
import { Icono, iconoCategoria } from '../shared/icono';
import { FORMAS_PAGO, UsdPipe, diaISO, diaLocal, hoyISO, sumarDias, usd } from '../shared/formato';

interface Dia { fecha: string; etiqueta: string; total: number; facturas: number; hoy: boolean }
interface Vendido { producto: Producto | undefined; id: number; nombre: string; unidades: number }

/** RUC del "Consumidor final": no cuenta como cliente que compró. */
const CONSUMIDOR_FINAL = '9999999999999';

/** Montos cortos para el eje del gráfico: 1200 → "$1.200". */
const dineroCorto = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const corto = (n: number) => dineroCorto.format(n).replace('US$', '$');

/** Tope "redondo" del eje (4 líneas guía): 1.130 → 1.200 (paso 300). */
function escala(max: number): { tope: number; paso: number } {
  if (max <= 0) return { tope: 400, paso: 100 };
  const crudo = max / 4;
  const mag = 10 ** Math.floor(Math.log10(crudo));
  const n = crudo / mag;
  const paso = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
  return { tope: paso * 4, paso };
}

/** Inicio (dashboard): resumen, ventas por día, reposición, últimas facturas, más vendidos y formas de pago. */
@Component({
  selector: 'app-inicio',
  imports: [RouterLink, Icono, UsdPipe],
  template: `
    <div class="pagina">
      <header class="cabecera">
        <div>
          <h1>Resumen de la tienda</h1>
          <p>{{ hoy }}</p>
        </div>
        @if (auth.puede('ventas.crear')) {
          <a routerLink="/ventas/nueva" class="btn btn-cobro nueva"><app-icono nombre="mas" [tam]="18" /> Nueva venta</a>
        }
      </header>

      @if (error()) { <div class="aviso aviso-rojo">{{ error() }}</div> }

      <!-- Resumen: una sola franja con 4 datos -->
      <section class="resumen" aria-label="Resumen">
        @if (puedeVentas) {
          <div class="dato">
            <span class="etiqueta">Ventas de hoy</span>
            <span class="cifra">{{ cargando() ? '—' : (vendidoHoy() | usd) }}</span>
            @if (!cargando()) {
              <span class="detalle">
                {{ facturasHoy() }} {{ facturasHoy() === 1 ? 'factura' : 'facturas' }} · ayer {{ vendidoAyer() | usd }}
              </span>
            }
          </div>
          <div class="dato">
            <span class="etiqueta">Últimos 30 días</span>
            <span class="cifra">{{ cargando() ? '—' : (vendidoMes() | usd) }}</span>
            @if (!cargando()) {
              <span class="detalle">{{ delMes().length }} {{ delMes().length === 1 ? 'factura' : 'facturas' }} · ticket promedio {{ ticketPromedio() }}</span>
              @if (vendidoMes() > 0) {
                <svg class="tendencia" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true">
                  <path class="area" [attr.d]="tendencia().area" />
                  <path class="linea" [attr.d]="tendencia().linea" />
                </svg>
              }
            }
          </div>
        }
        <div class="dato">
          <span class="etiqueta">Inventario</span>
          <span class="cifra">{{ cargando() ? '—' : activos().length }} <small>productos activos</small></span>
          @if (!cargando()) {
            <span class="detalle">
              @if (stockBajo().length + agotados().length === 0) {
                Todo con stock suficiente
              } @else {
                <a routerLink="/productos" [queryParams]="{ filtro: 'bajo' }" class="estado naranja">{{ stockBajo().length }} con stock bajo</a> ·
                <a routerLink="/productos" [queryParams]="{ filtro: 'agotados' }" class="estado rojo">{{ agotados().length }} {{ agotados().length === 1 ? 'agotado' : 'agotados' }}</a>
              }
            </span>
          }
        </div>
        @if (auth.puede('clientes.ver')) {
          <div class="dato">
            <span class="etiqueta">Clientes</span>
            <span class="cifra">{{ cargando() ? '—' : clientes().length }} <small>registrados</small></span>
            @if (!cargando() && puedeVentas) {
              <span class="detalle">{{ compraron() }} {{ compraron() === 1 ? 'compró' : 'compraron' }} en los últimos 30 días</span>
            }
          </div>
        }
      </section>

      <!-- Gráfico de ventas + productos por reponer -->
      <div class="fila" [class.uno]="!puedeVentas">
        @if (puedeVentas) {
          <section class="panel">
            <div class="panel-cabecera">
              <div>
                <h2>Ventas por día</h2>
                <p class="sub">
                  @if (!cargando()) {
                    <strong>{{ totalRango() | usd }}</strong> en {{ facturasRango() }} {{ facturasRango() === 1 ? 'factura' : 'facturas' }} · últimos {{ rango() }} días
                  }
                </p>
              </div>
              <div class="segmento" role="group" aria-label="Rango del gráfico">
                <button type="button" [class.activo]="rango() === 7" [attr.aria-pressed]="rango() === 7" (click)="rango.set(7)">7 días</button>
                <button type="button" [class.activo]="rango() === 30" [attr.aria-pressed]="rango() === 30" (click)="rango.set(30)">30 días</button>
              </div>
            </div>
            @if (cargando()) {
              <div class="esqueleto" style="height:250px"></div>
            } @else {
              <div class="grafico" [class.muchas]="rango() === 30">
                <div class="eje" aria-hidden="true">
                  @for (g of guias(); track $index) { <span>{{ g }}</span> }
                </div>
                <div class="area-barras">
                  <div class="guias" aria-hidden="true">@for (g of guias(); track $index) { <i></i> }</div>
                  <div class="barras">
                    @for (d of dias(); track d.fecha) {
                      <div class="columna" [class.hoy]="d.hoy" [title]="d.etiqueta + ': ' + usdTexto(d.total) + ' · ' + d.facturas + (d.facturas === 1 ? ' factura' : ' facturas')">
                        <div class="barra" [style.height.%]="(d.total / escala().tope) * 100"></div>
                        <span class="dia">{{ d.etiqueta }}</span>
                      </div>
                    }
                  </div>
                  @if (totalRango() === 0) {
                    <p class="sin-ventas">Sin ventas en los últimos {{ rango() }} días</p>
                  }
                </div>
              </div>
            }
          </section>
        }

        <section class="panel">
          <div class="panel-cabecera">
            <div><h2>Por reponer</h2><p class="sub">Agotados primero</p></div>
            <a routerLink="/productos" [queryParams]="{ filtro: 'bajo' }" class="ver">Ver todos</a>
          </div>
          @if (cargando()) {
            @for (i of [1, 2, 3, 4, 5]; track i) { <div class="esqueleto" style="height:42px;margin-bottom:10px"></div> }
          } @else if (criticos().length === 0) {
            <p class="vacio-texto">Todo el inventario tiene stock suficiente.</p>
          } @else {
            <ul class="lista">
              @for (p of criticos(); track p.id) {
                <li>
                  <a [routerLink]="['/productos', p.id]" class="fila-item">
                    <div class="foto">
                      @if (p.imagen) { <img [src]="p.imagen" alt="" /> } @else { <app-icono [nombre]="icono(p)" [tam]="18" /> }
                    </div>
                    <div class="texto"><strong>{{ p.nombre }}</strong><span class="mono">{{ p.codigo }}</span></div>
                    <span class="stock" [class.rojo]="p.stock <= 0">{{ p.stock <= 0 ? 'Agotado' : 'Quedan ' + p.stock }}</span>
                  </a>
                </li>
              }
            </ul>
          }
        </section>
      </div>

      <!-- Últimas facturas + más vendidos y formas de pago -->
      @if (puedeVentas || puedeInventario) {
        <div class="fila abajo" [class.uno]="!puedeVentas || !puedeInventario">
          @if (puedeVentas) {
            <section class="panel">
              <div class="panel-cabecera">
                <h2>Últimas facturas</h2>
                <a routerLink="/ventas/facturas" class="ver">Ver todas</a>
              </div>
              @if (cargando()) {
                @for (i of [1, 2, 3, 4]; track i) { <div class="esqueleto" style="height:40px;margin-bottom:10px"></div> }
              } @else if (ultimas().length === 0) {
                <div class="vacio-texto">
                  <p>Todavía no hay facturas.</p>
                  @if (auth.puede('ventas.crear')) { <a routerLink="/ventas/nueva" class="ver">Registrar la primera venta</a> }
                </div>
              } @else {
                <div class="desplazable">
                  <table class="facturas">
                    <thead><tr><th>Factura</th><th>Cliente</th><th>Fecha</th><th class="num">Total</th></tr></thead>
                    <tbody>
                      @for (f of ultimas(); track f.id) {
                        <tr (click)="router.navigate(['/ventas/facturas', f.id])" [class.anulada]="f.estado !== 'emitida'">
                          <td class="mono">{{ numeroCorto(f.numero) }}</td>
                          <td class="recorta">
                            {{ f.cliente?.nombre }}
                            @if (f.estado !== 'emitida') { <span class="marca-anulada">Anulada</span> }
                          </td>
                          <td class="gris">{{ fechaCorta(f.fecha_emision) }}</td>
                          <td class="num"><strong>{{ f.total | usd }}</strong></td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
            </section>
          }

          @if (puedeInventario) {
            <section class="panel">
              <div class="panel-cabecera">
                <div><h2>Más vendidos</h2><p class="sub">Unidades en los últimos 30 días</p></div>
              </div>
              @if (cargando()) {
                @for (i of [1, 2, 3, 4, 5]; track i) { <div class="esqueleto" style="height:40px;margin-bottom:10px"></div> }
              } @else if (masVendidos().length === 0) {
                <p class="vacio-texto">Aún no hay ventas en estos 30 días. Cuando vendas, aquí verás lo que más sale.</p>
              } @else {
                <ol class="lista ranking">
                  @for (v of masVendidos(); track v.id; let i = $index) {
                    <li>
                      <div class="fila-item">
                        <span class="puesto">{{ i + 1 }}</span>
                        <div class="foto">
                          @if (v.producto?.imagen) { <img [src]="v.producto!.imagen" alt="" /> }
                          @else { <app-icono [nombre]="icono(v.producto)" [tam]="18" /> }
                        </div>
                        <div class="texto">
                          <strong>{{ v.nombre }}</strong>
                          <div class="proporcion"><span [style.width.%]="(v.unidades / masVendidos()[0].unidades) * 100"></span></div>
                        </div>
                        <span class="unidades">{{ v.unidades }} u.</span>
                      </div>
                    </li>
                  }
                </ol>
              }

              @if (puedeVentas && !cargando() && vendidoMes() > 0) {
                <div class="pagos">
                  <h3>Formas de pago</h3>
                  <div class="pila" role="img" [attr.aria-label]="'Formas de pago: ' + resumenPagos()">
                    @for (p of pagos(); track p.clave) {
                      @if (p.total > 0) { <span [class]="'tramo fp-' + p.clave" [style.flex-grow]="p.total"></span> }
                    }
                  </div>
                  <ul class="leyenda">
                    @for (p of pagos(); track p.clave) {
                      <li><span [class]="'punto fp-' + p.clave"></span>{{ p.texto }}<strong>{{ p.porcentaje }} %</strong></li>
                    }
                  </ul>
                </div>
              }
            </section>
          }
        </div>
      }
    </div>
  `,
  styles: `
    .pagina { gap: 18px; }

    /* Cabecera */
    .cabecera { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
    .cabecera h1 { margin: 0; font-size: 24px; font-weight: 700; letter-spacing: -0.02em; }
    .cabecera p { margin: 4px 0 0; color: var(--texto-2); font-size: 14px; }
    .nueva { height: 44px; }

    /* Resumen: franja con divisiones finas */
    .resumen {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      background: #fff; border: 1px solid var(--borde); border-radius: 14px; overflow: hidden;
    }
    .dato { position: relative; display: flex; flex-direction: column; gap: 4px; padding: 18px 22px 20px; min-width: 0; border-left: 1px solid var(--borde); margin-left: -1px; }
    .etiqueta { font-size: 13px; font-weight: 500; color: var(--texto-2); }
    .cifra { font-size: 26px; font-weight: 700; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; white-space: nowrap; margin-top: 2px; }
    .cifra small { font-size: 13px; font-weight: 500; color: var(--texto-2); letter-spacing: 0; margin-left: 2px; }
    .detalle { font-size: 12.5px; color: var(--texto-2); line-height: 1.45; }
    .estado { font-weight: 600; text-decoration: none; }
    .estado:hover { text-decoration: underline; }
    .estado.naranja { color: var(--naranja-oscuro); }
    .estado.rojo { color: var(--rojo); }
    .tendencia { position: absolute; right: 20px; top: 20px; width: 84px; height: 26px; overflow: visible; }
    .tendencia .linea { fill: none; stroke: var(--azul); stroke-width: 1.6; vector-effect: non-scaling-stroke; stroke-linejoin: round; }
    .tendencia .area { fill: rgba(31, 58, 104, .08); stroke: none; }

    /* Paneles */
    .fila { display: grid; grid-template-columns: minmax(0, 1.75fr) minmax(0, 1fr); gap: 18px; align-items: stretch; }
    .fila.abajo { grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); }
    .fila.uno { grid-template-columns: 1fr; }
    .panel { background: #fff; border: 1px solid var(--borde); border-radius: 14px; padding: 20px 22px; min-width: 0; display: flex; flex-direction: column; }
    .panel-cabecera { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 16px; }
    .panel h2 { margin: 0; font-size: 15.5px; font-weight: 650; letter-spacing: -0.01em; }
    .sub { margin: 3px 0 0; font-size: 13px; color: var(--texto-2); min-height: 18px; }
    .sub strong { color: var(--texto); font-variant-numeric: tabular-nums; }
    .ver { font-size: 13px; font-weight: 600; color: var(--azul); text-decoration: none; white-space: nowrap; padding-top: 2px; }
    .ver:hover { text-decoration: underline; }
    .vacio-texto { margin: 6px 0 4px; font-size: 13.5px; color: var(--texto-2); line-height: 1.5; }
    .vacio-texto p { margin: 0 0 6px; }

    /* Selector 7 / 30 días */
    .segmento { display: inline-flex; background: #f1f3f7; padding: 3px; border-radius: 9px; flex: none; }
    .segmento button { border: 0; background: none; font: inherit; font-size: 12.5px; font-weight: 600; color: var(--texto-2); padding: 5px 11px; border-radius: 7px; cursor: pointer; }
    .segmento button.activo { background: #fff; color: var(--texto); box-shadow: 0 1px 2px rgba(17, 24, 39, .1); }

    /* Gráfico con eje de montos y líneas guía (CSS, sin librerías) */
    .grafico { display: grid; grid-template-columns: auto 1fr; gap: 10px; flex: 1; min-height: 250px; }
    .eje { display: flex; flex-direction: column; justify-content: space-between; padding-bottom: 24px; font-size: 11px; color: #9aa3b2; text-align: right; font-variant-numeric: tabular-nums; }
    .eje span { line-height: 0; }
    .area-barras { position: relative; min-width: 0; }
    .guias { position: absolute; inset: 0 0 24px 0; display: flex; flex-direction: column; justify-content: space-between; }
    .guias i { display: block; border-top: 1px dashed #e7eaf0; }
    .guias i:last-child { border-top: 1px solid #d9dee6; }
    .barras { position: absolute; inset: 0; display: flex; gap: 12px; padding: 0 4px; }
    .grafico.muchas .barras { gap: 3px; padding: 0; }
    .columna { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; padding-bottom: 24px; position: relative; }
    .barra { width: 100%; max-width: 40px; background: var(--azul); border-radius: 4px 4px 0 0; transition: height .45s cubic-bezier(.2, .7, .2, 1), background .15s; }
    .grafico.muchas .barra { border-radius: 2px 2px 0 0; }
    .columna:hover .barra { background: #2c4f8c; }
    .columna.hoy .barra { background: var(--naranja); }
    .dia { position: absolute; bottom: 2px; font-size: 11.5px; color: var(--texto-2); white-space: nowrap; }
    .columna.hoy .dia { color: var(--texto); font-weight: 700; }
    .grafico.muchas .dia { font-size: 10.5px; }
    .grafico.muchas .columna:not(:nth-child(5n + 1)):not(.hoy) .dia { visibility: hidden; }
    .sin-ventas {
      position: absolute; left: 50%; top: 42%; transform: translate(-50%, -50%); margin: 0; white-space: nowrap;
      font-size: 13px; color: var(--texto-2); background: #fff; padding: 4px 10px;
    }

    /* Listas con foto (por reponer y más vendidos) */
    .lista { list-style: none; margin: 0; padding: 0; }
    .lista li + li { border-top: 1px solid #f0f2f5; }
    .fila-item { display: flex; align-items: center; gap: 12px; padding: 9px 0; color: inherit; text-decoration: none; }
    a.fila-item:hover strong { color: var(--azul); }
    .foto { width: 40px; height: 40px; flex: none; border-radius: 8px; background: #fff; border: 1px solid #eceff3; display: grid; place-items: center; overflow: hidden; color: #9aa6ba; }
    .foto img { width: 100%; height: 100%; object-fit: contain; padding: 3px; box-sizing: border-box; }
    .texto { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; font-size: 13.5px; }
    .texto strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
    .texto .mono { font-size: 11.5px; color: var(--texto-2); }
    .stock { flex: none; font-size: 12.5px; font-weight: 600; color: var(--naranja-oscuro); font-variant-numeric: tabular-nums; }
    .stock.rojo { color: var(--rojo); }
    .puesto { width: 16px; flex: none; text-align: center; font-weight: 600; color: #9aa3b2; font-size: 12.5px; font-variant-numeric: tabular-nums; }
    .proporcion { height: 4px; border-radius: 2px; background: #eef1f5; overflow: hidden; }
    .proporcion span { display: block; height: 100%; background: var(--azul); border-radius: 2px; }
    .unidades { flex: none; font-weight: 700; font-size: 13px; font-variant-numeric: tabular-nums; }

    /* Últimas facturas */
    .desplazable { overflow-x: auto; margin: 0 -4px; }
    .facturas { width: 100%; border-collapse: collapse; font-size: 13.5px; }
    .facturas th { text-align: left; font-size: 12px; font-weight: 600; color: var(--texto-2); padding: 0 4px 10px; border-bottom: 1px solid var(--borde); }
    .facturas td { padding: 12px 4px; border-bottom: 1px solid #f0f2f5; white-space: nowrap; }
    .facturas tr:last-child td { border-bottom: 0; }
    .facturas tbody tr { cursor: pointer; }
    .facturas tbody tr:hover td { background: #fafbfd; }
    .facturas .num { text-align: right; font-variant-numeric: tabular-nums; }
    .facturas .mono { font-size: 12.5px; color: var(--texto-2); }
    .recorta { max-width: 220px; overflow: hidden; text-overflow: ellipsis; }
    .anulada td strong { color: var(--texto-2); text-decoration: line-through; }
    .marca-anulada { margin-left: 6px; font-size: 11.5px; font-weight: 600; color: var(--rojo); }

    /* Formas de pago (debajo de más vendidos) */
    .pagos { margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--borde); }
    .pagos h3 { margin: 0 0 10px; font-size: 13px; font-weight: 600; color: var(--texto-2); }
    .pila { display: flex; height: 8px; border-radius: 4px; overflow: hidden; gap: 2px; }
    .tramo { flex-basis: 0; }
    .fp-efectivo { background: var(--azul); } .fp-tarjeta { background: var(--naranja); } .fp-transferencia { background: #9db0cf; }
    .leyenda { list-style: none; margin: 10px 0 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px 18px; font-size: 13px; color: var(--texto-2); }
    .leyenda li { display: flex; align-items: center; gap: 6px; }
    .leyenda strong { color: var(--texto); font-variant-numeric: tabular-nums; }
    .punto { width: 8px; height: 8px; border-radius: 2px; }

    @media (max-width: 1100px) {
      .fila, .fila.abajo { grid-template-columns: 1fr; }
    }
    @media (max-width: 600px) {
      .cabecera h1 { font-size: 21px; }
      .nueva { width: 100%; justify-content: center; }
      .resumen { grid-template-columns: 1fr 1fr; }
      .dato { padding: 14px 16px 16px; border-top: 1px solid var(--borde); margin-top: -1px; }
      .cifra { font-size: 21px; }
      .cifra small { display: block; margin: 2px 0 0; }
      .tendencia { display: none; }
      .panel { padding: 16px; }
      .grafico { min-height: 210px; }
      .barras { gap: 6px; }
      .panel-cabecera { flex-wrap: wrap; }
      .recorta { max-width: 120px; }
      .facturas th:nth-child(3), .facturas td:nth-child(3) { display: none; }
    }
  `,
})
export class InicioPage {
  private api = inject(ApiService);
  auth = inject(AuthService);
  router = inject(Router);
  puedeVentas = this.auth.puede('ventas.ver');
  puedeInventario = this.auth.puede('inventario.ver');

  productos = signal<Producto[]>([]);
  clientes = signal<Cliente[]>([]);
  facturasMes = signal<Factura[]>([]); // emitidas de los últimos 31 días
  ultimas = signal<Factura[]>([]);
  movimientos = signal<Movimiento[]>([]); // ventas y anulaciones de los últimos 30 días
  cargando = signal(true);
  error = signal('');
  rango = signal<7 | 30>(7);
  usdTexto = usd;

  activos = computed(() => this.productos().filter((p) => p.activo));
  stockBajo = computed(() => this.activos().filter((p) => p.stock > 0 && p.stock <= 5));
  agotados = computed(() => this.activos().filter((p) => p.stock <= 0));
  criticos = computed(() => [...this.agotados(), ...this.stockBajo()].slice(0, 6));

  /** Totales por día local (la API guarda en UTC; se agrupa con la hora de Ecuador del navegador). */
  private porDia = computed(() => {
    const m = new Map<string, { total: number; facturas: number }>();
    for (const f of this.facturasMes()) {
      const d = diaLocal(f.fecha_emision);
      const v = m.get(d) ?? { total: 0, facturas: 0 };
      v.total += +f.total;
      v.facturas++;
      m.set(d, v);
    }
    return m;
  });
  private serie(n: number): Dia[] {
    const hoy = hoyISO();
    return Array.from({ length: n }, (_, i) => {
      const d = sumarDias(i - n + 1);
      const fecha = diaISO(d);
      const v = this.porDia().get(fecha) ?? { total: 0, facturas: 0 };
      const etiqueta = n === 7
        ? d.toLocaleDateString('es-EC', { weekday: 'short' }).replace('.', '').replace(/^./, (c) => c.toUpperCase())
        : d.toLocaleDateString('es-EC', { day: 'numeric', month: 'short' }).replace('.', '');
      return { fecha, etiqueta, total: v.total, facturas: v.facturas, hoy: fecha === hoy };
    });
  }
  dias = computed(() => this.serie(this.rango()));
  escala = computed(() => escala(Math.max(0, ...this.dias().map((d) => d.total))));
  /** Montos de las líneas guía, de arriba hacia abajo. */
  guias = computed(() => {
    const { tope, paso } = this.escala();
    if (this.totalRango() === 0) return ['', '', '', '', corto(0)];
    return [4, 3, 2, 1, 0].map((k) => corto(k * paso)).map((t, i) => (i === 0 ? corto(tope) : t));
  });
  totalRango = computed(() => this.dias().reduce((s, d) => s + d.total, 0));
  facturasRango = computed(() => this.dias().reduce((s, d) => s + d.facturas, 0));
  vendidoHoy = computed(() => this.porDia().get(hoyISO())?.total ?? 0);
  facturasHoy = computed(() => this.porDia().get(hoyISO())?.facturas ?? 0);
  vendidoAyer = computed(() => this.porDia().get(diaISO(sumarDias(-1)))?.total ?? 0);

  /** Línea de tendencia de 30 días para el resumen (coordenadas en un lienzo de 100 × 24). */
  tendencia = computed(() => {
    const s = this.serie(30).map((d) => d.total);
    const max = Math.max(...s) || 1;
    const pts = s.map((v, i) => [(i / (s.length - 1)) * 100, 22 - (v / max) * 20]);
    const linea = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
    return { linea, area: `${linea} L100 24 L0 24 Z` };
  });

  /** Facturas de los últimos 30 días (incluido hoy). */
  delMes = computed(() => {
    const desde = diaISO(sumarDias(-29));
    return this.facturasMes().filter((f) => diaLocal(f.fecha_emision) >= desde);
  });
  vendidoMes = computed(() => this.delMes().reduce((s, f) => s + +f.total, 0));
  ticketPromedio = computed(() => (this.delMes().length ? usd(this.vendidoMes() / this.delMes().length) : usd(0)));
  /** Clientes distintos (sin contar "Consumidor final") que compraron en 30 días. */
  compraron = computed(() => new Set(this.delMes().filter((f) => f.cliente && f.cliente.identificacion !== CONSUMIDOR_FINAL).map((f) => f.cliente!.id)).size);
  pagos = computed(() => {
    const total = this.vendidoMes() || 1;
    return Object.entries(FORMAS_PAGO).map(([clave, texto]) => {
      const t = this.delMes().filter((f) => f.forma_pago === clave).reduce((s, f) => s + +f.total, 0);
      return { clave, texto, total: t, porcentaje: Math.round((t / total) * 100) };
    });
  });
  resumenPagos = computed(() => this.pagos().map((p) => `${p.texto} ${p.porcentaje} %`).join(', '));

  /** Unidades vendidas por producto: ventas menos anulaciones. */
  masVendidos = computed<Vendido[]>(() => {
    const m = new Map<number, Vendido>();
    const porId = new Map(this.productos().map((p) => [p.id, p]));
    for (const mv of this.movimientos()) {
      if (!mv.producto || (mv.tipo !== 'venta' && mv.tipo !== 'anulacion')) continue;
      const v = m.get(mv.producto.id) ?? { id: mv.producto.id, nombre: mv.producto.nombre, producto: porId.get(mv.producto.id), unidades: 0 };
      v.unidades += mv.tipo === 'venta' ? Math.abs(mv.cantidad) : -Math.abs(mv.cantidad);
      m.set(mv.producto.id, v);
    }
    return [...m.values()].filter((v) => v.unidades > 0).sort((a, b) => b.unidades - a.unidades).slice(0, 5);
  });

  hoy = new Date().toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(/^./, (c) => c.toUpperCase());

  icono(p: Producto | undefined) {
    return iconoCategoria(p?.categoria?.nombre ?? '');
  }

  /** "001-001-000000030" → "001-001-30" (sin los ceros de relleno). */
  numeroCorto(numero: string): string {
    const partes = numero.split('-');
    const ultimo = partes.pop() ?? '';
    return [...partes, String(+ultimo || ultimo)].join('-');
  }

  /** "23 nov, 19:25" en la hora local. */
  fechaCorta(valor: string): string {
    const d = new Date(valor);
    if (isNaN(d.getTime())) return valor;
    const dia = d.toLocaleDateString('es-EC', { day: 'numeric', month: 'short' }).replace('.', '');
    const hora = d.toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit', hour12: false });
    return `${dia}, ${hora}`;
  }

  constructor() {
    // Se pide un día de más en cada extremo porque la API filtra por fecha UTC; luego se agrupa por día local.
    const desde = diaISO(sumarDias(-32));
    const hasta = diaISO(sumarDias(1));
    const opcional = <T>(o: Observable<T[]>) => o.pipe(catchError(() => of([] as T[])));
    const peticiones = {
      productos: this.api.productos(),
      clientes: this.auth.puede('clientes.ver') ? opcional(this.api.clientes()) : of([] as Cliente[]),
      mes: this.puedeVentas ? this.api.facturasTodas({ estado: 'emitida', desde, hasta }) : of([] as Factura[]),
      ultimas: this.puedeVentas ? this.api.facturas({}, 1, 8).pipe(map((r) => r.data)) : of([] as Factura[]),
      movimientos: this.puedeInventario ? opcional(this.api.movimientosTodos({ desde: diaISO(sumarDias(-31)), hasta })) : of([] as Movimiento[]),
    };
    forkJoin(peticiones).subscribe({
      next: (r) => {
        this.productos.set(r.productos);
        this.clientes.set(r.clientes);
        this.facturasMes.set(r.mes);
        this.ultimas.set(r.ultimas);
        this.movimientos.set(r.movimientos);
        // Si no hubo ventas en la semana pero sí en el mes, el gráfico abre en 30 días para no mostrarse vacío.
        if (this.totalRango() === 0 && this.vendidoMes() > 0) this.rango.set(30);
        this.cargando.set(false);
      },
      error: (e) => {
        this.error.set(mensajeError(e));
        this.cargando.set(false);
      },
    });
  }
}
