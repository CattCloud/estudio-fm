// Estudio FM · Aprender · celular: dos ventanas lado a lado. Dedo a la izquierda trae el estante; a la derecha, el reproductor.
const riel = document.querySelector('.riel');
const ventanas = [...riel.children];
let ven = 0, x0 = null, y0 = 0, dx = 0, arrastra = false, tragar = false;

function ir(n, sinTransicion = false) {
  ven = n;
  riel.classList.toggle('arrastra', sinTransicion);
  riel.style.transform = `translateX(${-50 * n}%)`;
  ventanas.forEach((v, i) => { v.inert = i !== n; });
  if (sinTransicion) { riel.getBoundingClientRect(); riel.classList.remove('arrastra'); }
}

riel.addEventListener('pointerdown', (ev) => {
  tragar = false;
  if (ev.target.closest('input')) return;
  x0 = ev.clientX; y0 = ev.clientY; dx = 0; arrastra = false;
});
addEventListener('pointermove', (ev) => {
  if (x0 === null) return;
  dx = ev.clientX - x0;
  if (!arrastra && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(ev.clientY - y0)) { arrastra = true; riel.classList.add('arrastra'); }
  if (!arrastra) return;
  const ancho = riel.offsetWidth / 2;
  riel.style.transform = `translateX(${Math.max(-ancho - 20, Math.min(20, -ancho * ven + dx))}px)`;
});
const soltar = () => {
  if (x0 === null) return;
  x0 = null;
  if (!arrastra) return;
  tragar = true;
  ir(dx < -60 ? 1 : dx > 60 ? 0 : ven);
  riel.classList.remove('arrastra');
};
addEventListener('pointerup', soltar);
addEventListener('pointercancel', soltar);
addEventListener('click', (ev) => { if (tragar) { tragar = false; ev.stopPropagation(); ev.preventDefault(); } }, true);
addEventListener('dragstart', (ev) => ev.preventDefault());

document.addEventListener('cinta-puesta', () => setTimeout(() => ir(0), 120));
// Sin cinta puesta se abre en el estante, salvo que se llegue desde Música: la pantalla viaja hasta el televisor.
const desdeMusica = document.documentElement.classList.contains('llegando');
document.addEventListener('cintas-listas', (ev) => ir(ev.detail.hayCinta || desdeMusica ? 0 : 1, true));
ir(0, true);
