import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { Usuario } from './models';

const CLAVE_TOKEN = 'cn_token';
const CLAVE_USUARIO = 'cn_usuario';

/**
 * "Mantener la sesión iniciada": con la casilla marcada se guarda en localStorage (sobrevive al cerrar el navegador);
 * sin marcar, en sessionStorage (se borra al cerrar la pestaña o el navegador). Al leer se busca en los dos.
 */
function leer(clave: string): string | null {
  try {
    return localStorage.getItem(clave) ?? sessionStorage.getItem(clave);
  } catch {
    return null;
  }
}

/** Inicio de sesión con token de Sanctum, usuario actual y sus permisos. */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);

  private _usuario = signal<Usuario | null>(leerUsuario());
  readonly usuario = this._usuario.asReadonly();
  readonly autenticado = computed(() => !!this._usuario() && !!this.token());
  readonly esAdmin = computed(() => this._usuario()?.roles.includes('administrador') ?? false);

  private recordar = true;

  token(): string | null {
    return leer(CLAVE_TOKEN);
  }

  login(email: string, password: string, recordar = true): Observable<{ user: Usuario; token: string }> {
    this.recordar = recordar;
    return this.http
      .post<{ user: Usuario; token: string }>(`${environment.apiUrl}/login`, {
        email,
        password,
        device_name: 'comercial-nova-web',
      })
      .pipe(tap((r) => this.guardarSesion(r.token, r.user)));
  }

  /** Vuelve a pedir el usuario (roles y permisos actualizados). */
  refrescar(): Observable<Usuario> {
    return this.http.get<Usuario>(`${environment.apiUrl}/me`).pipe(tap((u) => this.guardarUsuario(u)));
  }

  logout(): void {
    this.http.post(`${environment.apiUrl}/logout`, {}).subscribe({ error: () => undefined });
    this.limpiar();
    this.router.navigate(['/login']);
  }

  /** Se usa cuando la API responde 401 (token vencido o revocado). */
  limpiar(): void {
    try {
      for (const s of [localStorage, sessionStorage]) {
        s.removeItem(CLAVE_TOKEN);
        s.removeItem(CLAVE_USUARIO);
      }
    } catch {
      /* sin almacenamiento */
    }
    this._usuario.set(null);
  }

  puede(permiso: string): boolean {
    return this._usuario()?.permisos.includes(permiso) ?? false;
  }

  /** Donde vive la sesión actual: la que eligió el usuario al ingresar (o donde ya estaba guardada). */
  private almacen(): Storage {
    try {
      if (localStorage.getItem(CLAVE_TOKEN)) return localStorage;
      if (sessionStorage.getItem(CLAVE_TOKEN)) return sessionStorage;
      return this.recordar ? localStorage : sessionStorage;
    } catch {
      return localStorage;
    }
  }

  private guardarSesion(token: string, usuario: Usuario): void {
    this.limpiar();
    try {
      (this.recordar ? localStorage : sessionStorage).setItem(CLAVE_TOKEN, token);
    } catch {
      /* sin almacenamiento */
    }
    this.guardarUsuario(usuario);
  }

  private guardarUsuario(usuario: Usuario): void {
    try {
      this.almacen().setItem(CLAVE_USUARIO, JSON.stringify(usuario));
    } catch {
      /* sin almacenamiento */
    }
    this._usuario.set(usuario);
  }
}

function leerUsuario(): Usuario | null {
  try {
    const raw = leer(CLAVE_USUARIO);
    return raw ? (JSON.parse(raw) as Usuario) : null;
  } catch {
    return null;
  }
}
