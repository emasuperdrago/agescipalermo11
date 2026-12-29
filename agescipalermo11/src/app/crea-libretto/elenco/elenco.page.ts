import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import {
  IonHeader, IonToolbar, IonButtons, IonButton, IonIcon, IonRouterLink, IonRouterLinkWithHref, IonContent, ToastController
} from '@ionic/angular/standalone';
import { addOutline, arrowBackOutline, bookOutline, copyOutline, createOutline, trashOutline } from 'ionicons/icons';
import { BarraInferioreComponent } from '../../components/barra-inferiore/barra-inferiore.component';
import { TestoComponent } from '../../components/testo/testo.component';
import { ConfermaService } from '../../services/conferma';
import { CreaLibrettoService, LibrettoElenco } from '../../services/crea-libretto';
import { librettoNuovo } from '../modello';

/** I libretti dei capi: se ne crea uno, si riapre, si duplica quello dell'anno scorso, si elimina. */
@Component({
  selector: 'app-elenco-libretti',
  templateUrl: './elenco.page.html',
  styleUrls: ['./elenco.page.scss'],
  standalone: true,
  imports: [
    FormsModule, RouterLink, IonHeader, IonToolbar, IonButtons, IonButton, IonIcon, IonRouterLink, IonRouterLinkWithHref,
    IonContent, BarraInferioreComponent, TestoComponent,
  ],
})
export class ElencoLibrettiPage implements OnInit {
  readonly icone = {
    indietro: arrowBackOutline, libretto: bookOutline, aggiungi: addOutline, duplica: copyOutline, elimina: trashOutline, apri: createOutline,
  };

  libretti: LibrettoElenco[] = [];
  caricamento = true;
  errore = '';
  occupato = false;
  nome = '';

  private servizio = inject(CreaLibrettoService);
  private conferma = inject(ConfermaService);
  private toastCtrl = inject(ToastController);
  private router = inject(Router);
  private inCorso = false;

  // Ionic a volte crea la pagina due volte: si carica sia all'avvio sia a ogni ingresso.
  ngOnInit() { this.carica(); }
  ionViewWillEnter() { this.carica(); }

  carica() {
    if (this.inCorso) return;
    this.inCorso = true;
    this.servizio.tutti().subscribe({
      next: libretti => {
        this.libretti = libretti;
        this.caricamento = this.inCorso = false;
        this.errore = '';
      },
      error: () => {
        this.caricamento = this.inCorso = false;
        this.errore = 'Non riesco a caricare i libretti. Riprova tra poco.';
      },
    });
  }

  quando(l: LibrettoElenco): string {
    return new Date(l.data_modifica).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  crea() {
    const nome = this.nome.trim();
    if (!nome || this.occupato) return;
    this.occupato = true;
    this.servizio.crea(nome, librettoNuovo(nome)).subscribe({
      next: l => {
        this.occupato = false;
        this.nome = '';
        this.router.navigate(['/libretti', l.id]);
      },
      error: (err: HttpErrorResponse) => this.fallito(err, 'Non sono riuscito a crearlo. Riprova.'),
    });
  }

  duplica(l: LibrettoElenco) {
    this.occupato = true;
    this.servizio.duplica(l.id).subscribe({
      next: () => {
        this.occupato = false;
        this.avvisa('Copia fatta: la trovi in cima.');
        this.carica();
      },
      error: (err: HttpErrorResponse) => this.fallito(err, 'Non sono riuscito a duplicarlo. Riprova.'),
    });
  }

  async elimina(l: LibrettoElenco) {
    if (!(await this.conferma.chiedi('Eliminare il libretto?', `"${l.nome}" sparisce per tutti i capi e non si può recuperare.`, 'Elimina'))) return;
    this.occupato = true;
    this.servizio.elimina(l.id).subscribe({
      next: () => {
        this.occupato = false;
        this.avvisa('Libretto eliminato.');
        this.carica();
      },
      error: (err: HttpErrorResponse) => this.fallito(err, 'Non sono riuscito a eliminarlo. Riprova.'),
    });
  }

  private fallito(err: HttpErrorResponse, messaggio: string) {
    this.occupato = false;
    this.avvisa(err.error?.error ?? messaggio);
  }

  private async avvisa(messaggio: string) {
    const toast = await this.toastCtrl.create({ message: messaggio, duration: 2400, position: 'top' });
    await toast.present();
  }
}
