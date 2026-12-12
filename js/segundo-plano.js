// Estudio FM · reproducción fuera de la app, en el celular (movil.js).
//
//   1. Un audio en silencio mantiene viva la reproducción entre una canción y la siguiente, para que
//      Android no la dé por terminada.
//   2. La notificación del sistema recibe el título y la portada de cada canción.
//   3. Los botones de la notificación y de los audífonos (play, pausa, anterior, siguiente) mandan en la radio.
//   4. Si la canción nueva se pausa sola estando fuera, se le pide play una vez.

import { e, cancion, freqTexto, alternar, siguiente, anterior } from './motor.js?v=2';
import { PROPIAS } from './lista.js?v=2';

const VENTANA_REINTENTO_MS = 20000;   // una pausa tan cerca del cambio de canción no la pidió nadie
const CADA_MANDO_MS = 5000;           // cada cuánto se recupera el mando mientras suena

// ── El silencio ────────────────────────────────────────────────────────────

// 10 s de un tono de 30 Hz casi nulo: el altavoz no lo reproduce, pero para el sistema es audio de verdad.
function crearSilencio() {
  const hz = 8000, n = hz * 10;
  const datos = new DataView(new ArrayBuffer(44 + n * 2));
  const texto = (pos, t) => [...t].forEach((c, i) => datos.setUint8(pos + i, c.charCodeAt(0)));
  texto(0, 'RIFF'); datos.setUint32(4, 36 + n * 2, true); texto(8, 'WAVE'); texto(12, 'fmt ');
  datos.setUint32(16, 16, true); datos.setUint16(20, 1, true); datos.setUint16(22, 1, true);
  datos.setUint32(24, hz, true); datos.setUint32(28, hz * 2, true); datos.setUint16(32, 2, true); datos.setUint16(34, 16, true);
  texto(36, 'data'); datos.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) datos.setInt16(44 + i * 2, Math.round(Math.sin((2 * Math.PI * 30 * i) / hz) * 60), true);
  const audio = new Audio(URL.createObjectURL(new Blob([datos], { type: 'audio/wav' })));
  audio.loop = true;
  return audio;
}

// Dos iguales: Firefox obedece a la página donde algo EMPEZÓ a sonar al último, y el reproductor de YouTube
// vive en otra. Para recuperar el mando arranca el que estaba quieto y recién entonces se apaga el otro.
const silencios = [crearSilencio(), crearSilencio()];
let turno = 0;
let pausaPedida = false;     // la pausa la pidió alguien: dedo en la app o botón de la notificación
let idActual = '', faseActual = '', cambio = 0, reintentado = false, relojMando = 0;

const quiereSilencio = () => !e.local && e.fase !== 'listo' && !pausaPedida;

function ajustarSilencio() {
  if (!quiereSilencio()) silencios.forEach((s) => s.pause());
  else if (silencios.every((s) => s.paused)) silencios[turno].play().catch(() => { /* sin gesto todavía: arranca con el próximo play */ });
}

function tomarElMando() {
  if (e.fase !== 'reproduciendo' || !quiereSilencio()) return;
  const viejo = silencios[turno], nuevo = silencios[1 - turno];
  if (!nuevo.paused) { turno = 1 - turno; viejo.pause(); return; }   // quedaron los dos sonando: basta con uno
  nuevo.play().then(() => {
    if (!quiereSilencio()) { nuevo.pause(); return; }
    viejo.pause();
    turno = 1 - turno;
  }).catch(() => { /* el que ya sonaba sigue */ });
}

// ── Notificación del sistema ───────────────────────────────────────────────

function ponerNotificacion() {
  const c = cancion();
  if (!c || !('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: c.titulo, artist: c.canal, album: `Estudio FM · ${freqTexto(c)} FM`,
    artwork: [PROPIAS.has(c.id) ? { src: `escenas/${c.id}.jpg`, sizes: '640x360', type: 'image/jpeg' }
      : { src: `https://i.ytimg.com/vi/${c.id}/hqdefault.jpg`, sizes: '480x360', type: 'image/jpeg' }],
  });
  if (e.fase === 'cargando') navigator.mediaSession.playbackState = 'playing';   // entre canciones no se declara detenida
}

// El motor termina de avisar al sistema después de pintar: por eso esto corre en una microtarea.
function revisar() {
  const c = cancion();
  if (!c) return;
  if (c.id !== idActual) { idActual = c.id; cambio = Date.now(); reintentado = false; }
  if (e.fase !== faseActual) {
    faseActual = e.fase;
    if (e.fase === 'pausa') {
      if (!document.hidden) pausaPedida = true;   // en pantalla, la pausa es tuya
      else if (!pausaPedida && !reintentado && Date.now() - cambio < VENTANA_REINTENTO_MS) {
        reintentado = true;
        setTimeout(() => { if (e.fase === 'pausa' && !pausaPedida) alternar(); }, 800);
      }
    } else if (e.fase === 'reproduciendo' || e.fase === 'cargando') pausaPedida = false;
  }
  ajustarSilencio();
  ponerNotificacion();
  if (e.fase === 'reproduciendo') { clearTimeout(relojMando); relojMando = setTimeout(tomarElMando, 800); }
}

// ── Arranque ───────────────────────────────────────────────────────────────

// Va después de conectar(): reemplaza los controles del sistema por unos que saben si la pausa fue pedida.
export function iniciarSegundoPlano() {
  try { localStorage.removeItem('estudiofm.registro'); } catch { /* sin almacenamiento */ }   // restos del registro de prueba
  if (!('mediaSession' in navigator)) return;
  setInterval(tomarElMando, CADA_MANDO_MS);
  const sonando = () => e.fase === 'reproduciendo' || e.fase === 'cargando';
  const acciones = {
    play: () => { pausaPedida = false; if (!sonando()) alternar(); },
    pause: () => { pausaPedida = true; if (sonando()) alternar(); else ajustarSilencio(); },
    nexttrack: () => { pausaPedida = false; siguiente(); },
    previoustrack: () => { pausaPedida = false; anterior(); },
  };
  for (const [nombre, fn] of Object.entries(acciones)) {
    try { navigator.mediaSession.setActionHandler(nombre, fn); } catch { /* acción no soportada */ }
  }
}

export const alPintar = () => queueMicrotask(revisar);
