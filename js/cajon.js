// Estudio FM · Aprender · el cajón de madera con placa metálica (diseño aprobado). Todo sale de nombre, color, cintas y minutos.
let uid = 0;
const medir = document.createElement('canvas').getContext('2d');
const esc = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const ancho = (t, px) => (medir.font = `800 ${px}px Archivo`, medir.measureText(t).width);

// Encaja el nombre en 1 o 2 líneas al mayor tamaño posible; si ni así cabe, corta con "…".
function encajar(t, w, max, min, alto) {
  const p = t.trim().split(/\s+/), op = [[t.trim()]];
  for (let i = 1; i < p.length; i++) op.push([p.slice(0, i).join(' '), p.slice(i).join(' ')]);
  let mejor = null;
  for (const l of op) {
    const px = Math.min(max, alto / (l.length * 1.02), ...l.map((x) => (w / ancho(x, 1000)) * 1000));
    if (!mejor || px > mejor.px + .5) mejor = { l, px };
  }
  if (mejor.px < min) {
    mejor.px = min;
    mejor.l = mejor.l.map((x) => { while (ancho(x, min) > w && x.length > 2) x = `${x.replace(/.…?$/, '')}…`; return x; });
  }
  return mejor;
}

const duracion = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`);

export function cajon({ nombre, color, videos }, W, H) {
  const id = `c${++uid}`;
  const cintas = videos.length, minutos = Math.round(videos.reduce((a, v) => a + v.duracion, 0) / 60);
  const cuantas = cintas === 1 ? '1 cinta' : `${cintas} cintas`;
  const y = H * .36, w = W * .68, x = (W - w) / 2, h = H * .46, py = y + H * .09;
  const m = encajar(nombre, w - 60, H * .17, 15, H * .25);
  const n = Math.min(12, cintas), t = Math.min(34, (W - 32) / n - 4), x0 = (W - n * (t + 4)) / 2;
  let lomos = '';
  for (let i = 0; i < n; i++) {
    const a = x0 + i * (t + 4);
    lomos += `<rect x="${a}" y="14" width="${t}" height="${y}" rx="2" fill="url(#l${id})"/><rect x="${a + t * .14}" y="24" width="${t * .72}" height="${y}" fill="#F3EEE3"/><rect x="${a + t * .14}" y="24" width="${t * .72}" height="13" fill="${color}"/>`;
  }
  const tornillo = (cx, cy) => `<circle cx="${cx}" cy="${cy}" r="4.2" fill="#6E737A"/><path d="M${cx - 2.4} ${cy}h4.8" stroke="#2A2C30" stroke-width="1.2"/>`;
  const nombres = m.l.map((l, i) => `<text x="${W / 2}" y="${(py + h * .36 - (m.l.length - 1) * m.px * .51 + m.px * .35 + i * m.px * 1.02).toFixed(1)}" text-anchor="middle" font-family="Archivo" font-weight="800" font-size="${m.px.toFixed(1)}" fill="#151618">${esc(l)}</text>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(nombre)}, ${cuantas}">
<defs><linearGradient id="h${id}" x2="0" y2="1"><stop stop-opacity=".55"/><stop offset=".3" stop-opacity="0"/></linearGradient>
<linearGradient id="l${id}"><stop stop-color="#44474D"/><stop offset=".3" stop-color="#2A2C30"/><stop offset="1" stop-color="#121315"/></linearGradient>
<linearGradient id="P${id}" x2="0" y2="1"><stop stop-color="#F7F8F9"/><stop offset=".5" stop-color="#D3D7DC"/><stop offset="1" stop-color="#9AA0A8"/></linearGradient>
<linearGradient id="M${id}" x2="0" y2="1"><stop stop-color="#A5552B"/><stop offset=".6" stop-color="#8A3F1B"/><stop offset="1" stop-color="#733315"/></linearGradient></defs>
<rect width="${W}" height="${H}" fill="#5B2A12"/><rect x="8" y="7" width="${W - 16}" height="${H}" rx="3" fill="#1C0C07"/>${lomos}<rect x="8" y="7" width="${W - 16}" height="${y}" fill="url(#h${id})"/><rect y="${y - 5}" width="${W}" height="8" fill="#000" opacity=".35"/><rect y="${y}" width="${W}" height="${H - y}" fill="url(#M${id})"/><path d="M0 ${y + 1.5}h${W}" stroke="#D08A58" stroke-width="3"/>
<g stroke="#000" stroke-opacity=".12" stroke-width="1.5" fill="none"><path d="M0 ${y + H * .17}Q${W * .3} ${y + H * .12} ${W} ${y + H * .19}M0 ${y + H * .36}Q${W * .5} ${y + H * .42} ${W} ${y + H * .34}M0 ${y + H * .53}Q${W * .7} ${y + H * .49} ${W} ${y + H * .55}"/></g>
<rect x="${x}" y="${py + 4}" width="${w}" height="${h}" rx="5" fill="#000" opacity=".28"/><rect x="${x}" y="${py}" width="${w}" height="${h}" rx="5" fill="url(#P${id})" stroke="#151618" stroke-opacity=".6" stroke-width="1.5"/>${tornillo(x + 13, py + h / 2)}${tornillo(x + w - 13, py + h / 2)}${nombres}
<rect x="${x + 30}" y="${py + h * .665}" width="${w - 60}" height="${h * .075}" rx="1.5" fill="${color}" stroke="#151618" stroke-opacity=".45"/><text x="${W / 2}" y="${py + h * .9}" text-anchor="middle" font-family="Archivo" font-weight="700" font-size="${H * .072}" fill="#3E434A">${cuantas} · ${duracion(minutos)}</text><path d="M0 ${H - 1.5}h${W}" stroke="#000" stroke-opacity=".35" stroke-width="3"/></svg>`;
}
