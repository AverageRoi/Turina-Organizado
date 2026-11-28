+++
title = "{{ replace .Name "-" " " | title }}"
eyebrow = "Espacio"
address = ""
photo = ""
# Indicaciones de llegada para esta página y sus eventos.
# Por ejemplo: «Llama al 204 en la entrada lateral; ascensor hasta la segunda planta».
notes = ""
# Por ejemplo: «Entrada principal sin escalones y aseo accesible».
accessibility = ""
website = ""
draft = true
+++

Describe el espacio y lo que debe saber quien lo visite por primera vez.
Referencia este espacio desde un evento con `venueRef = "{{ .Name }}"` para reutilizar
su nombre, dirección e indicaciones de llegada.
