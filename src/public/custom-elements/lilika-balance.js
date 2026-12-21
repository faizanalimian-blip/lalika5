// Custom element of the page "Solde" (/solde): where a customer pays the rest of a trip.
// Editor: tag `lilika-balance`, element ID `lilikaBalance`, source file public/custom-elements/lilika-balance.js.
// Placeholder for now: the real screen comes next.
const TAG = 'lilika-balance';

class LilikaBalance extends HTMLElement {
  connectedCallback() {
    if (this._built) {
      return;
    }
    this._built = true;
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>
      :host { display: block; }
      p { font-family: Raleway, Arial, sans-serif; font-size: 18px; color: #000; text-align: center; padding: 40px 16px; margin: 0; }
    </style><p>Le règlement du solde sera bientôt disponible sur cette page.</p>`;
  }
}

if (!customElements.get(TAG)) {
  customElements.define(TAG, LilikaBalance);
}
