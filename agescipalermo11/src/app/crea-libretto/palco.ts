// La pagina grande, quella su cui si lavora: prendere, spostare e ridimensionare scritte, immagini
// e segni, col mouse, col dito o con le frecce della tastiera.
import { ALTA, Forma, LARGA, Pagina, Posizione, stringi } from './modello';
import { haDentro, segni } from './disegno';

const FERMO: Posizione = { x: 0, y: 0, s: 1 };
type AsseX = 'x1' | 'x2' | 'mx';
type AsseY = 'y1' | 'y2' | 'my';
export const eScritta = (k: string) => /^b*(t|x\d+|c.)$/.test(k);

/** Quello che il palco chiede alla pagina dell'editor. */
export interface Regia {
  pagina(): Pagina;
  scelto(): string;
  scegli(k: string): void;
  /** Ferma la disposizione della pagina prima del primo spostamento a mano. */
  ferma(): void;
  /** Mentre si trascina (solo per i numeri accanto alla pagina). */
  mosso(): void;
  /** Fine del movimento: si ricalcola e si salva. */
  finito(): void;
  /** Ridisegna subito la pagina. */
  ridisegna(): void;
}

type Punto = { x: number; y: number };

export class Palco {
  /** Cosa si sta facendo adesso col dito o col mouse. */
  private gesto: { muovi: (dx: number, dy: number, e: PointerEvent) => void; fine?: () => void; da: Punto; mosso: boolean; dito: number } | null = null;
  private spegni = new AbortController();
  private cornice = document.createElement('div');
  private guida = document.createElement('div');

  constructor(private el: HTMLElement, private regia: Regia) {
    this.cornice.className = 'maniglie';
    this.guida.className = 'guida';
    const o = { signal: this.spegni.signal };
    el.addEventListener('pointerdown', e => this.giu(e), o);
    el.addEventListener('pointermove', e => this.muove(e), o);
    for (const n of ['pointerup', 'pointercancel'] as const) el.addEventListener(n, e => this.su(e), o);
    el.addEventListener('click', e => this.tocco(e), o);
    // Trascinando non si seleziona il testo della pagina (il browser si porterebbe via la selezione).
    for (const n of ['mousedown', 'dragstart'] as const) el.addEventListener(n, e => e.preventDefault(), o);
  }
  distruggi() { this.spegni.abort(); this.cornice.remove(); this.guida.remove(); }

  get occupato() { return !!this.gesto; }

  /** Quanti punti della pagina vale un pixel dello schermo. */
  private get zoom() { return LARGA / (this.el.querySelector('.lpg')?.getBoundingClientRect().width || LARGA); }
  private preso(k = this.regia.scelto()) { return k ? this.el.querySelector<HTMLElement>(`[data-m="${k}"]`) : null; }
  segno(): Forma | undefined {
    const k = this.regia.scelto();
    return k[0] === 'f' ? this.regia.pagina().forme.find(f => 'f' + f.id === k) : undefined;
  }
  posto(k = this.regia.scelto()): Posizione {
    this.regia.ferma();
    return this.regia.pagina().pos[k] ??= { ...FERMO };
  }

  // ---------- Dito e mouse ----------

  private giu(e: PointerEvent) {
    if (this.gesto || e.button > 0) return;
    const t = e.target as Element, maniglia = t.closest<HTMLElement>('.maniglie b');
    if (maniglia) { this.maniglia(e, maniglia); return; }
    const segno = t.closest<SVGGElement>('[data-f]'), cosa = t.closest<HTMLElement>('[data-m]');
    const k = segno?.dataset['f'] ?? cosa?.dataset['m'];
    if (!k) { if (this.regia.scelto()) { this.regia.scegli(''); this.aggiorna(); } return; }
    // Col dito il primo tocco sceglie soltanto (vedi `tocco`): così si può scorrere la pagina.
    if (e.pointerType === 'touch' && k !== this.regia.scelto()) return;
    if (k !== this.regia.scelto()) { this.regia.scegli(k); this.aggiorna(); }
    if (segno) this.trascinaSegno(e); else this.trascina(e);
  }

  private tocco(e: MouseEvent) {
    const t = e.target as Element, k = t.closest<SVGGElement>('[data-f]')?.dataset['f'] ?? t.closest<HTMLElement>('[data-m]')?.dataset['m'];
    if (!k || k === this.regia.scelto()) return;
    this.regia.scegli(k);
    this.aggiorna();
  }

  private inizia(e: PointerEvent, muovi: (dx: number, dy: number, e: PointerEvent) => void, fine?: () => void) {
    e.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur?.();
    // Il dito resta agganciato alla pagina anche se quello che toccava viene ridisegnato.
    try { this.el.setPointerCapture(e.pointerId); } catch { /* il dito si è già alzato */ }
    this.gesto = { muovi, fine, da: { x: e.clientX, y: e.clientY }, mosso: false, dito: e.pointerId };
  }
  private muove(e: PointerEvent) {
    const g = this.gesto;
    if (!g || e.pointerId !== g.dito) return;
    const dx = e.clientX - g.da.x, dy = e.clientY - g.da.y;
    // Un clic un po' tremolante non è uno spostamento.
    if (!g.mosso && Math.hypot(dx, dy) < 3) return;
    g.mosso = true;
    g.muovi(dx * this.zoom, dy * this.zoom, e);
    this.regia.mosso();
  }
  private su(e: PointerEvent) {
    const g = this.gesto;
    if (!g || e.pointerId !== g.dito) return;
    this.gesto = null;
    this.guida.remove();
    if (!g.mosso) return;
    g.fine?.();
    this.regia.finito();
  }

  private trascina(e: PointerEvent) {
    const k = this.regia.scelto(), el = this.preso(k);
    if (!el) return;
    const o = { ...FERMO, ...this.regia.pagina().pos[k] }, r = el.getBoundingClientRect(), z = this.zoom;
    const foglio = el.closest('.lpg')!.getBoundingClientRect(), dalCentro = (foglio.x + foglio.width / 2 - r.x - r.width / 2) * z;
    this.inizia(e, (dx, dy) => {
      const q = this.posto(k);
      // Vicino al centro della pagina si aggancia, e compare la linea.
      const centro = Math.abs(dalCentro - dx) < 7;
      q.x = stringi(o.x + (centro ? dalCentro : dx), -560, 560);
      q.y = stringi(o.y + dy, -800, 800);
      if (centro) this.el.querySelector('.lpg')!.parentElement!.appendChild(this.guida); else this.guida.remove();
      this.applica(k);
    });
  }

  private maniglia(e: PointerEvent, b: HTMLElement) {
    e.stopPropagation();
    if (b.dataset['punto']) { this.puntoSegno(e, b.dataset['punto'].split(',') as [AsseX, AsseY]); return; }
    const k = this.regia.scelto();
    if (b.dataset['lato'] !== undefined) {
      const destra = b.dataset['lato'] === '1', q = this.posto(k);
      if (!q.w) {
        // Da adesso la scritta ha una larghezza sua: si ridisegna con quella di partenza.
        q.w = this.preso(k)!.offsetWidth;
        this.regia.ridisegna();
      }
      const el = this.preso(k)!, o = { ...q }, alta = el.offsetHeight;
      this.inizia(e, dx => {
        const w = stringi(o.w! + dx * (destra ? 1 : -1) / o.s, 60, LARGA), d = w - o.w!;
        q.w = w;
        // Il lato opposto resta fermo (la misura si ingrandisce dal centro).
        q.x = o.x - d * (destra ? 1 - o.s : 1 + o.s) / 2;
        el.style.width = w + 'px';
        q.y = o.y + (el.offsetHeight - alta) * (o.s - 1) / 2;
        this.applica(k);
      });
      return;
    }
    const [ax, ay] = b.dataset['angolo']!.split(',').map(n => Number(n) * 2 - 1), r = this.preso(k)!.getBoundingClientRect(), z = this.zoom;
    const o = { ...FERMO, ...this.regia.pagina().pos[k] }, w = r.width * z, h = r.height * z;
    this.inizia(e, (dx, dy) => {
      const q = this.posto(k), quanto = ((w + dx * ax) * w + (h + dy * ay) * h) / (w * w + h * h);
      q.s = stringi(o.s * quanto, .2, 4);
      const f = q.s / o.s - 1;
      // L'angolo opposto resta fermo.
      q.x = o.x + ax * w * f / 2;
      q.y = o.y + ay * h * f / 2;
      this.applica(k);
    });
  }

  private trascinaSegno(e: PointerEvent) {
    const f = this.segno()!, o = { ...f }, xs = [o.x1, o.x2], ys = [o.y1, o.y2];
    this.inizia(e, (dx, dy) => {
      const a = Math.round(stringi(dx, -Math.min(...xs), LARGA - Math.max(...xs))), b = Math.round(stringi(dy, -Math.min(...ys), ALTA - Math.max(...ys)));
      this.spostaSegno(f, o, a, b);
    });
  }
  private spostaSegno(f: Forma, o: Forma, a: number, b: number) {
    f.x1 = o.x1 + a; f.x2 = o.x2 + a; f.mx = o.mx + a;
    f.y1 = o.y1 + b; f.y2 = o.y2 + b; f.my = o.my + b;
    this.ridisegnaSegni();
  }
  private puntoSegno(e: PointerEvent, [a, b]: [AsseX, AsseY]) {
    const f = this.segno()!, o = { ...f };
    this.inizia(e, (dx, dy) => {
      f[a] = Math.round(stringi(o[a] + dx, 0, LARGA));
      f[b] = Math.round(stringi(o[b] + dy, 0, ALTA));
      if (a !== 'mx' && !haDentro(f)) {
        f.mx = o.mx + (f[a] - o[a]) / 2;
        f.my = o.my + (f[b] - o[b]) / 2;
        if (f.tipo === 'freccia') {
          // Quasi dritta: diventa dritta.
          const c = a === 'x1' ? 'x2' : 'x1', d = b === 'y1' ? 'y2' : 'y1';
          if (Math.abs(f[b] - f[d]) < 7) f[b] = f[d];
          if (Math.abs(f[a] - f[c]) < 7) f[a] = f[c];
        }
      }
      this.ridisegnaSegni();
    });
  }

  // ---------- Pulsanti e tastiera ----------

  /** Sposta di un po' quello che è scelto (frecce della tastiera). */
  sposta(dx: number, dy: number) {
    const f = this.segno();
    if (f) this.spostaSegno(f, { ...f }, dx, dy);
    else if (this.preso()) {
      const q = this.posto();
      q.x = stringi(q.x + dx, -560, 560);
      q.y = stringi(q.y + dy, -800, 800);
      this.applica();
    } else return;
    this.regia.mosso();
    this.regia.finito();
  }
  ingrandisci(s: number) {
    this.posto().s = stringi(s, .2, 4);
    this.applica();
    this.regia.mosso();
    this.regia.finito();
  }

  /** Mette l'elemento dove dice la sua posizione, senza ridisegnare la pagina. */
  private applica(k = this.regia.scelto()) {
    const q = this.regia.pagina().pos[k], e = this.preso(k);
    if (!q || !e) return;
    e.style.transform = `translate(${q.x}px,${q.y}px) scale(${q.s})`;
    this.mettiManiglie();
  }
  ridisegnaSegni() {
    const p = this.regia.pagina(), lpg = this.el.querySelector('.lpg');
    for (const strato of ['dietro', 'sopra'] as const) {
      const s = lpg?.querySelector(`.fo.${strato}`);
      if (s) s.outerHTML = segni(p, strato, this.regia.scelto());
    }
    this.mettiManiglie();
  }

  /** Dopo un ridisegno, o quando cambia la scelta: evidenzia e rimette le maniglie. */
  aggiorna() {
    this.el.querySelectorAll('.scelto').forEach(x => x.classList.remove('scelto'));
    this.preso()?.classList.add('scelto');
    this.el.querySelectorAll('.sf').forEach(x => x.classList.remove('sf'));
    const k = this.regia.scelto();
    if (k[0] === 'f') this.el.querySelector(`.fo.sopra [data-f="${k}"]`)?.classList.add('sf');
    this.mettiManiglie();
  }

  /** Vero se la scritta scelta esce dal bordo: in stampa verrebbe tagliata. */
  esce(): boolean {
    const e = eScritta(this.regia.scelto()) ? this.preso() : null;
    if (!e) return false;
    const b = e.getBoundingClientRect(), v = e.closest('.lpg')!.getBoundingClientRect();
    return b.x < v.x - 1 || b.right > v.right + 1 || b.y < v.y - 1 || b.bottom > v.bottom + 1;
  }

  private mettiManiglie() {
    const f = this.segno(), e = f ? this.el.querySelector<HTMLElement>('.lpg') : this.preso(), c = this.cornice;
    if (!e) { c.remove(); return; }
    if (c.parentElement !== this.el) this.el.appendChild(c);
    const a = this.el.getBoundingClientRect(), b = e.getBoundingClientRect();
    c.style.cssText = `left:${b.x - a.x}px;top:${b.y - a.y}px;width:${b.width}px;height:${b.height}px`;
    // Le maniglie si rifanno solo se cambia il tipo: rifarle mentre si trascina farebbe perdere il dito.
    const tipo = f ? f.tipo : eScritta(this.regia.scelto()) ? 'scritta' : 'figura';
    if (c.dataset['tipo'] !== tipo) {
      c.dataset['tipo'] = tipo;
      const angoli = ['0,0', '1,0', '0,1', '1,1'], punti = ['x1,y1', 'x2,y2', 'x2,y1', 'x1,y2'];
      c.innerHTML = f ? punti.slice(0, haDentro(f) ? 4 : 2).concat(f.tipo === 'arco' ? ['mx,my'] : []).map(p => `<b data-punto="${p}"></b>`).join('')
        : angoli.map(p => `<b data-angolo="${p}"></b>`).join('') + (tipo === 'scritta' ? '<b data-lato="0"></b><b data-lato="1"></b>' : '');
    }
    if (f) for (const m of c.querySelectorAll<HTMLElement>('b')) {
      const [x, y] = m.dataset['punto']!.split(',') as ('x1' | 'y1')[];
      m.style.left = f[x] / LARGA * 100 + '%';
      m.style.top = f[y] / ALTA * 100 + '%';
    }
  }
}
