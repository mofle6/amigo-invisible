# 🎁 Amigo Invisible

Sorteo secreto para el grupo, alojado entero en GitHub:

- **GitHub Actions** hace el sorteo, cifra el resultado y envía un email personalizado a cada persona con un **código de 5 letras**.
- **GitHub Pages** sirve una web con animación donde cada uno escribe su código y abre su regalo.
- **Nadie ve el resultado, tampoco quien organiza.**

## ¿Por qué es secreto?

| Dónde | Qué hay | Qué revela |
|---|---|---|
| `docs/data.json` (público) | `id → nombre del destinatario` cifrado con AES-GCM; clave derivada del código con PBKDF2 (600 000 iteraciones) | Nada. Ni siquiera rompiéndolo por fuerza bruta: no guarda quién regala, así que solo saldría la lista del grupo, sin parejas |
| Email de cada persona | Su código | Solo su propio destinatario |
| Logs de Actions | Recuentos ("Email 3/8 enviado") | Nada: el script nunca imprime nombres, emails ni códigos |
| Secrets del repo | Lista de participantes y credenciales SMTP | Quién participa, no las parejas |
| Tu carpeta "Enviados" | Las copias de los emails | Nada: el workflow las borra (Enviados y Papelera) por IMAP justo después de enviarlas |

Además el sorteo es un **único círculo**: nadie se regala a sí mismo y no hay parejas mutuas. Se pueden añadir exclusiones (p. ej. parejas).

> Honestidad: quien administra el repo *podría* modificar el workflow para hacer trampa, pero quedaría en el historial de commits, que es público y cualquiera del grupo puede revisar.

## Puesta en marcha (una vez)

1. **Crea un repositorio** en GitHub (público si tu cuenta es gratuita, para poder usar Pages) y sube esta carpeta.
2. **Activa Pages**: *Settings → Pages → Build and deployment → Source: **GitHub Actions***.
3. **Crea una contraseña de aplicación de Gmail** (necesitas la verificación en dos pasos): <https://myaccount.google.com/apppasswords>.
   Lo ideal es usar un Gmail nuevo solo para esto (p. ej. `duendes.amigo.invisible@gmail.com`), aunque el tuyo también vale porque los enviados se borran.
4. **Añade los secrets** en *Settings → Secrets and variables → Actions → Secrets*:

   | Secret | Valor |
   |---|---|
   | `PARTICIPANTES` | Una persona por línea (formato abajo) |
   | `SMTP_USER` | El Gmail que envía |
   | `SMTP_PASS` | La contraseña de aplicación de 16 letras |
   | `EMAIL_PRUEBA` | *(opcional)* A dónde llega el email de prueba. Por defecto, a `SMTP_USER` |

   Formato de `PARTICIPANTES` (coma, punto y coma o tabulador):

   ```
   Lucía, lucia@ejemplo.com
   Pablo, pablo@ejemplo.com, Marta
   Marta, marta@ejemplo.com, Pablo
   Jorge, jorge@ejemplo.com
   ```

   La tercera columna (opcional) son nombres a los que esa persona **no** puede regalar, separados por `|`.

5. **Variables opcionales** en la pestaña *Variables*:

   | Variable | Ejemplo |
   |---|---|
   | `PRESUPUESTO` | `20 €` |
   | `FECHA_EVENTO` | `Cena del 23 de diciembre` |
   | `REMITENTE` | `Duendes del Amigo Invisible` |
   | `SITE_URL` | Solo si usas un dominio propio. Por defecto `https://<usuario>.github.io/<repo>/` |
   | `BORRAR_ENVIADOS` | `false` para **no** borrar los emails de Enviados |
   | `SMTP_HOST`, `SMTP_PORT`, `IMAP_HOST` | Solo si no usas Gmail |

## Hacer el sorteo

*Actions → 🎁 Sorteo del Amigo Invisible → Run workflow*

1. **Modo `prueba`**: te llega a ti un email de ejemplo con un código que abre a "Papá Noel". Sirve para comprobar que el correo y la web funcionan. Además valida la lista de participantes.
2. **Modo `real`** + escribir `SORTEAR`: sortea, publica `data.json` cifrado, despliega la web y envía un email a cada persona.

¿Alguien no recibió el email o se añade alguien? Vuelve a lanzar el modo real: se hace un sorteo **nuevo** para todos y los códigos anteriores dejan de funcionar (avisa al grupo de que hagan caso solo al último email).

## Probar en local

No hace falta instalar nada en Windows:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\servidor-local.ps1
```

- <http://localhost:8080/tests/>: tests (también corren en Actions con `npm test`)
- <http://localhost:8080/tests/email.html>: vista previa del email
- <http://localhost:8080/docs/>: la web

## Estructura

```
docs/                 ← web publicada en GitHub Pages
  index.html, styles.css, app.js
  js/cifrado.mjs      ← cifrado compartido web/sorteo (WebCrypto)
  data.json           ← resultado cifrado (lo escribe el workflow)
scripts/
  sorteo.mjs          ← lógica pura: leer lista, sortear, generar códigos
  email.mjs           ← plantilla del email
  main.mjs            ← orquestador de Actions (preparar / enviar)
tests/                ← tests (Node y navegador)
.github/workflows/
  sorteo.yml          ← sorteo + emails (manual)
  web.yml             ← publica la web al hacer push
```
