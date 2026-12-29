import { Component, ElementRef, effect, input, viewChild } from '@angular/core';
import { ALTA, LARGA } from './modello';

/**
 * Una pagina del libretto a una certa larghezza. L'HTML lo prepara disegno.ts, che protegge tutto
 * quello che scrivono le persone; si riscrive solo se è cambiato.
 */
@Component({
  selector: 'app-foglio',
  standalone: true,
  template: '<div #dentro></div>',
  styles: [':host { display: block; overflow: hidden; } div { transform-origin: 0 0; }'],
  host: { '[style.width.px]': 'larga()', '[style.height.px]': `larga() * ${ALTA / LARGA}` },
})
export class FoglioComponent {
  readonly html = input.required<string>();
  readonly larga = input.required<number>();
  private dentro = viewChild.required<ElementRef<HTMLElement>>('dentro');

  constructor() {
    effect(() => { this.dentro().nativeElement.innerHTML = this.html(); });
    effect(() => { this.dentro().nativeElement.style.transform = `scale(${this.larga() / LARGA})`; });
  }
}
