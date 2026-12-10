// Estudio FM · reproducción fuera de la app, en el celular (movil.js).
//
//   1. Un audio en silencio mantiene viva la reproducción entre una canción y la siguiente, para que
//      Android no la dé por terminada.
//   2. La notificación del sistema recibe el título y la portada de cada canción.
//   3. Si la canción nueva se pausa sola estando fuera, se le pide play una vez.
//   4. REGISTRO temporal: qué pasó y quién pidió pausa. Quitarlo cuando el fallo esté resuelto.

import { e, cancion, freqTexto, alternar, siguiente, anterior } from './motor.js?v=1';

const CLAVE_REGISTRO = 'estudiofm.registro';
const LINEAS = 120;
const VENTANA_REINTENTO_MS = 20000;   // una pausa tan cerca del cambio de canción no la pidió nadie
const ORIGEN_YT = 'https://www.youtube-nocookie.com';
const ESTADOS_YT = { '-1': 'sin empezar', 0: 'terminó', 1: 'suena', 2: 'PAUSA', 3: 'cargando', 5: 'en cola' };

function anotar(texto) {
  const hora = new Date().toLocaleTimeString('es-PE', { hour12: false });
  try {
    const lineas = JSON.parse(localStorage.getItem(CLAVE_REGISTRO) || '[]');
    lineas.push(`${hora} ${document.hidden ? '[fuera] ' : ''}${texto}`);
    localStorage.setItem(CLAVE_REGISTRO, JSON.stringify(lineas.slice(-LINEAS)));
  } catch { /* sin almacenamiento */ }
}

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

const silencio = crearSilencio();
let pausaPedida = false;     // la pausa la pidió alguien: dedo en la app o botón de la notificación
let loPauso = false;         // para distinguir nuestra pausa del silencio de una del sistema
let idActual = '', faseActual = '', cambio = 0, reintentado = false;

silencio.addEventListener('pause', () => { if (!loPauso) anotar('silencio: lo pausó el sistema'); loPauso = false; });

function ajustarSilencio() {
  const quiere = !e.local && e.fase !== 'listo' && !pausaPedida;
  if (quiere && silencio.paused) silencio.play().catch((err) => anotar(`silencio: no arrancó (${err.name})`));
  else if (!quiere && !silencio.paused) { loPauso = true; silencio.pause(); }
}

// ── Notificación del sistema ───────────────────────────────────────────────

function ponerNotificacion() {
  const c = cancion();
  if (!c || !('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: c.titulo, artist: c.canal, album: `Estudio FM · ${freqTexto(c)} FM`,
    artwork: [{ src: `https://i.ytimg.com/vi/${c.id}/hqdefault.jpg`, sizes: '480x360', type: 'image/jpeg' }],
  });
  if (e.fase === 'cargando') navigator.mediaSession.playbackState = 'playing';   // entre canciones no se declara detenida
}

// El motor termina de avisar al sistema después de pintar: por eso esto corre en una microtarea.
function revisar() {
  const c = cancion();
  if (!c) return;
  if (c.id !== idActual) { idActual = c.id; cambio = Date.now(); reintentado = false; anotar(`canción: ${c.corto}`); }
  if (e.fase !== faseActual) {
    faseActual = e.fase;
    anotar(`radio: ${e.fase}${e.mensaje ? ` (${e.mensaje})` : ''}`);
    if (e.fase === 'pausa') {
      if (!document.hidden) pausaPedida = true;   // en pantalla, la pausa es tuya
      else if (!pausaPedida && !reintentado && Date.now() - cambio < VENTANA_REINTENTO_MS) {
        reintentado = true;
        setTimeout(() => { if (e.fase === 'pausa' && !pausaPedida) { anotar('reintento: play'); alternar(); } }, 800);
      }
    } else if (e.fase === 'reproduciendo' || e.fase === 'cargando') pausaPedida = false;
  }
  ajustarSilencio();
  ponerNotificacion();
}

// ── Registro en pantalla (temporal) ────────────────────────────────────────

function montarRegistro() {
  const boton = document.createElement('button');
  boton.type = 'button';
  boton.className = 'ver-registro';
  boton.textContent = 'LOG';
  boton.setAttribute('aria-label', 'Ver el registro');
  document.querySelector('.marca-rec').append(boton);

  const hoja = document.createElement('dialog');
  hoja.className = 'registro';
  hoja.innerHTML = '<pre></pre><div class="estuche"><button type="button" class="tecla" data-r="borrar">BORRAR</button><button type="button" class="tecla" data-r="cerrar">CERRAR</button></div>';
  document.body.append(hoja);
  const pintar = () => {
    let lineas = [];
    try { lineas = JSON.parse(localStorage.getItem(CLAVE_REGISTRO) || '[]'); } catch { /* sin almacenamiento */ }
    hoja.querySelector('pre').textContent = lineas.join('\n') || 'Sin nada anotado todavía.';
  };
  boton.addEventListener('click', () => { pintar(); hoja.showModal(); const pre = hoja.querySelector('pre'); pre.scrollTop = pre.scrollHeight; });
  hoja.addEventListener('click', (ev) => {
    const accion = ev.target.closest('[data-r]')?.dataset.r;
    if (accion === 'borrar') { localStorage.removeItem(CLAVE_REGISTRO); pintar(); }
    else if (accion === 'cerrar') hoja.close();
  });
}

// ── Arranque ───────────────────────────────────────────────────────────────

// Va después de conectar(): reemplaza los controles del sistema por unos que quedan anotados.
export function iniciarSegundoPlano() {
  if ('mediaSession' in navigator) {
    const sonando = () => e.fase === 'reproduciendo' || e.fase === 'cargando';
    const acciones = {
      play: () => { pausaPedida = false; if (!sonando()) alternar(); },
      pause: () => { pausaPedida = true; if (sonando()) alternar(); else ajustarSilencio(); },
      nexttrack: () => { pausaPedida = false; siguiente(); },
      previoustrack: () => { pausaPedida = false; anterior(); },
    };
    for (const [nombre, fn] of Object.entries(acciones)) {
      try { navigator.mediaSession.setActionHandler(nombre, () => { anotar(`SISTEMA pide ${nombre}`); fn(); }); } catch { /* acción no soportada */ }
    }
  }
  document.addEventListener('visibilitychange', () => anotar(document.hidden ? '— sales de la app' : '— vuelves a la app'));
  let ultimo = null;
  addEventListener('message', (ev) => {
    if (ev.origin !== ORIGEN_YT) return;
    let d; try { d = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data; } catch { return; }
    const estado = d?.event === 'onStateChange' ? d.info : d?.info?.playerState;
    if (typeof estado !== 'number' || estado === ultimo) return;
    ultimo = estado;
    anotar(`reproductor: ${ESTADOS_YT[estado] ?? estado}`);
  });
  montarRegistro();
  anotar('— se abre Estudio FM');
}

export const alPintar = () => queueMicrotask(revisar);
