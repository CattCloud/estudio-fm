// Estudio FM · reglas de songs.json, sin interfaz.
//
//   - Cada casete tiene su dial: la frecuencia de cada canción es 88.1 + paso × n. El paso es 1.2
//     y baja solo si las canciones no caben hasta 108.0 (23 canciones → 0.9). Nunca sube.
//   - Una canción nueva toma la frecuencia libre más baja de su casete. Las demás conservan la suya;
//     solo si el paso tiene que bajar se reparte de nuevo el casete entero, en su orden.
//   - Un casete existe mientras tenga canciones: si se queda sin ninguna, desaparece de "grupos".
//   - Un mismo video solo puede estar en un casete.
//   - "corto" es el nombre del dial. Se propone del título y se puede cambiar.

export const FREQ_INICIO = 881;    // décimas de MHz: 88.1
export const FREQ_PASO = 12;       // 1.2 MHz
export const FREQ_MAXIMA = 1080;   // 108.0, tope de la banda FM
export const GRUPO_SUELTAS = 'General';
export const MAX_NOMBRE_CASETE = 30;

// Canciones que suenan desde audios/ y escenas/ (YouTube no deja incrustarlas). Agregar una exige bajar su audio a mano.
export const LOCALES = new Set(['GlmwkPdkaN4', 'LQrKQVAQ_Q4', 'FNSPlshRE_k', 'MortalsLoop']);
// Las que no existen en YouTube (audio armado a mano): su portada es escenas/<id>.jpg.
export const PROPIAS = new Set(['MortalsLoop']);

const aDecimas = (f) => Math.round(f * 10);
const aFreq = (d) => d / 10;

// ── Enlaces y textos ───────────────────────────────────────────────────────

export function idDeVideo(texto) {
  const t = String(texto ?? '').trim();
  if (/^[\w-]{11}$/.test(t)) return t;   // el id suelto también vale
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
    const host = u.hostname.replace(/^(www|m|music)\./, '');
    let id = null;
    if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
    else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (u.pathname === '/watch') id = u.searchParams.get('v');
      else id = u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{11})/)?.[1];
    }
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

// Nombre del dial propuesto a partir del título: lo que va antes del primer guion, barra, paréntesis o corchete.
export function cortoDe(titulo) {
  let t = String(titulo ?? '').split(/\s+[-–—|·]\s+|\s*\/\/\s*|\s+[(\[]/)[0].trim();
  if (t.length > 26) t = `${t.slice(0, 25).replace(/\s+\S*$/, '')}…`;
  return t;
}

export const formato = (s) => {
  if (s == null) return 'EN VIVO';
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), seg = Math.floor(s % 60);
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(seg).padStart(2, '0')}` : `${m}:${String(seg).padStart(2, '0')}`;
};

export const nombreFrecuencia = (f) => f.toFixed(1);

// ── Consultas ──────────────────────────────────────────────────────────────

// Casetes en su orden, solo los que tienen canciones, con las canciones por frecuencia.
export function casetesDe(datos) {
  const porNombre = new Map();
  for (const c of datos.canciones) {
    const nombre = c.grupo ?? GRUPO_SUELTAS;
    if (!porNombre.has(nombre)) porNombre.set(nombre, []);
    porNombre.get(nombre).push(c);
  }
  const orden = (datos.grupos ?? []).map((g) => g.nombre).filter((n) => porNombre.has(n));
  for (const n of porNombre.keys()) if (!orden.includes(n)) orden.push(n);
  return orden.map((nombre) => ({ nombre, canciones: porNombre.get(nombre).sort((a, b) => a.freq - b.freq) }));
}

export const buscar = (datos, id) => datos.canciones.find((c) => c.id === id) ?? null;

// null si el nombre sirve para un casete nuevo; si no, el motivo.
export function errorDeNombre(datos, nombre) {
  const n = String(nombre ?? '').trim();
  if (!n) return 'ESCRIBE UN NOMBRE';
  if (n.length > MAX_NOMBRE_CASETE) return `MÁXIMO ${MAX_NOMBRE_CASETE} LETRAS`;
  if (casetesDe(datos).some((c) => c.nombre.toLowerCase() === n.toLowerCase())) return 'YA HAY UN CASETE CON ESE NOMBRE';
  return null;
}

// ── Frecuencias ────────────────────────────────────────────────────────────

function pasoPara(n) {
  if (n <= 1) return FREQ_PASO;
  return Math.max(1, Math.min(FREQ_PASO, Math.floor((FREQ_MAXIMA - FREQ_INICIO) / (n - 1))));
}

const pasoPrevioDe = (datos, nombre) => {
  const g = datos.grupos?.find((x) => x.nombre === nombre);
  return g ? aDecimas(g.paso) : FREQ_PASO;
};

// Qué frecuencia tocaría una canción más en el casete `nombre` (existente o nuevo).
// → { freq, paso (décimas), reparte (¿hay que repartir de nuevo el casete?), pasoAnterior }
export function planFrecuencia(datos, nombre) {
  const items = datos.canciones.filter((c) => (c.grupo ?? GRUPO_SUELTAS) === nombre).sort((a, b) => a.freq - b.freq);
  const pasoAnterior = pasoPrevioDe(datos, nombre);
  const paso = Math.min(pasoAnterior, pasoPara(items.length + 1));
  const enRejilla = items.every((i) => {
    const d = aDecimas(i.freq);
    return d >= FREQ_INICIO && d <= FREQ_MAXIMA && (d - FREQ_INICIO) % paso === 0;
  });
  const ocupadas = new Set(enRejilla ? items.map((i) => (aDecimas(i.freq) - FREQ_INICIO) / paso) : items.map((_, k) => k));
  let k = 0;
  while (ocupadas.has(k)) k++;
  return { freq: aFreq(FREQ_INICIO + paso * k), paso, reparte: !enRejilla, pasoAnterior };
}

// ── Cambios: reciben el songs.json y devuelven uno nuevo (o lanzan Error con el motivo) ──────

const ficha = (c) => ({
  id: c.id, grupo: c.grupo, freq: c.freq, titulo: c.titulo, corto: c.corto,
  canal: c.canal, duracion: c.duracion, envivo: c.envivo,
});

// Deja songs.json ordenado y con "grupos" al día: casetes con canciones, en su orden, con su paso.
function cerrar(datos, pasos) {
  const orden = casetesDe(datos).map((c) => c.nombre);
  const posicion = (n) => orden.indexOf(n);
  datos.canciones = datos.canciones
    .map(ficha)
    .sort((a, b) => posicion(a.grupo) - posicion(b.grupo) || a.freq - b.freq);
  datos.grupos = orden.map((nombre) => ({ nombre, paso: aFreq(pasos.get(nombre) ?? FREQ_PASO) }));
  datos.actualizado = new Date().toISOString();
  return datos;
}

function pasosDe(datos) {
  return new Map((datos.grupos ?? []).map((g) => [g.nombre, aDecimas(g.paso)]));
}

// Pone la canción `c` en el casete `grupo`: toma su frecuencia y, si el paso baja, reparte de nuevo el casete.
function colocar(datos, pasos, c, grupo) {
  const plan = planFrecuencia(datos, grupo);
  if (plan.reparte) {
    datos.canciones.filter((x) => x.grupo === grupo).sort((a, b) => a.freq - b.freq)
      .forEach((x, k) => { x.freq = aFreq(FREQ_INICIO + plan.paso * k); });
  }
  pasos.set(grupo, plan.paso);
  c.grupo = grupo;
  c.freq = plan.reparte ? planFrecuencia(datos, grupo).freq : plan.freq;
  datos.canciones.push(c);
}

export function agregar(datos, { id, grupo, titulo, corto, canal, duracion, envivo }) {
  const previa = buscar(datos, id);
  if (previa) throw new Error(`Ya está en el casete "${previa.grupo}" (${nombreFrecuencia(previa.freq)}).`);
  if (!grupo) throw new Error('Falta el casete.');
  const nd = structuredClone(datos);
  const pasos = pasosDe(nd);
  colocar(nd, pasos, { id, titulo, corto, canal, duracion: envivo ? null : duracion, envivo: !!envivo }, grupo);
  return cerrar(nd, pasos);
}

export function borrar(datos, id) {
  if (!buscar(datos, id)) throw new Error('Esa canción ya no está en la lista.');
  const nd = structuredClone(datos);
  nd.canciones = nd.canciones.filter((c) => c.id !== id);
  return cerrar(nd, pasosDe(nd));
}

export function mover(datos, id, destino) {
  const c = buscar(datos, id);
  if (!c) throw new Error('Esa canción ya no está en la lista.');
  if (c.grupo === destino) throw new Error('Ya está en ese casete.');
  if (!casetesDe(datos).some((x) => x.nombre === destino)) throw new Error(`No existe el casete "${destino}".`);
  const nd = structuredClone(datos);
  const mia = nd.canciones.find((x) => x.id === id);
  nd.canciones = nd.canciones.filter((x) => x.id !== id);
  const pasos = pasosDe(nd);
  colocar(nd, pasos, mia, destino);   // conserva título y nombre corto; la frecuencia es nueva
  return cerrar(nd, pasos);
}

export const serializar = (datos) => `${JSON.stringify(datos, null, 2)}\n`;
