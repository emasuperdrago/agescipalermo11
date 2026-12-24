import { Component, computed, input } from '@angular/core';

/** Una o più emoji di fila (anche composte: bandiere, tonalità della pelle, famiglie). Non ✕, ♪, ▶. */
const EMOJI = /((?:(?:\p{Emoji_Presentation}|\p{Emoji}\uFE0F)\p{Emoji_Modifier}?(?:\u200D(?:\p{Emoji_Presentation}|\p{Emoji}\uFE0F?)\p{Emoji_Modifier}?)*)+)/u;

/**
 * Un testo che può contenere emoji. Di notte il sito rovescia i colori, e le emoji scritte nel
 * testo finirebbero in negativo: qui ognuna sta nel suo <span class="emoji">, che le rimette
 * come di giorno (vedi "Modalità notte" in global.scss). Il testo resta testo, mai HTML.
 * Uso: <app-testo [t]="post.didascalia" />
 */
@Component({
  selector: 'app-testo',
  standalone: true,
  template: `@for (p of pezzi(); track $index) {@if ($odd) {<span class="emoji">{{ p }}</span>} @else {{{ p }}}}`,
})
export class TestoComponent {
  readonly t = input<string | null | undefined>('');
  /** Testo ed emoji alternati: i posti dispari sono sempre le emoji (split con un gruppo). */
  readonly pezzi = computed(() => (this.t() ?? '').split(EMOJI));
}
