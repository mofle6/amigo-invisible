// Tests de comportamiento. Corren igual en Node (npm test) y en el navegador (tests/index.html).

import { parsearParticipantes, sortear, generarCodigos } from '../scripts/sorteo.mjs';
import { crearEmail } from '../scripts/email.mjs';
import { crearContenedor, anadirEntrada, ordenarEntradas, descifrar, normalizarCodigo } from '../docs/js/cifrado.mjs';

function afirmar(condicion, mensaje) {
  if (!condicion) throw new Error(mensaje);
}
function lanza(fn, patron) {
  try {
    fn();
  } catch (e) {
    afirmar(patron.test(e.message), `Error inesperado: ${e.message}`);
    return e;
  }
  throw new Error('Se esperaba un error');
}

const LISTA = `
# Nombre, email, no puede regalar a
Ana, ana@ejemplo.com, Bruno
Bruno; bruno@ejemplo.com
Carla\tcarla@ejemplo.com
Dani, dani@ejemplo.com, ana|carla
Eva, eva@ejemplo.com
`;

export const tests = [
  ['lee participantes con comentarios, separadores mixtos y exclusiones', () => {
    const p = parsearParticipantes(LISTA);
    afirmar(p.length === 5, 'deberían ser 5');
    afirmar(p[2].nombre === 'Carla' && p[2].email === 'carla@ejemplo.com', 'tabulador como separador');
    afirmar(p[0].excluye.has('bruno') && p[3].excluye.has('ana') && p[3].excluye.has('carla'), 'exclusiones');
  }],

  ['rechaza listas inválidas sin revelar datos personales en el error', () => {
    const casos = [
      ['Ana, ana@x.com\nBruno, bruno@x.com', /al menos 3/],
      ['Ana, ana@x.com\nBruno, no-es-email\nCarla, c@x.com', /Línea 2: email/],
      ['Ana, ana@x.com\nana, otro@x.com\nCarla, c@x.com', /Línea 2: nombre repetido/],
      ['Ana, ana@x.com\nBruno, ANA@x.com\nCarla, c@x.com', /Línea 2: email repetido/],
      ['Ana, ana@x.com, Zoe\nBruno, b@x.com\nCarla, c@x.com', /Línea 1: la exclusión/],
    ];
    for (const [texto, patron] of casos) {
      const e = lanza(() => parsearParticipantes(texto), patron);
      afirmar(!/ana|bruno|zoe|@/i.test(e.message), `el error filtra datos: ${e.message}`);
    }
  }],

  ['el sorteo forma un único círculo que respeta las exclusiones', () => {
    const personas = parsearParticipantes(LISTA);
    for (let vuelta = 0; vuelta < 300; vuelta++) {
      const pares = sortear(personas);
      const regalan = new Set(pares.map((x) => x.regala));
      const reciben = new Set(pares.map((x) => x.recibe));
      afirmar(regalan.size === 5 && reciben.size === 5, 'cada uno regala y recibe una vez');
      const destino = new Map(pares.map((x) => [x.regala, x.recibe]));
      for (const { regala, recibe } of pares) {
        afirmar(regala !== recibe, 'nadie se regala a sí mismo');
        afirmar(destino.get(recibe) !== regala, 'sin parejas mutuas');
        afirmar(!regala.excluye.has(recibe.nombre.toLowerCase()), 'exclusión violada');
      }
      let actual = personas[0];
      for (let i = 0; i < 5; i++) actual = destino.get(actual);
      afirmar(actual === personas[0], 'un único círculo');
    }
  }],

  ['el sorteo avisa cuando las exclusiones lo hacen imposible', () => {
    const personas = parsearParticipantes('A, a@x.com, B|C\nB, b@x.com\nC, c@x.com');
    lanza(() => sortear(personas, undefined, 500), /exclusiones/);
  }],

  ['los códigos son únicos y de 5 mayúsculas', () => {
    const codigos = generarCodigos(500);
    afirmar(new Set(codigos).size === 500, 'únicos');
    afirmar(codigos.every((c) => /^[A-Z]{5}$/.test(c)), 'formato');
  }],

  ['normaliza lo que escribe la gente', () => {
    afirmar(normalizarCodigo(' ab-cde ') === 'ABCDE', 'minúsculas y símbolos');
    afirmar(normalizarCodigo('ABCD') === null && normalizarCodigo('ABCDEF') === null, 'longitud');
  }],

  ['cada código descifra solo su destinatario y el fichero no revela nada', async () => {
    const contenedor = crearContenedor({ iteraciones: 1000 });
    const asignaciones = [['QWERT', 'María José'], ['ASDFG', 'Íñigo'], ['ZXCVB', 'Lu']];
    for (const [codigo, nombre] of asignaciones) await anadirEntrada(contenedor, codigo, nombre);
    const publicado = JSON.parse(JSON.stringify(ordenarEntradas(contenedor)));

    for (const [codigo, nombre] of asignaciones) {
      afirmar((await descifrar(publicado, codigo)) === nombre, `descifra ${codigo}`);
    }
    afirmar((await descifrar(publicado, 'qwert')) === 'María José', 'acepta minúsculas');
    afirmar((await descifrar(publicado, 'AAAAA')) === null, 'código inexistente');

    const texto = JSON.stringify(publicado);
    afirmar(!/Mar|Íñigo|Lu|QWERT/.test(texto), 'no hay texto en claro');
    const ids = Object.keys(publicado.entradas);
    afirmar(ids.join() === [...ids].sort().join(), 'entradas ordenadas por id, no por participante');
    const longitudes = new Set(Object.values(publicado.entradas).map((e) => e.c.length));
    afirmar(longitudes.size === 1, 'todas las entradas miden lo mismo');
  }],

  ['un data.json manipulado no se acepta', async () => {
    const contenedor = crearContenedor({ iteraciones: 1000 });
    await anadirEntrada(contenedor, 'QWERT', 'Ana');
    const entrada = Object.values(contenedor.entradas)[0];
    entrada.c = (entrada.c[0] === 'A' ? 'B' : 'A') + entrada.c.slice(1);
    let rechazado = false;
    try {
      await descifrar(contenedor, 'QWERT');
    } catch {
      rechazado = true;
    }
    afirmar(rechazado, 'AES-GCM debe detectar la manipulación');
  }],

  ['el email lleva nombre escapado, código y enlace directo', () => {
    const { asunto, html, texto } = crearEmail({
      nombre: '<b>Ana</b>', codigo: 'QWERT', url: 'https://ejemplo.github.io/amigo', presupuesto: '20 €', fecha: '24 dic',
    });
    afirmar(!html.includes('<b>Ana</b>') && html.includes('&lt;b&gt;Ana&lt;/b&gt;'), 'HTML escapado');
    afirmar(html.includes('https://ejemplo.github.io/amigo/#QWERT'), 'enlace con el código en el hash');
    afirmar([...'QWERT'].every((l) => html.includes(`>${l}</div>`)), 'casillas del código');
    afirmar(texto.includes('QWERT') && texto.includes('20 €') && texto.includes('24 dic'), 'texto plano');
    afirmar(asunto.includes('<b>Ana</b>') && !asunto.startsWith('[PRUEBA]'), 'asunto');
    afirmar(crearEmail({ nombre: 'A', codigo: 'QWERT', url: 'https://x/', prueba: true }).asunto.startsWith('[PRUEBA]'), 'prueba');
  }],
];

export async function ejecutar(informar) {
  let fallos = 0;
  for (const [nombre, fn] of tests) {
    try {
      await fn();
      informar(true, nombre);
    } catch (e) {
      fallos++;
      informar(false, nombre, e);
    }
  }
  return fallos;
}
