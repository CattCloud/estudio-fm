// Estudio FM · grabadora (admin.html)
// Agrega, mueve y borra canciones y crea casetes. Cada acción es un commit de songs.json en el repo (js/github.js).
// La pletina A prueba el enlace en un iframe de youtube-nocookie, sin sonido, con el mismo protocolo postMessage de la radio:
// de ahí salen título, canal y duración, y se comprueba que YouTube lo deja incrustar.

import { casete, papelDe } from './casete.js?v=1';
import * as L from './lista.js?v=1';
import * as GH from './github.js?v=1';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ORIGEN_YT = 'https://www.youtube-nocookie.com';
const ESPERA_SONDA_MS = 15000;      // sin respuesta del reproductor
const ESPERA_DURACION_MS = 3000;    // después de empezar a sonar: si no llega duración, es una transmisión en vivo
const CLAVE_BLOQUEOS = 'estudiofm.bloqueados';
const VIGENCIA_BLOQUEO_MS = 14 * 24 * 3600 * 1000;

const s = {
  token: GH.leerToken(),
  datos: null,
  destino: null,          // nombre del casete en la pletina B
  pendiente: null,        // casete nuevo que aún no tiene canciones: no existe en el repo hasta grabar la primera
  creando: false,         // el lomo "+ casete nuevo" está abierto como campo de nombre
  nombreCasete: '',
  prueba: { fase: 'vacio' },
  guardando: false,
  ultimaId: null,         // la última canción grabada: su fila sale marcada en rojo
  borrando: null,         // id con la confirmación "¿borrar?" abierta
  moviendo: null,         // id con la tira "mover a" abierta
  foco: null,             // selector a enfocar después de pintar
  linea: { texto: '', tipo: '' },
  avisoToken: '',
};

// ── Consultas ──────────────────────────────────────────────────────────────

const casetes = () => {
  const lista = L.casetesDe(s.datos).map((c) => ({ ...c, papel: papelDe(c.nombre) }));
  if (s.pendiente) lista.push({ nombre: s.pendiente, canciones: [], papel: papelDe(s.pendiente), pendiente: true });
  return lista;
};
const casetePuesto = () => casetes().find((c) => c.nombre === s.destino) ?? null;
const duracionTexto = (c) => (c.envivo ? 'EN VIVO' : L.formato(c.duracion));
const recorta = (t, max) => (t.length > max ? `${t.slice(0, max - 1)}…` : t);

function normalizarDestino() {
  const lista = casetes();
  if (!lista.some((c) => c.nombre === s.destino)) s.destino = lista[0]?.nombre ?? null;
}

// Las que la radio no pudo reproducir en este navegador (los mismos 14 días de la radio).
function bloqueados() {
  try {
    const guardados = JSON.parse(localStorage.getItem(CLAVE_BLOQUEOS) || '{}');
    const ahora = Date.now();
    return new Set(Object.entries(guardados).filter(([, t]) => ahora - t < VIGENCIA_BLOQUEO_MS).map(([id]) => id));
  } catch { return new Set(); }
}

// ── Pintar ─────────────────────────────────────────────────────────────────

function pintarTodo() {
  pintarEstante();
  pintarPletinaB();
  pintarCaratula();
  pintarPanel();
  document.body.classList.toggle('guardando', s.guardando);
  if (s.foco) { const x = document.querySelector(s.foco); s.foco = null; x?.focus(); }
}

function pintarEstante() {
  const lista = casetes();
  const caja = $('lomos');
  const scroll = caja.scrollTop;
  $('n-casetes').textContent = String(lista.length);
  caja.classList.toggle('apretado', lista.length > 9);   // con más de 9 casetes los lomos bajan de 62 a 48 px
  caja.innerHTML = lista.map((c) => `
    <button type="button" class="lomo" data-casete="${esc(c.nombre)}" aria-pressed="${c.nombre === s.destino}" style="background-color:${c.papel}">
      <b>${esc(c.nombre)}</b>${c.pendiente ? '<span class="pend">SIN GRABAR</span>' : `<span>${c.canciones.length} EST.</span>`}
    </button>`).join('');
  caja.scrollTop = scroll;
  const sel = caja.querySelector('[aria-pressed="true"]');   // el destino siempre queda a la vista (scroll propio: scrollIntoView movería la escena)
  if (sel) {
    const arriba = sel.offsetTop - 16, abajo = sel.offsetTop + sel.offsetHeight + 16;
    if (arriba < caja.scrollTop) caja.scrollTop = arriba;
    else if (abajo > caja.scrollTop + caja.clientHeight) caja.scrollTop = abajo - caja.clientHeight;
  }

  const zona = $('nuevo');
  if (!s.token) { zona.innerHTML = ''; return; }
  if (s.creando) {
    zona.innerHTML = `
      <form class="lomo-form" id="form-casete" novalidate>
        <label for="nombre-casete">NOMBRE DEL CASETE</label>
        <input id="nombre-casete" maxlength="${L.MAX_NOMBRE_CASETE}" autocomplete="off" spellcheck="false" value="${esc(s.nombreCasete)}">
        <p class="error" id="err-casete" role="alert"></p>
        <div class="t2"><button type="submit" class="tecla">CREAR</button><button type="button" class="tecla" data-accion="cancelar-casete">CANCELAR</button></div>
      </form>`;
  } else {
    zona.innerHTML = '<button type="button" class="lomo-nuevo" data-accion="abrir-casete"><svg aria-hidden="true"><use href="#i-mas"/></svg>Casete nuevo</button>';
  }
}

function pintarPletinaB() {
  const c = casetePuesto();
  $('destino').innerHTML = c ? casete(c, .35) : '';
}

function pintarCaratula() {
  const c = casetePuesto();
  const lista = $('pistas');
  $('btn-desconectar').hidden = !s.token;
  const err = $('error-car');
  err.hidden = !(s.linea.tipo === 'error' && s.linea.donde === 'caratula' && s.token);
  err.textContent = err.hidden ? '' : s.linea.texto;
  $('pie-repo').textContent = s.token ? 'CATTCLOUD/ESTUDIO-FM · CONECTADO' : 'SOLO LECTURA · SIN TOKEN';
  if (!c) { $('jc-nombre').textContent = ''; $('jc-sub').textContent = ''; lista.innerHTML = ''; return; }
  $('jc-nombre').textContent = c.nombre;
  if (c.pendiente) {
    $('jc-sub').textContent = '0 estaciones · se guarda al grabar la primera';
    lista.innerHTML = '<li class="vacia"><b>CASETE VACÍO</b>Pega un enlace en el panel de grabación.<br>La primera canción queda en 88.1 MHz.</li>';
    return;
  }
  $('jc-sub').textContent = `${c.canciones.length} estaciones · ${c.canciones[0].freq.toFixed(1)}–${c.canciones.at(-1).freq.toFixed(1)} MHz`;
  const sinSenal = bloqueados();
  const otros = casetes().filter((x) => !x.pendiente && x.nombre !== c.nombre);
  lista.innerHTML = c.canciones.map((x) => {
    const falla = sinSenal.has(x.id) && !L.LOCALES.has(x.id);
    const clases = ['fila-g', falla && 'fallida', x.id === s.ultimaId && 'nueva'].filter(Boolean).join(' ');
    const nombre = esc(x.corto);
    let derecha = '<span class="d"></span><span></span>';
    if (s.token && s.borrando === x.id) {
      derecha = `<span class="confirma"><span>¿BORRAR?</span><button type="button" class="mini texto" data-accion="borrar-si" data-id="${esc(x.id)}">SÍ</button><button type="button" class="mini texto" data-accion="borrar-no" data-id="${esc(x.id)}">NO</button></span>`;
    } else if (s.token) {
      derecha = `<span class="d">${duracionTexto(x)}</span>
        <span class="acciones">
          <button type="button" class="mini" data-accion="mover" data-id="${esc(x.id)}" aria-label="Mover ${nombre} a otro casete" title="Mover a otro casete"><svg aria-hidden="true"><use href="#i-mover"/></svg></button>
          <button type="button" class="mini" data-accion="borrar" data-id="${esc(x.id)}" aria-label="Borrar ${nombre}" title="Borrar"><svg aria-hidden="true"><use href="#i-borrar"/></svg></button>
        </span>`;
    } else {
      derecha = `<span class="d">${duracionTexto(x)}</span><span></span>`;
    }
    const tira = s.token && s.moviendo === x.id ? `
      <div class="tira" role="group" aria-label="Mover ${nombre} a">
        <p>MOVER A</p>
        ${otros.length ? otros.map((o) => `<button type="button" data-accion="mover-a" data-id="${esc(x.id)}" data-casete="${esc(o.nombre)}">${esc(o.nombre)} <small>${o.canciones.length}</small></button>`).join('') : '<p>NO HAY OTRO CASETE</p>'}
        <button type="button" data-accion="mover-no" data-id="${esc(x.id)}">CANCELAR</button>
      </div>` : '';
    return `<li data-id="${esc(x.id)}"><div class="${clases}">
      <span class="f">${x.freq.toFixed(1)}</span><span class="t">${nombre}${falla ? '<span class="solo-lectores"> (sin señal en la radio)</span>' : ''}</span>${derecha}
    </div>${tira}</li>`;
  }).join('');
}

const TEXTOS_A = {
  vacio: ['SIN SEÑAL', 'PEGA UN ENLACE'],
  probando: ['PROBANDO', 'CARGANDO EN SILENCIO'],
  ok: ['PRUEBA OK', 'SE DEJA INCRUSTAR · SIN SONIDO'],
  invalido: ['ENLACE NO VÁLIDO', 'PEGA EL LINK DE UN VIDEO DE YOUTUBE'],
  sinrespuesta: ['SIN RESPUESTA', 'REVISA EL ENLACE Y PULSA ENTER PARA REINTENTAR'],
  http: ['ABRE POR HTTP', 'USA GITHUB PAGES O UN SERVIDOR LOCAL'],
};
const MOTIVOS_BLOQUEO = { auth: 'NO EXISTE, ES PRIVADO O NO SE DEJA INCRUSTAR', 100: 'NO EXISTE O ES PRIVADO', 101: 'YOUTUBE NO DEJA INCRUSTARLO', 150: 'YOUTUBE NO DEJA INCRUSTARLO', 153: 'YOUTUBE NO RECIBIÓ LA DIRECCIÓN DE LA PÁGINA' };
const ESTADO_LCD = { vacio: 'ESPERA', probando: 'PROBANDO', ok: 'INCRUSTA', invalido: 'ENLACE?', sinrespuesta: 'SIN RESPUESTA', http: 'SIN HTTP', bloqueado: 'BLOQUEADO', repetida: 'REPETIDA' };

function pintarPanel() {
  const conToken = !!s.token;
  $('panel-grabar').hidden = !conToken;
  $('panel-token').hidden = conToken;
  if (!conToken) {
    const l = $('linea-token');
    l.textContent = s.avisoToken;
    l.className = `linea${s.avisoToken ? ' error' : ''}`;
    l.setAttribute('role', s.avisoToken ? 'alert' : 'status');
    return;
  }

  const c = casetePuesto();
  const p = s.prueba;

  // Pletina A
  const [grande, chica] = p.fase === 'bloqueado' ? ['BLOQUEADO', MOTIVOS_BLOQUEO[p.codigo] ?? `ERROR ${p.codigo ?? ''}`.trim()]
    : p.fase === 'repetida' ? ['YA ESTÁ', `EN ${p.existente.grupo.toUpperCase()} · ${p.existente.freq.toFixed(1)}`]
    : TEXTOS_A[p.fase];
  $('a-grande').textContent = grande;
  $('a-chica').textContent = chica;
  $('pantalla-a').dataset.estado = ['invalido', 'sinrespuesta', 'http', 'bloqueado'].includes(p.fase) ? 'error' : p.fase;

  // Ficha y LCD
  const ficha = p.fase === 'ok' ? p : p.fase === 'repetida' ? p.existente : null;
  $('f-titulo').textContent = ficha ? (ficha.titulo || 'SIN TÍTULO: ESCRÍBELO ABAJO') : '—';
  $('f-titulo').classList.toggle('apagado', !ficha || !ficha.titulo);
  $('f-canal').textContent = ficha?.canal || 'LA PRUEBA SACA TÍTULO, CANAL Y DURACIÓN';
  const n = c ? c.canciones.length : 0;
  const plan = c ? L.planFrecuencia(s.datos, c.nombre) : null;
  $('l-casete').textContent = c ? recorta(c.nombre.toUpperCase(), 14) : '--';
  $('l-pos').textContent = c ? `${String(n + 1).padStart(2, '0')}/${String(n + 1).padStart(2, '0')}` : '--/--';
  $('l-freq').textContent = plan ? plan.freq.toFixed(1) : '--.-';
  $('l-estado').textContent = s.guardando ? 'GUARDANDO' : ESTADO_LCD[p.fase];
  $('l-dur').textContent = ficha ? duracionTexto(ficha) : '-:--';

  // Teclas y mensajes
  $('btn-grabar').disabled = !(p.fase === 'ok' && c && !s.guardando && $('corto').value.trim());
  $('btn-grabar').classList.toggle('hundida', s.guardando);   // la tecla queda enclavada mientras sube el commit
  $('txt-grabar').textContent = s.guardando ? 'GUARDANDO…' : `GRABAR EN ${c ? recorta(c.nombre.toUpperCase(), 16) : '—'}`;
  for (const id of ['enlace', 'corto']) $(id).disabled = s.guardando;
  $('btn-limpiar').disabled = s.guardando;

  const linea = $('linea');
  let { texto, tipo } = s.linea;
  if (tipo === 'error' && s.linea.donde === 'caratula') { texto = ''; tipo = ''; }   // ese error se muestra bajo la carátula, no aquí
  if (!texto && p.fase === 'ok' && plan?.reparte) {
    texto = `El paso baja a ${(plan.paso / 10).toFixed(1)}: las estaciones de ${c.nombre} se reparten de nuevo.`;
    tipo = 'aviso';
  }
  linea.textContent = texto;
  linea.className = `linea${tipo ? ` ${tipo}` : ''}`;
  linea.setAttribute('role', tipo === 'error' ? 'alert' : 'status');
}

const decir = (t) => { $('estado-sr').textContent = t; };

// ── Escala de la escena (igual que la radio) ───────────────────────────────

function ajustarEscala() {
  const e = $('escena');
  const k = Math.min(innerWidth / 1920, innerHeight / 1050);
  e.style.setProperty('--escala', k.toFixed(4));
  e.style.setProperty('--ancho', `${Math.max(1920, innerWidth / k).toFixed(1)}px`);
}

// ── Pletina A: la prueba del enlace ────────────────────────────────────────

let sonda = null;
let contadorSonda = 0;

function detenerSonda() {
  if (!sonda) return;
  clearInterval(sonda.saludo); clearTimeout(sonda.limite); clearTimeout(sonda.espera);
  sonda.iframe.remove();
  sonda = null;
}

function enviarASonda(mensaje) {
  try { sonda?.iframe.contentWindow?.postMessage(JSON.stringify(mensaje), ORIGEN_YT); } catch { /* el iframe aún no existe */ }
}

function probar(id) {
  detenerSonda();
  const previa = L.buscar(s.datos, id);
  if (previa) { s.prueba = { fase: 'repetida', id, existente: previa }; pintarPanel(); decir(`Ya está en ${previa.grupo}.`); return; }
  if (location.protocol === 'file:') { s.prueba = { fase: 'http', id }; pintarPanel(); return; }

  const mia = ++contadorSonda;
  s.prueba = { fase: 'probando', id };
  pintarPanel();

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
      enviarASonda({ event: 'listening', id: mia, channel: 'widget' });
    }, 250);
  });
  const parametros = new URLSearchParams({
    autoplay: '1', mute: '1', controls: '0', disablekb: '1', fs: '0', iv_load_policy: '3', rel: '0',
    modestbranding: '1', playsinline: '1', enablejsapi: '1', cc_load_policy: '0', origin: location.origin,
  });
  f.src = `${ORIGEN_YT}/embed/${id}?${parametros}`;
  $('sonda').replaceChildren(f);
  sonda.limite = setTimeout(() => { if (sonda?.token === mia) cerrarPrueba({ fase: 'sinrespuesta', id }); }, ESPERA_SONDA_MS);
}

function cerrarPrueba(prueba) {
  detenerSonda();
  s.prueba = prueba;
  if (prueba.fase === 'ok') {
    $('corto').value = L.cortoDe(prueba.titulo);
    decir(`Prueba correcta: ${prueba.titulo}.`);
    pintarPanel();
    $('corto').focus(); $('corto').select();
  } else {
    $('corto').value = '';
    decir($('a-grande').textContent);
    pintarPanel();
  }
}

// El video ya sonó (en silencio) y tenemos título: se cierra la prueba. Sin duración después de unos segundos = en vivo.
function evaluarSonda(forzar = false) {
  if (!sonda?.reprodujo) return;
  if (!(forzar || (sonda.titulo && sonda.duracion > 0))) return;
  const envivo = !(sonda.duracion > 0);
  cerrarPrueba({ fase: 'ok', id: sonda.id, titulo: sonda.titulo, canal: sonda.canal, duracion: envivo ? null : Math.round(sonda.duracion), envivo });
}

function sonoLaSonda() {
  if (!sonda || sonda.reprodujo) return;
  sonda.reprodujo = true;
  const mia = sonda.token;
  sonda.espera = setTimeout(() => { if (sonda?.token === mia) evaluarSonda(true); }, ESPERA_DURACION_MS);
  evaluarSonda();
}

addEventListener('message', (ev) => {
  if (!sonda || ev.origin !== ORIGEN_YT || ev.source !== sonda.iframe.contentWindow) return;
  let d; try { d = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data; } catch { return; }
  if (!d || d.id !== sonda.token) return;
  if (!sonda.conectado) {
    sonda.conectado = true; clearInterval(sonda.saludo);
    enviarASonda({ event: 'command', func: 'mute', args: '', id: sonda.token, channel: 'widget' });
  }
  if (d.event === 'onError') return cerrarPrueba({ fase: 'bloqueado', id: sonda.id, codigo: d.info });
  if (d.event === 'onStateChange') { if (d.info === 1) sonoLaSonda(); return; }
  if (d.event === 'infoDelivery' || d.event === 'initialDelivery') {
    const info = d.info || {};
    const v = info.videoData;
    if (v && (!v.video_id || v.video_id === sonda.id)) {
      if (v.errorCode) return cerrarPrueba({ fase: 'bloqueado', id: sonda.id, codigo: v.errorCode });
      if (v.title) sonda.titulo = v.title;
      if (v.author) sonda.canal = v.author;
    }
    if (typeof info.duration === 'number' && info.duration > 0) sonda.duracion = info.duration;
    if (info.playerState === 1) sonoLaSonda();
    evaluarSonda();
  }
});

// ── Entrada del enlace ─────────────────────────────────────────────────────

let pausaEnlace = 0;
function alEnlace(forzar = false) {
  clearTimeout(pausaEnlace);
  const texto = $('enlace').value.trim();
  if (!texto) return limpiar(false);
  const id = L.idDeVideo(texto);
  if (!id) { detenerSonda(); s.prueba = { fase: 'invalido' }; $('corto').value = ''; pintarPanel(); return; }
  if (!forzar && s.prueba.id === id && ['ok', 'probando', 'repetida'].includes(s.prueba.fase)) return;
  $('corto').value = '';
  probar(id);
}

function limpiar(borrarCampo = true) {
  detenerSonda();
  s.prueba = { fase: 'vacio' };
  if (borrarCampo) $('enlace').value = '';
  $('corto').value = '';
  s.linea = { texto: '', tipo: '' };
  pintarPanel();
}

// ── Cambios en el repo ─────────────────────────────────────────────────────

// Aplica `transformar` a la lista fresca de GitHub y hace el commit. Devuelve true si quedó guardado.
// `donde` dice dónde se muestra un error: 'panel' (la grabación) o 'caratula' (borrar y mover), junto a la acción que falló.
async function aplicar(transformar, mensaje, donde = 'panel') {
  if (s.guardando) return false;
  s.guardando = true;
  s.linea = { texto: 'Guardando en GitHub…', tipo: '' };
  pintarTodo();
  try {
    const r = await GH.subir(s.token, transformar, mensaje, L.serializar);
    s.datos = r.datos;
    return true;
  } catch (err) {
    if (err instanceof GH.ErrorGitHub && err.estado === 401) {
      GH.borrarToken(); s.token = ''; s.avisoToken = `${err.message} Pega un token nuevo.`;
    } else {
      s.linea = { texto: `No se guardó: ${err.message}`, tipo: 'error', donde };
    }
    return false;
  } finally {
    s.guardando = false;
  }
}

const hora = () => new Date().toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });

async function grabar() {
  const p = s.prueba;
  const corto = $('corto').value.trim();
  const grupo = s.destino;
  if (p.fase !== 'ok' || !corto || !grupo || s.guardando) return;
  const ok = await aplicar(
    (d) => L.agregar(d, { id: p.id, grupo, titulo: p.titulo || corto, corto, canal: p.canal, duracion: p.duracion, envivo: p.envivo }),
    `Agregar «${corto}» a ${grupo}`, 'panel',
  );
  if (ok) {
    s.pendiente = null; s.ultimaId = p.id; s.destino = grupo;
    s.prueba = { fase: 'vacio' }; $('enlace').value = ''; $('corto').value = '';
    s.linea = { texto: `Grabada en ${grupo} a las ${hora()} · la radio la muestra en 1–2 min`, tipo: 'ok' };
    decir(`Grabada en ${grupo}.`);
    s.foco = '#enlace';
  } else decir(s.linea.texto);
  pintarTodo();
}

async function borrar(id) {
  const x = L.buscar(s.datos, id);
  if (!x) return;
  const unica = L.casetesDe(s.datos).find((c) => c.nombre === x.grupo)?.canciones.length === 1;
  const ok = await aplicar((d) => L.borrar(d, id), `Borrar «${x.corto}» de ${x.grupo}`, 'caratula');
  s.borrando = null;
  if (ok) {
    s.ultimaId = null;
    normalizarDestino();
    const notas = [`Borrada: ${x.corto}`];
    if (unica) notas.push('era la última: el casete se quitó');
    if (L.LOCALES.has(id)) notas.push(`audios/${id}.opus y escenas/${id}.mp4 siguen en el repo`);
    s.linea = { texto: `${notas.join(' · ')}.`, tipo: 'ok' };
    decir(`Borrada ${x.corto}.`);
    s.foco = '#lomos .lomo[aria-pressed="true"]';
  } else decir(s.linea.texto);
  pintarTodo();
}

async function mover(id, destino) {
  const x = L.buscar(s.datos, id);
  if (!x) return;
  const unica = L.casetesDe(s.datos).find((c) => c.nombre === x.grupo)?.canciones.length === 1;
  const ok = await aplicar((d) => L.mover(d, id, destino), `Mover «${x.corto}» a ${destino}`, 'caratula');
  s.moviendo = null;
  if (ok) {
    s.ultimaId = null;
    normalizarDestino();
    const nueva = L.buscar(s.datos, id);
    s.linea = { texto: `Movida a ${destino} (${nueva.freq.toFixed(1)} MHz)${unica ? ' · era la última: el casete se quitó' : ''}.`, tipo: 'ok' };
    decir(`Movida a ${destino}.`);
    s.foco = '#lomos .lomo[aria-pressed="true"]';
  } else decir(s.linea.texto);
  pintarTodo();
}

// ── Token ──────────────────────────────────────────────────────────────────

async function conectar() {
  const t = $('token').value.trim();
  const linea = $('linea-token');
  if (!t) { linea.textContent = 'Pega el token.'; linea.className = 'linea error'; return; }
  $('btn-conectar').disabled = true;
  linea.textContent = 'Comprobando con GitHub…'; linea.className = 'linea';
  try {
    const r = await GH.leer(t);
    GH.guardarToken(t);
    s.token = t; s.datos = r.datos; s.avisoToken = '';
    s.linea = { texto: 'Conectada con GitHub.', tipo: 'ok' };
    $('token').value = '';
    normalizarDestino();
    pintarTodo();
    $('enlace').focus();
  } catch (err) {
    linea.textContent = err.message; linea.className = 'linea error'; linea.setAttribute('role', 'alert');
  } finally {
    $('btn-conectar').disabled = false;
  }
}

async function desconectar() {
  GH.borrarToken();
  s.token = ''; s.avisoToken = ''; s.creando = false; s.pendiente = null; s.borrando = s.moviendo = null;
  limpiar(true);
  try { s.datos = await (await fetch('songs.json', { cache: 'no-store' })).json(); } catch { /* se queda con la que tenía */ }
  normalizarDestino();
  pintarTodo();
}

// ── Eventos ────────────────────────────────────────────────────────────────

document.addEventListener('click', (ev) => {
  const b = ev.target.closest('button[data-accion], .lomo');
  if (!b || s.guardando) return;
  const id = b.dataset.id;
  const fila = (acc) => `li[data-id="${CSS.escape(id ?? '')}"] [data-accion="${acc}"]`;
  switch (b.dataset.accion) {
    case undefined: // un lomo: elige el casete destino
      s.destino = b.dataset.casete; s.ultimaId = null; s.borrando = s.moviendo = null;
      s.linea = { texto: '', tipo: '' };
      s.foco = `#lomos .lomo[aria-pressed="true"]`;
      break;
    case 'abrir-casete': s.creando = true; s.nombreCasete = ''; s.foco = '#nombre-casete'; break;
    case 'cancelar-casete': s.creando = false; s.foco = '[data-accion="abrir-casete"]'; break;
    case 'mover': s.moviendo = id; s.borrando = null; s.foco = '.tira button'; break;
    case 'mover-no': s.moviendo = null; s.foco = fila('mover'); break;
    case 'mover-a': mover(id, b.dataset.casete); return;
    case 'borrar': s.borrando = id; s.moviendo = null; s.foco = fila('borrar-no'); break;
    case 'borrar-no': s.borrando = null; s.foco = fila('borrar'); break;
    case 'borrar-si': borrar(id); return;
    default: return;
  }
  pintarTodo();
});

document.addEventListener('input', (ev) => {
  if (ev.target.id === 'nombre-casete') s.nombreCasete = ev.target.value;
});

document.addEventListener('submit', (ev) => {
  if (ev.target.id !== 'form-casete') return;
  ev.preventDefault();
  const nombre = $('nombre-casete').value.trim();
  const error = nombre.toLowerCase() === s.pendiente?.toLowerCase() ? null : L.errorDeNombre(s.datos, nombre);
  if (error) { $('err-casete').textContent = error; $('nombre-casete').focus(); return; }
  s.pendiente = nombre; s.destino = nombre; s.creando = false; s.ultimaId = null;
  s.linea = { texto: '', tipo: '' };
  s.foco = '#enlace';
  pintarTodo();
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && s.creando) { s.creando = false; s.foco = '[data-accion="abrir-casete"]'; pintarTodo(); }
  else if (ev.key === 'Escape' && (s.borrando || s.moviendo)) { s.borrando = s.moviendo = null; pintarTodo(); }
});

$('enlace').addEventListener('input', () => { s.linea = { texto: '', tipo: '' }; clearTimeout(pausaEnlace); pausaEnlace = setTimeout(alEnlace, 300); });
$('enlace').addEventListener('paste', () => setTimeout(alEnlace, 0));
$('enlace').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); alEnlace(true); } });
$('corto').addEventListener('input', () => { $('btn-grabar').disabled = !(s.prueba.fase === 'ok' && casetePuesto() && !s.guardando && $('corto').value.trim()); });
$('corto').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); grabar(); } });
$('btn-grabar').addEventListener('click', grabar);
$('btn-limpiar').addEventListener('click', () => { limpiar(true); $('enlace').focus(); });
$('btn-conectar').addEventListener('click', conectar);
$('token').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); conectar(); } });
$('btn-desconectar').addEventListener('click', desconectar);

// ── Arranque ───────────────────────────────────────────────────────────────

async function iniciar() {
  ajustarEscala();
  addEventListener('resize', ajustarEscala);
  try {
    if (s.token) {
      try {
        s.datos = (await GH.leer(s.token)).datos;
      } catch (err) {
        if ([401, 403, 404].includes(err.estado)) { GH.borrarToken(); s.token = ''; s.avisoToken = `${err.message} Pega un token nuevo.`; }
        else s.linea = { texto: `No pude leer de GitHub (${err.message}). Muestro la lista publicada.`, tipo: 'error' };
      }
    }
    if (!s.datos) {
      const r = await fetch('songs.json', { cache: 'no-store' });
      if (!r.ok) throw new Error(`songs.json respondió ${r.status}`);
      s.datos = await r.json();
    }
  } catch (err) {
    $('jc-nombre').textContent = 'No pude cargar la lista';
    $('jc-sub').textContent = location.protocol === 'file:' ? 'Abre la página con un servidor local' : String(err.message);
    return;
  }
  let previo = null; try { previo = localStorage.getItem('estudiofm.casete'); } catch { /* sin almacenamiento */ }
  const lista = casetes();
  s.destino = lista.find((c) => c.nombre === previo)?.nombre ?? lista[0]?.nombre ?? null;   // el casete que tenías puesto en la radio
  pintarTodo();
}

iniciar();
