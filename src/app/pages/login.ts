import { Component, DestroyRef, ElementRef, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { mensajeError } from '../core/api.service';
import { Icono } from '../shared/icono';

/** Un producto de la vitrina animada del login (fotos oficiales sin fondo, en public/img/login). */
interface Escena {
  img: string;
  linea1: string;
  linea2: string;
  nombre: string;
  color: string;
  /** Forma de la mancha de color (border-radius) y cuánto gira. */
  forma: string;
  giro: number;
  /** Posición y tamaño del producto: % del ancho de la escena, con tope en vh (computadora) y px (celular). */
  x: number;
  y: number;
  ancho: number;
  tope: number;
  topeCel: number;
  /** Accesorio pequeño que acompaña al producto (opcional). */
  acc?: { img: string; x: number; y: number; ancho: number; giro: number };
  /** Esfera grande (adelante), esfera chica (atrás) y cápsula blanca. */
  esferaG: { x: number; y: number; t: number; c: string };
  esferaC: { x: number; y: number; t: number; c: string };
  capsula: { x: number; y: number; giro: number };
}

const ESCENAS: Escena[] = [
  // Orden pensado para que el color cambie a uno vecino (amarillo → coral → violeta → azul → turquesa) y no pase por gris.
  {
    img: 'lap-005', linea1: 'MacBook', linea2: 'Air M2', nombre: 'MacBook Air 13" M2',
    color: '#ffbf3f', forma: '30% 44% 40% 36% / 34% 38% 46% 40%', giro: -4,
    x: 58, y: 55, ancho: 66, tope: 82, topeCel: 250,
    acc: { img: 'acc-001', x: 23, y: 76, ancho: 11, giro: -22 },
    esferaG: { x: 84, y: 74, t: 92, c: '#f59e0b' }, esferaC: { x: 55, y: 13, t: 46, c: '#f9a8d4' }, capsula: { x: 13, y: 56, giro: -32 },
  },
  {
    img: 'cel-003', linea1: 'Redmi', linea2: 'Note 13', nombre: 'Xiaomi Redmi Note 13',
    color: '#ff7a6b', forma: '36% 42% 30% 46% / 42% 32% 44% 36%', giro: -6,
    x: 60, y: 54, ancho: 38, tope: 40, topeCel: 150,
    acc: { img: 'acc-003', x: 84, y: 26, ancho: 17, giro: 16 },
    esferaG: { x: 22, y: 74, t: 86, c: '#fcd34d' }, esferaC: { x: 46, y: 9, t: 40, c: '#fecdd3' }, capsula: { x: 12, y: 50, giro: -42 },
  },
  {
    img: 'lap-006', linea1: 'Acer', linea2: 'Nitro V', nombre: 'Acer Nitro V 15 RTX 4050',
    color: '#8b6bff', forma: '34% 40% 36% 44% / 40% 36% 44% 32%', giro: -3,
    x: 59, y: 55, ancho: 60, tope: 76, topeCel: 235,
    acc: { img: 'aud-001', x: 20, y: 72, ancho: 19, giro: -14 },
    esferaG: { x: 86, y: 72, t: 86, c: '#fb7185' }, esferaC: { x: 76, y: 12, t: 40, c: '#67e8f9' }, capsula: { x: 82, y: 50, giro: 30 },
  },
  {
    img: 'aud-002', linea1: 'Sony', linea2: 'XM5', nombre: 'Sony WH-1000XM5',
    color: '#5b7cfa', forma: '42% 30% 44% 34% / 36% 44% 34% 42%', giro: 5,
    x: 60, y: 52, ancho: 42, tope: 44, topeCel: 150,
    esferaG: { x: 25, y: 72, t: 84, c: '#fbbf24' }, esferaC: { x: 82, y: 16, t: 40, c: '#c7d2fe' }, capsula: { x: 86, y: 62, giro: 24 },
  },
  {
    img: 'aud-003', linea1: 'JBL', linea2: 'Flip 6', nombre: 'Parlante JBL Flip 6',
    color: '#2fd3b9', forma: '40% 34% 42% 38% / 30% 42% 38% 44%', giro: 3,
    x: 60, y: 53, ancho: 21, tope: 21, topeCel: 66,
    esferaG: { x: 80, y: 70, t: 78, c: '#5eead4' }, esferaC: { x: 40, y: 11, t: 42, c: '#fda4af' }, capsula: { x: 15, y: 58, giro: -26 },
  },
];

/** Cada cuánto cambia el producto de la vitrina (ms). */
const INTERVALO = 3600;

/** CU-01 Iniciar sesión: correo y contraseña; la API devuelve un token (Sanctum). */
@Component({
  selector: 'app-login',
  imports: [FormsModule, Icono],
  template: `
    <div class="pantalla" [style.--color]="escenas[actual()].color" [style.--dur]="intervalo + 'ms'">
      <!-- Izquierda: vitrina animada con productos de la tienda -->
      <section class="escena" (mouseenter)="sobre.set(true)" (mouseleave)="sobre.set(false)">
        <div class="visual" aria-hidden="true">
          <div class="mancha"
               [style.background-color]="escenas[actual()].color"
               [style.color]="escenas[actual()].color"
               [style.border-radius]="escenas[actual()].forma"
               [style.transform]="'rotate(' + escenas[actual()].giro + 'deg)'"></div>
          <img class="logo-blanco" src="img/logo-blanco.png" alt="" />

          @for (e of escenas; track e.img; let i = $index) {
            <div class="titulo" [class.activo]="i === actual()" [class.sale]="i === anterior()">
              <span class="l1">{{ e.linea1 }}</span>
              <span class="l2">{{ e.linea2 }}</span>
            </div>
          }

          <!-- Esfera chica y cápsula: van detrás del producto -->
          <span class="esfera chica" [style.left.%]="escenas[actual()].esferaC.x" [style.top.%]="escenas[actual()].esferaC.y"
                [style.--t]="escenas[actual()].esferaC.t" [style.--c]="escenas[actual()].esferaC.c"></span>
          <span class="capsula" [style.left.%]="escenas[actual()].capsula.x" [style.top.%]="escenas[actual()].capsula.y"
                [style.transform]="'translate(-50%, -50%) rotate(' + escenas[actual()].capsula.giro + 'deg)'"><i></i></span>
          <span class="nube"></span>

          @for (e of escenas; track e.img; let i = $index) {
            <div class="producto" [style.left.%]="e.x" [style.top.%]="e.y"
                 [style.--ancho]="e.ancho + '%'" [style.--tope]="e.tope + 'vh'" [style.--tope-cel]="e.topeCel + 'px'">
              <div class="mueve" [class.activo]="i === actual()" [class.sale]="i === anterior()">
                <div class="flota"><img [src]="'img/login/' + e.img + '.webp'" alt="" decoding="async" /></div>
                <div class="sombra"></div>
              </div>
            </div>
            @if (e.acc; as a) {
              <div class="producto acc" [style.left.%]="a.x" [style.top.%]="a.y" [style.--ancho]="a.ancho + '%'">
                <div class="mueve" [class.activo]="i === actual()" [class.sale]="i === anterior()">
                  <div class="flota lenta"><img [src]="'img/login/' + a.img + '.webp'" alt="" decoding="async" [style.transform]="'rotate(' + a.giro + 'deg)'" /></div>
                </div>
              </div>
            }
          }

          <!-- Esfera grande: adelante y un poco desenfocada, como en una foto -->
          <span class="esfera grande" [style.left.%]="escenas[actual()].esferaG.x" [style.top.%]="escenas[actual()].esferaG.y"
                [style.--t]="escenas[actual()].esferaG.t" [style.--c]="escenas[actual()].esferaG.c"></span>
        </div>

        <nav class="miniaturas" aria-label="Productos de la tienda">
          @for (e of escenas; track e.img; let i = $index) {
            <button type="button" class="mini" [class.activo]="i === actual()" [class.quieto]="pausado()" (click)="ir(i)"
                    [attr.aria-label]="e.nombre" [attr.aria-current]="i === actual() ? 'true' : null">
              <img [src]="'img/login/' + e.img + '.webp'" alt="" />
            </button>
          }
          <span class="separador"></span>
          <button type="button" class="pausa" (click)="detenido.set(!detenido())"
                  [attr.aria-label]="detenido() ? 'Reanudar la animación' : 'Pausar la animación'" [attr.aria-pressed]="detenido()">
            @if (detenido()) { <span class="play"></span> } @else { <span class="barras"></span> }
          </button>
        </nav>
      </section>

      <!-- Derecha: formulario -->
      <section class="lado-form">
        <header class="arriba">
          <img src="img/logo.png" alt="Comercial Nova" class="logo" />
          <span class="solo"><app-icono nombre="escudo" [tam]="14" /> Solo empleados</span>
        </header>

        <form (ngSubmit)="ingresar()" class="formulario">
          <div class="titulos">
            <h1>Bienvenido a<br />Comercial Nova</h1>
            <p>Ingresa con el correo de empleado que te dio el administrador.</p>
          </div>

          @if (expirada) {
            <div class="aviso aviso-azul"><app-icono nombre="candado" [tam]="18" /> Tu sesión terminó. Vuelve a ingresar.</div>
          }
          @if (error()) {
            <div class="aviso aviso-rojo" role="alert"><app-icono nombre="alerta" [tam]="18" /> {{ error() }}</div>
          }

          <div class="campo">
            <label for="email">Correo electrónico</label>
            <div class="caja" [class.mal]="faltaCorreo()">
              <app-icono class="icono-campo" nombre="correo" [tam]="19" />
              <input #correo id="email" class="dato" type="email" name="email" [(ngModel)]="email" required autocomplete="username" placeholder="nombre@comercialnova.ec"
                     (input)="faltaCorreo.set(false)" />
            </div>
          </div>

          <div class="campo">
            <label for="clave">Contraseña</label>
            <div class="caja" [class.mal]="faltaClave()">
              <app-icono class="icono-campo" nombre="candado" [tam]="19" />
              <input id="clave" class="dato" (input)="faltaClave.set(false)" [type]="verClave() ? 'text' : 'password'" name="password" [(ngModel)]="password" required
                     autocomplete="current-password" placeholder="Escribe tu contraseña" (keyup)="revisarMayus($event)" (keydown)="revisarMayus($event)" (blur)="mayus.set(false)" />
              <button type="button" class="ver" (click)="verClave.set(!verClave())" [class.activo]="verClave()"
                      [attr.aria-label]="verClave() ? 'Ocultar contraseña' : 'Mostrar contraseña'" [attr.aria-pressed]="verClave()">
                <app-icono nombre="ojo" [tam]="18" />
              </button>
            </div>
            @if (mayus()) {
              <span class="mayus"><app-icono nombre="alerta" [tam]="14" /> Las mayúsculas están activadas</span>
            }
          </div>

          <div class="fila-opciones">
            <label class="recordar">
              <input type="checkbox" name="recordar" [(ngModel)]="recordar" />
              Recordarme en este equipo
            </label>
            <button type="button" class="olvido" (click)="ayudaClave.set(!ayudaClave())" [attr.aria-expanded]="ayudaClave()">¿Olvidaste tu contraseña?</button>
          </div>
          @if (ayudaClave()) {
            <div class="aviso aviso-azul ayuda">
              <app-icono nombre="ayuda" [tam]="18" />
              <span>Pide al administrador que te asigne una contraseña nueva desde <strong>Configuración › Usuarios</strong>. Por seguridad, las cuentas solo las gestiona él.</span>
            </div>
          }

          <button class="ingresar" type="submit" [disabled]="cargando()">
            @if (cargando()) {
              <span class="girando"></span> Ingresando…
            } @else {
              Ingresar
            }
          </button>
        </form>

        <footer class="pie">© 2026 Comercial Nova · Cuenca, Ecuador</footer>
      </section>
    </div>
  `,
  styles: `
    :host { display: block; }
    @property --c { syntax: '<color>'; inherits: true; initial-value: #ffffff; }
    @property --giro { syntax: '<angle>'; inherits: false; initial-value: 0deg; }

    .pantalla {
      min-height: 100vh; min-height: 100dvh; display: grid; grid-template-columns: minmax(0, 1.12fr) minmax(440px, 1fr);
      background: linear-gradient(180deg, #ffffff 58%, #eceef3 100%);
    }

    /* ================= ESCENA ================= */
    .escena { position: relative; min-width: 0; overflow: hidden; }
    .visual { position: absolute; inset: 0; }
    .mancha {
      position: absolute; left: -7%; top: -9%; width: 86%; height: 80%;
      background-image: radial-gradient(120% 90% at 18% 8%, rgba(255, 255, 255, .38), transparent 55%);
      box-shadow: 0 60px 90px -50px currentColor;
      transition: background-color .9s ease, color .9s ease, border-radius 1.1s cubic-bezier(.5, 0, .2, 1), transform 1.1s cubic-bezier(.5, 0, .2, 1);
    }
    .logo-blanco { position: absolute; left: 7%; top: 5.5%; height: 30px; z-index: 2; }

    /* Nombre grande: entra desde la derecha y sale por la izquierda, desenfocándose */
    .titulo {
      position: absolute; left: 7%; top: 15%; z-index: 2; display: flex; flex-direction: column; color: #fff;
      opacity: 0; transform: translateX(26%); filter: blur(10px);
      transition: opacity .55s ease, transform .9s cubic-bezier(.2, .8, .2, 1), filter .7s ease;
    }
    .titulo.activo { opacity: 1; transform: none; filter: none; transition-delay: .18s; }
    .titulo.sale { opacity: 0; transform: translateX(-42%); filter: blur(12px); transition-delay: 0s; transition-duration: .5s, .7s, .5s; }
    .l1, .l2 { font-size: clamp(46px, min(6.4vw, 11.5vh), 108px); font-weight: 800; line-height: .94; letter-spacing: -0.045em; white-space: nowrap; }

    /* Producto: vuela desde arriba a la derecha, se asienta y queda flotando */
    .producto { position: absolute; z-index: 3; width: min(var(--ancho), var(--tope, 100vh)); transform: translate(-50%, -50%); pointer-events: none; }
    .producto.acc { z-index: 4; }
    .mueve {
      position: relative; opacity: 0; transform: translate(42%, -46%) rotate(16deg) scale(.7); filter: blur(16px);
      transition: opacity .5s ease, transform 1s cubic-bezier(.16, .84, .24, 1), filter .8s ease;
    }
    .mueve.activo { opacity: 1; transform: none; filter: none; transition-delay: .1s; }
    .acc .mueve.activo { transition-delay: .32s; }
    .mueve.sale { opacity: 0; transform: translate(-36%, 32%) rotate(-12deg) scale(.84); filter: blur(12px); transition-delay: 0s; transition-duration: .45s, .7s, .5s; }
    .flota { animation: flotar 5.2s ease-in-out infinite; }
    .flota.lenta { animation-duration: 6.4s; animation-delay: -1.4s; }
    .flota img { display: block; width: 100%; height: auto; filter: drop-shadow(0 18px 22px rgba(17, 24, 39, .18)); }
    .sombra {
      position: absolute; left: 14%; right: 14%; bottom: -9%; height: 22px; border-radius: 50%;
      background: radial-gradient(closest-side, rgba(17, 24, 39, .26), transparent);
      animation: sombra 5.2s ease-in-out infinite;
    }

    /* Detalles 3D: esferas con brillo y una cápsula blanca */
    .esfera {
      position: absolute; width: calc(var(--t) * 1px); aspect-ratio: 1; border-radius: 50%; transform: translate(-50%, -50%);
      background: radial-gradient(circle at 32% 28%, #fff 0, color-mix(in srgb, var(--c) 55%, #fff) 16%, var(--c) 46%, color-mix(in srgb, var(--c) 72%, #000) 100%);
      box-shadow: 0 24px 40px -18px color-mix(in srgb, var(--c) 70%, #000);
      transition: left 1.1s cubic-bezier(.5, 0, .2, 1), top 1.1s cubic-bezier(.5, 0, .2, 1), width 1.1s ease, --c .9s ease;
    }
    .esfera.chica { z-index: 2; filter: blur(.6px); }
    .esfera.grande { z-index: 5; filter: blur(2.2px); }
    .capsula {
      position: absolute; z-index: 2; width: 34px; height: 74px;
      transition: left 1.1s cubic-bezier(.5, 0, .2, 1), top 1.1s cubic-bezier(.5, 0, .2, 1), transform 1.1s cubic-bezier(.5, 0, .2, 1);
    }
    .capsula i {
      display: block; width: 100%; height: 100%; border-radius: 999px; animation: flotar 6s ease-in-out infinite reverse;
      background: radial-gradient(circle at 34% 24%, #fff 0, #fff 30%, #e6e9f0 70%, #cfd5df 100%);
      box-shadow: 0 16px 24px -12px rgba(17, 24, 39, .35);
    }
    .nube {
      position: absolute; z-index: 4; left: 4%; bottom: 9%; width: 30%; height: 70px; border-radius: 50%;
      background: radial-gradient(closest-side, rgba(255, 255, 255, .95), rgba(255, 255, 255, 0)); filter: blur(6px);
    }

    /* Miniaturas: barra de vidrio para elegir producto y pausar */
    .miniaturas {
      position: absolute; z-index: 6; left: 50%; bottom: 26px; transform: translateX(-50%);
      display: flex; align-items: center; gap: 4px; padding: 7px; border-radius: 20px;
      background: rgba(255, 255, 255, .72); border: 1px solid rgba(255, 255, 255, .9);
      backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
      box-shadow: 0 14px 34px -14px rgba(17, 24, 39, .3);
    }
    .mini {
      position: relative; width: 54px; height: 50px; border: 0; border-radius: 14px; background: transparent; cursor: pointer;
      display: grid; place-items: center; padding: 0; transition: background .2s, box-shadow .2s, transform .2s;
    }
    .mini img { width: 38px; height: 34px; object-fit: contain; transition: transform .25s; }
    .mini:hover { background: rgba(255, 255, 255, .8); }
    .mini:hover img { transform: scale(1.08); }
    .mini.activo { background: #fff; box-shadow: 0 6px 14px -6px rgba(17, 24, 39, .3); }
    .mini.activo::after {
      content: ''; position: absolute; left: 12px; right: 12px; bottom: 5px; height: 3px; border-radius: 3px;
      background: var(--color); transform-origin: left; animation: llenar var(--dur) linear both;
    }
    .mini.activo.quieto::after { animation-play-state: paused; }
    .mini:focus-visible, .pausa:focus-visible { outline: 2px solid var(--azul); outline-offset: 2px; }
    .separador { width: 1px; height: 26px; background: rgba(17, 24, 39, .12); margin: 0 4px; }
    .pausa { width: 40px; height: 40px; border: 0; border-radius: 12px; background: #14284a; cursor: pointer; display: grid; place-items: center; }
    .pausa:hover { background: #0e1d37; }
    .barras { width: 10px; height: 12px; border-left: 3px solid #fff; border-right: 3px solid #fff; box-sizing: border-box; }
    .play { width: 0; height: 0; border-left: 10px solid #fff; border-top: 6.5px solid transparent; border-bottom: 6.5px solid transparent; margin-left: 3px; }

    /* ================= FORMULARIO ================= */
    .lado-form { display: flex; flex-direction: column; padding: 34px clamp(32px, 5vw, 72px) 26px; min-width: 0; }
    .arriba { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
    .logo { height: 34px; }
    .solo {
      display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 600; color: var(--texto-2);
      background: #f1f3f7; padding: 7px 12px; border-radius: 999px;
    }
    .formulario { width: 100%; max-width: 410px; margin: auto 0; padding: 28px 0; display: flex; flex-direction: column; gap: 18px; }
    .titulos h1 { margin: 0; font-size: clamp(34px, 3vw, 44px); line-height: 1.08; font-weight: 500; letter-spacing: -0.035em; color: #0f172a; }
    .titulos p { margin: 14px 0 6px; color: var(--texto-2); font-size: 15px; line-height: 1.5; text-wrap: pretty; }
    .campo { display: flex; flex-direction: column; gap: 7px; }
    .campo label { font-size: 13px; font-weight: 600; color: #334155; }
    /* Marco de cada dato: ícono + campo (+ ojo). El borde es un degradado suave;
       al escribir se vuelve un aro de color que gira, con el color del producto de la izquierda. */
    .caja {
      --giro: 0deg;
      display: flex; align-items: center; height: 56px; border-radius: 16px; border: 1.5px solid transparent;
      background:
        linear-gradient(#fbfcfe, #fbfcfe) padding-box,
        linear-gradient(180deg, #e4e8ef, #d5dbe5) border-box;
      box-shadow: inset 0 1px 2px rgba(15, 23, 42, .04), 0 1px 0 rgba(255, 255, 255, .9);
      transition: box-shadow .3s ease, transform .2s ease;
    }
    .caja:hover {
      background:
        linear-gradient(#fff, #fff) padding-box,
        linear-gradient(180deg, #c9d1dd, #b8c2d1) border-box;
    }
    .caja:focus-within {
      border-width: 2px;
      background:
        linear-gradient(#fff, #fff) padding-box,
        conic-gradient(from var(--giro), var(--color, #5b7cfa), #14284a, var(--naranja), var(--color, #5b7cfa)) border-box;
      box-shadow:
        0 0 0 5px color-mix(in srgb, var(--color, #5b7cfa) 16%, transparent),
        0 12px 26px -16px color-mix(in srgb, var(--color, #5b7cfa) 75%, #000);
      animation: aro 4s linear infinite;
    }
    .caja.mal {
      background: linear-gradient(#fff, #fff) padding-box, linear-gradient(180deg, #f87171, #dc2626) border-box;
      box-shadow: 0 0 0 5px rgba(220, 38, 38, .1);
      animation: temblar .42s ease;
    }
    .icono-campo { margin-left: 16px; color: #94a3b8; flex: none; transition: color .2s; }
    .caja:focus-within .icono-campo { color: #14284a; }
    .caja.mal .icono-campo { color: #dc2626; }
    .dato {
      flex: 1; min-width: 0; height: 100%; border: 0; background: transparent; outline: none;
      padding: 0 16px 0 12px; font: inherit; font-size: 15px; color: var(--texto);
    }
    .dato::placeholder { color: #94a3b8; }
    /* Que el autocompletar del navegador no pinte el campo de amarillo/celeste */
    .dato:-webkit-autofill { -webkit-box-shadow: 0 0 0 40px #fff inset; -webkit-text-fill-color: var(--texto); }
    .ver {
      flex: none; margin-right: 8px; background: none; border: 0; cursor: pointer;
      color: #6b7280; padding: 8px; border-radius: 10px; display: grid;
    }
    .ver:hover { background: rgba(17, 24, 39, .06); color: var(--texto); }
    .ver.activo { color: var(--azul); }
    .ver:focus-visible { outline: 2px solid var(--azul); outline-offset: 1px; }
    .mayus { display: flex; align-items: center; gap: 5px; font-size: 12.5px; font-weight: 500; color: var(--naranja-oscuro); }

    .fila-opciones { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
    .recordar { display: flex; align-items: center; gap: 8px; font-size: 13.5px; color: var(--texto); cursor: pointer; }
    .recordar input { width: 16px; height: 16px; accent-color: var(--azul); margin: 0; }
    .olvido { background: none; border: 0; padding: 0; font: inherit; font-size: 13.5px; font-weight: 600; color: var(--azul); cursor: pointer; }
    .olvido:hover { text-decoration: underline; }
    .ayuda { align-items: flex-start; font-size: 13.5px; line-height: 1.45; }

    .ingresar {
      height: 56px; margin-top: 6px; border: 0; border-radius: 16px; background: #14284a; color: #fff; font: inherit; font-size: 15.5px; font-weight: 600;
      display: flex; align-items: center; justify-content: center; gap: 10px; padding: 0 22px; cursor: pointer;
      position: relative; overflow: hidden; isolation: isolate;
      box-shadow: 0 10px 22px -14px color-mix(in srgb, var(--color, #14284a) 80%, transparent);
      transition: background .2s, transform .25s cubic-bezier(.2, .8, .2, 1), box-shadow .35s ease;
    }
    /* Un brillo de luz que cruza el botón cada pocos segundos */
    .ingresar::before {
      content: ''; position: absolute; inset: -20% auto -20% 0; width: 38%; z-index: -1; pointer-events: none;
      background: linear-gradient(105deg, transparent 0%, rgba(255, 255, 255, .28) 50%, transparent 100%);
      transform: translateX(-140%) skewX(-18deg); animation: brillo 3.6s ease-in-out 1.2s infinite;
    }
    /* Al pasar el mouse: sube un poco y brilla con el color del producto que se ve a la izquierda */
    .ingresar:hover:not(:disabled) {
      background: #0e1d37; transform: translateY(-2px);
      box-shadow: 0 18px 34px -14px color-mix(in srgb, var(--color, #14284a) 90%, transparent), 0 0 0 4px color-mix(in srgb, var(--color, #14284a) 22%, transparent);
    }
    .ingresar:active:not(:disabled) { transform: translateY(0) scale(.98); transition-duration: .08s; }
    .ingresar:focus-visible { outline: 3px solid rgba(31, 58, 104, .35); outline-offset: 2px; }
    .ingresar:disabled { opacity: .85; cursor: wait; }
    .ingresar:disabled::before { animation-duration: 1.1s; animation-delay: 0s; }
    .girando { width: 16px; height: 16px; border-radius: 50%; border: 2px solid rgba(255,255,255,.4); border-top-color: #fff; animation: girar .8s linear infinite; }

    .pie { font-size: 12.5px; color: var(--texto-2); }

    @keyframes flotar { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-14px); } }
    @keyframes sombra { 0%, 100% { transform: scale(1); opacity: 1; } 50% { transform: scale(.82); opacity: .7; } }
    @keyframes aro { to { --giro: 360deg; } }
    @keyframes temblar { 0%, 100% { transform: none; } 20% { transform: translateX(-6px); } 40% { transform: translateX(5px); } 60% { transform: translateX(-3px); } 80% { transform: translateX(2px); } }
    @keyframes llenar { from { transform: scaleX(0); } to { transform: scaleX(1); } }
    @keyframes girar { to { transform: rotate(360deg); } }
    @keyframes brillo { 0% { transform: translateX(-140%) skewX(-18deg); } 55%, 100% { transform: translateX(330%) skewX(-18deg); } }

    @media (prefers-reduced-motion: reduce) {
      .flota, .sombra, .capsula i, .mini.activo::after, .ingresar::before, .caja { animation: none !important; }
      .mueve, .titulo, .mancha, .esfera, .capsula { transition-duration: .01s !important; transition-delay: 0s !important; }
    }

    @media (max-width: 1100px) {
      .pantalla { grid-template-columns: minmax(0, 1fr) minmax(420px, 1fr); }
      .esfera.grande { filter: blur(1.6px); }
    }
    /* Celular y tablet vertical: la vitrina arriba (más baja) y el formulario debajo */
    @media (max-width: 860px) {
      .pantalla { grid-template-columns: 1fr; grid-template-rows: auto 1fr; background: #fff; }
      .escena { height: 300px; }
      .mancha { left: -10%; top: -14%; width: 104%; height: 96%; }
      .logo-blanco { display: none; }
      .titulo { left: 6%; top: 11%; }
      .l1, .l2 { font-size: 36px; }
      /* En celular el producto baja y se corre a la derecha para no tapar el nombre */
      .producto { width: min(var(--ancho), var(--tope-cel, 200px)); top: 66% !important; left: 62% !important; }
      .producto.acc { top: 78% !important; left: 16% !important; }
      .esfera { width: calc(var(--t) * .55px); }
      .capsula { width: 22px; height: 48px; }
      .nube, .miniaturas { display: none; }
      .lado-form { padding: 22px 22px 20px; }
      .logo { height: 30px; }
      .formulario { max-width: 460px; margin: 0 auto auto; padding: 22px 0 26px; }
      .titulos h1 { font-size: 32px; }
      .pie { text-align: center; }
    }
  `,
})
export class LoginPage {
  private auth = inject(AuthService);
  private router = inject(Router);
  private correo = viewChild<ElementRef<HTMLInputElement>>('correo');
  expirada = !!inject(ActivatedRoute).snapshot.queryParamMap.get('expirada');
  email = '';
  password = '';
  recordar = true;
  verClave = signal(false);
  cargando = signal(false);
  error = signal('');
  mayus = signal(false);
  ayudaClave = signal(false);
  /** Marcan en rojo el campo que quedó vacío al intentar ingresar. */
  faltaCorreo = signal(false);
  faltaClave = signal(false);

  // Vitrina animada
  escenas = ESCENAS;
  intervalo = INTERVALO;
  actual = signal(0);
  anterior = signal(-1);
  /** Pausada por el botón (detenido) o porque el mouse está encima (sobre). */
  detenido = signal(false);
  sobre = signal(false);
  pausado = () => this.detenido() || this.sobre();
  private reloj?: ReturnType<typeof setInterval>;

  constructor() {
    afterNextRender(() => {
      // En computadora el cursor empieza en el correo; en celular no, para que el teclado no tape la pantalla.
      if (window.matchMedia('(min-width: 861px)').matches) this.correo()?.nativeElement.focus();
      // Quien pidió "menos movimiento" en su sistema ve la vitrina quieta (puede cambiar de producto con las miniaturas).
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) this.detenido.set(true);
      this.arrancar();
    });
    inject(DestroyRef).onDestroy(() => clearInterval(this.reloj));
  }

  /** Avanza solo cada INTERVALO ms, salvo que esté en pausa o la pestaña no se vea. */
  private arrancar(): void {
    clearInterval(this.reloj);
    this.reloj = setInterval(() => {
      if (!this.pausado() && !document.hidden) this.mostrar((this.actual() + 1) % this.escenas.length);
    }, INTERVALO);
  }

  private mostrar(i: number): void {
    if (i === this.actual()) return;
    this.anterior.set(this.actual());
    this.actual.set(i);
  }

  /** Elegir un producto con las miniaturas reinicia el tiempo, para que no cambie enseguida. */
  ir(i: number): void {
    this.mostrar(i);
    this.arrancar();
  }

  revisarMayus(e: KeyboardEvent): void {
    this.mayus.set(!!e.getModifierState?.('CapsLock'));
  }

  ingresar(): void {
    this.error.set('');
    this.faltaCorreo.set(!this.email.trim());
    this.faltaClave.set(!this.password);
    if (this.faltaCorreo() || this.faltaClave()) {
      this.error.set('Escribe tu correo y tu contraseña para ingresar.');
      return;
    }
    this.cargando.set(true);
    this.auth.login(this.email.trim(), this.password, this.recordar).subscribe({
      next: () => this.router.navigate(['/inicio']),
      error: (e) => {
        this.cargando.set(false);
        this.error.set(mensajeError(e));
      },
    });
  }
}
