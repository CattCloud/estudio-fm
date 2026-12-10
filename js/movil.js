// Estudio FM · radio del celular
//
// Interfaz para el teléfono en vertical: gestos con el dedo, dial que se arrastra bajo una aguja fija
// y pantalla de casetes. El reproductor y el estado viven en motor.js, que comparte con la radio de PC.

import { sonar } from './sonido.js?v=1';
import { casete } from './casete.js?v=1';
import {
  e, conectar, cargarLista, caseteDeArranque, estacionDeArranque, elegirCasete, estacionInicial,
  cancion, n, casetePuesto, falla, formato, dosDigitos, freqTexto, duracionTexto, rangoTexto, progresoCinta,
  sintonizar, sintonizarAMano, siguiente, anterior, hayReproductor, alternar,
  alternarBuscar, alternarRepetir, alternarExplorar, ponerVolumen, totalActual, buscarEn,
} from './motor.js?v=1';

const $ = (id) => document.getElementById(id);
const el = {
  radio: $('radio'), pantalla: $('pantalla'), cubFreq: $('cub-freq'), cubMsg: $('cub-msg'),
  lcd: $('lcd'), lcdGira: $('lcd-gira'), lcdFreq: $('lcd-freq'), lcdCasete: $('lcd-casete'), lcdPos: $('lcd-pos'), lcdCorto: $('lcd-corto'),
  fEstado: $('f-estado'), fBuscar: $('f-buscar'), fExplorar: $('f-explorar'), fRepetir: $('f-repetir'),
  titulo: $('titulo'), canal: $('canal'), tActual: $('t-actual'), tTotal: $('t-total'), barra: $('barra'),
  btnAnterior: $('btn-anterior'), btnPlay: $('btn-play'), usoPlay: $('uso-play'), btnSiguiente: $('btn-siguiente'),
  btnBuscar: $('btn-buscar'), btnExplorar: $('btn-explorar'), btnRepetir: $('btn-repetir'), btnEject: $('btn-eject'),
  carrilDial: $('carril-dial'), pistaBanda: $('pista-banda'), banda: $('banda'), aguja: $('aguja'),
  casetes: $('casetes'), suena: $('suena'), rotulo: $('rotulo'), miniFreq: $('mini-freq'), miniTexto: $('mini-texto'),
  btnInsertar: $('btn-insertar'), nCasetes: $('n-casetes'),
  carril: $('carril-casetes'), fila: $('fila-casetes'), puntos: $('puntos'),
  jcard: document.querySelector('.jcard'), jcNombre: $('jc-nombre'), jcSub: $('jc-sub'), pistas: $('pistas'),
  estadoSr: $('estado-sr'),
};

const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
const suave = () => (reducido ? 'auto' : 'smooth');

// ── Carriles (dial y casetes): scroll del dedo con imán al centro ───────────

function alCentro(caja, items) {
  const centro = caja.scrollLeft + caja.clientWidth / 2;
  let mejor = 0, distancia = Infinity;
  [...items].forEach((x, i) => {
    const d = Math.abs(x.offsetLeft + x.offsetWidth / 2 - centro);
    if (d < distancia) { distancia = d; mejor = i; }
  });
  return mejor;
}
function centrar(caja, item, behavior) {
  if (item) caja.scrollTo({ left: item.offsetLeft + item.offsetWidth / 2 - caja.clientWidth / 2, behavior });
}

// ── Dial ────────────────────────────────────────────────────────────────────
// Como en la PC: la banda empieza en el extremo, deslizarla solo la recorre y se sintoniza tocando
// una estación o arrastrando la aguja.

function construirDial() {
  el.pistaBanda.style.setProperty('--n', n());
  el.carrilDial.scrollLeft = 0;
  el.banda.replaceChildren(...e.canciones.map((c, i) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'est';
    b.dataset.i = i;
    b.setAttribute('aria-label', `${freqTexto(c)} FM, ${c.corto}, ${c.envivo ? 'en vivo' : formato(c.duracion)}`);
    b.innerHTML = `<span class="nom"></span><span class="marca"></span><span class="mhz"></span><span class="dur${c.envivo ? ' vivo' : ''}"></span>`;
    b.querySelector('.nom').textContent = c.corto;
    b.querySelector('.mhz').textContent = freqTexto(c);
    b.querySelector('.dur').textContent = duracionTexto(c);
    li.append(b);
    return li;
  }));
}

// Pone la aguja sobre la estación actual y recorre la banda lo necesario; en los extremos no se separa del borde.
function moverAguja(sinTransicion = false) {
  const li = el.banda.children[e.actual];
  if (!li) return;
  const x = li.offsetLeft + li.offsetWidth / 2, caja = el.carrilDial;
  if (sinTransicion) el.aguja.style.transition = 'none';
  el.aguja.style.left = `${x}px`;
  if (sinTransicion) { el.aguja.getBoundingClientRect(); el.aguja.style.transition = ''; }
  caja.scrollTo({ left: x - caja.clientWidth / 2, behavior: sinTransicion ? 'instant' : suave() });
  bordesDial();
}

// Los bordes se desvanecen solo del lado donde quedan estaciones sin ver.
function bordesDial() {
  const caja = el.carrilDial, max = caja.scrollWidth - caja.clientWidth;
  caja.style.setProperty('--fade-i', caja.scrollLeft > 2 ? 0 : 1);
  caja.style.setProperty('--fade-d', caja.scrollLeft < max - 2 ? 0 : 1);
}

// Estación elegida con el dedo (tocándola o soltando la aguja): sobre la actual alterna play y pausa.
function elegirEstacion(i) {
  sonar('tecla');
  moverAguja();
  if (i === e.actual && hayReproductor() && e.fase !== 'error') alternar(); else sintonizarAMano(i);
}

function enlazarAguja() {
  const caja = el.carrilDial;
  let inicio = null, dedo = 0, movido = false, reloj = 0;
  const bajoElDedo = () => {
    const r = el.banda.getBoundingClientRect();
    const f = Math.min(Math.max((dedo - r.left) / r.width, 0), .999);
    return { i: Math.floor(f * n()), x: f * r.width };
  };
  const marcar = (i) => el.banda.querySelectorAll('.est').forEach((b, k) => b.classList.toggle('vista', k === i));
  const seguir = () => { const { i, x } = bajoElDedo(); el.aguja.style.left = `${x}px`; marcar(i); };
  // Con el dedo cerca de un borde, la banda avanza sola.
  const empujar = () => {
    if (!movido) return;
    const r = caja.getBoundingClientRect();
    const paso = dedo < r.left + 40 ? -6 : dedo > r.right - 40 ? 6 : 0;
    if (paso) { caja.scrollLeft += paso; seguir(); }
  };
  const terminar = () => { inicio = null; clearInterval(reloj); el.aguja.classList.remove('arrastrando'); marcar(-1); };
  el.aguja.addEventListener('pointerdown', (ev) => {
    inicio = dedo = ev.clientX; movido = false;
    el.aguja.setPointerCapture(ev.pointerId);
    el.aguja.classList.add('arrastrando');
    reloj = setInterval(empujar, 16);
    ev.preventDefault();
  });
  el.aguja.addEventListener('pointermove', (ev) => {
    if (inicio === null) return;
    dedo = ev.clientX;
    if (Math.abs(dedo - inicio) > 8) movido = true;
    if (movido) seguir();
  });
  el.aguja.addEventListener('pointerup', () => {
    if (inicio === null) return;
    const i = movido ? bajoElDedo().i : e.actual;   // sin moverla es un toque sobre la estación actual
    terminar();
    if (movido && (i === e.actual || falla(i))) moverAguja(); else elegirEstacion(i);
  });
  el.aguja.addEventListener('pointercancel', () => { terminar(); moverAguja(); });
}

function enlazarDial() {
  el.carrilDial.addEventListener('scroll', bordesDial, { passive: true });
  el.banda.addEventListener('click', (ev) => {
    const b = ev.target.closest('.est');
    if (b) elegirEstacion(Number(b.dataset.i));
  });
  enlazarAguja();
}

// ── Pintar el estado ────────────────────────────────────────────────────────

const ESTADO = { listo: 'LISTO', cargando: 'ESPERA', reproduciendo: 'PLAY', pausa: 'PAUSA', error: 'ERROR' };   // cortos: caben junto a los modos; la pantalla dice SIN SEÑAL

function pintar() {
  const c = cancion();
  const sonando = e.fase === 'reproduciendo';
  document.body.dataset.sonando = sonando ? 'si' : 'no';

  if (c) {
    el.lcdFreq.textContent = el.cubFreq.textContent = el.miniFreq.textContent = freqTexto(c);
    el.lcdPos.textContent = `${dosDigitos(e.actual + 1)}/${dosDigitos(n())}`;
    el.lcdCasete.textContent = casetePuesto().nombre.toUpperCase().slice(0, 12);
    el.lcdCorto.textContent = c.corto.toUpperCase();
    el.titulo.textContent = c.titulo;
    el.canal.textContent = c.canal;
    el.miniTexto.textContent = `${c.corto} · ${casetePuesto().nombre}`.toUpperCase();
    el.banda.querySelectorAll('.est').forEach((b, i) => {
      b.classList.toggle('on', i === e.actual);
      b.classList.toggle('fallida', falla(i));
      if (i === e.actual) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
  }

  el.fEstado.textContent = ESTADO[e.fase];
  for (const [bandera, tecla, activo] of [[el.fBuscar, el.btnBuscar, e.buscar], [el.fExplorar, el.btnExplorar, e.explorar], [el.fRepetir, el.btnRepetir, e.repetir]]) {
    bandera.classList.toggle('on', activo);
    tecla.setAttribute('aria-pressed', String(activo));
  }
  el.btnPlay.classList.toggle('hundida', sonando);
  el.btnPlay.setAttribute('aria-label', sonando ? 'Pausar' : 'Reproducir');
  el.usoPlay.setAttribute('href', sonando ? '#i-pausa' : '#i-play');
  el.cubMsg.textContent = {
    listo: 'PULSA PLAY', cargando: 'SINTONIZANDO', reproduciendo: '', pausa: e.mensaje || 'PAUSA', error: e.mensaje || 'SIN SEÑAL',
  }[e.fase];

  pintarTiempo(true);
  quiereDespierta = sonando || e.fase === 'cargando';
  ajustarCandado();
}

let ultimoSegundoPintado = -1;
function pintarTiempo(forzar = false) {
  const c = cancion();
  if (!c) return;
  const seg = Math.floor(e.tiempo);
  if (!forzar && seg === ultimoSegundoPintado) return;
  ultimoSegundoPintado = seg;
  const vivo = !!c.envivo;
  const total = e.duracion ?? c.duracion;
  el.tActual.textContent = formato(e.tiempo);
  el.tTotal.textContent = vivo ? 'EN VIVO' : formato(total);
  el.barra.classList.toggle('vivo', vivo);
  el.barra.style.setProperty('--p', (vivo || !total ? 0 : Math.min(1, e.tiempo / total)).toFixed(4));
  el.barra.setAttribute('aria-valuemax', String(Math.round(total || 0)));
  el.barra.setAttribute('aria-valuenow', String(Math.round(e.tiempo)));
  el.barra.setAttribute('aria-valuetext', vivo ? 'En vivo' : `${formato(e.tiempo)} de ${formato(total)}`);
  el.barra.setAttribute('aria-disabled', String(vivo));
}

function anunciar(texto) { el.estadoSr.textContent = texto; }

// ── Pantalla encendida mientras suena ───────────────────────────────────────
// El audio se corta al apagarse la pantalla, así que se le pide al teléfono que no la apague.

let quiereDespierta = false;
let candado = null;
let pidiendo = false;
async function ajustarCandado() {
  if (!navigator.wakeLock || pidiendo) return;
  const debe = quiereDespierta && !document.hidden;
  if (debe && !candado) {
    pidiendo = true;
    try {
      const nuevo = await navigator.wakeLock.request('screen');
      candado = nuevo;
      nuevo.addEventListener('release', () => { if (candado === nuevo) candado = null; });
    } catch { /* batería baja o sin permiso: la pantalla se apaga como siempre */ }
    pidiendo = false;
    if (!quiereDespierta) ajustarCandado();
  } else if (!debe && candado) {
    const viejo = candado;
    candado = null;
    viejo.release().catch(() => {});
  }
}

// ── Barra de posición ───────────────────────────────────────────────────────

function enlazarBarra() {
  const fraccion = (x) => { const r = el.barra.getBoundingClientRect(); return Math.min(Math.max((x - r.left) / r.width, 0), 1); };
  const mover = (ev) => { e.tiempo = fraccion(ev.clientX) * totalActual(); pintarTiempo(true); };
  el.barra.addEventListener('pointerdown', (ev) => {
    if (!totalActual() || !hayReproductor()) return;
    e.arrastrandoBarra = true;
    el.barra.setPointerCapture(ev.pointerId);
    mover(ev);
  });
  el.barra.addEventListener('pointermove', (ev) => { if (e.arrastrandoBarra) mover(ev); });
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

// ── Gestos ──────────────────────────────────────────────────────────────────

const DESLIZ_MINIMO = 48;   // px de recorrido para que cuente como deslizar y no como toque

// Llama a lo que corresponda según hacia dónde se deslizó el dedo. `arrastre` recibe el recorrido mientras se mueve.
function enlazarGesto(zona, { izquierda, derecha, abajo, toque, arrastre }) {
  let inicio = null;
  let deslizo = false;
  const soltar = () => { inicio = null; arrastre?.(0, false); };
  zona.addEventListener('pointerdown', (ev) => { inicio = { x: ev.clientX, y: ev.clientY, id: ev.pointerId }; deslizo = false; });
  zona.addEventListener('pointermove', (ev) => {
    if (inicio?.id !== ev.pointerId) return;
    const dx = ev.clientX - inicio.x;
    if (Math.abs(dx) > 8) arrastre?.(dx, true);
  });
  zona.addEventListener('pointerup', (ev) => {
    if (inicio?.id !== ev.pointerId) return;
    const dx = ev.clientX - inicio.x, dy = ev.clientY - inicio.y;
    soltar();
    if (Math.abs(dx) > DESLIZ_MINIMO && Math.abs(dx) > Math.abs(dy) * 1.4) { deslizo = true; (dx < 0 ? izquierda : derecha)?.(); }
    else if (dy > DESLIZ_MINIMO && dy > Math.abs(dx) * 1.4) { deslizo = true; abajo?.(); }
  });
  zona.addEventListener('pointercancel', soltar);
  if (toque) zona.addEventListener('click', () => { if (!deslizo) toque(); deslizo = false; });
}

// La estación nueva entra al LCD desde el lado al que apunta el gesto.
function cambiarEstacion(direccion) {
  sonar('tecla');
  if (direccion > 0) siguiente(); else anterior();
  if (!reducido) el.lcdGira.animate([{ transform: `translateX(${direccion * 36}px)`, opacity: .2 }, { transform: 'translateX(0)', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.16, 1, .3, 1)' });
}

// Mientras el dedo se mueve, el LCD lo acompaña un poco.
function seguirDedo(dx, moviendo) {
  el.lcd.classList.toggle('arrastrando-gesto', moviendo);
  el.lcdGira.style.transform = moviendo ? `translateX(${Math.max(-40, Math.min(40, dx * .3))}px)` : '';
}

// ── Casetes ─────────────────────────────────────────────────────────────────

function ponerCasete(indice) {
  elegirCasete(indice);
  construirDial();
}

// La fila es un bucle: los casetes van tres veces seguidas y siempre se vuelve a la copia del medio,
// así después del último sigue el primero y antes del primero está el último.
const COPIAS = 3;
const caseteDelMedio = (i) => el.fila.children[e.casetes.length + i];

function pintarCasetes() {
  el.nCasetes.textContent = String(e.casetes.length);
  el.fila.replaceChildren(...Array.from({ length: COPIAS }, (_, copia) => e.casetes.map((c, i) => {
    const li = document.createElement('li');
    li.className = 'cas';
    li.dataset.i = i;
    if (copia !== 1) li.setAttribute('aria-hidden', 'true');
    li.innerHTML = casete(c, i === e.puesto ? progresoCinta() : .35) + (i === e.puesto ? '<span class="puesto">PUESTO</span>' : '');
    return li;
  })).flat());
  pintarFoco();
}

// Lo que cambia al pasar de un casete a otro: cuál está al frente, los puntos y la carátula.
function pintarFoco() {
  const c = e.casetes[e.foco];
  [...el.fila.children].forEach((x) => x.classList.toggle('foco', Number(x.dataset.i) === e.foco));
  el.puntos.replaceChildren(...e.casetes.map((_, i) => {
    const punto = document.createElement('i');
    punto.className = `${i === e.foco ? 'on' : ''} ${i === e.puesto ? 'p' : ''}`;
    return punto;
  }));
  el.jcard.style.background = c.papel;
  el.jcNombre.textContent = c.nombre;
  el.jcSub.textContent = `LADO A · ${c.canciones.length} ESTACIONES · ${rangoTexto(c)} MHz`;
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
    b.querySelector('.t').textContent = s.corto;
    b.querySelector('.d').textContent = duracionTexto(s);
    li.append(b);
    return li;
  }));
  const actual = el.pistas.querySelector('.on')?.parentElement;
  el.pistas.scrollTop = actual ? actual.offsetTop - el.pistas.clientHeight / 2 : 0;
  marcarHayMas();
  el.btnInsertar.textContent = e.foco === e.puesto ? 'SEGUIR CON ESTE' : 'INSERTAR';
  anunciar(`Casete ${c.nombre}, ${c.canciones.length} estaciones${e.foco === e.puesto ? ', el que está puesto' : ''}`);
}

// La carátula se desvanece abajo solo mientras quedan canciones sin ver.
function marcarHayMas() {
  const l = el.pistas;
  l.classList.toggle('hay-mas', l.scrollTop + l.clientHeight < l.scrollHeight - 4);
}

// Dibuja la pantalla con el casete puesto al frente, antes de que entre.
function prepararCasetes() {
  e.foco = e.puesto;
  pintarCasetes();
  centrar(el.carril, caseteDelMedio(e.foco), 'instant');
}

function abrirCasetes() {
  if (e.insertando || e.abierto) return;
  e.abierto = true;
  history.pushState({ casetes: true }, '');   // para que el botón Atrás cierre esta pantalla en vez de salir de la radio
  sonar('eject');
  el.casetes.inert = false;
  el.radio.inert = true;   // el video sigue sonando detrás
  prepararCasetes();
  el.casetes.classList.add('abierta');
  el.btnEject.setAttribute('aria-expanded', 'true');
}

function ocultarCasetes(sonido = true) {
  if (!e.abierto) return;
  e.abierto = false;
  if (sonido) sonar('tapa-cerrar');
  el.casetes.classList.remove('abierta');
  el.casetes.inert = true;
  el.radio.inert = false;
  el.btnEject.setAttribute('aria-expanded', 'false');
}

function cerrarCasetes(sonido = true) {
  if (!e.abierto) return;
  ocultarCasetes(sonido);
  if (history.state?.casetes) history.back();
}

// Igual que en la PC: insertar no reproduce solo; tocar una canción de la carátula sí.
async function insertar(indice, pista) {
  if (e.insertando) return;
  e.insertando = true;
  try {
    const cambia = indice !== e.puesto;
    if (cambia || pista != null) e.cintaPendiente = true;
    if (cambia) {
      const inicio = performance.now();
      const duracion = sonar('insertar');
      const alFrente = el.fila.children[alCentro(el.carril, el.fila.children)];
      const baja = reducido ? null : alFrente?.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(90px)', opacity: 0 }], { duration: 320, easing: 'cubic-bezier(.5, 0, .75, 0)', fill: 'forwards' });
      await baja?.finished;
      ponerCasete(indice);
      sintonizar(estacionInicial(casetePuesto()), { reproducir: false, sinBarrido: true });
      sonar('tapa-cerrar', { cuando: Math.max(0, duracion - 0.1 - (performance.now() - inicio) / 1000) });
    }
    cerrarCasetes(!cambia);
    if (pista != null) sintonizarAMano(pista);
  } finally { e.insertando = false; }
}

// Los casetes quedan a la derecha de la radio: se traen deslizando el dedo hacia la izquierda (como EJECT) y se
// devuelven deslizándolo hacia la derecha, con la pantalla siguiendo al dedo.
// abre: true para traerlos, false para devolverlos. excluir: zonas donde el dedo en horizontal ya hace otra cosa.
function enlazarLado(zona, abre, excluir) {
  const sentido = abre ? -1 : 1;
  let inicio = null, arrastrando = false, arrastro = false;
  const soltarPantalla = () => { el.casetes.classList.remove('arrastrando'); el.casetes.style.transform = ''; };
  zona.addEventListener('pointerdown', (ev) => {
    arrastrando = arrastro = false;
    inicio = ev.isPrimary && !e.insertando && !ev.target.closest(excluir) ? { x: ev.clientX, y: ev.clientY, t: ev.timeStamp, id: ev.pointerId } : null;
  });
  zona.addEventListener('pointermove', (ev) => {
    if (inicio?.id !== ev.pointerId) return;
    const dx = (ev.clientX - inicio.x) * sentido, dy = Math.abs(ev.clientY - inicio.y);
    if (!arrastrando) {
      if (dy > 12 && dy > Math.abs(dx)) { inicio = null; return; }   // va en vertical: no es este gesto
      if (dx < 14 || dx < dy * 1.4) return;
      arrastrando = arrastro = true;
      if (abre) prepararCasetes();
      el.casetes.classList.add('arrastrando');
    }
    const ancho = el.casetes.offsetWidth, d = Math.min(Math.max(dx, 0), ancho);
    el.casetes.style.transform = `translateX(${abre ? ancho - d : d}px)`;
  });
  zona.addEventListener('pointerup', (ev) => {
    if (inicio?.id !== ev.pointerId || !arrastrando) { inicio = null; return; }
    // Basta un cuarto de pantalla, o un deslizamiento corto y rápido.
    const dx = (ev.clientX - inicio.x) * sentido;
    const completa = dx > el.casetes.offsetWidth / 4 || (dx > 40 && dx / (ev.timeStamp - inicio.t) > .5);
    inicio = null;
    arrastrando = false;
    if (completa) { if (abre) abrirCasetes(); else cerrarCasetes(); }
    soltarPantalla();
    setTimeout(() => { arrastro = false; }, 0);
  });
  zona.addEventListener('pointercancel', () => { if (arrastrando) soltarPantalla(); inicio = null; arrastrando = false; });
  // Un deslizamiento que empezó sobre una tecla o una canción no la pulsa.
  zona.addEventListener('click', (ev) => { if (arrastro) { ev.stopPropagation(); ev.preventDefault(); arrastro = false; } }, true);
}

function enlazarCasetes() {
  el.btnEject.addEventListener('click', abrirCasetes);
  el.btnInsertar.addEventListener('click', () => insertar(e.foco));
  addEventListener('popstate', () => ocultarCasetes());
  enlazarLado(el.radio, true, '.ventana, .lcd, .posicion, .marco');   // ahí el dedo cambia de estación, mueve la barra o el dial
  enlazarLado(el.casetes, false, '.carrusel');                          // ahí cambia de casete
  addEventListener('keydown', (ev) => { if (ev.key === 'Escape') cerrarCasetes(); });
  enlazarGesto(el.suena, { abajo: () => cerrarCasetes() });
  enlazarGesto(el.rotulo, { abajo: () => cerrarCasetes() });

  el.carril.addEventListener('scroll', () => {
    if (!e.abierto || e.insertando) return;
    const i = Number(el.fila.children[alCentro(el.carril, el.fila.children)].dataset.i);
    if (i === e.foco) return;
    e.foco = i;
    sonar('casete-pasar', { unico: true });
    pintarFoco();
  }, { passive: true });
  // Al detenerse en una copia de los extremos se salta a la del medio: se ve igual y se puede seguir sin fin.
  el.carril.addEventListener('scrollend', () => {
    if (!e.abierto || e.insertando) return;
    const k = alCentro(el.carril, el.fila.children), total = e.casetes.length;
    if (k < total || k >= 2 * total) centrar(el.carril, caseteDelMedio(k % total), 'instant');
  });
  el.fila.addEventListener('click', (ev) => {
    const c = ev.target.closest('.cas'); if (!c) return;
    const i = Number(c.dataset.i);
    if (i === e.foco) insertar(i); else centrar(el.carril, c, suave());
  });
  el.pistas.addEventListener('click', (ev) => { const p = ev.target.closest('.pista'); if (p) insertar(e.foco, Number(p.dataset.i)); });
  el.pistas.addEventListener('scroll', marcarHayMas, { passive: true });
}

// ── Eventos ─────────────────────────────────────────────────────────────────

const tecla = (fn) => () => { sonar('tecla'); fn(); };
const trabar = (encendido) => sonar('tecla', encendido ? {} : { tono: 1.18, volumen: 0.7 });

function enlazar() {
  el.btnPlay.addEventListener('click', tecla(alternar));
  el.btnAnterior.addEventListener('click', tecla(anterior));
  el.btnSiguiente.addEventListener('click', tecla(siguiente));
  el.btnBuscar.addEventListener('click', () => { alternarBuscar(); trabar(e.buscar); });
  el.btnRepetir.addEventListener('click', () => { alternarRepetir(); trabar(e.repetir); });
  el.btnExplorar.addEventListener('click', () => { alternarExplorar(); trabar(e.explorar); });

  // Deslizar sobre el video o el LCD cambia de estación; un toque en el video pausa o reproduce.
  const deslizar = { izquierda: () => cambiarEstacion(+1), derecha: () => cambiarEstacion(-1), arrastre: seguirDedo };
  enlazarGesto(el.pantalla, { ...deslizar, toque: tecla(alternar) });
  enlazarGesto(el.lcd, deslizar);

  enlazarDial();
  enlazarBarra();
  enlazarCasetes();

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (e.abierto && !e.insertando) cerrarCasetes(false); }
    else moverAguja(true);
    ajustarCandado();
  });
  addEventListener('resize', () => moverAguja(true));
}

// ── Inicio ──────────────────────────────────────────────────────────────────

async function iniciar() {
  history.replaceState(null, '');   // por si se recargó con los casetes abiertos
  conectar({ pantalla: el.pantalla, pintar, pintarTiempo, anunciar, alSintonizar: moverAguja });
  enlazar();
  try {
    await cargarLista();
  } catch (err) {
    el.titulo.textContent = 'No pude cargar la lista de canciones';
    el.canal.textContent = String(err.message);
    return;
  }
  ponerVolumen(100);   // en el celular el volumen se maneja con los botones del teléfono
  ponerCasete(caseteDeArranque());
  sintonizar(estacionDeArranque(), { reproducir: false, sinBarrido: true });
  setInterval(() => { if (e.fase === 'reproduciendo') pintarTiempo(); }, 500);
}

iniciar();
