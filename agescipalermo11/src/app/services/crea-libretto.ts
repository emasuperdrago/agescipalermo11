import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { map } from 'rxjs';
import { apiUrl } from './api';
import { DatiCreaLibretto } from '../crea-libretto/modello';

/** Un libretto nell'elenco. */
export interface LibrettoElenco {
  id: number;
  nome: string;
  pagine: number;
  /** Cresce a ogni salvataggio: serve per accorgersi se nel frattempo ha salvato qualcun altro. */
  versione: number;
  data_modifica: string;
  /** L'ultimo che l'ha cambiato. */
  autore: string | null;
}

/** I libretti composti dai capi con "Crea libretto". Nome, contenuto e immagini sul server sono cifrati. */
@Injectable({ providedIn: 'root' })
export class CreaLibrettoService {
  private http = inject(HttpClient);

  tutti() {
    return this.http.get<{ libretti: LibrettoElenco[] }>(`${apiUrl()}/libretti`).pipe(map(r => r.libretti));
  }
  apri(id: number) {
    return this.http.get<{ libretto: LibrettoElenco & { dati: unknown } }>(`${apiUrl()}/libretti/${id}`).pipe(map(r => r.libretto));
  }
  crea(nome: string, dati: DatiCreaLibretto) {
    return this.http.post<{ libretto: LibrettoElenco }>(`${apiUrl()}/libretti`, { nome, dati }).pipe(map(r => r.libretto));
  }
  salva(id: number, nome: string, dati: DatiCreaLibretto, versione: number) {
    return this.http.put<{ versione: number }>(`${apiUrl()}/libretti/${id}`, { nome, dati, versione }).pipe(map(r => r.versione));
  }
  duplica(id: number) {
    return this.http.post<{ libretto: LibrettoElenco }>(`${apiUrl()}/libretti/${id}/duplica`, {}).pipe(map(r => r.libretto));
  }
  elimina(id: number) {
    return this.http.delete(`${apiUrl()}/libretti/${id}`);
  }
  /** Carica un'immagine (già rimpicciolita): torna il suo codice. */
  caricaImmagine(file: Blob) {
    return this.http.post<{ id: string }>(`${apiUrl()}/libretti/immagini`, file, { headers: { 'Content-Type': file.type } }).pipe(map(r => r.id));
  }
  immagine(id: string) {
    return this.http.get(`${apiUrl()}/libretti/immagini/${id}`, { responseType: 'blob' });
  }
}
