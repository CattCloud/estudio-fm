// Estudio FM · Aprender · interfaz (PC y celular comparten este archivo; cada uno tiene su HTML y su CSS).
import { e, conectar, cargarVideos, poner, vecina, alternar, buscarEn, ponerVel, ponerVolumen, progreso, bloqueada, cajonDe } from './aprender-motor.js?v=2';
import { cajon } from './cajon.js?v=1';

const $ = (q) => document.querySelector(q);
const $$ = (q) => [...document.querySelectorAll(q)];
const movil = document.body.dataset.equipo === 'movil';
const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
const HUECOS = 5;
const [ANCHO, ALTO] = movil ? [407, 188] : [518, 216];

const formato = (s) => {
  s = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), seg = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${seg}` : `${m}:${seg}`;
};
const esc = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const poner1 = (sel, texto) => $$(sel).forEach((x) => { if (x.textContent !== texto) x.textContent = texto; });
const html = (x, contenido) => { if (x && x.dataset.html !== contenido) { x.dataset.html = contenido; x.innerHTML = contenido; } };

let ver = 0;             // cajón que se está mirando (no tiene que ser el de la cinta puesta)
let enRanura = null;     // cinta dibujada en la ranura
let arrastrando = false; // barra de posición

// ── Estante y videocasetera ─────────────────────────────────────────────────

function estado(v) {
  if (bloqueada(v)) return 'No se puede ver';
  const p = progreso(v);
  return p.fin ? 'Terminado' : p.pos >= 5 ? `Vas en ${formato(p.pos)}` : '';
}
const etiqueta = (v, extra) => `<span class="et"><span class="nom">${esc(v.corto)}</span><small>${extra}</small></span>`;

function pintarEstante() {
  const c = e.cajones[ver];
  const huecos = c.videos.map((v) => (v === e.puesto
    ? '<div class="hueco"><p class="vacio">En la videocasetera</p></div>'
    : `<div class="hueco"><button type="button" class="lomo${bloqueada(v) ? ' rota' : ''}" data-cinta="${v.id}" style="--c:${c.color}" title="${esc(v.titulo)}">${etiqueta(v, `${formato(v.duracion)}${estado(v) ? `<br>${estado(v)}` : ''}`)}</button></div>`));
  while (huecos.length < HUECOS) huecos.push('<div class="hueco"></div>');
  html($('#pila'), huecos.join(''));
}

function pintarRanura() {
  const p = $('#puesta'), v = e.puesto;
  if (v === enRanura) return;
  const sacar = enRanura !== null;
  enRanura = v;
  const dibujar = () => {
    p.hidden = !enRanura;
    if (!enRanura) return;
    p.style.setProperty('--c', e.cajones[cajonDe(enRanura)].color);
    p.innerHTML = etiqueta(enRanura, movil ? '' : esc(e.cajones[cajonDe(enRanura)].nombre));
  };
  if (reducido || !sacar) return dibujar();
  const fuera = `translateY(${movil ? 80 : 130}px) scale(1.05)`;
  p.animate([{ transform: 'none' }, { transform: fuera }], { duration: 220, easing: 'ease-in' }).finished.then(() => {
    dibujar();
    p.animate([{ transform: fuera }, { transform: 'none' }], { duration: 540, easing: 'cubic-bezier(.16,1,.3,1)' });
  });
}

const MENSAJES = { vacio: 'ELIGE UNA CINTA', listo: 'PULSA PLAY', cargando: 'CARGANDO', pausa: 'PAUSA', terminado: 'FIN DE LA CINTA' };
const ESTADOS = { vacio: 'SIN CINTA', listo: 'STOP', cargando: 'CARGANDO', reproduciendo: 'PLAY', pausa: 'PAUSA', terminado: 'FIN', bloqueado: 'SIN SEÑAL', error: 'SIN SEÑAL' };

function pintarTiempo() {
  const d = e.puesto ? e.duracion : 0;
  poner1('[data-t]', formato(e.tiempo));
  poner1('[data-total]', formato(d));
  const barra = $('#pos');
  barra.max = String(Math.max(1, Math.floor(d)));
  barra.disabled = !e.puesto;
  if (!arrastrando) barra.value = String(Math.floor(e.tiempo));
  barra.style.setProperty('--p', d ? (barra.value / d) * 100 : 0);
  barra.setAttribute('aria-valuetext', `${formato(barra.value)} de ${formato(d)}`);
}

function pintar() {
  const sonando = e.fase === 'reproduciendo';
  document.body.dataset.sonando = sonando ? 'si' : 'no';
  $('#pantalla').dataset.fase = e.fase;
  poner1('#cub-msg', e.mensaje || MENSAJES[e.fase] || '');
  poner1('#cub-titulo', e.puesto ? e.puesto.titulo : '');
  poner1('#est', ESTADOS[e.fase]);
  poner1('[data-titulo]', e.puesto ? e.puesto.corto : 'Sin cinta');
  poner1('[data-vel]', `${e.vel.toFixed(2)}×`);
  const activo = sonando || e.fase === 'cargando';
  $$('[data-play]').forEach((b) => {
    b.querySelector('use').setAttribute('href', activo ? '#i-pausa' : '#i-play');
    b.setAttribute('aria-label', activo ? 'Pausar' : 'Reproducir');
    b.setAttribute('aria-pressed', String(activo));
    b.disabled = !e.puesto;
  });
  $$('[data-prev],[data-next]').forEach((b) => { b.disabled = !e.puesto; });
  const vel = $('#vel');
  vel.value = String(e.vel);
  vel.setAttribute('aria-valuetext', `${e.vel.toFixed(2)}×`);
  $$('.marcas button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.v === e.vel)));
  pintarTiempo();
  pintarRanura();
  pintarEstante();
}

// ── Cajón en bucle ──────────────────────────────────────────────────────────
// Se dibujan tres: el anterior, el que se mira y el siguiente. Así funciona con 2 cajones (el otro asoma por ambos lados) y con 1 no gira.

const carr = $('#carr');
const cinta = document.createElement('div');
cinta.className = 'tira';
carr.append(cinta);
let girando = false;

function dibujarCarr() {
  const n = e.cajones.length;
  const lados = n > 1 ? [-1, 0, 1] : [0];
  cinta.innerHTML = lados.map((k) => `<div class="ob" style="left:${k * 100}%"${k ? ' aria-hidden="true"' : ''}>${cajon(e.cajones[(ver + k + n) % n], ANCHO, ALTO)}</div>`).join('');
  cinta.style.transform = '';
  carr.setAttribute('aria-label', `Cajón ${e.cajones[ver].nombre}. ${n > 1 ? 'Desliza para cambiar de tema' : ''}`);
  carr.classList.toggle('solo', n < 2);
  $$('[data-gira]').forEach((b) => { b.disabled = n < 2; });
}

function girar(d, desde = 0) {
  const n = e.cajones.length;
  if (n < 2 || girando) return;
  girando = true;
  const hasta = -d * carr.offsetWidth;
  const anim = cinta.animate([{ transform: `translateX(${desde}px)` }, { transform: `translateX(${hasta}px)` }], { duration: reducido ? 0 : 360, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'forwards' });
  anim.finished.then(() => {
    ver = (ver + d + n) % n;
    dibujarCarr();
    anim.cancel();
    pintarEstante();
    $('#pila').scrollTop = 0;
    poner1('#estado-sr', `Cajón ${e.cajones[ver].nombre}`);
    girando = false;
  });
}

function gestoDelCajon() {
  let x0 = null, dx = 0;
  carr.addEventListener('pointerdown', (ev) => {
    ev.stopPropagation();   // en el celular no mueve las ventanas
    if (e.cajones.length < 2 || girando) return;
    x0 = ev.clientX; dx = 0;
    carr.setPointerCapture(ev.pointerId);
  });
  carr.addEventListener('pointermove', (ev) => {
    if (x0 === null) return;
    dx = (ev.clientX - x0) / (carr.getBoundingClientRect().width / carr.offsetWidth);   // la escena de PC va escalada
    cinta.style.transform = `translateX(${dx}px)`;
  });
  const soltar = () => {
    if (x0 === null) return;
    x0 = null;
    if (Math.abs(dx) > 40) girar(dx < 0 ? 1 : -1, dx);
    else cinta.style.transform = '';
  };
  carr.addEventListener('pointerup', soltar);
  carr.addEventListener('pointercancel', soltar);
}

// ── Controles ───────────────────────────────────────────────────────────────

function escuchar() {
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.matches('[data-play]')) alternar();
    else if (b.matches('[data-prev]')) vecina(-1);
    else if (b.matches('[data-next]')) vecina(+1);
    else if (b.dataset.paso) ponerVel(e.vel + +b.dataset.paso);
    else if (b.dataset.v) ponerVel(+b.dataset.v);
    else if (b.dataset.gira) girar(+b.dataset.gira);
    else if (b.dataset.cinta) {
      const v = e.cajones[ver].videos.find((x) => x.id === b.dataset.cinta);
      poner(v);
      poner1('#estado-sr', `Cinta puesta: ${v.titulo}`);
      document.dispatchEvent(new CustomEvent('cinta-puesta'));
    }
  });
  const barra = $('#pos');
  barra.addEventListener('input', () => { arrastrando = true; e.tiempo = +barra.value; pintarTiempo(); });
  barra.addEventListener('change', () => { arrastrando = false; buscarEn(+barra.value); });
  $('#vel').addEventListener('input', (ev) => ponerVel(+ev.target.value));
  const vol = $('#vol');
  if (vol) {
    vol.value = String(e.volumen);
    const pintarVol = () => vol.style.setProperty('--p', vol.value);
    vol.addEventListener('input', () => { ponerVolumen(+vol.value); pintarVol(); });
    pintarVol();
  }
  addEventListener('keydown', (ev) => {
    if (ev.altKey || ev.ctrlKey || ev.metaKey || ev.target.matches('input')) return;
    if (ev.code === 'Space' && !ev.target.matches('button, a')) { ev.preventDefault(); alternar(); }
    else if (ev.key === 'ArrowLeft') girar(-1);
    else if (ev.key === 'ArrowRight') girar(1);
    else if (vol && (ev.key === 'ArrowUp' || ev.key === 'ArrowDown')) {
      ev.preventDefault();
      vol.value = String(+vol.value + (ev.key === 'ArrowUp' ? 5 : -5));
      vol.dispatchEvent(new Event('input'));
    }
  });
}

// La pantalla del celular no se apaga mientras suena.
let vela = null;
async function cuidarPantalla() {
  const quiere = movil && e.fase === 'reproduciendo' && !document.hidden;
  if (quiere && !vela && 'wakeLock' in navigator) {
    try { vela = await navigator.wakeLock.request('screen'); vela.addEventListener('release', () => { vela = null; }); } catch { vela = null; }
  } else if (!quiere && vela) { vela.release(); vela = null; }
}

// ── Arranque ────────────────────────────────────────────────────────────────

conectar({
  pantalla: $('#pantalla'),
  pintar: () => { pintar(); cuidarPantalla(); },
  pintarTiempo,
  anunciar: (t) => poner1('#estado-sr', t),
}, { volumen: movil ? 100 : null });

if (!movil) {
  const escalar = () => {
    const s = Math.min(innerWidth / 1920, innerHeight / 1050);
    $('#escena').style.setProperty('--escala', s.toFixed(4));
    $('#escena').style.setProperty('--ancho', `${Math.max(1920, innerWidth / s).toFixed(1)}px`);
  };
  addEventListener('resize', escalar);
  escalar();
}

try {
  await Promise.all([cargarVideos(), document.fonts.load('800 20px Archivo')]);
  ver = e.puesto ? cajonDe(e.puesto) : 0;
  escuchar();
  gestoDelCajon();
  dibujarCarr();
  pintar();
  document.dispatchEvent(new CustomEvent('cintas-listas', { detail: { hayCinta: !!e.puesto } }));
} catch (err) {
  console.warn('[aprender]', err);
  poner1('#cub-msg', 'NO PUDE LEER LAS CINTAS');
  poner1('#cub-titulo', 'Revisa la conexión y recarga la página.');
}

if (movil && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
