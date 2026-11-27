// Estudio FM · sonidos del aparato
//
// Web Audio con los archivos de sonidos/. Se descargan al abrir la página; el navegador
// no deja sonar nada hasta el primer clic o tecla, así que el contexto se reanuda ahí.

const ARCHIVOS = ['tecla', 'eject', 'tapa-cerrar', 'insertar', 'casete-pasar', 'cinta-loop'];
const VOLUMEN_GENERAL = 0.7;
const VOLUMEN_CINTA = 0.8;
const FUNDIDO_CINTA_S = 0.2;   // la cinta se apaga en 200 ms cuando entra la música

const Contexto = window.AudioContext || window.webkitAudioContext;
const ctx = Contexto ? new Contexto() : null;
const buffers = {};
const unicos = {};             // sonidos que se cortan a sí mismos si se repiten rápido (pasar casetes)
let general = null;
let cinta = null;              // { fuente, ganancia } mientras gira

if (ctx) {
  general = ctx.createGain();
  general.gain.value = VOLUMEN_GENERAL;
  general.connect(ctx.destination);
  for (const nombre of ARCHIVOS) {
    fetch(`sonidos/${nombre}.wav`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((datos) => ctx.decodeAudioData(datos))
      .then((b) => { buffers[nombre] = b; })
      .catch(() => { /* sin ese sonido: la página funciona igual */ });
  }
  const despertar = () => { if (ctx.state === 'suspended') ctx.resume(); };
  addEventListener('pointerdown', despertar, { capture: true });
  addEventListener('keydown', despertar, { capture: true });
}

// Toca un sonido. `cuando` son segundos desde ahora; `tono` cambia velocidad y altura.
export function sonar(nombre, { volumen = 1, tono = 1, cuando = 0, unico = false } = {}) {
  const b = buffers[nombre];
  if (!ctx || !b || document.hidden) return 0;
  if (unico) { try { unicos[nombre]?.stop(); } catch { /* ya terminó */ } }
  const fuente = ctx.createBufferSource();
  fuente.buffer = b;
  fuente.playbackRate.value = tono;
  const g = ctx.createGain();
  g.gain.value = volumen;
  fuente.connect(g).connect(general);
  fuente.start(ctx.currentTime + cuando);
  if (unico) unicos[nombre] = fuente;
  return b.duration / tono;
}

// La cinta gira mientras la canción carga y se apaga cuando empieza a sonar.
export function cintaGirando(girar) {
  if (!ctx) return;
  if (girar && !cinta) {
    const b = buffers['cinta-loop'];
    if (!b) return;
    const fuente = ctx.createBufferSource();
    fuente.buffer = b;
    fuente.loop = true;
    const ganancia = ctx.createGain();
    ganancia.gain.value = VOLUMEN_CINTA;
    fuente.connect(ganancia).connect(general);
    fuente.start();
    cinta = { fuente, ganancia };
  } else if (!girar && cinta) {
    const { fuente, ganancia } = cinta;
    const t = ctx.currentTime;
    ganancia.gain.setValueAtTime(ganancia.gain.value, t);
    ganancia.gain.linearRampToValueAtTime(0, t + FUNDIDO_CINTA_S);
    fuente.stop(t + FUNDIDO_CINTA_S + 0.02);
    cinta = null;
  }
}
