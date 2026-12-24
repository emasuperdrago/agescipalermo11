import { Component, OnInit, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import {
  AlertController, IonHeader, IonToolbar, IonButtons, IonButton, IonIcon, IonRouterLink,
  IonRouterLinkWithHref, IonContent, ToastController
} from '@ionic/angular/standalone';
import { archiveOutline, arrowBackOutline, arrowUndoOutline, chevronForwardOutline, flag } from 'ionicons/icons';
import { BarraInferioreComponent } from '../components/barra-inferiore/barra-inferiore.component';
import { AuthService } from '../services/auth';
import { ETICHETTE_POST, PostService, etichetteDi, nomeEtichetta, nomiEtichette } from '../services/post';
import { EtichettaPost, Post } from '../../types/models';
import { TestoComponent } from '../components/testo/testo.component';

/** I post di un anno, già in ordine dal più recente. */
interface AnnoDiPost {
  anno: number;
  post: Post[];
}

/**
 * Archivio dei post: ci finiscono i più vecchi quando la home supera i 50,
 * e quelli che un capo mette da parte a mano. Sono divisi per anno, dal più recente.
 */
@Component({
  selector: 'app-archivio',
  templateUrl: './archivio.page.html',
  styleUrls: ['./archivio.page.scss'],
  standalone: true,
  imports: [
    TestoComponent, RouterLink, IonHeader, IonToolbar, IonButtons, IonButton, IonIcon, IonRouterLink,
    IonRouterLinkWithHref, IonContent, BarraInferioreComponent,
  ],
})
export class ArchivioPage implements OnInit {
  readonly icone = {
    indietro: arrowBackOutline, archivio: archiveOutline, ripristina: arrowUndoOutline,
    apri: chevronForwardOutline, evidenza: flag,
  };
  readonly nomeEtichetta = nomeEtichetta;
  readonly nomiEtichette = nomiEtichette;
  readonly etichetteDi = etichetteDi;
  readonly etichette = ETICHETTE_POST;

  private auth = inject(AuthService);
  private posts = inject(PostService);
  private alertCtrl = inject(AlertController);
  private toastCtrl = inject(ToastController);

  anni: AnnoDiPost[] = [];
  quanti = 0;
  /** Tutti i post dell'archivio: il filtro per branca lavora su questi, senza richiamare il server. */
  private tutti: Post[] = [];
  etichetta: EtichettaPost | null = null;
  /** Filtro per hashtag, e gli hashtag dei post dell'archivio dai più usati. */
  hashtag: string | null = null;
  hashtagUsati: { hashtag: string; quanti: number }[] = [];
  caricamento = true;
  errore = '';

  // Ionic a volte crea la pagina due volte e l'ingresso arriva a una copia sola: la pagina si
  // prepara già alla creazione, e all'ingresso solo se non l'ha appena fatto.
  private appenaCreata = false;

  ngOnInit() {
    this.appenaCreata = true;
    this.entra();
  }

  ionViewWillEnter() {
    if (this.appenaCreata) {
      this.appenaCreata = false;
      return;
    }
    this.entra();
  }

  private entra() {
    this.carica();
  }

  /** Solo capi e admin riportano un post nella home. */
  get puoGestire(): boolean {
    const ruolo = this.auth.utente?.ruolo;
    return ruolo === 'capo' || ruolo === 'admin';
  }

  urlFoto(post: Post): string {
    return this.posts.urlMiniatura(post);
  }

  carica() {
    this.caricamento = true;
    this.posts.archivio().subscribe({
      next: dati => {
        this.tutti = dati.post;
        this.contaHashtag();
        this.mostra();
        this.caricamento = false;
        this.errore = '';
      },
      error: (err: HttpErrorResponse) => {
        this.caricamento = false;
        this.errore = err.status === 404
          ? "Il server non gestisce ancora l'archivio: va riavviato il backend."
          : "Impossibile caricare l'archivio. Riprova tra poco.";
      },
    });
  }

  /** Sceglie la branca da vedere; ritoccando la stessa si torna a tutte. */
  filtra(etichetta: EtichettaPost | null) {
    this.etichetta = this.etichetta === etichetta ? null : etichetta;
    this.contaHashtag();
    this.mostra();
  }

  /** Tocca un hashtag: restano solo i post che ce l'hanno; ritoccarlo toglie il filtro. */
  filtraHashtag(hashtag: string) {
    this.hashtag = this.hashtag === hashtag ? null : hashtag;
    this.mostra();
  }

  /** Gli hashtag da proporre: solo quelli dei post della categoria scelta (o di tutti). */
  private contaHashtag() {
    const conti = new Map<string, number>();
    const dellaCategoria = this.tutti.filter(p => !this.etichetta || etichetteDi(p).includes(this.etichetta));
    for (const p of dellaCategoria) for (const h of p.hashtag ?? []) conti.set(h, (conti.get(h) ?? 0) + 1);
    this.hashtagUsati = [...conti].map(([hashtag, quanti]) => ({ hashtag, quanti }))
      .sort((a, b) => b.quanti - a.quanti || a.hashtag.localeCompare(b.hashtag, 'it')).slice(0, 40);
    if (this.hashtag && !conti.has(this.hashtag)) this.hashtag = null;
  }

  /** Rifà i gruppi per anno tenendo conto dei filtri. */
  private mostra() {
    const scelti = this.tutti.filter(p => (!this.etichetta || etichetteDi(p).includes(this.etichetta))
      && (!this.hashtag || (p.hashtag ?? []).includes(this.hashtag)));
    this.quanti = scelti.length;
    this.anni = this.dividiPerAnno(scelti);
  }

  /** I post arrivano già dal più recente: qui si spezzano in gruppi per anno. */
  private dividiPerAnno(post: Post[]): AnnoDiPost[] {
    const gruppi: AnnoDiPost[] = [];
    for (const p of post) {
      const anno = Number(p.data_creazione.slice(0, 4));
      const ultimo = gruppi[gruppi.length - 1];
      if (ultimo && ultimo.anno === anno) ultimo.post.push(p);
      else gruppi.push({ anno, post: [p] });
    }
    return gruppi;
  }

  /** Data scritta come si dice: 3 settembre 2026. */
  dataPerEsteso(data: string): string {
    const giorno = new Date(data);
    return isNaN(giorno.getTime()) ? '' :
      giorno.toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  /** Riporta un post nella home: se là ci sono già 50 post, il server dice di no. */
  riporta(post: Post) {
    this.posts.archivia(post.id, false).subscribe({
      next: () => {
        this.avvisa(`"${post.didascalia}" è tornato nella home.`);
        this.carica();
      },
      error: async (err: HttpErrorResponse) => {
        const messaggio = err.error?.error ?? 'Non sono riuscito a riportarlo nella home.';
        const alert = await this.alertCtrl.create({
          header: 'Home piena',
          message: messaggio,
          buttons: ['Va bene'],
        });
        await alert.present();
      },
    });
  }

  private async avvisa(messaggio: string) {
    const toast = await this.toastCtrl.create({ message: messaggio, duration: 2000, position: 'top' });
    await toast.present();
  }
}
