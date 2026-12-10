// Estudio FM · grabadora del celular (admin-movil.html)
// Una pantalla por paso: pegar el enlace, ponerle nombre y elegir el casete. Mover y borrar salen al
// mantener pulsada una canción. La lectura, los cambios y la prueba viven en grabadora.js, que comparte con la PC.

import { casete, papelDe } from './casete.js?v=1';
import * as L from './lista.js?v=1';
import * as GH from './github.js?v=1';
import * as G from './grabadora.js?v=1';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
const PULSO_MS = 450;     // lo que hay que mantener una fila (algo menos que el menú del propio Firefox)

const s = {
  token: '',
  datos: null,
  paso: 1,
  destino: null,       // casete donde se va a grabar
  enNuevo: false,      // la fila está en "+ casete nuevo"
  pendiente: null,     // casete creado que aún no tiene canciones: no existe en el repo hasta grabar la primera
  prueba: { fase: 'vacio' },
  guardando: false,
  ultimaId: null,      // la última grabada: su fila sale en rojo
  linea: { texto: '', tipo: '' },
};

// ── Consultas ──────────────────────────────────────────────────────────────

const casetes = () => {
  if (!s.datos) return [];
  const lista = L.casetesDe(s.datos).map((c) => ({ ...c, papel: papelDe(c.nombre) }));
  if (s.pendiente) lista.push({ nombre: s.pendiente, canciones: [], papel: papelDe(s.pendiente), pendiente: true });
  return lista;
};
const casetePuesto = () => casetes().find((c) => c.nombre === s.destino) ?? null;
const duracionTexto = (c) => (c.envivo ? 'EN VIVO' : L.formato(c.duracion));
const corto = () => $('corto').value.trim();
const planActual = () => (casetePuesto() ? L.planFrecuencia(s.datos, s.destino) : null);

// Del campo o de la dirección llega el token solo, o el enlace entero del QR (…#rec=token).
function tokenDe(texto) {
  const t = String(texto).trim();
  const m = t.match(/#rec=([^\s#&]+)/);
  try { return m ? decodeURIComponent(m[1]) : t; } catch { return ''; }
}
const dosDigitos = (n) => String(n).padStart(2, '0');

function normalizarDestino() {
  const lista = casetes();
  if (!lista.some((c) => c.nombre === s.destino)) s.destino = lista[0]?.nombre ?? null;
}

const decir = (t) => { $('estado-sr').textContent = t; };
function avisar(texto, tipo = '') { s.linea = { texto, tipo }; pintarLinea(); }

// ── Pintar ─────────────────────────────────────────────────────────────────

function pintar() {
  const conToken = !!s.token;
  $('vista-token').hidden = conToken;
  $('pasos').hidden = !conToken;
  document.querySelectorAll('[data-vista]').forEach((v) => { v.hidden = !conToken || Number(v.dataset.vista) !== s.paso; });
  $('aparato').classList.toggle('guardando', s.guardando);
  if (conToken) {
    document.querySelectorAll('#pasos button').forEach((b) => {
      const n = Number(b.dataset.paso);
      if (n === s.paso) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
      b.disabled = s.guardando || (n === 2 && s.prueba.fase !== 'ok');
    });
    pintarPrueba();
    pintarFrecuencia();
    if (s.paso === 3) { pintarFila(); pintarCaratula(); }
  }
  pintarTeclas();
  pintarLinea();
}

const TEXTOS_A = {
  vacio: ['SIN SEÑAL', 'PEGA UN ENLACE'],
  probando: ['PROBANDO', 'CARGANDO EN SILENCIO'],
  ok: ['PRUEBA OK', 'SE DEJA INCRUSTAR'],
  invalido: ['NO VÁLIDO', 'PEGA EL LINK DE UN VIDEO DE YOUTUBE'],
  sinrespuesta: ['SIN RESPUESTA', 'REVISA EL ENLACE Y PÉGALO OTRA VEZ'],
  http: ['ABRE POR HTTP', 'USA GITHUB PAGES O UN SERVIDOR LOCAL'],
};

function pintarPrueba() {
  const p = s.prueba;
  const [grande, chica] = p.fase === 'bloqueado' ? ['BLOQUEADO', G.motivoBloqueo(p.codigo)]
    : p.fase === 'repetida' ? ['YA ESTÁ', `EN ${p.existente.grupo.toUpperCase()} · ${p.existente.freq.toFixed(1)}`]
    : TEXTOS_A[p.fase];
  $('a-grande').textContent = grande;
  $('a-chica').textContent = chica;
  $('prueba').dataset.estado = ['invalido', 'sinrespuesta', 'http', 'bloqueado'].includes(p.fase) ? 'error' : p.fase;
  const ficha = p.fase === 'ok' ? p : p.fase === 'repetida' ? p.existente : null;
  $('f-titulo').textContent = ficha ? (ficha.titulo || 'SIN TÍTULO: ESCRÍBELO EN EL PASO 2') : '—';
  $('f-canal').textContent = ficha ? [ficha.canal, duracionTexto(ficha)].filter(Boolean).join(' · ') : 'LA PRUEBA SACA TÍTULO, CANAL Y DURACIÓN';
}

// El LCD de los pasos 2 y 3: dónde caería la canción.
function pintarFrecuencia() {
  const c = casetePuesto();
  const plan = planActual();
  const listo = s.prueba.fase === 'ok';
  // Recién grabada: el LCD la muestra a ella hasta que cambies de casete o vayas a agregar otra.
  const grabada = !listo && !s.enNuevo && s.ultimaId ? L.buscar(s.datos, s.ultimaId) : null;
  let pos = '--/--', freq = '--.-';
  if (c && !s.enNuevo) {
    const n = c.canciones.length;
    if (grabada) {
      pos = `${dosDigitos(c.canciones.findIndex((x) => x.id === grabada.id) + 1)}/${dosDigitos(n)}`;
      freq = grabada.freq.toFixed(1);
    } else {
      pos = `${dosDigitos(G.lugarEnDial(c, plan))}/${dosDigitos(n + 1)}`;
      freq = plan.freq.toFixed(1);
    }
  }
  const nombre = s.enNuevo ? 'CASETE NUEVO' : c ? c.nombre.toUpperCase() : '--';
  for (const p of ['n', 'c']) {
    $(`${p}-casete`).textContent = nombre.slice(0, 14);
    $(`${p}-pos`).textContent = pos;
    $(`${p}-freq`).textContent = freq;
  }
  $('n-corto').textContent = corto().toUpperCase() || 'SIN NOMBRE';
  $('n-titulo').textContent = listo ? s.prueba.titulo : '';
  $('c-corto').textContent = grabada ? grabada.corto.toUpperCase() : listo ? corto().toUpperCase() || 'SIN NOMBRE' : 'SIN ENLACE';
  $('c-estado').textContent = s.guardando ? 'GRABANDO' : grabada ? 'GRABADA' : listo ? 'LISTO' : 'ESPERA';
}

function pintarLinea() {
  let { texto, tipo } = s.linea;
  const plan = planActual();
  if (!texto && s.paso === 3 && s.prueba.fase === 'ok' && !s.enNuevo && plan?.reparte) {
    texto = `El paso baja a ${(plan.paso / 10).toFixed(1)}: las estaciones de ${s.destino} se reparten de nuevo.`;
    tipo = 'aviso';
  }
  const l = $('linea');
  if (l.textContent !== texto) l.textContent = texto;
  l.className = `linea${tipo ? ` ${tipo}` : ''}`;
  l.setAttribute('role', tipo === 'error' ? 'alert' : 'status');
}

const ICONO = (id) => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
function tecla(boton, accion, html, apagada = false) {
  boton.hidden = !accion;
  if (!accion) return;
  boton.dataset.accion = accion;
  if (boton.innerHTML !== html) boton.innerHTML = html;
  boton.disabled = apagada || s.guardando;
}

// Las dos teclas del pie cambian con el paso; la de la derecha es siempre la que avanza.
function pintarTeclas() {
  const izq = $('btn-izq'), der = $('btn-der');
  const ok = s.prueba.fase === 'ok';
  if (!s.token) { tecla(izq, null); tecla(der, 'conectar', 'CONECTAR'); }
  else if (s.paso === 1) {
    tecla(izq, 'limpiar', 'LIMPIAR');
    tecla(der, 'a2', `<span>SIGUIENTE</span>${ICONO('i-seguir')}`, !ok);
  } else if (s.paso === 2) {
    tecla(izq, 'a1', `${ICONO('i-volver')}<span>ENLACE</span>`);
    tecla(der, 'a3', `<span>SIGUIENTE</span>${ICONO('i-seguir')}`, !ok || !corto());
  } else if (ok) {
    tecla(izq, 'a2', `${ICONO('i-volver')}<span>NOMBRE</span>`);
    const destino = s.enNuevo ? '' : (s.destino ?? '').toUpperCase();
    tecla(der, 'grabar', `<i aria-hidden="true"></i><span>${s.guardando ? 'GRABANDO…' : destino ? `GRABAR EN ${esc(destino)}` : 'GRABAR'}</span>`, !destino || !corto());
  } else {
    tecla(izq, null);
    tecla(der, 'otra', `<span>${s.ultimaId ? 'AGREGAR OTRA' : 'AGREGAR UNA CANCIÓN'}</span>`);
  }
  $('teclas').classList.toggle('sola', izq.hidden);
  der.classList.toggle('hundida', s.guardando);
}

// ── Fila de casetes ────────────────────────────────────────────────────────

let firmaFila = '';
let focoFila = 0;

function alCentro() {
  const caja = $('carril'), centro = caja.scrollLeft + caja.clientWidth / 2;
  let mejor = 0, distancia = Infinity;
  [...$('fila').children].forEach((x, i) => {
    const d = Math.abs(x.offsetLeft + x.offsetWidth / 2 - centro);
    if (d < distancia) { distancia = d; mejor = i; }
  });
  return mejor;
}
function centrar(i, behavior) {
  const caja = $('carril'), item = $('fila').children[i];
  if (item) caja.scrollTo({ left: item.offsetLeft + item.offsetWidth / 2 - caja.clientWidth / 2, behavior });
}

// La fila se rehace solo cuando cambian los casetes: rehacerla mientras el dedo la desliza la haría saltar.
function pintarFila() {
  const lista = casetes();
  const firma = lista.map((c) => `${c.nombre}:${c.canciones.length}`).join('|');
  const indice = s.enNuevo ? lista.length : Math.max(0, lista.findIndex((c) => c.nombre === s.destino));
  if (firma !== firmaFila) {
    firmaFila = firma;
    $('fila').innerHTML = lista.map((c, i) => `<li class="cas" data-i="${i}">${casete(c, .35)}</li>`).join('')
      + `<li class="cas" data-i="${lista.length}"><button type="button" class="cas-nuevo">${ICONO('i-mas')}CASETE NUEVO</button></li>`;
    centrar(indice, 'instant');
  } else if (alCentro() !== indice) centrar(indice, 'instant');
  focoFila = indice;
  marcarFoco();
}

function marcarFoco() {
  const total = $('fila').children.length;
  [...$('fila').children].forEach((x, i) => x.classList.toggle('foco', i === focoFila));
  $('puntos').innerHTML = Array.from({ length: total }, (_, i) => `<i${i === focoFila ? ' class="on"' : ''}></i>`).join('');
}

function alDeslizar() {
  if (s.guardando || s.paso !== 3 || !$('fila').children.length) return;
  const i = alCentro();
  if (i === focoFila) return;
  focoFila = i;
  const lista = casetes();
  s.enNuevo = i === lista.length;
  if (!s.enNuevo) s.destino = lista[i].nombre;
  s.ultimaId = null;
  s.linea = { texto: '', tipo: '' };
  marcarFoco();
  pintarCaratula();
  pintarFrecuencia();
  pintarTeclas();
  pintarLinea();
}

// ── Carátula ───────────────────────────────────────────────────────────────

function pintarCaratula() {
  soltarPulso();
  const c = s.enNuevo ? null : casetePuesto();
  const lista = $('pistas');
  $('form-casete').hidden = !s.enNuevo;
  lista.hidden = s.enNuevo;
  $('pista-ayuda').hidden = !c || !c.canciones.length;
  $('jcard').style.background = c ? c.papel : '';
  if (!c) {
    $('jc-nombre').textContent = 'Casete nuevo';
    $('jc-sub').textContent = 'SE GUARDA AL GRABAR LA PRIMERA CANCIÓN';
    lista.replaceChildren();
    return;
  }
  $('jc-nombre').textContent = c.nombre;
  if (c.pendiente) {
    $('jc-sub').textContent = 'SIN GRABAR';
    lista.innerHTML = '<li class="vacia">Casete vacío.<br>La primera canción queda en 88.1 MHz.</li>';
    return;
  }
  $('jc-sub').textContent = `${c.canciones.length} ESTACIONES · ${c.canciones[0].freq.toFixed(1)}–${c.canciones.at(-1).freq.toFixed(1)} MHz`;
  const sinSenal = G.bloqueados();
  const scroll = lista.scrollTop;
  lista.innerHTML = c.canciones.map((x) => {
    const falla = sinSenal.has(x.id) && !L.LOCALES.has(x.id);
    const clases = ['pista', falla && 'fallida', x.id === s.ultimaId && 'nueva'].filter(Boolean).join(' ');
    return `<li><button type="button" class="${clases}" data-id="${esc(x.id)}" style="--pulso:${PULSO_MS}ms">
      <span class="f">${x.freq.toFixed(1)}</span><span class="t">${esc(x.corto)}</span><span class="d">${duracionTexto(x)}</span></button></li>`;
  }).join('');
  const nueva = lista.querySelector('.nueva')?.parentElement;
  lista.scrollTop = nueva ? nueva.offsetTop - lista.clientHeight / 2 : scroll;
}

// ── Mantener pulsada una canción ───────────────────────────────────────────

let pulso = null;

function soltarPulso() {
  if (!pulso) return;
  clearTimeout(pulso.reloj);
  pulso.fila.classList.remove('pulsando');
  pulso = null;
}

function completarPulso() {
  if (!pulso) return;
  const id = pulso.fila.dataset.id;
  soltarPulso();
  navigator.vibrate?.(25);
  abrirHoja(id);
}

function enlazarPulso() {
  const lista = $('pistas');
  lista.addEventListener('pointerdown', (ev) => {
    const fila = ev.target.closest('.pista');
    soltarPulso();
    if (!fila || s.guardando || !ev.isPrimary || ev.button !== 0) return;
    fila.classList.add('pulsando');
    pulso = { fila, x: ev.clientX, y: ev.clientY, reloj: setTimeout(completarPulso, PULSO_MS) };
  });
  lista.addEventListener('pointermove', (ev) => { if (pulso && Math.hypot(ev.clientX - pulso.x, ev.clientY - pulso.y) > 10) soltarPulso(); });
  for (const tipo of ['pointerup', 'pointercancel', 'pointerleave']) lista.addEventListener(tipo, soltarPulso);
  lista.addEventListener('scroll', soltarPulso, { passive: true });
  // El menú de "mantener pulsado" del navegador cuenta como pulsación completa.
  lista.addEventListener('contextmenu', (ev) => { ev.preventDefault(); completarPulso(); });
  // Con teclado o lector de pantalla no hay que mantener nada.
  lista.addEventListener('click', (ev) => {
    const fila = ev.target.closest('.pista');
    if (fila && ev.detail === 0) abrirHoja(fila.dataset.id);
  });
}

// ── Hoja de mover y borrar ─────────────────────────────────────────────────

let enHoja = null;   // id de la canción abierta

function vistaHoja(vista) {
  const x = enHoja && L.buscar(s.datos, enHoja);
  if (!x) return;
  const cuerpo = $('hoja-cuerpo');
  $('hoja-titulo').textContent = x.corto;
  $('hoja-sub').textContent = vista === 'mover' ? 'MOVER A OTRO CASETE' : vista === 'borrar' ? `¿BORRARLA DE ${x.grupo.toUpperCase()}?` : `${x.freq.toFixed(1)} MHz · ${x.grupo.toUpperCase()}`;
  if (vista === 'mover') {
    const otros = casetes().filter((c) => !c.pendiente && c.nombre !== x.grupo);
    cuerpo.innerHTML = otros.map((c) => `<button type="button" class="tecla" data-hoja="a" data-casete="${esc(c.nombre)}">${esc(c.nombre)} <small>${c.canciones.length} EST.</small></button>`).join('')
      + '<button type="button" class="tecla centro" data-hoja="menu">VOLVER</button>';
  } else if (vista === 'borrar') {
    cuerpo.innerHTML = '<button type="button" class="tecla centro peligro" data-hoja="si">SÍ, BORRAR</button><button type="button" class="tecla centro" data-hoja="menu">CANCELAR</button>';
  } else {
    cuerpo.innerHTML = '<button type="button" class="tecla centro" data-hoja="mover">MOVER A…</button><button type="button" class="tecla centro peligro" data-hoja="borrar">BORRAR</button><button type="button" class="tecla centro" data-hoja="cerrar">CERRAR</button>';
  }
  cuerpo.querySelector('button')?.focus();
}

function abrirHoja(id) {
  if ($('hoja').open || !L.buscar(s.datos, id)) return;
  enHoja = id;
  history.pushState({ paso: s.paso, hoja: true }, '');   // el botón Atrás cierra la hoja
  $('hoja').showModal();
  vistaHoja('menu');
}

// Desconectar borra el token: recuperarlo exige volver a la PC, así que se confirma.
function abrirDesconexion() {
  if ($('hoja').open) return;
  enHoja = null;
  history.pushState({ paso: s.paso, hoja: true }, '');
  $('hoja-titulo').textContent = '¿Desconectar?';
  $('hoja-sub').textContent = 'PARA VOLVER HAY QUE ESCANEAR EL CÓDIGO EN LA PC';
  $('hoja-cuerpo').innerHTML = '<button type="button" class="tecla centro peligro" data-hoja="desconectar">SÍ, DESCONECTAR</button><button type="button" class="tecla centro" data-hoja="cerrar">CANCELAR</button>';
  $('hoja').showModal();
  $('hoja-cuerpo').lastElementChild.focus();
}

function enlazarHoja() {
  const hoja = $('hoja');
  let enFondo = false;   // soltar el dedo de la fila no cuenta como tocar el fondo
  hoja.addEventListener('pointerdown', (ev) => { enFondo = ev.target === hoja && ev.offsetY < 0; });
  hoja.addEventListener('click', (ev) => {
    if (ev.target === hoja && enFondo) return hoja.close();
    const b = ev.target.closest('[data-hoja]');
    if (!b) return;
    const accion = b.dataset.hoja;
    if (accion === 'cerrar') hoja.close();
    else if (accion === 'a') { const id = enHoja; hoja.close(); mover(id, b.dataset.casete); }
    else if (accion === 'si') { const id = enHoja; hoja.close(); borrar(id); }
    else if (accion === 'desconectar') { addEventListener('popstate', desconectar, { once: true }); hoja.close(); }   // primero sale la hoja del historial
    else vistaHoja(accion);
  });
  hoja.addEventListener('close', () => { if (history.state?.hoja) history.back(); });
}

// ── Pasos ──────────────────────────────────────────────────────────────────
// Cada paso adelante entra al historial, así el botón Atrás del celular regresa un paso.

function mostrarPaso(p) {
  s.paso = p;
  if (s.paso === 2 && s.prueba.fase !== 'ok') s.paso = 1;
  document.activeElement?.blur();
  pintar();
  scrollTo(0, 0);
}

function ir(p) {
  if (p === s.paso || s.guardando) return;
  if (p > s.paso) {
    for (let k = s.paso + 1; k <= p; k++) history.pushState({ paso: k }, '');
    s.linea = { texto: '', tipo: '' };
    mostrarPaso(p);
  } else history.go(p - s.paso);
}

addEventListener('popstate', (ev) => {
  if ($('hoja').open) $('hoja').close();
  const p = ev.state?.paso ?? 1;
  if (p === 2 && s.prueba.fase !== 'ok') return history.back();   // sin prueba no hay paso 2: se salta
  if (p !== s.paso) mostrarPaso(p);
});

// ── Pletina A ──────────────────────────────────────────────────────────────

const probador = G.crearProbador({ contenedor: $('sonda'), alResolver: cerrarPrueba });

function cerrarPrueba(prueba) {
  s.prueba = prueba;
  $('corto').value = prueba.fase === 'ok' ? L.cortoDe(prueba.titulo) : '';
  pintar();
  decir(prueba.fase === 'ok' ? `Prueba correcta: ${prueba.titulo}.` : $('a-grande').textContent);
}

let pausaEnlace = 0;
function alEnlace(forzar = false) {
  clearTimeout(pausaEnlace);
  const texto = $('enlace').value.trim();
  if (!texto) return limpiar(false);
  const id = L.idDeVideo(texto.match(/https?:\/\/\S+/)?.[0] ?? texto);   // al compartir, a veces el enlace llega con texto
  if (!id) { probador.detener(); s.prueba = { fase: 'invalido' }; $('corto').value = ''; pintar(); return; }
  if (!forzar && s.prueba.id === id && ['ok', 'probando', 'repetida'].includes(s.prueba.fase)) return;
  $('corto').value = '';
  s.prueba = probador.probar(s.datos, id);
  s.ultimaId = null;
  pintar();
}

function limpiar(borrarCampo = true) {
  probador.detener();
  s.prueba = { fase: 'vacio' };
  if (borrarCampo) $('enlace').value = '';
  $('corto').value = '';
  s.linea = { texto: '', tipo: '' };
  pintar();
}

async function pegar() {
  try {
    const texto = (await navigator.clipboard.readText()).trim();
    if (!texto) return avisar('No hay nada copiado.', 'error');
    $('enlace').value = texto;
    s.linea = { texto: '', tipo: '' };
    alEnlace(true);
  } catch {
    $('enlace').focus();
    avisar('Mantén pulsado el campo y elige Pegar.');
  }
}

// ── Cambios en el repo ─────────────────────────────────────────────────────

async function aplicar(cambio) {
  if (s.guardando) return false;
  s.guardando = true;
  s.linea = { texto: 'Guardando en GitHub…', tipo: '' };
  pintar();
  const r = await G.guardar(s.token, cambio);
  s.guardando = false;
  if (r.ok) { s.datos = r.datos; return true; }
  if (r.sinToken) s.token = '';
  s.linea = { texto: r.mensaje, tipo: 'error' };
  decir(r.mensaje);
  return false;
}

async function grabar() {
  const p = s.prueba, nombre = corto(), grupo = s.destino;
  if (p.fase !== 'ok' || !nombre || !grupo || s.enNuevo || s.guardando) return;
  if (await aplicar(G.cambioAgregar(p, nombre, grupo))) {
    s.pendiente = null; s.ultimaId = p.id;
    s.prueba = { fase: 'vacio' }; $('enlace').value = ''; $('corto').value = '';
    s.linea = { texto: `Grabada en ${grupo} a las ${G.hora()} · la radio la muestra en 1–2 min`, tipo: '' };
    decir(`Grabada en ${grupo}.`);
  }
  pintar();
}

async function borrar(id) {
  const x = L.buscar(s.datos, id);
  if (!x) return;
  const unica = G.esUltima(s.datos, x.grupo);
  if (await aplicar(G.cambioBorrar(x))) {
    s.ultimaId = null;
    normalizarDestino();
    s.linea = { texto: G.textoBorrada(x, unica), tipo: '' };
    decir(`Borrada ${x.corto}.`);
  }
  pintar();
}

async function mover(id, destino) {
  const x = L.buscar(s.datos, id);
  if (!x) return;
  const unica = G.esUltima(s.datos, x.grupo);
  if (await aplicar(G.cambioMover(x, destino))) {
    s.ultimaId = null;
    normalizarDestino();
    const nueva = L.buscar(s.datos, id);
    s.linea = { texto: `Movida a ${destino} (${nueva.freq.toFixed(1)} MHz)${unica ? ' · era la última: el casete se quitó' : ''}.`, tipo: '' };
    decir(`Movida a ${destino}.`);
  }
  pintar();
}

// ── Token ──────────────────────────────────────────────────────────────────

async function conectar(token) {
  if (!token) return avisar('Pega el token.', 'error');
  avisar('Comprobando con GitHub…');
  $('btn-der').disabled = true;
  try {
    s.datos = await G.conectarToken(token);
    s.token = token;
    $('token').value = '';
    s.linea = { texto: 'Celular conectado.', tipo: '' };
    normalizarDestino();
  } catch (err) {
    s.linea = { texto: err.message, tipo: 'error' };
  }
  pintar();
}

async function desconectar() {
  GH.borrarToken();
  s.token = ''; s.pendiente = null; s.enNuevo = false; s.ultimaId = null;
  limpiar(true);
  history.go(1 - s.paso);
  s.paso = 1;
  pintar();
}

// ── Eventos ────────────────────────────────────────────────────────────────

const ACCIONES = {
  conectar: () => conectar(tokenDe($('token').value)),
  limpiar: () => limpiar(true),
  a1: () => ir(1),
  a2: () => ir(2),
  a3: () => ir(3),
  otra: () => { s.ultimaId = null; s.linea = { texto: '', tipo: '' }; ir(1); },
  grabar,
};

function enlazar() {
  for (const id of ['btn-izq', 'btn-der']) $(id).addEventListener('click', (ev) => ACCIONES[ev.currentTarget.dataset.accion]?.());
  document.querySelectorAll('#pasos button').forEach((b) => b.addEventListener('click', () => ir(Number(b.dataset.paso))));

  $('btn-pegar').addEventListener('click', pegar);
  $('enlace').addEventListener('input', () => { s.linea = { texto: '', tipo: '' }; clearTimeout(pausaEnlace); pausaEnlace = setTimeout(alEnlace, 300); });
  $('enlace').addEventListener('paste', () => setTimeout(alEnlace, 0));
  $('enlace').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); alEnlace(true); } });
  $('corto').addEventListener('input', () => { pintarFrecuencia(); pintarTeclas(); });
  $('corto').addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && corto()) { ev.preventDefault(); ir(3); } });
  $('token').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); conectar(tokenDe($('token').value)); } });
  $('btn-desconectar').addEventListener('click', abrirDesconexion);
  addEventListener('hashchange', () => {
    const rec = location.hash.includes('#rec=') ? tokenDe(location.href) : '';
    if (!rec) return;
    history.replaceState({ paso: s.paso }, '', location.pathname + location.search);   // fuera el token de la dirección
    history.back();
    conectar(rec);
  });

  $('carril').addEventListener('scroll', alDeslizar, { passive: true });
  $('fila').addEventListener('click', (ev) => {
    const c = ev.target.closest('.cas');
    if (c && Number(c.dataset.i) !== focoFila) centrar(Number(c.dataset.i), reducido ? 'instant' : 'smooth');
    else if (ev.target.closest('.cas-nuevo')) $('nombre-casete').focus();
  });
  $('form-casete').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const nombre = $('nombre-casete').value.trim();
    const error = nombre && nombre.toLowerCase() === s.pendiente?.toLowerCase() ? null : L.errorDeNombre(s.datos, nombre);
    $('err-casete').textContent = error ?? '';
    if (error) { $('nombre-casete').focus(); return; }
    s.pendiente = nombre; s.destino = nombre; s.enNuevo = false; s.ultimaId = null;
    s.linea = { texto: '', tipo: '' };
    $('nombre-casete').value = '';
    document.activeElement?.blur();
    pintar();
  });

  enlazarPulso();
  enlazarHoja();
  addEventListener('resize', () => { if (s.token && s.paso === 3) centrar(focoFila, 'instant'); });
}

// ── Arranque ───────────────────────────────────────────────────────────────

async function iniciar() {
  // El QR de la PC trae el token en el fragmento: se guarda y se borra de la dirección enseguida.
  const rec = location.hash.includes('#rec=') ? tokenDe(location.href) : '';
  history.replaceState({ paso: 1 }, '', location.pathname + location.search);
  enlazar();
  try {
    const r = await G.cargarInicial();
    s.token = r.token; s.datos = r.datos;
    if (r.avisoToken || r.aviso) s.linea = { texto: r.avisoToken || r.aviso, tipo: 'error' };
    if (rec) await conectar(rec);
  } catch (err) {
    avisar(`No pude cargar la lista: ${err.message}`, 'error');
    return;
  }
  let previo = null; try { previo = localStorage.getItem('estudiofm.casete'); } catch { /* sin almacenamiento */ }
  const lista = casetes();
  s.destino = lista.find((c) => c.nombre === previo)?.nombre ?? lista[0]?.nombre ?? null;   // el casete que tenías puesto en la radio
  pintar();
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
iniciar();
