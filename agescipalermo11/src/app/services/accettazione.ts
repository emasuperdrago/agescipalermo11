import { Injectable, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map, Observable, of } from 'rxjs';
import { AuthService } from './auth';

/** La versione del testo di /privacy: uguale a VERSIONE_PRIVACY in server.js (si cambiano insieme). */
export const VERSIONE_PRIVACY = '2026-12-24';
const CHIAVE_VISITATORE = 'privacyVisitatore';

/** Qui non si chiede niente: pagine per entrare, e il testo stesso, che si deve poter leggere. */
const PAGINE_LIBERE = ['/privacy', '/benvenuto', '/login', '/conferma-email', '/nuova-password'];

/**
 * La prima volta che si entra (visitatore, ragazzo o capo) si leggono l'informativa privacy e le
 * regole d'uso, e si accettano. Per chi ha un account lo segna il server, con la versione e la
 * data; il visitatore non ha un account: resta scritto nel suo browser.
 */
@Injectable({ providedIn: 'root' })
export class AccettazioneService {
  private auth = inject(AuthService);
  private router = inject(Router);

  /** La finestra è da mostrare adesso. */
  readonly daChiedere = signal(false);

  constructor() {
    this.router.events.pipe(filter(e => e instanceof NavigationEnd)).subscribe(() => this.controlla());
  }

  controlla() {
    const pagina = this.router.url.split(/[?#]/)[0];
    const utente = this.auth.utente;
    // Chi guarda il sito senza essere entrato non lascia dati: non gli si chiede niente.
    if (!utente || !localStorage.getItem('token') || PAGINE_LIBERE.includes(pagina)) return this.daChiedere.set(false);
    this.daChiedere.set(utente.ruolo === 'visitatore' ? !this.visitatoreHaAccettato() : utente.privacy_accettata !== true);
  }

  accetta(dati: { letta: boolean; regole: boolean; genitore: boolean }): Observable<void> {
    const utente = this.auth.utente;
    if (utente?.ruolo === 'visitatore') {
      try { localStorage.setItem(CHIAVE_VISITATORE, VERSIONE_PRIVACY); } catch { /* lo richiederà la prossima volta */ }
      this.daChiedere.set(false);
      return of(undefined);
    }
    return this.auth.accettaPrivacy(dati).pipe(map(() => this.daChiedere.set(false)));
  }

  /** Non accetta: esce e torna alla pagina iniziale. */
  rifiuta() {
    this.auth.esci();
    this.daChiedere.set(false);
    this.router.navigateByUrl('/benvenuto', { replaceUrl: true });
  }

  private visitatoreHaAccettato(): boolean {
    try { return localStorage.getItem(CHIAVE_VISITATORE) === VERSIONE_PRIVACY; } catch { return false; }
  }
}
