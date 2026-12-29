// Il disegno di una pagina: dai dati all'HTML. Lo stesso HTML serve per l'anteprima, per misurare
// se il testo ci sta (impaginatore.ts) e per il PDF (pdf.ts), così sono sempre uguali.
// Quello che scrivono le persone passa SEMPRE da `esc`; colori, numeri e scelte da `pulisci` (modello.ts).
import { ALTA, Disposizione, FIGURE, Forma, LARGA, Pagina, Stile, Testo, TipoSpazio, chiaro } from './modello';

/** Una pagina pronta da disegnare (una pagina lunga può diventarne più di una). */
export interface PaginaPronta extends Pagina {
  /** Da quale pagina viene. */
  _o: number;
  /** "b", "bb"…: il secondo, terzo pezzo di una pagina divisa. */
  _seg: string;
  _lay: Disposizione;
  /** Il carattere più grande con cui ci sta. */
  _m: number;
  _modi: (Disposizione & { m: number })[];
}

export interface Contesto {
  S: Stile;
  colori: boolean;
  /** Il carattere del libretto, in punti tipografici. */
  c: number;
  num: number;
  /** Mentre si misura: niente immagini, segni e spostamenti fatti a mano. */
  misurando?: boolean;
  /** Il segno scelto ("f12"). */
  scelto?: string;
  /** Dove sta un'immagine (vuoto se non è ancora arrivata). */
  indirizzo: (id: string) => string;
}

/** Un'immagine trasparente, finché quella vera non è arrivata. */
export const VUOTA = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const LOGO = 'assets/logo-palermo11.png';
const SEGNI: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (t: string) => String(t).replace(/[&<>"']/g, c => SEGNI[c]);

const SCENA = '<svg viewBox="0 0 400 330" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"><circle cx="285" cy="85" r="42" fill="currentColor" stroke="none"/><path fill="currentColor" stroke="none" opacity=".35" d="M20 250l95-150 60 90 40-55 85 115z"/><path fill="currentColor" stroke="none" opacity=".6" d="M170 250l90-110 110 110z"/><path d="M12 252h376"/><path style="fill:var(--bg)" d="M125 175l-60 95h120z"/><path fill="currentColor" d="M125 205l-20 65h40z"/><path d="M125 175v-14M280 285l50-14M280 271l50 14"/><path fill="currentColor" stroke="none" d="M305 215c4 18 20 24 17 42-2 9-9 13-17 13s-16-4-17-13c-1-14 12-22 17-42z"/><path d="M60 40v18M51 49h18M150 28v14M143 35h14M205 70v12M199 76h12M355 160v12M349 166h12M30 110v12M24 116h12"/></svg>';

function righe(x: number, y: number, w: number, h: number, quante: number): string {
  let r = '';
  for (let i = 1; i <= quante; i++) r += `<path d="M${x} ${y + h * i / (quante + .2)}h${w}"/>`;
  return r;
}

/** Lo spazio per scrivere: righe, riquadri o un disegno con le righe dentro. */
function spazio(t: TipoSpazio, n: number): string {
  const svg = (v: string, b: string) => `<svg viewBox="0 0 ${v}" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">${b}</svg>`;
  const tr = 'stroke-width="1.6" stroke-dasharray="7 5"';
  switch (t) {
    case 'righe': return '<div class="righe"></div>';
    case 'riquadri': return `<div class="riquadri" style="grid-template-columns:repeat(${n > 2 ? 2 : 1},1fr)">${'<div class="riq"></div>'.repeat(n)}</div>`;
    case 'specchio': return svg('400 520', `<ellipse cx="200" cy="225" rx="135" ry="185"/><ellipse cx="200" cy="225" rx="158" ry="208"/><path d="M165 20c10 -24 60 -24 70 0M200 2v14M42 225c-22 0 -30 -18 -20 -34M358 225c22 0 30 -18 20 -34M150 429c-4 26 -26 40 -62 46h224c-36 -6 -58 -20 -62 -46M70 494h260"/><path stroke-width="2" d="M160 442c20 14 60 14 80 0"/><g ${tr}>${righe(92, 150, 216, 200, 6)}</g>`);
    case 'stella': return svg('500 480', `<path stroke-width="13" d="M250 25l66 146l159 17l-119 107l34 157l-140 -80l-140 80l34 -157L25 188l159 -17z"/><g ${tr}>${righe(165, 185, 170, 170, 6)}</g><path d="M60 40v36M42 58h36M440 40v36M422 58h36M60 400v36M42 418h36M448 390v36M430 408h36"/>`);
    case 'pesce': return svg('520 330', `<path stroke-width="8" d="M20 165C90 40 270 30 380 145l110 -95c-22 70 -22 160 0 230L380 185C270 300 90 290 20 165z"/><circle cx="90" cy="145" r="13" fill="currentColor"/><path stroke-width="6" d="M140 95c28 45 28 95 0 140"/><g ${tr}>${righe(180, 85, 170, 160, 5)}</g>`);
    case 'bussola': {
      const q = (x: number, y: number, s: string) => `<rect x="${x}" y="${y}" width="190" height="125" rx="14" ${tr}/><text x="${x + 95}" y="${y - 9}" text-anchor="middle" fill="currentColor" stroke="none" font-weight="700" font-size="19">${s}</text>`;
      return svg('496 620', q(5, 40, 'Branco') + q(300, 40, 'Reparto') + q(5, 485, 'Clan') + q(300, 485, 'Tutto il gruppo')
        + `<circle cx="248" cy="315" r="80" stroke-width="7"/><path fill="currentColor" d="M248 205l17 93l93 17l-93 17l-17 93l-17 -93l-93 -17l93 -17z"/><path ${tr} d="M120 175c0 60 40 40 58 75M376 175c0 60 -40 40 -58 75M120 455c0 -50 40 -40 58 -70M376 455c0 -50 -40 -40 -58 -70"/>`);
    }
  }
  return '';
}

/** Un testo: titoletto, strofe (divise da una riga vuota), **grassetto** e ritornelli. */
function testo(b: Testo, dueColonne: boolean, attributi: string): string {
  const strofe = b.t.normalize('NFC').trim().split(/\n\s*\n/).map(s => {
    const riga = esc(s).replace(/\*\*([^\n]+?)\*\*/g, '<b>$1</b>').replace(/\*\*/g, '');
    return `<p${/^\W*rit\b/i.test(s) ? ' class="rit"' : ''}>${riga}</p>`;
  }).join('');
  return `<div class="tx${dueColonne ? ' g' : ''}" ${attributi}>${b.h.trim() ? `<h4><span>${esc(b.h.normalize('NFC'))}</span></h4>` : ''}${strofe}</div>`;
}

export const sfondo = (p: Pagina, S: Stile) => p.bg || (p.tipo === 'pag' ? '#ffffff' : S.bg);
/** Il colore delle scritte: in copertina si sceglie, dentro dipende dallo sfondo. */
export const inchiostro = (p: Pagina, S: Stile) => p.tipo !== 'pag' ? p.fg || S.fg : chiaro(sfondo(p, S)) ? '#111111' : '#ffffff';

function variabili(p: Pagina, x: Contesto): string {
  const { S } = x, bg = sfondo(p, S), tc = inchiostro(p, S);
  return `--fh:'Lib ${S.fh}';--ft:'Lib ${S.ft}';--tt:${S.tt};--peso:${S.p};--bg:${bg};--tc:${tc};--al:${S.al};`
    + `--sott:${S.sottolineato ? 'underline' : 'none'};--c:${x.c};--ct:${x.colori && chiaro(bg) ? S.ct : tc};`;
}

/** Quello che serve per prendere e spostare un elemento: il suo nome e dove è stato messo. */
function presa(p: PaginaPronta, x: Contesto, k: string, stile = ''): string {
  k = (p._seg || '') + k;
  const q = x.misurando ? undefined : p.pos[k];
  const mosso = q ? `${q.w ? `position:absolute;left:0;top:0;width:${q.w}px;` : ''}transform:translate(${q.x}px,${q.y}px) scale(${q.s});` : '';
  return `data-m="${k}"${stile || mosso ? ` style="${stile}${mosso}"` : ''}`;
}

/**
 * Una scritta. Se la sua larghezza è stata cambiata a mano, il posto che occupava resta com'era
 * (una copia invisibile): così il resto della pagina non si muove.
 */
function scritta(p: PaginaPronta, x: Contesto, k: string, f: (attributi: string) => string): string {
  if (x.misurando || !p.pos[(p._seg || '') + k]?.w) return f(presa(p, x, k));
  return `<div class="posto${k === 'cc' ? ' posto--largo' : ''}">${f('aria-hidden="true" style="visibility:hidden"')}${f(presa(p, x, k))}</div>`;
}

/** Uno spazio per le immagini: vuoto mentre si misura, poi con le misure decise dall'impaginatore. */
function posti(p: PaginaPronta, x: Contesto, quante: number, quale: number): string {
  if (!quante) return '';
  const r = x.misurando ? null : p._lay.sl?.[quale];
  return `<div class="im${quante > 3 ? ' molte' : ''}" data-q="${quale}">${(r ?? []).map(riga => `<div class="ri">${riga.map(([j, w, h]) =>
    p.img[j] ? `<img alt="" ${presa(p, x, 'i' + j, `width:${w}px;height:${h}px;`)} data-im="${p.img[j].id}" src="${esc(x.indirizzo(p.img[j].id) || VUOTA)}">` : '').join('')}</div>`).join('')}</div>`;
}
const immagineIntera = (p: PaginaPronta, x: Contesto) =>
  `<div class="im piena"><img alt="" ${presa(p, x, 'i0')} data-im="${p.img[0].id}" src="${esc(x.indirizzo(p.img[0].id) || VUOTA)}"></div>`;

// ---------- Frecce, archi, riquadri e forme ----------

/** Il punto di controllo della curva che passa da (mx, my). */
const curva = (f: Forma): [number, number] => [2 * f.mx - (f.x1 + f.x2) / 2, 2 * f.my - (f.y1 + f.y2) / 2];
const figura = (k: string, x: number, y: number, w: number, h: number) =>
  FIGURE[k].d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, a, b) => `${x + a * w / 100} ${y + b * h / 100}`);
export const haDentro = (f: Forma) => f.tipo === 'riquadro' || f.tipo === 'forma';

function segno(f: Forma, scelto: boolean, strato: 'dietro' | 'sopra'): string {
  const w = f.sp, col = f.colore || 'var(--tc)';
  const tratto = f.st === 'tratteggiato' ? `stroke-dasharray="${w * 3 + 4} ${w * 2 + 5}"` : f.st === 'puntini' ? `stroke-dasharray="0.1 ${w * 2.4 + 2}"` : '';
  let d: string, punte = '';
  if (haDentro(f)) {
    const x = Math.min(f.x1, f.x2), y = Math.min(f.y1, f.y2), W = Math.abs(f.x2 - f.x1), H = Math.abs(f.y2 - f.y1);
    const r = f.tondo ? Math.min(20, W / 2, H / 2) : 0, a = `a${r} ${r} 0 0 1`;
    d = f.tipo === 'forma' ? figura(f.fig, x, y, W, H)
      : `M${x + r} ${y}h${W - 2 * r}${a} ${r} ${r}v${H - 2 * r}${a} ${-r} ${r}h${2 * r - W}${a} ${-r} ${-r}v${2 * r - H}${a} ${r} ${-r}z`;
  } else {
    const arco = f.tipo === 'arco', c = curva(f), lunga = 9 + w * 3;
    let a: number[] = [f.x1, f.y1], b: number[] = [f.x2, f.y2];
    const punta = (t: number[], q: number[]) => {
      const n = Math.hypot(t[0] - q[0], t[1] - q[1]) || 1, u = (t[0] - q[0]) / n, v = (t[1] - q[1]) / n;
      const m = [t[0] - u * lunga, t[1] - v * lunga], k = lunga * .55;
      punte += `M${t[0]} ${t[1]}L${m[0] - v * k} ${m[1] + u * k}L${m[0] + v * k} ${m[1] - u * k}z`;
      return [t[0] - u * lunga * .8, t[1] - v * lunga * .8];
    };
    const a0 = a, b0 = b;
    if (f.punta !== 'no') b = punta(b0, arco ? c : a0);
    if (f.punta === 'due') a = punta(a0, arco ? c : b0);
    // Una curva cubica (C) uguale alla quadratica (Q): la libreria del PDF le Q le disegna storte.
    const verso = (t: number[], i: number) => t[i] + (c[i] - t[i]) * 2 / 3;
    d = arco ? `M${a[0]} ${a[1]}C${verso(a, 0)} ${verso(a, 1)} ${verso(b, 0)} ${verso(b, 1)} ${b[0]} ${b[1]}` : `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`;
  }
  const pieno = !!f.pieno && haDentro(f), dietro = f.dietro && pieno;
  const disegno = `<path d="${d}" style="stroke:${col};${pieno ? `fill:${f.pieno}` : ''}" stroke-width="${w}" ${tratto}/>${punte ? `<path d="${punte}" style="fill:${col}"/>` : ''}`;
  if (strato === 'dietro')
    return dietro ? `<g data-f="f${f.id}" class="in" fill="none" stroke-linecap="round" stroke-linejoin="round">${disegno}</g>` : '';
  // La riga trasparente, larga, serve per prendere il segno col dito.
  return `<g data-f="f${f.id}" class="${scelto ? 'sf' : ''}${pieno ? ' in' : ''}" fill="none" stroke-linecap="${f.st === 'tratteggiato' ? 'butt' : 'round'}" stroke-linejoin="round">${dietro ? '' : disegno}<path class="pr" d="${d}" stroke="transparent" stroke-width="${w + 20}"/></g>`;
}
export const segni = (p: Pagina, strato: 'dietro' | 'sopra', scelto = '') =>
  `<svg class="fo ${strato}" viewBox="0 0 ${LARGA} ${ALTA}">${p.forme.map(f => segno(f, scelto === 'f' + f.id, strato)).join('')}</svg>`;

// ---------- La pagina ----------

export function disegna(p: PaginaPronta, x: Contesto): string {
  const [classi, dentro] = p.tipo === 'pag' ? interna(p, x) : copertina(p, x);
  const conSegni = p.forme.length > 0 && !x.misurando;
  // Sopra una foto a pagina intera anche le forme "dietro al testo" devono vedersi.
  const intera = p.intera && p.img.length > 0, dietro = conSegni ? segni(p, 'dietro') : '';
  return `<div class="lpg ${classi}" style="${variabili(p, x)}">${conSegni && !intera ? dietro : ''}${dentro}${conSegni && intera ? dietro : ''}${conSegni ? segni(p, 'sopra', x.scelto) : ''}</div>`;
}

function copertina(p: PaginaPronta, x: Contesto): [string, string] {
  const n = p.img.length, intera = p.intera && n > 0;
  const tondo = !chiaro(sfondo(p, x.S)) || intera;
  const logo = p.logo ? `<img class="logo${tondo ? ' logo--tondo' : ''}" alt="" src="${LOGO}" style="${p.logo === 'destra' ? 'right' : 'left'}:34px">` : '';
  if (intera) return ['cv', immagineIntera(p, x) + logo];
  const disegno = n ? posti(p, x, n, 0) : p.tipo === 'cop' && !p.vuota ? `<div ${presa(p, x, 'd')}>${SCENA}</div>` : '';
  return ['cv', `${logo}<div class="int">`
    + (p.titolo ? scritta(p, x, 'ct', a => `<h1 ${a}>${esc(p.titolo)}</h1>`) : '')
    + `<div class="dis">${disegno}</div>`
    + (p.info ? scritta(p, x, 'ci', a => `<div class="info" ${a}>${esc(p.info)}</div>`) : '')
    + (p.chi ? scritta(p, x, 'cc', a => `<div class="chi" ${a}><span>Il libretto di</span><i></i></div>`) : '')
    + '</div>'];
}

function interna(p: PaginaPronta, x: Contesto): [string, string] {
  const classi = x.colori ? '' : 'bn', n = p.img.length, L = p._lay;
  if (p.intera && n) return [classi, immagineIntera(p, x)];
  const T = p.testi.filter(b => b.t.trim() || b.h.trim());
  const sp = p.spazio ? `<div class="sp" ${presa(p, x, 's')}>${spazio(p.spazio, p.n)}</div>` : '';
  const titolo = p.titolo || p.sopra
    ? scritta(p, x, 't', a => `<div class="tit" ${a}>${p.sopra ? `<small>${esc(p.sopra)}</small>` : ''}${esc(p.titolo)}</div>`) : '';
  const testi = T.map((b, i) => scritta(p, x, 'x' + i, a => testo(b, T.length === 1 && L.t === 'due', a)));
  let corpo: string;
  if (T.length > 1 && L.t === 'due') {
    const a = T[0].t.length, b = T[1].t.length, col = L.k === 'col', na = L.a ?? 0;
    const larghe = a > b * 1.6 ? '1.45fr 1fr' : b > a * 1.6 ? '1fr 1.45fr' : '1fr 1fr';
    corpo = `<div class="cols${col ? '' : ' cols--basse'}" style="--gc:${larghe}"><div class="col">${testi[0]}${col ? posti(p, x, na, 0) : ''}</div>`
      + `<div class="col">${testi[1]}${col ? posti(p, x, n - na, 1) + sp : ''}</div></div>${col ? '' : posti(p, x, n, 0) + sp}`;
  } else if (L.k === 'lato') {
    corpo = `<div class="cols" style="--gc:1.6fr 1fr"><div class="col">${testi.join('')}</div><div class="col">${posti(p, x, n, 0)}</div></div>${sp}`;
  } else corpo = testi.join('') + posti(p, x, n, 0) + sp;
  return [classi, `<div class="dentro">${titolo}<div class="corpo">${corpo}</div></div><div class="n${x.S.linea ? ' linea' : ''}"><span>${x.num}</span></div>`];
}
