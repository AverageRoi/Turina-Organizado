# Tablón de ideas

Página `/ideas/` con una función en `/api/ideas`, disponible en Netlify y Cloudflare Pages. Sin cuentas, base de datos,
paquetes npm ni framework. GitHub guarda un JSON; la página consulta y actualiza
ese JSON a través del servidor. La portada muestra las tres propuestas más votadas y permite apoyar o retirar el apoyo.
El tablón completo está en `/ideas/`, con un formulario desplegable y ordenación por votos o fecha.
Ambas páginas consultan la misma API; no hace falta recompilar Hugo para mostrar propuestas nuevas.
También hay enlaces en `/get-involved/` y en el pie de página.

La configuración de Cloudflare como principal y Netlify como respaldo se explica
en [HOSTING.md](../HOSTING.md). El almacenamiento y las variables siguientes son
comunes a ambos alojamientos.

## Activación (manual, no se ha desplegado)

1. Sube el código cuando estés listo. En GitHub crea la rama **`ideas-data`** desde
   `main`. Comprueba que contiene `ideas/state.json` con `{"ideas":[],"rates":{}}`.
   Esta es la copia que usa la aplicación: **no mezcles esta rama con `main` ni la
   reinicies en futuros despliegues**. El archivo en `main` es solo la plantilla.
2. Crea un token de GitHub de acceso detallado, limitado a este repositorio, con
   permiso **Contents: Read and write**. No necesita permisos de administración.
   Conserva su fecha de caducidad para renovarlo antes de que expire.
3. Conecta el repositorio a los alojamientos siguiendo `HOSTING.md`. Publica
   únicamente `main`; desactiva los despliegues de ramas de datos. `netlify.toml`
   también omite las compilaciones de `ideas-data`. Los commits de votos incluyen
   `[skip ci]` como protección adicional.
4. Configura estas variables de **producción** en ambos proveedores. En Netlify
   se añaden en el panel con alcance **Functions** (o todos los alcances si no
   permite elegir). En Cloudflare, las variables de texto se definen en
   [`wrangler.toml`](../wrangler.toml); solo `GITHUB_TOKEN` y `COOKIE_SECRET` se
   añaden como secretos en **Settings → Variables and Secrets → Production**:

   | Variable | Valor |
   |---|---|
   | `GITHUB_TOKEN` | El token anterior; marcar como secreto |
   | `IDEAS_REPOSITORY` | `AverageRoi/Turina-Organizado` |
   | `IDEAS_BRANCH` | `ideas-data` |
   | `SITE_ORIGIN` | `https://turinaxlapublica.org` en Cloudflare; `https://turinaxlapublica.netlify.app` en Netlify |
   | `COOKIE_SECRET` | Secreto aleatorio de al menos 32 caracteres; marcar como secreto |

   Pages usa `wrangler.toml` como fuente de configuración. También están fijados
   ahí `HUGO_VERSION` y `NODE_VERSION`; no basta con añadir las variables de texto
   al panel. Por ahora `SITE_ORIGIN` apunta a `https://turina-organizado.pages.dev`
   para probar el despliegue. Al activar el dominio propio, cambia ese valor en
   `wrangler.toml` a `https://turinaxlapublica.org` y vuelve a desplegar.

   Genera el secreto con `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
   No añadas los secretos a Hugo, Markdown, JavaScript público ni Git.
   Comparte repositorio, rama y `COOKIE_SECRET` entre ambos proveedores. Cada
   alojamiento usa su propio `SITE_ORIGIN`; no redirijas Netlify a Cloudflare,
   porque el respaldo debe poder abrirse de forma independiente.
5. Despliega manualmente. Prueba enviar una idea, apoyarla, recargar y retirar el
   apoyo. En previews sin variables el tablón queda desactivado; no compartas las
   credenciales de producción con despliegues de PR no confiables.

Netlify usa su variable `URL` como dirección base de Hugo, de modo que los enlaces
canónicos no se publican con `example.com`. El build limpia el directorio de salida
para no conservar las rutas retiradas de organizadores y autores.

## Palabras bloqueadas

Edita **`ideas/blocked-words.mjs`** en `main`: una palabra o frase por línea, entre
comillas, separadas por comas. Mantén `export default [` al principio y `];` al final.
Incluye expresiones de spam, palabrotas e insultos; adapta
la lista a las normas de la organización. Se aplica tras el siguiente despliegue.

El servidor ignora mayúsculas, acentos, espacios, signos, caracteres invisibles,
repeticiones y sustituciones comunes (`4 → a`, `0 → o`, etc.). Respeta los límites de palabra: «puta» no bloquea «diputada», pero sí «p.u.t.a».
Los plurales y variantes se añaden explícitamente a la lista. No es un filtro
semántico ni impide todas las formas de evasión; revisa posibles falsos positivos.

## Moderación y límites

En GitHub abre **`ideas/state.json` en la rama `ideas-data`**, pulsa editar y elimina
el objeto completo de la propuesta dentro de `ideas`. Guarda el commit. Desaparece
al recargar el tablón, sin reconstruir Hugo. No cambies los identificadores ni las
listas `voters`. Si GitHub avisa de un conflicto, recarga el archivo antes de editar.

Los límites están al principio y en el bloque de límites de `netlify/functions/ideas.mjs`:
- Título: 6–120 caracteres; descripción: 20–2000; petición: máximo 8 KiB.
- Netlify: 90 peticiones/minuto por conexión y dominio, antes de llamar a GitHub.
- Propuestas: una cada 24 horas por navegador **y por IP**, desde el último envío aceptado.
  Borrar la cookie no reinicia el límite de la conexión. Cambia `IDEA_COOLDOWN_HOURS`
  al principio de la función para ajustar el plazo. Los rechazos no alargan la espera.
- Acciones: 60 cambios/hora por navegador y 300 por conexión, independientemente del plazo de propuestas.
- Una IP puede representar a todo el wifi del instituto o de una casa: el límite se comparte.
  Cambiar de conexión y borrar la cookie permite eludirlo; no garantiza una persona/un envío.
- JSON: máximo 900 KB. Al acercarse, elimina ideas antiguas del tablón.

Se valida también el origen de los envíos, se usa un campo trampa y se rechazan
los títulos duplicados. Los votos son idempotentes; las escrituras con SHA y
reintentos evitan perder votos o recuperar propuestas eliminadas en un conflicto.

## Anonimato y limitaciones

Una cookie propia, firmada y HttpOnly, recuerda el navegador durante un año.
Solo se crea al pulsar apoyar o enviar una propuesta: el cliente solicita la cookie
con una lectura explícita de participación antes de escribir. Leer el tablón o
la portada no instala la cookie. Los avisos enlazan a `/privacidad/`. Los
votos guardan huellas HMAC distintas por propuesta; las IP solo se usan en memoria
para generar huellas HMAC. Las de acciones cambian cada hora; las de propuestas
son estables para comprobar las 24 horas. Se eliminan del JSON activo al caducar,
en la siguiente escritura, pero permanecen en el historial Git. El JSON no guarda IP, nombre, correo
ni la cookie original. Cloudflare, Netlify y GitHub pueden conservar sus registros técnicos.

Borrar cookies o cambiar de navegador permite votar otra vez: no es una votación
oficial de una persona/un voto. Cambiar `COOKIE_SECRET` invalida las cookies y hace
que los votos anteriores ya no puedan retirarse desde esos navegadores.

**En un repositorio público, las propuestas y el historial son públicos.** Borrar
una idea del tablón no la borra del historial Git. No publiques datos personales.
Para moderación que necesite almacenamiento no público, usa un repositorio privado
para los datos, copia allí el JSON inicial y ajusta repositorio, rama y token.

Está pensado para poco tráfico: cada lectura consulta GitHub y cada cambio crea
un commit. Se aplican las cuotas de GitHub y Netlify; no hay caché compartida con
votos personales ni servicios de pago añadidos. Usa el plan gratuito y revisa sus
límites y opciones de recarga automática. No sustituye una protección contra ataques masivos.

## Vista previa local

Ejecuta `node ideas/preview.mjs` desde el repositorio y abre
`http://127.0.0.1:8771/ideas/` (portada en `http://127.0.0.1:8771/`).
Necesita Hugo y Node 22.12 o posterior, sin instalar paquetes adicionales.
Permite enviar propuestas y votar con la misma validación del servidor, sustituyendo
GitHub por datos de ejemplo en memoria. No usa credenciales ni escribe en `public/`.
Los datos se borran al reiniciar. Tras editar el código, reinicia el comando para
recompilar la vista previa. Cierra con Ctrl+C.

## Comprobaciones y desarrollo

- Node 22.12 o posterior: `node --test ideas/api.test.mjs`.
- `hugo --destination /tmp/turina-preview --noBuildLock` comprueba las plantillas sin escribir en `public/`.
- `hugo server` solo sirve la parte estática: no ejecuta la API. Para probar el conjunto,
  usa `netlify dev` si tienes su CLI instalada y variables locales apuntando a una
  **rama/repositorio de prueba**, nunca a producción. No guardes secretos en el repo.

Las pruebas automáticas sustituyen únicamente la API de GitHub con un almacén
local con control de SHA. No crean commits remotos ni consumen credenciales reales.

Referencias: [Netlify Functions](https://docs.netlify.com/build/functions/get-started/)
y [API de contenidos de GitHub](https://docs.github.com/en/rest/repos/contents).
