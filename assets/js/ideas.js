(() => {
  const root = document.querySelector('[data-ideas]');
  if (!root) return;
  const form = root.querySelector('form');
  const fieldset = form?.querySelector('fieldset');
  const list = root.querySelector('[data-ideas-list]');
  const status = root.querySelector('[data-ideas-status]');
  const retry = root.querySelector('[data-ideas-retry]');
  const sort = root.querySelector('select');
  let ideas = [], busy = false, loaded = false, sessionReady = false;

  function message(text, error = false) {
    status.textContent = text;
    status.classList.toggle('is-error', error);
  }
  function render() {
    const sorted = [...ideas].sort((a, b) =>
      ((sort?.value || 'votes') === 'votes' ? b.votes - a.votes : 0) || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
    list.replaceChildren();
    if (!loaded) return;
    for (const idea of sorted.slice(0, Number(root.dataset.limit) || sorted.length)) {
      const card = document.createElement('article');
      card.className = 'g-ideas__card';
      const title = document.createElement('h3');
      const description = document.createElement('p');
      const meta = document.createElement('div');
      const time = document.createElement('time');
      const vote = document.createElement('button');
      // El contenido enviado nunca se interpreta como HTML.
      title.textContent = idea.title;
      description.textContent = idea.description;
      description.className = 'g-ideas__description';
      meta.className = 'g-ideas__meta';
      time.dateTime = idea.createdAt;
      time.textContent = new Date(idea.createdAt).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
      vote.type = 'button';
      vote.className = 'g-ideas__upvote';
      const arrow = document.createElement('span');
      arrow.className = 'g-ideas__upvote-arrow';
      arrow.textContent = '↑';
      arrow.setAttribute('aria-hidden', 'true');
      const count = document.createElement('strong');
      count.textContent = idea.votes;
      const label = document.createElement('span');
      label.textContent = idea.voted ? 'Apoyada' : 'Apoyar';
      vote.append(arrow, count, label);
      vote.setAttribute('aria-pressed', String(idea.voted));
      vote.setAttribute('aria-label', `${idea.voted ? 'Retirar apoyo' : 'Apoyar'}: ${idea.title}. ${idea.votes} apoyos`);
      vote.title = idea.voted ? 'Pulsa para retirar tu apoyo' : 'Apoya esta propuesta';
      vote.dataset.idea = idea.id;
      vote.disabled = busy;
      vote.addEventListener('click', () => mutate({ action: 'vote', id: idea.id, voted: !idea.voted }));
      meta.append(time, vote);
      card.append(title, description, meta);
      list.append(card);
    }
    if (!ideas.length) {
      const empty = document.createElement('p');
      empty.textContent = 'Todavía no hay propuestas. ¡Comparte la primera!';
      list.append(empty);
    }
  }
  async function request(body, participate = false) {
    const response = await fetch(root.dataset.endpoint, {
      method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store',
      headers: body ? { 'Content-Type': 'application/json' } : participate ? { 'X-Ideas-Participate': '1' } : {},
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(35000)
    });
    const data = await response.json().catch(() => null);
    if (response.status === 429) throw new Error(data?.error || 'Demasiadas peticiones. Espera antes de volver a intentarlo.');
    if (!response.ok || !Array.isArray(data?.ideas))
      throw new Error(data?.error || 'No se puede acceder al tablón. Vuelve a intentarlo más tarde.');
    ideas = data.ideas;
    loaded = true;
  }
  async function load() {
    if (busy) return;
    busy = true; retry.hidden = true; if (fieldset) fieldset.disabled = true;
    list.setAttribute('aria-busy', 'true'); message('Cargando ideas…');
    try { await request(); if (fieldset) fieldset.disabled = false; render(); message(''); }
    catch (error) { message(error.message, true); retry.hidden = false; }
    finally { busy = false; list.setAttribute('aria-busy', 'false'); render(); }
  }
  async function mutate(body) {
    if (busy) return;
    busy = true; retry.hidden = true; if (fieldset) fieldset.disabled = true; render(); message(body.action === 'submit' ? 'Guardando…' : '');
    try {
      if (!sessionReady) { await request(undefined, true); sessionReady = true; }
      await request(body);
      if (body.action === 'submit') {
        form.reset();
        root.querySelector('details').open = false;
        root.querySelector('summary').focus({ preventScroll: true });
        if (sort) sort.value = 'newest';
      }
      message(body.action === 'submit' ? 'Tu idea se ha publicado.' : '');
    } catch (error) {
      message(error.message || 'No se pudo guardar el cambio. Comprueba tu conexión.', true);
      retry.hidden = false;
    } finally {
      busy = false; if (fieldset) fieldset.disabled = false; render();
      if (body.id) [...list.querySelectorAll('button')].find(b => b.dataset.idea === body.id)?.focus();
    }
  }
  form?.addEventListener('submit', event => {
    event.preventDefault();
    const data = new FormData(form);
    mutate({ action: 'submit', title: data.get('title'), description: data.get('description'), website: data.get('website') });
  });
  sort?.addEventListener('change', render);
  retry.addEventListener('click', load);
  const composer = root.querySelector('details');
  if (composer && location.hash === '#proponer') composer.open = true;
  load();
})();
