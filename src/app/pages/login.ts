import { Component, inject, signal } from '@angular/core';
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
      <!-- Lado visual: la foto de la tienda es la protagonista -->
      <section class="visual" aria-hidden="true">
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
            <p class="gris">Usa tu correo de empleado para entrar al sistema.</p>
          </div>

          @if (expirada) {
            <div class="aviso aviso-azul"><app-icono nombre="candado" [tam]="18" /> Tu sesión terminó. Vuelve a ingresar.</div>
          }
          @if (error()) {
            <div class="aviso aviso-rojo"><app-icono nombre="alerta" [tam]="18" /> {{ error() }}</div>
          }

          <div class="campo">
            <label for="email">Correo electrónico</label>
            <input id="email" class="input" type="email" name="email" [(ngModel)]="email" required autocomplete="username" placeholder="nombre@comercialnova.ec" />
          </div>
          <div class="campo">
            <label for="clave">Contraseña</label>
            <div class="con-ojo">
              <input id="clave" class="input" [type]="verClave() ? 'text' : 'password'" name="password" [(ngModel)]="password" required autocomplete="current-password" placeholder="••••••••" />
              <button type="button" class="ver" (click)="verClave.set(!verClave())" [attr.aria-label]="verClave() ? 'Ocultar contraseña' : 'Mostrar contraseña'">
                <app-icono nombre="ojo" [tam]="18" />
              </button>
            </div>
          </div>

          <button class="btn btn-primario btn-ancho ingresar" type="submit" [disabled]="cargando() || !email || !password">
            @if (cargando()) { <span class="girando"></span> Ingresando… } @else { Ingresar <app-icono nombre="flecha-der" [tam]="18" /> }
          </button>

          <p class="seguro"><app-icono nombre="escudo" [tam]="15" /> Solo ingresan empleados creados por el administrador.</p>
        </form>
        <small class="pie">© 2026 Comercial Nova · Cuenca, Ecuador</small>
      </section>
    </div>
  `,
  styles: `
    .pantalla { min-height: 100vh; display: grid; grid-template-columns: 1.2fr 1fr; background: #fff; }

    /* ---------- lado visual ---------- */
    .visual {
      position: relative; color: #fff; padding: 44px 48px; display: flex; flex-direction: column;
      background:
        linear-gradient(to bottom, rgba(15, 31, 58, 0.8) 0%, rgba(15, 31, 58, 0.35) 12%, rgba(15, 31, 58, 0) 24%, rgba(15, 31, 58, 0) 48%, rgba(15, 31, 58, 0.88) 78%, #0f1f3a 100%),
        url('/img/login-tienda.webp') center 20% / cover no-repeat,
        var(--azul-oscuro);
    }
    .logo { height: 40px; align-self: flex-start; }
    .abajo { margin-top: auto; }
    .linea { display: block; width: 48px; height: 4px; background: var(--naranja); margin-bottom: 20px; }
    h1 { color: #fff; font-size: clamp(28px, 2.7vw, 40px); line-height: 1.12; font-weight: 700; letter-spacing: -0.025em; margin: 0; max-width: 640px; text-wrap: balance; }
    .datos { list-style: none; padding: 0; margin: 28px 0 0; display: flex; flex-wrap: wrap; border-top: 1px solid rgba(255, 255, 255, 0.22); }
    .datos li { padding: 16px 24px 0 0; margin-right: 24px; font-size: 14px; color: rgba(255, 255, 255, 0.75); border-right: 1px solid rgba(255, 255, 255, 0.22); }
    .datos li:last-child { border-right: 0; margin-right: 0; }
    .datos strong { color: #fff; font-weight: 600; }

    /* ---------- formulario ---------- */
    .lado-form { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 40px 32px; position: relative; }
    .formulario { width: min(380px, 100%); display: flex; flex-direction: column; gap: 18px; animation: entrar .5s ease both; }
    .logo-color { height: 38px; align-self: flex-start; margin-bottom: 18px; }
    .titulos { display: flex; flex-direction: column; gap: 6px; margin-bottom: 4px; }
    h2 { font-size: 30px; letter-spacing: -0.02em; }
    .titulos .gris { margin: 0; font-size: 15px; }
    .campo .input { height: 48px; font-size: 15px; }
    .con-ojo { position: relative; }
    .con-ojo .input { padding-right: 46px; }
    .ver { position: absolute; right: 6px; top: 50%; transform: translateY(-50%); background: none; border: 0; color: var(--texto-2); cursor: pointer; padding: 8px; border-radius: 8px; }
    .ver:hover { color: var(--texto); }
    .ingresar { height: 50px; font-size: 15.5px; margin-top: 6px; }
    .ingresar app-icono { transition: transform .15s; }
    .ingresar:hover:not(:disabled) app-icono { transform: translateX(3px); }
    .girando { width: 16px; height: 16px; border-radius: 50%; border: 2px solid rgba(255,255,255,.4); border-top-color: #fff; animation: girar .8s linear infinite; }
    .seguro { display: flex; gap: 6px; align-items: center; justify-content: center; font-size: 12.5px; color: var(--texto-2); margin: 4px 0 0; }
    .pie { position: absolute; bottom: 20px; color: var(--texto-2); }

    @keyframes entrar { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
    @keyframes girar { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { * { animation: none !important; } }

    @media (max-width: 900px) {
      .pantalla { grid-template-columns: 1fr; }
      .visual { display: none; }
      .lado-form { min-height: 100vh; }
    }
  `,
})
export class LoginPage {
  private auth = inject(AuthService);
  private router = inject(Router);
  expirada = !!inject(ActivatedRoute).snapshot.queryParamMap.get('expirada');
  email = '';
  password = '';
  verClave = signal(false);
  cargando = signal(false);
  error = signal('');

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
