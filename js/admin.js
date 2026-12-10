// Estudio FM · grabadora (admin.html)
// Agrega, mueve y borra canciones y crea casetes. Cada acción es un commit de songs.json en el repo.
// La lectura, los cambios y la prueba del enlace viven en grabadora.js, que comparte con la grabadora del celular.

import { casete, papelDe } from './casete.js?v=1';
import * as L from './lista.js?v=1';
import * as GH from './github.js?v=1';
import * as G from './grabadora.js?v=1';
import { qrcode } from './qrcode.js?v=1';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const URL_MOVIL = 'https://cattcloud.github.io/estudio-fm/admin-movil.html';
const VIGENCIA_QR_MS = 60000;       // el QR lleva el token: no se queda en pantalla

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
  $('btn-celular').hidden = !s.token;
  const err = $('error-car');
  err.hidden = !(s.linea.tipo === 'error' && s.linea.donde === 'caratula' && s.token);
  err.textContent = err.hidden ? '' : s.linea.texto;
  $('pie-repo').textContent = s.token ? 'ESTUDIO-FM · CONECTADO' : 'SOLO LECTURA · SIN TOKEN';
  if (!c) { $('jc-nombre').textContent = ''; $('jc-sub').textContent = ''; lista.innerHTML = ''; return; }
  $('jc-nombre').textContent = c.nombre;
  if (c.pendiente) {
    $('jc-sub').textContent = '0 estaciones · se guarda al grabar la primera';
    lista.innerHTML = '<li class="vacia"><b>CASETE VACÍO</b>Pega un enlace en el panel de grabación.<br>La primera canción queda en 88.1 MHz.</li>';
    return;
  }
  $('jc-sub').textContent = `${c.canciones.length} estaciones · ${c.canciones[0].freq.toFixed(1)}–${c.canciones.at(-1).freq.toFixed(1)} MHz`;
  const sinSenal = G.bloqueados();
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
  const [grande, chica] = p.fase === 'bloqueado' ? ['BLOQUEADO', G.motivoBloqueo(p.codigo)]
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
  $('l-pos').textContent = c ? `${String(G.lugarEnDial(c, plan)).padStart(2, '0')}/${String(n + 1).padStart(2, '0')}` : '--/--';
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

const probador = G.crearProbador({ contenedor: $('sonda'), alResolver: cerrarPrueba });

function probar(id) {
  s.prueba = probador.probar(s.datos, id);
  pintarPanel();
  if (s.prueba.fase === 'repetida') decir(`Ya está en ${s.prueba.existente.grupo}.`);
}

function cerrarPrueba(prueba) {
  s.prueba = prueba;
  if (prueba.fase === 'ok') {
    $('corto').value = L.cortoDe(prueba.titulo);
    decir(`Prueba correcta: ${prueba.titulo}.`);
    pintarPanel();
    $('corto').focus(); $('corto').select();
  } else {
    $('corto').value = '';
    pintarPanel();
    decir($('a-grande').textContent);
  }
}

// ── Entrada del enlace ─────────────────────────────────────────────────────

let pausaEnlace = 0;
function alEnlace(forzar = false) {
  clearTimeout(pausaEnlace);
  const texto = $('enlace').value.trim();
  if (!texto) return limpiar(false);
  const id = L.idDeVideo(texto);
  if (!id) { probador.detener(); s.prueba = { fase: 'invalido' }; $('corto').value = ''; pintarPanel(); return; }
  if (!forzar && s.prueba.id === id && ['ok', 'probando', 'repetida'].includes(s.prueba.fase)) return;
  $('corto').value = '';
  probar(id);
}

function limpiar(borrarCampo = true) {
  probador.detener();
  s.prueba = { fase: 'vacio' };
  if (borrarCampo) $('enlace').value = '';
  $('corto').value = '';
  s.linea = { texto: '', tipo: '' };
  pintarPanel();
}

// ── Cambios en el repo ─────────────────────────────────────────────────────

// `donde` dice dónde se muestra un error: 'panel' (la grabación) o 'caratula' (borrar y mover), junto a la acción que falló.
async function aplicar(cambio, donde = 'panel') {
  if (s.guardando) return false;
  s.guardando = true;
  s.linea = { texto: 'Guardando en GitHub…', tipo: '' };
  pintarTodo();
  const r = await G.guardar(s.token, cambio);
  s.guardando = false;
  if (r.ok) { s.datos = r.datos; return true; }
  if (r.sinToken) { s.token = ''; s.avisoToken = r.mensaje; }
  else s.linea = { texto: r.mensaje, tipo: 'error', donde };
  return false;
}

async function grabar() {
  const p = s.prueba;
  const corto = $('corto').value.trim();
  const grupo = s.destino;
  if (p.fase !== 'ok' || !corto || !grupo || s.guardando) return;
  const ok = await aplicar(G.cambioAgregar(p, corto, grupo), 'panel');
  if (ok) {
    s.pendiente = null; s.ultimaId = p.id; s.destino = grupo;
    s.prueba = { fase: 'vacio' }; $('enlace').value = ''; $('corto').value = '';
    s.linea = { texto: `Grabada en ${grupo} a las ${G.hora()} · la radio la muestra en 1–2 min`, tipo: 'ok' };
    decir(`Grabada en ${grupo}.`);
    s.foco = '#enlace';
  } else decir(s.linea.texto);
  pintarTodo();
}

async function borrar(id) {
  const x = L.buscar(s.datos, id);
  if (!x) return;
  const unica = G.esUltima(s.datos, x.grupo);
  const ok = await aplicar(G.cambioBorrar(x), 'caratula');
  s.borrando = null;
  if (ok) {
    s.ultimaId = null;
    normalizarDestino();
    s.linea = { texto: G.textoBorrada(x, unica), tipo: 'ok' };
    decir(`Borrada ${x.corto}.`);
    s.foco = '#lomos .lomo[aria-pressed="true"]';
  } else decir(s.linea.texto);
  pintarTodo();
}

async function mover(id, destino) {
  const x = L.buscar(s.datos, id);
  if (!x) return;
  const unica = G.esUltima(s.datos, x.grupo);
  const ok = await aplicar(G.cambioMover(x, destino), 'caratula');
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
    const datos = await G.conectarToken(t);
    s.token = t; s.datos = datos; s.avisoToken = '';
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

// ── QR para el celular ─────────────────────────────────────────────────────
// El token va en el fragmento (#rec=…), que no viaja a ningún servidor.

let relojQr = 0;
function mostrarQr() {
  const qr = qrcode(0, 'M');
  qr.addData(`${URL_MOVIL}#rec=${encodeURIComponent(s.token)}`);
  qr.make();
  $('qr-dibujo').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true });
  $('qr').showModal();
  clearTimeout(relojQr);
  relojQr = setTimeout(() => $('qr').close(), VIGENCIA_QR_MS);
}
$('qr').addEventListener('close', () => { clearTimeout(relojQr); $('qr-dibujo').replaceChildren(); });
$('btn-celular').addEventListener('click', mostrarQr);
$('qr-cerrar').addEventListener('click', () => $('qr').close());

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
    const r = await G.cargarInicial();
    s.token = r.token; s.datos = r.datos; s.avisoToken = r.avisoToken;
    if (r.aviso) s.linea = { texto: r.aviso, tipo: 'error' };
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
