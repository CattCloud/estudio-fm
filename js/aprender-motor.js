// Estudio FM · Aprender · motor: cintas, reproductor (youtube-nocookie por postMessage), posición y velocidad.
// No dibuja nada: la interfaz se registra con conectar(). Aparte de motor.js, que está atado al dial.

const ORIGEN_YT = 'https://www.youtube-nocookie.com';
const CLAVE = 'estudiofm.aprender';
const CLAVE_VOLUMEN = 'estudiofm.volumen';   // el mismo de la radio
const ESPERA_MS = 15000;
const GUARDAR_CADA_MS = 5000;
const VIGENCIA_BLOQUEO_MS = 14 * 24 * 3600 * 1000;

export const e = {
  cajones: [],          // [{ nombre, color, videos: [] }]
  puesto: null,         // video en la videocasetera
  fase: 'vacio',        // vacio | listo | cargando | reproduciendo | pausa | terminado | bloqueado | error
  mensaje: '',
  tiempo: 0,
  duracion: 0,
  vel: 1,
  volumen: 80,
};

let ui = null;
let volumenFijo = null;
let guardado = leer();
let iframe = null, conectado = false, idFrame = 0, idCarga = 0;
let cambiando = false, sono = false, ultimoEstado = null, videoYT = '';
let limite = 0, saludo = 0, ultimoGuardado = 0;

function leer() {
  let d = {};
  try { d = JSON.parse(localStorage.getItem(CLAVE) || '{}') || {}; } catch { /* sin almacenamiento */ }
  return { videos: {}, ultima: '', vel: 1, ...d };
}
function escribir() {
  try { localStorage.setItem(CLAVE, JSON.stringify(guardado)); } catch { /* sin almacenamiento: no pasa nada */ }
}
const ficha = (id) => (guardado.videos[id] ??= {});
const ajustarVel = (v) => Math.min(2, Math.max(.5, Math.round((Number(v) || 1) * 20) / 20));

export const progreso = (v) => ({ pos: guardado.videos[v.id]?.pos ?? 0, fin: !!guardado.videos[v.id]?.fin });
export const bloqueada = (v) => Date.now() - (guardado.videos[v.id]?.bloqueo ?? 0) < VIGENCIA_BLOQUEO_MS;
export const cajonDe = (v) => e.cajones.findIndex((c) => c.videos.includes(v));

// Guarda el minuto y la velocidad de la cinta puesta. Solo si llegó a sonar: si no, se conserva lo anterior.
export function guardar() {
  if (!e.puesto || !sono) return;
  const f = ficha(e.puesto.id);
  f.pos = Math.floor(e.tiempo);
  f.vel = e.vel;
  f.fin = e.fase === 'terminado';
  ultimoGuardado = Date.now();
  escribir();
}

export function conectar(interfaz, { volumen = null } = {}) {
  ui = interfaz;
  volumenFijo = volumen;
  let v = 80;
  try { const x = localStorage.getItem(CLAVE_VOLUMEN); if (x !== null) v = Math.min(100, Math.max(0, Number(x) || 0)); } catch { /* sin almacenamiento */ }
  e.volumen = volumenFijo ?? v;
  addEventListener('pagehide', guardar);
  document.addEventListener('visibilitychange', () => { if (document.hidden) guardar(); });
  if ('mediaSession' in navigator) {
    const acciones = { play: reproducir, pause: pausar, nexttrack: () => vecina(+1), previoustrack: () => vecina(-1) };
    for (const [nombre, fn] of Object.entries(acciones)) { try { navigator.mediaSession.setActionHandler(nombre, fn); } catch { /* acción no soportada */ } }
  }
}

// Trae videos.json, arma los cajones y deja puesta (sin sonar) la última cinta. Lanza si no se puede.
export async function cargarVideos() {
  const r = await fetch('videos.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const d = await r.json();
  e.cajones = d.cajones.map((c) => ({ ...c, videos: d.videos.filter((v) => v.cajon === c.nombre) })).filter((c) => c.videos.length);
  if (!e.cajones.length) throw new Error('no hay cintas');
  e.vel = ajustarVel(guardado.vel);
  const ultima = d.videos.find((v) => v.id === guardado.ultima);
  if (ultima) preparar(ultima);
}

// Deja la cinta en la videocasetera, con su minuto y su velocidad.
function preparar(v) {
  const p = progreso(v);
  e.puesto = v;
  e.duracion = v.duracion;
  e.tiempo = p.pos;
  e.vel = ajustarVel(guardado.videos[v.id]?.vel ?? guardado.vel);
  e.fase = p.fin ? 'terminado' : 'listo';
  e.mensaje = '';
  sono = false;
}

// Elegir una cinta: entra y suena desde donde quedó.
export function poner(v) {
  if (v === e.puesto) { if (e.fase !== 'reproduciendo' && e.fase !== 'cargando') reproducir(); return; }
  guardar();
  preparar(v);
  guardado.ultima = v.id;
  escribir();
  ponerMetadatos();
  cargar();
}

export function vecina(d) {
  if (!e.puesto) return;
  const videos = e.cajones[cajonDe(e.puesto)].videos;
  poner(videos[(videos.indexOf(e.puesto) + d + videos.length) % videos.length]);
}

function refrescar() {
  ui.pintar();
  document.title = e.puesto && e.fase === 'reproduciendo' ? `▶ ${e.puesto.corto}` : 'Aprender · Estudio FM';
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = e.fase === 'reproduciendo' ? 'playing' : (e.fase === 'pausa' ? 'paused' : 'none');
}

function ponerMetadatos() {
  if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: e.puesto.titulo, artist: e.puesto.canal, album: 'Estudio FM · Aprender' });
}

// ── Reproductor ─────────────────────────────────────────────────────────────

const enviar = (m) => { try { iframe?.contentWindow?.postMessage(JSON.stringify(m), ORIGEN_YT); } catch { /* el iframe aún no existe */ } };
const ordenar = (func, args = '') => enviar({ event: 'command', func, args, id: idFrame, channel: 'widget' });

function cargar() {
  const v = e.puesto;
  const reiniciar = e.fase === 'error';   // tras un fallo pasajero, reproductor nuevo
  if (progreso(v).fin || e.tiempo >= e.duracion - 3) e.tiempo = 0;
  clearTimeout(limite);
  const id = ++idCarga;
  sono = false; ultimoEstado = null; cambiando = true;
  e.fase = 'cargando'; e.mensaje = '';
  refrescar();
  if (location.protocol === 'file:') { e.fase = 'error'; e.mensaje = 'ABRE POR HTTP'; refrescar(); return; }
  limite = setTimeout(() => {
    if (id !== idCarga || e.fase !== 'cargando') return;
    if (conectado) { e.fase = 'pausa'; e.mensaje = 'PULSA PLAY'; }   // el navegador no dejó arrancar solo
    else { e.fase = 'error'; e.mensaje = 'SIN CONEXIÓN'; iframe?.remove(); iframe = null; }
    refrescar();
  }, ESPERA_MS);
  if (iframe && conectado && !reiniciar) { ordenar('loadVideoById', [{ videoId: v.id, startSeconds: e.tiempo }]); return; }

  iframe?.remove();
  clearInterval(saludo);
  conectado = false; videoYT = ''; idFrame = id;
  const parametros = new URLSearchParams({
    autoplay: '1', controls: '0', disablekb: '1', fs: '0', iv_load_policy: '3', rel: '0',
    modestbranding: '1', playsinline: '1', enablejsapi: '1', origin: location.origin, start: String(Math.floor(e.tiempo)),
  });
  const f = document.createElement('iframe');
  f.title = 'Reproductor de video';
  f.tabIndex = -1;
  f.allow = 'autoplay; encrypted-media; picture-in-picture';
  f.referrerPolicy = 'strict-origin-when-cross-origin';
  f.addEventListener('load', () => {
    if (f !== iframe) return;
    let intentos = 0;
    saludo = setInterval(() => {
      if (conectado || ++intentos > 60) { clearInterval(saludo); return; }
      enviar({ event: 'listening', id: idFrame, channel: 'widget' });
    }, 250);
  });
  f.src = `${ORIGEN_YT}/embed/${v.id}?${parametros}`;
  iframe = f;
  ui.pantalla.prepend(f);
}

// Solo se tacha (y se recuerda) lo que no va a cambiar solo: privado, borrado o sin permiso de incrustar.
// Cualquier otro error es pasajero: se avisa y con Play se vuelve a cargar desde el mismo minuto.
const DEFINITIVOS = new Set([100, 101, 150, 'auth']);
function noSeVe(codigo) {
  if (e.fase === 'bloqueado' || e.fase === 'error') return;
  clearTimeout(limite);
  const definitivo = DEFINITIVOS.has(codigo);
  if (definitivo) { ficha(e.puesto.id).bloqueo = Date.now(); escribir(); } else guardar();
  sono = false;
  e.fase = definitivo ? 'bloqueado' : 'error';
  e.mensaje = definitivo ? 'NO SE PUEDE VER' : 'SIN SEÑAL';
  refrescar();
  ui.anunciar(`No se puede ver ${e.puesto.titulo}`);
}

function estadoYT(estado) {
  if (estado === ultimoEstado) return;
  ultimoEstado = estado;
  if (estado === 1) {
    if (videoYT && videoYT !== e.puesto.id) return;   // todavía es el video anterior
    clearTimeout(limite);
    cambiando = false; sono = true;
    const f = ficha(e.puesto.id);
    if (f.bloqueo) delete f.bloqueo;
    ordenar('setVolume', [e.volumen]);
    ordenar('setPlaybackRate', [e.vel]);
    e.fase = 'reproduciendo'; e.mensaje = '';
    guardar();
    refrescar();
  } else if (cambiando) {
    return;                                            // al cambiar de video pasa por pausa o fin: no cuentan
  } else if (estado === 2) {
    clearTimeout(limite);
    e.fase = 'pausa'; e.mensaje = '';
    guardar();
    refrescar();
  } else if (estado === 0) {
    e.tiempo = e.duracion;
    e.fase = 'terminado'; e.mensaje = '';
    guardar();
    refrescar();
    ui.anunciar('Cinta terminada');
  }
}

addEventListener('message', (ev) => {
  if (!iframe || ev.origin !== ORIGEN_YT || ev.source !== iframe.contentWindow) return;
  let d; try { d = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data; } catch { return; }
  if (!d || d.id !== idFrame) return;
  if (!conectado) { conectado = true; clearInterval(saludo); }
  if (d.event === 'onError') return noSeVe(d.info);
  if (d.event === 'onStateChange') return estadoYT(d.info);
  if (d.event !== 'infoDelivery' && d.event !== 'initialDelivery') return;
  const info = d.info || {};
  if (info.videoData?.video_id) videoYT = info.videoData.video_id;
  if (info.videoData?.errorCode && videoYT === e.puesto.id) return noSeVe(info.videoData.errorCode);
  if (typeof info.playerState === 'number') estadoYT(info.playerState);
  if (cambiando || e.fase === 'terminado') return;
  if (typeof info.duration === 'number' && info.duration > 0) e.duracion = info.duration;
  if (typeof info.currentTime === 'number') {
    e.tiempo = info.currentTime;
    if (e.fase === 'reproduciendo' && Date.now() - ultimoGuardado > GUARDAR_CADA_MS) guardar();
    ui.pintarTiempo();
  }
});

// ── Controles ───────────────────────────────────────────────────────────────

export function reproducir() {
  if (!e.puesto) return;
  if (!iframe || ['listo', 'terminado', 'bloqueado', 'error'].includes(e.fase)) { if (e.fase === 'terminado') e.tiempo = 0; cargar(); return; }
  ordenar('playVideo');
}
export function pausar() {
  if (!iframe || !['reproduciendo', 'cargando'].includes(e.fase)) return;
  ordenar('pauseVideo');
  e.fase = 'pausa'; e.mensaje = '';
  guardar();
  refrescar();
}
export const alternar = () => (['reproduciendo', 'cargando'].includes(e.fase) ? pausar() : reproducir());

export function buscarEn(segundos) {
  if (!e.puesto) return;
  e.tiempo = Math.min(Math.max(0, segundos), e.duracion - 1);
  if (iframe && sono) {
    ordenar('seekTo', [e.tiempo, true]);
    if (e.fase === 'terminado') e.fase = 'pausa';
    guardar();
    refrescar();
  } else {
    // Aún no sonó: el punto elegido queda como el de arranque.
    Object.assign(ficha(e.puesto.id), { pos: Math.floor(e.tiempo), fin: false });
    if (e.fase === 'terminado') e.fase = 'listo';
    escribir();
    refrescar();
  }
}

export function ponerVel(v) {
  e.vel = ajustarVel(v);
  guardado.vel = e.vel;
  if (e.puesto) ficha(e.puesto.id).vel = e.vel;
  escribir();
  ordenar('setPlaybackRate', [e.vel]);
  ui.pintar();
}

export function ponerVolumen(v) {
  if (volumenFijo !== null) return;
  e.volumen = Math.min(100, Math.max(0, Math.round(v)));
  ordenar('setVolume', [e.volumen]);
  try { localStorage.setItem(CLAVE_VOLUMEN, String(e.volumen)); } catch { /* sin almacenamiento */ }
}

// Al cambiar de sección el volumen baja en vez de cortarse en seco (no se guarda). Con 0 ms, se repone.
let bajada = 0;
addEventListener('seccion-salida', (ev) => {
  clearInterval(bajada);
  const ms = ev.detail;
  if (!ms) return ordenar('setVolume', [e.volumen]);
  guardar();
  const desde = performance.now();
  bajada = setInterval(() => {
    const k = Math.max(0, 1 - (performance.now() - desde) / ms);
    ordenar('setVolume', [Math.round(e.volumen * k)]);
    if (!k) clearInterval(bajada);
  }, 50);
});
