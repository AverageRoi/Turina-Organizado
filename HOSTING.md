# Cloudflare Pages principal y Netlify de respaldo

Preparación local: no se han cambiado DNS, cuentas ni despliegues.
La elección es Pages porque compila Hugo desde Git y ejecuta `/api/ideas` con una
Pages Function. GitHub Pages necesitaría un proveedor adicional para la API.

## Dominios y activación manual

- Principal previsto: `https://turinaxlapublica.org`.
- Respaldo por confirmar: `https://turinaxlapublica.netlify.app`.
- En `hugo.toml`, `params.hosting` contiene ambos orígenes. `enableFallback` está
  en `false`: no se redirige a un respaldo que aún no se ha comprobado.

1. Crea un proyecto **Cloudflare Pages** conectado a este repo, rama `main`,
   comando `hugo --gc --minify --cleanDestinationDir`, salida `public`,
   `HUGO_VERSION=0.170.1` y `NODE_VERSION=22`. El nombre del proyecto debe coincidir
   con `wrangler.toml`; cámbialo allí si eliges otro.
2. Configura los secretos/variables del tablón en ambos proveedores. No los
   incluyas en Git ni en previews de PR. Sigue `ideas/README.md` para el token y
   la rama de datos. La API en Pages usa `functions/api/ideas.js`; en Netlify,
   `netlify/functions/ideas.mjs`. Comparten la misma implementación.

   | Variable | Cloudflare (producción) | Netlify (producción, alcance Functions) |
   |---|---|---|
   | `SITE_ORIGIN` | `https://turinaxlapublica.org` | `https://turinaxlapublica.netlify.app` |
   | `IDEAS_REPOSITORY` | El repo de datos elegido | El mismo repo |
   | `IDEAS_BRANCH` | La rama de datos elegida | La misma rama |
   | `COOKIE_SECRET` | Secreto aleatorio | Exactamente el mismo secreto |
   | `GITHUB_TOKEN` | Token con acceso al JSON | Token con acceso al mismo JSON |

   Compartir almacenamiento y secreto conserva el límite de 24 horas por IP
   entre proveedores. Los votos del mismo navegador no se trasladan automáticamente:
   las cookies pertenecen a dominios distintos. No prometemos un voto por persona.
3. Mantén el build de Netlify con su `URL` propia. Comprueba que la URL `.netlify.app`
   sirve HTML, imágenes y `/api/ideas`, **sin redirigir al dominio principal**.
   No pongas el respaldo detrás de Cloudflare. Ambos proveedores deben publicar
   la misma revisión del código y la misma lista de palabras bloqueadas.
4. Desactiva despliegues de `ideas-data` en ambos proveedores y despliega solo
   `main`. Los commits de datos contienen `[skip ci]`; no dependas solo de eso.
5. Prueba Pages en su dominio de pruebas con un repositorio/ramas de datos de
   prueba y un `SITE_ORIGIN` correspondiente antes de asociar el dominio real.
   Después, configura el dominio en Pages y realiza el cambio de DNS manualmente.
6. Cuando funcionen ambos sitios, activa `enableFallback = true` y publica los
   dos. El enlace «Abrir sitio de respaldo» aparecerá en el pie. Comprueba una
   navegación con el dominio principal bloqueado en las herramientas de desarrollo.

## Comprobación final en los dominios publicados

El código no configura las cuentas: todavía hay que crear la rama de datos,
guardar las cinco variables anteriores y conectar los dominios. No actives
el fallback hasta confirmar la dirección real de Netlify.

- Abre `/`, `/ideas/`, `/events/`, un artículo y `/privacidad/` en cada dominio.
  Comprueba que imágenes, enlaces y estilos cargan sin pasar por el otro proveedor.
- Abre `/api/ideas`: debe responder `200` con JSON, sin instalar cookies.
  Un `503` indica que falta configuración, que el token no puede leer los datos
  o que GitHub no está disponible; no publiques el tablón con ese error.
- Envía una propuesta de prueba, apóyala, recarga y retira el apoyo. Comprueba
  que la misma propuesta aparece en ambos sitios. Elimina después esa propuesta
  del JSON de datos siguiendo la guía de moderación.
- Comprueba el rechazo de una palabra bloqueada y de un segundo envío desde
  la misma conexión en 24 horas, también desde el otro dominio. Estos rechazos
  no deben crear commits. El límite de la prueba durará 24 horas.
- Abre `/events/calendar.ics` y comprueba la suscripción desde Google Calendar.
  La importación real requiere una URL pública, no se valida desde localhost.

`static/_headers` se copia al despliegue de ambos proveedores: el service worker
y el calendario se revalidan antes de reutilizarse, y el calendario se sirve como
`text/calendar`. La API devuelve sus propias cabeceras `no-store` para no compartir
por caché el estado personal de los votos.

Si un despliegue falla, vuelve a publicar la revisión anterior desde el proveedor.
No restaures ni mezcles la rama de datos: debe conservar las propuestas y los votos.
`public/` queda fuera de Git y cada alojamiento lo reconstruye desde el código fuente.

## Qué hace el service worker

Solo se registra en el origen principal configurado y bajo HTTPS. En navegadores
que ya lo tienen instalado, una navegación GET con error de red, timeout de 8 s,
403, 451 o error 5xx redirige a la misma ruta del respaldo. Un 404 normal no
redirige. No conserva parámetros de consulta, no usa caché de páginas y no
reenvía POST ni operaciones de la API; así evita duplicar propuestas o votos.

No rescata una primera visita bloqueada, navegadores sin soporte o instalaciones
eliminadas. Tampoco detecta bloqueos que devuelven una página de error con estado
200, ni recupera automáticamente una API caída dentro de una página ya abierta.
El enlace directo al respaldo sigue siendo necesario. Una caída de GitHub afecta
al tablón en ambos proveedores; esto no es redundancia del almacenamiento.

La instalación del service worker es almacenamiento técnico para disponibilidad,
no analítica. Al desactivar `enableFallback` y volver a publicar, la próxima visita
que pueda cargar el sitio retira nuestra instalación. Si el sitio principal sigue
bloqueado, el navegador podría conservar la versión anterior hasta poder actualizarla.

## Límites y privacidad

La función común impone límites persistentes de escritura. El límite perimetral
Netlify de 90 peticiones/minuto **no se aplica automáticamente a Cloudflare**.
Configura la protección de `/api/ideas` en Cloudflare según las opciones del plan;
sin ella, las lecturas pueden agotar la cuota de GitHub. No se ha contratado ningún
servicio ni configurado reglas de pago. Revisa cuotas y protecciones antes de abrirlo.

La PP incluye el alojamiento previsto, el respaldo y las cookies de participación.
Revisa contratos y cookies efectivamente activadas en Cloudflare (por ejemplo,
protecciones antibot) antes de publicar; no actives analítica sin revisar consentimiento.

## Comprobar sin desplegar

- `node --test ideas/api.test.mjs tests/*.test.mjs`
- `node ideas/preview.mjs`: Hugo y API local con datos en memoria, sin credenciales.
- Con Wrangler disponible: `wrangler pages functions build --outdir /tmp/turina-pages-functions --compatibility-date 2026-11-28 --compatibility-flags nodejs_compat`.
  Compila la función para Cloudflare, no la despliega.

Referencias: [Hugo en Pages](https://developers.cloudflare.com/pages/framework-guides/deploy-a-hugo-site/),
[configuración de Pages Functions](https://developers.cloudflare.com/pages/functions/wrangler-configuration/),
[service workers](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Offline_and_background_operation).
