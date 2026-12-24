import { Component, inject } from '@angular/core';
import { IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonToolbar, NavController } from '@ionic/angular/standalone';
import { arrowBackOutline } from 'ionicons/icons';
import { EMAIL_GRUPPO } from '../services/contatti';

/**
 * Informativa privacy (artt. 13 e 14 del GDPR) e regole d'uso. Aperta a tutti. Se cambia in modo
 * importante, si cambia anche la versione in services/accettazione.ts e in server.js.
 */
@Component({
  selector: 'app-privacy',
  templateUrl: './privacy.page.html',
  styleUrls: ['./privacy.page.scss'],
  standalone: true,
  imports: [IonHeader, IonToolbar, IonButtons, IonButton, IonIcon, IonContent],
})
export class PrivacyPage {
  private navCtrl = inject(NavController);
  readonly icona = arrowBackOutline;
  readonly email = EMAIL_GRUPPO;

  /** Si torna da dove si veniva (l'accesso, il modulo…), o alla pagina iniziale. */
  indietro() {
    if (history.length > 1) this.navCtrl.back();
    else this.navCtrl.navigateRoot('/');
  }
}
