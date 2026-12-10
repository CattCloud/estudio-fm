// Estudio FM · radio de PC
//
// Dibuja la escena de escritorio (dial, pletina, estante, perilla) y atiende ratón y teclado.
// El reproductor y el estado viven en motor.js, que también usará la radio del celular.

import { sonar } from './sonido.js?v=1';
import { casete, radiosCinta } from './casete.js?v=1';
import {
  e, conectar, cargarLista, caseteDeArranque, estacionDeArranque, elegirCasete, estacionInicial,
  cancion, n, casetePuesto, falla, formato, dosDigitos, freqTexto, duracionTexto, rangoTexto, progresoCinta,
  sintonizar, sintonizarAMano, sintonizarVecina, siguiente, anterior, hayReproductor, alternar,
  alternarBuscar, alternarRepetir, alternarExplorar, ponerVolumen, cambiarVolumen, totalActual, buscarEn,
} from './motor.js?v=1';

const $ = (id) => document.getElementById(id);
const el = {
  escena: $('escena'), pantalla: $('pantalla'), cubFreq: $('cub-freq'), cubMsg: $('cub-msg'),
  cuenta: $('cuenta'), lcdPos: $('lcd-pos'), lcdFreq: $('lcd-freq'),
  fEstado: $('f-estado'), fBuscar: $('f-buscar'), fExplorar: $('f-explorar'), fRepetir: $('f-repetir'),
  titulo: $('titulo'), canal: $('canal'), tActual: $('t-actual'), tTotal: $('t-total'),
  barra: $('barra'), barraLlena: $('barra-llena'),
  btnAnterior: $('btn-anterior'), btnPlay: $('btn-play'), usoPlay: $('uso-play'), btnSiguiente: $('btn-siguiente'),
  btnBuscar: $('btn-buscar'), btnExplorar: $('btn-explorar'), btnRepetir: $('btn-repetir'),
  perilla: $('perilla'), perillaGiro: $('perilla-giro'), perillaMarcas: $('perilla-marcas'), perillaValor: $('perilla-valor'),
  banda: $('banda'), bandaCaja: $('banda-caja'), pistaBanda: $('pista-banda'), aguja: $('aguja'), estadoSr: $('estado-sr'),
  lcdCasete: $('lcd-casete'), dialCasete: $('dial-casete'),
  pletina: $('pletina'), ranura: $('ranura'), btnEject: $('btn-eject'),
  estante: $('estante'), escenario: $('escenario'), nCasetes: $('n-casetes'),
  casAnt: $('cas-ant'), casSig: $('cas-sig'), btnInsertar: $('btn-insertar'),
  jcNombre: $('jc-nombre'), jcSub: $('jc-sub'), pistas: $('pistas'),
  centro: $('centro'), lateral: $('lateral'),
};

// ── Escala de la escena ─────────────────────────────────────────────────────

function ajustarEscala() {
  const s = Math.min(innerWidth / 1920, innerHeight / 1050);
  el.escena.style.setProperty('--escala', s.toFixed(4));
  el.escena.style.setProperty('--ancho', `${Math.max(1920, innerWidth / s).toFixed(1)}px`);
}

// ── Construcción de la interfaz ─────────────────────────────────────────────

const ANCHO_ESTACION = 100;   // ancho mínimo por estación: con menos, los nombres inclinados se pisan

// Dibuja el dial del casete puesto. Si no cabe, la banda se hace más ancha que la ventana y se recorre arrastrando.
function construirDial(animar = false) {
  const caja = el.bandaCaja;
  const necesita = n() * ANCHO_ESTACION + 80;
  const desplaza = necesita > caja.clientWidth;
  caja.scrollLeft = 0;
  el.pistaBanda.style.width = desplaza ? `${necesita}px` : '100%';
  caja.classList.toggle('desplazable', desplaza);
  bordesDial();
  el.banda.style.setProperty('--n', n());
  el.banda.replaceChildren(...e.canciones.map((c, i) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'est';
    b.dataset.i = i;
    const duracion = c.envivo ? 'EN VIVO' : formato(c.duracion);
    b.setAttribute('aria-label', `${freqTexto(c)} FM, ${c.corto}, ${c.envivo ? 'en vivo' : duracion}`);
    b.innerHTML = `<span class="nombre"></span><span class="marca-esc"></span><span class="mhz"></span><span class="dur${c.envivo ? ' vivo' : ''}"></span>`;
    b.querySelector('.nombre').textContent = c.corto;
    b.querySelector('.mhz').textContent = freqTexto(c);
    b.querySelector('.dur').textContent = c.envivo ? '● EN VIVO' : duracion;
    li.append(b);
    return li;
  }));
  const casete = casetePuesto();
  el.dialCasete.textContent = casete.nombre.toUpperCase();
  el.cuenta.textContent = String(n());
  if (animar && !reducido) { el.banda.classList.remove('cambiando'); void el.banda.offsetWidth; el.banda.classList.add('cambiando'); }
}

const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Los bordes del dial se desvanecen solo del lado donde quedan estaciones fuera de vista.
function bordesDial() {
  const caja = el.bandaCaja;
  const max = caja.scrollWidth - caja.clientWidth;
  caja.style.setProperty('--fade-i', caja.scrollLeft > 2 ? 0 : 1);
  caja.style.setProperty('--fade-d', caja.scrollLeft < max - 2 ? 0 : 1);
}

// Pone la aguja sobre la estación actual y, si el dial se desplaza, centra esa zona de la banda.
function moverAguja(sinTransicion = false) {
  const li = el.banda.children[e.actual];
  if (!li) return;
  const caja = el.bandaCaja;
  const x = li.offsetLeft + li.offsetWidth / 2 + el.banda.offsetLeft;
  if (sinTransicion) el.aguja.style.transition = 'none';
  el.aguja.style.left = `${x}px`;
  if (sinTransicion) { el.aguja.getBoundingClientRect(); el.aguja.style.transition = ''; }
  const max = caja.scrollWidth - caja.clientWidth;
  if (max > 0) caja.scrollTo({ left: Math.min(max, Math.max(0, x - caja.clientWidth / 2)), behavior: sinTransicion || reducido ? 'auto' : 'smooth' });
}

// El casete en SVG vive en js/casete.js (lo comparte la grabadora).

function construirPletina() { el.ranura.innerHTML = casete(casetePuesto(), progresoCinta()); }

// La cinta avanza con la canción: el rollo izquierdo se vacía y el derecho se llena.
let ultimoProgresoCinta = -1;
function pintarCinta() {
  const p = progresoCinta();
  if (Math.abs(p - ultimoProgresoCinta) < .004) return;
  ultimoProgresoCinta = p;
  const r = radiosCinta(p);
  el.ranura.querySelectorAll('.pack-i').forEach((x) => x.setAttribute('r', r.izq.toFixed(1)));
  el.ranura.querySelectorAll('.pack-d').forEach((x) => x.setAttribute('r', r.der.toFixed(1)));
}

// ── Pintar el estado ────────────────────────────────────────────────────────

function pintar() {
  const c = cancion();
  const sonando = e.fase === 'reproduciendo';
  document.body.dataset.sonando = sonando ? 'si' : 'no';

  if (c) {
    el.lcdFreq.textContent = freqTexto(c);
    el.lcdPos.textContent = `${dosDigitos(e.actual + 1)}/${dosDigitos(n())}`;
    el.titulo.textContent = c.titulo;
    el.canal.textContent = c.canal;
    el.cubFreq.textContent = freqTexto(c);
    el.lcdCasete.textContent = casetePuesto().nombre.toUpperCase().slice(0, 12);
    el.banda.querySelectorAll('.est').forEach((b, i) => {
      b.classList.toggle('on', i === e.actual);
      b.classList.toggle('fallida', falla(i));
      if (i === e.actual) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
  }

  const textoEstado = { listo: 'LISTO', cargando: 'SINTONIZANDO', reproduciendo: 'PLAY', pausa: 'PAUSA', error: 'SIN SEÑAL' }[e.fase];
  el.fEstado.textContent = textoEstado;
  el.fEstado.classList.toggle('on', e.fase !== 'listo');
  el.fBuscar.classList.toggle('on', e.buscar);
  el.fRepetir.classList.toggle('on', e.repetir);
  el.fExplorar.classList.toggle('on', e.explorar);

  el.btnBuscar.setAttribute('aria-pressed', String(e.buscar));
  el.btnRepetir.setAttribute('aria-pressed', String(e.repetir));
  el.btnExplorar.setAttribute('aria-pressed', String(e.explorar));
  el.btnPlay.classList.toggle('hundida', sonando);
  el.btnPlay.setAttribute('aria-label', sonando ? 'Pausar' : 'Reproducir');
  el.usoPlay.setAttribute('href', sonando ? '#i-pausa' : '#i-play');

  el.cubMsg.textContent = {
    listo: 'PULSA PLAY', cargando: 'SINTONIZANDO', reproduciendo: '', pausa: e.mensaje || 'PAUSA', error: e.mensaje || 'SIN SEÑAL',
  }[e.fase];

  pintarTiempo(true);
}

let ultimoSegundoPintado = -1;
function pintarTiempo(forzar = false) {
  const c = cancion();
  if (!c) return;
  const seg = Math.floor(e.tiempo);
  if (!forzar && seg === ultimoSegundoPintado) return;
  ultimoSegundoPintado = seg;
  const vivo = c.envivo;
  el.tActual.textContent = formato(e.tiempo);
  el.tTotal.textContent = vivo ? '● EN VIVO' : formato(e.duracion ?? c.duracion);
  el.tTotal.classList.toggle('vivo', !!vivo);
  el.barra.classList.toggle('vivo', !!vivo);
  const total = e.duracion ?? c.duracion;
  const p = vivo || !total ? 0 : Math.min(1, e.tiempo / total);
  el.barra.style.setProperty('--p', p.toFixed(4));
  el.barra.setAttribute('aria-valuemax', String(Math.round(total || 0)));
  el.barra.setAttribute('aria-valuenow', String(Math.round(e.tiempo)));
  el.barra.setAttribute('aria-valuetext', vivo ? 'En vivo' : `${formato(e.tiempo)} de ${formato(total)}`);
  el.barra.setAttribute('aria-disabled', String(!!vivo));
  pintarCinta();
}

function anunciar(texto) { el.estadoSr.textContent = texto; }

// ── Casetes: pletina, estante e insertar ────────────────────────────────────

// Pone un casete en la pletina y dibuja su dial.
function ponerCasete(indice, { animar = false } = {}) {
  elegirCasete(indice);
  construirPletina();
  construirDial(animar);
}

function pintarEstante() {
  el.nCasetes.textContent = String(e.casetes.length);
  el.escenario.innerHTML = e.casetes.map((c, i) =>
    `<div class="cas${i === e.puesto ? ' puesto' : ''}" data-i="${i}">${casete(c, i === e.puesto ? progresoCinta() : .35)}</div>`).join('');
  colocarCarrusel();
}

// Torre en bucle: el último casete asoma arriba del primero. La distancia es circular.
function colocarCarrusel() {
  const total = e.casetes.length;
  el.escenario.querySelectorAll('.cas').forEach((c) => {
    let d = (((Number(c.dataset.i) - e.foco) % total) + total) % total;
    if (d > total / 2) d -= total;
    if (total === 2 && d === -1) d = 1;   // con dos casetes, el otro va solo abajo
    const antes = Number(c.dataset.d ?? d), nuevo = Math.max(-2, Math.min(2, d));
    if (Math.abs(nuevo - antes) > 1) { c.style.transition = 'none'; requestAnimationFrame(() => requestAnimationFrame(() => { c.style.transition = ''; })); }
    c.dataset.d = nuevo;   // al dar la vuelta, el casete salta por detrás sin cruzar el centro
    c.classList.toggle('lejos', Math.abs(d) > 2);
  });

  const c = e.casetes[e.foco];
  el.jcNombre.textContent = c.nombre;
  el.jcSub.textContent = `LADO A · ${c.canciones.length} ESTACIONES · ${rangoTexto(c)} MHz`;
  const columnas = c.canciones.length > 24 ? 3 : 2;
  el.pistas.style.gridTemplateRows = `repeat(${Math.max(8, Math.ceil(c.canciones.length / columnas))}, 1fr)`;
  el.pistas.replaceChildren(...c.canciones.map((s, i) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pista';
    b.dataset.i = i;
    b.classList.toggle('on', e.foco === e.puesto && i === e.actual);
    b.classList.toggle('fallida', e.fallidas.has(s.id));
    b.innerHTML = '<span class="f"></span><span class="t"></span><span class="d"></span>';
    b.querySelector('.f').textContent = freqTexto(s);
    b.querySelector('.t').textContent = s.corto;   // el mismo nombre del dial; el título completo sale a la derecha al sintonizar
    b.querySelector('.d').textContent = duracionTexto(s);
    li.append(b);
    return li;
  }));
  el.btnInsertar.textContent = e.foco === e.puesto ? 'SEGUIR CON ESTE' : 'INSERTAR';
  anunciar(`Casete ${c.nombre}, ${c.canciones.length} estaciones${e.foco === e.puesto ? ', el que está puesto' : ''}`);
}

function abrirEstante() {
  if (e.insertando || e.abierto) return;
  e.abierto = true;
  sonar('eject');
  e.foco = e.puesto;
  pintarEstante();
  el.estante.inert = false;
  el.centro.inert = true; el.lateral.inert = true;   // el video sigue sonando; solo se oculta
  el.pletina.classList.add('abierta');
  el.escena.classList.add('estante-abierto');
  el.btnEject.setAttribute('aria-expanded', 'true');
  el.btnInsertar.focus({ preventScroll: true });
}

function cerrarEstante({ sonido = true } = {}) {
  if (!e.abierto) return;
  e.abierto = false;
  if (sonido) sonar('tapa-cerrar');
  const devolverFoco = el.estante.contains(document.activeElement);
  el.estante.inert = true;
  el.centro.inert = false; el.lateral.inert = false;
  el.pletina.classList.remove('abierta');
  el.escena.classList.remove('estante-abierto');
  el.btnEject.setAttribute('aria-expanded', 'false');
  if (devolverFoco) el.btnEject.focus({ preventScroll: true });
}

function moverFoco(delta) {
  sonar('casete-pasar', { unico: true });
  e.foco = (e.foco + delta + e.casetes.length) % e.casetes.length;
  colocarCarrusel();
}

// El casete elegido vuela del estante a la pletina y la tapa se cierra.
async function volarCasete(indice) {
  const origen = el.escenario.querySelector(`.cas[data-i="${indice}"]`);
  const destino = el.ranura;
  const a = origen.getBoundingClientRect(), b = destino.getBoundingClientRect();
  const clon = document.createElement('div');
  clon.className = 'clon';
  clon.innerHTML = casete(e.casetes[indice], .35);
  Object.assign(clon.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px` });
  document.body.append(clon);
  origen.classList.add('volando');
  destino.animate([{ transform: 'translateY(-16px)', opacity: 1 }, { transform: 'translateY(-70px)', opacity: 0 }], { duration: 220, easing: 'ease-in', fill: 'forwards' });
  el.escena.classList.remove('estante-abierto');
  const dx = b.left - a.left, dy = b.top - a.top - 16 * (b.width / 324), s = b.width / a.width;
  await clon.animate([
    { transform: 'translate(0,0) scale(1)', transformOrigin: '0 0' },
    { transform: `translate(${dx}px, ${dy - 40}px) scale(${s})`, transformOrigin: '0 0', offset: .7 },
    { transform: `translate(${dx}px, ${dy}px) scale(${s})`, transformOrigin: '0 0' },
  ], { duration: 620, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'forwards' }).finished;
  return () => { destino.getAnimations().forEach((x) => x.cancel()); clon.remove(); };   // limpieza: se llama cuando ya está puesto el casete nuevo
}

// Insertar no reproduce solo: yo elijo qué tocar. Con una pista de la carátula sí: esa es una elección de qué tocar.
async function insertar(indice, pista) {
  if (e.insertando) return;
  e.insertando = true;
  try {
    const cambia = indice !== e.puesto;
    if (cambia || pista != null) e.cintaPendiente = true;
    let limpiar = null;
    const inicio = performance.now();
    const duracion = cambia ? sonar('insertar') : 0;   // el casete entra durante el vuelo
    if (cambia && !reducido) limpiar = await volarCasete(indice);
    if (cambia) {
      ponerCasete(indice, { animar: true });
      sintonizar(estacionInicial(casetePuesto()), { reproducir: false, sinBarrido: true });
    }
    limpiar?.();
    // La tapa suena cuando termina el sonido de insertar, no encima de él.
    if (cambia) sonar('tapa-cerrar', { cuando: Math.max(0, duracion - 0.1 - (performance.now() - inicio) / 1000) });
    cerrarEstante({ sonido: !cambia });
    if (pista != null) sintonizarAMano(pista);
  } finally { e.insertando = false; }
}

// ── Volumen: perilla ────────────────────────────────────────────────────────

function pintarVolumen() {
  el.perillaGiro.setAttribute('transform', `rotate(${(-135 + 270 * (e.volumen / 100)).toFixed(1)} 100 100)`);
  el.perillaValor.textContent = `VOL ${e.volumen}`;
  el.perilla.setAttribute('aria-valuenow', String(e.volumen));
  el.perilla.setAttribute('aria-valuetext', `${e.volumen} %`);
}

function construirPerilla() {
  const NS = 'http://www.w3.org/2000/svg';
  for (let k = 0; k <= 10; k++) {
    const a = ((-135 + 27 * k) * Math.PI) / 180;
    const r2 = 74 + (k % 5 === 0 ? 15 : 9);
    const l = document.createElementNS(NS, 'line');
    l.setAttribute('x1', (100 + 74 * Math.sin(a)).toFixed(1)); l.setAttribute('y1', (100 - 74 * Math.cos(a)).toFixed(1));
    l.setAttribute('x2', (100 + r2 * Math.sin(a)).toFixed(1)); l.setAttribute('y2', (100 - r2 * Math.cos(a)).toFixed(1));
    el.perillaMarcas.append(l);
  }
}

function enlazarPerilla() {
  let arrastre = null;
  el.perilla.addEventListener('pointerdown', (ev) => {
    arrastre = { y: ev.clientY, v: e.volumen };
    el.perilla.setPointerCapture(ev.pointerId); el.perilla.focus({ preventScroll: true }); ev.preventDefault();
  });
  el.perilla.addEventListener('pointermove', (ev) => {
    if (!arrastre) return;
    const escala = parseFloat(el.escena.style.getPropertyValue('--escala')) || 1;
    ponerVolumen(arrastre.v + ((arrastre.y - ev.clientY) / escala) * (100 / 160));   // 160 px de arrastre = todo el recorrido
  });
  el.perilla.addEventListener('pointerup', () => { arrastre = null; });
  el.perilla.addEventListener('pointercancel', () => { arrastre = null; });
  el.perilla.addEventListener('wheel', (ev) => { ev.preventDefault(); cambiarVolumen(ev.deltaY < 0 ? +5 : -5); }, { passive: false });
}

// ── Barra de posición: moverse por la canción ───────────────────────────────

function enlazarBarra() {
  const fraccion = (clientX) => { const r = el.barra.getBoundingClientRect(); return Math.min(Math.max((clientX - r.left) / r.width, 0), 1); };
  el.barra.addEventListener('pointerdown', (ev) => {
    if (!totalActual() || !hayReproductor()) return;
    e.arrastrandoBarra = true;
    el.barra.setPointerCapture(ev.pointerId); el.barra.focus({ preventScroll: true });
    e.tiempo = fraccion(ev.clientX) * totalActual(); pintarTiempo(true); ev.preventDefault();
  });
  el.barra.addEventListener('pointermove', (ev) => {
    if (!e.arrastrandoBarra) return;
    e.tiempo = fraccion(ev.clientX) * totalActual(); pintarTiempo(true);
  });
  el.barra.addEventListener('pointerup', (ev) => {
    if (!e.arrastrandoBarra) return;
    e.arrastrandoBarra = false;
    buscarEn(fraccion(ev.clientX) * totalActual());
  });
  el.barra.addEventListener('pointercancel', () => { e.arrastrandoBarra = false; });
  el.barra.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowLeft') { ev.preventDefault(); buscarEn(e.tiempo - 10); }
    else if (ev.key === 'ArrowRight') { ev.preventDefault(); buscarEn(e.tiempo + 10); }
  });
}

// ── Aguja arrastrable ───────────────────────────────────────────────────────

function enlazarAguja() {
  let arrastre = false;
  // La banda puede estar desplazada y la escena escalada: se mide sobre su rectángulo real y se devuelve en píxeles de la banda.
  const indiceEn = (clientX) => {
    const r = el.banda.getBoundingClientRect();
    const f = Math.min(Math.max((clientX - r.left) / r.width, 0), 1);
    return { x: el.banda.offsetLeft + f * el.banda.offsetWidth, i: Math.min(n() - 1, Math.floor(f * n())) };
  };
  const vista = (i) => el.banda.querySelectorAll('.est').forEach((b, k) => b.classList.toggle('vista', k === i));

  el.aguja.addEventListener('pointerdown', (ev) => {
    arrastre = true; el.aguja.setPointerCapture(ev.pointerId); el.aguja.classList.add('arrastrando'); ev.preventDefault();
  });
  el.aguja.addEventListener('pointermove', (ev) => {
    if (!arrastre) return;
    const { x, i } = indiceEn(ev.clientX);
    el.aguja.style.left = `${x}px`;
    vista(i);
  });
  const soltar = (ev) => {
    if (!arrastre) return;
    arrastre = false; el.aguja.classList.remove('arrastrando'); vista(-1);
    const { i } = indiceEn(ev.clientX);
    if (i !== e.actual && !falla(i)) sintonizar(i); else moverAguja();
  };
  el.aguja.addEventListener('pointerup', soltar);
  el.aguja.addEventListener('pointercancel', () => { arrastre = false; el.aguja.classList.remove('arrastrando'); vista(-1); moverAguja(); });
}

// ── Dial desplazable: si el casete no cabe, se recorre arrastrando ──────────

function enlazarDial() {
  const caja = el.bandaCaja;
  let arrastre = null;
  let finArrastre = 0;
  caja.addEventListener('scroll', bordesDial);
  caja.addEventListener('pointerdown', (ev) => {
    if (!caja.classList.contains('desplazable') || ev.button !== 0 || ev.target.closest('.aguja')) return;   // la aguja tiene su propio arrastre
    arrastre = { x: ev.clientX, sl: caja.scrollLeft, movido: false, id: ev.pointerId };
  });
  caja.addEventListener('pointermove', (ev) => {
    if (!arrastre) return;
    const dx = ev.clientX - arrastre.x;
    if (!arrastre.movido && Math.abs(dx) > 5) { arrastre.movido = true; caja.setPointerCapture(arrastre.id); caja.classList.add('arrastrando'); }
    if (arrastre.movido) caja.scrollLeft = arrastre.sl - dx / (parseFloat(el.escena.style.getPropertyValue('--escala')) || 1);
  });
  const soltar = () => {
    if (!arrastre) return;
    if (arrastre.movido) finArrastre = performance.now();
    arrastre = null;
    caja.classList.remove('arrastrando');
    bordesDial();
  };
  caja.addEventListener('pointerup', soltar);
  caja.addEventListener('pointercancel', soltar);
  caja.addEventListener('wheel', (ev) => {
    if (!caja.classList.contains('desplazable')) return;
    ev.preventDefault();
    caja.scrollLeft += ev.deltaY + ev.deltaX;
  }, { passive: false });
  // Un clic que cierra un arrastre no sintoniza.
  return () => performance.now() - finArrastre < 250;
}

// ── Eventos ─────────────────────────────────────────────────────────────────

// Las teclas del panel suenan todas igual; al soltar un botón trabado el click es más corto y agudo.
const tecla = (fn) => (...args) => { sonar('tecla'); fn(...args); };
const trabar = (encendido) => sonar('tecla', encendido ? {} : { tono: 1.18, volumen: 0.7 });

function enlazar() {
  const fueArrastre = enlazarDial();
  el.btnPlay.addEventListener('click', tecla(alternar));
  el.pantalla.addEventListener('click', tecla(alternar));
  el.btnSiguiente.addEventListener('click', tecla(siguiente));
  el.btnAnterior.addEventListener('click', tecla(anterior));
  el.btnBuscar.addEventListener('click', () => { alternarBuscar(); trabar(e.buscar); });
  el.btnRepetir.addEventListener('click', () => { alternarRepetir(); trabar(e.repetir); });
  el.btnExplorar.addEventListener('click', () => { alternarExplorar(); trabar(e.explorar); });
  el.btnEject.addEventListener('click', () => (e.abierto ? cerrarEstante() : abrirEstante()));
  el.casAnt.addEventListener('click', () => moverFoco(-1));
  el.casSig.addEventListener('click', () => moverFoco(+1));
  el.btnInsertar.addEventListener('click', () => insertar(e.foco));
  el.escenario.addEventListener('click', (ev) => {
    const c = ev.target.closest('.cas'); if (!c) return;
    const i = Number(c.dataset.i);
    if (i === e.foco) insertar(i); else { sonar('casete-pasar', { unico: true }); e.foco = i; colocarCarrusel(); }
  });
  el.pistas.addEventListener('click', (ev) => { const p = ev.target.closest('.pista'); if (p) insertar(e.foco, Number(p.dataset.i)); });

  el.banda.addEventListener('click', (ev) => {
    if (fueArrastre()) return;
    const b = ev.target.closest('.est'); if (!b) return;
    const i = Number(b.dataset.i);
    cerrarEstante();   // tocar el dial con el estante abierto cancela el EJECT
    if (i === e.actual && hayReproductor() && e.fase !== 'error') { alternar(); return; }
    sintonizarAMano(i);
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (e.abierto) {   // con el estante abierto las flechas recorren la torre de casetes
      if (ev.key === 'Escape') cerrarEstante();
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); moverFoco(-1); }
      else if (ev.key === 'ArrowDown') { ev.preventDefault(); moverFoco(+1); }
      else if (ev.key === 'Enter' && !ev.target.closest('button')) insertar(e.foco);
      return;
    }
    const enBarra = ev.target === el.barra;   // con la barra enfocada, ← → mueven la canción y no la estación
    if (ev.key === 'ArrowLeft' && !enBarra) { ev.preventDefault(); sonar('tecla'); sintonizarVecina(-1); }
    else if (ev.key === 'ArrowRight' && !enBarra) { ev.preventDefault(); sonar('tecla'); sintonizarVecina(+1); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); cambiarVolumen(+5); }
    else if (ev.key === 'ArrowDown') { ev.preventDefault(); cambiarVolumen(-5); }
    else if (ev.key === ' ' && !ev.target.closest('button')) { ev.preventDefault(); sonar('tecla'); alternar(); }
  });

  addEventListener('resize', ajustarEscala);
  // Al volver a la pestaña lo primero que debe verse es lo que suena: el estante no se queda abierto.
  document.addEventListener('visibilitychange', () => { if (document.hidden && e.abierto && !e.insertando) cerrarEstante(); });
  enlazarAguja();
  enlazarPerilla();
  enlazarBarra();
}

// ── Inicio ──────────────────────────────────────────────────────────────────

async function iniciar() {
  ajustarEscala();
  conectar({ pantalla: el.pantalla, pintar, pintarTiempo, pintarVolumen, anunciar, alSintonizar: moverAguja });
  enlazar();
  try {
    await cargarLista();
  } catch (err) {
    el.titulo.textContent = 'No pude cargar la lista de canciones';
    el.canal.textContent = location.protocol === 'file:' ? 'Abre la página con un servidor local' : String(err.message);
    return;
  }
  construirPerilla();
  pintarVolumen();
  ponerCasete(caseteDeArranque());
  sintonizar(estacionDeArranque(), { reproducir: false, sinBarrido: true });   // la aguja nace en su estación, sin barrido de arranque
  setInterval(() => { if (e.fase === 'reproduciendo') pintarTiempo(); }, 500);
}

// La grabadora (admin.html) solo se ofrece si este navegador ya tiene el token.
try { if (localStorage.getItem('estudiofm.token')) $('acceso').hidden = false; } catch { /* sin almacenamiento */ }

iniciar();
