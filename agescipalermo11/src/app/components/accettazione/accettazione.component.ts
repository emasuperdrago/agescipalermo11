import { Component, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AccettazioneService } from '../../services/accettazione';
import { AuthService } from '../../services/auth';

/** La finestra del primo accesso: informativa privacy e regole d'uso (vedi services/accettazione.ts). */
@Component({
  selector: 'app-accettazione',
  templateUrl: './accettazione.component.html',
  styleUrls: ['./accettazione.component.scss'],
  standalone: true,
  imports: [FormsModule, RouterLink],
})
export class AccettazioneComponent {
  readonly servizio = inject(AccettazioneService);
  private utente = inject(AuthService).utente;

  readonly visitatore = this.utente?.ruolo === 'visitatore';
  /** I ragazzi sotto i 14 anni (o senza data di nascita nel sito) la leggono con un genitore. */
  readonly conGenitore = this.utente?.ruolo === 'ragazzo' && this.utente.privacy_con_genitore !== false;

  letta = false;
  regole = false;
  genitore = false;
  salvando = false;
  errore = '';

  get completo(): boolean {
    return this.letta && this.regole && (!this.conGenitore || this.genitore);
  }

  accetta() {
    if (!this.completo || this.salvando) return;
    this.salvando = true;
    this.errore = '';
    this.servizio.accetta({ letta: this.letta, regole: this.regole, genitore: this.genitore }).subscribe({
      error: (err: HttpErrorResponse) => {
        this.salvando = false;
        this.errore = err.status === 0 ? 'Server non raggiungibile. Riprova tra poco.'
          : (err.error?.error ?? 'Non sono riuscito a salvare. Riprova.');
      },
    });
  }
}
