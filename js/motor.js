// Estudio FM · motor
//
// Lo que comparten las interfaces: el estado, los casetes, el reproductor, el audio local, los bloqueos,
// Explorar y el volumen. No dibuja nada: cada interfaz se registra con conectar() y pinta a partir de `e`.
//
// El video va en un iframe de youtube-nocookie.com y se controla con el protocolo
// postMessage del propio reproductor de YouTube (el mismo que usa su IFrame API).
// No se carga ningún script de youtube.com: así funciona aunque ese dominio esté bloqueado.

import { cintaGirando } from './sonido.js?v=1';
import { papelDe } from './casete.js?v=1';
import { LOCALES } from './lista.js?v=2';

const ORIGEN_YT = 'https://www.youtube-nocookie.com';
const SEGUNDOS_EXPLORAR = 15;
const ESPERA_CARGA_MS = 15000;
const PAUSA_ANTES_DE_SALTAR_MS = 1600;
const DEPURAR = new URLSearchParams(location.search).has('debug');

// Canciones que YouTube no deja incrustar: suenan desde audios/<id>.opus y la pantalla muestra escenas/<id>.mp4 en loop.
const esLocal = (c) => !!c && LOCALES.has(c.id);

// ── Conexión con la interfaz ───────────────────────────────────────────────

let ui = null;         // { pantalla, pintar, pintarTiempo, anunciar, alSintonizar, pintarVolumen? }
let pantalla = null;   // donde van el iframe de YouTube y la escena local

export function conectar(interfaz) {
  ui = interfaz;
  pantalla = interfaz.pantalla;
  if ('mediaSession' in navigator) {
    const acciones = { play: reproducir, pause: pausar, nexttrack: siguiente, previoustrack: anterior };
    for (const [nombre, fn] of Object.entries(acciones)) { try { navigator.mediaSession.setActionHandler(nombre, fn); } catch { /* acción no soportada */ } }
  }
}

// ── Estado ──────────────────────────────────────────────────────────────────

const memoria = {
  leer(clave, defecto) { try { const v = localStorage.getItem(`estudiofm.${clave}`); return v === null ? defecto : v === '1'; } catch { return defecto; } },
  guardar(clave, valor) { try { localStorage.setItem(`estudiofm.${clave}`, valor ? '1' : '0'); } catch { /* sin almacenamiento: no pasa nada */ } },
};

export const e = {
  casetes: [],              // [{ nombre, paso, papel, canciones, ultima }]: cada grupo de songs.json es un casete
  puesto: -1,               // casete que está en la pletina
  foco: 0,                  // casete elegido en el estante (aún sin insertar)
  abierto: false,           // ¿estante abierto?
  insertando: false,        // true mientras el casete vuela a la pletina
  canciones: [],            // las canciones del casete puesto: todo lo de abajo (dial, Siguiente, Buscar...) actúa solo sobre ellas
  actual: -1,               // índice dentro de `canciones`
  fase: 'listo',            // listo | cargando | reproduciendo | pausa | error
  mensaje: '',              // detalle para fase "error" o "pausa"
  buscar: memoria.leer('buscar', true),
  repetir: memoria.leer('repetir', false),
  explorar: false,
  fallidas: new Set(),      // ids de las canciones sin señal (no índices: valen en cualquier casete)
  bolsa: [],
  tiempo: 0,
  duracion: null,
  fallosSeguidos: 0,
  idCarga: 0,               // cuenta cada carga de canción: invalida los temporizadores de la anterior
  idFrame: 0,               // identifica al iframe vivo en el protocolo con YouTube; no cambia mientras el iframe dure
  cambiandoVideo: false,    // true entre pedirle otro video al reproductor vivo y que empiece a sonar
  iframe: null,
  conectado: false,         // ¿ya respondió el reproductor de esta carga?
  ultimoEstadoYT: null,
  temporizadores: { carga: 0, saludo: 0, saltar: 0, explorar: 0 },
  inicioExplorar: 0,
  volumen: leerVolumen(),
  arrastrandoBarra: false,
  cintaPendiente: false,    // true desde que se inserta un casete hasta que su primera canción suena: solo entonces gira la cinta
  local: false,             // ¿la canción cargada suena desde el <audio> local en vez del iframe?
};

// Un solo <audio> y un solo <video> para toda la sesión (igual que el iframe: cambiar de fuente sigue sonando con la pestaña oculta).
const audio = new Audio();
audio.preload = 'auto';
const escenaLocal = document.createElement('video');
Object.assign(escenaLocal, { muted: true, loop: true, playsInline: true, preload: 'auto', tabIndex: -1 });
escenaLocal.className = 'escena-local';
escenaLocal.setAttribute('aria-hidden', 'true');

const depurar = (...a) => { if (DEPURAR) console.debug('[estudio-fm]', ...a); };

// ── Utilidades ──────────────────────────────────────────────────────────────

export function formato(s) {
  if (s == null || !Number.isFinite(s)) return '0:00';
  s = Math.max(0, Math.floor(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), seg = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(seg).padStart(2, '0')}` : `${m}:${String(seg).padStart(2, '0')}`;
}
export const dosDigitos = (n) => String(n).padStart(2, '0');
export const freqTexto = (c) => c.freq.toFixed(1);
export const cancion = () => e.canciones[e.actual];
export const n = () => e.canciones.length;
export const casetePuesto = () => e.casetes[e.puesto];
export const falla = (i) => e.fallidas.has(e.canciones[i]?.id);   // ¿la estación i del casete puesto no tiene señal?
export const duracionTexto = (c) => (c.envivo ? '● EN VIVO' : formato(c.duracion));
export const rangoTexto = (c) => `${freqTexto(c.canciones[0])}–${freqTexto(c.canciones.at(-1))}`;

function barajar(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// Cuánta cinta pasó al carrete derecho (0 a 1).
export function progresoCinta() {
  const c = cancion();
  const total = c && !c.envivo ? (e.duracion ?? c.duracion) : null;
  return total ? Math.min(1, e.tiempo / total) : .5;
}

// ── Aviso a la interfaz ────────────────────────────────────────────────────

// Todo cambio de estado pasa por aquí: lo común (cinta, título de la pestaña, estado para el sistema) y la interfaz.
export function refrescar() {
  pantalla.dataset.fase = e.fase;
  if (e.fase === 'reproduciendo' || e.fase === 'error') e.cintaPendiente = false;
  cintaGirando(e.cintaPendiente && e.fase === 'cargando');   // la cinta gira solo en la primera carga tras insertar un casete
  ui.pintar();
  pintarTitulo();
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = e.fase === 'reproduciendo' ? 'playing' : (e.fase === 'pausa' ? 'paused' : 'none');
}

function pintarTitulo() {
  const c = cancion();
  if (!c || e.fase === 'listo') { document.title = 'Estudio FM'; return; }
  const marca = { reproduciendo: '▶', pausa: '❚❚', cargando: '…', error: '✕' }[e.fase];
  document.title = `${marca} ${freqTexto(c)} · ${c.corto}`;
}

function ponerMetadatos() {
  const c = cancion();
  if (!c || !('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: c.titulo, artist: c.canal, album: `Estudio FM · ${freqTexto(c)} FM` });
}

// ── Selección de estación ───────────────────────────────────────────────────

function vecina(direccion, desde = e.actual) {
  for (let k = 1; k <= n(); k++) {
    const j = (((desde + direccion * k) % n()) + n()) % n();
    if (!falla(j) && j !== e.actual) return j;
  }
  return null;
}

function deLaBolsa() {
  const sirve = (i) => i !== e.actual && !falla(i);
  e.bolsa = e.bolsa.filter(sirve);
  if (!e.bolsa.length) e.bolsa = barajar(e.canciones.map((_, i) => i).filter(sirve));
  return e.bolsa.length ? e.bolsa.pop() : null;
}

function destinoSiguiente() { return e.buscar ? deLaBolsa() : vecina(+1); }

function cancelarSalto() { clearTimeout(e.temporizadores.saltar); e.temporizadores.saltar = 0; }

export function sintonizar(i, { reproducir = true, escaneo = false, sinBarrido = false } = {}) {
  if (i == null || i < 0 || i >= n()) return;
  if (DEPURAR) depurar('sintonizar', freqTexto(e.canciones[i]), { escaneo, reproducir, explorar: e.explorar }, new Error().stack.split('\n')[2]?.trim());
  cancelarSalto();
  if (!escaneo) detenerExplorar();
  e.actual = i;
  casetePuesto().ultima = i;   // cada casete recuerda su última estación
  e.tiempo = 0;
  e.duracion = null;
  e.mensaje = '';
  ponerMetadatos();
  ui.alSintonizar(sinBarrido);
  if (reproducir) cargar(i); else { descargar(); e.fase = 'listo'; refrescar(); }
  ui.anunciar(`Sintonizado ${freqTexto(cancion())}, ${cancion().titulo}`);
}

// Siguiente y Anterior (botones, flechas del teclado, teclas multimedia) van siempre a la estación vecina.
// Buscar solo decide qué pasa cuando una canción termina sola.
export function sintonizarVecina(direccion) { const i = vecina(direccion); if (i != null) sintonizar(i); }
export function siguiente() { sintonizarVecina(+1); }
export function anterior() { sintonizarVecina(-1); }

// Estación elegida a mano (dial o carátula): se vuelve a intentar aunque estuviera sin señal.
export function sintonizarAMano(i) {
  const s = e.canciones[i];
  if (!s) return;
  e.fallidas.delete(s.id);
  sintonizar(i);
}

// ── Reproductor (iframe + postMessage) ──────────────────────────────────────

function descargar() {
  clearTimeout(e.temporizadores.carga); clearInterval(e.temporizadores.saludo);
  e.idCarga++;
  e.conectado = false;
  e.cambiandoVideo = false;
  e.ultimoEstadoYT = null;
  if (e.iframe) { e.iframe.remove(); e.iframe = null; }
  pararLocal();
}

// ── Reproductor local (<audio> + escena en loop) ────────────────────────────

function pararLocal() {
  e.local = false;
  pantalla.dataset.modo = 'yt';
  audio.pause(); escenaLocal.pause();
}

function cargarLocal(c) {
  clearTimeout(e.temporizadores.carga);
  if (e.iframe && e.conectado) { ordenar('pauseVideo'); e.cambiandoVideo = false; }   // el iframe queda vivo y en pausa para la próxima de YouTube
  else if (e.iframe) descargar();
  const id = ++e.idCarga;
  e.local = true;
  pantalla.dataset.modo = 'local';
  if (!escenaLocal.isConnected) pantalla.prepend(escenaLocal);
  e.fase = 'cargando';
  refrescar();
  escenaLocal.src = `escenas/${c.id}.mp4`;
  audio.src = `audios/${c.id}.opus`;
  audio.volume = e.volumen / 100;
  audio.play().catch((err) => {
    if (id !== e.idCarga || err.name === 'AbortError') return;
    if (err.name === 'NotAllowedError') { e.fase = 'pausa'; e.mensaje = 'PULSA PLAY'; refrescar(); }   // el navegador no dejó arrancar solo
  });
  esperarCarga(id);
}

const delAudio = () => e.local && audio.src.includes(`/audios/${cancion()?.id}.`);
audio.addEventListener('playing', () => {
  if (!delAudio()) return;
  clearTimeout(e.temporizadores.carga);
  e.fallosSeguidos = 0;
  escenaLocal.play().catch(() => { /* la escena es decorado */ });
  e.fase = 'reproduciendo'; e.mensaje = '';
  refrescar();
  if (e.explorar) programarExplorar();
});
audio.addEventListener('pause', () => {
  if (!delAudio() || audio.ended || e.fase === 'cargando') return;
  escenaLocal.pause();
  clearTimeout(e.temporizadores.explorar);
  if (e.fase !== 'pausa') { e.fase = 'pausa'; e.mensaje = ''; refrescar(); }
});
audio.addEventListener('timeupdate', () => { if (delAudio() && !e.arrastrandoBarra) { e.tiempo = audio.currentTime; ui.pintarTiempo(); } });
const tomarDuracion = () => { if (delAudio() && isFinite(audio.duration) && audio.duration > 0) { e.duracion = audio.duration; ui.pintarTiempo(true); } };
audio.addEventListener('loadedmetadata', tomarDuracion);
audio.addEventListener('durationchange', tomarDuracion);
audio.addEventListener('ended', () => { if (delAudio()) alTerminar(); });
audio.addEventListener('error', () => { if (delAudio() && e.fase !== 'error') senalPerdida('audio local'); });

export const hayReproductor = () => e.local || !!e.iframe;

// Si el reproductor ya está vivo se le cambia el video en lugar de crear otro iframe.
// Un iframe nuevo en una pestaña oculta no arranca solo; el que ya venía sonando sí sigue con la siguiente canción.
function cambiarVideo(c) {
  clearTimeout(e.temporizadores.carga);
  const id = ++e.idCarga;
  if (e.ultimoEstadoYT !== 0) e.ultimoEstadoYT = null;   // un "terminó" repetido del video anterior no cuenta como canción nueva
  e.cambiandoVideo = true;                                // al cambiar de video el reproductor pasa por "pausa" un instante: no es una pausa real
  e.fase = 'cargando';
  refrescar();
  ordenarConArgs('loadVideoById', [c.id]);
  esperarCarga(id);
}

function esperarCarga(id) {
  e.temporizadores.carga = setTimeout(() => {
    if (id !== e.idCarga || e.fase !== 'cargando') return;
    e.cambiandoVideo = false;
    if (e.conectado) { e.fase = 'pausa'; e.mensaje = 'PULSA PLAY'; refrescar(); }   // el navegador no dejó arrancar solo
    else senalPerdida('no respondió');
  }, ESPERA_CARGA_MS);
}

function cargar(i) {
  const c = e.canciones[i];
  if (esLocal(c)) return cargarLocal(c);
  if (e.local) pararLocal();
  if (e.iframe && e.conectado) return cambiarVideo(c);
  descargar();
  const id = e.idCarga;
  e.idFrame = id;
  e.fase = 'cargando';
  refrescar();

  if (location.protocol === 'file:') return mostrarFalloGlobal('ABRE POR HTTP', 'Abre la página con un servidor local o desde GitHub Pages, no con doble clic en el archivo.');

  const parametros = new URLSearchParams({
    autoplay: '1', controls: '0', disablekb: '1', fs: '0', iv_load_policy: '3', rel: '0',
    modestbranding: '1', playsinline: '1', enablejsapi: '1', cc_load_policy: '0', origin: location.origin,
  });
  const f = document.createElement('iframe');
  f.title = 'Reproductor de video';
  f.tabIndex = -1;
  f.allow = 'autoplay; encrypted-media; picture-in-picture';
  f.referrerPolicy = 'strict-origin-when-cross-origin';
  f.addEventListener('load', () => {
    if (id !== e.idCarga) return;
    let intentos = 0;
    e.temporizadores.saludo = setInterval(() => {
      if (id !== e.idCarga || e.conectado || ++intentos > 60) { clearInterval(e.temporizadores.saludo); return; }
      enviar({ event: 'listening', id, channel: 'widget' });
    }, 250);
  });
  f.src = `${ORIGEN_YT}/embed/${c.id}?${parametros}`;
  e.iframe = f;
  pantalla.prepend(f);
  esperarCarga(id);
}

function enviar(mensaje) {
  try { e.iframe?.contentWindow?.postMessage(JSON.stringify(mensaje), ORIGEN_YT); } catch { /* el iframe aún no existe */ }
}
const ordenar = (func) => enviar({ event: 'command', func, args: '', id: e.idFrame, channel: 'widget' });
const ordenarConArgs = (func, args) => enviar({ event: 'command', func, args, id: e.idFrame, channel: 'widget' });

addEventListener('message', (ev) => {
  if (ev.origin !== ORIGEN_YT || !e.iframe || ev.source !== e.iframe.contentWindow) return;
  let d; try { d = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data; } catch { return; }
  if (!d || d.id !== e.idFrame) return;
  if (!e.conectado) { e.conectado = true; clearInterval(e.temporizadores.saludo); depurar('conectado', d.event); aplicarVolumen(); }
  if (e.local) return;   // el iframe quedó en pausa detrás: lo que diga no es de la canción actual

  switch (d.event) {
    case 'onStateChange': estadoYT(d.info); break;
    case 'onError': errorYT(d.info); break;
    case 'initialDelivery':
    case 'infoDelivery': {
      const info = d.info || {};
      if (DEPURAR && typeof info.volume === 'number') depurar('volumen del reproductor', info.volume);
      // El reproductor vivo no manda onError cuando un video no se puede incrustar: lo dice en videoData.errorCode.
      const errorVideo = info.videoData?.errorCode;
      if (errorVideo && info.videoData.video_id === cancion()?.id && e.fase !== 'error') {
        recordarBloqueo(cancion().id);
        senalPerdida(`errorCode ${errorVideo}`);
        break;
      }
      if (typeof info.currentTime === 'number' && !e.arrastrandoBarra) { e.tiempo = info.currentTime; ui.pintarTiempo(); }
      if (typeof info.duration === 'number' && info.duration > 0 && !cancion().envivo) { e.duracion = info.duration; }
      if (typeof info.playerState === 'number') estadoYT(info.playerState);
      break;
    }
    default: break;
  }
});

function estadoYT(estado) {
  if (estado === e.ultimoEstadoYT) return;
  e.ultimoEstadoYT = estado;
  depurar('estado', estado);
  if (estado === 1) {                         // reproduciendo
    clearTimeout(e.temporizadores.carga);
    e.fallosSeguidos = 0;
    olvidarBloqueo(cancion().id);
    aplicarVolumen();
    e.cambiandoVideo = false;
    e.fase = 'reproduciendo'; e.mensaje = '';
    refrescar();
    if (e.explorar) programarExplorar();
  } else if (estado === 2) {                  // pausa
    if (e.cambiandoVideo) return;
    clearTimeout(e.temporizadores.carga);
    if (e.fase !== 'pausa') { e.fase = 'pausa'; e.mensaje = ''; refrescar(); }
    clearTimeout(e.temporizadores.explorar);
  } else if (estado === 0) {                  // terminó
    alTerminar();
  }
}

function errorYT(codigo) {
  depurar('error', codigo);
  if (codigo === 153) return mostrarFalloGlobal('ERROR 153', 'YouTube no recibió la dirección de la página. Abre Estudio FM con un servidor local o desde GitHub Pages.');
  if (e.fase === 'error') return;   // ya se marcó por videoData.errorCode
  if ([100, 101, 150].includes(codigo)) recordarBloqueo(cancion().id);   // no incrustable o ya no existe: no cambia solo
  senalPerdida(`error ${codigo}`);
}

// Los videos que YouTube no deja incrustar se recuerdan 14 días para no volver a intentarlos.
const CLAVE_BLOQUEOS = 'estudiofm.bloqueados';
const VIGENCIA_BLOQUEO_MS = 14 * 24 * 3600 * 1000;
function leerBloqueos() {
  try { return JSON.parse(localStorage.getItem(CLAVE_BLOQUEOS) || '{}'); } catch { return {}; }
}
function recordarBloqueo(id) {
  try { localStorage.setItem(CLAVE_BLOQUEOS, JSON.stringify({ ...leerBloqueos(), [id]: Date.now() })); } catch { /* sin almacenamiento */ }
}
function olvidarBloqueo(id) {
  const b = leerBloqueos();
  if (!(id in b)) return;
  delete b[id];
  try { localStorage.setItem(CLAVE_BLOQUEOS, JSON.stringify(b)); } catch { /* sin almacenamiento */ }
}
function cargarBloqueos() {
  const vigentes = Object.fromEntries(Object.entries(leerBloqueos()).filter(([, t]) => Date.now() - t < VIGENCIA_BLOQUEO_MS));
  try { localStorage.setItem(CLAVE_BLOQUEOS, JSON.stringify(vigentes)); } catch { /* sin almacenamiento */ }
  for (const id of Object.keys(vigentes)) if (!LOCALES.has(id)) e.fallidas.add(id);
}

function mostrarFalloGlobal(mensaje, detalle) {
  descargar();
  e.fase = 'error'; e.mensaje = mensaje;
  refrescar();
  ui.anunciar(detalle);
  console.warn(`[estudio-fm] ${detalle}`);
}

function senalPerdida(motivo) {
  depurar('sin señal', cancion()?.corto, motivo);
  e.cambiandoVideo = false;
  if (e.local) { clearTimeout(e.temporizadores.carga); e.idCarga++; pararLocal(); }
  else if (e.conectado) { clearTimeout(e.temporizadores.carga); e.idCarga++; }   // el reproductor sigue vivo: la cubierta tapa su pantalla de error
  else descargar();
  e.fallidas.add(cancion().id);
  e.fallosSeguidos++;
  e.fase = 'error'; e.mensaje = 'SIN SEÑAL';
  refrescar();
  ui.anunciar(`Sin señal en ${freqTexto(cancion())}`);
  const quedan = e.canciones.some((_, i) => !falla(i));
  if (!quedan) { e.mensaje = 'SIN SEÑAL EN NINGUNA ESTACIÓN'; refrescar(); return; }
  cancelarSalto();
  e.temporizadores.saltar = setTimeout(() => {
    const i = e.explorar ? vecina(+1) : destinoSiguiente();
    if (i != null) sintonizar(i, { escaneo: e.explorar });
  }, PAUSA_ANTES_DE_SALTAR_MS);
}

function alTerminar() {
  clearTimeout(e.temporizadores.explorar);
  if (e.repetir) { cargar(e.actual); return; }
  if (e.explorar) { const i = vecina(+1); if (i != null) sintonizar(i, { escaneo: true }); return; }
  const i = destinoSiguiente();   // vecina, o una estación al azar si Buscar está encendido
  if (i != null) sintonizar(i);
}

// ── Play / pausa ────────────────────────────────────────────────────────────

function reproducir() {
  if (e.actual < 0) return;
  if (!hayReproductor() || e.fase === 'listo' || e.fase === 'error') { cancelarSalto(); cargar(e.actual); return; }
  if (e.local) audio.play().catch(() => {}); else ordenar('playVideo');
}
function pausar() {
  if (!hayReproductor()) return;
  detenerExplorar();
  if (e.local) { audio.pause(); escenaLocal.pause(); } else ordenar('pauseVideo');
  e.fase = 'pausa'; e.mensaje = ''; refrescar();
}
export function alternar() { if (e.fase === 'reproduciendo' || (e.fase === 'cargando' && hayReproductor())) pausar(); else reproducir(); }

// ── Explorar: 15 s de cada estación ─────────────────────────────────────────

export function alternarExplorar() {
  if (e.explorar) { detenerExplorar(); refrescar(); return; }
  e.explorar = true;
  const i = vecina(+1);
  if (i == null) { e.explorar = false; return; }
  sintonizar(i, { escaneo: true });
}

function programarExplorar() {
  clearTimeout(e.temporizadores.explorar);
  e.inicioExplorar = performance.now();
  e.temporizadores.explorar = setTimeout(() => {
    if (!e.explorar) return;
    const i = vecina(+1);
    if (i != null) sintonizar(i, { escaneo: true });
  }, SEGUNDOS_EXPLORAR * 1000);
}

function detenerExplorar() {
  if (!e.explorar) return;
  e.explorar = false;
  clearTimeout(e.temporizadores.explorar);
  refrescar();
}

// ── Buscar y Repetir ────────────────────────────────────────────────────────

export function alternarBuscar() { e.buscar = !e.buscar; e.bolsa = []; memoria.guardar('buscar', e.buscar); refrescar(); }
export function alternarRepetir() { e.repetir = !e.repetir; memoria.guardar('repetir', e.repetir); refrescar(); }

// ── Casetes ─────────────────────────────────────────────────────────────────

const CLAVE_CASETE = 'estudiofm.casete';
function guardarCasete(nombre) { try { localStorage.setItem(CLAVE_CASETE, nombre); } catch { /* sin almacenamiento */ } }
function casetePrevio() { try { return localStorage.getItem(CLAVE_CASETE); } catch { return null; } }

// Pone un casete en la pletina: Siguiente, Buscar y Explorar actúan solo sobre sus canciones. La interfaz dibuja después.
export function elegirCasete(indice) {
  detenerExplorar();
  cancelarSalto();
  e.puesto = indice;
  e.canciones = casetePuesto().canciones;
  e.bolsa = [];
  guardarCasete(casetePuesto().nombre);
}

// Estación donde queda un casete al insertarlo: la última que tuvo, o la primera con señal.
export function estacionInicial(c) {
  if (c.ultima != null) return c.ultima;
  const viva = c.canciones.findIndex((s) => !e.fallidas.has(s.id));
  return Math.max(0, viva);
}

// ── Arranque ────────────────────────────────────────────────────────────────

// Trae songs.json, arma los casetes y recupera los bloqueos recordados. Lanza un error si no se puede.
export async function cargarLista() {
  const r = await fetch('songs.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  e.casetes = armarCasetes(await r.json());
  if (!e.casetes.length) throw new Error('la lista está vacía');
  cargarBloqueos();
}

// El casete de la última vez, o el primero.
export const caseteDeArranque = () => Math.max(0, e.casetes.findIndex((c) => c.nombre === casetePrevio()));

// Con Buscar encendido, una estación al azar; si no, la primera con señal.
export function estacionDeArranque() {
  const vivas = e.canciones.map((_, i) => i).filter((i) => !falla(i));
  return vivas.length ? (e.buscar ? vivas[Math.floor(Math.random() * vivas.length)] : vivas[0]) : 0;
}

// songs.json trae las canciones con su grupo (el casete) y su frecuencia dentro de él.
function armarCasetes(datos) {
  const porNombre = new Map();
  for (const c of datos.canciones) {
    const nombre = c.grupo ?? 'General';
    if (!porNombre.has(nombre)) porNombre.set(nombre, []);
    porNombre.get(nombre).push(c);
  }
  const orden = (datos.grupos ?? []).map((g) => g.nombre).filter((nombre) => porNombre.has(nombre));
  for (const nombre of porNombre.keys()) if (!orden.includes(nombre)) orden.push(nombre);
  return orden.map((nombre) => ({
    nombre, papel: papelDe(nombre), ultima: null,
    canciones: porNombre.get(nombre).sort((a, b) => a.freq - b.freq),
  }));
}

// ── Volumen ─────────────────────────────────────────────────────────────────

function leerVolumen() {
  try { const v = localStorage.getItem('estudiofm.volumen'); return v === null ? 80 : Math.min(100, Math.max(0, Number(v) || 0)); } catch { return 80; }
}

function aplicarVolumen() {
  audio.volume = e.volumen / 100;
  if (e.iframe && e.conectado) ordenarConArgs('setVolume', [e.volumen]);
}

export function ponerVolumen(v) {
  e.volumen = Math.min(100, Math.max(0, Math.round(v)));
  ui.pintarVolumen?.();
  aplicarVolumen();
  try { localStorage.setItem('estudiofm.volumen', String(e.volumen)); } catch { /* sin almacenamiento */ }
}
export const cambiarVolumen = (delta) => ponerVolumen(e.volumen + delta);

// ── Barra de posición: moverse por la canción ───────────────────────────────

export function totalActual() { const c = cancion(); return c && !c.envivo ? (e.duracion ?? c.duracion) : null; }

export function buscarEn(segundos) {
  const total = totalActual();
  if (!total || !hayReproductor()) return;
  const s = Math.min(Math.max(0, segundos), total - 1);
  e.tiempo = s;
  ui.pintarTiempo(true);
  if (e.local) audio.currentTime = s; else ordenarConArgs('seekTo', [s, true]);
}

// Al cambiar de sección el volumen baja en vez de cortarse en seco (no se guarda). Con 0 ms, se repone.
let bajada = 0;
addEventListener('seccion-salida', (ev) => {
  clearInterval(bajada);
  const ms = ev.detail;
  if (!ms) return aplicarVolumen();
  const desde = performance.now();
  bajada = setInterval(() => {
    const k = Math.max(0, 1 - (performance.now() - desde) / ms);
    audio.volume = (e.volumen / 100) * k;
    if (e.iframe && e.conectado) ordenarConArgs('setVolume', [Math.round(e.volumen * k)]);
    if (!k) clearInterval(bajada);
  }, 50);
});
