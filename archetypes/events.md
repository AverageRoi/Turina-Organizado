+++
title = "{{ replace .Name "-" " " | title }}"
# Fecha del evento; determina si aparece como próximo o pasado.
date = {{ .Date }}
description = ""
image = ""
tags = []

# Hora local de Madrid: el calendario utiliza tanto el inicio como el final.
time = "18:00 – 20:30"

# Referencia a un espacio en content/venues/<slug>.md para usar su nombre,
# dirección e indicaciones de llegada…
venueRef = ""
# …o rellena estos campos para un espacio puntual. Déjalos vacíos (o usa
# venueWanted = true) para indicar que se busca un espacio.
venue = ""
address = ""

# Instrucciones de entrada, por ejemplo: «Trae el correo de inscripción».
checkin = ""
# Indicaciones de llegada específicas del evento. Sustituyen a las del espacio.
venueNotes = ""

# Usa referencias a content/speakers/<slug>.md para mostrar fichas de ponentes,
# o el campo speaker para mostrar solo una línea de texto.
speakers = []
speaker = ""

rsvp = ""

# Durante la preparación: muestra «En preparación» y oculta la inscripción,
# aunque el campo rsvp esté rellenado.
# planning = true

draft = true
+++

Describe aquí el evento.
