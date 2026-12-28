// Estudio FM · transición MÚSICA ↔ APRENDER: «la pantalla se queda».
// Salida: la pantalla se apaga, el mueble se recoge hacia el vidrio y las piezas salen por su borde más cercano.
// Llegada (en la otra página): el vidrio viaja a su sitio nuevo, se enciende y entran las piezas.
// Son dos páginas: el sitio del vidrio viaja en sessionStorage. Con movimiento reducido no se hace nada.

const CLAVE = 'estudiofm.transicion';
const SALE = 'cubic-bezier(.5,0,.75,.2)', ENTRA = 'cubic-bezier(.16,1,.3,1)', VIAJE = 'cubic-bezier(.65,0,.2,1)';
const movil = !document.getElementById('escena');
const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Piezas de las cuatro páginas y el borde por el que salen. Las que una página no tiene, se ignoran.
const PIEZAS = movil ? [
  ['.lcd', [1, 0]], ['.ficha', [-1, 0]], ['.posicion', [1, 0]], ['.transporte', [0, 1]], ['.modos', [0, 1]], ['.radio > .marco', [0, 1]],
  ['.vcr', [0, 1]], ['.suena', [1, 0]], ['.v .carr', [1, 0]], ['.pila', [0, 1]],
] : [
  ['.pletina', [-1, 0]], ['.volumen', [-1, 0]], ['.placa h1', [0, 1]], ['.placa .jp', [0, 1]], ['.placa .secciones', [0, 1]], ['.marca .sel', [1, 0]], ['.acceso', [0, 1]],
  ['.lcd', [1, 0]], ['.lateral .ficha', [1, 0]], ['.avance', [1, 0]], ['.lateral .teclas', [1, 0]], ['.caja-dial', [0, 1]],
  ['.vcr', [0, 1]], ['.ranura', [0, 1]], ['.vfd', [0, 1]], ['.barra-pos', [0, 1]], ['.transporte', [0, 1]], ['.rot-vel', [0, 1]], ['.velocidad', [0, 1]],
  ['.marca h1', [1, 0]], ['.giro', [1, 0]], ['.pila', [1, 0]],
];
const MUEBLE = movil ? '.radio > .ventana, .tele' : '.ventana, .tele, .tubo';   // lo que envuelve al vidrio
const ADORNOS = movil ? '.tele-pie' : '.rejilla, .mandos-tv, .marca-tv';

const todos = (s) => [...document.querySelectorAll(s)].filter((x) => x.getClientRects().length);
const enVista = (r) => r && r.width > 0 && r.left + r.width / 2 > 0 && r.left + r.width / 2 < innerWidth && r.top + r.height / 2 > 0 && r.top + r.height / 2 < innerHeight;
const vidrioReal = () => { const r = document.getElementById('pantalla')?.getBoundingClientRect(); return enVista(r) ? r : null; };
const caja = (r) => ({ left: `${r.x}px`, top: `${r.y}px`, width: `${r.width}px`, height: `${r.height}px` });
const anima = (x, k, ms, o = {}) => x.animate(k, { duration: ms, fill: 'both', ...o });
const fin = (xs) => Promise.all(xs.map((a) => a.finished.catch(() => {})));

// Recorta un elemento hasta el rectángulo del vidrio (en sus propias unidades: en PC la escena va escalada).
function recorte(x, v) {
  const r = x.getBoundingClientRect(), s = r.width / x.offsetWidth || 1;
  const n = (d) => `${(d / s).toFixed(1)}px`;
  return `inset(${n(v.top - r.top)} ${n(r.right - v.right)} ${n(r.bottom - v.bottom)} ${n(v.left - r.left)} round 20px)`;
}
const ENTERO = 'inset(-60px -60px -60px -60px round 0px)';   // con margen: no corta las sombras

function crearVidrio(r) {
  const v = document.createElement('div');
  v.className = 'vidrio-viaje';
  v.setAttribute('aria-hidden', 'true');
  Object.assign(v.style, caja(r));
  v.append(document.createElement('i'));
  document.body.append(v);
  return v;
}

// Salida o entrada de las piezas, con un leve escalonado.
function piezas(entra) {
  const xs = PIEZAS.flatMap(([s, d]) => todos(s).map((x) => [x, d]));
  const lista = xs.map(([x, [dx, dy]]) => {
    const r = x.getBoundingClientRect(), s = r.width / x.offsetWidth || 1;
    const fx = dx < 0 ? -(r.right + 40) / s : dx > 0 ? (innerWidth - r.left + 40) / s : 0;
    const fy = dy > 0 ? (innerHeight - r.top + 40) / s : 0;
    return [x, `${fx.toFixed(0)}px ${fy.toFixed(0)}px`];
  });
  const n = lista.length;
  return lista.map(([x, fuera], i) => anima(x, entra ? [{ translate: fuera }, { translate: '0px 0px' }] : [{ translate: '0px 0px' }, { translate: fuera }],
    entra ? 460 : 280, { delay: (entra ? i : n - 1 - i) * (entra ? 22 : 8), easing: entra ? ENTRA : SALE }));
}

// ── Salida ───────────────────────────────────────────────────────────────────

let saliendo = false;
async function salir(destino) {
  saliendo = true;
  dispatchEvent(new CustomEvent('seccion-salida', { detail: 420 }));   // los motores bajan el volumen
  const r = vidrioReal();
  const animas = piezas(false);
  if (r) {
    const v = crearVidrio(r);
    animas.push(anima(v, [{ opacity: 0 }, { opacity: 1 }], 80));
    animas.push(anima(v.firstChild, [{ transform: 'scale(1,.5)', opacity: .25 }, { transform: 'scale(1,.006)', opacity: 1, offset: .5 }, { transform: 'scale(.01,.006)', opacity: 0 }], 260, { easing: 'ease-out' }));
    for (const x of todos(MUEBLE)) animas.push(anima(x, [{ clipPath: ENTERO, opacity: 1 }, { clipPath: recorte(x, r), opacity: 1, offset: .9 }, { clipPath: recorte(x, r), opacity: 0 }], 260, { delay: 60, easing: SALE }));
    for (const x of todos(ADORNOS)) animas.push(anima(x, [{ opacity: 1 }, { opacity: 0 }], 180));
  }
  await fin(animas);
  try { sessionStorage.setItem(CLAVE, JSON.stringify({ t: Date.now(), r: r && { x: r.x, y: r.y, width: r.width, height: r.height } })); } catch { /* sin almacenamiento: llega sin animación */ }
  location.href = destino;
}

addEventListener('click', (ev) => {
  const a = ev.target.closest?.('.secciones a, .sel a');
  if (!a) return;
  if (a.hasAttribute('aria-current')) { ev.preventDefault(); return; }
  if (reducido || ev.button || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return;
  ev.preventDefault();
  if (!saliendo) salir(a.href);
});

// Al volver con «Atrás», el navegador restaura la página como quedó: se deshace la salida.
addEventListener('pageshow', (ev) => {
  if (!ev.persisted) return;
  saliendo = false;
  document.getAnimations().forEach((a) => a.cancel());
  document.querySelectorAll('.vidrio-viaje').forEach((x) => x.remove());
  dispatchEvent(new CustomEvent('seccion-salida', { detail: 0 }));
});

// ── Llegada ──────────────────────────────────────────────────────────────────

// Espera a que la página haya dibujado sus estaciones o su cajón.
function lista() {
  return new Promise((ok) => {
    const limite = performance.now() + 1500;
    const mirar = () => (document.querySelector('#banda > li, #carr .ob') || performance.now() > limite ? ok() : setTimeout(mirar, 40));
    mirar();
  });
}

async function llegar(origen) {
  const viajero = origen ? crearVidrio(origen) : null;
  document.documentElement.classList.remove('con-vidrio');   // lo releva el vidrio de verdad
  await lista();
  await new Promise((ok) => setTimeout(ok, 30));
  const r = vidrioReal();
  const muebles = todos(MUEBLE), adornos = todos(ADORNOS);
  let animas = [];
  let v = viajero;
  if (r) {
    // todo lo que aún no entra queda retenido en su punto de partida
    const retenidos = [...muebles, ...adornos].map((x) => anima(x, [{ opacity: 0 }, { opacity: 0 }], 1));
    const entradas = piezas(true);
    entradas.forEach((a) => a.pause());
    document.documentElement.classList.remove('llegando');
    if (!v) v = crearVidrio(r);
    await fin([anima(v, [caja(origen ?? r), caja(r)], 360, { easing: VIAJE })]);
    retenidos.forEach((a) => a.cancel());
    entradas.forEach((a) => a.play());
    animas = entradas;
    for (const x of muebles) animas.push(anima(x, [{ clipPath: recorte(x, r) }, { clipPath: ENTERO }], 420, { easing: ENTRA }));
    for (const x of adornos) animas.push(anima(x, [{ opacity: 0 }, { opacity: 1 }], 300, { delay: 140 }));
    animas.push(anima(v.firstChild, [{ transform: 'scale(.01,.006)', opacity: 1 }, { transform: 'scale(1,.006)', opacity: 1, offset: .45 }, { transform: 'scale(1,1)', opacity: .12 }], 300, { delay: 120, easing: 'ease-out' }));
    animas.push(anima(v, [{ opacity: 1 }, { opacity: 0 }], 160, { delay: 400 }));
  } else {
    animas = piezas(true);
    document.documentElement.classList.remove('llegando');
    if (v) animas.push(anima(v, [{ opacity: 1 }, { opacity: 0 }], 220));
  }
  await fin(animas);
  animas.forEach((a) => a.cancel());   // sin retener estilos: la página queda como siempre
  v?.remove();
}

function pendiente() {
  let d = null;
  try { d = JSON.parse(sessionStorage.getItem(CLAVE) || 'null'); sessionStorage.removeItem(CLAVE); } catch { /* sin almacenamiento */ }
  return d && Date.now() - d.t < 5000 ? d : null;
}
const llegada = pendiente();
if (llegada && !reducido) llegar(llegada.r && DOMRect.fromRect(llegada.r));
else document.documentElement.classList.remove('llegando', 'con-vidrio');
