/* Página del alumno: entrada, lista de casos y caso */
(function () {
  'use strict';
  const { configurado, rpc, esc, fecha, num, corto, toast, Reproductor, mensajeError } = window.CC;
  const IL = window.CCIlus;
  const app = document.getElementById('app');
  const nav = document.getElementById('nav');
  const SES = 'cc_sesion_alumno';
  // La sesión se cierra sola tras 3 horas sin actividad (computadoras compartidas)
  const INACTIVIDAD_MS = 3 * 60 * 60 * 1000;
  const borrar = () => { try { localStorage.removeItem(SES); } catch (e) { /* nada */ } };
  const leer = () => {
    try {
      const s = JSON.parse(localStorage.getItem(SES));
      if (!s || !s.token) return null;
      if (!s.ultimo || Date.now() - s.ultimo > INACTIVIDAD_MS) { borrar(); return null; }
      return s;
    } catch (e) { return null; }
  };
  const guardar = (s) => { try { localStorage.setItem(SES, JSON.stringify(Object.assign({}, s, { ultimo: Date.now() }))); } catch (e) { /* sin almacenamiento */ } };
  let sesion = leer();
  // Cada interacción renueva el plazo; al volver a la pestaña se revisa si ya venció
  const vencida = () => {
    if (!sesion || leer()) return false;
    salir('Tu sesión se cerró por inactividad. Vuelve a entrar con tu código y tu PIN.');
    return true;
  };
  const renovar = (ev) => {
    if (!sesion) return;
    if (vencida()) { if (ev && ev.type === 'click') { ev.preventDefault(); ev.stopPropagation(); } return; }
    guardar(sesion);
  };
  ['click', 'keydown'].forEach((t) => document.addEventListener(t, renovar, { capture: true }));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') vencida(); });
  let avisoEntrada = '';

  const ruta = () => location.hash.replace(/^#\/?/, '').split('/');

  function salir(msg) {
    borrar(); sesion = null; avisoEntrada = msg || '';
    if (location.hash !== '#/') location.hash = '#/'; else render();
  }

  function render() {
    window.scrollTo(0, 0);
    if (!configurado) {
      nav.innerHTML = '';
      app.innerHTML = '<div class="aviso aviso-error">La página todavía no está conectada a la base de datos. Falta llenar config.js (paso 5 de la guía).</div>';
      return;
    }
    if (!sesion) { nav.innerHTML = ''; return pintarEntrada(); }
    nav.innerHTML = `<button type="button" id="salir">Salir</button>`;
    document.getElementById('salir').onclick = () => salir();
    const [r, id] = ruta();
    if (r === 'caso' && id) return pintarCaso(id);
    return pintarCasos();
  }

  function pintarEntrada() {
    app.innerHTML = `<div class="entrada">
      <div class="entrada-texto">
        <div class="entrada-logos"><img src="logo-udg.png" alt="Universidad de Guadalajara" width="54" height="74"><img class="cucs" src="logo-cucs.png" alt="CUCS" width="52" height="74">
          <div><strong>Universidad de Guadalajara</strong><span>Centro Universitario de Ciencias de la Salud</span></div></div>
        <p class="entrada-academia">Academia de Fisiopatología · Casos clínicos</p>
        <h1>Razona el caso como si el paciente estuviera frente a ti.</h1>
        <p>El caso avanza por etapas. En cada una decides qué estudiar y cómo tratar, y ves en ese momento por qué tu decisión fue buena o no, y qué eligió tu grupo.</p>
        <svg class="trazo" viewBox="0 0 420 56" fill="none" aria-hidden="true"><path id="ecg" d="M0 34 H60 l6 -5 l6 5 H86 l4 4 l6 -30 l6 40 l5 -14 H128 q12 -26 24 0 H200 l6 -5 l6 5 H226 l4 4 l6 -30 l6 40 l5 -14 H268 q10 -40 20 0 H420" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>
        <ul class="entrada-puntos">
          <li>${IL.icono('corazon')}Un monitor que cambia con la evolución del paciente</li>
          <li>${IL.icono('bien')}Retroalimentación inmediata en cada decisión</li>
          <li>${IL.icono('estrella')}Insignias por decidir con seguridad y sin dañar</li></ul>
      </div>
      <form class="tarjeta" id="f-entrada" novalidate>
        <h2 style="font-size:1.35rem;margin-bottom:6px">Entrar</h2>
        <p class="ayuda" style="margin-bottom:18px">La primera vez escribe tu nombre y elige un PIN. Después solo necesitas tu código y tu PIN.</p>
        ${avisoEntrada ? `<div class="aviso">${esc(avisoEntrada)}</div>` : ''}
        <label class="campo"><span>Clave del grupo</span><input name="clave" autocomplete="off" autocapitalize="characters" required><small>Te la da tu profesor.</small></label>
        <label class="campo"><span>Código de alumno</span><input name="codigo" inputmode="numeric" autocomplete="username" required></label>
        <label class="campo"><span>Nombre completo</span><input name="nombre" autocomplete="name"><small>Solo la primera vez.</small></label>
        <label class="campo"><span>PIN de 4 números</span><input name="pin" type="password" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" autocomplete="current-password" required><small>La primera vez lo eliges tú. Guárdalo: lo necesitarás para volver.</small></label>
        <div class="aviso aviso-error" id="e-entrada" hidden></div>
        <button class="btn btn-primario" style="width:100%" type="submit">Entrar</button>
      </form></div>`;
    const path = document.getElementById('ecg');
    if (path && path.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const L = path.getTotalLength();
      path.style.strokeDasharray = L;
      path.animate([{ strokeDashoffset: L }, { strokeDashoffset: 0 }], { duration: 1800, easing: 'ease-out', fill: 'forwards' });
    }
    const f = document.getElementById('f-entrada');
    f.onsubmit = async (ev) => {
      ev.preventDefault();
      const d = Object.fromEntries(new FormData(f));
      const err = document.getElementById('e-entrada');
      const boton = f.querySelector('button');
      err.hidden = true;
      if (!/^[0-9]{4}$/.test(d.pin || '')) { err.textContent = 'El PIN debe tener exactamente 4 números.'; err.hidden = false; return; }
      boton.disabled = true; boton.textContent = 'Entrando…';
      try {
        const r = await rpc('cc_entrar', { p_clave: d.clave, p_codigo: d.codigo, p_nombre: d.nombre, p_pin: d.pin });
        sesion = { token: r.token, nombre: r.nombre, codigo: r.codigo, grupo: r.grupo };
        guardar(sesion); avisoEntrada = '';
        if (r.nuevo) toast('Listo. Recuerda tu PIN para volver a entrar.');
        if (r.pin_nuevo) toast('Registraste un PIN nuevo.');
        location.hash = '#/casos'; render();
      } catch (e) {
        err.textContent = mensajeError(e); err.hidden = false;
        boton.disabled = false; boton.textContent = 'Entrar';
      }
    };
  }

  async function pintarCasos() {
    app.innerHTML = '<p class="cargando">Cargando tus casos…</p>';
    let d;
    try { d = await rpc('cc_mis_casos', { p_token: sesion.token }); }
    catch (e) { const m = mensajeError(e); if (/sesión/i.test(m)) return salir(m); app.innerHTML = `<div class="aviso aviso-error">${esc(m)}</div>`; return; }
    const a = d.alumno || {};
    const casos = d.casos || [];
    const ahora = new Date();
    const DIA = 86400000;
    const cuenta = (iso) => {
      const t = new Date(iso); const dias = Math.ceil((t - ahora) / DIA);
      const hora = t.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
      if (t - ahora < DIA && t.getDate() === ahora.getDate()) return `hoy a las ${hora}`;
      if (dias <= 1) return `mañana a las ${hora}`;
      return dias <= 14 ? `en ${dias} días` : `el ${fecha(iso, false)}`;
    };
    const avance = (c) => {
      const tot = Number(c.total_etapas) || 0;
      if (c.estado !== 'en_curso' || !tot || !c.etapa) return '';
      const pc = Math.round(100 * Math.max(0, c.etapa - 1) / tot);
      return `<div class="exp-avance"><span class="exp-barra" aria-hidden="true"><i style="width:${Math.max(4, pc)}%"></i></span><span>Etapa ${esc(c.etapa)} de ${esc(tot)}</span></div>`;
    };
    const sellos = (c) => {
      const l = (c.insignias || []).filter((k) => IL.INSIGNIAS[k]);
      return l.length ? `<span class="exp-sellos">${l.map((k) => `<span title="${esc(IL.INSIGNIAS[k].nombre)}">${IL.icono(IL.INSIGNIAS[k].icono)}</span>`).join('')}</span>` : '';
    };
    const tarjeta = (c) => {
      const ic = IL.iconoCaso(c);
      const tono = (IL.ICONOS_CASO[ic] || {}).tono || 'azul';
      const futuro = !c.abierto && c.abre && new Date(c.abre) > ahora;
      const chips = [];
      if (c.estado === 'terminado') chips.push(`<span class="chip chip-optima">Terminado · ${num(c.puntaje)} de 100</span>`);
      else if (c.estado === 'en_curso') chips.push('<span class="chip chip-aceptable">En curso</span>');
      else if (c.abierto) chips.push('<span class="chip chip-primario">Nuevo</span>');
      if (futuro) chips.push(`<span class="chip chip-pronto">${IL.icono('reloj')} Abre ${esc(cuenta(c.abre))}</span>`);
      else if (!c.abierto && c.estado !== 'terminado') chips.push('<span class="chip">Cerrado</span>');
      else if (c.abierto && c.cierra && c.estado !== 'terminado') {
        const urg = new Date(c.cierra) - ahora < 3 * DIA;
        chips.push(`<span class="chip ${urg ? 'chip-urgente' : ''}">${IL.icono('reloj')} Cierra ${esc(cuenta(c.cierra))}</span>`);
      }
      if (c.retro && !c.retro_leida) chips.push('<span class="chip chip-terapia">Tienes retroalimentación nueva</span>');
      if (c.estado === 'terminado' && !c.reflexion) chips.push('<span class="chip chip-danina">Falta tu reflexión</span>');
      let boton;
      if (c.estado === 'terminado') boton = `<a class="btn" href="#/caso/${esc(c.id)}">Ver resultados</a>`;
      else if (c.estado === 'en_curso') boton = `<a class="btn btn-primario" href="#/caso/${esc(c.id)}">${c.abierto ? 'Continuar' : 'Revisar'}</a>`;
      else boton = c.abierto ? `<a class="btn btn-primario" href="#/caso/${esc(c.id)}">Empezar</a>` : `<button class="btn" disabled>${IL.icono('candado')} No disponible</button>`;
      return `<article class="tarjeta expediente tono-${tono}${!c.abierto && c.estado !== 'terminado' ? ' cerrado' : ''}">
        <div class="exp-icono">${IL.icono(ic)}</div>
        <div><p class="exp-materia">${esc(c.materia || 'Caso clínico')}${c.tiempo_min ? ` · ${esc(c.tiempo_min)} min` : ''}</p>
          <h2>${esc(c.titulo)}</h2>${c.introduccion ? `<p class="exp-intro">${esc(corto(c.introduccion, 150))}</p>` : ''}
          ${avance(c)}<div class="meta">${chips.join('')}${sellos(c)}</div></div>
        <div class="exp-accion">${boton}</div></article>`;
    };

    const enCurso = casos.filter((c) => c.estado === 'en_curso' && c.abierto);
    const pendientes = casos.filter((c) => c.estado !== 'terminado' && c.abierto && c !== enCurso[0]);
    const terminados = casos.filter((c) => c.estado === 'terminado');
    const otros = casos.filter((c) => c.estado !== 'terminado' && !c.abierto);
    const r = enCurso[0];
    let retomar = '';
    if (r) {
      const ic = IL.iconoCaso(r);
      retomar = `<section class="retomar"><div class="exp-icono">${IL.icono(ic)}</div>
        <div><small>Continúa donde te quedaste</small><h2>${esc(r.titulo)}</h2>${avance(r)}</div>
        <a class="btn" href="#/caso/${esc(r.id)}">Continuar el caso</a></section>`;
    }
    const conteo = {};
    terminados.forEach((c) => (c.insignias || []).forEach((k) => { conteo[k] = (conteo[k] || 0) + 1; }));
    const insignias = terminados.length
      ? `<section class="mis-insignias"><h2>Tus insignias</h2><div class="insignias">${Object.keys(IL.INSIGNIAS).map((k) => IL.htmlInsignia(k, !!conteo[k], conteo[k] || 0)).join('')}</div></section>` : '';
    const bloque = (titulo, lista) => (lista.length ? `<h2 class="lista-titulo">${titulo}</h2><div class="lista-casos">${lista.map(tarjeta).join('')}</div>` : '');
    app.innerHTML = `<div class="saludo"><div><h1>Hola, ${esc((a.nombre || '').split(' ')[0])}</h1><p>${esc(a.grupo || '')}, código ${esc(a.codigo || '')}</p></div>
        ${casos.length ? `<p class="saludo-dato">${terminados.length} de ${casos.length} caso${casos.length === 1 ? '' : 's'} terminado${terminados.length === 1 ? '' : 's'}</p>` : ''}</div>
      ${retomar}${insignias}
      ${casos.length ? bloque('Por resolver', pendientes) + bloque('Terminados', terminados) + bloque('Próximos y cerrados', otros) : '<div class="vacio">Tu profesor todavía no ha asignado casos a tu grupo.</div>'}`;
  }

  function pintarCaso(id) {
    app.innerHTML = '<p style="margin:0 0 18px"><a class="enlace" href="#/casos" style="padding-left:0">Volver a mis casos</a></p><div id="rep"></div>';
    const base = { p_token: sesion.token, p_caso: id };
    const motor = {
      cargar: () => rpc('cc_estado', base),
      texto: (eid, t) => rpc('cc_texto', Object.assign({ p_etapa: eid, p_texto: t }, base)),
      responder: (pid, r) => rpc('cc_responder', Object.assign({ p_pregunta: pid, p_respuesta: r }, base)),
      reflexion: (c) => rpc('cc_reflexion', Object.assign({ p_contenido: c }, base)),
      alPerderSesion: () => salir('Tu sesión ya no es válida. Vuelve a entrar.')
    };
    new Reproductor(document.getElementById('rep'), motor, { modo: 'alumno' }).iniciar();
  }

  window.addEventListener('hashchange', render);
  render();
})();
