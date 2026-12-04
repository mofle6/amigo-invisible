// Orquestador que se ejecuta dentro de GitHub Actions.
//   node scripts/main.mjs preparar  -> sortea, escribe docs/data.json y guarda la bandeja de salida
//   node scripts/main.mjs enviar    -> envía los emails, borra la bandeja y limpia "Enviados"
//
// Regla de oro: NUNCA imprimir nombres, emails, códigos ni parejas. Los logs son públicos.

import { readFile, writeFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { crearContenedor, anadirEntrada, ordenarEntradas } from '../docs/js/cifrado.mjs';
import { parsearParticipantes, sortear, generarCodigos } from './sorteo.mjs';
import { crearEmail } from './email.mjs';

const env = process.env;
const RUTA_DATOS = new URL('../docs/data.json', import.meta.url);
const RUTA_BANDEJA = join(env.RUNNER_TEMP || env.TMPDIR || '.', 'bandeja-amigo-invisible.json');

function fallar(mensaje) {
  console.error(`❌ ${mensaje}`);
  process.exit(1);
}

function urlDelSitio() {
  if (env.SITE_URL) return env.SITE_URL;
  const [dueno, repo] = (env.GITHUB_REPOSITORY || '').split('/');
  if (!dueno) fallar('Define la variable SITE_URL');
  return repo.toLowerCase() === `${dueno.toLowerCase()}.github.io`
    ? `https://${repo}/`
    : `https://${dueno}.github.io/${repo}/`;
}

async function leerDatosExistentes() {
  try {
    const datos = JSON.parse(await readFile(RUTA_DATOS, 'utf8'));
    return datos?.kdf ? datos : null;
  } catch {
    return null;
  }
}

async function prepararReal(personas) {
  if (env.CONFIRMACION !== 'SORTEAR') fallar('Para el sorteo real escribe SORTEAR en el campo de confirmación');
  const contenedor = crearContenedor();
  const pares = sortear(personas);
  const codigos = generarCodigos(pares.length);
  for (const [i, { recibe }] of pares.entries()) await anadirEntrada(contenedor, codigos[i], recibe.nombre);
  const bandeja = pares.map(({ regala }, i) => ({ nombre: regala.nombre, email: regala.email, codigo: codigos[i] }));
  return { contenedor, bandeja };
}

async function prepararPrueba() {
  const destino = env.EMAIL_PRUEBA || env.SMTP_USER;
  if (!destino) fallar('Falta EMAIL_PRUEBA o SMTP_USER para la prueba');
  const contenedor = (await leerDatosExistentes()) ?? crearContenedor();
  let codigo;
  for (;;) {
    [codigo] = generarCodigos(1);
    try {
      await anadirEntrada(contenedor, codigo, '🎅 Papá Noel (esto es una prueba)');
      break;
    } catch (e) {
      if (e.message !== 'Código repetido') throw e;
    }
  }
  return { contenedor, bandeja: [{ nombre: env.NOMBRE_PRUEBA || 'Organizador', email: destino, codigo, prueba: true }] };
}

async function preparar() {
  const modo = env.MODO === 'real' ? 'real' : 'prueba';
  let personas;
  try {
    personas = parsearParticipantes(env.PARTICIPANTES);
  } catch (e) {
    fallar(`Lista de participantes (secret PARTICIPANTES): ${e.message}`);
  }
  console.log(`👥 ${personas.length} participantes leídos correctamente`);

  const { contenedor, bandeja } = modo === 'real' ? await prepararReal(personas) : await prepararPrueba();
  await writeFile(RUTA_DATOS, JSON.stringify(ordenarEntradas(contenedor), null, 1) + '\n');
  await writeFile(RUTA_BANDEJA, JSON.stringify({ sorteoId: contenedor.sorteoId, bandeja }), { mode: 0o600 });
  console.log(`🎲 Modo ${modo}: ${bandeja.length} email(s) listos para enviar. data.json actualizado.`);
}

async function limpiarEnviados(marca, messageIds) {
  const { ImapFlow } = await import('imapflow');
  const cliente = new ImapFlow({
    host: env.IMAP_HOST || 'imap.gmail.com',
    port: Number(env.IMAP_PORT || 993),
    secure: true,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
    logger: false,
  });
  await cliente.connect();
  try {
    const buzones = await cliente.list();
    const enviados = buzones.find((b) => b.specialUse === '\\Sent');
    const papelera = buzones.find((b) => b.specialUse === '\\Trash');
    if (!enviados) return console.warn('⚠️  No encuentro la carpeta de Enviados; bórralos a mano sin abrirlos.');

    const buscar = async () => {
      let uids = (await cliente.search({ header: { 'x-amigo-invisible': marca } }, { uid: true })) || [];
      if (!uids.length) {
        for (const id of messageIds) uids.push(...((await cliente.search({ header: { 'message-id': id } }, { uid: true })) || []));
      }
      return [...new Set(uids)];
    };

    let movidos = 0;
    for (let intento = 0; intento < 8; intento++) {
      const lock = await cliente.getMailboxLock(enviados.path);
      try {
        const uids = await buscar();
        if (uids.length >= messageIds.length || (intento === 7 && uids.length)) {
          if (papelera) await cliente.messageMove(uids, papelera.path, { uid: true });
          else await cliente.messageDelete(uids, { uid: true });
          movidos = uids.length;
          break;
        }
      } finally {
        lock.release();
      }
      await new Promise((r) => setTimeout(r, 5000)); // Gmail tarda unos segundos en archivar lo enviado
    }

    if (papelera && movidos) {
      const lock = await cliente.getMailboxLock(papelera.path);
      try {
        const uids = await buscar();
        if (uids.length) await cliente.messageDelete(uids, { uid: true });
      } finally {
        lock.release();
      }
    }
    console.log(`🧹 ${movidos}/${messageIds.length} emails eliminados de Enviados y de la Papelera`);
  } finally {
    await cliente.logout();
  }
}

async function enviar() {
  if (!existsSync(RUTA_BANDEJA)) fallar('No hay bandeja de salida: ejecuta primero "preparar"');
  const { sorteoId, bandeja } = JSON.parse(await readFile(RUTA_BANDEJA, 'utf8'));
  for (const v of ['SMTP_USER', 'SMTP_PASS']) if (!env[v]) fallar(`Falta el secret ${v}`);

  const { default: nodemailer } = await import('nodemailer');
  const transporte = nodemailer.createTransport({
    host: env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(env.SMTP_PORT || 465),
    secure: Number(env.SMTP_PORT || 465) === 465,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
  });

  const marca = `${sorteoId}-${env.GITHUB_RUN_ID || 'local'}`;
  const url = urlDelSitio();
  const messageIds = [];
  let fallos = 0;
  for (const [i, carta] of bandeja.entries()) {
    const { asunto, html, texto } = crearEmail({ ...carta, url, presupuesto: env.PRESUPUESTO, fecha: env.FECHA_EVENTO });
    try {
      const info = await transporte.sendMail({
        from: { name: env.REMITENTE || 'Duendes del Amigo Invisible', address: env.SMTP_USER },
        to: carta.email,
        subject: asunto,
        html,
        text: texto,
        headers: { 'X-Amigo-Invisible': marca },
      });
      messageIds.push(info.messageId);
      console.log(`📨 Email ${i + 1}/${bandeja.length} enviado`);
    } catch (e) {
      fallos++;
      console.error(`❌ Email ${i + 1}/${bandeja.length} falló (${e.code || e.responseCode || 'error SMTP'})`);
    }
  }

  await writeFile(RUTA_BANDEJA, '0'.repeat(4096)); // sobrescribir antes de borrar
  await rm(RUTA_BANDEJA, { force: true });

  if (env.BORRAR_ENVIADOS !== 'false' && messageIds.length) {
    try {
      await limpiarEnviados(marca, messageIds);
    } catch (e) {
      console.warn(`⚠️  No pude limpiar Enviados por IMAP (${e.code || e.message}). Bórralos a mano sin abrirlos.`);
    }
  }

  if (fallos) fallar(`${fallos} email(s) no se pudieron enviar. Repite el sorteo real para generar uno nuevo para todos.`);
  console.log('✅ Todos los emails enviados. ¡Feliz Navidad!');
}

const comandos = { preparar, enviar };
const comando = comandos[process.argv[2]];
if (!comando) fallar('Uso: node scripts/main.mjs preparar|enviar');
await comando();
