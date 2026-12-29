// Il "ragionamento" del libretto: con che carattere sta tutto, quali pagine conviene dividere,
// dove mettere le immagini. Misura le pagine vere, disegnandole fuori dallo schermo.
import { DatiCreaLibretto, Disposizione, Immagine, Pagina, Testo, conVirgola } from './modello';
import { Contesto, PaginaPronta, disegna } from './disegno';

/** Sotto questo carattere si legge male; sopra il massimo non serve andare da soli. */
const MINIMO = 8, MASSIMO = 11, TETTO = 14;
export const PASSI = Array.from({ length: (TETTO - 5) * 2 + 1 }, (_, i) => 5 + i / 2);

/** Una frase per chi fa il libretto, con (forse) un pulsante che cambia la decisione del sito. */
export interface Avviso {
  testo: string;
  pulsante?: string;
  /** La pagina da tenere unita, o da lasciar decidere al sito. */
  pagina?: number;
  unita?: boolean;
  /** Quante pagine aggiungere. */
  aggiungi?: number;
}
export interface Esito { pagine: PaginaPronta[]; misura: number; avvisi: Avviso[] }

const conTesto = (p: Pagina) => p.testi.filter(b => b.t.trim() || b.h.trim());
const multiplo4 = (n: number) => Math.ceil(n / 4) * 4;

export class Impaginatore {
  private banco = document.createElement('div');
  /** Le misure già fatte: scrivendo in una pagina non si rimisurano le altre. */
  private fatte = new Map<string, { m: number; modi: PaginaPronta['_modi'] }>();
  private messe = new Map<string, Disposizione>();

  constructor() {
    this.banco.className = 'libretto-banco';
    this.banco.setAttribute('aria-hidden', 'true');
    document.body.appendChild(this.banco);
  }
  distruggi() { this.banco.remove(); }
  /** I caratteri sono arrivati: le misure di prima non valgono più. */
  dimentica() { this.fatte.clear(); this.messe.clear(); }

  private dati!: DatiCreaLibretto;

  private entra(p: PaginaPronta, c: number): boolean {
    const x: Contesto = { S: this.dati.S, colori: false, c, num: 1, misurando: true, indirizzo: () => '' };
    this.banco.innerHTML = disegna(p, x);
    return [...this.banco.querySelectorAll('.corpo, .col')].every(e => e.scrollHeight <= e.clientHeight + 1);
  }

  /** Il carattere più grande con cui la pagina ci sta, con questa disposizione. */
  private massimo(p: PaginaPronta, lay: Disposizione): number {
    p._lay = lay;
    let a = -1, b = PASSI.length - 1;
    while (a < b) {
      const m = Math.ceil((a + b) / 2);
      if (this.entra(p, PASSI[m])) a = m; else b = m - 1;
    }
    return a < 0 ? 4.5 : PASSI[a];
  }

  /** Tutte le disposizioni possibili per questa pagina. */
  private modi(p: Pagina): Disposizione[] {
    if (p.fisso) return [{ ...p.fisso }];
    const T = conTesto(p).length, n = p.img.length, fuori: Disposizione[] = [];
    const colonne = !T ? ['uno'] as const : p.disp !== 'auto' ? [p.disp] : T > 1 ? ['due'] as const : ['uno', 'due'] as const;
    for (const t of colonne) {
      const affiancati = T > 1 && t === 'due';
      fuori.push(affiancati && !n ? { t, k: 'col', a: 0 } : { t, k: 'sotto' });
      if (n && affiancati) for (let a = 0; a <= n; a++) fuori.push({ t, k: 'col', a });
      if (n && T === 1 && t === 'uno' && p.disp === 'auto') fuori.push({ t, k: 'lato' });
    }
    return fuori;
  }

  /** Tutto quello che cambia le misure di una pagina (i colori no). */
  private chiave(p: Pagina): string {
    const { S } = this.dati;
    return JSON.stringify([S.fh, S.ft, S.tt, S.p, p.tipo, p.sopra, p.titolo, p.testi, p.img.map(i => i.r), p.intera, p.spazio, p.n, p.disp, p.fisso, p.info, p.chi]);
  }

  private valuta(p: PaginaPronta) {
    if (p.tipo !== 'pag' || !conTesto(p).length || (p.intera && p.img.length)) {
      p._lay = { t: 'uno', k: 'sotto' };
      p._m = 99;
      p._modi = [];
      return;
    }
    const k = this.chiave(p);
    let v = this.fatte.get(k);
    if (!v) {
      const modi = this.modi(p).map(l => ({ ...l, m: this.massimo(p, l) }));
      v = { modi, m: Math.max(...modi.map(l => l.m)) };
      if (this.fatte.size > 800) this.fatte.clear();
      this.fatte.set(k, v);
    }
    p._modi = v.modi;
    p._m = v.m;
  }

  /** Come mettere queste immagini in w × h: prova tutte le righe e tiene quella con le immagini più grandi. */
  private incastra(ids: number[], img: Immagine[], w: number, h: number) {
    let migliore: { v: number; r: [number, number, number][][] } | null = null;
    const n = ids.length, stacco = 12;
    for (let r = 1; r <= n; r++) {
      const gruppi: number[][] = [];
      for (let i = 0, k = 0; i < r; i++) {
        const q = Math.floor(n / r) + (i < n % r ? 1 : 0);
        gruppi.push(ids.slice(k, k += q));
      }
      const alta = (h - stacco * (r - 1)) / r;
      const out = gruppi.map(g => {
        const z = Math.max(20, Math.min(alta, (w - stacco * (g.length - 1)) / g.reduce((s, j) => s + img[j].r, 0)));
        return g.map(j => [j, Math.round(z * img[j].r), Math.round(z)] as [number, number, number]);
      });
      const lati = out.flat().map(([, a, b]) => Math.sqrt(a * b));
      const v = Math.min(...lati) + lati.reduce((a, b) => a + b, 0) / n;
      if (!migliore || v > migliore.v) migliore = { v, r: out };
    }
    return migliore;
  }

  /** Deciso il carattere, per ogni pagina sceglie la disposizione che lascia le immagini più grandi. */
  private sistema(p: PaginaPronta, c: number) {
    const n = p.img.length;
    if (p.intera && n) return;
    if (p.fisso?.sl) { p._lay = p.fisso; return; }
    const k = c + this.chiave(p), gia = this.messe.get(k);
    if (gia) { p._lay = gia; return; }
    let modi: (Disposizione & { m?: number })[] = p.tipo !== 'pag' ? [{ t: 'uno', k: 'sotto' }] : p._modi.length ? p._modi : this.modi(p);
    const buoni = modi.filter(l => l.m === undefined || l.m >= c);
    if (buoni.length) modi = buoni;
    let migliore: { v: number; x: Disposizione } | null = null;
    for (const { t, k: come, a } of modi) {
      const x: Disposizione = { t, k: come, a };
      p._lay = x;
      let v = t === 'uno' ? 20 : 0;
      if (n) {
        this.entra(p, c);
        const ids = p.img.map((_, i) => i), soloUna = p.tipo === 'pag' && conTesto(p).length > 0;
        let minimo = 1e9;
        x.sl = {};
        for (const e of this.banco.querySelectorAll<HTMLElement>('.im')) {
          const q = Number(e.dataset['q']), mie = come === 'col' ? (q ? ids.slice(a) : ids.slice(0, a)) : ids;
          if (!mie.length) continue;
          // Accanto a un testo un'immagine sola non diventa enorme.
          const z = this.incastra(mie, p.img, e.clientWidth, Math.min(e.clientHeight, soloUna && mie.length === 1 ? 300 : 9e3))!;
          x.sl[q] = z.r;
          minimo = Math.min(minimo, z.v);
        }
        v += minimo;
      }
      if (!migliore || v > migliore.v) migliore = { v, x };
    }
    p._lay = migliore!.x;
    if (this.messe.size > 800) this.messe.clear();
    this.messe.set(k, p._lay);
  }

  /** Divide una pagina in due: fra i testi, o fra le strofe, o le righe, o le frasi. */
  private dividi(p: PaginaPronta): PaginaPronta[] | null {
    const T = conTesto(p);
    let a: Testo[], b: Testo[];
    if (T.length > 1) { a = [T[0]]; b = T.slice(1); }
    else {
      const t = T[0].t.trim();
      let pezzi: string[] = [], unione = '';
      // Le frasi: un segno \0 dopo la punteggiatura (i Safari vecchi non sanno guardare "prima del taglio").
      const frasi = t.replace(/([.!?;»”])\s+/g, '$1\0');
      for (const [da, taglio, u] of [[t, /\n\s*\n/, '\n\n'], [t, /\n/, '\n'], [frasi, /\0/, ' ']] as [string, RegExp, string][]) {
        pezzi = da.split(taglio);
        unione = u;
        if (pezzi.length > 1) break;
      }
      if (pezzi.length < 2) return null;
      let i = 0, n = 0;
      while (i < pezzi.length - 1 && n + pezzi[i].length / 2 < t.length / 2) n += pezzi[i++].length;
      i = Math.max(1, i);
      a = [{ h: T[0].h, t: pezzi.slice(0, i).join(unione) }];
      b = [{ h: '', t: pezzi.slice(i).join(unione) }];
    }
    return [
      { ...p, testi: a, img: [], spazio: '', fisso: null },
      { ...p, sopra: '', titolo: '', testi: b, _seg: p._seg + 'b', fisso: null, forme: [] },
    ];
  }

  ragiona(dati: DatiCreaLibretto): Esito {
    this.dati = dati;
    const forzato = dati.carattere, avvisi: Avviso[] = [];
    const L: PaginaPronta[] = dati.pagine.map(p => ({ ...p, _o: p.id, _seg: '', _lay: { t: 'uno', k: 'sotto' }, _m: 0, _modi: [] }));
    L.forEach(p => this.valuta(p));

    // 1. Dividere? Si parte dalla pagina più piena. Conviene se da sola farebbe scendere il
    //    carattere sotto il minimo, o se le altre ci guadagnano parecchio senza un foglio in più.
    const intoccabili = new Set<PaginaPronta>(), divise = new Map<number, { m: number; n: number }>();
    for (let giro = 0; giro < 200; giro++) {
      const [x, altra] = L.filter(p => !intoccabili.has(p)).sort((a, b) => a._m - b._m);
      if (!x || x._m >= (forzato || 10)) break;
      const guadagno = Math.min(MASSIMO, altra?._m ?? MASSIMO) - x._m;
      if (!forzato && !(x._m < MINIMO || (guadagno >= 1.5 && multiplo4(L.length + 1) === multiplo4(L.length)))) break;
      const due = x.unita ? null : this.dividi(x);
      if (!due) {
        // Una pagina che non si può dividere non deve impedire di dividere le altre.
        intoccabili.add(x);
        continue;
      }
      due.forEach(p => this.valuta(p));
      L.splice(L.indexOf(x), 1, ...due);
      const d = divise.get(x._o) ?? { m: x._m, n: 1 };
      d.n++;
      divise.set(x._o, d);
    }
    const inOrdine = [...divise].map(([id, d]) => ({ id, d, i: L.findIndex(p => p._o === id) })).sort((a, b) => a.i - b.i);
    for (const { id, d, i } of inOrdine) {
      avvisi.push({
        testo: forzato ? `Con il carattere ${conVirgola(forzato)} la pagina ${i} è diventata ${d.n} pagine.`
          : `Ho diviso la pagina ${i}: tutta su una sola il carattere di tutto il libretto sarebbe sceso a ${conVirgola(d.m)}.`,
        pulsante: 'Tienila unita', pagina: id, unita: true,
      });
    }

    // 2. Il carattere: uno solo per tutto il libretto, quello della pagina più piena.
    const misura = Math.min(forzato || MASSIMO, ...L.map(p => p._m)), piena = L.findIndex(p => p._m === misura);
    L.forEach(p => this.sistema(p, misura));
    if (forzato && misura < forzato)
      avvisi.push({ testo: `Non riesco ad arrivare a ${conVirgola(forzato)}: la pagina ${piena} è troppo piena, quindi resto a ${conVirgola(misura)} ovunque.` });
    else if (!forzato && misura < MASSIMO && piena >= 0)
      avvisi.push({ testo: `Il carattere è ${conVirgola(misura)} in tutto il libretto: lo decide la pagina ${piena}, la più piena.` });
    if (misura <= 4.5) avvisi.push({ testo: `Nella pagina ${piena} c'è più testo di quanto ce ne stia: una parte verrebbe tagliata.` });
    else if (misura < MINIMO) avvisi.push({ testo: 'È sotto l’8: in stampa si legge a fatica.' });

    // 3. Il resto: pagine tenute unite, colori, numero di pagine.
    for (const p of dati.pagine) if (p.unita)
      avvisi.push({ testo: `La pagina «${p.titolo || p.testi[0]?.h || 'senza titolo'}» resta unita, come hai chiesto.`, pulsante: 'Decida il sito', pagina: p.id, unita: false });
    if (!dati.colori) {
      const colorato = (c: string) => !!c && !/^#(..)\1\1$/i.test(c);
      const quali = L.map((p, i) => ({ p, i })).filter(({ p }) => p.tipo === 'pag'
        && (colorato(p.bg) || p.forme.some(f => colorato(f.colore) || colorato(f.pieno)))).map(({ i }) => i);
      if (quali.length) avvisi.push({ testo: `Ci sono colori a pagina ${quali.join(', ')}: in copisteria va stampata a colori, anche se l’interno è in bianco e nero.` });
    }
    const resto = L.length % 4;
    avvisi.push(resto
      ? { testo: `Le pagine sono ${L.length}: per stampare devono essere un multiplo di 4. ${4 - resto === 1 ? 'Ne manca 1' : `Ne mancano ${4 - resto}`}.`, pulsante: 'Aggiungi spazio per scrivere', aggiungi: 4 - resto }
      : { testo: `${L.length} pagine: ${L.length / 4 === 1 ? '1 foglio' : `${L.length / 4} fogli`} A4, conto giusto per la stampa.` });
    this.banco.innerHTML = '';
    return { pagine: L, misura, avvisi };
  }
}
