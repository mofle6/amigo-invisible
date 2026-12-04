import { descifrar, normalizarCodigo, LONGITUD_CODIGO } from './js/cifrado.mjs';

const $ = (selector) => document.querySelector(selector);
const escena = $('.escena');
const formulario = $('#formulario');
const entrada = $('#codigo');
const casillas = [...document.querySelectorAll('.letras span')];
const mensaje = $('#mensaje');
const revelacion = $('.revelacion');
const nombre = $('#nombre');
const sinMovimiento = matchMedia('(prefers-reduced-motion: reduce)').matches;

$('#anio').textContent = new Date().getFullYear();

// Se pide con un parámetro único para saltarse la caché de GitHub Pages (10 min)
// y ver siempre el último sorteo.
const datosPromesa = fetch(`data.json?t=${Date.now()}`, { cache: 'no-store' }).then((r) => {
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
});

datosPromesa
  .then((datos) => {
    if (!Object.keys(datos.entradas ?? {}).length) {
      decir('⏳ El sorteo todavía no se ha hecho. ¡Vuelve cuando te llegue el email!');
    }
  })
  .catch(() => decir('No he podido cargar el sorteo. Recarga la página.'));

function decir(texto) {
  mensaje.textContent = texto;
}

function pintarCasillas() {
  const limpio = entrada.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, LONGITUD_CODIGO);
  if (entrada.value !== limpio) entrada.value = limpio;
  casillas.forEach((casilla, i) => {
    const letra = limpio[i] ?? '';
    if (casilla.textContent !== letra) {
      casilla.textContent = letra;
      casilla.classList.toggle('llena', Boolean(letra));
    }
    casilla.classList.toggle('actual', i === Math.min(limpio.length, LONGITUD_CODIGO - 1));
  });
}

entrada.addEventListener('input', () => {
  pintarCasillas();
  if (escena.dataset.estado === 'error') escena.dataset.estado = 'esperando';
  decir('');
});

// Si llegan desde el botón del email, el código viene en el #hash (nunca se envía al servidor).
const desdeEmail = normalizarCodigo(location.hash.slice(1));
if (desdeEmail) {
  entrada.value = desdeEmail;
  history.replaceState(null, '', location.pathname + location.search);
}
pintarCasillas();

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

formulario.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const codigo = normalizarCodigo(entrada.value);
  if (!codigo) {
    decir(`El código tiene ${LONGITUD_CODIGO} letras.`);
    entrada.focus();
    return;
  }

  escena.dataset.estado = 'abriendo';
  decir('');
  let resultado = null;
  try {
    const [datos] = await Promise.all([datosPromesa, esperar(sinMovimiento ? 0 : 1600)]);
    resultado = await descifrar(datos, codigo);
  } catch {
    resultado = null;
  }

  if (!resultado) {
    escena.dataset.estado = 'error';
    decir('🎅 Ese código no abre ningún regalo. Revisa tu email.');
    entrada.focus();
    return;
  }

  nombre.textContent = resultado; // textContent: nunca se interpreta como HTML
  revelacion.hidden = false;
  escena.dataset.estado = 'abierto';
  lanzarConfeti();
  $('#ocultar').focus({ preventScroll: true });
});

$('#ocultar').addEventListener('click', () => {
  revelacion.hidden = true;
  nombre.textContent = '';
  entrada.value = '';
  pintarCasillas();
  escena.dataset.estado = 'esperando';
  entrada.focus();
});

// ---------- Confeti ----------

function lanzarConfeti() {
  if (sinMovimiento) return;
  const capa = $('#confeti');
  const colores = ['#f2c14e', '#b3122e', '#fff8ec', '#2f9e5b', '#ff8fa3'];
  const fragmento = document.createDocumentFragment();
  for (let i = 0; i < 140; i++) {
    const pieza = document.createElement('i');
    const angulo = Math.random() * Math.PI * 2;
    const distancia = 120 + Math.random() * Math.max(innerWidth, innerHeight) * 0.6;
    pieza.style.setProperty('--x', `${Math.cos(angulo) * distancia}px`);
    pieza.style.setProperty('--y', `${Math.sin(angulo) * distancia + 200}px`);
    pieza.style.setProperty('--giro', `${Math.random() * 1080 - 540}deg`);
    pieza.style.setProperty('--duracion', `${1.4 + Math.random() * 1.4}s`);
    pieza.style.setProperty('--color', colores[i % colores.length]);
    fragmento.append(pieza);
  }
  capa.replaceChildren(fragmento);
  setTimeout(() => capa.replaceChildren(), 3200);
}

// ---------- Nieve ----------

function nevar() {
  const lienzo = $('#nieve');
  const ctx = lienzo.getContext('2d');
  let copos = [];
  const redimensionar = () => {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    lienzo.width = innerWidth * ratio;
    lienzo.height = innerHeight * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const cantidad = Math.round((innerWidth * innerHeight) / 9000);
    copos = Array.from({ length: cantidad }, () => ({
      x: Math.random() * innerWidth,
      y: Math.random() * innerHeight,
      r: 0.8 + Math.random() * 2.6,
      v: 0.3 + Math.random() * 1.1,
      fase: Math.random() * Math.PI * 2,
    }));
  };
  const dibujar = (t) => {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (const c of copos) {
      c.y += c.v;
      c.x += Math.sin(t / 1600 + c.fase) * 0.35;
      if (c.y > innerHeight + 5) { c.y = -5; c.x = Math.random() * innerWidth; }
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.fill();
    }
    requestAnimationFrame(dibujar);
  };
  addEventListener('resize', redimensionar);
  redimensionar();
  requestAnimationFrame(dibujar);
}

if (!sinMovimiento) nevar();
