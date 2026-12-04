// Lógica pura del sorteo: sin red, sin disco. Funciona en Node y en el navegador.
// Los mensajes de error nunca incluyen nombres ni emails: los logs de GitHub Actions
// de un repositorio público son públicos.

import { LETRAS, LONGITUD_CODIGO } from '../docs/js/cifrado.mjs';

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const clave = (nombre) => nombre.trim().toLocaleLowerCase('es');

// Formato, una persona por línea (separador coma, punto y coma o tabulador):
//   Nombre, email[, nombres a los que NO puede regalar separados por |]
// Las líneas vacías y las que empiezan por # se ignoran.
export function parsearParticipantes(texto) {
  const personas = [];
  String(texto ?? '').split(/\r?\n/).forEach((linea, i) => {
    const limpia = linea.trim();
    if (!limpia || limpia.startsWith('#')) return;
    const [nombre = '', email = '', excluye = ''] = limpia.split(/[,;\t]/).map((c) => c.trim());
    if (!nombre) throw new Error(`Línea ${i + 1}: falta el nombre`);
    if (!EMAIL.test(email)) throw new Error(`Línea ${i + 1}: email no válido`);
    const excluidos = excluye.split('|').map((n) => n.trim()).filter(Boolean).map(clave);
    personas.push({ nombre, email, excluye: new Set(excluidos), linea: i + 1 });
  });

  if (personas.length < 3) throw new Error('Hacen falta al menos 3 participantes');
  const nombres = new Set();
  const emails = new Set();
  for (const p of personas) {
    if (nombres.has(clave(p.nombre))) throw new Error(`Línea ${p.linea}: nombre repetido`);
    if (emails.has(p.email.toLowerCase())) throw new Error(`Línea ${p.linea}: email repetido`);
    nombres.add(clave(p.nombre));
    emails.add(p.email.toLowerCase());
  }
  for (const p of personas) {
    for (const ex of p.excluye) {
      if (!nombres.has(ex)) throw new Error(`Línea ${p.linea}: la exclusión no coincide con ningún nombre`);
    }
  }
  return personas.map(({ nombre, email, excluye }) => ({ nombre, email, excluye }));
}

// Entero uniforme en [0, max) con aleatoriedad criptográfica (sin sesgo de módulo).
export function enteroAleatorio(max) {
  const limite = Math.floor(0x1_0000_0000 / max) * max;
  const buffer = new Uint32Array(1);
  do globalThis.crypto.getRandomValues(buffer);
  while (buffer[0] >= limite);
  return buffer[0] % max;
}

function barajar(lista, aleatorio) {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = aleatorio(i + 1);
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

// Devuelve [{ regala, recibe }] formando un único círculo: nadie se regala a sí
// mismo y no hay parejas que se regalen mutuamente.
export function sortear(personas, aleatorio = enteroAleatorio, intentos = 20_000) {
  const puedeRegalar = (de, a) => de !== a && !de.excluye.has(clave(a.nombre));
  for (let n = 0; n < intentos; n++) {
    const orden = barajar(personas, aleatorio);
    const pares = orden.map((regala, i) => ({ regala, recibe: orden[(i + 1) % orden.length] }));
    if (pares.every(({ regala, recibe }) => puedeRegalar(regala, recibe))) return pares;
  }
  throw new Error('No hay forma de hacer el sorteo con esas exclusiones. Quita alguna.');
}

export function generarCodigos(cantidad, aleatorio = enteroAleatorio) {
  const codigos = new Set();
  while (codigos.size < cantidad) {
    let codigo = '';
    for (let i = 0; i < LONGITUD_CODIGO; i++) codigo += LETRAS[aleatorio(LETRAS.length)];
    codigos.add(codigo);
  }
  return [...codigos];
}
