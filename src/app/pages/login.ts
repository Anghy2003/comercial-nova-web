import { Component, ElementRef, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { mensajeError } from '../core/api.service';
import { Icono } from '../shared/icono';

/** CU-01 Iniciar sesión: correo y contraseña; la API devuelve un token (Sanctum). */
@Component({
  selector: 'app-login',
  imports: [FormsModule, Icono],
  template: `
    <div class="pantalla">
      <!-- Lado visual: la foto de la tienda, enmarcada -->
      <section class="visual" aria-hidden="true">
        <div class="foto"></div>
        <img src="img/logo-blanco.png" alt="" class="logo" />
        <div class="abajo">
          <span class="linea"></span>
          <h1>Vende sin sobreventas.<br />Controla todo en un solo lugar.</h1>
          <ul class="datos">
            <li><strong>Stock</strong> al instante</li>
            <li><strong>Facturas</strong> con IVA 15 %</li>
            <li><strong>Desde</strong> el celular</li>
          </ul>
        </div>
      </section>

      <!-- Formulario -->
      <section class="lado-form">
        <form (ngSubmit)="ingresar()" class="formulario">
          <img src="img/logo.png" alt="Comercial Nova" class="logo-color" />
          <div class="titulos">
            <h2>Inicia sesión</h2>
            <p>Usa tu correo de empleado para entrar al sistema.</p>
          </div>

          @if (expirada) {
            <div class="aviso aviso-azul"><app-icono nombre="candado" [tam]="18" /> Tu sesión terminó. Vuelve a ingresar.</div>
          }
          @if (error()) {
            <div class="aviso aviso-rojo" role="alert"><app-icono nombre="alerta" [tam]="18" /> {{ error() }}</div>
          }

          <div class="campo">
            <label for="email">Correo electrónico</label>
            <div class="caja">
              <app-icono nombre="correo" [tam]="18" class="icono-campo" />
              <input #correo id="email" class="input" type="email" name="email" [(ngModel)]="email" required autocomplete="username" placeholder="nombre@comercialnova.ec" />
            </div>
          </div>

          <div class="campo">
            <label for="clave">Contraseña</label>
            <div class="caja">
              <app-icono nombre="candado" [tam]="18" class="icono-campo" />
              <input id="clave" class="input con-ojo" [type]="verClave() ? 'text' : 'password'" name="password" [(ngModel)]="password" required
                     autocomplete="current-password" placeholder="Tu contraseña" (keyup)="revisarMayus($event)" (keydown)="revisarMayus($event)" (blur)="mayus.set(false)" />
              <button type="button" class="ver" (click)="verClave.set(!verClave())" [class.activo]="verClave()"
                      [attr.aria-label]="verClave() ? 'Ocultar contraseña' : 'Mostrar contraseña'" [attr.aria-pressed]="verClave()">
                <app-icono nombre="ojo" [tam]="18" />
              </button>
            </div>
            @if (mayus()) {
              <span class="mayus"><app-icono nombre="alerta" [tam]="14" /> Las mayúsculas están activadas</span>
            }
          </div>

          <button class="btn btn-primario btn-ancho ingresar" type="submit" [disabled]="cargando() || !email || !password">
            @if (cargando()) { <span class="girando"></span> Ingresando… } @else { Ingresar <app-icono nombre="flecha-der" [tam]="18" /> }
          </button>

          <p class="seguro"><app-icono nombre="escudo" [tam]="15" /> Solo ingresan empleados creados por el administrador.</p>
        </form>

        <footer class="pie">
          <span>© 2026 Comercial Nova</span>
          <span>Cuenca, Ecuador</span>
        </footer>
      </section>
    </div>
  `,
  styles: `
    .pantalla { min-height: 100vh; min-height: 100dvh; display: grid; grid-template-columns: 1.15fr 1fr; background: #fff; }

    /* ---------- lado visual: foto enmarcada con esquinas redondeadas ---------- */
    .visual {
      position: sticky; top: 0; height: 100vh; height: 100dvh; box-sizing: border-box;
      margin: 0; padding: 14px 0 14px 14px; color: #fff; display: grid;
    }
    .foto, .logo, .abajo { grid-area: 1 / 1; }
    .foto {
      border-radius: 26px; overflow: hidden; position: relative; background: var(--azul-oscuro);
    }
    .foto::before {
      content: ''; position: absolute; inset: 0;
      background: url('/img/login-tienda.webp') center 20% / cover no-repeat;
      animation: acercar 1.6s cubic-bezier(.2, .7, .2, 1) both;
    }
    .foto::after {
      content: ''; position: absolute; inset: 0;
      background: linear-gradient(to bottom, rgba(15, 31, 58, 0.75) 0%, rgba(15, 31, 58, 0.25) 13%, rgba(15, 31, 58, 0) 26%,
                  rgba(15, 31, 58, 0) 46%, rgba(15, 31, 58, 0.85) 76%, #0f1f3a 100%);
    }
    .logo { position: relative; height: 38px; margin: 34px 0 0 38px; align-self: start; justify-self: start; }
    .abajo { position: relative; align-self: end; padding: 0 44px 40px; }
    .linea { display: block; width: 44px; height: 4px; border-radius: 2px; background: var(--naranja); margin-bottom: 20px; }
    h1 { color: #fff; font-size: clamp(28px, 2.6vw, 40px); line-height: 1.12; font-weight: 700; letter-spacing: -0.03em; margin: 0; max-width: 620px; text-wrap: balance; }
    .datos { list-style: none; padding: 0; margin: 28px 0 0; display: flex; flex-wrap: wrap; border-top: 1px solid rgba(255, 255, 255, 0.2); }
    .datos li { padding: 16px 22px 0 0; margin-right: 22px; font-size: 14px; color: rgba(255, 255, 255, 0.72); border-right: 1px solid rgba(255, 255, 255, 0.2); }
    .datos li:last-child { border-right: 0; margin-right: 0; }
    .datos strong { color: #fff; font-weight: 600; }

    /* ---------- formulario ---------- */
    .lado-form { display: flex; flex-direction: column; padding: 32px 40px 24px; }
    .formulario {
      width: min(390px, 100%); margin: auto; display: flex; flex-direction: column; gap: 18px; padding: 24px 0;
    }
    .formulario > * { animation: subir .55s cubic-bezier(.2, .7, .2, 1) both; }
    .formulario > :nth-child(2) { animation-delay: .05s; }
    .formulario > :nth-child(3) { animation-delay: .1s; }
    .formulario > :nth-child(4) { animation-delay: .15s; }
    .formulario > :nth-child(5) { animation-delay: .2s; }
    .formulario > :nth-child(n + 6) { animation-delay: .25s; }

    .logo-color { height: 36px; align-self: flex-start; margin-bottom: 22px; }
    .titulos { display: flex; flex-direction: column; gap: 8px; margin-bottom: 6px; }
    h2 { font-size: 34px; line-height: 1.1; font-weight: 700; letter-spacing: -0.035em; margin: 0; }
    .titulos p { margin: 0; font-size: 15px; color: var(--texto-2); }

    .caja { position: relative; }
    .icono-campo { position: absolute; left: 15px; top: 50%; transform: translateY(-50%); color: #9aa3b2; pointer-events: none; transition: color .15s; }
    .campo .input {
      height: 52px; font-size: 15px; padding-left: 44px; border-radius: 12px; background: #f6f7f9; border-color: transparent;
      transition: background .15s, border-color .15s, box-shadow .15s;
    }
    .campo .input:hover { border-color: var(--borde); }
    .campo .input:focus { outline: none; background: #fff; border-color: var(--azul); box-shadow: 0 0 0 4px rgba(31, 58, 104, 0.12); }
    .caja:focus-within .icono-campo { color: var(--azul); }
    .input.con-ojo { padding-right: 48px; }
    .ver {
      position: absolute; right: 7px; top: 50%; transform: translateY(-50%); background: none; border: 0;
      color: #9aa3b2; cursor: pointer; padding: 9px; border-radius: 9px; display: grid; transition: color .15s, background .15s;
    }
    .ver:hover { color: var(--texto); background: rgba(17, 24, 39, 0.05); }
    .ver.activo { color: var(--azul); }
    .ver:focus-visible { outline: 2px solid var(--azul); outline-offset: 1px; }
    .mayus { display: flex; align-items: center; gap: 5px; font-size: 12.5px; font-weight: 500; color: var(--naranja-oscuro); }

    .ingresar { height: 52px; font-size: 15.5px; border-radius: 12px; margin-top: 6px; transition: background .15s, transform .1s; }
    .ingresar:active:not(:disabled) { transform: scale(0.99); }
    .ingresar app-icono { transition: transform .15s; }
    .ingresar:hover:not(:disabled) app-icono { transform: translateX(3px); }
    .girando { width: 16px; height: 16px; border-radius: 50%; border: 2px solid rgba(255,255,255,.4); border-top-color: #fff; animation: girar .8s linear infinite; }
    .seguro { display: flex; gap: 6px; align-items: center; justify-content: center; font-size: 12.5px; color: var(--texto-2); margin: 2px 0 0; }

    .pie { display: flex; justify-content: space-between; gap: 12px; font-size: 12.5px; color: var(--texto-2); width: min(390px, 100%); margin: 0 auto; }

    @keyframes subir { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
    @keyframes acercar { from { transform: scale(1.06); } to { transform: none; } }
    @keyframes girar { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { *, *::before { animation: none !important; } }

    /* ---------- celular y tablet: la foto pasa arriba como portada ---------- */
    @media (max-width: 900px) {
      .pantalla { grid-template-columns: 1fr; grid-template-rows: auto 1fr; }
      .visual { position: relative; height: 248px; padding: 10px 10px 0; }
      .foto { border-radius: 22px; }
      .foto::before { background-position: center 35%; }
      .logo { height: 30px; margin: 20px 0 0 22px; }
      .abajo { padding: 0 22px 20px; }
      .linea { width: 32px; height: 3px; margin-bottom: 10px; }
      h1 { font-size: 20px; letter-spacing: -0.02em; }
      .datos { display: none; }
      .lado-form { padding: 8px 20px 20px; }
      .formulario { margin: 0 auto auto; padding: 22px 0 28px; }
      .logo-color { display: none; }
      h2 { font-size: 28px; }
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
  verClave = signal(false);
  cargando = signal(false);
  error = signal('');
  mayus = signal(false);

  constructor() {
    // En computadora el cursor empieza en el correo; en celular no, para que el teclado no tape la pantalla.
    afterNextRender(() => {
      if (window.matchMedia('(min-width: 901px)').matches) this.correo()?.nativeElement.focus();
    });
  }

  revisarMayus(e: KeyboardEvent): void {
    this.mayus.set(!!e.getModifierState?.('CapsLock'));
  }

  ingresar(): void {
    this.error.set('');
    this.cargando.set(true);
    this.auth.login(this.email.trim(), this.password).subscribe({
      next: () => this.router.navigate(['/inicio']),
      error: (e) => {
        this.cargando.set(false);
        this.error.set(mensajeError(e));
      },
    });
  }
}
