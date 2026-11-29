<p align="center">
  <img src="static/images/logo.png" alt="Turina Organizado logo" width="150">
</p>

<h1 align="center">Turina Organizado</h1>

<p align="center"><strong>La <a href="https://turinaxlapublica.org/">web</a> de la organización estudiantil del IES Joaquín Turina</strong></p>

## Sobre el proyecto

**Turina Organizado (Turina xLa Pública)** es una iniciativa de organización estudiantil que defiende la educación pública y la participación del alumnado. Esta web reúne noticias, convocatorias, eventos, el programa de la asamblea y formas de implicarse.

## Cómo está hecha

Es una web estática desarrollada con [Hugo](https://gohugo.io/), a partir del tema [Popular](https://popular.mariatta.ca/) y personalizaciones propias. No utilizamos una base de datos. El tablón de ideas utiliza una función compatible con Cloudflare Pages y Netlify, y un JSON en GitHub.

- **`content/`** — páginas, artículos y eventos en Markdown.
- **`layouts/`** — plantillas y componentes de Hugo.
- **`assets/`** — CSS, variables de diseño y JavaScript.
- **`static/`** — imágenes, logotipo, iconos y tipografías.
- **`hugo.toml`** — configuración del sitio.

## Alojamiento

Cloudflare Pages como principal y Netlify como respaldo: [HOSTING.md](HOSTING.md).
La migración y el fallback requieren activación manual; no se han desplegado.

## Tablón de ideas

Configuración, palabras bloqueadas y moderación: [ideas/README.md](ideas/README.md).

## Calendario

Crea eventos con `hugo new content events/nombre-del-evento.md` y cambia `draft` a
`false` cuando estén listos. Usa una fecha de calendario y un intervalo de horas:

```toml
date = 2026-12-10
time = "18:00 – 20:30"
```

Se admite el guion `-`, `–`, `—` o `a`, y horas como `6:00 PM – 8:30 PM`.
En formato de 12 horas, indica AM/PM en ambos extremos. Si el final es anterior
o igual al inicio, se interpreta como el día siguiente. Sin hora final se usa
`params.events.defaultDurationMinutes` (120); sin hora inicial es un evento de día completo.
Una hora final mal escrita detiene la compilación para evitar publicar un horario falso.

`params.events.timeZone` en `hugo.toml` es `Europe/Madrid`. El `.ics` convierte
ambos extremos a UTC teniendo en cuenta verano/invierno. No añadas `Z` ni un
desfase a `time`: escribe la hora local. Una hora que no existe por el cambio de
hora detiene la compilación; evita intervalos dentro de la hora duplicada de otoño.

La web genera `/events/calendar.ics` y los datos estructurados del evento con
el mismo inicio y final. Google Calendar necesita una URL pública HTTPS para
suscribirse; no puede leer la preview en localhost. Tras publicar, utiliza
«Añadir a Calendario de Google» o importa el `.ics`. La suscripción actualiza el
calendario según el ritmo de Google; importar un archivo es una copia puntual.
Pruebas sin modificar `public/`: `node --test tests/calendar.test.mjs`.

## Privacidad

La política está en `content/privacidad.md`, enlazada desde el pie y el tablón.
Describe el código actual; antes de publicar, revisa responsable, base jurídica,
contratos de proveedores, transferencias y plazos reales de conservación.
Preferimos un repositorio privado para los datos técnicos; la política explica
la exposición adicional si se utiliza uno público. No instales analítica o
publicidad sin revisar la política y los requisitos de consentimiento.

## Cómo contribuir

¡Se agradecen las correcciones, ideas y mejoras! Puedes [abrir una incidencia](https://github.com/AverageRoi/Turina-Organizado/issues) para informar de un error o proponer una función, o [enviar un pull request](https://github.com/AverageRoi/Turina-Organizado/pulls) (PR) con los cambios. Describe brevemente lo que has hecho y, si afecta al diseño, incluye capturas. Intenta comprobar y testear los cambios realizados antes de crear una PR.

Procura mantener los cambios accesibles, adaptados a móvil y coherentes con el estilo existente. Trabaja sólo sobre los archivos fuente, **`public/` es contenido generado** automáticamente y **no debe editarse** directamente.

<sub>Basado en el tema Popular de Mariatta, distribuido bajo licencia MIT (véase <a href="LICENSE.popular">LICENSE.popular</a>).</sub>
