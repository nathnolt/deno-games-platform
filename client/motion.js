// How the phone is held and moved. Browsers only give this on https pages (and localhost), and most ask the owner first, after a tap.
//
//   const m = new Motion((turn, t) => ...)     turn: see turnOf(), t: seconds
//   m.state: 'wait' | 'ask' | 'on' | 'http' | 'none' | 'denied'     m.onState = (state) => ...
//   m.ask()    from inside a click: shows the question of the phone
//   m.off()

const D = Math.PI / 180;

/**
 * The position of the phone as 9 numbers: the columns are where its right side, its top and its screen point to, in the world (z is up).
 * Everything is worked out from this. The browser's own "rotation rate" is not used: brands disagree about its axes and its unit.
 */
export function turnOf(alpha, beta, gamma) {
  const [ca, sa, cb, sb, cg, sg] = [Math.cos(alpha * D), Math.sin(alpha * D), Math.cos(beta * D), Math.sin(beta * D), Math.cos(gamma * D), Math.sin(gamma * D)];
  return [
    ca * cg - sa * sb * sg, -cb * sa, ca * sg + cg * sa * sb,
    cg * sa + ca * sb * sg, ca * cb, sa * sg - ca * cg * sb,
    -cb * sg, sb, cb * cg,
  ];
}

let allowed = false; // the owner said yes; good until the page is loaded again

export class Motion {
  state = 'wait';
  onState = null;

  constructor(onTurn) {
    this.onTurn = onTurn;
    this.listen = (e) => {
      if (e.beta === null || e.beta === undefined || e.gamma === null) return; // a device without the sensor sends one empty event
      clearTimeout(this.timer);
      if (this.state !== 'on') this.#to('on');
      this.onTurn(turnOf(e.alpha ?? 0, e.beta, e.gamma), e.timeStamp / 1000);
    };
    if (!window.isSecureContext) this.state = 'http';
    else if (!('DeviceOrientationEvent' in window)) this.state = 'none';
    else if (typeof DeviceOrientationEvent.requestPermission !== 'function') this.#start();
    else if (allowed) this.#start();
    else this.state = 'ask'; // never by itself: outside a tap a phone may refuse, or ask at an odd moment
  }

  #to(state) { if (this.gone || this.state === state) return; this.state = state; this.onState?.(state); }

  #start() {
    if (this.gone) return;
    window.addEventListener('deviceorientation', this.listen);
    this.timer = setTimeout(() => this.#to('none'), 1500); // nothing comes: no sensor, or switched off in the browser
  }

  async ask() {
    try {
      const r = await DeviceOrientationEvent.requestPermission();
      allowed = r === 'granted';
      if (allowed) this.#start();
      else this.#to('denied');
    } catch {
      this.#to('denied');
    }
  }

  off() {
    this.gone = true;
    clearTimeout(this.timer);
    window.removeEventListener('deviceorientation', this.listen);
  }
}
