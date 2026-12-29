import { Injectable, signal } from '@angular/core';

/** Chiaro, scuro, o come è impostato il telefono (o il computer). */
export type Tema = 'chiaro' | 'scuro' | 'auto';

const CHIAVE = 'temaSito';
/** Il colore della barra del telefono, di giorno e di notte. */
const BARRA = { chiaro: '#FFFFFF', scuro: '#0E0B14' };

/** Le classi che la notte mette sugli elementi (vedi "Modalità notte" in global.scss). */
const CLASSI = ['notte-vivo', 'notte-carta', 'notte-rialzo', 'notte-alto', 'notte-pozzo', 'notte-testo', 'notte-bordo'] as const;
type Classe = typeof CLASSI[number];

/** Quello che non si guarda dentro: già rimesso come di giorno, o senza sfondo da sistemare. */
const SALTA = '.emoji, img, video, iframe, canvas, picture, svg, ion-icon, .copertina, .eroe, .piede, .foto, .leaflet-container, .notte-vivo';
const NON_CLASSIFICARE = new Set(['HTML', 'BODY', 'ION-APP', 'ION-CONTENT', 'ION-ROUTER-OUTLET', 'SCRIPT', 'STYLE']);

interface Rgba { r: number; g: number; b: number; a: number }

function leggiColore(testo: string): Rgba | null {
  const m = testo.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
}

/** Gli strati di un background-image ("a, b"): le virgole dentro le parentesi non dividono. */
function strati(testo: string): string[] {
  const fuori: string[] = [];
  let profondita = 0, inizio = 0;
  for (let i = 0; i < testo.length; i++) {
    if (testo[i] === '(') profondita++;
    else if (testo[i] === ')') profondita--;
    else if (testo[i] === ',' && !profondita) { fuori.push(testo.slice(inizio, i)); inizio = i + 1; }
  }
  fuori.push(testo.slice(inizio));
  return fuori.map(t => t.trim());
}

/** Quanto è "colorato" (0 = grigio) e quanto è chiaro (0 = nero, 1 = bianco). */
function saturazione(c: Rgba): number {
  const max = Math.max(c.r, c.g, c.b);
  return max ? (max - Math.min(c.r, c.g, c.b)) / max : 0;
}
function luce(c: Rgba): number {
  return (Math.max(c.r, c.g, c.b) + Math.min(c.r, c.g, c.b)) / 510;
}
// Colorato e di media luce: resta come di giorno. Quelli molto scuri (es. il viola quasi nero del
// gruppo) invece si lasciano rovesciare: di giorno sul fondo scuro non si vedrebbero.
// Anche i colori chiari ma decisi (es. il lilla del gruppo) restano come sono.
const vivo = (c: Rgba) => {
  const s = saturazione(c), l = luce(c);
  return c.a > .5 && l > .28 && ((s > .3 && l < .85) || (s > .2 && l < .92));
};

/** Il filtro della notte (vedi $notte in global.scss), fatto a mano: rovescia e gira le tinte di 180°. */
const GIRO = (() => {
  const c = Math.cos(Math.PI), s = Math.sin(Math.PI);
  return [
    [.213 + c * .787 - s * .213, .715 - c * .715 - s * .715, .072 - c * .072 + s * .928],
    [.213 - c * .213 + s * .143, .715 + c * .285 + s * .140, .072 - c * .072 - s * .283],
    [.213 - c * .213 - s * .787, .715 - c * .715 + s * .715, .072 + c * .928 + s * .072],
  ];
})();
const tra0e1 = (x: number) => Math.min(1, Math.max(0, x));

/** Il colore "di giorno" che, passato dal filtro della notte, diventa `rgb` (valori 0-1). */
function primaDelFiltro(rgb: number[]): number[] {
  const v = rgb.map(x => (x - .5) / .85 + .5);
  return GIRO.map(r => 1 - (r[0] * v[0] + r[1] * v[1] + r[2] * v[2])).map(tra0e1);
}

/** Un testo colorato, di notte: la stessa tinta ma chiara, così si legge sul blu notte. */
function testoDiNotte(c: Rgba): string {
  const [r, g, b] = [c.r / 255, c.g / 255, c.b / 255];
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  const sat = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  // Chiaro (ma non bianco) e un po' meno acceso, per non abbagliare.
  const l2 = Math.max(.74, Math.min(.86, 1 - l)), s2 = Math.min(sat, .75);
  const k = (n: number) => (n + h / 30) % 12, a = s2 * Math.min(l2, 1 - l2);
  const f = (n: number) => l2 - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const giorno = primaDelFiltro([f(0), f(8), f(4)]);
  return `rgb(${giorno.map(x => Math.round(x * 255)).join(', ')})`;
}

/**
 * La modalità notte di tutto il sito. Non c'è un secondo foglio di colori: il browser rovescia
 * i colori di tutta l'app (vedi "Modalità notte" in global.scss), e foto, video, PDF, mappe e
 * testate colorate vengono rimessi come di giorno. La scelta resta in questo browser.
 *
 * Rovesciare e basta farebbe tutto grigio e i colori del gruppo pallidi. Per questo, di notte,
 * si guarda lo sfondo di ogni elemento (anche di quelli che compaiono dopo) e gli si dà un ruolo:
 *  - colorato (pulsanti viola, colori delle branche, il giorno di oggi…): resta come di giorno;
 *  - bianco: diventa un riquadro blu notte ("carta"); dentro un altro riquadro, un gradino più
 *    chiaro ("rialzo"), così due riquadri uno dentro l'altro si distinguono;
 *  - grigino (chip, pulsanti secondari): "rialzo";
 *  - i campi da scrivere: un "pozzo" più scuro del riquadro che li contiene.
 */
@Injectable({ providedIn: 'root' })
export class TemaService {
  readonly scelta = signal<Tema>(this.leggi());
  /** La notte è accesa adesso (per la scelta o perché lo chiede il telefono). */
  readonly notte = signal(false);
  /** La notte che chi guarda vuole, anche dove il filtro è sospeso (vedi `sospendi`). */
  readonly voluta = signal(false);
  private sospesaDa = new Set<object>();

  private schermoScuro = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
  private avviato = false;
  private osservatore?: MutationObserver;
  private daGuardare = new Set<Element>();
  private inAttesa = false;

  /** Una volta sola, all'avvio del sito. */
  avvia() {
    this.applica();
    // Con "Come il dispositivo", lo si segue anche mentre il sito è aperto (i Safari vecchi
    // conoscono solo addListener). E, per sicurezza, si ricontrolla tornando sul sito: alcuni
    // telefoni cambiano modalità mentre l'app è in secondo piano senza avvisare.
    const cambiato = () => this.applica();
    if (this.schermoScuro?.addEventListener) this.schermoScuro.addEventListener('change', cambiato);
    else this.schermoScuro?.addListener?.(cambiato);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.applica(); });
  }

  scegli(tema: Tema) {
    this.scelta.set(tema);
    try { localStorage.setItem(CHIAVE, tema); } catch { /* resta per questa volta */ }
    this.applica();
  }

  /**
   * Il pulsante della luna: notte se adesso è giorno, giorno se è notte. Se così si torna a come
   * è impostato il dispositivo, il sito ricomincia a seguirlo (e cambia con lui).
   */
  alterna() {
    const voluta: Tema = this.notte() ? 'chiaro' : 'scuro';
    const delDispositivo: Tema = this.schermoScuro?.matches ? 'scuro' : 'chiaro';
    this.scegli(voluta === delDispositivo ? 'auto' : voluta);
  }

  private leggi(): Tema {
    try {
      const salvato = localStorage.getItem(CHIAVE);
      if (salvato === 'chiaro' || salvato === 'scuro' || salvato === 'auto') return salvato;
    } catch { /* browser senza memoria */ }
    // Finché non si sceglie, il sito fa come il telefono (o il computer): chiaro o scuro.
    return 'auto';
  }

  /**
   * Una pagina che ha già i suoi colori della notte (l'editor dei libretti, dove i colori devono
   * essere quelli della stampa) spegne il filtro finché è aperta. Guarda `voluta` per sapere se è notte.
   */
  sospendi(chi: object, si: boolean) {
    if (si) this.sospesaDa.add(chi); else this.sospesaDa.delete(chi);
    this.applica();
  }

  private applica() {
    const voluta = this.scelta() === 'scuro' || (this.scelta() === 'auto' && !!this.schermoScuro?.matches);
    this.voluta.set(voluta);
    const notte = voluta && !this.sospesaDa.size;
    if (notte === this.notte() && document.documentElement.classList.contains('notte') === notte && this.avviato) return;
    this.avviato = true;
    this.notte.set(notte);
    document.documentElement.classList.toggle('notte', notte);
    this.accendiNotte(notte);
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    meta.content = voluta ? BARRA.scuro : BARRA.chiaro;
  }

  // ---------- I ruoli degli elementi, di notte ----------

  private accendiNotte(notte: boolean) {
    if (notte && !this.osservatore && typeof MutationObserver === 'function') {
      this.osservatore = new MutationObserver(cambi => {
        for (const c of cambi) {
          if (c.type === 'childList') c.addedNodes.forEach(n => n instanceof Element && this.daGuardare.add(n));
          else if (c.target instanceof Element) this.daGuardare.add(c.target);
        }
        this.programma();
      });
      this.osservatore.observe(document.documentElement, {
        childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'],
      });
      // Uno sfondo che cambia con un'animazione si rilegge quando è arrivato al colore finale.
      document.addEventListener('transitionend', this.finita, true);
      this.daGuardare.add(document.body);
      this.programma();
    } else if (!notte && this.osservatore) {
      this.osservatore.disconnect();
      this.osservatore = undefined;
      document.removeEventListener('transitionend', this.finita, true);
      this.daGuardare.clear();
      document.querySelectorAll(CLASSI.map(c => '.' + c).join(',')).forEach(el => {
        el.classList.remove(...CLASSI);
        (el as HTMLElement).style.removeProperty('--notte-testo');
      });
    }
  }

  private finita = (e: TransitionEvent) => {
    if (!e.propertyName.startsWith('background') || !(e.target instanceof Element)) return;
    this.daGuardare.add(e.target);
    this.programma();
  };

  /** Si guarda tutto insieme al prossimo fotogramma: tante modifiche di fila costano una volta sola. */
  private programma() {
    if (this.inAttesa) return;
    this.inAttesa = true;
    requestAnimationFrame(() => {
      this.inAttesa = false;
      const elementi = [...this.daGuardare].filter(el => el.isConnected);
      this.daGuardare.clear();
      // Chi sta dentro un altro elemento da guardare lo guarda già il giro di quello: una volta sola.
      const insieme = new Set(elementi);
      for (const el of elementi) {
        let sopra = el.parentElement, dentro = false;
        while (sopra && !dentro) { dentro = insieme.has(sopra); sopra = sopra.parentElement; }
        if (!dentro) this.scorri(el);
      }
      // Le classi messe qui non vanno riguardate.
      this.osservatore?.takeRecords();
    });
  }

  private scorri(radice: Element) {
    if (radice.parentElement?.closest(SALTA)) return;
    const giro = document.createTreeWalker(radice, NodeFilter.SHOW_ELEMENT, {
      acceptNode: n => (n as Element).matches(SALTA) && !(n as Element).classList.contains('notte-vivo')
        ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
    });
    for (let el: Node | null = radice; el; el = giro.nextNode()) {
      // Dentro un elemento colorato si vede già tutto come di giorno: non si tocca niente.
      if (el instanceof Element && !el.parentElement?.closest('.notte-vivo')) this.classifica(el);
    }
  }

  private classifica(el: Element) {
    // Solo il sito: le sorprese (quiz, giochi) stanno fuori dal filtro della notte e restano come di giorno.
    if (!el.closest('ion-app')) return;
    if (NON_CLASSIFICARE.has(el.tagName) || el.matches('.emoji, img, video, iframe, canvas, picture, svg, ion-icon, .copertina, .eroe, .piede, .foto')) return;
    const stileInLinea = (el as HTMLElement).style;
    const classiPrima = CLASSI.filter(c => el.classList.contains(c));
    const testoPrima = stileInLinea.getPropertyValue('--notte-testo');
    // Per leggere i colori "veri" si tolgono un attimo quelli della notte. Le animazioni si spengono
    // mentre lo si fa: altrimenti un riquadro con l'animazione sul colore partirebbe verso il bianco
    // e tornerebbe indietro, e si vedrebbe lampeggiare.
    const transizione = [stileInLinea.getPropertyValue('transition'), stileInLinea.getPropertyPriority('transition')];
    stileInLinea.setProperty('transition', 'none', 'important');
    el.classList.remove(...classiPrima);
    if (testoPrima) stileInLinea.removeProperty('--notte-testo');

    const ruolo = this.ruolo(el);
    const classi: Classe[] = ruolo ? [ruolo] : [];
    let testo = '';
    if (ruolo !== 'notte-vivo') {
      testo = this.testoColorato(el);
      if (testo) classi.push('notte-testo');
      if (this.bordoChiaro(el)) classi.push('notte-bordo');
    }

    el.classList.add(...classi);
    if (testo) stileInLinea.setProperty('--notte-testo', testo);
    // Il colore si fissa adesso, ancora senza animazioni; poi le animazioni tornano com'erano.
    getComputedStyle(el).backgroundColor;
    if (transizione[0]) stileInLinea.setProperty('transition', transizione[0], transizione[1]);
    else stileInLinea.removeProperty('transition');
    if (!stileInLinea.length) el.removeAttribute('style');
  }

  /**
   * Un bordo grigio chiarissimo (tabelle, caselle da spuntare, riquadri): rovesciato diventerebbe
   * quasi nero e sul blu notte sparirebbe. Gli si dà un colore che di notte si vede.
   */
  private bordoChiaro(el: Element): boolean {
    const stile = getComputedStyle(el);
    for (const lato of ['Top', 'Right', 'Bottom', 'Left'] as const) {
      if (stile[`border${lato}Style`] === 'none' || parseFloat(stile[`border${lato}Width`]) < .5) continue;
      const c = leggiColore(stile[`border${lato}Color`]);
      if (c && c.a > .3 && luce(c) > .78 && saturazione(c) < .3) return true;
    }
    return false;
  }

  /** Il testo colorato scritto proprio qui (non quello ereditato): la sua tinta chiara, o ''. */
  private testoColorato(el: Element): string {
    const colore = getComputedStyle(el).color;
    const padre = el.parentElement;
    if (padre && !padre.classList.contains('notte-testo') && getComputedStyle(padre).color === colore) return '';
    const c = leggiColore(colore);
    if (!c || c.a < .5 || saturazione(c) < .25) return '';
    return testoDiNotte(c);
  }

  private ruolo(el: Element): Classe | null {
    const stile = getComputedStyle(el);
    // Una sfumatura conta solo se copre l'elemento: una striscia sottile (es. il colore della branca
    // sul bordo di un evento) non fa diventare colorato tutto il riquadro.
    const misure = stile.backgroundSize.split(',');
    const coprenti = strati(stile.backgroundImage)
      .filter((strato, i) => strato.includes('gradient')
        && /auto|cover|contain|100%/.test((misure[i] ?? misure[0] ?? 'auto').trim().split(' ')[0]));
    for (const strato of coprenti) {
      const colori = [...strato.matchAll(/rgba?\([^)]+\)/g)]
        .map(m => leggiColore(m[0])).filter((c): c is Rgba => !!c);
      if (colori.some(vivo)) return 'notte-vivo';
    }
    const c = leggiColore(stile.backgroundColor);
    if (!c || c.a < .35) return null;
    if (vivo(c)) return 'notte-vivo';
    const chiaro = luce(c);
    if (el.matches('input, textarea, select')) return chiaro > .9 ? 'notte-pozzo' : null;
    if (chiaro > .97) {
      const sotto = el.parentElement?.closest('.notte-carta, .notte-rialzo, .notte-alto');
      return !sotto ? 'notte-carta' : sotto.classList.contains('notte-carta') ? 'notte-rialzo' : 'notte-alto';
    }
    if (chiaro > .86 && saturazione(c) < .2) return 'notte-rialzo';
    return null;
  }
}
