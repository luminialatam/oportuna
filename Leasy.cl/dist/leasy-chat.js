(() => {
  if (document.getElementById('leasy-chat-root')) return;

  const root = document.createElement('div');
  root.id = 'leasy-chat-root';
  root.innerHTML = `
    <section class="lc-window" id="leasy-chat-window" role="dialog" aria-label="Asistente Leasy · sitio público" aria-modal="false" hidden>
      <header class="lc-header">
        <div class="lc-brand"><span class="lc-mark" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3v3M12 18v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6 2.1 2.1m0-12.8-2.1 2.1m-8.6 8.6-2.1 2.1"/><path d="m12 8 1.2 2.8L16 12l-2.8 1.2L12 16l-1.2-2.8L8 12l2.8-1.2L12 8Z"/></svg></span><span><strong>Asistente Leasy</strong><small>Orientación del sitio público</small></span></div>
        <button class="lc-close lc-focus" type="button" aria-label="Cerrar asistente"><svg viewBox="0 0 24 24"><path d="m18 6-12 12M6 6l12 12"/></svg></button>
      </header>
      <div class="lc-thread" role="log" aria-live="polite" aria-relevant="additions text">
        <div class="lc-demo"><svg viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg> Demo local · la conversación no se guarda</div>
      </div>
      <form class="lc-compose">
        <div class="lc-input-wrap"><input class="lc-focus" type="text" maxlength="400" autocomplete="off" aria-label="Escribe una pregunta sobre Leasy" placeholder="Pregunta sobre Leasy…"><button class="lc-send lc-focus" type="submit" aria-label="Enviar mensaje" disabled><svg viewBox="0 0 24 24"><path d="m21 3-7.5 18-3.5-7-7-3.5L21 3Z"/><path d="M10 14 21 3"/></svg></button></div>
        <p class="lc-compose-note">Información pública · no compartas contraseñas ni datos personales.</p>
      </form>
    </section>
    <button class="lc-launcher lc-focus" type="button" aria-expanded="false" aria-controls="leasy-chat-window"><span class="lc-launcher-mark" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M20 11.5a7.5 7.5 0 0 1-8 7.5 8.8 8.8 0 0 1-3.5-.7L4 20l1.2-3.4A7.2 7.2 0 0 1 4 12c0-4.1 3.6-7.5 8-7.5s8 2.9 8 7Z"/><path d="M8 12h.01M12 12h.01M16 12h.01"/></svg></span><span>¿Te ayudo?</span></button>`;
  document.body.append(root);

  const windowElement = root.querySelector('.lc-window');
  const launcher = root.querySelector('.lc-launcher');
  const closeButton = root.querySelector('.lc-close');
  const thread = root.querySelector('.lc-thread');
  const form = root.querySelector('form');
  const input = root.querySelector('input');
  const send = root.querySelector('.lc-send');
  let messageCount = 0;
  let typing = false;

  const quickAnswers = {
    'Ver planes': 'Planes informados en el sitio:\n• Crece: gratis.\n• Escala: 1,2 UF + IVA al mes.\n• Pro: 1,9 UF + IVA al mes.\nEscala y Pro ofrecen 30 días de prueba sin tarjeta. Puedes revisar el detalle en la sección Planes y Precios.',
    'Cómo funciona': 'Leasy acompaña un flujo sencillo: describes lo que ofrece tu empresa, exploras oportunidades disponibles y revisas la evidencia de afinidad. Después puedes organizar el seguimiento y preparar ofertas dentro de la aplicación.',
    'Quiero una demo': 'Si quieres conocer Leasy, puedes solicitar una demo escribiendo a contacto@leasy.cl. Es completamente opcional. Este prototipo no envía correos ni registra solicitudes, y no necesitas compartir datos aquí.'
  };

  function addMessage(text, role) {
    const row = document.createElement('div');
    row.className = `lc-message-row ${role}`;
    if (role === 'assistant') {
      const avatar = document.createElement('span');
      avatar.className = 'lc-avatar';
      avatar.setAttribute('aria-hidden', 'true');
      avatar.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 3v3M12 18v3M3 12h3m12 0h3M12 8l1.2 2.8L16 12l-2.8 1.2L12 16l-1.2-2.8L8 12l2.8-1.2L12 8Z"/></svg>';
      row.append(avatar);
    }
    const bubble = document.createElement('div');
    bubble.className = 'lc-bubble';
    bubble.textContent = text;
    row.append(bubble);
    thread.append(row);
    thread.scrollTop = thread.scrollHeight;
    messageCount += 1;
    return row;
  }

  function replyTo(text) {
    const exact = quickAnswers[text];
    if (exact) return exact;
    const q = text.toLocaleLowerCase('es');
    if (q.includes('demo') || q.includes('contact') || q.includes('hablar')) return quickAnswers['Quiero una demo'];
    if (q.includes('precio') || q.includes('valor') || q.includes('plan') || q.includes('uf')) return quickAnswers['Ver planes'];
    if (q.includes('funcion') || q.includes('oportunidad') || q.includes('empresa')) return quickAnswers['Cómo funciona'];
    if (q.includes('cuenta') || q.includes('acceso') || q.includes('aplicación')) return 'La aplicación permite gestionar el perfil de empresa, revisar oportunidades disponibles y organizar su preparación. El acceso se solicita o administra desde la organización. Este chat público no puede iniciar sesión ni revisar cuentas.';
    return 'Puedo orientarte sobre los planes, el flujo de trabajo y cómo conocer Leasy usando la información pública del sitio. Si prefieres hablar con el equipo, puedes escribir a contacto@leasy.cl; no hace falta compartir información personal aquí.';
  }

  function showQuickActions() {
    if (thread.querySelector('.lc-quick')) return;
    const quick = document.createElement('div');
    quick.className = 'lc-quick';
    const label = document.createElement('span');
    label.className = 'lc-quick-label';
    label.textContent = 'Puedes empezar por aquí';
    quick.append(label);
    Object.keys(quickAnswers).forEach((title) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'lc-focus';
      button.innerHTML = `<span>${title}</span><span aria-hidden="true">↗</span>`;
      button.addEventListener('click', () => sendMessage(title));
      quick.append(button);
    });
    thread.append(quick);
  }

  function sendMessage(text) {
    const value = text.trim();
    if (!value || typing) return;
    root.querySelector('.lc-quick')?.remove();
    addMessage(value, 'user');
    typing = true;
    send.disabled = true;
    const row = document.createElement('div');
    row.className = 'lc-message-row';
    row.innerHTML = '<span class="lc-avatar" aria-hidden="true">✦</span><div class="lc-bubble lc-typing" aria-label="Escribiendo"><i></i><i></i><i></i></div>';
    thread.append(row);
    thread.scrollTop = thread.scrollHeight;
    window.setTimeout(() => {
      row.remove();
      addMessage(replyTo(value), 'assistant');
      typing = false;
      send.disabled = !input.value.trim();
      input.focus();
    }, 420);
  }

  function openChat() {
    windowElement.hidden = false;
    launcher.setAttribute('aria-expanded', 'true');
    window.setTimeout(() => input.focus(), 60);
    if (messageCount === 0) {
      addMessage('Hola, soy el asistente de Leasy. ¿Qué quieres resolver?', 'assistant');
      showQuickActions();
    }
  }
  function closeChat() {
    windowElement.hidden = true;
    launcher.setAttribute('aria-expanded', 'false');
    launcher.focus();
  }

  launcher.addEventListener('click', () => windowElement.hidden ? openChat() : closeChat());
  closeButton.addEventListener('click', closeChat);
  form.addEventListener('submit', (event) => { event.preventDefault(); const value = input.value; input.value = ''; send.disabled = true; sendMessage(value); });
  input.addEventListener('input', () => { send.disabled = !input.value.trim() || typing; });
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && !windowElement.hidden) closeChat(); });
})();
