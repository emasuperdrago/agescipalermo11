// "Crea libretto": com'è fatto un libretto (quello che si salva), gli stili pronti e le scelte.
// Le misure sono in punti della pagina: A5 = 592 × 840, cioè 4 punti per millimetro.

export const LARGA = 592;
export const ALTA = 840;

export interface Testo { h: string; t: string }
/** Un'immagine: il suo codice sul server e quanto è larga rispetto all'altezza. */
export interface Immagine { id: string; r: number }
/** Qualcosa spostato a mano: di quanto, quanto è grande e (per le scritte) quanto è largo. */
export interface Posizione { x: number; y: number; s: number; w?: number }
export type TipoSpazio = '' | 'righe' | 'riquadri' | 'specchio' | 'stella' | 'pesce' | 'bussola';
export type TipoForma = 'freccia' | 'arco' | 'riquadro' | 'forma';
export type Tratto = 'continuo' | 'tratteggiato' | 'puntini';

export interface Forma {
  id: number;
  tipo: TipoForma;
  x1: number; y1: number; x2: number; y2: number;
  /** Il punto da cui passa la curva dell'arco. */
  mx: number; my: number;
  punta: 'una' | 'due' | 'no';
  tondo: boolean;
  st: Tratto;
  sp: number;
  /** Vuoto: il colore delle scritte della pagina. */
  colore: string;
  /** Il colore dentro, o vuoto. */
  pieno: string;
  dietro: boolean;
  /** Quale figura (solo tipo "forma"). */
  fig: string;
}

/** Come sono messe le cose in una pagina: testo a una o due colonne, immagini sotto, in colonna o di lato. */
export interface Disposizione {
  t: 'uno' | 'due';
  k: 'sotto' | 'col' | 'lato';
  /** Quante immagini vanno nella prima colonna. */
  a?: number;
  /** Le righe di immagini di ogni spazio: [quale, larga, alta]. */
  sl?: Record<string, [number, number, number][][]>;
}

export interface Pagina {
  id: number;
  tipo: 'cop' | 'pag' | 'retro';
  sopra: string;
  titolo: string;
  testi: Testo[];
  img: Immagine[];
  /** La prima immagine riempie tutta la pagina. */
  intera: boolean;
  spazio: TipoSpazio;
  /** Quanti riquadri. */
  n: number;
  disp: 'auto' | 'uno' | 'due';
  /** Colori scelti per questa pagina; vuoti = quelli dello stile (o bianco). */
  bg: string;
  fg: string;
  pos: Record<string, Posizione>;
  /** Dopo che si sposta qualcosa a mano la disposizione non cambia più da sola. */
  fisso: Disposizione | null;
  forme: Forma[];
  /** Vero se chi scrive ha chiesto di non dividerla in più pagine. */
  unita: boolean;
  // Copertina e retro
  info: string;
  logo: 'destra' | 'sinistra' | '';
  chi: boolean;
  /** Senza il disegno del campo. */
  vuota: boolean;
}

export interface Stile {
  /** Caratteri di titoli e testo, grandezza e peso dei titoli. */
  fh: string; ft: string; tt: number; p: number;
  /** Copertina e retro: sfondo e scritte. Interno: colore dei titoli. */
  bg: string; fg: string; ct: string;
  al: 'left' | 'center';
  sottolineato: boolean;
  /** La linea sopra il numero di pagina. */
  linea: boolean;
}

export interface DatiCreaLibretto {
  stile: string;
  S: Stile;
  colori: boolean;
  /** Il carattere scelto per tutto il libretto; 0 = decide il sito. */
  carattere: number;
  pagine: Pagina[];
}

export const STILI: Record<string, { nome: string; dice: string; s: Stile }> = {
  essenziale: { nome: 'Essenziale', dice: 'Pulito, per uscite e messa', s: { fh: 'Poppins', ft: 'Lora', tt: 20, p: 700, bg: '#ffffff', fg: '#1b1430', ct: '#462678', al: 'left', sottolineato: false, linea: false } },
  magia: { nome: 'Magia', dice: 'Copertina notte e oro', s: { fh: 'Almendra', ft: 'Bitter', tt: 25, p: 700, bg: '#04142b', fg: '#f2a52e', ct: '#8a5a00', al: 'center', sottolineato: true, linea: false } },
  giungla: { nome: 'Giungla', dice: 'Tondo e allegro, per il branco', s: { fh: 'Baloo 2', ft: 'Nunito', tt: 25, p: 700, bg: '#f0d3a2', fg: '#4a2c12', ct: '#2f6b2a', al: 'center', sottolineato: false, linea: false } },
  avventura: { nome: 'Avventura', dice: 'Da vecchia mappa, per il reparto', s: { fh: 'IM Fell English SC', ft: 'Alegreya', tt: 25, p: 400, bg: '#2f4a2b', fg: '#f1e3bf', ct: '#7a3b12', al: 'left', sottolineato: false, linea: true } },
  strada: { nome: 'Strada', dice: 'Sobrio e arioso, per il clan', s: { fh: 'Josefin Sans', ft: 'Source Sans 3', tt: 22, p: 700, bg: '#a3271f', fg: '#ffffff', ct: '#a3271f', al: 'left', sottolineato: false, linea: true } },
};
export const CARATTERI_TITOLI = ['Poppins', 'Almendra', 'Baloo 2', 'IM Fell English SC', 'Josefin Sans'];
export const CARATTERI_TESTO = ['Lora', 'Bitter', 'Nunito', 'Alegreya', 'Source Sans 3'];

export const SPAZI: { valore: TipoSpazio; nome: string }[] = [
  { valore: '', nome: 'Niente' }, { valore: 'righe', nome: 'Righe' }, { valore: 'riquadri', nome: 'Riquadri' },
  { valore: 'specchio', nome: 'Specchio' }, { valore: 'stella', nome: 'Stella' }, { valore: 'pesce', nome: 'Pesce' },
  { valore: 'bussola', nome: 'Bussola delle branche' },
];
export const TRATTI: { valore: Tratto; nome: string }[] = [
  { valore: 'continuo', nome: 'Continuo' }, { valore: 'tratteggiato', nome: 'Tratteggiato' }, { valore: 'puntini', nome: 'A puntini' },
];
export const SPESSORI = [{ valore: 2, nome: 'Fine' }, { valore: 4, nome: 'Medio' }, { valore: 7, nome: 'Spesso' }];
/** Le figure di "Forme", disegnate in un quadrato 100 × 100. */
export const FIGURE: Record<string, { nome: string; d: string }> = {
  cerchio: { nome: 'Cerchio', d: 'M50 0C77.6 0 100 22.4 100 50C100 77.6 77.6 100 50 100C22.4 100 0 77.6 0 50C0 22.4 22.4 0 50 0z' },
  triangolo: { nome: 'Triangolo', d: 'M50 0L100 100L0 100z' },
  rombo: { nome: 'Rombo', d: 'M50 0L100 50L50 100L0 50z' },
  esagono: { nome: 'Esagono', d: 'M25 0L75 0L100 50L75 100L25 100L0 50z' },
  stella: { nome: 'Stella', d: 'M50 0L61.8 36.2L100 38.2L69.1 61.8L80.9 100L50 77.6L19.1 100L30.9 61.8L0 38.2L38.2 36.2z' },
  cuore: { nome: 'Cuore', d: 'M50 100C20 74 0 54 0 28C0 10 12 0 26 0C38 0 47 8 50 20C53 8 62 0 74 0C88 0 100 10 100 28C100 54 80 74 50 100z' },
  fumetto: { nome: 'Fumetto', d: 'M14 0L86 0C94 0 100 6 100 14L100 62C100 70 94 76 86 76L42 76L20 100L24 76L14 76C6 76 0 70 0 62L0 14C0 6 6 0 14 0z' },
  nuvola: { nome: 'Nuvola', d: 'M24 92C8 92 0 80 0 68C0 56 8 47 18 45C14 24 28 8 44 10C52 -2 76 -2 80 18C92 20 98 32 94 44C104 54 102 76 90 84C84 92 76 92 70 92z' },
};

export const stringi = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const conVirgola = (n: number) => String(n).replace('.', ',');
/** Uno sfondo chiaro vuole scritte scure, e viceversa. */
export function chiaro(colore: string): boolean {
  const n = parseInt(colore.slice(1), 16);
  return (n >> 16) * .3 + (n >> 8 & 255) * .59 + (n & 255) * .11 > 150;
}

export function paginaVuota(id: number, tipo: Pagina['tipo'] = 'pag'): Pagina {
  return {
    id, tipo, sopra: '', titolo: '', testi: tipo === 'pag' ? [{ h: '', t: '' }] : [], img: [], intera: false, spazio: '', n: 3,
    disp: 'auto', bg: '', fg: '', pos: {}, fisso: null, forme: [], unita: false,
    info: '', logo: tipo === 'cop' ? 'destra' : '', chi: tipo === 'cop', vuota: false,
  };
}

/** Un libretto appena nato: la copertina col suo nome e il retro. In mezzo le pagine le aggiunge chi lo fa. */
export function librettoNuovo(nome: string): DatiCreaLibretto {
  return {
    stile: 'essenziale', S: { ...STILI['essenziale'].s }, colori: false, carattere: 0,
    pagine: [{ ...paginaVuota(1, 'cop'), titolo: nome }, { ...paginaVuota(2, 'retro'), info: 'Gruppo scout Palermo 11' }],
  };
}

// ---------- Pulizia di quello che arriva dal server ----------
// Le pagine si disegnano scrivendo HTML: colori, numeri e scelte finiscono dentro agli stili, quindi
// di un libretto salvato (magari da qualcun altro) si tiene solo quello che ha la forma giusta.

const numero = (v: unknown, a: number, b: number, se: number) =>
  typeof v === 'number' && Number.isFinite(v) ? stringi(v, a, b) : se;
const colore = (v: unknown, se = '') => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : se;
const frase = (v: unknown, max = 500) => typeof v === 'string' ? v.slice(0, max) : '';
const fra = <T>(v: unknown, ammessi: readonly T[], se: T): T => ammessi.includes(v as T) ? v as T : se;
const oggetto = (v: unknown): Record<string, any> => v && typeof v === 'object' ? v as Record<string, any> : {};
const lista = (v: unknown): any[] => Array.isArray(v) ? v : [];
export const MAX_TESTO = 40000;

function pulisciDisposizione(v: unknown, quante: number): Disposizione | null {
  if (!v) return null;
  const d = oggetto(v), sl: Disposizione['sl'] = {};
  for (const q of ['0', '1']) {
    const righe = lista(oggetto(d['sl'])[q]);
    if (righe.length) sl[q] = righe.slice(0, 40).map(r => lista(r).slice(0, 40)
      .map(x => [numero(x?.[0], 0, 99, 0), numero(x?.[1], 1, LARGA, 50), numero(x?.[2], 1, ALTA, 50)] as [number, number, number])
      .filter(([i]) => Number.isInteger(i) && i < quante));
  }
  return { t: fra(d['t'], ['uno', 'due'] as const, 'uno'), k: fra(d['k'], ['sotto', 'col', 'lato'] as const, 'sotto'), a: numero(d['a'], 0, 99, 0), sl };
}

function pulisciForma(v: unknown, id: number): Forma {
  const f = oggetto(v), x = (k: string, se: number) => numero(f[k], -LARGA, LARGA * 2, se), y = (k: string, se: number) => numero(f[k], -ALTA, ALTA * 2, se);
  return {
    id, tipo: fra(f['tipo'], ['freccia', 'arco', 'riquadro', 'forma'] as const, 'freccia'),
    x1: x('x1', 190), y1: y('y1', 400), x2: x('x2', 400), y2: y('y2', 400), mx: x('mx', 295), my: y('my', 320),
    punta: fra(f['punta'], ['una', 'due', 'no'] as const, 'una'), tondo: f['tondo'] !== false,
    st: fra(f['st'], ['continuo', 'tratteggiato', 'puntini'] as const, 'continuo'), sp: fra(f['sp'], [2, 4, 7], 4),
    colore: colore(f['colore']), pieno: colore(f['pieno']), dietro: !!f['dietro'], fig: fra(f['fig'], Object.keys(FIGURE), 'cerchio'),
  };
}

function pulisciPagina(v: unknown, id: number, tipo: Pagina['tipo'], prossimo: () => number): Pagina {
  const p = oggetto(v), vuota = paginaVuota(id, tipo);
  const img = lista(p['img']).filter(i => /^[0-9a-f-]{36}$/.test(i?.id)).slice(0, 40).map(i => ({ id: i.id as string, r: numero(i.r, .2, 6, 1) }));
  const pos: Pagina['pos'] = {};
  for (const [k, q] of Object.entries(oggetto(p['pos']))) {
    if (!/^b*([ts]|[xi]\d{1,2}|d|c[tic])$/.test(k)) continue;
    const o = oggetto(q);
    pos[k] = { x: numero(o['x'], -LARGA, LARGA, 0), y: numero(o['y'], -ALTA, ALTA, 0), s: numero(o['s'], .2, 4, 1) };
    if (o['w']) pos[k].w = numero(o['w'], 60, LARGA, 300);
  }
  const testi = lista(p['testi']).slice(0, 2).map(b => ({ h: frase(b?.h), t: frase(b?.t, MAX_TESTO) }));
  return {
    ...vuota, sopra: frase(p['sopra']), titolo: frase(p['titolo']), testi: tipo === 'pag' && !testi.length ? vuota.testi : testi, img,
    intera: !!p['intera'] && img.length > 0, spazio: fra(p['spazio'], SPAZI.map(s => s.valore), ''), n: Math.round(numero(p['n'], 1, 4, 3)),
    disp: fra(p['disp'], ['auto', 'uno', 'due'] as const, 'auto'), bg: colore(p['bg']), fg: colore(p['fg']), pos,
    fisso: pulisciDisposizione(p['fisso'], img.length), forme: lista(p['forme']).slice(0, 200).map(f => pulisciForma(f, prossimo())),
    unita: !!p['unita'], info: frase(p['info']), logo: fra(p['logo'], ['destra', 'sinistra', ''] as const, vuota.logo),
    chi: tipo === 'cop' && !!p['chi'], vuota: !!p['vuota'],
  };
}

/** Il libretto con dentro solo valori validi, e numeri nuovi per pagine e segni. */
export function pulisci(v: unknown): DatiCreaLibretto {
  const d = oggetto(v), stile = fra(d['stile'], Object.keys(STILI), 'essenziale'), base = STILI[stile].s, s = oggetto(d['S']);
  let id = 0;
  const prossimo = () => ++id;
  const pagine = lista(d['pagine']);
  const fh = fra(s['fh'], CARATTERI_TITOLI, base.fh);
  return {
    stile, colori: !!d['colori'], carattere: numero(d['carattere'], 0, 14, 0),
    S: { ...base, fh, ft: fra(s['ft'], CARATTERI_TESTO, base.ft), p: fh === 'IM Fell English SC' ? 400 : 700, bg: colore(s['bg'], base.bg), fg: colore(s['fg'], base.fg) },
    pagine: pagine.map((p, i) => pulisciPagina(p, prossimo(), i === 0 ? 'cop' : i === pagine.length - 1 ? 'retro' : 'pag', prossimo)),
  };
}
