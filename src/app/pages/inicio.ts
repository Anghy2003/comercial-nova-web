import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Observable, catchError, forkJoin, map, of } from 'rxjs';
import { ApiService, mensajeError } from '../core/api.service';
import { AuthService } from '../core/auth.service';
import { Cliente, Factura, Movimiento, Producto } from '../core/models';
import { Icono, iconoCategoria } from '../shared/icono';
import { FORMAS_PAGO, FechaPipe, UsdPipe, diaISO, diaLocal, estadoStock, hoyISO, sumarDias, usd } from '../shared/formato';

interface Dia { fecha: string; etiqueta: string; total: number; facturas: number; hoy: boolean }
interface Vendido { producto: Producto | undefined; id: number; nombre: string; unidades: number }

/** Inicio (dashboard): indicadores, ventas por día, más vendidos, formas de pago y reposición. */
@Component({
  selector: 'app-inicio',
  imports: [RouterLink, Icono, UsdPipe, FechaPipe],
  template: `
    <div class="pagina">
      <div class="pagina-cabecera">
        <div>
          <h1>{{ saludo }}, {{ nombre() }}</h1>
          <p class="gris">{{ hoy }}</p>
        </div>
        @if (auth.puede('ventas.crear')) {
          <a routerLink="/ventas/nueva" class="btn btn-cobro"><app-icono nombre="mas" [tam]="18" /> Nueva venta</a>
        }
      </div>

      @if (error()) { <div class="aviso aviso-rojo">{{ error() }}</div> }

      <!-- Indicadores -->
      <div class="kpis">
        @if (puedeVentas) {
          <div class="tarjeta kpi">
            <div class="kpi-icono" style="background:var(--naranja-suave);color:var(--naranja-oscuro)"><app-icono nombre="ventas" /></div>
            <span class="gris">Vendido hoy</span>
            <span class="kpi-valor">{{ cargando() ? '—' : (vendidoHoy() | usd) }}</span>
            <span class="gris chico">{{ cargando() ? '' : facturasHoy() + (facturasHoy() === 1 ? ' factura emitida' : ' facturas emitidas') }}</span>
          </div>
          <div class="tarjeta kpi">
            <div class="kpi-icono" style="background:var(--azul-suave);color:var(--azul)"><app-icono nombre="grafico" /></div>
            <span class="gris">Últimos 30 días</span>
            <span class="kpi-valor">{{ cargando() ? '—' : (vendidoMes() | usd) }}</span>
            <span class="gris chico">{{ cargando() ? '' : 'Ticket promedio ' + ticketPromedio() }}</span>
          </div>
        }
        <div class="tarjeta kpi">
          <div class="kpi-icono" style="background:var(--azul-suave);color:var(--azul)"><app-icono nombre="productos" /></div>
          <span class="gris">Productos activos</span>
          <span class="kpi-valor">{{ cargando() ? '—' : activos().length }}</span>
        </div>
        <div class="tarjeta kpi">
          <div class="kpi-icono" style="background:var(--naranja-suave);color:var(--naranja-oscuro)"><app-icono nombre="alerta" /></div>
          <span class="gris">Con stock bajo</span>
          <span class="kpi-valor">{{ cargando() ? '—' : stockBajo().length }}</span>
        </div>
        <div class="tarjeta kpi">
          <div class="kpi-icono" style="background:var(--rojo-suave);color:var(--rojo)"><app-icono nombre="caja" /></div>
          <span class="gris">Agotados</span>
          <span class="kpi-valor">{{ cargando() ? '—' : agotados().length }}</span>
        </div>
        @if (auth.puede('clientes.ver')) {
          <div class="tarjeta kpi">
            <div class="kpi-icono" style="background:var(--verde-suave);color:var(--verde)"><app-icono nombre="clientes" /></div>
            <span class="gris">Clientes</span>
            <span class="kpi-valor">{{ cargando() ? '—' : clientes().length }}</span>
          </div>
        }
      </div>

      @if (!cargando() && stockBajo().length + agotados().length > 0) {
        <div class="aviso aviso-naranja alerta">
          <app-icono nombre="alerta" [tam]="18" />
          <span>{{ stockBajo().length + agotados().length }} productos tienen stock bajo o están agotados. Revísalos antes de vender.</span>
          <a routerLink="/productos" [queryParams]="{ filtro: 'bajo' }" class="btn btn-secundario btn-chico">Revisar</a>
        </div>
      }

      <!-- Gráfico de ventas (2/3) + Más vendidos (1/3) -->
      @if (puedeVentas || puedeInventario) {
        <div class="fila-graficos" [class.uno]="!puedeVentas || !puedeInventario">
          @if (puedeVentas) {
            <section class="tarjeta grafico">
              <div class="tarjeta-cabecera">
                <div>
                  <h2>Ventas por día</h2>
                  <p class="gris sub">{{ cargando() ? '' : (totalRango() | usd) + ' en ' + facturasRango() + ' facturas · últimos ' + rango() + ' días' }}</p>
                </div>
                <div class="segmento" role="group" aria-label="Rango del gráfico">
                  <button [class.activo]="rango() === 7" (click)="rango.set(7)">7 días</button>
                  <button [class.activo]="rango() === 30" (click)="rango.set(30)">30 días</button>
                </div>
              </div>
              @if (cargando()) {
                <div class="esqueleto" style="height:220px"></div>
              } @else {
                <div class="barras" [class.muchas]="rango() === 30">
                  @for (d of dias(); track d.fecha) {
                    <div class="columna" [class.hoy]="d.hoy" [title]="d.etiqueta + ': ' + usdTexto(d.total) + ' (' + d.facturas + ' facturas)'">
                      @if (rango() === 7) { <span class="valor">{{ d.total > 0 ? (d.total | usd) : '' }}</span> }
                      <div class="barra" [style.height.%]="maxDia() ? (d.total / maxDia()) * 100 : 0"></div>
                      <span class="dia">{{ d.etiqueta }}</span>
                    </div>
                  }
                </div>
                @if (totalRango() === 0) { <p class="gris vacio-linea">No hubo ventas en estos días.</p> }
              }
            </section>
          }

          @if (puedeInventario) {
            <section class="tarjeta">
              <div class="tarjeta-cabecera">
                <div><h2>Más vendidos</h2><p class="gris sub">Unidades en los últimos 30 días</p></div>
              </div>
              @if (cargando()) {
                @for (i of [1, 2, 3, 4, 5]; track i) { <div class="esqueleto" style="height:44px;margin-bottom:8px"></div> }
              } @else if (masVendidos().length === 0) {
                <div class="vacio"><app-icono nombre="grafico" [tam]="36" /><p>Todavía no hay ventas en este periodo.</p></div>
              } @else {
                <ol class="ranking">
                  @for (v of masVendidos(); track v.id; let i = $index) {
                    <li>
                      <span class="puesto">{{ i + 1 }}</span>
                      <div class="mini">
                        @if (v.producto?.imagen) { <img [src]="v.producto!.imagen" alt="" /> }
                        @else { <app-icono [nombre]="icono(v.producto)" [tam]="18" /> }
                      </div>
                      <div class="rk-texto">
                        <strong>{{ v.nombre }}</strong>
                        <div class="rk-barra"><span [style.width.%]="(v.unidades / masVendidos()[0].unidades) * 100"></span></div>
                      </div>
                      <span class="unidades">{{ v.unidades }} u.</span>
                    </li>
                  }
                </ol>
              }
            </section>
          }
        </div>
      }

      <!-- Formas de pago del mes -->
      @if (puedeVentas && !cargando() && vendidoMes() > 0) {
        <section class="tarjeta">
          <div class="tarjeta-cabecera"><div><h2>Formas de pago</h2><p class="gris sub">Cómo pagaron los clientes en los últimos 30 días</p></div></div>
          <div class="pila" role="img" [attr.aria-label]="'Formas de pago: ' + resumenPagos()">
            @for (p of pagos(); track p.clave) {
              @if (p.total > 0) { <span [class]="'tramo fp-' + p.clave" [style.flex-grow]="p.total"></span> }
            }
          </div>
          <ul class="leyenda">
            @for (p of pagos(); track p.clave) {
              <li><span [class]="'punto fp-' + p.clave"></span>{{ p.texto }} <strong>{{ p.total | usd }}</strong> <span class="gris">· {{ p.porcentaje }} %</span></li>
            }
          </ul>
        </section>
      }

      <div class="fila-tablas" [class.uno]="!puedeVentas">
        @if (puedeVentas) {
          <div class="tarjeta">
            <div class="tarjeta-cabecera"><h2>Últimas facturas</h2><a routerLink="/ventas/facturas" class="btn btn-secundario btn-chico">Ver todas</a></div>
            @if (cargando()) {
              @for (i of [1, 2, 3]; track i) { <div class="esqueleto" style="height:44px;margin-bottom:8px"></div> }
            } @else if (ultimas().length === 0) {
              <div class="vacio"><app-icono nombre="factura" [tam]="36" /><p>Todavía no hay facturas.</p></div>
            } @else {
              <div class="desplazable">
                <table class="tabla">
                  <thead><tr><th>Número</th><th>Fecha</th><th>Cliente</th><th class="num">Total</th><th>Estado</th></tr></thead>
                  <tbody>
                    @for (f of ultimas(); track f.id) {
                      <tr class="clic" (click)="router.navigate(['/ventas/facturas', f.id])">
                        <td class="mono">{{ f.numero.slice(-9) }}</td>
                        <td>{{ f.fecha_emision | fecha }}</td>
                        <td class="recorta">{{ f.cliente?.nombre }}</td>
                        <td class="num"><strong>{{ f.total | usd }}</strong></td>
                        <td><span class="pill" [class]="f.estado === 'emitida' ? 'pill-verde' : 'pill-rojo'">{{ f.estado === 'emitida' ? 'Emitida' : 'Anulada' }}</span></td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          </div>
        }

        <div class="tarjeta">
          <div class="tarjeta-cabecera"><h2>Por reponer</h2><a routerLink="/productos" [queryParams]="{ filtro: 'bajo' }" class="btn btn-secundario btn-chico">Ver todos</a></div>
          @if (cargando()) {
            @for (i of [1, 2, 3]; track i) { <div class="esqueleto" style="height:44px;margin-bottom:8px"></div> }
          } @else if (criticos().length === 0) {
            <div class="vacio"><app-icono nombre="ok" [tam]="36" /><p>Todo el inventario tiene stock suficiente.</p></div>
          } @else {
            <ul class="reponer">
              @for (p of criticos(); track p.id) {
                <li>
                  <div class="mini">
                    @if (p.imagen) { <img [src]="p.imagen" alt="" /> } @else { <app-icono [nombre]="icono(p)" [tam]="18" /> }
                  </div>
                  <div class="rk-texto"><strong>{{ p.nombre }}</strong><span class="gris mono">{{ p.codigo }}</span></div>
                  <span class="pill" [class]="estado(p.stock).clase">{{ estado(p.stock).texto }}</span>
                </li>
              }
            </ul>
          }
        </div>
      </div>
    </div>
  `,
  styles: `
    .kpis { grid-template-columns: repeat(auto-fit, minmax(165px, 1fr)); }
    .kpi-valor { font-size: 24px; white-space: nowrap; }
    .alerta { align-items: center; } .alerta span { flex: 1; }
    .chico { font-size: 12.5px; margin-top: -6px; }
    .sub { margin: 2px 0 0; font-size: 13px; }
    .desplazable { overflow-x: auto; }
    .recorta { max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

    .fila-graficos { display: grid; grid-template-columns: 2fr 1fr; gap: 20px; }
    .fila-tablas { display: grid; grid-template-columns: 3fr 2fr; gap: 20px; align-items: start; }
    .fila-graficos.uno, .fila-tablas.uno { grid-template-columns: 1fr; }
    .fila-graficos > *, .fila-tablas > * { min-width: 0; }
    .tarjeta-cabecera { align-items: flex-start; gap: 12px; }

    /* Selector 7 / 30 días */
    .segmento { display: inline-flex; background: #eef1f6; padding: 3px; border-radius: 9px; flex: none; }
    .segmento button { border: 0; background: none; font: inherit; font-size: 13px; font-weight: 600; color: var(--texto-2); padding: 6px 12px; border-radius: 7px; cursor: pointer; }
    .segmento button.activo { background: #fff; color: var(--texto); box-shadow: 0 1px 2px rgba(17, 24, 39, .08); }

    /* Gráfico de barras hecho con CSS (sin librerías) */
    .barras { height: 230px; display: flex; align-items: stretch; gap: 10px; padding-top: 8px; border-bottom: 1px solid var(--borde); }
    .barras.muchas { gap: 3px; }
    .columna { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; gap: 6px; position: relative; padding-bottom: 26px; }
    .barra { width: 100%; max-width: 56px; min-height: 2px; background: var(--azul); border-radius: 6px 6px 2px 2px; transition: height .4s cubic-bezier(.2, .7, .2, 1), background .15s; }
    .barras.muchas .barra { border-radius: 3px 3px 1px 1px; }
    .columna:hover .barra { background: var(--azul-oscuro); }
    .columna.hoy .barra { background: var(--naranja); }
    .valor { font-size: 11.5px; font-weight: 600; color: var(--texto-2); white-space: nowrap; }
    .dia { position: absolute; bottom: 4px; font-size: 12px; color: var(--texto-2); white-space: nowrap; }
    .columna.hoy .dia { color: var(--naranja-oscuro); font-weight: 700; }
    .barras.muchas .dia { font-size: 10.5px; }
    .barras.muchas .columna:not(:nth-child(5n + 1)):not(.hoy) .dia { visibility: hidden; }
    .vacio-linea { text-align: center; margin: 10px 0 0; font-size: 13px; }

    /* Más vendidos y por reponer */
    .ranking, .reponer { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
    .ranking li, .reponer li { display: flex; align-items: center; gap: 10px; padding: 6px 0; }
    .puesto { width: 22px; flex: none; text-align: center; font-weight: 700; color: var(--texto-2); font-size: 13px; }
    .mini { width: 40px; height: 40px; flex: none; border-radius: 9px; background: #f3f5f9; border: 1px solid var(--borde); display: grid; place-items: center; overflow: hidden; color: #9aa6ba; }
    .mini img { width: 100%; height: 100%; object-fit: contain; background: #fff; }
    .rk-texto { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; font-size: 13.5px; }
    .rk-texto strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
    .rk-texto .mono { font-size: 12px; }
    .rk-barra { height: 5px; border-radius: 3px; background: #eef1f6; overflow: hidden; }
    .rk-barra span { display: block; height: 100%; background: var(--azul); border-radius: 3px; }
    .ranking li:first-child .rk-barra span { background: var(--naranja); }
    .unidades { font-weight: 700; font-size: 13.5px; font-variant-numeric: tabular-nums; flex: none; }

    /* Formas de pago */
    .pila { display: flex; height: 14px; border-radius: 7px; overflow: hidden; gap: 3px; }
    .tramo { flex-basis: 0; }
    .fp-efectivo { background: var(--azul); } .fp-tarjeta { background: var(--naranja); } .fp-transferencia { background: #7c93b8; }
    .leyenda { list-style: none; margin: 14px 0 0; padding: 0; display: flex; flex-wrap: wrap; gap: 10px 28px; font-size: 14px; }
    .leyenda li { display: flex; align-items: center; gap: 7px; }
    .punto { width: 10px; height: 10px; border-radius: 3px; }

    @media (max-width: 1100px) {
      .fila-graficos, .fila-tablas { grid-template-columns: 1fr; }
    }
    @media (max-width: 600px) {
      .barras { height: 190px; gap: 6px; }
      .valor { display: none; }
      .tarjeta-cabecera { flex-wrap: wrap; }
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
  estado = estadoStock;
  usdTexto = usd;

  nombre = computed(() => this.auth.usuario()?.name.split(' ')[0] ?? '');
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
  dias = computed<Dia[]>(() => {
    const n = this.rango();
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
  });
  maxDia = computed(() => Math.max(0, ...this.dias().map((d) => d.total)));
  totalRango = computed(() => this.dias().reduce((s, d) => s + d.total, 0));
  facturasRango = computed(() => this.dias().reduce((s, d) => s + d.facturas, 0));
  vendidoHoy = computed(() => this.porDia().get(hoyISO())?.total ?? 0);
  facturasHoy = computed(() => this.porDia().get(hoyISO())?.facturas ?? 0);

  /** Facturas de los últimos 30 días (incluido hoy). */
  private delMes = computed(() => {
    const desde = diaISO(sumarDias(-29));
    return this.facturasMes().filter((f) => diaLocal(f.fecha_emision) >= desde);
  });
  vendidoMes = computed(() => this.delMes().reduce((s, f) => s + +f.total, 0));
  ticketPromedio = computed(() => (this.delMes().length ? usd(this.vendidoMes() / this.delMes().length) : usd(0)));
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

  saludo = new Date().getHours() < 12 ? 'Buenos días' : new Date().getHours() < 19 ? 'Buenas tardes' : 'Buenas noches';
  hoy = new Date().toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(/^./, (c) => c.toUpperCase());

  icono(p: Producto | undefined) {
    return iconoCategoria(p?.categoria?.nombre ?? '');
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
      ultimas: this.puedeVentas ? this.api.facturas({}, 1, 6).pipe(map((r) => r.data)) : of([] as Factura[]),
      movimientos: this.puedeInventario ? opcional(this.api.movimientosTodos({ desde: diaISO(sumarDias(-31)), hasta })) : of([] as Movimiento[]),
    };
    forkJoin(peticiones).subscribe({
      next: (r) => {
        this.productos.set(r.productos);
        this.clientes.set(r.clientes);
        this.facturasMes.set(r.mes);
        this.ultimas.set(r.ultimas);
        this.movimientos.set(r.movimientos);
        this.cargando.set(false);
      },
      error: (e) => {
        this.error.set(mensajeError(e));
        this.cargando.set(false);
      },
    });
  }
}
