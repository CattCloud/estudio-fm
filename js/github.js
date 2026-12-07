// Estudio FM · lectura y escritura de songs.json en el repo con la API de GitHub.
// El token (limitado al repo, con permiso Contents: lectura y escritura) vive solo en el localStorage de este navegador.

const REPO = 'CattCloud/estudio-fm';
const RAMA = 'main';
const URL_ARCHIVO = `https://api.github.com/repos/${REPO}/contents/songs.json`;
const CLAVE_TOKEN = 'estudiofm.token';

export const REPO_NOMBRE = REPO;
export const leerToken = () => { try { return localStorage.getItem(CLAVE_TOKEN) || ''; } catch { return ''; } };
export const guardarToken = (t) => { try { localStorage.setItem(CLAVE_TOKEN, t); } catch { /* sin almacenamiento */ } };
export const borrarToken = () => { try { localStorage.removeItem(CLAVE_TOKEN); } catch { /* sin almacenamiento */ } };

export class ErrorGitHub extends Error {
  constructor(mensaje, estado = 0) { super(mensaje); this.estado = estado; }
}

const cabeceras = (token) => ({ Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' });

function motivo(estado) {
  if (estado === 401) return 'GitHub rechazó el token.';
  if (estado === 403) return 'El token no tiene permiso para escribir (Contents: lectura y escritura) o se agotó el límite de GitHub.';
  if (estado === 404) return `El token no ve el repo ${REPO} o no encuentra songs.json.`;
  if (estado === 409 || estado === 422) return 'songs.json cambió mientras guardabas.';
  return `GitHub respondió ${estado}.`;
}

async function pedir(url, opciones) {
  try {
    return await fetch(url, { cache: 'no-store', ...opciones });
  } catch {
    throw new ErrorGitHub('Sin conexión con GitHub.');
  }
}

const aTexto = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0)));
function aBase64(texto) {
  const bytes = new TextEncoder().encode(texto);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

// → { datos, sha }: la lista tal como está ahora en la rama.
export async function leer(token) {
  const r = await pedir(`${URL_ARCHIVO}?ref=${RAMA}`, { headers: cabeceras(token) });
  if (!r.ok) throw new ErrorGitHub(motivo(r.status), r.status);
  const j = await r.json();
  return { datos: JSON.parse(aTexto(j.content)), sha: j.sha };
}

// Lee la lista fresca, le aplica `transformar` (que devuelve la lista nueva o lanza Error) y hace el commit.
// Si alguien tocó songs.json en medio, repite una vez sobre la versión nueva.
export async function subir(token, transformar, mensaje, serializar) {
  for (let intento = 0; intento < 2; intento++) {
    const { datos, sha } = await leer(token);
    const nuevo = transformar(datos);
    const r = await pedir(URL_ARCHIVO, {
      method: 'PUT',
      headers: { ...cabeceras(token), 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: mensaje, content: aBase64(serializar(nuevo)), sha, branch: RAMA }),
    });
    if (r.ok) return { datos: nuevo };
    if ((r.status === 409 || r.status === 422) && intento === 0) continue;
    throw new ErrorGitHub(motivo(r.status), r.status);
  }
  throw new ErrorGitHub(motivo(409), 409);
}
