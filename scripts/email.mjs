// Plantilla del email personalizado. Pura: devuelve asunto, HTML y texto plano.
// HTML con tablas y estilos en línea porque es lo único que respetan Gmail/Outlook.

const escapar = (texto) =>
  String(texto).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function crearEmail({ nombre, codigo, url, presupuesto = '', fecha = '', prueba = false }) {
  const enlace = `${url.replace(/\/?$/, '/')}#${codigo}`;
  const asunto = `${prueba ? '[PRUEBA] ' : ''}🎁 ${nombre}, tu Amigo Invisible te está esperando`;
  const detalles = [
    presupuesto && `💶 Presupuesto: ${presupuesto}`,
    fecha && `📅 Intercambio: ${fecha}`,
  ].filter(Boolean);

  const casillas = [...codigo]
    .map(
      (letra) =>
        `<td style="padding:0 4px"><div style="width:46px;height:58px;line-height:58px;background:#ffffff;border-radius:10px;border:2px solid #f2c14e;font:700 32px/58px Georgia,serif;color:#b3122e;text-align:center">${letra}</div></td>`,
    )
    .join('');

  const html = `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapar(asunto)}</title></head>
<body style="margin:0;padding:0;background:#0f2b1d">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0f2b1d;padding:32px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#b3122e;border-radius:20px;overflow:hidden;font-family:Helvetica,Arial,sans-serif;color:#fff8ec">
  <tr><td style="padding:28px 28px 8px;text-align:center;font-size:44px;line-height:1">❄️ 🎄 ❄️</td></tr>
  <tr><td style="padding:8px 28px 0;text-align:center;font:700 30px/1.2 Georgia,serif">¡Hola, ${escapar(nombre)}!</td></tr>
  <tr><td style="padding:16px 32px 0;text-align:center;font-size:17px;line-height:1.5">
    Los duendes ya han hecho el sorteo del <strong>Amigo Invisible</strong>.<br>
    Nadie sabe a quién te ha tocado… ni siquiera quien organiza. Solo tú tienes la llave:
  </td></tr>
  <tr><td align="center" style="padding:24px 16px 8px">
    <table role="presentation" cellpadding="0" cellspacing="0"><tr>${casillas}</tr></table>
  </td></tr>
  <tr><td style="padding:4px 28px 0;text-align:center;font-size:13px;color:#ffd9de">Tu código secreto · no se lo enseñes a nadie</td></tr>
  <tr><td align="center" style="padding:24px 28px 8px">
    <a href="${escapar(enlace)}" style="display:inline-block;background:#f2c14e;color:#5a0b18;text-decoration:none;font-weight:700;font-size:18px;padding:16px 32px;border-radius:999px">Descubrir a quién regalo 🎁</a>
  </td></tr>
  <tr><td style="padding:4px 28px 0;text-align:center;font-size:12px;color:#ffd9de">o entra en <a href="${escapar(url)}" style="color:#ffffff">${escapar(url)}</a> y escribe el código</td></tr>
  ${detalles.length ? `<tr><td style="padding:20px 28px 0;text-align:center;font-size:16px;line-height:1.7">${detalles.map(escapar).join('<br>')}</td></tr>` : ''}
  <tr><td style="padding:28px;text-align:center;font-size:13px;line-height:1.5;color:#ffd9de">
    ${prueba ? '<strong>Esto es un email de prueba</strong>: el resultado no es real.<br>' : ''}
    Este email lo ha enviado un robot. Si lo borras, no pasa nada: guarda el código en tu cabeza 🎅
  </td></tr>
</table>
</td></tr></table>
</body></html>`;

  const texto = [
    `¡Hola, ${nombre}!`,
    '',
    'Los duendes ya han hecho el sorteo del Amigo Invisible.',
    'Nadie sabe a quién te ha tocado... ni siquiera quien organiza.',
    '',
    `Tu código secreto: ${codigo}`,
    `Descúbrelo aquí: ${enlace}`,
    ...(detalles.length ? ['', ...detalles] : []),
    ...(prueba ? ['', 'ESTO ES UN EMAIL DE PRUEBA: el resultado no es real.'] : []),
  ].join('\n');

  return { asunto, html, texto };
}
