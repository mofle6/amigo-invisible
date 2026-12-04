// Cifrado compartido entre la web (navegador) y el script del sorteo (Node 20+).
// Solo usa WebCrypto, disponible en ambos.
//
// Modelo de seguridad:
//  - Cada código de 5 letras deriva (PBKDF2) una clave AES y un identificador.
//  - data.json solo contiene { id -> nombre del destinatario cifrado }.
//  - Nunca se guarda quién regala: aunque alguien descifrara todos los códigos
//    por fuerza bruta, solo obtendría la lista de destinatarios (todo el grupo),
//    no la relación regalador -> destinatario. Esa relación vive solo en los emails.

const enc = new TextEncoder();
const dec = new TextDecoder();
const webcrypto = globalThis.crypto;

export const LETRAS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const LONGITUD_CODIGO = 5;
export const ITERACIONES = 600_000;
const TAMANO_RELLENO = 128; // todas las entradas miden lo mismo: no se filtra la longitud del nombre

const aBase64 = (bytes) => btoa(String.fromCharCode(...bytes));
const deBase64 = (texto) => Uint8Array.from(atob(texto), (c) => c.charCodeAt(0));
const aHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

export function normalizarCodigo(entrada) {
  const codigo = String(entrada ?? '').toUpperCase().replace(/[^A-Z]/g, '');
  return codigo.length === LONGITUD_CODIGO ? codigo : null;
}

async function derivar(codigo, sal, iteraciones) {
  const base = await webcrypto.subtle.importKey('raw', enc.encode(codigo), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(
    await webcrypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iteraciones }, base, 512),
  );
  const clave = await webcrypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const id = aHex(new Uint8Array(await webcrypto.subtle.digest('SHA-256', bits.slice(32))));
  return { clave, id };
}

function rellenar(texto) {
  const bytes = enc.encode(texto);
  if (bytes.length > TAMANO_RELLENO) throw new Error('Nombre demasiado largo para cifrar');
  const salida = new Uint8Array(TAMANO_RELLENO).fill(0x20); // espacios: JSON.parse los ignora
  salida.set(bytes);
  return salida;
}

export function crearContenedor({ iteraciones = ITERACIONES } = {}) {
  return {
    version: 1,
    sorteoId: aHex(webcrypto.getRandomValues(new Uint8Array(8))),
    kdf: { nombre: 'PBKDF2', hash: 'SHA-256', iteraciones, sal: aBase64(webcrypto.getRandomValues(new Uint8Array(16))) },
    entradas: {},
  };
}

export async function anadirEntrada(contenedor, codigo, destinatario) {
  const normal = normalizarCodigo(codigo);
  if (!normal) throw new Error('Código inválido');
  const { clave, id } = await derivar(normal, deBase64(contenedor.kdf.sal), contenedor.kdf.iteraciones);
  if (contenedor.entradas[id]) throw new Error('Código repetido');
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const claro = rellenar(JSON.stringify({ d: destinatario }));
  const cifrado = new Uint8Array(
    await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(id) }, clave, claro),
  );
  contenedor.entradas[id] = { iv: aBase64(iv), c: aBase64(cifrado) };
  return contenedor;
}

// Ordena las entradas por id (pseudoaleatorio) para que el orden del fichero
// no revele el orden de la lista de participantes.
export function ordenarEntradas(contenedor) {
  const ordenadas = {};
  for (const id of Object.keys(contenedor.entradas).sort()) ordenadas[id] = contenedor.entradas[id];
  return { ...contenedor, entradas: ordenadas };
}

export async function descifrar(contenedor, codigo) {
  const normal = normalizarCodigo(codigo);
  if (!normal || !contenedor?.kdf) return null;
  const { clave, id } = await derivar(normal, deBase64(contenedor.kdf.sal), contenedor.kdf.iteraciones);
  const entrada = contenedor.entradas?.[id];
  if (!entrada) return null;
  const claro = await webcrypto.subtle.decrypt(
    { name: 'AES-GCM', iv: deBase64(entrada.iv), additionalData: enc.encode(id) },
    clave,
    deBase64(entrada.c),
  );
  return JSON.parse(dec.decode(claro)).d;
}
