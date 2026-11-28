+++
title = "{{ replace .Name "-" " " | title }}"
eyebrow = "Ponente"
role = ""              # Por ejemplo: «Presentador» o «Ponente invitado»
photo = "images/speaker.png"
bio = ""               # Biografía breve para las tarjetas y la cabecera del perfil
website = ""           # Web personal opcional

# [[social]]
#   label = "Mastodon"
#   icon = "fa-brands fa-mastodon"
#   url = ""
draft = true
+++

Biografía ampliada opcional: se muestra en el perfil, encima de sus sesiones.
Referencia este perfil desde un evento con `speakers = ["{{ .Name }}"]`.
