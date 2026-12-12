// Estudio FM · lo que comparten las dos grabadoras (admin.js en PC, admin-movil.js en el celular):
// la lectura inicial de la lista, los cambios en el repo y la prueba del enlace. No dibuja nada.

import * as L from './lista.js?v=2';
import * as GH from './github.js?v=1';

const ORIGEN_YT = 'https://www.youtube-nocookie.com';
const ESPERA_SONDA_MS = 15000;      // sin respuesta del reproductor
const ESPERA_DURACION_MS = 3000;    // después de empezar a sonar: si no llega duración, es una transmisión en vivo
const CLAVE_BLOQUEOS = 'estudiofm.bloqueados';
const VIGENCIA_BLOQUEO_MS = 14 * 24 * 3600 * 1000;

export const MOTIVOS_BLOQUEO = { auth: 'NO EXISTE, ES PRIVADO O NO SE DEJA INCRUSTAR', 100: 'NO EXISTE O ES PRIVADO', 101: 'YOUTUBE NO DEJA INCRUSTARLO', 150: 'YOUTUBE NO DEJA INCRUSTARLO', 153: 'YOUTUBE NO RECIBIÓ LA DIRECCIÓN DE LA PÁGINA' };
export const motivoBloqueo = (codigo) => MOTIVOS_BLOQUEO[codigo] ?? `ERROR ${codigo ?? ''}`.trim();

// Lugar que ocupará en el dial la canción nueva: toma la frecuencia libre más baja; si el casete se reparte, queda al final.
export const lugarEnDial = (casete, plan) => (plan.reparte ? casete.canciones.length + 1 : casete.canciones.filter((x) => x.freq < plan.freq).length + 1);

export const hora = () => new Date().toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });

// Las que la radio no pudo reproducir en este navegador (los mismos 14 días de la radio).
export function bloqueados() {
  try {
    const guardados = JSON.parse(localStorage.getItem(CLAVE_BLOQUEOS) || '{}');
    const ahora = Date.now();
    return new Set(Object.entries(guardados).filter(([, t]) => ahora - t < VIGENCIA_BLOQUEO_MS).map(([id]) => id));
  } catch { return new Set(); }
}

// ── La lista ───────────────────────────────────────────────────────────────

// Con token se lee la versión del repo; si GitHub lo rechaza se borra. Sin token o sin conexión, la publicada.
export async function cargarInicial() {
  let token = GH.leerToken(), datos = null, avisoToken = '', aviso = '';
  if (token) {
    try { datos = (await GH.leer(token)).datos; }
    catch (err) {
      if ([401, 403, 404].includes(err.estado)) { GH.borrarToken(); token = ''; avisoToken = `${err.message} Pega un token nuevo.`; }
      else aviso = `No pude leer de GitHub (${err.message}). Muestro la lista publicada.`;
    }
  }
  if (!datos) {
    const r = await fetch('songs.json', { cache: 'no-store' });
    if (!r.ok) throw new Error(`songs.json respondió ${r.status}`);
    datos = await r.json();
  }
  return { token, datos, avisoToken, aviso };
}

// Comprueba el token contra el repo y, si sirve, lo guarda. Devuelve la lista; lanza si GitHub lo rechaza.
export async function conectarToken(token) {
  const r = await GH.leer(token);
  GH.guardarToken(token);
  return r.datos;
}

// Un cambio es { transformar(datos), mensaje }: se aplica a la lista fresca de GitHub y hace el commit.
export async function guardar(token, cambio) {
  try {
    return { ok: true, datos: (await GH.subir(token, cambio.transformar, cambio.mensaje, L.serializar)).datos };
  } catch (err) {
    if (err instanceof GH.ErrorGitHub && err.estado === 401) {
      GH.borrarToken();
      return { ok: false, sinToken: true, mensaje: `${err.message} Pega un token nuevo.` };
    }
    return { ok: false, mensaje: `No se guardó: ${err.message}` };
  }
}

export const cambioAgregar = (p, corto, grupo) => ({
  transformar: (d) => L.agregar(d, { id: p.id, grupo, titulo: p.titulo || corto, corto, canal: p.canal, duracion: p.duracion, envivo: p.envivo }),
  mensaje: `Agregar «${corto}» a ${grupo}`,
});
export const cambioBorrar = (x) => ({ transformar: (d) => L.borrar(d, x.id), mensaje: `Borrar «${x.corto}» de ${x.grupo}` });
export const cambioMover = (x, destino) => ({ transformar: (d) => L.mover(d, x.id, destino), mensaje: `Mover «${x.corto}» a ${destino}` });

export const esUltima = (datos, grupo) => L.casetesDe(datos).find((c) => c.nombre === grupo)?.canciones.length === 1;

export function textoBorrada(x, unica) {
  const notas = [`Borrada: ${x.corto}`];
  if (unica) notas.push('era la última: el casete se quitó');
  if (L.LOCALES.has(x.id)) notas.push(`audios/${x.id}.opus y escenas/${x.id}.mp4 siguen en el repo`);
  return `${notas.join(' · ')}.`;
}

// ── La prueba del enlace ───────────────────────────────────────────────────
// Un iframe de youtube-nocookie sin sonido, con el mismo protocolo postMessage de la radio:
// de ahí salen título, canal y duración, y se comprueba que YouTube lo deja incrustar.
// `probar` devuelve el estado inmediato; el resultado final llega a `alResolver`.
export function crearProbador({ contenedor, alResolver }) {
  let sonda = null;
  let contador = 0;

  function detener() {
    if (!sonda) return;
    clearInterval(sonda.saludo); clearTimeout(sonda.limite); clearTimeout(sonda.espera);
    sonda.iframe.remove();
    sonda = null;
  }

  const enviar = (mensaje) => {
    try { sonda?.iframe.contentWindow?.postMessage(JSON.stringify(mensaje), ORIGEN_YT); } catch { /* el iframe aún no existe */ }
  };

  function resolver(prueba) { detener(); alResolver(prueba); }

  function probar(datos, id) {
    detener();
    const previa = L.buscar(datos, id);
    if (previa) return { fase: 'repetida', id, existente: previa };
    if (location.protocol === 'file:') return { fase: 'http', id };

    const mia = ++contador;
    const f = document.createElement('iframe');
    f.title = 'Prueba del enlace';
    f.tabIndex = -1;
    f.allow = 'autoplay; encrypted-media';
    f.referrerPolicy = 'strict-origin-when-cross-origin';
    sonda = { token: mia, id, iframe: f, conectado: false, reprodujo: false, titulo: '', canal: '', duracion: 0, saludo: null, limite: null, espera: null };
    f.addEventListener('load', () => {
      if (!sonda || sonda.token !== mia) return;
      let intentos = 0;
      sonda.saludo = setInterval(() => {
        if (!sonda || sonda.token !== mia || sonda.conectado || ++intentos > 60) { clearInterval(sonda?.saludo); return; }
        enviar({ event: 'listening', id: mia, channel: 'widget' });
      }, 250);
    });
    const parametros = new URLSearchParams({
      autoplay: '1', mute: '1', controls: '0', disablekb: '1', fs: '0', iv_load_policy: '3', rel: '0',
      modestbranding: '1', playsinline: '1', enablejsapi: '1', cc_load_policy: '0', origin: location.origin,
    });
    f.src = `${ORIGEN_YT}/embed/${id}?${parametros}`;
    contenedor.replaceChildren(f);
    sonda.limite = setTimeout(() => { if (sonda?.token === mia) resolver({ fase: 'sinrespuesta', id }); }, ESPERA_SONDA_MS);
    return { fase: 'probando', id };
  }

  // El video ya sonó (en silencio) y tenemos título: se cierra la prueba. Sin duración después de unos segundos = en vivo.
  function evaluar(forzar = false) {
    if (!sonda?.reprodujo) return;
    if (!(forzar || (sonda.titulo && sonda.duracion > 0))) return;
    const envivo = !(sonda.duracion > 0);
    resolver({ fase: 'ok', id: sonda.id, titulo: sonda.titulo, canal: sonda.canal, duracion: envivo ? null : Math.round(sonda.duracion), envivo });
  }

  function sono() {
    if (!sonda || sonda.reprodujo) return;
    sonda.reprodujo = true;
    const mia = sonda.token;
    sonda.espera = setTimeout(() => { if (sonda?.token === mia) evaluar(true); }, ESPERA_DURACION_MS);
    evaluar();
  }

  addEventListener('message', (ev) => {
    if (!sonda || ev.origin !== ORIGEN_YT || ev.source !== sonda.iframe.contentWindow) return;
    let d; try { d = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data; } catch { return; }
    if (!d || d.id !== sonda.token) return;
    if (!sonda.conectado) {
      sonda.conectado = true; clearInterval(sonda.saludo);
      enviar({ event: 'command', func: 'mute', args: '', id: sonda.token, channel: 'widget' });
    }
    if (d.event === 'onError') return resolver({ fase: 'bloqueado', id: sonda.id, codigo: d.info });
    if (d.event === 'onStateChange') { if (d.info === 1) sono(); return; }
    if (d.event === 'infoDelivery' || d.event === 'initialDelivery') {
      const info = d.info || {};
      const v = info.videoData;
      if (v && (!v.video_id || v.video_id === sonda.id)) {
        if (v.errorCode) return resolver({ fase: 'bloqueado', id: sonda.id, codigo: v.errorCode });
        if (v.title) sonda.titulo = v.title;
        if (v.author) sonda.canal = v.author;
      }
      if (typeof info.duration === 'number' && info.duration > 0) sonda.duracion = info.duration;
      if (info.playerState === 1) sono();
      evaluar();
    }
  });

  return { probar, detener };
}
