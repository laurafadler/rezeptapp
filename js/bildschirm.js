// Hält den Bildschirm im Kochmodus an („Wake Lock“: Sperre gegen das automatische Ausschalten).

let gewuenscht = false;
let sperre = null;
let beiStatus = () => {};

async function fordereAn() {
  if (!gewuenscht || sperre || document.visibilityState !== 'visible') return;
  try {
    const neu = await navigator.wakeLock.request('screen');
    // Inzwischen wurde der Kochmodus verlassen oder die Sperre schon anderswo geholt
    if (!gewuenscht || sperre) {
      neu.release();
      return;
    }
    sperre = neu;
    neu.addEventListener('release', () => { if (sperre === neu) sperre = null; });
    beiStatus(true);
  } catch {
    // Zu altes Gerät oder Stromsparmodus
    if (gewuenscht) beiStatus(false);
  }
}

/** melde bekommt true, wenn der Bildschirm an bleibt, und false, wenn das Gerät es nicht zulässt. */
export function halteBildschirmAn(melde) {
  gewuenscht = true;
  beiStatus = melde;
  if (sperre) melde(true);
  else fordereAn();
}

export function gibBildschirmFrei() {
  gewuenscht = false;
  beiStatus = () => {};
  sperre?.release();
  sperre = null;
}

// Beim Wechsel in eine andere App hebt das Gerät die Sperre auf, danach neu anfordern
document.addEventListener('visibilitychange', fordereAn);
