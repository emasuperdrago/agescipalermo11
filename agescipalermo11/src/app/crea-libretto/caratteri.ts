// I caratteri dei libretti: stanno in assets/caratteri-libretti (licenza OFL, vedi LICENZE.txt) e si
// caricano solo qui, non in tutto il sito. Sono TTF perché gli stessi file finiscono dentro il PDF.
import { CARATTERI_TESTO, CARATTERI_TITOLI } from './modello';

const CARTELLA = 'assets/caratteri-libretti/';
const nomeFile = (famiglia: string) => famiglia.toLowerCase().replace(/ /g, '-');
/** IM Fell ha un peso solo. */
const pesi = (famiglia: string) => famiglia === 'IM Fell English SC' ? [400] : [400, 700];

const byte = new Map<string, Promise<ArrayBuffer>>();
/** Il file di un carattere ("Lora", 700). */
export function fileCarattere(famiglia: string, peso: number): Promise<ArrayBuffer> {
  const url = `${CARTELLA}${nomeFile(famiglia)}-${pesi(famiglia).includes(peso) ? peso : 400}.ttf`;
  let p = byte.get(url);
  if (!p) {
    p = fetch(url).then(r => r.ok ? r.arrayBuffer() : Promise.reject(new Error(`Carattere ${famiglia}: ${r.status}`)));
    // Se non arriva si riprova la prossima volta.
    p.catch(() => byte.delete(url));
    byte.set(url, p);
  }
  return p;
}

let pronti: Promise<void> | null = null;
/** Tutti i caratteri degli stili, pronti da usare nella pagina (col nome "Lib …"). */
export function caricaCaratteri(): Promise<void> {
  return pronti ??= Promise.all([...CARATTERI_TITOLI, ...CARATTERI_TESTO].flatMap(f => pesi(f).map(async peso => {
    const faccia = new FontFace(`Lib ${f}`, await fileCarattere(f, peso), { weight: String(peso) });
    document.fonts.add(await faccia.load());
  }))).then(() => undefined, err => { pronti = null; throw err; });
}
