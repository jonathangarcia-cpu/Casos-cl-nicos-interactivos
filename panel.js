/* Panel docente: casos, editor, grupos y resultados */
(function () {
  'use strict';
  const {
    sb, configurado, rpc, esc, corto, num, fecha, arr, toast, mensajeError,
    TIPOS_ETAPA, DOMINIOS, TIPOS_PREGUNTA, VALORES, ERRORES, Reproductor, nombreDominio, etiquetaValor
  } = window.CC;
  const app = document.getElementById('app');
  const nav = document.getElementById('nav');
  const st = { vista: 'casos', casos: [], ed: null, grupoId: null, res: { caso: '', grupo: '', datos: [], est: null } };

  // ---------- Utilidades ----------
  const uid = (p) => p + Math.random().toString(36).slice(2, 8);
  const clon = (o) => JSON.parse(JSON.stringify(o));
  const letra = (i) => String.fromCharCode(65 + i);
  const getPath = (o, path) => path.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
  function setPath(o, path, val) {
    const ks = path.split('.');
    let a = o;
    for (let i = 0; i < ks.length - 1; i++) {
      if (a[ks[i]] == null || typeof a[ks[i]] !== 'object') a[ks[i]] = /^\d+$/.test(ks[i + 1]) ? [] : {};
      a = a[ks[i]];
    }
    if (val === undefined) delete a[ks[ks.length - 1]]; else a[ks[ks.length - 1]] = val;
  }
  async function q(prom) {
    const { data, error } = await prom;
    if (error) throw new Error(mensajeError(error));
    return data;
  }
  const aLocal = (iso) => {
    if (!iso) return '';
    const d = new Date(iso); const z = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;
  };
  const deLocal = (v) => (v ? new Date(v).toISOString() : null);
  function descargar(nombre, contenido, tipo) {
    const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
    const a = document.createElement('a');
    a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  const archivoSeguro = (s) => String(s || 'caso').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 60) || 'caso';
  function claveNueva() {
    const c = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    let s = ''; for (let i = 0; i < 6; i++) s += c[Math.floor(Math.random() * c.length)];
    return s.slice(0, 3) + '-' + s.slice(3);
  }

  function ventana(titulo, html, { chica = false, alCerrar } = {}) {
    const velo = document.createElement('div');
    velo.className = 'velo';
    velo.innerHTML = `<div class="ventana ${chica ? 'ventana-chica' : ''}" role="dialog" aria-modal="true" aria-label="${esc(titulo)}">
      <div class="ventana-cab"><h2>${esc(titulo)}</h2><button class="btn btn-chico" type="button" data-cerrar>Cerrar</button></div>
      <div class="ventana-cuerpo">${html}</div></div>`;
    document.body.appendChild(velo);
    document.body.style.overflow = 'hidden';
    const cerrar = () => { velo.remove(); document.body.style.overflow = ''; document.removeEventListener('keydown', tecla); if (alCerrar) alCerrar(); };
    const tecla = (e) => { if (e.key === 'Escape') cerrar(); };
    document.addEventListener('keydown', tecla);
    velo.querySelector('[data-cerrar]').onclick = cerrar;
    velo.addEventListener('mousedown', (e) => { if (e.target === velo) cerrar(); });
    velo.querySelector('[data-cerrar]').focus();
    return { el: velo.querySelector('.ventana-cuerpo'), cerrar };
  }

  // ---------- Modelos ----------
  const opcion = (valor) => ({ id: uid('o'), texto: '', valor, justificacion: '', referencia: '' });
  const elemento = () => ({ id: uid('x'), texto: '', justificacion: '' });
  const nuevaEtapa = (tipo = 'historia') => ({ id: uid('e'), tipo, titulo: '', texto: '', imagenes: [], ficha: {}, texto_libre: null, preguntas: [] });
  function nuevaPregunta(tipo) {
    const p = { id: uid('p'), tipo, dominio: tipo === 'unica' ? 'diagnostico' : tipo === 'monitoreo' ? 'seguimiento' : 'terapeutica', puntos: 1, enunciado: '', explicacion: '', referencia: '' };
    const propios = st.ed ? arr(st.ed.c.dominios).filter(Boolean) : [];
    if (propios.length) p.dominio = propios[0];
    asegurarTipo(p);
    return p;
  }
  function asegurarTipo(p) {
    const ops = arr(p.opciones);
    if (p.tipo === 'unica' || p.tipo === 'monitoreo') {
      p.opciones = ops.length ? ops.map((o) => Object.assign(o, { valor: ({ indicada: 'optima', innecesaria: 'suboptima' })[o.valor] || o.valor || 'suboptima' }))
        : [opcion('optima'), opcion('suboptima'), opcion('suboptima'), opcion('suboptima')];
    } else if (p.tipo === 'indicaciones' || p.tipo === 'estudios') {
      p.opciones = ops.length ? ops.map((o) => Object.assign(o, { valor: ({ optima: 'indicada', aceptable: 'indicada', suboptima: 'innecesaria' })[o.valor] || o.valor || 'innecesaria' }))
        : [opcion('indicada'), opcion('indicada'), opcion('innecesaria'), opcion('danina')];
      if (p.penalizacion_innecesaria == null) p.penalizacion_innecesaria = 0.25;
    } else if (p.tipo === 'priorizacion') {
      if (!arr(p.elementos).length) p.elementos = ops.length ? ops.map((o) => ({ id: uid('x'), texto: o.texto, justificacion: o.justificacion || '' })) : [elemento(), elemento(), elemento(), elemento()];
    } else if (p.tipo === 'dosis') {
      if (!p.dosis) p.dosis = { correcta: '', unidad: '', tolerancia: 0, danino_menor: '', danino_mayor: '', calculo: '', consecuencia: null };
    }
    return p;
  }
  function plantilla() {
    return {
      version: 1, titulo: 'Caso nuevo', materia: '', introduccion: '', objetivos: [], tiempo_min: 30,
      paciente: {
        descripcion: '',
        vitales: [{ nombre: 'TA', valor: '', unidad: 'mmHg' }, { nombre: 'FC', valor: '', unidad: 'lpm' }, { nombre: 'FR', valor: '', unidad: 'rpm' }, { nombre: 'Temp.', valor: '', unidad: '°C' }, { nombre: 'SpO₂', valor: '', unidad: '%' }],
        labs: [], medicamentos: []
      },
      etapas: [nuevaEtapa('presentacion')],
      cierre: { diagnostico: '', fisiopatologia: '', plan: '', puntos_diagnosticos: [], puntos_terapeuticos: [], referencias: [] }
    };
  }
  function normalizar(c) {
    c = c && typeof c === 'object' ? c : {};
    c.etapas = arr(c.etapas).map((e) => {
      e.id = e.id || uid('e');
      e.preguntas = arr(e.preguntas).map((p) => {
        p.id = p.id || uid('p');
        p.tipo = p.tipo || 'unica';
        arr(p.opciones).forEach((o) => { o.id = o.id || uid('o'); });
        arr(p.elementos).forEach((x) => { x.id = x.id || uid('x'); });
        return asegurarTipo(p);
      });
      return e;
    });
    c.paciente = c.paciente || {};
    c.cierre = c.cierre || {};
    return c;
  }
  function reIds(p) {
    p.id = uid('p');
    arr(p.opciones).forEach((o) => { o.id = uid('o'); });
    arr(p.elementos).forEach((x) => { x.id = uid('x'); });
    return p;
  }
  function contar(c) {
    const e = arr(c && c.etapas);
    return { etapas: e.length, preguntas: e.reduce((n, x) => n + arr(x.preguntas).length, 0) };
  }

  function validar(c) {
    const P = [];
    const add = (sel, msg) => P.push({ sel, msg });
    const vacio = (x) => !String(x == null ? '' : x).trim();
    if (vacio(c.titulo)) add('general', 'Falta el título del caso.');
    const etapas = arr(c.etapas);
    if (!etapas.length) add('general', 'El caso no tiene etapas.');
    const ids = new Set();
    let npreg = 0;
    etapas.forEach((e, i) => {
      const s = 'e:' + i; const n = `Etapa ${i + 1}`;
      if (vacio(e.titulo)) add(s, `${n}: falta el título.`);
      if (ids.has(e.id)) add(s, `${n}: identificador repetido; duplica la etapa de nuevo.`);
      ids.add(e.id);
      if (e.texto_libre && vacio(e.texto_libre.indicacion)) add(s, `${n}: escribe la indicación para la hipótesis o el plan.`);
      arr(e.preguntas).forEach((p, j) => {
        npreg++;
        const m = `${n}, pregunta ${j + 1}`;
        if (ids.has(p.id)) add(s, `${m}: identificador repetido.`);
        ids.add(p.id);
        if (vacio(p.enunciado)) add(s, `${m}: falta el enunciado.`);
        const niveles = arr(c.dominios).filter(Boolean);
        if (niveles.length && !niveles.includes(p.dominio)) add(s, `${m}: elige uno de los niveles definidos en datos generales.`);
        const ops = arr(p.opciones);
        if (p.tipo === 'unica' || p.tipo === 'monitoreo') {
          if (ops.length < 2) add(s, `${m}: necesita al menos dos opciones.`);
          if (!ops.some((o) => o.valor === 'optima')) add(s, `${m}: marca una opción como óptima.`);
          if (ops.some((o) => vacio(o.texto))) add(s, `${m}: hay opciones sin texto.`);
        } else if (p.tipo === 'indicaciones' || p.tipo === 'estudios') {
          if (ops.length < 3) add(s, `${m}: necesita al menos tres opciones.`);
          if (!ops.some((o) => o.valor === 'indicada')) add(s, `${m}: marca al menos una opción como ${p.tipo === 'estudios' ? 'oportuna' : 'indicada'}.`);
          if (ops.some((o) => vacio(o.texto))) add(s, `${m}: hay opciones sin texto.`);
        } else if (p.tipo === 'priorizacion') {
          if (arr(p.elementos).length < 3) add(s, `${m}: necesita al menos tres elementos.`);
          if (arr(p.elementos).some((x) => vacio(x.texto))) add(s, `${m}: hay elementos sin texto.`);
        } else if (p.tipo === 'dosis') {
          const d = p.dosis || {};
          if (vacio(d.correcta) || !Number.isFinite(Number(d.correcta))) add(s, `${m}: falta el valor correcto.`);
        }
      });
    });
    if (etapas.length && !npreg) add('general', 'El caso no tiene preguntas.');
    if (vacio((c.cierre || {}).diagnostico)) add('cierre', 'Falta el diagnóstico final en el cierre.');
    return P;
  }

  // ---------- Arranque y sesión ----------
  async function iniciar() {
    if (!configurado) {
      app.innerHTML = '<div class="aviso aviso-error">El panel todavía no está conectado a la base de datos. Falta llenar config.js (paso 5 de la guía).</div>';
      return;
    }
    const { data } = await sb.auth.getSession();
    if (!data.session) return pintarLogin();
    let ok = false;
    try { ok = await rpc('es_docente', {}); } catch (e) { ok = false; }
    if (!ok) {
      await sb.auth.signOut();
      return pintarLogin('Esta cuenta no está registrada como docente. Agrega tu correo en la tabla docentes de Supabase.');
    }
    pintarNav();
    ir('casos');
  }

  function pintarLogin(msg) {
    nav.innerHTML = '';
    app.innerHTML = `<div class="contenedor angosto" style="padding-top:40px"><form class="tarjeta" id="f-login">
      <h1 style="font-size:1.6rem;margin-bottom:6px">Panel docente</h1>
      <p class="ayuda" style="margin-bottom:18px">Entra con el correo y la contraseña que diste de alta en Supabase.</p>
      ${msg ? `<div class="aviso aviso-error">${esc(msg)}</div>` : ''}
      <label class="campo"><span>Correo</span><input name="email" type="email" autocomplete="username" required></label>
      <label class="campo"><span>Contraseña</span><input name="password" type="password" autocomplete="current-password" required></label>
      <div class="aviso aviso-error" id="e-login" hidden></div>
      <button class="btn btn-primario" style="width:100%" type="submit">Entrar</button></form></div>`;
    const f = document.getElementById('f-login');
    f.onsubmit = async (ev) => {
      ev.preventDefault();
      const d = Object.fromEntries(new FormData(f));
      const err = document.getElementById('e-login');
      err.hidden = true;
      const { error } = await sb.auth.signInWithPassword({ email: d.email.trim(), password: d.password });
      if (error) { err.textContent = /invalid/i.test(error.message) ? 'Correo o contraseña incorrectos.' : mensajeError(error); err.hidden = false; return; }
      iniciar();
    };
  }

  function pintarNav() {
    const items = [['casos', 'Casos', 'estetoscopio'], ['grupos', 'Grupos', 'casa'], ['resultados', 'Resultados', 'grafica']];
    const ic = (n) => (window.CCIlus ? window.CCIlus.icono(n) : '');
    nav.classList.add('nav-panel');
    nav.innerHTML = items.map(([k, t, i]) => `<button type="button" data-ir="${k}" ${st.vista === k || (k === 'casos' && st.vista === 'editor') || (k === 'grupos' && st.vista === 'grupo') ? 'aria-current="page"' : ''}>${ic(i)}${t}</button>`).join('') +
      '<a class="enlace" href="index.html" target="_blank" rel="noopener">Página del alumno</a><button type="button" data-salir>Salir</button>';
  }
  nav.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-salir')) {
      if (st.ed && st.ed.sucio && !confirm('Tienes cambios sin guardar en el caso. ¿Salir de todos modos?')) return;
      await sb.auth.signOut(); st.ed = null; pintarLogin(); return;
    }
    if (b.dataset.ir) ir(b.dataset.ir);
  });

  function ir(vista) {
    if (st.vista === 'editor' && vista !== 'editor' && st.ed && st.ed.sucio && !confirm('Tienes cambios sin guardar en el caso. ¿Salir sin guardar?')) return;
    if (vista !== 'editor') st.ed = null;
    st.vista = vista;
    pintarNav();
    window.scrollTo(0, 0);
    const f = { casos: pintarCasos, grupos: pintarGrupos, resultados: pintarResultados, grupo: pintarGrupo, editor: pintarEditor }[vista];
    Promise.resolve(f()).catch((e) => { app.innerHTML = `<div class="aviso aviso-error">${esc(mensajeError(e))}</div>`; });
  }
  window.addEventListener('beforeunload', (e) => { if (st.ed && st.ed.sucio) { e.preventDefault(); e.returnValue = ''; } });

  // ---------- Casos ----------
  async function cargarCasos() {
    st.casos = await q(sb.from('casos').select('id,titulo,materia,contenido,actualizado').order('actualizado', { ascending: false }));
    return st.casos;
  }

  async function pintarCasos() {
    app.innerHTML = '<p class="cargando">Cargando casos…</p>';
    const [casos, asign] = await Promise.all([cargarCasos(), q(sb.from('asignaciones').select('caso_id,grupo_id'))]);
    const IL = window.CCIlus;
    const ic = (n) => (IL ? IL.icono(n) : '');
    const tarjetas = casos.map((c) => {
      const n = contar(c.contenido);
      const pend = validar(c.contenido).length;
      const k = IL ? IL.iconoCaso(c.contenido) : '';
      const tono = IL && IL.ICONOS_CASO[k] ? IL.ICONOS_CASO[k].tono : 'verde';
      const grupos = asign.filter((a) => a.caso_id === c.id).length;
      const min = c.contenido && c.contenido.tiempo_min;
      return `<article class="caso-carta tono-${tono}">
        <div class="carta-cab"><span class="caso-ico">${ic(k)}</span><div><small>${esc(c.materia || 'Sin materia')}</small><h2>${esc(c.titulo)}</h2></div></div>
        <p class="caso-datos"><span>${ic('grafica')}${n.etapas} etapas</span><span>${ic('diana')}${n.preguntas} preguntas</span>${min ? `<span>${ic('reloj')}${esc(String(min))} min</span>` : ''}
          <span>${ic('casa')}${grupos ? `${grupos} grupo${grupos > 1 ? 's' : ''}` : 'Sin asignar'}</span></p>
        ${pend ? `<p class="alerta-texto" style="margin:0;font-size:.84rem">${ic('peligro')} ${pend} pendiente${pend > 1 ? 's' : ''} por completar</p>` : '<p class="nota" style="color:var(--optima)">' + ic('bien') + ' Listo para asignar</p>'}
        <p class="nota">Actualizado ${esc(fecha(c.actualizado))}</p>
        <div class="acciones">
          <button class="btn btn-chico btn-primario" data-acc="caso-editar" data-id="${c.id}">Editar</button>
          <button class="btn btn-chico" data-acc="caso-previa" data-id="${c.id}">Vista previa</button>
          <button class="btn btn-chico" data-acc="caso-duplicar" data-id="${c.id}">Duplicar</button>
          <button class="btn btn-chico" data-acc="caso-exportar" data-id="${c.id}">Exportar</button>
          <button class="btn btn-chico btn-peligro" data-acc="caso-borrar" data-id="${c.id}">Eliminar</button></div></article>`;
    }).join('');
    app.innerHTML = `<div class="encabezado"><h1>Casos</h1><div class="acciones">
        <button class="btn" data-acc="caso-importar">Importar caso</button>
        <button class="btn btn-primario" data-acc="caso-nuevo">Nuevo caso</button></div></div>
      ${casos.length ? `<div class="rejilla">${tarjetas}</div>`
        : `<div class="vacio"><p>Todavía no hay casos. Crea uno nuevo o carga el caso de demostración para conocer la plataforma.</p><button class="btn btn-primario" data-acc="caso-demo">Cargar el caso de demostración</button></div>`}`;
  }

  async function crearCaso(contenido, abrir = true) {
    const fila = await q(sb.from('casos').insert({ contenido }).select('id,titulo,materia,contenido,actualizado').single());
    if (abrir) abrirEditor(fila); else ir('casos');
    return fila;
  }

  function abrirEditor(caso) {
    st.ed = { id: caso.id, c: normalizar(clon(caso.contenido)), sel: 'general', sucio: false };
    st.vista = 'editor';
    pintarNav();
    pintarEditor();
  }

  function vistaPrevia(contenido) {
    const c = clon(contenido);
    const resp = {}; const textos = {}; let reflexion = null;
    const buscar = (pid) => { for (const e of arr(c.etapas)) for (const p of arr(e.preguntas)) if (p.id === pid) return p; return null; };
    const vista = async () => {
      const v = await rpc('cc_vista', { p_contenido: c, p_respuestas: resp, p_textos: textos });
      v.abierto = true; v.reflexion = reflexion;
      return v;
    };
    const motor = {
      cargar: vista,
      texto: async (eid, t) => { textos[eid] = t; return vista(); },
      responder: async (pid, r) => {
        const resultado = await rpc('cc_calificar', { p_pregunta: buscar(pid), p_respuesta: r });
        resp[pid] = { respuesta: r, resultado };
        return vista();
      },
      reflexion: async (cont) => { reflexion = { contenido: cont, creado: new Date().toISOString() }; return vista(); }
    };
    const v = ventana('Vista previa', '<div id="previa"></div>');
    new Reproductor(v.el.querySelector('#previa'), motor, { modo: 'vista_previa' }).iniciar();
  }

  function importar() {
    const v = ventana('Importar caso', `<p class="ayuda">Elige un archivo .json exportado de esta plataforma o pega su contenido.</p>
      <label class="campo"><span>Archivo</span><input type="file" accept=".json,application/json" id="imp-archivo"></label>
      <label class="campo"><span>O pega el contenido</span><textarea id="imp-texto" rows="8"></textarea></label>
      <div class="aviso aviso-error" id="imp-error" hidden></div>
      <button class="btn btn-primario" id="imp-ok">Importar</button>`, { chica: true });
    v.el.querySelector('#imp-archivo').onchange = async (e) => {
      const f = e.target.files[0]; if (f) v.el.querySelector('#imp-texto').value = await f.text();
    };
    v.el.querySelector('#imp-ok').onclick = async () => {
      const err = v.el.querySelector('#imp-error');
      try {
        let c = JSON.parse(v.el.querySelector('#imp-texto').value);
        if (c && c.contenido && !c.etapas) c = c.contenido;
        if (!c || !Array.isArray(c.etapas)) throw new Error('El archivo no parece un caso: no tiene etapas.');
        v.cerrar();
        await crearCaso(normalizar(c));
        toast('Caso importado');
      } catch (e) { err.textContent = e instanceof SyntaxError ? 'El contenido no es un JSON válido.' : mensajeError(e); err.hidden = false; }
    };
  }

  // ---------- Editor ----------
  const C = () => st.ed.c;
  const val = (p) => { const v = getPath(C(), p); return v == null ? '' : v; };
  const campo = (label, p, { ayuda = '', area = false, filas = 3, ph = '', numero = false } = {}) =>
    `<label class="campo"><span>${label}</span>${area
      ? `<textarea data-p="${p}" rows="${filas}" placeholder="${esc(ph)}">${esc(val(p))}</textarea>`
      : `<input ${numero ? 'inputmode="decimal" data-t="num"' : ''} data-p="${p}" value="${esc(val(p))}" placeholder="${esc(ph)}">`}${ayuda ? `<small>${ayuda}</small>` : ''}</label>`;
  const lineas = (label, p, ayuda = 'Una por línea.', filas = 4) =>
    `<label class="campo"><span>${label}</span><textarea data-p="${p}" data-t="lineas" rows="${filas}">${esc(arr(getPath(C(), p)).join('\n'))}</textarea><small>${ayuda}</small></label>`;
  const selector = (label, p, opciones, extra = '') =>
    `<label class="campo"><span>${label}</span><select data-p="${p}" ${extra}>${Object.entries(opciones).map(([k, v]) => `<option value="${k}" ${String(val(p)) === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>`;
  const botonesMover = (path, i, n, etiqueta) =>
    `<button class="btn btn-icono" data-acc="mover" data-path="${path}" data-i="${i}" data-dir="-1" aria-label="Subir ${etiqueta}" ${i === 0 ? 'disabled' : ''}>▲</button>
     <button class="btn btn-icono" data-acc="mover" data-path="${path}" data-i="${i}" data-dir="1" aria-label="Bajar ${etiqueta}" ${i === n - 1 ? 'disabled' : ''}>▼</button>`;

  function filasEditor(p, conRef) {
    const filas = arr(getPath(C(), p));
    if (!filas.length) return `<p class="ayuda" style="margin:0 0 8px">Sin filas.</p><button class="btn btn-chico" data-acc="fila-agregar" data-path="${p}">Agregar fila</button>`;
    return `<div class="tabla-envoltura" style="max-width:none;margin:0"><table class="filas-tabla"><thead><tr><th>Nombre</th><th>Valor</th><th>Unidad</th>${conRef ? '<th>Referencia</th>' : ''}<th>Alterado</th><th></th></tr></thead><tbody>
      ${filas.map((f, i) => `<tr>
        <td><input data-p="${p}.${i}.nombre" value="${esc(f.nombre || '')}" aria-label="Nombre"></td>
        <td><input data-p="${p}.${i}.valor" value="${esc(f.valor == null ? '' : f.valor)}" aria-label="Valor"></td>
        <td><input data-p="${p}.${i}.unidad" value="${esc(f.unidad || '')}" aria-label="Unidad"></td>
        ${conRef ? `<td><input data-p="${p}.${i}.ref" value="${esc(f.ref || '')}" aria-label="Referencia"></td>` : ''}
        <td><input type="checkbox" data-p="${p}.${i}.alerta" ${f.alerta ? 'checked' : ''} aria-label="Fuera de rango"></td>
        <td><button class="btn btn-icono btn-peligro" data-acc="quitar" data-path="${p}" data-i="${i}" aria-label="Quitar fila">✕</button></td></tr>`).join('')}
      </tbody></table></div><button class="btn btn-chico" data-acc="fila-agregar" data-path="${p}">Agregar fila</button>`;
  }

  function htmlIndice() {
    const c = C(); const sel = st.ed.sel; const pend = validar(c).length;
    const item = (k, n, t, sub) => `<button class="item" data-sel="${k}" aria-current="${sel === k}"><span class="n">${n}</span><span>${esc(t)}${sub ? `<small>${esc(sub)}</small>` : ''}</span></button>`;
    return item('general', 'i', 'Datos generales') + item('paciente', 'P', 'Paciente al inicio') +
      '<p class="grupo-titulo">Etapas</p>' +
      arr(c.etapas).map((e, i) => item('e:' + i, i + 1, e.titulo || 'Etapa sin título', `${TIPOS_ETAPA[e.tipo] || ''}, ${arr(e.preguntas).length} preg.`)).join('') +
      '<button class="btn btn-chico" data-acc="etapa-agregar" style="margin:6px 0 0">Agregar etapa</button>' +
      '<p class="grupo-titulo">Final</p>' + item('cierre', '✓', 'Cierre del caso') +
      item('revision', pend ? '!' : '✓', 'Revisión', pend ? `${pend} pendiente${pend > 1 ? 's' : ''}` : 'Listo para asignar');
  }

  function pintarEditor() {
    const ed = st.ed;
    app.innerHTML = `<div class="ed-barra">
        <button class="btn btn-chico" data-acc="ed-volver">Volver a casos</button>
        <h1 id="ed-titulo">${esc(C().titulo || 'Caso sin título')}</h1>
        <span class="ed-estado ${ed.sucio ? 'sucio' : ''}" id="ed-estado">${ed.sucio ? 'Cambios sin guardar' : 'Guardado'}</span>
        <button class="btn" data-acc="ed-previa">Vista previa</button>
        <button class="btn" data-acc="ed-exportar">Exportar</button>
        <button class="btn btn-primario" data-acc="ed-guardar">Guardar</button></div>
      <div class="ed-grid"><nav class="ed-indice" id="ed-indice" aria-label="Secciones del caso">${htmlIndice()}</nav><div id="ed-form"></div></div>`;
    pintarForm();
  }
  function refrescarIndice() {
    const ind = document.getElementById('ed-indice'); if (ind) ind.innerHTML = htmlIndice();
    const t = document.getElementById('ed-titulo'); if (t) t.textContent = C().titulo || 'Caso sin título';
  }
  function marcarSucio() {
    st.ed.sucio = true;
    const e = document.getElementById('ed-estado');
    if (e) { e.textContent = 'Cambios sin guardar'; e.classList.add('sucio'); }
  }
  function pintarForm(scrollId) {
    const f = document.getElementById('ed-form');
    if (!f) return;
    const sel = st.ed.sel;
    if (sel === 'general') f.innerHTML = formGeneral();
    else if (sel === 'paciente') f.innerHTML = formPaciente();
    else if (sel === 'cierre') f.innerHTML = formCierre();
    else if (sel === 'revision') f.innerHTML = formRevision();
    else if (sel.startsWith('e:')) f.innerHTML = formEtapa(Number(sel.slice(2)));
    refrescarIndice();
    if (scrollId) { const el = document.getElementById(scrollId); if (el) el.scrollIntoView({ block: 'center' }); }
  }

  function formGeneral() {
    return `<section class="ed-seccion"><h2>Datos generales</h2>
      ${campo('Título del caso', 'titulo', { ph: 'Por ejemplo: disnea súbita en una mujer de 34 años' })}
      <div class="fila-2"><label class="campo"><span>Materia</span><input data-p="materia" list="materias" value="${esc(val('materia'))}"><datalist id="materias"><option>Fisiopatología Médica</option><option>Terapéutica Médica</option><option>Clínica Médica</option></datalist></label>
      ${campo('Tiempo estimado (minutos)', 'tiempo_min', { numero: true })}</div>
      ${selector('Ícono de la tarjeta del caso', 'icono', Object.assign({ '': 'Automático (según el título)' }, Object.fromEntries(Object.entries((window.CCIlus || {}).ICONOS_CASO || {}).map(([k, x]) => [k, x.nombre]))))}
      ${campo('Introducción para el alumno', 'introduccion', { area: true, filas: 4, ayuda: 'Se muestra antes de la primera etapa. No adelantes el diagnóstico.' })}
      ${lineas('Objetivos de aprendizaje', 'objetivos', 'Uno por línea. Empieza con un verbo: reconocer, explicar, decidir, calcular.')}
      ${lineas('Niveles para el desglose del puntaje', 'dominios', 'Opcional. Uno por línea, por ejemplo: Transmisión sináptica. Si lo dejas vacío se usan Diagnóstico, Fisiopatología, Terapéutica y Seguimiento.')}
      <label class="check"><input type="checkbox" data-p="ajustes.confianza" ${getPath(C(), 'ajustes.confianza') ? 'checked' : ''}>Pedir al alumno que indique cuánta seguridad tiene antes de responder cada pregunta</label>
      </section>`;
  }
  function formPaciente() {
    return `<section class="ed-seccion"><h2>Paciente al inicio</h2>
      <p class="ayuda">Esto aparece en la ficha lateral desde la primera etapa. Lo que cambie después se agrega en cada etapa.</p>
      ${campo('Descripción breve', 'paciente.descripcion', { area: true, filas: 2, ph: 'Hombre de 68 años con diabetes tipo 2 y ERC G4' })}
      <div class="fila-3">${campo('Nombre del paciente', 'paciente.nombre', { ph: 'Opcional, por ejemplo: Don Ramiro' })}
        ${selector('Sexo', 'paciente.sexo', { '': 'Según la descripción', h: 'Hombre', m: 'Mujer' })}
        ${campo('Edad (años)', 'paciente.edad', { numero: true, ph: 'Según la descripción' })}</div>
      <p class="ayuda" style="margin-top:-6px">Con el sexo y la edad se dibuja al paciente en la ficha; su expresión cambia con la gravedad de los signos vitales.</p>
      <h3>Signos vitales</h3>${filasEditor('paciente.vitales', false)}
      <h3>Laboratorio y estudios previos</h3>${filasEditor('paciente.labs', true)}
      <h3>Medicamentos</h3>${lineas('Medicamentos activos', 'paciente.medicamentos', 'Uno por línea, con dosis y frecuencia.')}
      </section>`;
  }
  function formCierre() {
    return `<section class="ed-seccion"><h2>Cierre del caso</h2>
      <p class="ayuda">El alumno lo ve al terminar la última etapa, junto con su desempeño y su reflexión.</p>
      ${campo('Diagnóstico final', 'cierre.diagnostico', { area: true, filas: 2 })}
      ${campo('Fisiopatología', 'cierre.fisiopatologia', { area: true, filas: 6 })}
      ${campo('Plan terapéutico definitivo', 'cierre.plan', { area: true, filas: 5, ayuda: 'Incluye mecanismo, dosis, vigilancia y duración. Déjalo vacío si el caso no trata de tratamiento.' })}
      ${campo('Qué pasó después (opcional)', 'cierre.epilogo', { area: true, filas: 3 })}
      ${lineas('Puntos clave generales', 'cierre.puntos_clave', 'Opcional. Útil en casos sin enfoque diagnóstico o terapéutico.')}
      ${lineas('Puntos clave diagnósticos', 'cierre.puntos_diagnosticos')}
      ${lineas('Puntos clave terapéuticos', 'cierre.puntos_terapeuticos')}
      ${lineas('Referencias', 'cierre.referencias', 'Una por línea.')}
      <h3>Reflexión final</h3>
      ${lineas('Preguntas de reflexión', 'cierre.reflexion', 'Una por línea. Si escribes preguntas aquí, el alumno contesta estas al final. Si lo dejas vacío, la plataforma usa sus preguntas automáticas.', 6)}
      <label class="check"><input type="checkbox" data-p="cierre.reflexion_errores" ${(getPath(C(), 'cierre.reflexion_errores') === undefined ? !arr(getPath(C(), 'cierre.reflexion')).length : getPath(C(), 'cierre.reflexion_errores') !== false) ? 'checked' : ''}>Agregar también preguntas sobre las respuestas en que el alumno se equivocó</label>
      </section>`;
  }
  function formRevision() {
    const P = validar(C());
    return `<section class="ed-seccion"><h2>Revisión</h2>
      ${P.length ? `<p>Antes de asignar el caso, completa lo siguiente:</p><ul class="problemas">${P.map((x) => `<li><button data-sel="${x.sel}">${esc(x.msg)}</button></li>`).join('')}</ul>`
        : '<div class="aviso aviso-ok">El caso está completo. Guárdalo y asígnalo a un grupo desde la sección Grupos.</div>'}
      <p class="ayuda" style="margin-top:16px">Los cambios que guardes no afectan a los alumnos que ya empezaron el caso: cada uno conserva la versión con la que inició.</p></section>`;
  }

  function formEtapa(i) {
    const e = arr(C().etapas)[i];
    if (!e) { st.ed.sel = 'general'; return formGeneral(); }
    const P = `etapas.${i}`;
    const n = arr(C().etapas).length;
    const tl = e.texto_libre ? e.texto_libre.tipo : '';
    const medsOn = Array.isArray(getPath(C(), `${P}.ficha.medicamentos`));
    const imgs = arr(e.imagenes);
    return `<section class="ed-seccion">
      <div class="encabezado" style="margin-bottom:12px"><h2>Etapa ${i + 1}</h2><div class="acciones">
        ${botonesMover('etapas', i, n, 'etapa')}
        <button class="btn btn-chico" data-acc="etapa-duplicar" data-i="${i}">Duplicar</button>
        <button class="btn btn-chico btn-peligro" data-acc="quitar" data-path="etapas" data-i="${i}" data-confirmar="¿Eliminar la etapa ${i + 1} con todas sus preguntas?">Eliminar</button></div></div>
      <div class="fila-2">${selector('Tipo de etapa', `${P}.tipo`, TIPOS_ETAPA)}${campo('Título', `${P}.titulo`, { ph: 'Por ejemplo: laboratorios de ingreso' })}</div>
      ${campo('Momento y lugar', `${P}.momento`, { ph: 'Por ejemplo: Urgencias · 08:40, o bien: Día 3 · Hospitalización', ayuda: 'Opcional. Aparece arriba del título y como transición breve cuando el alumno llega a esta etapa.' })}
      ${campo('Texto de la etapa', `${P}.texto`, { area: true, filas: 8, ayuda: 'Deja una línea en blanco entre párrafos. **Dos asteriscos** para negritas; líneas que empiecen con guion forman una lista.' })}

      <h3>Imágenes</h3>
      ${imgs.map((im, k) => `<div class="miniatura"><img src="${esc(im.url)}" alt=""><input data-p="${P}.imagenes.${k}.pie" value="${esc(im.pie || '')}" placeholder="Pie de imagen (por ejemplo: ECG de 12 derivaciones al ingreso)">
        <button class="btn btn-icono btn-peligro" data-acc="quitar" data-path="${P}.imagenes" data-i="${k}" aria-label="Quitar imagen">✕</button></div>`).join('')}
      <div class="acciones"><label class="btn btn-chico">Subir imagen<input type="file" accept="image/*" hidden data-subir="${i}"></label>
        <button class="btn btn-chico" data-acc="img-enlace" data-i="${i}">Agregar con un enlace</button></div>

      <h3>Resultados de esta etapa</h3>
      <p class="ayuda">Aparecen como tabla en la etapa y actualizan la ficha del paciente. Si repites un nombre (por ejemplo Potasio), se reemplaza el valor anterior.</p>
      <p style="font-weight:600;margin:12px 0 6px">Signos vitales</p>${filasEditor(`${P}.ficha.vitales`, false)}
      <div class="fila-2" style="margin-top:12px">
        ${selector('Ritmo en el monitor', `${P}.ficha.monitor.ritmo`, { '': i === 0 ? 'Sinusal (o FA si la FC dice «irregular»)' : 'Sin cambio', sinusal: 'Sinusal', fa: 'Fibrilación auricular', flutter: 'Flutter auricular', tv: 'Taquicardia ventricular', fv: 'Fibrilación ventricular', asistolia: 'Asistolia' })}
        ${selector('Trazo del ECG', `${P}.ficha.monitor.ecg`, { '': i === 0 ? 'Normal' : 'Sin cambio', ninguna: 'Normal', st_elevado: 'ST elevado', st_deprimido: 'ST deprimido', t_picudas: 'T picudas', t_invertidas: 'T invertidas', qrs_ancho: 'QRS ancho' })}</div>
      <p class="ayuda">El monitor animado usa FC, TA, PAM, FR, SpO₂ y temperatura; los demás signos aparecen en «Otros parámetros». El ritmo y el trazo se mantienen en las etapas siguientes hasta que otra etapa los cambie.</p>
      <p style="font-weight:600;margin:16px 0 6px">Laboratorio y estudios</p>${filasEditor(`${P}.ficha.labs`, true)}
      <label class="check" style="margin-top:16px"><input type="checkbox" data-toggle="${P}.ficha.medicamentos" data-def="[]" ${medsOn ? 'checked' : ''}>Esta etapa cambia los medicamentos activos</label>
      ${medsOn ? lineas('Medicamentos activos a partir de esta etapa', `${P}.ficha.medicamentos`, 'Reemplaza la lista completa. Uno por línea.') : ''}

      <h3>Pensar antes de ver las opciones</h3>
      <div class="fila-2"><label class="campo"><span>El alumno escribe primero</span><select data-tl="${i}">
        <option value="" ${!tl ? 'selected' : ''}>Nada, ve las preguntas directamente</option>
        <option value="hipotesis" ${tl === 'hipotesis' ? 'selected' : ''}>Su hipótesis diagnóstica</option>
        <option value="plan" ${tl === 'plan' ? 'selected' : ''}>Su plan terapéutico</option>
        <option value="prediccion" ${tl === 'prediccion' ? 'selected' : ''}>Su predicción de lo que va a pasar</option>
        <option value="explicacion" ${tl === 'explicacion' ? 'selected' : ''}>Su explicación del mecanismo</option></select></label>
      ${tl ? campo('Indicación para el alumno', `${P}.texto_libre.indicacion`, { ph: 'Con lo que sabes hasta ahora, escribe…' }) : ''}</div>
      </section>
      <section class="ed-seccion"><h2>Preguntas de esta etapa</h2>
        ${arr(e.preguntas).length ? '' : '<p class="ayuda">Esta etapa no tiene preguntas: el alumno pasa directo a la siguiente.</p>'}
        ${arr(e.preguntas).map((p, j) => formPregunta(i, j, p, arr(e.preguntas).length)).join('')}
        <p style="font-weight:600;margin:18px 0 0">Agregar pregunta</p>
        <div class="agregar-tipos">${Object.entries(TIPOS_PREGUNTA).map(([k, t]) => `<button class="btn btn-chico" data-acc="preg-agregar" data-e="${i}" data-tipo="${k}">${t}</button>`).join('')}</div>
      </section>`;
  }

  const esMarcarEd = (p) => p.tipo === 'indicaciones' || p.tipo === 'estudios';

  function opcionesDominio(p) {
    const propios = arr(C().dominios).filter(Boolean);
    const o = propios.length ? Object.fromEntries(propios.map((d) => [d, d])) : Object.assign({}, DOMINIOS);
    if (p.dominio && !(p.dominio in o)) o[p.dominio] = nombreDominio(p.dominio);
    return o;
  }

  function formPregunta(i, j, p, n) {
    const P = `etapas.${i}.preguntas.${j}`;
    const tx = ['terapeutica', 'seguimiento'].includes(p.dominio);
    let cuerpo = '';
    if (['unica', 'monitoreo', 'indicaciones', 'estudios'].includes(p.tipo)) {
      const valores = p.tipo === 'estudios'
        ? { indicada: 'Oportuno', innecesaria: 'Innecesario', danina: 'Riesgoso' }
        : p.tipo === 'indicaciones'
        ? { indicada: 'Indicada', innecesaria: 'Innecesaria', danina: 'Dañina' }
        : { optima: 'Óptima', aceptable: 'Aceptable', suboptima: 'Subóptima', danina: 'Dañina' };
      const ops = arr(p.opciones);
      cuerpo += `<p style="font-weight:600;margin:6px 0 2px">Opciones</p><p class="ayuda" style="margin:0 0 8px">Escríbelas en el orden que prefieras: el alumno las verá mezcladas.</p>` + ops.map((o, k) => {
        const Q = `${P}.opciones.${k}`;
        return `<div class="ed-op"><div class="ed-op-cab"><b>${letra(k)}</b>${`<select data-p="${Q}.valor" aria-label="Valor de la opción">${Object.entries(valores).map(([vk, vt]) => `<option value="${vk}" ${o.valor === vk ? 'selected' : ''}>${vt}</option>`).join('')}</select>`}
          <span class="espacio"></span>${botonesMover(`${P}.opciones`, k, ops.length, 'opción')}
          <button class="btn btn-icono btn-peligro" data-acc="quitar" data-path="${P}.opciones" data-i="${k}" aria-label="Quitar opción">✕</button></div>
          <textarea data-p="${Q}.texto" rows="2" placeholder="Texto de la opción" aria-label="Texto de la opción">${esc(o.texto || '')}</textarea>
          <textarea data-p="${Q}.justificacion" rows="2" placeholder="Por qué es ${(valores[o.valor] || '').toLowerCase()}: el alumno lo lee al responder" aria-label="Justificación" style="margin-top:8px">${esc(o.justificacion || '')}</textarea>
          <input data-p="${Q}.referencia" value="${esc(o.referencia || '')}" placeholder="Referencia (opcional)" aria-label="Referencia" style="margin-top:8px">
          <label class="check"><input type="checkbox" data-toggle="${Q}.consecuencia" data-def='{"titulo":"","texto":""}' ${o.consecuencia ? 'checked' : ''}>Si la ${p.tipo === 'indicaciones' ? 'indican' : (p.tipo === 'estudios' ? 'piden' : 'eligen')}, mostrar qué le pasa al paciente</label>
          ${o.consecuencia ? `<div class="subcaja"><input data-p="${Q}.consecuencia.titulo" value="${esc(o.consecuencia.titulo || '')}" placeholder="Cuándo (por ejemplo: al día siguiente)" aria-label="Momento de la consecuencia">
            <textarea data-p="${Q}.consecuencia.texto" rows="2" placeholder="Qué le pasa al paciente" aria-label="Consecuencia" style="margin-top:8px">${esc(o.consecuencia.texto || '')}</textarea></div>` : ''}
        </div>`;
      }).join('') + `<button class="btn btn-chico" data-acc="op-agregar" data-path="${P}.opciones" data-valor="${esMarcarEd(p) ? 'innecesaria' : 'suboptima'}">Agregar opción</button>`;
      if (p.tipo === 'indicaciones' || p.tipo === 'estudios') cuerpo += `<div class="fila-2" style="margin-top:14px">${campo(p.tipo === 'estudios' ? 'Descuento por cada estudio innecesario' : 'Descuento por cada indicación innecesaria', `${P}.penalizacion_innecesaria`, { numero: true, ayuda: 'De 0 a 1. Con 0.25, cuatro de más restan lo mismo que uno riesgoso.' })}</div>`;
      else cuerpo += `<div class="fila-2" style="margin-top:14px">${campo('Crédito de una opción aceptable', `${P}.credito_aceptable`, { numero: true, ph: '0.5', ayuda: 'De 0 a 1. Si lo dejas vacío vale 0.5.' })}</div>`;
    } else if (p.tipo === 'priorizacion') {
      const els = arr(p.elementos);
      cuerpo += `<p class="ayuda">Escríbelos en el orden correcto. Al alumno se le muestran mezclados y gana puntaje por cada uno que deje en su lugar.</p>` + els.map((x, k) => {
        const Q = `${P}.elementos.${k}`;
        return `<div class="ed-op"><div class="ed-op-cab"><b>${k + 1}.º</b><input data-p="${Q}.texto" value="${esc(x.texto || '')}" placeholder="Intervención" aria-label="Intervención">
          ${botonesMover(`${P}.elementos`, k, els.length, 'elemento')}
          <button class="btn btn-icono btn-peligro" data-acc="quitar" data-path="${P}.elementos" data-i="${k}" aria-label="Quitar elemento">✕</button></div>
          <textarea data-p="${Q}.justificacion" rows="2" placeholder="Por qué va en este lugar" aria-label="Justificación">${esc(x.justificacion || '')}</textarea></div>`;
      }).join('') + `<button class="btn btn-chico" data-acc="el-agregar" data-path="${P}.elementos">Agregar elemento</button>`;
    } else if (p.tipo === 'dosis') {
      const D = `${P}.dosis`;
      const d = p.dosis || {};
      cuerpo += `<div class="fila-3">${campo('Valor correcto', `${D}.correcta`, { numero: true })}${campo('Unidad', `${D}.unidad`, { ph: 'mg, mL, U/h…' })}${campo('Tolerancia (±)', `${D}.tolerancia`, { numero: true, ayuda: '0 exige el valor exacto.' })}</div>
        <div class="fila-2">${campo('Es dañina si es menor que', `${D}.danino_menor`, { numero: true, ayuda: 'Opcional.' })}${campo('Es dañina si es mayor que', `${D}.danino_mayor`, { numero: true, ayuda: 'Opcional.' })}</div>
        ${campo('Cálculo paso a paso', `${D}.calculo`, { area: true, filas: 4, ayuda: 'El alumno lo ve al responder.' })}
        <label class="check"><input type="checkbox" data-toggle="${D}.consecuencia" data-def='{"titulo":"","texto":""}' ${d.consecuencia ? 'checked' : ''}>Si la dosis es dañina, mostrar qué le pasa al paciente</label>
        ${d.consecuencia ? `<div class="subcaja"><input data-p="${D}.consecuencia.titulo" value="${esc(d.consecuencia.titulo || '')}" placeholder="Cuándo" aria-label="Momento">
          <textarea data-p="${D}.consecuencia.texto" rows="2" placeholder="Qué le pasa al paciente" aria-label="Consecuencia" style="margin-top:8px">${esc(d.consecuencia.texto || '')}</textarea></div>` : ''}`;
    }
    return `<div class="ed-preg ${tx ? 'tipo-terapia' : ''}" id="edp-${esc(p.id)}">
      <div class="ed-preg-cab"><strong>Pregunta ${j + 1}</strong>
        ${botonesMover(`etapas.${i}.preguntas`, j, n, 'pregunta')}
        <button class="btn btn-chico" data-acc="preg-duplicar" data-e="${i}" data-j="${j}">Duplicar</button>
        <button class="btn btn-chico btn-peligro" data-acc="quitar" data-path="etapas.${i}.preguntas" data-i="${j}" data-confirmar="¿Eliminar la pregunta ${j + 1}?">Eliminar</button></div>
      <div class="fila-3">${selector('Tipo', `${P}.tipo`, TIPOS_PREGUNTA, 'data-retipo="1"')}${selector('Dominio', `${P}.dominio`, opcionesDominio(p), 'data-repintar="1"')}${campo('Puntos', `${P}.puntos`, { numero: true })}</div>
      ${campo('Enunciado', `${P}.enunciado`, { area: true, filas: 2 })}
      ${cuerpo}
      <h3 style="font-size:.98rem">Para recordar</h3>
      ${campo('Explicación general', `${P}.explicacion`, { area: true, filas: 3, ayuda: 'La ven todos al responder, acierten o no.' })}
      ${campo('Perla clínica', `${P}.perla`, { area: true, filas: 2, ayuda: 'Opcional. Una sola idea para recordar; aparece en un recuadro dorado después de responder. Puedes usar **negritas**.' })}
      ${campo('Referencia', `${P}.referencia`)}
    </div>`;
  }

  async function guardarCaso() {
    const P = validar(C());
    await q(sb.from('casos').update({ contenido: C() }).eq('id', st.ed.id));
    st.ed.sucio = false;
    const e = document.getElementById('ed-estado');
    if (e) { e.textContent = 'Guardado'; e.classList.remove('sucio'); }
    refrescarIndice();
    toast(P.length ? `Guardado. Quedan ${P.length} pendiente${P.length > 1 ? 's' : ''} en Revisión.` : 'Guardado');
  }

  async function subirImagen(i, archivo) {
    if (!archivo) return;
    if (archivo.size > 5 * 1024 * 1024) { toast('La imagen pesa más de 5 MB. Redúcela antes de subirla.'); return; }
    toast('Subiendo imagen…');
    const nombre = `${st.ed.id}/${Date.now()}-${archivoSeguro(archivo.name.replace(/\.[^.]+$/, ''))}.${(archivo.name.split('.').pop() || 'jpg').toLowerCase()}`;
    const { error } = await sb.storage.from('imagenes-casos').upload(nombre, archivo, { contentType: archivo.type, upsert: false });
    if (error) { toast('No se pudo subir: ' + mensajeError(error)); return; }
    const url = sb.storage.from('imagenes-casos').getPublicUrl(nombre).data.publicUrl;
    const lista = arr(getPath(C(), `etapas.${i}.imagenes`));
    lista.push({ url, pie: '' });
    setPath(C(), `etapas.${i}.imagenes`, lista);
    marcarSucio(); pintarForm();
    toast('Imagen agregada. Escribe su pie y guarda el caso.');
  }

  // Cambios en los campos del editor
  function alEditar(ev) {
    if (!st.ed) return;
    const t = ev.target;
    if (t.dataset.subir != null && ev.type === 'change') { subirImagen(Number(t.dataset.subir), t.files[0]); return; }
    if (t.dataset.toggle && ev.type === 'change') {
      setPath(C(), t.dataset.toggle, t.checked ? JSON.parse(t.dataset.def) : undefined);
      marcarSucio(); pintarForm(); return;
    }
    if (t.dataset.tl != null && ev.type === 'change') {
      const P = `etapas.${t.dataset.tl}.texto_libre`;
      const prev = getPath(C(), P) || {};
      setPath(C(), P, t.value ? { tipo: t.value, indicacion: prev.indicacion || '' } : null);
      marcarSucio(); pintarForm(); return;
    }
    if (!t.dataset.p) return;
    let v;
    if (t.type === 'checkbox') v = t.checked;
    else if (t.dataset.t === 'num') { const s = t.value.trim().replace(',', '.'); v = s === '' ? '' : (Number.isFinite(Number(s)) ? Number(s) : t.value); }
    else if (t.dataset.t === 'lineas') v = t.value.split('\n').map((s) => s.trim()).filter(Boolean);
    else v = t.value;
    setPath(C(), t.dataset.p, v);
    marcarSucio();
    if (ev.type === 'change' && t.dataset.retipo) { asegurarTipo(getPath(C(), t.dataset.p.replace(/\.tipo$/, ''))); pintarForm(); return; }
    if (ev.type === 'change' && (t.dataset.repintar || /\.opciones\.\d+\.valor$/.test(t.dataset.p))) { pintarForm(); return; }
    if (/^titulo$|^etapas\.\d+\.(titulo|tipo)$/.test(t.dataset.p)) refrescarIndice();
  }
  app.addEventListener('input', alEditar);
  app.addEventListener('change', alEditar);

  // ---------- Grupos ----------
  async function pintarGrupos() {
    app.innerHTML = '<p class="cargando">Cargando grupos…</p>';
    const [grupos, alumnos, asign] = await Promise.all([
      q(sb.from('grupos').select('*').order('nombre')),
      q(sb.from('alumnos').select('id,grupo_id')),
      q(sb.from('asignaciones').select('id,grupo_id'))
    ]);
    const cuenta = (lista, id) => lista.filter((x) => x.grupo_id === id).length;
    app.innerHTML = `<div class="encabezado"><h1>Grupos</h1></div>
      <form class="tarjeta" id="f-grupo" style="margin-bottom:24px"><h2 style="font-size:1.15rem;margin-bottom:12px">Nuevo grupo</h2>
        <div class="fila-3" style="align-items:end">
          <label class="campo"><span>Nombre</span><input name="nombre" placeholder="Fisiopatología, sección D01" required></label>
          <label class="campo"><span>Clave para los alumnos</span><input name="clave" value="${claveNueva()}" required><small>Sin importar mayúsculas, espacios ni guiones.</small></label>
          <div class="campo"><button class="btn btn-primario" type="submit">Crear grupo</button></div></div></form>
      ${grupos.length ? `<div class="rejilla">${grupos.map((g) => `<article class="grupo-carta${g.activo ? '' : ' inactivo'}" data-grupo="${g.id}" tabindex="0" role="link" aria-label="Abrir ${esc(g.nombre)}">
          <div class="carta-cab" style="justify-content:space-between"><h2>${esc(g.nombre)}</h2>${g.activo ? '<span class="chip chip-optima">Activo</span>' : '<span class="chip">Inactivo</span>'}</div>
          <div class="grupo-clave"><span>Clave para los alumnos</span><code>${esc(g.clave)}</code></div>
          <div class="grupo-cifras"><div><b>${cuenta(alumnos, g.id)}</b><span>alumnos</span></div><div><b>${cuenta(asign, g.id)}</b><span>casos asignados</span></div></div></article>`).join('')}</div>` : '<div class="vacio">Crea tu primer grupo. Después le asignas casos y compartes la clave con tus alumnos.</div>'}`;
    document.getElementById('f-grupo').onsubmit = async (ev) => {
      ev.preventDefault();
      const d = Object.fromEntries(new FormData(ev.target));
      try {
        const g = await q(sb.from('grupos').insert({ nombre: d.nombre.trim(), clave: d.clave.trim().toUpperCase() }).select().single());
        st.grupoId = g.id; ir('grupo');
      } catch (e) { toast(/duplicate|unique/i.test(e.message) ? 'Esa clave ya la usa otro grupo. Elige otra.' : mensajeError(e)); }
    };
  }

  async function pintarGrupo() {
    app.innerHTML = '<p class="cargando">Cargando grupo…</p>';
    const id = st.grupoId;
    const [g, asign, alumnos, casos] = await Promise.all([
      q(sb.from('grupos').select('*').eq('id', id).single()),
      q(sb.from('asignaciones').select('*').eq('grupo_id', id)),
      q(sb.from('alumnos').select('id,codigo,nombre,creado,fallidos,pin_hash').eq('grupo_id', id).order('nombre')),
      cargarCasos()
    ]);
    const nombreCaso = (cid) => (casos.find((c) => c.id === cid) || {}).titulo || 'Caso eliminado';
    const libres = casos.filter((c) => !asign.some((a) => a.caso_id === c.id));
    app.innerHTML = `<p style="margin:0 0 12px"><button class="enlace" data-ir-grupos style="padding-left:0">Volver a grupos</button></p>
      <div class="encabezado"><h1>${esc(g.nombre)}</h1><button class="btn btn-peligro" data-acc="grupo-borrar">Eliminar grupo</button></div>
      <form class="tarjeta" id="f-gdatos"><div class="fila-3" style="align-items:end">
        <label class="campo"><span>Nombre</span><input name="nombre" value="${esc(g.nombre)}" required></label>
        <label class="campo"><span>Clave</span><input name="clave" value="${esc(g.clave)}" required></label>
        <div class="campo"><label class="check"><input type="checkbox" name="activo" ${g.activo ? 'checked' : ''}>Grupo activo (los alumnos pueden entrar)</label></div></div>
        <button class="btn btn-primario" type="submit">Guardar datos del grupo</button></form>

      <div class="seccion"><h2>Casos asignados</h2>
        ${asign.length ? `<table class="tabla-panel"><thead><tr><th>Caso</th><th>Abre</th><th>Cierra</th><th></th></tr></thead><tbody>
          ${asign.map((a) => `<tr data-asig="${a.id}"><td><strong>${esc(nombreCaso(a.caso_id))}</strong></td>
            <td><input type="datetime-local" data-campo="abre" value="${aLocal(a.abre)}" aria-label="Abre"></td>
            <td><input type="datetime-local" data-campo="cierra" value="${aLocal(a.cierra)}" aria-label="Cierra"></td>
            <td><div class="acciones"><button class="btn btn-chico" data-acc="asig-guardar" data-id="${a.id}">Guardar fechas</button>
            <button class="btn btn-chico btn-peligro" data-acc="asig-quitar" data-id="${a.id}">Quitar</button></div></td></tr>`).join('')}</tbody></table>
          <p class="ayuda" style="margin-top:8px">Sin fecha de apertura, el caso está disponible de inmediato; sin fecha de cierre, no cierra.</p>` : '<p class="ayuda">Este grupo todavía no tiene casos.</p>'}
        ${libres.length ? `<form class="tarjeta" id="f-asig" style="margin-top:14px"><h3 style="font-size:1.05rem;margin-bottom:12px">Asignar un caso</h3><div class="fila-3" style="align-items:end">
          <label class="campo"><span>Caso</span><select name="caso">${libres.map((c) => `<option value="${c.id}">${esc(c.titulo)}${validar(c.contenido).length ? ' (incompleto)' : ''}</option>`).join('')}</select></label>
          <label class="campo"><span>Abre</span><input type="datetime-local" name="abre"></label>
          <label class="campo"><span>Cierra</span><input type="datetime-local" name="cierra"></label></div>
          <button class="btn btn-primario" type="submit">Asignar caso</button></form>` : ''}
      </div>

      <div class="seccion"><h2>Alumnos (${alumnos.length})</h2>
        ${alumnos.length ? `<table class="tabla-panel"><thead><tr><th>Código</th><th>Nombre</th><th>Registro</th><th>Acceso</th><th></th></tr></thead><tbody>
          ${alumnos.map((a) => `<tr><td>${esc(a.codigo)}</td><td>${esc(a.nombre)}</td><td>${esc(fecha(a.creado, false))}</td>
            <td>${a.fallidos >= 8 ? '<span class="chip chip-danina">Bloqueado</span>' : !a.pin_hash ? '<span class="chip chip-aceptable">Elegirá PIN nuevo</span>' : '<span class="chip">Normal</span>'}</td>
            <td><div class="acciones"><button class="btn btn-chico" data-acc="alumno-pin" data-id="${a.id}" data-nombre="${esc(a.nombre)}">Reiniciar PIN</button>
            <button class="btn btn-chico btn-peligro" data-acc="alumno-borrar" data-id="${a.id}" data-nombre="${esc(a.nombre)}">Eliminar</button></div></td></tr>`).join('')}
          </tbody></table>` : `<p class="ayuda">Los alumnos se registran solos al entrar con la clave <strong>${esc(g.clave)}</strong> en la página del alumno.</p>`}
      </div>`;

    document.getElementById('f-gdatos').onsubmit = async (ev) => {
      ev.preventDefault();
      const f = ev.target;
      try {
        await q(sb.from('grupos').update({ nombre: f.nombre.value.trim(), clave: f.clave.value.trim().toUpperCase(), activo: f.activo.checked }).eq('id', id));
        toast('Grupo guardado'); pintarGrupo();
      } catch (e) { toast(/duplicate|unique/i.test(e.message) ? 'Esa clave ya la usa otro grupo.' : mensajeError(e)); }
    };
    const fa = document.getElementById('f-asig');
    if (fa) fa.onsubmit = async (ev) => {
      ev.preventDefault();
      const abre = deLocal(fa.abre.value); const cierra = deLocal(fa.cierra.value);
      if (abre && cierra && cierra <= abre) { toast('La fecha de cierre debe ser posterior a la de apertura.'); return; }
      try { await q(sb.from('asignaciones').insert({ grupo_id: id, caso_id: fa.caso.value, abre, cierra })); toast('Caso asignado'); pintarGrupo(); }
      catch (e) { toast(mensajeError(e)); }
    };
  }

  // ---------- Resultados ----------
  async function pintarResultados() {
    app.innerHTML = '<p class="cargando">Cargando…</p>';
    const [casos, asign, grupos] = await Promise.all([
      cargarCasos(),
      q(sb.from('asignaciones').select('caso_id,grupo_id')),
      q(sb.from('grupos').select('id,nombre').order('nombre'))
    ]);
    const conAsig = casos.filter((c) => asign.some((a) => a.caso_id === c.id));
    if (!conAsig.length) {
      app.innerHTML = '<div class="encabezado"><h1>Resultados</h1></div><div class="vacio">Cuando asignes un caso a un grupo, aquí verás el avance de cada alumno.</div>';
      return;
    }
    if (!conAsig.some((c) => c.id === st.res.caso)) { st.res.caso = conAsig[0].id; st.res.grupo = ''; }
    const gruposCaso = grupos.filter((g) => asign.some((a) => a.caso_id === st.res.caso && a.grupo_id === g.id));
    if (st.res.grupo && !gruposCaso.some((g) => g.id === st.res.grupo)) st.res.grupo = '';
    app.innerHTML = `<div class="encabezado"><h1>Resultados</h1><button class="btn" data-acc="res-csv">Exportar a Excel (CSV)</button></div>
      <div class="filtros">
        <label class="campo"><span>Caso</span><select id="res-caso">${conAsig.map((c) => `<option value="${c.id}" ${c.id === st.res.caso ? 'selected' : ''}>${esc(c.titulo)}</option>`).join('')}</select></label>
        <label class="campo"><span>Grupo</span><select id="res-grupo"><option value="">Todos los grupos</option>${gruposCaso.map((g) => `<option value="${g.id}" ${g.id === st.res.grupo ? 'selected' : ''}>${esc(g.nombre)}</option>`).join('')}</select></label>
      </div><div id="res-cuerpo"><p class="cargando">Calculando…</p></div>`;
    document.getElementById('res-caso').onchange = (e) => { st.res.caso = e.target.value; st.res.grupo = ''; pintarResultados(); };
    document.getElementById('res-grupo').onchange = (e) => { st.res.grupo = e.target.value; cargarResultados(); };
    cargarResultados();
  }

  async function cargarResultados() {
    const cuerpo = document.getElementById('res-cuerpo');
    if (!cuerpo) return;
    try {
      const args = { p_caso: st.res.caso, p_grupo: st.res.grupo || null };
      const [datos, est] = await Promise.all([rpc('cc_resultados', args), rpc('cc_estadisticas', args)]);
      st.res.datos = datos; st.res.est = est;
      cuerpo.innerHTML = htmlResultados(datos, est);
    } catch (e) { cuerpo.innerHTML = `<div class="aviso aviso-error">${esc(mensajeError(e))}</div>`; }
  }

  // ---------- Tablero de resultados ----------
  const IL = window.CCIlus;
  const ic = (n) => (IL ? IL.icono(n) : '');
  const media = (vals) => (vals.length ? vals.reduce((s, x) => s + x, 0) / vals.length : null);
  const mediana = (vals) => {
    if (!vals.length) return null;
    const o = [...vals].sort((a, b) => a - b); const m = Math.floor(o.length / 2);
    return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
  };
  const minutos = (m) => (m == null ? '—' : `${Math.round(m)}<em> min</em>`);
  const estadoAlumno = (d) => (!d.intento_id ? 'nuevo' : d.terminado ? 'terminado' : 'curso');
  const FILTROS = {
    todos: ['Todos', () => true],
    curso: ['En curso', (d) => estadoAlumno(d) === 'curso'],
    terminado: ['Terminaron', (d) => estadoAlumno(d) === 'terminado'],
    nuevo: ['Sin iniciar', (d) => estadoAlumno(d) === 'nuevo'],
    responder: ['Reflexión por responder', (d) => d.reflexion && !d.retro],
    danina: ['Con decisiones dañinas', (d) => d.calificacion && d.calificacion.daninas > 0]
  };
  const tonoPuntaje = (p) => (p >= 90 ? 'optima' : p >= 70 ? 'primario' : p >= 60 ? 'aceptable' : 'danina');

  function filasAlumnos() {
    const r = st.res;
    const doms = r.doms || [];
    const q2 = (r.buscar || '').trim().toLowerCase();
    let lista = r.datos.filter((FILTROS[r.filtro || 'todos'] || FILTROS.todos)[1])
      .filter((d) => !q2 || `${d.nombre} ${d.codigo}`.toLowerCase().includes(q2));
    if (r.orden === 'puntaje') lista = [...lista].sort((a, b) => Number((b.calificacion || {}).puntaje ?? -1) - Number((a.calificacion || {}).puntaje ?? -1));
    if (r.orden === 'danina') lista = [...lista].sort((a, b) => Number((b.calificacion || {}).daninas || 0) - Number((a.calificacion || {}).daninas || 0));
    const multi = !r.grupo;
    if (!lista.length) return `<tr><td colspan="${6 + doms.length + (multi ? 1 : 0)}" class="nota" style="padding:20px;text-align:center">Ningún alumno coincide con la búsqueda o el filtro.</td></tr>`;
    return lista.map((d) => {
      const c = d.calificacion || {};
      const e = estadoAlumno(d);
      const avance = c.total ? Math.round(100 * (c.contestadas || 0) / c.total) : 0;
      const estado = e === 'nuevo' ? '<span class="chip">Sin iniciar</span>'
        : e === 'terminado' ? '<span class="chip chip-optima">Terminado</span>'
          : `<span class="mini-avance" title="${c.contestadas} de ${c.total} preguntas"><span class="exp-barra"><i style="width:${Math.max(4, avance)}%"></i></span>${avance}%</span>`;
      const reflex = !d.reflexion ? (d.terminado ? '<span class="chip">Pendiente</span>' : '')
        : d.retro ? `<span class="chip chip-optima">${d.retro_leida ? 'Respondida y leída' : 'Respondida'}</span>` : '<span class="chip chip-terapia">Por responder</span>';
      const sellos = IL && arr(d.insignias).length ? `<span class="exp-sellos">${arr(d.insignias).filter((k) => IL.INSIGNIAS[k]).map((k) => `<span title="${esc(IL.INSIGNIAS[k].nombre)}">${ic(IL.INSIGNIAS[k].icono)}</span>`).join('')}</span>` : '';
      const iniciales = String(d.nombre || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
      return `<tr class="${d.intento_id ? 'clic' : ''}" ${d.intento_id ? `data-intento="${d.intento_id}" tabindex="0"` : ''}>
        <td><span class="alumno-celda"><span class="iniciales">${esc(iniciales)}</span><span><strong>${esc(d.nombre)}</strong><small>${esc(d.codigo)}</small></span></span></td>${multi ? `<td>${esc(d.grupo)}</td>` : ''}
        <td>${estado}</td><td class="num">${d.intento_id ? `<span class="pill-puntaje p-${tonoPuntaje(Number(c.puntaje || 0))}">${num(c.puntaje)}</span>` : ''}</td>
        ${doms.map((k) => `<td class="num">${d.intento_id && c.por_dominio && c.por_dominio[k] ? num(c.por_dominio[k].porcentaje, 0) + '%' : ''}</td>`).join('')}
        <td class="num">${c.daninas ? `<span class="alerta-texto">${ic('peligro')} ${c.daninas}</span>` : (d.intento_id ? '0' : '')}</td><td>${sellos}</td><td>${reflex}</td></tr>`;
    }).join('');
  }
  function refrescarTabla() {
    const tb = document.getElementById('res-filas');
    if (tb) tb.innerHTML = filasAlumnos();
    document.querySelectorAll('[data-res-filtro]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.resFiltro === (st.res.filtro || 'todos'))));
    document.querySelectorAll('[data-res-orden]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.resOrden === (st.res.orden || 'nombre'))));
  }

  function htmlResultados(datos, est) {
    const doms = [...new Set(arr(est.preguntas).map((p) => p.dominio || 'diagnostico'))];
    st.res.doms = doms;
    const ini = datos.filter((d) => d.intento_id);
    const ter = datos.filter((d) => d.terminado);
    const enCurso = ini.filter((d) => !d.terminado);
    const puntajes = ter.map((d) => Number(d.calificacion.puntaje || 0));
    const prom = media(puntajes);
    const med = mediana(puntajes);
    const durs = ter.map((d) => (new Date(d.terminado) - new Date(d.iniciado)) / 60000).filter((x) => x > 0);
    const conDanina = ini.filter((d) => d.calificacion && d.calificacion.daninas > 0);
    const porResponder = datos.filter((d) => d.reflexion && !d.retro);
    const multi = !st.res.grupo;
    const pc = (a, b) => (b ? Math.round(100 * a / b) : 0);

    // Tarjetas de resumen
    const kpi = (icono, valor, etiqueta, sub, clase = '') => `<div class="kpi ${clase}"><span class="kpi-ico">${ic(icono)}</span><div><b>${valor}</b><span>${etiqueta}</span>${sub ? `<small>${sub}</small>` : ''}</div></div>`;
    const kpis = `<div class="kpis">
      ${kpi('grafica', `${ter.length}<em> / ${datos.length}</em>`, 'terminaron el caso', `<span class="exp-barra"><i style="width:${pc(ter.length, datos.length)}%"></i></span>${ini.length} iniciaron`)}
      ${kpi('estrella', prom == null ? '—' : num(prom), 'promedio de 100', med == null ? 'de quienes terminaron' : `mediana ${num(med)}`)}
      ${kpi('reloj', minutos(mediana(durs)), 'tiempo típico', 'mediana de quienes terminaron')}
      ${kpi('peligro', String(conDanina.length), 'con decisiones dañinas', ini.length ? `${pc(conDanina.length, ini.length)}% de quienes iniciaron` : '', conDanina.length ? 'kpi-alerta' : '')}
      ${kpi('pluma', String(porResponder.length), 'reflexiones por responder', porResponder.length ? '<button class="enlace" data-res-filtro="responder" style="padding:0">Ver la lista</button>' : 'todas respondidas', porResponder.length ? 'kpi-oro' : '')}
    </div>`;

    // Distribución de puntajes (histograma de una sola serie)
    const rangos = [['< 60', 0, 60], ['60–69', 60, 70], ['70–79', 70, 80], ['80–89', 80, 90], ['90–100', 90, 101]];
    const cuentas = rangos.map(([, a, b]) => puntajes.filter((p) => p >= a && p < b).length);
    const maxC = Math.max(1, ...cuentas);
    const histo = `<div class="carta"><h3>Distribución de puntajes</h3><p class="carta-sub">${ter.length} alumno${ter.length === 1 ? '' : 's'} que terminaron</p>
      ${ter.length ? `<div class="histo" role="img" aria-label="${rangos.map(([t], i) => `${t}: ${cuentas[i]}`).join(', ')}">${rangos.map(([t], i) => `<div class="histo-col" title="${t} puntos: ${cuentas[i]} alumno${cuentas[i] === 1 ? '' : 's'}"><b>${cuentas[i] || ''}</b><span class="histo-barra${i === 0 ? ' baja' : ''}" style="height:${Math.max(cuentas[i] ? 6 : 0, Math.round(100 * cuentas[i] / maxC))}%"></span><small>${t}</small></div>`).join('')}</div>`
        : '<p class="nota">Aparecerá cuando alguien termine el caso.</p>'}</div>`;

    // Avance del grupo (barra segmentada con leyenda)
    const seg = (n, clase, txt) => (n ? `<i class="${clase}" style="flex:${n}" title="${txt}: ${n}"></i>` : '');
    const leyenda = (items) => `<ul class="leyenda">${items.map(([clase, txt, n]) => `<li><i class="${clase}"></i>${txt} <b>${n}</b></li>`).join('')}</ul>`;
    const sinEnviar = ter.filter((d) => !d.reflexion).length;
    const respondidas = datos.filter((d) => d.retro).length;
    const avance = `<div class="carta"><h3>Avance del grupo</h3><p class="carta-sub">${datos.length} alumnos registrados</p>
      <div class="barra-seg">${seg(datos.length - ini.length, 's-gris', 'Sin iniciar')}${seg(enCurso.length, 's-ambar', 'En curso')}${seg(ter.length, 's-verde', 'Terminaron')}</div>
      ${leyenda([['s-gris', 'Sin iniciar', datos.length - ini.length], ['s-ambar', 'En curso', enCurso.length], ['s-verde', 'Terminaron', ter.length]])}
      <p class="carta-sub" style="margin-top:16px">Reflexiones de quienes terminaron</p>
      ${ter.length ? `<div class="barra-seg">${seg(sinEnviar, 's-gris', 'Sin enviar')}${seg(porResponder.length, 's-oro', 'Por responder')}${seg(respondidas, 's-verde', 'Respondidas')}</div>
      ${leyenda([['s-gris', 'Sin enviar', sinEnviar], ['s-oro', 'Por responder', porResponder.length], ['s-verde', 'Respondidas', respondidas]])}` : '<p class="nota">Todavía nadie termina.</p>'}</div>`;

    // Promedio por nivel
    const niveles = `<div class="carta"><h3>Promedio por nivel</h3><p class="carta-sub">De quienes terminaron</p>
      ${ter.length ? `<div class="dominios">${doms.map((k) => {
        const m = media(ter.filter((d) => d.calificacion.por_dominio && d.calificacion.por_dominio[k]).map((d) => Number(d.calificacion.por_dominio[k].porcentaje)));
        return `<div class="dominio" title="${esc(nombreDominio(k))}: ${m == null ? 'sin datos' : num(m, 0) + '%'}"><span>${esc(nombreDominio(k))}</span><span class="dominio-barra"><i style="width:${m == null ? 0 : Math.max(0, Math.min(100, m))}%"></i></span><b>${m == null ? '—' : num(m, 0) + '%'}</b></div>`;
      }).join('')}</div>` : '<p class="nota">Aparecerá cuando alguien termine el caso.</p>'}</div>`;

    // Insignias del grupo
    const insignias = IL ? `<div class="carta"><h3>Insignias del grupo</h3><p class="carta-sub">Cuántos de los que terminaron ganaron cada una</p>
      <div class="insignias-grupo">${Object.entries(IL.INSIGNIAS).map(([k, x]) => {
        const n = ter.filter((d) => arr(d.insignias).includes(k)).length;
        return `<div class="insignia${n ? ' ganada' : ''}" title="${esc(x.desc)}"><span class="insignia-sello">${ic(x.icono)}</span><span class="insignia-texto"><strong>${esc(x.nombre)}</strong><small>${n} de ${ter.length}${ter.length ? ` (${pc(n, ter.length)}%)` : ''}</small></span></div>`;
      }).join('')}</div></div>` : '';

    // Requieren atención
    const persona = (d, extra) => `<li><button type="button" class="atencion-item" data-intento="${d.intento_id}"><span class="iniciales">${esc(String(d.nombre || '?').split(/\s+/).slice(0, 2).map((x) => x[0]).join('').toUpperCase())}</span><span><strong>${esc(d.nombre)}</strong><small>${extra}</small></span></button></li>`;
    const atencion = `<div class="carta"><h3>Requieren tu atención</h3>
      ${porResponder.length ? `<p class="carta-sub">${ic('pluma')} Reflexiones por responder</p><ul class="atencion">${porResponder.slice(0, 6).map((d) => persona(d, `${esc(d.grupo)} · ${num(d.calificacion.puntaje)} puntos`)).join('')}</ul>${porResponder.length > 6 ? `<button class="enlace" data-res-filtro="responder">Ver las ${porResponder.length}</button>` : ''}` : ''}
      ${conDanina.length ? `<p class="carta-sub">${ic('peligro')} Con decisiones dañinas</p><ul class="atencion">${[...conDanina].sort((a, b) => b.calificacion.daninas - a.calificacion.daninas).slice(0, 5).map((d) => persona(d, `${d.calificacion.daninas} decisi${d.calificacion.daninas === 1 ? 'ón dañina' : 'ones dañinas'}`)).join('')}</ul>` : ''}
      ${!porResponder.length && !conDanina.length ? `<p class="nota">${ic('bien')} Nada pendiente por ahora.</p>` : ''}</div>`;

    // Decisiones dañinas más frecuentes y preguntas más difíciles
    const dan = [];
    arr(est.preguntas).forEach((p, i) => {
      const d = p.distribucion || {};
      if (!d.n) return;
      if (['unica', 'monitoreo', 'indicaciones', 'estudios'].includes(p.tipo)) {
        arr(p.opciones).filter((o) => o.valor === 'danina').forEach((o) => {
          const n = (d.opciones || {})[o.id] || 0;
          if (n) dan.push({ n, de: d.n, texto: o.texto, p, i });
        });
      } else if (d.daninas) dan.push({ n: d.daninas, de: d.n, texto: p.tipo === 'dosis' ? 'Dosis fuera del límite seguro' : 'Respuesta dañina', p, i });
    });
    dan.sort((a, b) => b.n / b.de - a.n / a.de || b.n - a.n);
    const dificiles = arr(est.preguntas).map((p, i) => ({ p, i, d: p.distribucion || {} })).filter((x) => x.d.n)
      .sort((a, b) => Number(a.d.promedio) - Number(b.d.promedio)).slice(0, 5);
    const listaBarra = (items) => `<ol class="ranking">${items.join('')}</ol>`;
    const danHTML = `<div class="carta"><h3>Decisiones dañinas más frecuentes</h3>
      ${dan.length ? listaBarra(dan.slice(0, 5).map((x) => `<li><a href="#estp-${esc(x.p.id)}" data-ver-preg="${esc(x.p.id)}"><span class="ranking-texto"><strong>${esc(corto(x.texto, 90))}</strong><small>P${x.i + 1}, etapa ${x.p.numero_etapa}</small></span><span class="dist-barra peligro"><i style="width:${pc(x.n, x.de)}%"></i></span><b>${pc(x.n, x.de)}%</b></a></li>`))
        : `<p class="nota">${ic('escudo')} Nadie ha elegido una opción dañina.</p>`}</div>`;
    const difHTML = `<div class="carta"><h3>Preguntas más difíciles</h3>
      ${dificiles.length ? listaBarra(dificiles.map((x) => { const v = Math.round(100 * Number(x.d.promedio || 0)); return `<li><a href="#estp-${esc(x.p.id)}" data-ver-preg="${esc(x.p.id)}"><span class="ranking-texto"><strong>${esc(corto(x.p.enunciado, 90))}</strong><small>P${x.i + 1}, etapa ${x.p.numero_etapa}, ${x.d.n} resp.</small></span><span class="dist-barra"><i style="width:${v}%"></i></span><b>${v}%</b></a></li>`; }))
        : '<p class="nota">Aparecerán cuando haya respuestas.</p>'}</div>`;

    // Tabla de alumnos
    const tabla = `<div class="seccion"><div class="tabla-barra"><h2>Alumnos</h2>
        <label class="buscar">${ic('lupa')}<span class="sr">Buscar alumno</span><input id="res-buscar" type="search" placeholder="Buscar por nombre o código" value="${esc(st.res.buscar || '')}"></label></div>
      <div class="tabla-barra"><div class="filtro-chips" role="group" aria-label="Filtrar alumnos">${Object.entries(FILTROS).map(([k, [t, f]]) => `<button type="button" class="chip-filtro" data-res-filtro="${k}" aria-pressed="${(st.res.filtro || 'todos') === k}">${t} <b>${datos.filter(f).length}</b></button>`).join('')}</div>
        <div class="segmento" style="margin:0" role="group" aria-label="Ordenar">${[['nombre', 'Nombre'], ['puntaje', 'Puntaje'], ['danina', 'Dañinas']].map(([k, t]) => `<button type="button" data-res-orden="${k}" aria-pressed="${(st.res.orden || 'nombre') === k}">${t}</button>`).join('')}</div></div>
      ${datos.length ? `<div class="tabla-envoltura" style="max-width:none"><table class="tabla-panel tabla-alumnos"><thead><tr><th>Alumno</th>${multi ? '<th>Grupo</th>' : ''}<th>Estado</th><th class="num">Puntaje</th>${doms.map((d) => `<th class="num">${esc(nombreDominio(d))}</th>`).join('')}<th class="num">Dañinas</th><th>Insignias</th><th>Reflexión</th></tr></thead><tbody id="res-filas">${filasAlumnos()}</tbody></table></div>
      <p class="ayuda" style="margin-top:8px">Selecciona un alumno para ver su recorrido completo y responder su reflexión.</p>` : '<div class="vacio">Todavía no hay alumnos registrados en este grupo.</div>'}</div>`;

    // Por pregunta (detalle)
    const preguntas = arr(est.preguntas).map((p, i) => {
      const d = p.distribucion || {};
      const prom2 = d.n ? Math.round(100 * Number(d.promedio || 0)) : null;
      let det = '';
      if (['unica', 'monitoreo', 'indicaciones', 'estudios'].includes(p.tipo)) {
        det = arr(p.opciones).map((o, k) => {
          const pc2 = d.n ? Math.round(100 * ((d.opciones || {})[o.id] || 0) / d.n) : 0;
          const v = o.valor || (esMarcarEd(p) ? 'innecesaria' : 'suboptima');
          return `<div class="est-op"><span>${esMarcarEd(p) ? '' : `<b>${letra(k)}</b> `}${esc(corto(o.texto, 120))} <span class="chip chip-${esc(v)}">${esc(etiquetaValor(p, v))}</span></span><span class="dist-barra${v === 'danina' ? ' peligro' : ''}"><i style="width:${pc2}%"></i></span><b>${pc2}%</b></div>`;
        }).join('');
      } else {
        const pc2 = d.n ? Math.round(100 * (d.correctas || 0) / d.n) : 0;
        det = `<p class="ayuda" style="margin:10px 0 0">${pc2}% respondió ${p.tipo === 'priorizacion' ? 'con todo en su lugar' : 'con el valor correcto'}.</p>`;
      }
      return `<details class="est-preg" id="estp-${esc(p.id)}"><summary><div><small>P${i + 1}, etapa ${p.numero_etapa}, ${esc(TIPOS_PREGUNTA[p.tipo] || '')}, ${esc(nombreDominio(p.dominio))}</small>${esc(corto(p.enunciado, 150))}</div>
        <div class="est-num"><span>${d.n || 0} resp.</span>${prom2 == null ? '<span>—</span>' : `<span class="pill-puntaje p-${tonoPuntaje(prom2)}">${prom2}%</span>`}${d.daninas ? `<span class="alerta-texto">${d.daninas} dañina${d.daninas > 1 ? 's' : ''}</span>` : ''}</div></summary>
        <div style="margin-top:12px">${det}</div></details>`;
    }).join('');

    const errores = Object.entries(est.errores || {}).sort((a, b) => b[1] - a[1]);
    const maxE = errores.length ? errores[0][1] : 1;

    // Comparación entre grupos: solo con "Todos los grupos" y si hay más de uno
    const porGrupo = [];
    if (multi) datos.forEach((d) => {
      let g = porGrupo.find((x) => x.id === d.grupo_id);
      if (!g) porGrupo.push(g = { id: d.grupo_id, nombre: d.grupo, filas: [] });
      g.filas.push(d);
    });
    const comparacion = porGrupo.length < 2 ? '' : `<div class="seccion"><h2>Comparación por grupo</h2>
      <div class="tabla-envoltura" style="max-width:none"><table class="tabla-panel"><thead><tr><th>Grupo</th><th class="num">Alumnos</th><th class="num">Iniciaron</th><th class="num">Terminaron</th><th class="num">Promedio</th>${doms.map((d) => `<th class="num">${esc(nombreDominio(d))}</th>`).join('')}<th class="num">Con dañinas</th><th class="num">Reflexiones por responder</th></tr></thead><tbody>
      ${porGrupo.map((g) => {
        const gi = g.filas.filter((d) => d.intento_id);
        const gt = g.filas.filter((d) => d.terminado);
        const gp = media(gt.map((d) => Number(d.calificacion.puntaje || 0)));
        const gd = gi.filter((d) => d.calificacion && d.calificacion.daninas > 0).length;
        return `<tr class="clic" data-res-grupo="${g.id}" tabindex="0"><td><strong>${esc(g.nombre)}</strong></td><td class="num">${g.filas.length}</td><td class="num">${gi.length}</td><td class="num">${gt.length}</td><td class="num">${gp == null ? '—' : `<span class="pill-puntaje p-${tonoPuntaje(gp)}">${num(gp)}</span>`}</td>
          ${doms.map((k) => { const m = media(gt.filter((d) => d.calificacion.por_dominio && d.calificacion.por_dominio[k]).map((d) => Number(d.calificacion.por_dominio[k].porcentaje))); return `<td class="num">${m == null ? '—' : num(m, 0) + '%'}</td>`; }).join('')}
          <td class="num">${gd ? `<span class="alerta-texto">${gd}</span>` : '0'}</td><td class="num">${g.filas.filter((d) => d.reflexion && !d.retro).length}</td></tr>`;
      }).join('')}</tbody></table></div>
      <p class="ayuda" style="margin-top:8px">Promedio y porcentajes por nivel, solo de quienes terminaron. Selecciona un grupo para ver únicamente sus alumnos.</p></div>`;

    return `${kpis}
      <div class="tablero">${histo}${avance}${niveles}${insignias}</div>
      <div class="tablero tablero-3">${atencion}${danHTML}${difHTML}</div>
      ${comparacion}${tabla}
      <div class="seccion"><h2>Desempeño por pregunta</h2>${preguntas || '<p class="ayuda">Sin preguntas.</p>'}</div>
      <div class="seccion"><h2>Errores que reconocen los alumnos</h2>
        ${errores.length ? errores.map(([k, n]) => `<div class="est-op"><span>${esc(ERRORES[k] || k)}</span><span class="dist-barra"><i style="width:${Math.round(100 * n / maxE)}%"></i></span><b>${n}</b></div>`).join('')
          : '<p class="ayuda">Aparecerán cuando los alumnos envíen sus reflexiones.</p>'}</div>`;
  }

  function abrirDetalle(intentoId) {
    const fila = st.res.datos.find((d) => d.intento_id === intentoId) || {};
    const v = ventana(`${fila.nombre || 'Alumno'} (${fila.codigo || ''})`, `<div class="acciones" style="margin-bottom:16px">
        <button class="btn btn-chico btn-peligro" id="det-reiniciar">Reiniciar intento</button></div>
      <div id="det-rep"></div><div id="det-retro" style="max-width:760px"></div>`, { alCerrar: () => cargarResultados() });
    const rep = new Reproductor(v.el.querySelector('#det-rep'), { cargar: () => rpc('cc_detalle', { p_intento: intentoId }) }, { modo: 'revision' });
    const pintarRetro = () => {
      const r = rep.vista && rep.vista.reflexion;
      const box = v.el.querySelector('#det-retro');
      if (!r) { box.innerHTML = ''; return; }
      box.innerHTML = `<div class="tarjeta"><h3 style="margin-bottom:10px">${r.retro ? 'Editar tu retroalimentación' : 'Responder la reflexión'}</h3>
        <label class="campo"><span class="sr">Retroalimentación</span><textarea id="det-texto" rows="6" placeholder="Comenta su razonamiento: qué identificó bien, qué dato pasó por alto y qué le sugieres estudiar.">${esc(r.retro || '')}</textarea></label>
        <button class="btn btn-primario" id="det-enviar">${r.retro ? 'Actualizar retroalimentación' : 'Enviar retroalimentación'}</button></div>`;
      box.querySelector('#det-enviar').onclick = async () => {
        const texto = box.querySelector('#det-texto').value.trim();
        if (texto.length < 5) { toast('Escribe tu retroalimentación antes de enviarla.'); return; }
        try {
          await q(sb.from('reflexiones').update({ retro: texto, retro_fecha: new Date().toISOString(), retro_leida: false }).eq('intento_id', intentoId));
          toast('Retroalimentación enviada');
          await rep.iniciar(); pintarRetro();
        } catch (e) { toast(mensajeError(e)); }
      };
    };
    rep.iniciar().then(pintarRetro);
    v.el.querySelector('#det-reiniciar').onclick = async () => {
      if (!confirm(`Se borrarán las respuestas, la reflexión y la retroalimentación de ${fila.nombre}. Podrá empezar el caso de nuevo. ¿Continuar?`)) return;
      try { await q(sb.from('intentos').delete().eq('id', intentoId)); toast('Intento reiniciado'); v.cerrar(); }
      catch (e) { toast(mensajeError(e)); }
    };
  }

  async function exportarCSV() {
    const args = { p_caso: st.res.caso, p_grupo: st.res.grupo || null };
    const [datos, est] = await Promise.all([rpc('cc_resultados', args), rpc('cc_estadisticas', args)]);
    const ids = datos.filter((d) => d.intento_id).map((d) => d.intento_id);
    let resp = [];
    if (ids.length) resp = await q(sb.from('respuestas').select('intento_id,pregunta_id,resultado').in('intento_id', ids));
    const mapa = {};
    resp.forEach((r) => { (mapa[r.intento_id] = mapa[r.intento_id] || {})[r.pregunta_id] = r.resultado; });
    const doms = [...new Set(arr(est.preguntas).map((p) => p.dominio || 'diagnostico'))];
    const pregs = arr(est.preguntas);
    const enc = ['Grupo', 'Código', 'Nombre', 'Estado', 'Puntaje', ...doms.map((d) => `${nombreDominio(d)} %`), 'Decisiones dañinas', 'Reflexión', 'Retroalimentación',
      ...pregs.map((p, i) => `P${i + 1} etapa ${p.numero_etapa} (${nombreDominio(p.dominio)}) %`)];
    const filas = datos.map((d) => {
      const c = d.calificacion || {};
      const r = mapa[d.intento_id] || {};
      return [d.grupo, d.codigo, d.nombre, !d.intento_id ? 'Sin iniciar' : d.terminado ? 'Terminado' : 'En curso',
        d.intento_id ? c.puntaje : '', ...doms.map((k) => (c.por_dominio && c.por_dominio[k] ? c.por_dominio[k].porcentaje : '')),
        d.intento_id ? c.daninas : '', d.reflexion ? 'Sí' : 'No', d.retro ? 'Sí' : 'No',
        ...pregs.map((p) => (r[p.id] ? Math.round(100 * Number(r[p.id].puntaje)) + (r[p.id].danina ? ' (dañina)' : '') : ''))];
    });
    // Un texto que empiece con = + - @ se volvería fórmula en Excel; el apóstrofo lo deja como texto
    const celda = (v) => {
      let s = v == null ? '' : String(v);
      if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = '\ufeff' + [enc, ...filas].map((f) => f.map(celda).join(',')).join('\r\n');
    const caso = st.casos.find((c) => c.id === st.res.caso) || {};
    descargar(`resultados-${archivoSeguro(caso.titulo)}.csv`, csv, 'text/csv;charset=utf-8');
  }

  // ---------- Clics del panel ----------
  app.addEventListener('click', async (ev) => {
    const sel = ev.target.closest('[data-sel]');
    if (sel && st.ed) { st.ed.sel = sel.dataset.sel; pintarForm(); window.scrollTo({ top: 0 }); return; }
    const fila = ev.target.closest('[data-grupo]');
    if (fila) { st.grupoId = fila.dataset.grupo; ir('grupo'); return; }
    const filaRes = ev.target.closest('tr[data-res-grupo]');
    if (filaRes) {
      st.res.grupo = filaRes.dataset.resGrupo;
      const s = document.getElementById('res-grupo'); if (s) s.value = st.res.grupo;
      cargarResultados(); return;
    }
    const filtro = ev.target.closest('[data-res-filtro]');
    if (filtro) {
      st.res.filtro = filtro.dataset.resFiltro; refrescarTabla();
      if (!filtro.closest('.tabla-barra')) document.getElementById('res-filas')?.closest('.seccion')?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    const orden = ev.target.closest('[data-res-orden]');
    if (orden) { st.res.orden = orden.dataset.resOrden; refrescarTabla(); return; }
    const verPreg = ev.target.closest('[data-ver-preg]');
    if (verPreg) {
      ev.preventDefault();
      const det = document.getElementById('estp-' + verPreg.dataset.verPreg);
      if (det) { det.open = true; det.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      return;
    }
    const filaInt = ev.target.closest('[data-intento]');
    if (filaInt) { abrirDetalle(filaInt.dataset.intento); return; }
    if (ev.target.closest('[data-ir-grupos]')) { ir('grupos'); return; }

    const b = ev.target.closest('[data-acc]');
    if (!b) return;
    const acc = b.dataset.acc;
    const id = b.dataset.id;
    try {
      switch (acc) {
        // Casos
        case 'caso-nuevo': await crearCaso(plantilla()); break;
        case 'caso-demo': {
          const r = await fetch('casos/demo-hiperpotasemia.json');
          if (!r.ok) throw new Error('No se encontró el archivo casos/demo-hiperpotasemia.json en el sitio.');
          await crearCaso(await r.json(), false); toast('Caso de demostración cargado'); break;
        }
        case 'caso-importar': importar(); break;
        case 'caso-editar': abrirEditor(st.casos.find((c) => c.id === id)); break;
        case 'caso-previa': vistaPrevia(st.casos.find((c) => c.id === id).contenido); break;
        case 'caso-duplicar': {
          const c = clon(st.casos.find((x) => x.id === id).contenido);
          c.titulo = (c.titulo || 'Caso') + ' (copia)';
          await crearCaso(c, false); toast('Caso duplicado'); break;
        }
        case 'caso-exportar': {
          const c = st.casos.find((x) => x.id === id);
          descargar(`${archivoSeguro(c.titulo)}.json`, JSON.stringify(c.contenido, null, 2), 'application/json'); break;
        }
        case 'caso-borrar': {
          const c = st.casos.find((x) => x.id === id);
          const { count } = await sb.from('intentos').select('id', { count: 'exact', head: true }).eq('caso_id', id);
          const extra = count ? ` Se borrarán también ${count} intento${count > 1 ? 's' : ''} de alumnos con sus respuestas y reflexiones.` : '';
          if (!confirm(`¿Eliminar «${c.titulo}»?${extra} Esta acción no se puede deshacer.`)) return;
          await q(sb.from('casos').delete().eq('id', id)); toast('Caso eliminado'); pintarCasos(); break;
        }
        // Editor
        case 'ed-volver': ir('casos'); break;
        case 'ed-guardar': await guardarCaso(); break;
        case 'ed-previa': vistaPrevia(C()); break;
        case 'ed-exportar': descargar(`${archivoSeguro(C().titulo)}.json`, JSON.stringify(C(), null, 2), 'application/json'); break;
        case 'etapa-agregar': {
          C().etapas = arr(C().etapas); C().etapas.push(nuevaEtapa());
          st.ed.sel = 'e:' + (C().etapas.length - 1); marcarSucio(); pintarForm(); window.scrollTo({ top: 0 }); break;
        }
        case 'etapa-duplicar': {
          const i = Number(b.dataset.i); const e = clon(C().etapas[i]);
          e.id = uid('e'); e.titulo = (e.titulo || '') + ' (copia)'; e.preguntas = arr(e.preguntas).map(reIds);
          C().etapas.splice(i + 1, 0, e); st.ed.sel = 'e:' + (i + 1); marcarSucio(); pintarForm(); break;
        }
        case 'preg-agregar': {
          const i = Number(b.dataset.e); const lista = arr(C().etapas[i].preguntas);
          const p = nuevaPregunta(b.dataset.tipo); lista.push(p); C().etapas[i].preguntas = lista;
          marcarSucio(); pintarForm('edp-' + p.id); break;
        }
        case 'preg-duplicar': {
          const i = Number(b.dataset.e); const j = Number(b.dataset.j);
          const p = reIds(clon(C().etapas[i].preguntas[j]));
          C().etapas[i].preguntas.splice(j + 1, 0, p); marcarSucio(); pintarForm('edp-' + p.id); break;
        }
        case 'op-agregar': { const l = arr(getPath(C(), b.dataset.path)); l.push(opcion(b.dataset.valor)); setPath(C(), b.dataset.path, l); marcarSucio(); pintarForm(); break; }
        case 'el-agregar': { const l = arr(getPath(C(), b.dataset.path)); l.push(elemento()); setPath(C(), b.dataset.path, l); marcarSucio(); pintarForm(); break; }
        case 'fila-agregar': { const l = arr(getPath(C(), b.dataset.path)); l.push({ nombre: '', valor: '', unidad: '' }); setPath(C(), b.dataset.path, l); marcarSucio(); pintarForm(); break; }
        case 'img-enlace': {
          const url = prompt('Pega el enlace directo de la imagen (debe terminar en .jpg, .png o similar):');
          if (!url) return;
          if (!/^https:\/\//i.test(url.trim())) { toast('El enlace debe empezar con https://'); return; }
          const P = `etapas.${b.dataset.i}.imagenes`; const l = arr(getPath(C(), P)); l.push({ url: url.trim(), pie: '' }); setPath(C(), P, l);
          marcarSucio(); pintarForm(); break;
        }
        case 'mover': {
          const l = getPath(C(), b.dataset.path); const i = Number(b.dataset.i); const j = i + Number(b.dataset.dir);
          if (!Array.isArray(l) || j < 0 || j >= l.length) return;
          [l[i], l[j]] = [l[j], l[i]];
          if (b.dataset.path === 'etapas') st.ed.sel = 'e:' + j;
          marcarSucio(); pintarForm(); break;
        }
        case 'quitar': {
          if (b.dataset.confirmar && !confirm(b.dataset.confirmar)) return;
          const l = getPath(C(), b.dataset.path); if (!Array.isArray(l)) return;
          l.splice(Number(b.dataset.i), 1);
          if (b.dataset.path === 'etapas') st.ed.sel = l.length ? 'e:' + Math.max(0, Number(b.dataset.i) - 1) : 'general';
          marcarSucio(); pintarForm(); break;
        }
        // Grupos
        case 'grupo-borrar': {
          if (!confirm('¿Eliminar el grupo? Se borrarán sus alumnos, sus intentos y sus reflexiones. Esta acción no se puede deshacer.')) return;
          await q(sb.from('grupos').delete().eq('id', st.grupoId)); toast('Grupo eliminado'); ir('grupos'); break;
        }
        case 'asig-guardar': {
          const tr = b.closest('tr');
          const abre = deLocal(tr.querySelector('[data-campo="abre"]').value); const cierra = deLocal(tr.querySelector('[data-campo="cierra"]').value);
          if (abre && cierra && cierra <= abre) { toast('La fecha de cierre debe ser posterior a la de apertura.'); return; }
          await q(sb.from('asignaciones').update({ abre, cierra }).eq('id', id)); toast('Fechas guardadas'); break;
        }
        case 'asig-quitar': {
          if (!confirm('¿Quitar el caso de este grupo? Los intentos de los alumnos se conservan, pero ya no podrán abrir el caso.')) return;
          await q(sb.from('asignaciones').delete().eq('id', id)); pintarGrupo(); break;
        }
        case 'alumno-pin': {
          if (!confirm(`¿Reiniciar el PIN de ${b.dataset.nombre}? La próxima vez que entre elegirá uno nuevo.`)) return;
          await q(sb.from('alumnos').update({ pin_hash: null, fallidos: 0 }).eq('id', id)); toast('PIN reiniciado'); pintarGrupo(); break;
        }
        case 'alumno-borrar': {
          if (!confirm(`¿Eliminar a ${b.dataset.nombre}? Se borrarán sus intentos y reflexiones.`)) return;
          await q(sb.from('alumnos').delete().eq('id', id)); toast('Alumno eliminado'); pintarGrupo(); break;
        }
        // Resultados
        case 'res-csv': await exportarCSV(); break;
        default: break;
      }
    } catch (e) { toast(mensajeError(e)); }
  });
  app.addEventListener('input', (ev) => {
    if (ev.target.id === 'res-buscar') { st.res.buscar = ev.target.value; refrescarTabla(); }
  });
  app.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter') return;
    const tr = ev.target.closest('[data-grupo], tr[data-intento], tr[data-res-grupo]');
    if (tr) tr.click();
  });

  iniciar();
})();
