// Il PDF del libretto, fatto nel browser. Ogni pagina si disegna come nell'anteprima (stesso HTML,
// vedi disegno.ts) e poi si ricopia nel PDF pezzo per pezzo, ognuno nel punto esatto in cui sta:
// lettere vere (non una foto della pagina), disegni come linee, immagini alla misura giusta.
// Le librerie (pdf-lib e fontkit) si scaricano solo quando si chiede un PDF.
import type { PDFDocument, PDFFont, PDFImage, PDFPage } from 'pdf-lib';
import { ALTA, DatiCreaLibretto, LARGA } from './modello';
import { PaginaPronta, disegna, sfondo } from './disegno';
import { fileCarattere } from './caratteri';

export type TipoPdf = 'copisteria' | 'piegare' | 'leggere';

/** Punti tipografici del PDF per ogni punto della pagina (4 = 1 mm). */
const K = 72 / 25.4 / 4;
/** Lo spazio in più da tagliare: 3 mm. */
const AB = 12;
const DPI = 300 / 25.4 / 4; // pixel di un'immagine per ogni punto della pagina

interface Rgba { r: number; g: number; b: number; a: number }
interface Fonte { pdf: PDFFont; haLettera: (cp: number) => boolean }

function colore(testo: string): Rgba | null {
  const m = testo.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const [r, g, b, a = 1] = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  return a > 0 ? { r: r / 255, g: g / 255, b: b / 255, a } : null;
}

/** Le lettere come le vede chi legge (una faccina o una lettera con l'accento staccato è una sola). */
function lettere(t: string): { t: string; da: number }[] {
  const S = (Intl as any).Segmenter;
  if (S) return [...new S('it', { granularity: 'grapheme' }).segment(t)].map((s: any) => ({ t: s.segment, da: s.index }));
  let da = 0;
  return [...t].map(c => { const x = { t: c, da }; da += c.length; return x; });
}

/** Un rettangolo, anche con gli angoli tondi, come tracciato. */
function rettangolo(x: number, y: number, w: number, h: number, r: number): string {
  if (!r) return `M${x} ${y}L${x + w} ${y}L${x + w} ${y + h}L${x} ${y + h}Z`;
  const k = r * .5523;
  return `M${x + r} ${y}L${x + w - r} ${y}C${x + w - r + k} ${y} ${x + w} ${y + r - k} ${x + w} ${y + r}L${x + w} ${y + h - r}`
    + `C${x + w} ${y + h - r + k} ${x + w - r + k} ${y + h} ${x + w - r} ${y + h}L${x + r} ${y + h}C${x + r - k} ${y + h} ${x} ${y + h - r + k} ${x} ${y + h - r}`
    + `L${x} ${y + r}C${x} ${y + r - k} ${x + r - k} ${y} ${x + r} ${y}Z`;
}
const ellisse = (cx: number, cy: number, a: number, b: number) => {
  const k = .5523;
  return `M${cx - a} ${cy}C${cx - a} ${cy - b * k} ${cx - a * k} ${cy - b} ${cx} ${cy - b}C${cx + a * k} ${cy - b} ${cx + a} ${cy - b * k} ${cx + a} ${cy}`
    + `C${cx + a} ${cy + b * k} ${cx + a * k} ${cy + b} ${cx} ${cy + b}C${cx - a * k} ${cy + b} ${cx - a} ${cy + b * k} ${cx - a} ${cy}Z`;
};

/** Ricopia le pagine disegnate in un documento PDF di pagine A5 più 3 mm per lato. */
class Copiatore {
  private fonti = new Map<string, Promise<Fonte>>();
  private salite = new Map<string, number>();
  private figure = new Map<string, Promise<PDFImage>>();
  private pagina!: PDFPage;
  private chiaveFonte = new Map<PDFFont, any>();
  /** L'angolo della pagina sullo schermo. */
  private ox = 0;
  private oy = 0;

  constructor(private lib: typeof import('pdf-lib'), private doc: PDFDocument, private immagine: (id: string) => Blob | undefined) { }

  private X = (x: number) => (x - this.ox + AB) * K;
  private Y = (y: number) => (ALTA + AB - (y - this.oy)) * K;

  async copia(foglio: HTMLElement, bianconero: boolean) {
    const { rgb } = this.lib;
    this.pagina = this.doc.addPage([(LARGA + 2 * AB) * K, (ALTA + 2 * AB) * K]);
    this.chiaveFonte.clear();
    this.pagina.setTrimBox(AB * K, AB * K, LARGA * K, ALTA * K);
    this.pagina.setBleedBox(0, 0, (LARGA + 2 * AB) * K, (ALTA + 2 * AB) * K);
    const r = foglio.getBoundingClientRect();
    this.ox = r.x;
    this.oy = r.y;
    const bg = colore(getComputedStyle(foglio).backgroundColor);
    if (bg && bg.r + bg.g + bg.b < 3)
      this.pagina.drawRectangle({ x: 0, y: 0, width: this.pagina.getWidth(), height: this.pagina.getHeight(), color: rgb(bg.r, bg.g, bg.b) });
    const cose: { z: number; fai: () => Promise<void> | void }[] = [];
    this.scendi(foglio, bianconero, 0, cose);
    // L'ordinamento non rimescola chi ha lo stesso z-index: resta l'ordine della pagina.
    for (const c of cose.sort((a, b) => a.z - b.z)) await c.fai();
  }

  /** Elenca le cose da disegnare, ognuna col suo z-index (chi sta sopra a chi, vedi pagina.scss). */
  private scendi(e: Element, bn: boolean, z: number, cose: { z: number; fai: () => Promise<void> | void }[]) {
    for (const n of e.childNodes) {
      if (n instanceof Text) { cose.push({ z, fai: () => this.scrivi(n) }); continue; }
      if (!(n instanceof Element)) continue;
      const stile = getComputedStyle(n), suo = Number(stile.zIndex) || z;
      if (stile.visibility === 'hidden') continue;
      if (n instanceof SVGSVGElement) cose.push({ z: suo, fai: () => this.svg(n) });
      else if (n instanceof HTMLImageElement) cose.push({ z: suo, fai: () => this.foto(n, bn) });
      else {
        cose.push({ z: suo, fai: () => this.linee(n as HTMLElement) });
        this.scendi(n, bn, suo, cose);
      }
    }
  }

  private tracciato(d: string, o: { x?: number; y?: number; scala?: number; pieno?: Rgba | null; bordo?: Rgba | null; largo?: number; tratto?: number[]; capo?: string; opacita?: number }) {
    const { rgb, LineCapStyle, LineJoinStyle, pushGraphicsState, popGraphicsState, setLineJoin } = this.lib;
    if (!o.pieno && !o.bordo) return;
    const op = o.opacita ?? 1;
    this.pagina.pushOperators(pushGraphicsState(), setLineJoin(LineJoinStyle.Round));
    this.pagina.drawSvgPath(d, {
      x: this.X(o.x ?? 0), y: this.Y(o.y ?? 0), scale: (o.scala ?? 1) * K,
      ...(o.pieno ? { color: rgb(o.pieno.r, o.pieno.g, o.pieno.b), opacity: o.pieno.a * op } : {}),
      ...(o.bordo ? {
        borderColor: rgb(o.bordo.r, o.bordo.g, o.bordo.b), borderOpacity: o.bordo.a * op, borderWidth: o.largo,
        borderDashArray: o.tratto?.length ? o.tratto : undefined,
        borderLineCap: o.capo === 'round' ? LineCapStyle.Round : LineCapStyle.Butt,
      } : {}),
    });
    this.pagina.pushOperators(popGraphicsState());
  }

  /** Quanto è ingrandito un elemento (spostandolo a mano si può anche ridimensionare). */
  private scala(e: Element | null): number {
    let s = 1;
    for (; e && !e.classList.contains('lpg'); e = e.parentElement) {
      const t = getComputedStyle(e).transform;
      if (t && t !== 'none') s *= new DOMMatrix(t).a;
    }
    return s;
  }

  /** Le linee che nella pagina sono bordi o sfondi (le stesse di pagina.scss). */
  private linee(e: HTMLElement) {
    const c = e.classList;
    if (!c.contains('righe') && !c.contains('riq') && !c.contains('linea') && !e.matches('.chi i')) return;
    const r = e.getBoundingClientRect(), s = this.scala(e), stile = getComputedStyle(e), tinta = colore(stile.color);
    if (c.contains('righe')) {
      for (let y = 34 * s; y + s <= r.height + .5; y += 35 * s)
        this.tracciato(`M0 0L${r.width} 0`, { x: r.x, y: r.y + y, bordo: tinta, largo: 2 * s });
    } else if (c.contains('riq')) {
      this.tracciato(rettangolo(1.5 * s, 1.5 * s, r.width - 3 * s, r.height - 3 * s, Math.min(20.5 * s, r.width / 2, r.height / 2)),
        { x: r.x, y: r.y, bordo: tinta, largo: 3 * s, tratto: [6 * s, 5 * s] });
    } else if (c.contains('linea')) {
      this.tracciato(`M0 0L${r.width} 0`, { x: r.x, y: r.y + 1, bordo: colore(stile.borderTopColor), largo: 2 });
    } else this.tracciato(`M0 0L${r.width} 0`, { x: r.x, y: r.bottom - 1.5 * s, bordo: tinta, largo: 3 * s, tratto: [7 * s, 6 * s] });
  }

  // ---------- Le scritte ----------

  private fonte(famiglia: string, peso: number): Promise<Fonte> {
    const k = `${famiglia}|${peso}`;
    let f = this.fonti.get(k);
    if (!f) {
      f = fileCarattere(famiglia, peso).then(async b => {
        const pdf = await this.doc.embedFont(b, { subset: false });
        const interno = (pdf as any).embedder.font;
        return { pdf, haLettera: (cp: number) => interno.hasGlyphForCodePoint(cp) };
      });
      this.fonti.set(k, f);
    }
    return f;
  }

  /** Dalla cima di una riga di testo alla linea su cui poggiano le lettere, per quel carattere. */
  private salita(css: string): number {
    let v = this.salite.get(css);
    if (v === undefined) {
      const prova = document.createElement('div');
      prova.style.cssText = `position:fixed;left:-9999px;top:0;white-space:nowrap;visibility:hidden;font:${css}`;
      prova.innerHTML = '<span>Hg</span><i style="display:inline-block;width:0;height:0"></i>';
      document.body.appendChild(prova);
      v = prova.lastElementChild!.getBoundingClientRect().bottom - prova.firstElementChild!.getBoundingClientRect().top;
      prova.remove();
      this.salite.set(css, v);
    }
    return v;
  }

  private async scrivi(nodo: Text) {
    if (!nodo.data.trim() || !nodo.parentElement) return;
    const e = nodo.parentElement, stile = getComputedStyle(e), tinta = colore(stile.color);
    if (!tinta) return;
    const famiglia = stile.fontFamily.split(',')[0].replace(/["']/g, '').replace(/^Lib /, ''), peso = Number(stile.fontWeight) >= 600 ? 700 : 400;
    const s = this.scala(e), corpo = parseFloat(stile.fontSize);
    const salita = this.salita(`${stile.fontWeight} ${corpo}px ${stile.fontFamily}`) * s, grande = corpo * s;
    const f = await this.fonte(famiglia, peso), zona = document.createRange();

    // Le lettere, riga per riga: una riga nuova comincia quando cambia l'altezza (o si torna indietro).
    interface L { t: string; x: number; fine: number }
    let riga: L[] = [], cima = 0;
    const righe: { l: L[]; cima: number }[] = [];
    for (const { t, da } of lettere(nodo.data)) {
      if (!t.trim()) continue;
      zona.setStart(nodo, da);
      zona.setEnd(nodo, da + t.length);
      let r: DOMRect | undefined;
      for (const q of zona.getClientRects()) if (!r || q.width > r.width) r = q;
      if (!r || !r.width) continue;
      const prima = riga.at(-1);
      if (!prima || Math.abs(r.top - cima) > grande * .3 || r.left < prima.x) {
        righe.push({ l: riga = [], cima: cima = r.top });
      }
      riga.push({ t, x: r.left, fine: r.right });
    }
    for (const { l, cima } of righe) {
      const base = cima + salita;
      if (e.matches('h4 span') && stile.textDecorationLine.includes('underline'))
        this.tracciato(`M0 0L${l.at(-1)!.fine - l[0].x} 0`, { x: l[0].x, y: base + grande * .15, bordo: tinta, largo: grande * .06 });
      let pezzo: L[] = [];
      for (const x of l) {
        if ([...x.t].every(c => f.haLettera(c.codePointAt(0)!))) { pezzo.push(x); continue; }
        // Una lettera che il carattere non ha (una faccina, un cuore, il greco…): la disegna il browser.
        this.stampa(f.pdf, pezzo, base, grande, tinta);
        pezzo = [];
        await this.lettera(x.t, x.x, x.fine, base, `${stile.fontWeight} ${grande * 6}px ${stile.fontFamily}`, stile.color, grande);
      }
      this.stampa(f.pdf, pezzo, base, grande, tinta);
    }
  }

  /** Una fila di lettere, ognuna dove l'ha messa il browser (spazi e avvicinamenti compresi). */
  private stampa(font: PDFFont, l: { t: string; x: number }[], base: number, corpo: number, c: Rgba) {
    if (!l.length) return;
    const { PDFOperator, PDFArray, PDFNumber, pushGraphicsState, popGraphicsState, beginText, endText, setFontAndSize,
      setFillingRgbColor, setTextMatrix } = this.lib;
    let chiave = this.chiaveFonte.get(font);
    if (!chiave) this.chiaveFonte.set(font, chiave = this.pagina.node.newFontDictionary(font.name, font.ref));
    const fila = PDFArray.withContext(this.doc.context);
    let qui = l[0].x;
    for (const { t, x } of l) {
      const scarto = Math.round((qui - x) / corpo * 1000);
      if (scarto) { fila.push(PDFNumber.of(scarto)); qui -= scarto * corpo / 1000; }
      // Lettera per lettera, così il carattere non ne unisce due in un segno solo ("fi").
      for (const q of t) {
        fila.push(font.encodeText(q));
        qui += font.widthOfTextAtSize(q, corpo);
      }
    }
    this.pagina.pushOperators(pushGraphicsState(), beginText(), setFillingRgbColor(c.r, c.g, c.b),
      setFontAndSize(chiave, corpo * K), setTextMatrix(1, 0, 0, 1, this.X(l[0].x), this.Y(base)),
      PDFOperator.of('TJ' as any, [fila]), endText(), popGraphicsState());
  }

  private async lettera(t: string, x: number, fine: number, base: number, font: string, tinta: string, corpo: number) {
    const tela = document.createElement('canvas'), z = 6;
    tela.width = Math.ceil((fine - x + corpo) * z);
    tela.height = Math.ceil(corpo * 1.8 * z);
    const g = tela.getContext('2d')!;
    g.font = font;
    g.fillStyle = tinta;
    g.fillText(t, corpo / 2 * z, corpo * 1.3 * z);
    const png = await this.doc.embedPng(await inByte(tela, 'image/png'));
    this.pagina.drawImage(png, { x: this.X(x - corpo / 2), y: this.Y(base + corpo * .5), width: tela.width / z * K, height: tela.height / z * K });
  }

  // ---------- Disegni e immagini ----------

  private async svg(svg: SVGSVGElement) {
    for (const e of svg.querySelectorAll<SVGGraphicsElement>('path, rect, circle, ellipse, text')) {
      const stile = getComputedStyle(e), m = e.getScreenCTM(), n = (a: string) => Number(e.getAttribute(a) ?? 0);
      if (!m) continue;
      if (e instanceof SVGTextElement) {
        const tinta = colore(stile.fill), corpo = parseFloat(stile.fontSize) * m.a, p = e.getStartPositionOfChar(0);
        const f = await this.fonte(stile.fontFamily.split(',')[0].replace(/["']/g, '').replace(/^Lib /, ''), Number(stile.fontWeight) >= 600 ? 700 : 400);
        const fila = [...e.textContent!].map((t, i) => ({ t, x: m.e + m.a * e.getStartPositionOfChar(i).x })).filter(l => l.t.trim());
        if (tinta) this.stampa(f.pdf, fila, m.f + m.d * p.y, corpo, tinta);
        continue;
      }
      const d = e instanceof SVGPathElement ? e.getAttribute('d')!
        : e instanceof SVGRectElement ? rettangolo(n('x'), n('y'), n('width'), n('height'), n('rx'))
          : e instanceof SVGCircleElement ? ellisse(n('cx'), n('cy'), n('r'), n('r')) : ellisse(n('cx'), n('cy'), n('rx'), n('ry'));
      this.tracciato(d, {
        x: m.e, y: m.f, scala: m.a, pieno: colore(stile.fill), bordo: colore(stile.stroke), largo: parseFloat(stile.strokeWidth),
        tratto: stile.strokeDasharray === 'none' ? [] : stile.strokeDasharray.split(/[\s,]+/).map(parseFloat),
        capo: stile.strokeLinecap, opacita: Number(stile.opacity),
      });
    }
  }

  private async foto(img: HTMLImageElement, bn: boolean) {
    const r = img.getBoundingClientRect(), logo = img.classList.contains('logo');
    let x = r.x, y = r.y, w = r.width, h = r.height;
    if (logo && img.classList.contains('logo--tondo')) {
      this.tracciato(ellisse(w / 2, h / 2, w / 2, h / 2), { x, y, pieno: { r: 1, g: 1, b: 1, a: 1 } });
      x += 9; y += 9; w -= 18; h -= 18;
    }
    const file = logo ? await (await fetch(img.src)).blob() : this.immagine(img.dataset['im']!);
    if (!file) throw new Error('Manca un\'immagine');
    const copre = getComputedStyle(img).objectFit === 'cover';
    const k = [logo ? 'logo' : img.dataset['im'], Math.round(w), Math.round(h), copre, bn].join('|');
    let fatta = this.figure.get(k);
    if (!fatta) this.figure.set(k, fatta = this.prepara(file, w, h, copre, bn && !logo));
    this.pagina.drawImage(await fatta, { x: this.X(x), y: this.Y(y + h), width: w * K, height: h * K });
  }

  /** L'immagine alla misura di stampa (300 punti per pollice, mai più grande dell'originale), in grigio se serve. */
  private async prepara(file: Blob, w: number, h: number, copre: boolean, grigia: boolean): Promise<PDFImage> {
    const b = await apri(file);
    const z = (copre ? Math.max : Math.min)(w / b.width, h / b.height), pw = b.width * z, ph = b.height * z;
    const fitta = Math.min(DPI, 1 / z), tela = document.createElement('canvas');
    tela.width = Math.max(1, Math.round(w * fitta));
    tela.height = Math.max(1, Math.round(h * fitta));
    const g = tela.getContext('2d', { willReadFrequently: true })!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(b, (w - pw) / 2 * fitta, (h - ph) / 2 * fitta, pw * fitta, ph * fitta);
    if ('close' in b) b.close();
    let trasparente = false;
    if (grigia || file.type === 'image/png') {
      const punti = g.getImageData(0, 0, tela.width, tela.height), d = punti.data;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 250) trasparente = true;
        if (grigia) d[i] = d[i + 1] = d[i + 2] = d[i] * .2126 + d[i + 1] * .7152 + d[i + 2] * .0722;
      }
      if (grigia) g.putImageData(punti, 0, 0);
    }
    const fatta = trasparente ? await this.doc.embedPng(await inByte(tela, 'image/png')) : await this.doc.embedJpg(await inByte(tela, 'image/jpeg'));
    tela.width = tela.height = 0; // libera subito la memoria (gli iPhone ne hanno poca)
    return fatta;
  }
}

/** Un'immagine da disegnare. I Safari vecchi a volte non aprono con createImageBitmap: si ripiega su <img>. */
export async function apri(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* si prova sotto */ }
  const url = URL.createObjectURL(file), img = new Image();
  try {
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
}

export function inBlob(tela: HTMLCanvasElement, tipo: string): Promise<Blob> {
  return new Promise((si, no) => tela.toBlob(b => b ? si(b) : no(new Error('Immagine non riuscita')), tipo, .9));
}
const inByte = async (tela: HTMLCanvasElement, tipo: string) => (await inBlob(tela, tipo)).arrayBuffer();

/** Fa il PDF: per la copisteria (pagine con 3 mm in più), da piegare (A4 accoppiate) o da leggere (A5). */
export async function creaPdf(tipo: TipoPdf, titolo: string, dati: DatiCreaLibretto, pagine: PaginaPronta[], misura: number,
  immagine: (id: string) => Blob | undefined, avanza: (n: number) => void): Promise<Blob> {
  const [lib, { default: fontkit }] = await Promise.all([import('pdf-lib'), import('@pdf-lib/fontkit')]);
  const doc = await lib.PDFDocument.create();
  doc.registerFontkit(fontkit);
  const copiatore = new Copiatore(lib, doc, immagine);
  const banco = document.createElement('div');
  banco.className = 'libretto-banco';
  // Non "hidden": serve per distinguere le copie invisibili delle scritte allargate.
  banco.style.visibility = 'visible';
  document.body.appendChild(banco);
  try {
    for (const [i, p] of pagine.entries()) {
      avanza(i + 1);
      banco.innerHTML = disegna(p, { S: dati.S, colori: dati.colori, c: misura, num: i, indirizzo: () => '' });
      const foglio = banco.firstElementChild as HTMLElement;
      foglio.classList.add('abbondante');
      // Le immagini qui non servono (si usano i file veri), ma il logo deve avere la sua altezza.
      for (const logo of foglio.querySelectorAll<HTMLImageElement>('.logo')) await logo.decode().catch(() => undefined);
      await copiatore.copia(foglio, p.tipo === 'pag' && !dati.colori);
      // Un attimo al browser, così la pagina non sembra bloccata.
      await new Promise(r => setTimeout(r));
    }
  } finally {
    banco.remove();
  }
  const firma = (d: PDFDocument) => {
    d.setTitle(titolo);
    d.setLanguage('it');
    d.setCreator('palermo11.vercel.app');
    d.setProducer('pdf-lib');
  };
  const chiudi = async (d: PDFDocument) => {
    firma(d);
    return new Blob([await d.save() as BlobPart], { type: 'application/pdf' });
  };
  if (tipo === 'leggere') for (const p of doc.getPages()) {
    p.setMediaBox(AB * K, AB * K, LARGA * K, ALTA * K);
    p.setCropBox(AB * K, AB * K, LARGA * K, ALTA * K);
    p.setBleedBox(AB * K, AB * K, LARGA * K, ALTA * K);
  }
  if (tipo !== 'piegare') return chiudi(doc);

  // Da piegare: A4 orizzontali, due pagine per facciata, accoppiate come vuole la piega.
  const a4 = await lib.PDFDocument.create(), W = LARGA * K, H = ALTA * K;
  const taglio = { left: AB * K, bottom: AB * K, right: AB * K + W, top: AB * K + H };
  const messe = await a4.embedPdf(await doc.save(), pagine.map((_, i) => i));
  // embedPdf prende le pagine intere: le si ritaglia con una maschera, metà foglio per ognuna.
  for (const coppia of facciate(pagine.length)) {
    const f = a4.addPage([297 / 25.4 * 72, H]), centro = f.getWidth() / 2;
    coppia.forEach((n, lato) => {
      const x = lato ? centro : centro - W;
      f.pushOperators(lib.pushGraphicsState(), lib.rectangle(lato ? centro : 0, 0, centro, H), lib.clip(), lib.endPath());
      f.drawPage(messe[n], { x: x - taglio.left, y: -taglio.bottom });
      f.pushOperators(lib.popGraphicsState());
    });
  }
  return chiudi(a4);
}

/** Le coppie di pagine per facciata: [ultima, prima], [seconda, penultima]… */
export function facciate(n: number): [number, number][] {
  const fuori: [number, number][] = [];
  for (let f = 0; f < n / 4; f++) fuori.push([n - 1 - 2 * f, 2 * f], [2 * f + 1, n - 2 - 2 * f]);
  return fuori;
}
