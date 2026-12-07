// Estudio FM · el casete dibujado en SVG, compartido por la radio (app.js) y la grabadora (admin.js).
// Carcasa, etiqueta con franjas, ventana con carretes. El papel de la etiqueta lo decide el nombre.

const PAPELES = ['#EFE6D2', '#C9D3DB', '#E3D3B4', '#DCDCD4', '#E6D9D2', '#D3DDD0'];
export const papelDe = (nombre) => PAPELES[[...nombre].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % PAPELES.length];
export const radiosCinta = (p) => ({ izq: 11.5 + 8 * (1 - p), der: 11.5 + 8 * p });   // la cinta pasa de un carrete al otro; el rollo lleno (r 19.5) cabe en la ventana (r 22)

const freqTexto = (c) => c.freq.toFixed(1);
const rangoTexto = (c) => (c.canciones.length ? `${freqTexto(c.canciones[0])}–${freqTexto(c.canciones.at(-1))}` : 'SIN GRABAR');

let contadorCasetes = 0;
// c: { nombre, papel, canciones: [{ freq }] }. progreso: 0 a 1, cuánta cinta pasó al carrete derecho.
export function casete(c, progreso = .35) {
  const r = radiosCinta(progreso);
  const ventana = `v${++contadorCasetes}`;   // id único: varios casetes conviven en la página
  const dientes = (cx) => Array.from({ length: 6 }, (_, k) => `<rect x="${cx - 1.6}" y="79" width="3.2" height="5" rx="1" fill="#2A2C30" transform="rotate(${k * 60} ${cx} 88)"/>`).join('');
  const tornillo = (x, y) => `<circle cx="${x}" cy="${y}" r="4.2" fill="#55595F"/><path d="M${x - 2.4} ${y}h4.8" stroke="#2A2C30" stroke-width="1.2"/>`;
  // Nombres largos: letra y espaciado más chicos, y si ni así caben, se cortan con "…" (el nombre completo está en la carátula y el dial).
  const MAX_NOMBRE = 24;
  const corto = c.nombre.length > MAX_NOMBRE ? `${c.nombre.slice(0, MAX_NOMBRE - 1).trimEnd()}…` : c.nombre;
  const nombre = corto.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
  const tamNombre = corto.length <= 15 ? 19 : Math.max(11, 19 * 15 / corto.length);
  const espaciado = (2 * tamNombre / 19).toFixed(1);
  const total = c.canciones.length;
  return `<svg viewBox="0 0 314 200" role="img" aria-label="Casete ${nombre}">
    <rect x="1" y="1" width="312" height="198" rx="10" fill="#26282C"/>
    <rect x="1.5" y="1.5" width="311" height="197" rx="9.5" fill="none" stroke="#fff" stroke-opacity=".09"/>
    ${tornillo(10, 10)}${tornillo(304, 10)}${tornillo(10, 190)}${tornillo(304, 190)}
    <rect x="18" y="14" width="278" height="124" rx="4" fill="${c.papel}"/>
    <rect x="18" y="52" width="278" height="3.5" fill="#D9B98B"/><rect x="18" y="55.5" width="278" height="3.5" fill="#8A3F1B"/><rect x="18" y="59" width="278" height="3.5" fill="#151618"/>
    <text x="30" y="40" font-family="Archivo" font-weight="800" font-size="${tamNombre.toFixed(1)}" letter-spacing="${espaciado}" fill="#151618">${nombre.toUpperCase()}</text>
    <rect x="262" y="22" width="24" height="24" rx="3" fill="#151618"/><text x="274" y="40" text-anchor="middle" font-family="Archivo" font-weight="800" font-size="17" fill="#ECEEF0">A</text>
    <defs><clipPath id="${ventana}"><rect x="80" y="68" width="154" height="44" rx="22"/></clipPath></defs>
    <rect x="80" y="68" width="154" height="44" rx="22" fill="#111214"/>
    <g clip-path="url(#${ventana})">
      <circle class="pack-i" cx="118" cy="88" r="${r.izq.toFixed(1)}" fill="#4A3426"/>
      <circle class="pack-d" cx="196" cy="88" r="${r.der.toFixed(1)}" fill="#4A3426"/>
      <circle cx="118" cy="88" r="${r.izq.toFixed(1)}" fill="none" stroke="#000" stroke-opacity=".25" class="pack-i"/>
      <circle cx="196" cy="88" r="${r.der.toFixed(1)}" fill="none" stroke="#000" stroke-opacity=".25" class="pack-d"/>
    </g>
    <rect x="80" y="68" width="154" height="44" rx="22" fill="none" stroke="#fff" stroke-opacity=".14"/>
    <path d="M86 75 Q157 66 228 75" stroke="#fff" stroke-opacity=".10" stroke-width="3" fill="none"/>
    <g class="carrete"><circle cx="118" cy="88" r="10" fill="#E9EAEC"/>${dientes(118)}<circle cx="118" cy="88" r="3.4" fill="#2A2C30"/></g>
    <g class="carrete"><circle cx="196" cy="88" r="10" fill="#E9EAEC"/>${dientes(196)}<circle cx="196" cy="88" r="3.4" fill="#2A2C30"/></g>
    <text x="30" y="128" font-family="Archivo" font-weight="700" font-size="10.5" letter-spacing="1.6" fill="#4F555D">${total} ESTACIONES · ${rangoTexto(c)}</text>
    <path d="M62 199 L78 156 H236 L252 199 Z" fill="#1E2023"/>
    <circle cx="102" cy="181" r="6" fill="#0E0F11"/><circle cx="212" cy="181" r="6" fill="#0E0F11"/>
    <rect x="138" y="170" width="10" height="10" rx="2" fill="#0E0F11"/><rect x="166" y="170" width="10" height="10" rx="2" fill="#0E0F11"/>
  </svg>`;
}
