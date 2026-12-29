import { ChangeDetectorRef, Component, ElementRef, HostListener, NgZone, OnDestroy, OnInit, ViewEncapsulation, inject, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
  IonHeader, IonToolbar, IonButtons, IonButton, IonIcon, IonRouterLink, IonRouterOutlet, IonContent, ToastController
} from '@ionic/angular/standalone';
import {
  addOutline, arrowBackOutline, arrowRedoOutline, arrowUndoOutline, closeOutline, downloadOutline, musicalNotesOutline, searchOutline
} from 'ionicons/icons';
import { ConfermaService } from '../../services/conferma';
import { CreaLibrettoService } from '../../services/crea-libretto';
import { CantiService, SEZIONI_CANTO, nomeSezione, senzaAccordi } from '../../services/canti';
import { TemaService } from '../../services/tema';
import { CantoElenco } from '../../../types/models';
import {
  CARATTERI_TESTO, CARATTERI_TITOLI, DatiCreaLibretto, FIGURE, Forma, MAX_TESTO, Pagina, SPAZI, SPESSORI, STILI, TRATTI, TipoForma,
  conVirgola, paginaVuota, pulisci,
} from '../modello';
import { PaginaPronta, disegna, haDentro, inchiostro, sfondo } from '../disegno';
import { Avviso, Esito, Impaginatore, PASSI } from '../impaginatore';
import { caricaCaratteri } from '../caratteri';
import { Palco, eScritta } from '../palco';
import { FoglioComponent } from '../foglio.component';
import { TipoPdf, apri, creaPdf, facciate, inBlob } from '../pdf';

type Scheda = 'stile' | 'pagine' | 'stampa';
interface Vista { id: number; nome: string; html: string }
/** Un'immagine del libretto: il file vero (per la stampa) e una piccola da mostrare. */
interface FileImmagine { file: Blob; url: string }

const copia = <T>(v: T): T => JSON.parse(JSON.stringify(v));
/** Il lato più lungo di un'immagine salvata: basta per una pagina intera a 300 punti per pollice. */
const LATO_MASSIMO = 2592;

/**
 * L'editor di un libretto. Si aggiunge una pagina dopo l'altra (titolo, testi, immagini, spazio per
 * scrivere) e il sito la impagina; poi si può spostare tutto a mano. Si salva da solo.
 */
@Component({
  selector: 'app-editor-libretto',
  templateUrl: './editor.page.html',
  styleUrls: ['./editor.page.scss', '../pagina.scss'],
  // Le pagine del libretto si disegnano a parte: i loro stili devono valere anche fuori da qui.
  encapsulation: ViewEncapsulation.None,
  standalone: true,
  imports: [FormsModule, RouterLink, IonHeader, IonToolbar, IonButtons, IonButton, IonIcon, IonRouterLink, IonContent, FoglioComponent],
})
export class EditorLibrettoPage implements OnInit, OnDestroy {
  readonly icone = {
    indietro: arrowBackOutline, annulla: arrowUndoOutline, ripeti: arrowRedoOutline, aggiungi: addOutline, chiudi: closeOutline,
    scarica: downloadOutline, canto: musicalNotesOutline, cerca: searchOutline,
  };
  readonly stili = Object.entries(STILI).map(([k, s]) => ({ k, ...s }));
  readonly figure = Object.entries(FIGURE).map(([k, f]) => ({ k, ...f }));
  readonly spazi = SPAZI;
  readonly tratti = TRATTI;
  readonly spessori = SPESSORI;
  readonly caratteriTitoli = CARATTERI_TITOLI;
  readonly caratteriTesto = CARATTERI_TESTO;
  readonly misure = PASSI.filter(c => c >= 7);
  readonly sezioniCanto = SEZIONI_CANTO;
  readonly nomeSezione = nomeSezione;
  readonly conVirgola = conVirgola;
  readonly haDentro = haDentro;
  readonly maxTesto = MAX_TESTO;
  readonly tema = inject(TemaService);

  id = 0;
  nome = '';
  dati: DatiCreaLibretto | null = null;
  errore = '';
  scheda: Scheda = 'pagine';
  /** La pagina aperta, e che cosa è scelto dentro ("t", "x0", "i1", "f12"…). */
  sel = 0;
  scelto = '';
  formeAperte = false;

  // Quello che si vede (lo prepara `mostra`)
  esito: Esito = { pagine: [], misura: 10, avvisi: [] };
  titoloModulo = '';
  mini: Vista[] = [];
  grandi: Vista[] = [];
  larga = 440;
  viste: Record<string, { cop: string; pag: string }> = {};
  largaStile = 170;
  conAbbondanza = '';
  fogli: { titolo: string; a: string; b: string }[] = [];
  /** Quanto è grande l'elemento scelto, e se esce dalla pagina. */
  quanto = '';
  esce = false;

  // Salvataggio
  stato: 'salvato' | 'attesa' | 'salvo' | 'errore' | 'conflitto' = 'salvato';
  messaggioStato = '';

  // Canzoniere
  cantiPer: number | null = null;
  canti: CantoElenco[] = [];
  cercaCanto = '';
  cantiErrore = '';
  cantiInCorso = false;

  // Immagini e PDF
  caricoImmagini = 0;
  avvisoImmagini = '';
  pdf: { tipo: TipoPdf; pagina: number } | null = null;

  private servizio = inject(CreaLibrettoService);
  private servizioCanti = inject(CantiService);
  private conferma = inject(ConfermaService);
  private toastCtrl = inject(ToastController);
  private rotta = inject(ActivatedRoute);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);
  private zone = inject(NgZone);
  private host: HTMLElement = inject(ElementRef).nativeElement;
  private uscita = inject(IonRouterOutlet, { optional: true });
  private elPalco = viewChild<ElementRef<HTMLElement>>('palco');

  private impaginatore?: Impaginatore;
  private palco?: Palco;
  private immagini = new Map<string, FileImmagine>();
  private inArrivo = new Set<string>();
  private mancanti = new Set<string>();
  private versione = 0;
  private salvato = '';
  private timerSalva = 0;
  private salvando: Promise<boolean> | null = null;
  private timerMostra = 0;
  private timerCerca = 0;
  private chiusa = false;

  // ---------- Apertura e chiusura ----------

  ngOnInit() {
    this.id = Number(this.rotta.snapshot.paramMap.get('id'));
    this.tema.sospendi(this, true);
    this.impaginatore = new Impaginatore();
    this.apriLibretto();
    // I caratteri veri cambiano le misure: quando arrivano si rifà tutto.
    caricaCaratteri().then(() => {
      this.impaginatore?.dimentica();
      this.mostra();
    }, () => this.avvisa('I caratteri dei libretti non si sono caricati: ricarica la pagina.'));
  }
  ionViewWillEnter() {
    this.tema.sospendi(this, true);
    // Da iPhone, trascinare qualcosa vicino al bordo non deve far tornare indietro.
    if (this.uscita) this.uscita.swipeGesture = false;
  }
  ionViewWillLeave() {
    this.tema.sospendi(this, false);
    // Come lo mette Ionic: acceso solo su iPhone e iPad.
    if (this.uscita) this.uscita.swipeGesture = this.uscita.nativeEl.mode === 'ios';
  }
  ngOnDestroy() {
    this.chiusa = true;
    this.tema.sospendi(this, false);
    clearTimeout(this.timerMostra);
    clearTimeout(this.timerSalva);
    this.palco?.distruggi();
    this.impaginatore?.distruggi();
    this.immagini.forEach(i => URL.revokeObjectURL(i.url));
  }

  apriLibretto() {
    this.errore = '';
    this.servizio.apri(this.id).subscribe({
      next: l => {
        this.nome = l.nome;
        this.versione = l.versione;
        this.dati = pulisci(l.dati);
        this.sel = this.dati.pagine[0].id;
        this.scelto = '';
        this.passi = [];
        this.qui = -1;
        this.salvato = this.testoDaSalvare();
        this.stato = 'salvato';
        this.cdr.detectChanges();
        this.palco?.distruggi();
        this.zone.runOutsideAngular(() => this.palco = new Palco(this.elPalco()!.nativeElement, {
          pagina: () => this.p,
          scelto: () => this.scelto,
          scegli: k => this.zone.run(() => { this.scelto = k; this.guarda(); }),
          ferma: () => this.ferma(),
          mosso: () => this.guarda(),
          finito: () => this.zone.run(() => this.dopo()),
          ridisegna: () => this.zone.run(() => this.mostra(true)),
        }));
        this.mostra();
      },
      error: (err: HttpErrorResponse) => this.errore = err.status === 404 ? 'Questo libretto non c\'è più.' : 'Non riesco ad aprire il libretto. Riprova tra poco.',
    });
  }

  /** Prima di uscire si salva; se non si riesce, si chiede (vedi app.routes.ts). */
  async puoUscire(): Promise<boolean> {
    if (!this.dati) return true;
    clearTimeout(this.timerMostra);
    this.registra();
    if (await this.salva()) return true;
    return this.conferma.chiedi('Uscire senza salvare?', 'Le ultime modifiche non sono state salvate e andrebbero perse.', 'Esci', 'Resta');
  }
  @HostListener('window:beforeunload', ['$event'])
  primaDiChiudere(e: BeforeUnloadEvent) {
    if (this.dati && this.testoDaSalvare() !== this.salvato) e.preventDefault();
  }
  @HostListener('window:resize')
  ridimensionata() { this.dopo(); }

  // ---------- Salvataggio ----------

  private testoDaSalvare() { return JSON.stringify([this.nome, this.dati]); }

  private programmaSalva() {
    if (this.stato === 'conflitto') return;
    if (this.testoDaSalvare() === this.salvato) { if (!this.salvando) this.stato = 'salvato'; return; }
    if (!this.salvando) this.stato = 'attesa';
    clearTimeout(this.timerSalva);
    this.timerSalva = window.setTimeout(() => this.salva(), 1500);
  }

  /** Vero se adesso è tutto salvato. */
  async salva(): Promise<boolean> {
    clearTimeout(this.timerSalva);
    if (this.salvando) await this.salvando;
    if (!this.dati || this.stato === 'conflitto') return !this.dati;
    const testo = this.testoDaSalvare();
    if (testo === this.salvato) { this.stato = 'salvato'; return true; }
    if (!this.nome.trim()) {
      this.stato = 'errore';
      this.messaggioStato = 'Dai un nome al libretto (in "Stile"): senza non posso salvarlo.';
      return false;
    }
    this.stato = 'salvo';
    this.salvando = firstValueFrom(this.servizio.salva(this.id, this.nome.trim(), this.dati, this.versione)).then(v => {
      this.versione = v;
      this.salvato = testo;
      this.stato = 'salvato';
      return true;
    }, (err: HttpErrorResponse) => {
      if (err.status === 409 || err.status === 404) {
        const l = err.error?.libretto;
        this.stato = 'conflitto';
        this.messaggioStato = l ? `Mentre lavoravi, ${l.autore ?? 'un altro capo'} ha salvato questo libretto.` : 'Questo libretto è stato eliminato da un altro capo.';
      } else {
        this.stato = 'errore';
        this.messaggioStato = err.status && err.status < 500 && err.error?.error || 'Non riesco a salvare: controlla la connessione. Riprovo da solo.';
        clearTimeout(this.timerSalva);
        if (!this.chiusa) this.timerSalva = window.setTimeout(() => this.salva(), 10000);
      }
      return false;
    });
    const riuscito = await this.salvando;
    this.salvando = null;
    // Se intanto si è scritto altro, si risalva.
    if (riuscito && !this.chiusa) this.programmaSalva();
    return riuscito && this.testoDaSalvare() === this.salvato;
  }

  /** Conflitto: si tiene il proprio lavoro come libretto a parte, o si riapre quello dell'altro. */
  salvaCopia() {
    if (!this.dati) return;
    this.servizio.crea(`${this.nome.trim() || 'Libretto'} (copia)`.slice(-120), this.dati).subscribe({
      next: l => {
        this.salvato = this.testoDaSalvare();
        this.stato = 'salvato';
        this.router.navigate(['/libretti', l.id], { replaceUrl: true });
      },
      error: (err: HttpErrorResponse) => this.avvisa(err.error?.error ?? 'Non sono riuscito a salvare la copia. Riprova.'),
    });
  }
  async apriAltra() {
    if (await this.conferma.chiedi('Aprire la versione salvata?', 'Le tue ultime modifiche non salvate andranno perse.', 'Apri')) this.apriLibretto();
  }

  // ---------- Annulla e ripeti ----------

  private passi: { d: string; sel: number }[] = [];
  qui = -1;
  private campo = '';
  private ultimoCampo = '';
  private quando = 0;
  get puoAnnullare() { return this.qui > 0; }
  get puoRipetere() { return this.qui < this.passi.length - 1; }

  /** Segna un passo se è cambiato qualcosa. Le lettere scritte di seguito nello stesso campo sono un passo solo. */
  private registra() {
    const d = this.dati!;
    for (const p of d.pagine) {
      for (const [k, q] of Object.entries(p.pos)) if (!q.x && !q.y && q.s === 1 && !q.w) delete p.pos[k];
      if (!Object.keys(p.pos).length) p.fisso = null;
    }
    const testo = JSON.stringify(d), campo = this.campo;
    this.campo = '';
    if (this.passi[this.qui]?.d === testo) return;
    const insieme = campo && campo === this.ultimoCampo && Date.now() - this.quando < 2000 && this.qui > 0;
    this.ultimoCampo = campo;
    this.quando = Date.now();
    this.passi.length = this.qui + 1;
    if (insieme) this.passi.pop();
    this.passi.push({ d: testo, sel: this.sel });
    if (this.passi.length > 100) this.passi.shift();
    this.qui = this.passi.length - 1;
  }

  vaiPasso(n: 1 | -1) {
    if (!this.dati || this.palco?.occupato) return;
    clearTimeout(this.timerMostra);
    this.registra();
    const a = this.qui + n;
    if (a < 0 || a >= this.passi.length) return;
    const s = this.passi[Math.max(this.qui, a)].sel;
    this.qui = a;
    this.dati = JSON.parse(this.passi[a].d) as DatiCreaLibretto;
    // Si va alla pagina che è cambiata, se c'è ancora.
    const c = (id: number) => this.dati!.pagine.some(p => p.id === id);
    this.sel = c(s) ? s : c(this.passi[a].sel) ? this.passi[a].sel : this.dati.pagine[0].id;
    this.scelto = '';
    this.ultimoCampo = '';
    this.mostra();
  }

  @HostListener('window:keydown', ['$event'])
  tasto(e: KeyboardEvent) {
    const t = e.target as Element;
    if (!this.dati || this.scheda !== 'pagine' && !(e.metaKey || e.ctrlKey) || this.cantiPer !== null || this.host.matches('.ion-page-hidden')
      || document.querySelector('ion-alert')) return;
    const scrive = t.matches?.('input:not([type=checkbox]):not([type=color]), textarea');
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      if (scrive) return;
      e.preventDefault();
      this.vaiPasso(e.shiftKey ? 1 : -1);
      return;
    }
    if (!this.scelto || t.matches?.('input, textarea, select') || e.metaKey || e.ctrlKey) return;
    if (e.key === 'Escape') { this.scelto = ''; this.palco?.aggiorna(); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && this.f) { e.preventDefault(); this.togliSegno(); return; }
    const passo = { ArrowLeft: [-6, 0], ArrowRight: [6, 0], ArrowUp: [0, -6], ArrowDown: [0, 6] }[e.key];
    if (passo) { e.preventDefault(); this.palco?.sposta(passo[0], passo[1]); }
  }

  // ---------- Quello che si vede ----------

  get p(): Pagina { return this.dati!.pagine.find(p => p.id === this.sel) ?? this.dati!.pagine[0]; }
  get f(): Forma | undefined { return this.scelto[0] === 'f' ? this.p.forme.find(f => 'f' + f.id === this.scelto) : undefined; }
  readonly nomePagina = (p: Pagina, i: number) => p.tipo === 'cop' ? 'Copertina' : p.tipo === 'retro' ? 'Retro' : `Pagina ${i}`;

  /** Fra un attimo si ridisegna tutto (così mentre si scrive non si rifà a ogni lettera). */
  dopo(e?: Event) {
    const t = e?.target as HTMLElement | undefined;
    if (t) this.campo = this.sel + this.scelto + (t.id || t.getAttribute('name') || '');
    clearTimeout(this.timerMostra);
    this.timerMostra = window.setTimeout(() => this.mostra(), 250);
  }

  private disegna(p: PaginaPronta, i: number, altro: { S?: DatiCreaLibretto['S']; c?: number; scelto?: string } = {}) {
    return disegna(p, {
      S: altro.S ?? this.dati!.S, colori: this.dati!.colori, c: altro.c ?? this.esito.misura, num: i, scelto: altro.scelto,
      indirizzo: id => this.immagini.get(id)?.url ?? '',
    });
  }

  mostra(subito = false) {
    if (!this.dati || !this.impaginatore || this.chiusa) return;
    clearTimeout(this.timerMostra);
    // Mentre si trascina non si ridisegna: si perderebbe quello che si ha in mano.
    if (this.palco?.occupato && !subito) { this.dopo(); return; }
    if (!subito) this.registra();
    if (!this.dati.pagine.some(p => p.id === this.sel)) this.sel = this.dati.pagine[0].id;
    this.scaricaImmagini();
    this.esito = this.impaginatore.ragiona(this.dati);
    const R = this.esito.pagine;
    this.mini = R.map((p, i) => ({ id: p.id, nome: this.nomePagina(p, i), html: this.disegna(p, i) }));
    const mie = R.map((p, i) => ({ p, i })).filter(({ p }) => p._o === this.sel);
    this.grandi = mie.map(({ p, i }) => ({ id: i, nome: this.nomePagina(p, i), html: this.disegna(p, i, { scelto: this.scelto }) }));
    this.titoloModulo = mie.length > 1 ? `Pagine ${mie.slice(0, -1).map(x => x.i).join(', ')} e ${mie.at(-1)!.i}` : this.nomePagina(mie[0].p, mie[0].i);
    const palco = this.elPalco()?.nativeElement;
    if (palco?.parentElement?.clientWidth) this.larga = Math.min(440, palco.parentElement.clientWidth);
    if (this.scheda === 'stile') this.mostraStili();
    if (this.scheda === 'stampa') this.mostraStampa();
    this.cdr.detectChanges();
    this.palco?.aggiorna();
    this.guarda();
    this.programmaSalva();
  }

  private mostraStili() {
    const { dati } = this, R = this.esito.pagine;
    this.largaStile = Math.min(182, (this.host.clientWidth - 84) / 2);
    const esempio: PaginaPronta = {
      ...paginaVuota(0), titolo: 'Il titolo della pagina', _o: 0, _seg: '', _m: 11, _modi: [], _lay: { t: 'uno', k: 'sotto' }, spazio: 'righe',
      testi: [{ h: 'Un titoletto', t: 'Qui vedi come vengono i testi del libretto con questo stile.\n\nQuando avrai aggiunto le tue pagine, al posto di questa di prova vedrai la prima delle tue.' }],
    };
    const pag = R.find(p => p.tipo === 'pag') ?? esempio;
    this.viste = Object.fromEntries(this.stili.map(({ k, s }) => {
      const S = k === dati!.stile ? dati!.S : s;
      return [k, { cop: this.disegna(R[0], 0, { S }), pag: this.disegna(pag, 1, { S, c: Math.min(this.esito.misura, 9) }) }];
    }));
  }

  private mostraStampa() {
    const R = this.esito.pagine;
    this.conAbbondanza = this.disegna(R[0], 0).replace('class="lpg', 'class="lpg abbondante');
    this.fogli = R.length % 4 ? [] : facciate(R.length).map(([a, b], i) => ({
      titolo: `Foglio ${Math.floor(i / 2) + 1}, ${i % 2 ? 'retro' : 'fronte'}: ${this.nomePagina(R[a], a).toLowerCase()} e ${this.nomePagina(R[b], b).toLowerCase()}`,
      a: this.mini[a].html, b: this.mini[b].html,
    }));
  }
  get coloreCopertina() { return sfondo(this.dati!.pagine[0], this.dati!.S); }

  vai(s: Scheda) {
    this.scheda = s;
    this.scelto = '';
    this.cdr.detectChanges();
    this.mostra();
  }

  /** I numeri accanto alla pagina, mentre si trascina. */
  private guarda() {
    const q = this.p.pos[this.scelto]?.s ?? 1;
    this.quanto = /^b*x/.test(this.scelto) ? `carattere ${conVirgola(Math.round(this.esito.misura * q * 10) / 10)}` : `${Math.round(q * 100)}%`;
    this.esce = !!this.palco?.esce();
    this.cdr.detectChanges();
  }

  // ---------- Pagine ----------

  private nuovoId(): number {
    return Math.max(...this.dati!.pagine.flatMap(p => [p.id, ...p.forme.map(f => f.id)])) + 1;
  }
  apriPagina(id: number) {
    // Il numero del pezzo → la pagina scritta da cui viene.
    if (id === this.sel) return;
    this.sel = id;
    this.scelto = '';
    this.formeAperte = false;
    this.mostra();
  }
  aggiungiPagina(dopoQuesta: boolean, valori: Partial<Pagina> = {}) {
    const P = this.dati!.pagine, i = P.indexOf(this.p), nuova = { ...paginaVuota(this.nuovoId()), ...valori };
    P.splice(dopoQuesta && i < P.length - 1 ? i + 1 : P.length - 1, 0, nuova);
    this.sel = nuova.id;
    this.scelto = '';
    this.mostra();
  }
  sposta(n: number) {
    const P = this.dati!.pagine, i = P.indexOf(this.p), j = i + n;
    if (j <= 0 || j >= P.length - 1) return;
    [P[i], P[j]] = [P[j], P[i]];
    this.mostra();
  }
  duplicaPagina() {
    const P = this.dati!.pagine, nuova = copia(this.p);
    nuova.id = this.nuovoId();
    nuova.forme.forEach((f, i) => f.id = nuova.id + 1 + i);
    P.splice(P.indexOf(this.p) + 1, 0, nuova);
    this.sel = nuova.id;
    this.scelto = '';
    this.mostra();
  }
  togliPagina() {
    const P = this.dati!.pagine, i = P.indexOf(this.p);
    if (this.p.tipo !== 'pag') return;
    P.splice(i, 1);
    this.sel = P[Math.max(0, i - 1)].id;
    this.scelto = '';
    this.mostra();
    this.avvisa('Pagina tolta. Se ci ripensi, tocca Annulla.');
  }
  rispondi(a: Avviso) {
    if (a.aggiungi) for (let i = 0; i < a.aggiungi; i++) this.aggiungiPagina(false, { titolo: 'Appunti', spazio: 'righe' });
    else {
      const p = this.dati!.pagine.find(x => x.id === a.pagina);
      if (p) p.unita = !!a.unita;
      this.mostra();
    }
  }
  scegliCarattere(c: number) {
    this.dati!.carattere = c;
    this.dati!.pagine.forEach(p => p.unita = false);
    this.mostra();
  }

  // ---------- Il modulo della pagina ----------

  sfondoDi(p: Pagina) { return sfondo(p, this.dati!.S); }
  inchiostroDi(p: Pagina) { return inchiostro(p, this.dati!.S); }
  coloriDiPrima() { this.p.bg = this.p.fg = ''; this.mostra(); }
  sfondoATutte() {
    const bg = this.p.bg;
    this.dati!.pagine.forEach(p => { if (p.tipo === 'pag') p.bg = bg; });
    this.mostra();
  }
  cambiaSpazio() { delete this.p.pos['s']; this.p.fisso = null; }
  /** La disposizione torna a deciderla il sito. */
  sciolta() { this.p.fisso = null; }
  secondoTesto(si: boolean) {
    if (si) this.p.testi.push({ h: '', t: '' });
    else { this.p.testi.pop(); delete this.p.pos['x1']; this.scelto = ''; }
    this.p.fisso = null;
    this.mostra();
  }
  cambiaIntera() {
    if (this.p.tipo === 'cop' && !this.p.intera && !this.p.logo) this.p.logo = 'destra';
    this.scelto = '';
  }

  usaStile(k: string) {
    this.dati!.stile = k;
    this.dati!.S = { ...STILI[k].s };
    this.mostra();
  }
  cambiaTitoli() { this.dati!.S.p = this.dati!.S.fh === 'IM Fell English SC' ? 400 : 700; }

  // ---------- Spostare e ingrandire ----------

  /** Appena si sposta qualcosa a mano, la disposizione della pagina si ferma. */
  private ferma() {
    const p = this.p;
    if (p.tipo !== 'pag' || p.fisso) return;
    const L = this.esito.pagine.filter(q => q._o === p.id);
    if (L.length === 1) p.fisso = copia({ t: L[0]._lay.t, k: L[0]._lay.k, a: L[0]._lay.a, sl: L[0]._lay.sl });
  }
  get nomeScelto(): string {
    const k = this.scelto;
    return /^b*x/.test(k) ? 'Testo' : eScritta(k) ? 'Scritta' : /^b*s$/.test(k) ? 'Spazio per scrivere' : k === 'd' ? 'Disegno' : 'Immagine';
  }
  get scritta() { return eScritta(this.scelto); }
  get mossi() { return Object.keys(this.p.pos).length; }
  ingrandisci(n: 1 | -1) {
    const s = this.p.pos[this.scelto]?.s ?? 1;
    this.palco?.ingrandisci(s + n * (/^b*x/.test(this.scelto) ? .5 / this.esito.misura : .1));
  }
  rimetti(tutto: boolean) {
    if (tutto) this.p.pos = {}; else delete this.p.pos[this.scelto];
    if (!this.mossi) this.p.fisso = null;
    if (tutto) this.scelto = '';
    this.mostra();
  }

  // ---------- Frecce, archi, riquadri e forme ----------

  private ultima: Pick<Forma, 'st' | 'sp' | 'colore'> = { st: 'continuo', sp: 4, colore: '' };
  aggiungiSegno(tipo: TipoForma, fig = 'cerchio') {
    // Ognuno un po' più in basso del precedente, così non si coprono.
    const k = this.p.forme.length % 6 * 22;
    const f: Forma = {
      id: this.nuovoId(), tipo, x1: 190, y1: 400 + k, x2: 400, y2: 400 + k, mx: 295, my: 320 + k, punta: 'una', tondo: true,
      pieno: '', dietro: false, fig, ...this.ultima,
    };
    if (tipo === 'riquadro') { f.y1 = 330 + k; f.y2 = 480 + k; }
    if (tipo === 'forma') { f.x1 = 216; f.x2 = 376; f.y1 = 330 + k; f.y2 = 490 + k; }
    if (tipo === 'arco') f.y2 += 60;
    this.p.forme.push(f);
    this.scelto = 'f' + f.id;
    this.formeAperte = false;
    this.mostra();
  }
  nomeSegno(f: Forma) { return { freccia: 'Freccia', arco: 'Arco', riquadro: 'Riquadro', forma: FIGURE[f.fig].nome }[f.tipo]; }
  cambiaSegno() {
    const f = this.f!;
    this.ultima = { st: f.st, sp: f.sp, colore: f.colore };
    this.palco?.ridisegnaSegni();
  }
  riempi(si: boolean) { const f = this.f!; f.pieno = si ? '#e4dcf5' : ''; f.dietro = true; this.cambiaSegno(); }
  togliSegno() { this.p.forme = this.p.forme.filter(f => 'f' + f.id !== this.scelto); this.scelto = ''; this.mostra(); }
  duplicaSegno() {
    const f = { ...this.f!, id: this.nuovoId() };
    for (const k of ['x1', 'x2', 'mx', 'y1', 'y2', 'my'] as const) f[k] += 24;
    this.p.forme.push(f);
    this.scelto = 'f' + f.id;
    this.mostra();
  }

  // ---------- Immagini ----------

  urlImmagine(id: string) { return this.immagini.get(id)?.url ?? ''; }

  /** Se cambiano le immagini si rimettono in ordine da sole (titoli e testi spostati restano dove sono). */
  private libera(p: Pagina) {
    p.fisso = null;
    p.intera = false;
    for (const k of Object.keys(p.pos)) if (/^b*(i\d+|d)$/.test(k)) delete p.pos[k];
    this.scelto = '';
  }
  togliImmagine(j: number) { this.libera(this.p); this.p.img.splice(j, 1); this.mostra(); }

  private async tieni(id: string, file: Blob) {
    const b = await apri(file), z = Math.min(1, 900 / Math.max(b.width, b.height)), tela = document.createElement('canvas');
    tela.width = Math.max(1, Math.round(b.width * z));
    tela.height = Math.max(1, Math.round(b.height * z));
    tela.getContext('2d')!.drawImage(b, 0, 0, tela.width, tela.height);
    if ('close' in b) b.close();
    this.immagini.set(id, { file, url: URL.createObjectURL(await inBlob(tela, file.type)) });
  }

  /** Rimpicciolisce la foto quanto basta per la stampa e la carica (sul server si salva cifrata). */
  async carica(input: HTMLInputElement) {
    const file = [...(input.files ?? [])], p = this.p, no: string[] = [];
    input.value = '';
    this.avvisoImmagini = '';
    this.caricoImmagini += file.length;
    for (const f of file) {
      try {
        const b = await apri(f), z = Math.min(1, LATO_MASSIMO / Math.max(b.width, b.height)), tela = document.createElement('canvas');
        tela.width = Math.round(b.width * z);
        tela.height = Math.round(b.height * z);
        if (!tela.width || !tela.height) throw new Error('vuota');
        const g = tela.getContext('2d', { willReadFrequently: true })!;
        g.drawImage(b, 0, 0, tela.width, tela.height);
        if ('close' in b) b.close();
        let pronta = await inBlob(tela, 'image/jpeg');
        if (f.type !== 'image/jpeg' && this.trasparente(g, tela)) pronta = await inBlob(tela, 'image/png');
        const id = await firstValueFrom(this.servizio.caricaImmagine(pronta));
        await this.tieni(id, pronta);
        const r = Math.min(6, Math.max(.2, tela.width / tela.height));
        // Intanto con Annulla la pagina potrebbe essere un'altra copia, o non esserci più.
        const dove = this.dati?.pagine.find(x => x.id === p.id);
        if (dove) { this.libera(dove); dove.img.push({ id, r }); }
      } catch (err) {
        const e = err as HttpErrorResponse;
        no.push(e.status ? `${f.name} (${e.error?.error ?? 'errore del server'})` : f.name);
      }
      this.caricoImmagini--;
      this.mostra();
    }
    if (no.length) this.avvisoImmagini = `Non sono riuscito a caricare: ${no.join(', ')}. Prova con una foto JPG o PNG.`;
    this.cdr.detectChanges();
  }
  private trasparente(g: CanvasRenderingContext2D, tela: HTMLCanvasElement): boolean {
    const d = g.getImageData(0, 0, tela.width, tela.height).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
    return false;
  }

  /** Scarica le immagini del libretto che non ci sono ancora, poche alla volta. */
  private async scaricaImmagini() {
    const servono = [...new Set(this.dati!.pagine.flatMap(p => p.img.map(i => i.id)))]
      .filter(id => !this.immagini.has(id) && !this.inArrivo.has(id) && !this.mancanti.has(id));
    if (!servono.length) return;
    servono.forEach(id => this.inArrivo.add(id));
    const lavora = async () => {
      for (let id = servono.shift(); id && !this.chiusa; id = servono.shift()) {
        try { await this.tieni(id, await firstValueFrom(this.servizio.immagine(id))); } catch { this.mancanti.add(id); }
        this.inArrivo.delete(id);
        this.dopo();
      }
    };
    await Promise.all([lavora(), lavora(), lavora(), lavora()]);
    if (this.mancanti.size && !this.chiusa) this.avvisoImmagini = 'Alcune immagini non si sono caricate: ricarica la pagina per riprovare.';
  }

  // ---------- Canzoniere ----------

  apriCanti(j: number) {
    this.cantiPer = j;
    this.cercaCanto = '';
    this.cercaCanti();
    setTimeout(() => document.getElementById('cerca-canto')?.focus());
  }
  cercaCanti(attesa = 0) {
    clearTimeout(this.timerCerca);
    this.cantiInCorso = true;
    this.timerCerca = window.setTimeout(() => {
      const cerca = this.cercaCanto;
      this.servizioCanti.elenco(cerca).subscribe({
        next: canti => { if (cerca === this.cercaCanto) { this.canti = canti; this.cantiErrore = ''; this.cantiInCorso = false; } },
        error: () => { this.cantiErrore = 'Il canzoniere non risponde. Riprova tra poco.'; this.cantiInCorso = false; },
      });
    }, attesa);
  }
  async prendiCanto(c: CantoElenco) {
    const j = this.cantiPer!, p = this.p, b = p.testi[j];
    if (b?.t.trim() && !(await this.conferma.chiedi('Sostituire il testo?', `Al posto di quello che c'è ora metto "${c.titolo}".`, 'Sostituisci'))) return;
    this.servizioCanti.dettaglio(c.id).subscribe({
      next: canto => {
        const t = senzaAccordi(canto.testo).split('\n').map(r => r.trim()).join('\n').trim().slice(0, MAX_TESTO);
        if (p.testi[j]) p.testi[j] = { h: canto.titolo, t };
        this.cantiPer = null;
        this.mostra();
      },
      error: () => this.cantiErrore = 'Non sono riuscito a prendere questo canto. Riprova.',
    });
  }

  // ---------- PDF ----------

  async scarica(tipo: TipoPdf) {
    if (this.pdf || !this.dati) return;
    if (this.inArrivo.size || this.caricoImmagini) { this.avvisa('Aspetta un attimo: le immagini si stanno ancora caricando.'); return; }
    if (this.mancanti.size) { this.avvisa('Mancano delle immagini: ricarica la pagina e riprova.'); return; }
    this.pdf = { tipo, pagina: 0 };
    this.cdr.detectChanges();
    try {
      await caricaCaratteri();
      const file = await creaPdf(tipo, this.nome, this.dati, this.esito.pagine, this.esito.misura, id => this.immagini.get(id)?.file,
        n => { if (this.pdf) this.pdf.pagina = n; this.cdr.detectChanges(); });
      const url = URL.createObjectURL(file), a = document.createElement('a');
      a.href = url;
      a.download = `${this.nome.replace(/[\\/:*?"<>|]/g, '').trim() || 'libretto'} - ${{ copisteria: 'copisteria', piegare: 'da piegare', leggere: 'da leggere' }[tipo]}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      console.error('PDF del libretto:', err);
      this.avvisa('Non sono riuscito a fare il PDF. Riprova; se continua, ricarica la pagina.');
    }
    this.pdf = null;
    this.cdr.detectChanges();
  }

  private async avvisa(messaggio: string) {
    const toast = await this.toastCtrl.create({ message: messaggio, duration: 2800, position: 'top' });
    await toast.present();
  }
}
