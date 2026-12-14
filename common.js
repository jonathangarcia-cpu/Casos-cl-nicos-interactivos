/* Casos Clínicos Interactivos · lógica compartida (alumno, vista previa y revisión docente) */
(function () {
  'use strict';

  // ---------- Conexión ----------
  const CFG = window.CC_CONFIG || {};
  const limpiarURL = (u) => String(u || '').trim().replace(/\/+$/, '').replace(/\/rest\/v1$/, '');
  const configurado = !!(window.supabase && CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY &&
    !/PEGUE|ejemplo/i.test(CFG.SUPABASE_URL + CFG.SUPABASE_ANON_KEY));
  const sb = configurado ? window.supabase.createClient(limpiarURL(CFG.SUPABASE_URL), String(CFG.SUPABASE_ANON_KEY).trim()) : null;

  function mensajeError(e) {
    const m = (e && (e.message || e.error_description || e.error)) || String(e || '');
    if (/failed to fetch|networkerror|load failed/i.test(m)) return 'No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.';
    if (/JWT|token is expired/i.test(m)) return 'Tu sesión expiró. Vuelve a entrar.';
    return m.replace(/^.*?ERROR:\s*/, '');
  }
  async function rpc(fn, args) {
    if (!sb) throw new Error('Falta configurar config.js con los datos de Supabase.');
    const { data, error } = await sb.rpc(fn, args);
    if (error) throw new Error(mensajeError(error));
    if (data && data.error && Object.keys(data).length === 1) throw new Error(data.error);
    return data;
  }

  // ---------- Utilidades ----------
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const linea = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  function parrafos(s) {
    if (!s) return '';
    return String(s).trim().split(/\n\s*\n/).map((b) => {
      const ls = b.split('\n');
      if (ls.every((l) => /^\s*[-•]\s+/.test(l))) return '<ul>' + ls.map((l) => `<li>${linea(l.replace(/^\s*[-•]\s+/, ''))}</li>`).join('') + '</ul>';
      return `<p>${ls.map(linea).join('<br>')}</p>`;
    }).join('');
  }
  const corto = (s, n = 110) => { s = String(s || '').replace(/\*\*/g, ''); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
  const num = (x, d = 1) => { const v = Number(x); return Number.isFinite(v) ? (Math.round(v * 10 ** d) / 10 ** d).toString() : '—'; };
  const fecha = (iso, conHora = true) => {
    if (!iso) return '';
    const o = { day: 'numeric', month: 'short', year: 'numeric' };
    if (conHora) Object.assign(o, { hour: '2-digit', minute: '2-digit' });
    return new Date(iso).toLocaleString('es-MX', o);
  };
  const arr = (x) => (Array.isArray(x) ? x : []);
  const letra = (i) => String.fromCharCode(65 + i);

  const TIPOS_ETAPA = {
    presentacion: 'Presentación', historia: 'Historia clínica', exploracion: 'Exploración física',
    estudios: 'Estudios', diagnostico: 'Diagnóstico', terapeutica: 'Decisión terapéutica',
    evolucion: 'Evolución', desenlace: 'Desenlace'
  };
  const DOMINIOS = { diagnostico: 'Diagnóstico', fisiopatologia: 'Fisiopatología', terapeutica: 'Terapéutica', seguimiento: 'Seguimiento' };
  const TIPOS_PREGUNTA = {
    unica: 'Una sola mejor respuesta', indicaciones: 'Hoja de indicaciones', estudios: 'Solicitud de estudios',
    priorizacion: 'Priorización', dosis: 'Cálculo o dosis', monitoreo: 'Monitoreo y ajuste'
  };
  const VALORES = { optima: 'Óptima', aceptable: 'Aceptable', suboptima: 'Subóptima', danina: 'Dañina', indicada: 'Indicada', innecesaria: 'Innecesaria' };
  const VALORES_ESTUDIO = { indicada: 'Oportuno', innecesaria: 'Innecesario', danina: 'Riesgoso' };
  const etiquetaValor = (p, v) => ((p && p.tipo === 'estudios' && VALORES_ESTUDIO[v]) || VALORES[v] || VALORES.suboptima);
  const esMarcar = (p) => p.tipo === 'indicaciones' || p.tipo === 'estudios';
  const ERRORES_DX = {
    conocimiento: 'Me faltaba conocimiento sobre el tema',
    dato: 'Interpreté mal un dato del caso',
    anclaje: 'Me quedé con mi primera impresión (anclaje)',
    cierre: 'Decidí antes de considerar otras opciones (cierre prematuro)',
    otro: 'Otro'
  };
  const ERRORES_TX = {
    farmaco: 'Elegí un fármaco o una intervención inadecuados',
    dosis: 'Error de dosis o de cálculo',
    momento: 'Momento, vía o secuencia equivocados',
    contraindicacion: 'No detecté una contraindicación o interacción',
    monitoreo: 'Omití la vigilancia necesaria',
    conocimiento: 'Me faltaba conocimiento sobre el tema',
    otro: 'Otro'
  };
  const ERRORES = Object.assign({}, ERRORES_DX, ERRORES_TX);
  const TEXTO_LIBRE = {
    hipotesis: { nombre: 'hipótesis diagnóstica', tu: 'tu hipótesis', indicacion: 'Antes de ver las opciones, escribe tu hipótesis diagnóstica.' },
    plan: { nombre: 'plan terapéutico', tu: 'tu plan', indicacion: 'Antes de ver las opciones, escribe tu plan terapéutico.' },
    prediccion: { nombre: 'predicción', tu: 'tu predicción', indicacion: 'Antes de ver qué pasó, escribe tu predicción y por qué la haces.' },
    explicacion: { nombre: 'explicación', tu: 'tu explicación', indicacion: 'Antes de ver las opciones, explica el mecanismo con tus palabras.' }
  };
  const infoTL = (tipo) => TEXTO_LIBRE[tipo] || TEXTO_LIBRE.hipotesis;
  const CONFIANZA = { 1: 'Poca: estoy adivinando', 2: 'Algo: tengo dudas', 3: 'Mucha: creo que lo sé' };
  const CONFIANZA_CORTA = { 1: 'Poca', 2: 'Algo', 3: 'Mucha' };
  const nombreDominio = (d) => DOMINIOS[d] || d || DOMINIOS.diagnostico;
  const esTerapia = (p) => ['terapeutica', 'seguimiento'].includes(p.dominio);

  function toast(msg) {
    const t = document.createElement('div');
    t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 3200);
  }

  // ---------- Clasificación de resultados ----------
  function claseResultado(p) {
    const r = p.resultado || {};
    if (r.danina) return 'danina';
    if (p.tipo === 'unica' || p.tipo === 'monitoreo') return r.valor || 'suboptima';
    if (r.puntaje >= 1) return 'optima';
    if (r.puntaje > 0) return 'aceptable';
    return 'suboptima';
  }
  function tituloResultado(p) {
    const r = p.resultado || {};
    const c = claseResultado(p);
    if (p.tipo === 'unica' || p.tipo === 'monitoreo') {
      return { optima: 'Respuesta óptima', aceptable: 'Respuesta aceptable', suboptima: 'Respuesta subóptima', danina: 'Esta decisión dañaría al paciente' }[c];
    }
    if (p.tipo === 'estudios') {
      const partes = [`Solicitaste ${r.aciertos} de ${r.indicadas} estudios oportunos`];
      if (r.innecesarias) partes.push(`${r.innecesarias} innecesario${r.innecesarias > 1 ? 's' : ''}`);
      if (r.daninas) partes.push(`${r.daninas} riesgoso${r.daninas > 1 ? 's' : ''}`);
      return partes.join(', ');
    }
    if (p.tipo === 'indicaciones') {
      const partes = [`Marcaste ${r.aciertos} de ${r.indicadas} indicaciones necesarias`];
      if (r.innecesarias) partes.push(`${r.innecesarias} innecesaria${r.innecesarias > 1 ? 's' : ''}`);
      if (r.daninas) partes.push(`${r.daninas} dañina${r.daninas > 1 ? 's' : ''}`);
      return partes.join(', ');
    }
    if (p.tipo === 'priorizacion') return `${r.en_su_lugar} de ${r.total} intervenciones en su lugar`;
    if (p.tipo === 'dosis') return c === 'danina' ? 'Dosis peligrosa' : (r.puntaje >= 1 ? 'Cálculo correcto' : 'Cálculo incorrecto');
    return '';
  }
  const puntosTexto = (p) => {
    const pts = Number(p.puntos || 1);
    const obt = Number((p.resultado || {}).puntaje || 0) * pts;
    return `${num(obt, 2)} de ${num(pts, 2)} punto${pts === 1 ? '' : 's'}`;
  };

  // ---------- Reflexión: preguntas armadas a partir de los errores ----------
  function construirReflexion(v) {
    const cierre = v.cierre || {};
    const propias = arr(cierre.reflexion).map((x) => String(x || '').trim()).filter(Boolean);
    // Sin indicación explícita: si el caso trae sus propias preguntas, se usan solo esas
    const conErrores = cierre.reflexion_errores === undefined ? !propias.length : cierre.reflexion_errores !== false;
    const items = [];
    const textos = [];
    const revisar = [];
    arr(v.etapas).forEach((e) => {
      if (e.texto_libre && e.texto_libre.respuesta) textos.push({ etapa: e, tipo: e.texto_libre.tipo, texto: e.texto_libre.respuesta });
      arr(e.preguntas).forEach((p) => {
        if (!p.contestada) return;
        const r = p.resultado || {};
        if (r.puntaje >= 1 && !r.danina) return;
        revisar.push({ p, e, r });
        items.push({ p, e, r, prompt: promptDe(p, e, r) });
      });
    });
    items.sort((a, b) => (b.r.danina ? 1 : 0) - (a.r.danina ? 1 : 0) ||
      (esTerapia(b.p) ? 1 : 0) - (esTerapia(a.p) ? 1 : 0) || (a.r.puntaje || 0) - (b.r.puntaje || 0));
    let generales = propias;
    if (!generales.length) {
      generales = [];
      const de = (tipo) => textos.find((t) => t.tipo === tipo);
      const plan = de('plan'); const hip = de('hipotesis'); const pred = de('prediccion');
      if (!items.length) generales.push('Respondiste todas las preguntas sin errores. ¿En qué momento dudaste y qué dato te ayudó a decidir?');
      if (plan) generales.push(`Compara el plan que escribiste en la etapa ${plan.etapa.numero} con el plan terapéutico de la discusión. ¿Qué coincidió, qué te faltó y por qué?`);
      if (hip) generales.push(`Revisa la hipótesis que escribiste en la etapa ${hip.etapa.numero}. ¿Se sostuvo con la información posterior? ¿Qué dato la confirmó o debió hacerte cambiarla?`);
      if (pred) generales.push(`Compara la predicción que escribiste en la etapa ${pred.etapa.numero} con lo que realmente pasó. ¿Qué idea tenías y qué la confirmó o la corrigió?`);
      generales.push('Si mañana llegara a tu guardia un paciente parecido, ¿qué harías diferente?');
    }
    return { items: conErrores ? items.slice(0, 4) : [], textos, generales, revisar, conErrores };
  }
  const cita = (t, n) => `«${corto(t, n).replace(/[.;:,\s]+$/, '')}»`;
  function promptDe(p, e, r) {
    const donde = `En la etapa ${e.numero} (${e.titulo || TIPOS_ETAPA[e.tipo] || ''})`;
    const resp = p.respuesta || {};
    const ops = arr(p.opciones);
    if (p.tipo === 'unica' || p.tipo === 'monitoreo') {
      const elegida = ops.find((o) => o.id === resp.opcion) || {};
      const mejor = ops.find((o) => o.valor === 'optima') || {};
      if (r.danina) return `${donde} elegiste ${cita(elegida.texto)}, una decisión que dañaría al paciente. ¿Qué dato del paciente o del fármaco debiste considerar antes de decidir?`;
      return `${donde} elegiste ${cita(elegida.texto)}. La mejor opción era ${cita(mejor.texto)}. ¿Qué dato del caso te llevó a tu elección y cuál pasaste por alto?`;
    }
    if (esMarcar(p)) {
      const est = p.tipo === 'estudios';
      const marc = arr(resp.opciones);
      const dan = ops.filter((o) => o.valor === 'danina' && marc.includes(o.id)).map((o) => cita(o.texto, 70));
      const falt = ops.filter((o) => o.valor === 'indicada' && !marc.includes(o.id)).map((o) => cita(o.texto, 70));
      const inn = ops.filter((o) => (o.valor || 'innecesaria') === 'innecesaria' && marc.includes(o.id)).map((o) => cita(o.texto, 70));
      const partes = [];
      if (dan.length) partes.push(est ? `pediste ${dan.join(' y ')}, que expone al paciente a un riesgo` : `indicaste ${dan.join(' y ')}, que dañaría al paciente`);
      if (falt.length) partes.push(`omitiste ${falt.join(' y ')}`);
      if (inn.length) partes.push(`agregaste ${inn.join(' y ')}, que no aportaba nada en ese momento`);
      if (est) return `${donde}, al elegir los estudios, ${partes.join('; ')}. ¿Qué pregunta clínica querías responder con lo que pediste, y qué te llevó a pedir de más o de menos?`;
      return `${donde}, en la hoja de indicaciones, ${partes.join('; ')}. ¿Qué te faltó revisar del paciente o del fármaco al escribir tus indicaciones?`;
    }
    if (p.tipo === 'priorizacion') {
      const mapa = Object.fromEntries(arr(p.elementos).map((x) => [x.id, x.texto]));
      const tuyo = arr(resp.orden).map((id, i) => `${i + 1}) ${corto(mapa[id], 40)}`).join(', ');
      const bien = arr(p.elementos).map((x, i) => `${i + 1}) ${corto(x.texto, 40)}`).join(', ');
      return `${donde} ordenaste así: ${tuyo}. El orden recomendado era: ${bien}. ¿Qué criterio usaste para priorizar y qué cambiarías?`;
    }
    if (p.tipo === 'dosis') {
      const d = p.dosis || {};
      return `${donde} respondiste ${num(r.valor, 3)} ${d.unidad || ''}; lo correcto era ${num(d.correcta, 3)} ${d.unidad || ''}. Revisa tu cálculo paso a paso: ¿en qué punto se desvió?`;
    }
    return `${donde} tu respuesta no fue la mejor. ¿Qué te llevó a ella?`;
  }

  // ---------- Íconos e ilustraciones (ilustraciones.js) ----------
  const IL = window.CCIlus || null;
  const ico = (n, c) => (IL ? IL.icono(n, c) : '');
  const sinMovimiento = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- Apariencia: tema y tamaño de letra (tema.js) ----------
  function htmlApariencia() {
    const p = (window.CCTema && window.CCTema.leer()) || {};
    const t = p.tema || 'auto';
    const l = p.letra === 'grande' ? 'grande' : 'normal';
    const b = (attr, val, act, txt) => `<button type="button" ${attr}="${val}" aria-pressed="${act === val}">${txt}</button>`;
    return `<details class="apariencia"><summary class="btn btn-icono" aria-label="Apariencia: tema y tamaño de letra" title="Apariencia">Aa</summary>
      <div class="apariencia-menu"><p>Tema</p><div class="segmento">${b('data-tema-op', 'auto', t, 'Automático')}${b('data-tema-op', 'claro', t, ico('sol') + 'Claro')}${b('data-tema-op', 'oscuro', t, ico('luna') + 'Oscuro')}</div>
      <p>Tamaño de letra</p><div class="segmento">${b('data-letra-op', 'normal', l, 'Normal')}${b('data-letra-op', 'grande', l, '<span style="font-size:1.15em">Grande</span>')}</div></div></details>`;
  }
  function montarApariencia() {
    const h = document.getElementById('apariencia');
    if (!h || !window.CCTema) return;
    h.innerHTML = htmlApariencia();
    h.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-tema-op], [data-letra-op]');
      if (!b) return;
      if (b.dataset.temaOp) window.CCTema.poner({ tema: b.dataset.temaOp });
      if (b.dataset.letraOp) window.CCTema.poner({ letra: b.dataset.letraOp });
      const d = h.querySelector('details');
      h.innerHTML = htmlApariencia();
      if (d && d.open) h.querySelector('details').open = true;
    });
    document.addEventListener('click', (ev) => { const d = h.querySelector('details[open]'); if (d && ev.target.isConnected && !h.contains(ev.target)) d.open = false; });
  }
  montarApariencia();

  // ---------- Laboratorios: rango, flechas y tendencia ----------
  const numero = (x) => { const m = String(x ?? '').replace(',', '.').match(/-?\d+(?:\.\d+)?/); return m ? Number(m[0]) : null; };
  const normNombre = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
  function rango(ref) {
    const r = String(ref || '').replace(/,/g, '.');
    let m = r.match(/(-?\d+(?:\.\d+)?)\s*(?:[–—-]|a)\s*(-?\d+(?:\.\d+)?)/);
    if (m) return { min: Number(m[1]), max: Number(m[2]) };
    m = r.match(/^\s*(?:<|≤|menor de)\s*(-?\d+(?:\.\d+)?)/i); if (m) return { max: Number(m[1]) };
    m = r.match(/^\s*(?:>|≥|mayor de)\s*(-?\d+(?:\.\d+)?)/i); if (m) return { min: Number(m[1]) };
    return null;
  }
  function flecha(x) {
    const v = numero(x.valor); const r = rango(x.ref);
    if (v == null || !r) return '';
    if (r.max != null && v > r.max) return '<span class="flecha alta" title="Por arriba del rango de referencia">↑</span>';
    if (r.min != null && v < r.min) return '<span class="flecha baja" title="Por debajo del rango de referencia">↓</span>';
    return '';
  }
  // Valores de cada parámetro a lo largo de las etapas visibles (incluido el ingreso)
  function historial(v) {
    const h = new Map();
    const agregar = (x, n, etq) => {
      if (!x || !x.nombre) return;
      const val = numero(x.valor); if (val == null) return;
      const k = normNombre(x.nombre);
      if (!h.has(k)) h.set(k, []);
      const lista = h.get(k);
      const prev = lista[lista.length - 1];
      if (prev && prev.n === n) lista[lista.length - 1] = { n, v: val, t: String(x.valor), etq };
      else lista.push({ n, v: val, t: String(x.valor), etq });
    };
    const ini = v.paciente_inicial || {};
    [...arr(ini.vitales), ...arr(ini.labs)].forEach((x) => agregar(x, 0, 'Ingreso'));
    arr(v.etapas).forEach((e) => { const f = e.ficha || {}; [...arr(f.vitales), ...arr(f.labs)].forEach((x) => agregar(x, e.numero, 'Etapa ' + e.numero)); });
    return h;
  }
  function htmlTendencia(hist, nombre, hasta) {
    const pts = (hist.get(normNombre(nombre)) || []).filter((p) => hasta == null || p.n <= hasta);
    if (pts.length < 2) return '';
    const vs = pts.map((p) => p.v);
    const lo = Math.min(...vs); const hi = Math.max(...vs);
    const W = 64; const H = 18;
    const x = (i) => 2 + (W - 4) * (i / (pts.length - 1));
    const y = (val) => (hi === lo ? H / 2 : 2 + (H - 4) * (1 - (val - lo) / (hi - lo)));
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' ');
    const ult = pts[pts.length - 1]; const ant = pts[pts.length - 2];
    const titulo = pts.map((p) => `${p.etq}: ${p.t}`).join(' · ');
    return `<svg class="spark" viewBox="0 0 ${W} ${H}" role="img" aria-label="Tendencia: ${esc(titulo)}"><title>${esc(titulo)}</title><path d="${d}"/><circle cx="${x(pts.length - 1).toFixed(1)}" cy="${y(ult.v).toFixed(1)}" r="2.2"/></svg>` +
      (ant.t !== ult.t ? `<span class="antes-valor">antes ${esc(ant.t)}</span>` : '');
  }
  const duracion = (a, b) => {
    if (!a || !b) return '';
    const min = Math.max(1, Math.round((new Date(b) - new Date(a)) / 60000));
    if (min < 60) return `${min} min`;
    if (min < 60 * 48) return `${Math.floor(min / 60)} h ${min % 60} min`;
    return `${Math.round(min / 1440)} días`;
  };

  // ---------- Reproductor del caso ----------
  // modo: 'alumno' | 'vista_previa' | 'revision'
  class Reproductor {
    constructor(el, motor, opts = {}) {
      this.el = el;
      this.motor = motor;
      this.modo = opts.modo || 'alumno';
      this.borradores = {};
      this.vista = null;
      this.ocupado = false;
      this.etapasVistas = 0;
      this.editandoReflexion = false;
      this.el.addEventListener('click', (ev) => this.alClic(ev));
      this.el.addEventListener('input', (ev) => this.alEscribir(ev));
      this.el.addEventListener('change', (ev) => this.alEscribir(ev));
      // Recuerda si el alumno abrió o cerró los antecedentes, aunque la página se vuelva a pintar
      this.el.addEventListener('click', (ev) => {
        const s = ev.target.closest && ev.target.closest('.ficha-antecedentes > summary');
        if (s) this.antecedentesAbierto = !s.parentElement.open;
      });
    }

    async iniciar() {
      this.el.innerHTML = '<p class="cargando">Abriendo el caso…</p>';
      try { this.pintar(await this.motor.cargar()); }
      catch (e) { this.el.innerHTML = `<div class="aviso aviso-error">${esc(mensajeError(e))}</div>`; }
    }

    pintar(v, foco) {
      const y = window.scrollY;
      const contenedor = this.el.closest('.velo') || null;
      const yc = contenedor ? contenedor.scrollTop : 0;
      const nuevas = v.etapas.length > this.etapasVistas;
      const hubo = nuevas && this.etapasVistas > 0;
      this.vista = v;
      this.hist = historial(v);
      const mon = this.datosMonitor(v);
      this.perfil = this.datosPerfil(v, mon);
      const etapas = arr(v.etapas);
      const ultima = etapas.length ? etapas[etapas.length - 1].numero : 0;
      const total = v.total_etapas || etapas.length;
      const hechas = v.completo ? total : Math.max(0, etapas.length - 1);
      const segs = Array.from({ length: total }, (_, i) => `<i class="${i < hechas ? 'hecha' : (i === hechas && !v.completo ? 'actual' : '')}"></i>`).join('');

      let html = '';
      if (this.modo === 'vista_previa') html += '<div class="vista-previa-banda">Vista previa: tus respuestas no se guardan y no aparece la distribución del grupo.</div>';
      html += `<header class="caso-cab"><div>${v.materia ? `<p class="caso-materia">${esc(v.materia)}</p>` : ''}<h1>${esc(v.titulo || 'Caso clínico')}</h1></div>
        <div class="progreso"><span>${v.completo ? 'Caso terminado' : `Etapa ${etapas.length} de ${total}`}</span><div class="progreso-barra" aria-hidden="true">${segs}</div></div></header>`;
      if (this.modo === 'alumno' && !v.abierto && !v.completo) html += '<div class="aviso aviso-error">Este caso ya cerró. Puedes revisar lo que contestaste, pero ya no se registran respuestas.</div>';

      html += '<div class="caso-grid"><div class="caso-flujo">';
      if (v.introduccion || arr(v.objetivos).length) {
        html += `<details class="antes" ${etapas.length <= 1 && !v.completo ? 'open' : ''}><summary>Antes de empezar</summary>
          ${v.introduccion ? `<div class="texto" style="margin-top:10px">${parrafos(v.introduccion)}</div>` : ''}
          ${arr(v.objetivos).length ? `<p style="margin:12px 0 0;font-weight:600">Al terminar podrás:</p><ul>${arr(v.objetivos).map((o) => `<li>${linea(o)}</li>`).join('')}</ul>` : ''}
          ${v.tiempo_min ? `<p class="nota" style="margin-top:10px">Tiempo estimado: ${esc(v.tiempo_min)} minutos.</p>` : ''}</details>`;
      }
      etapas.forEach((e, i) => { html += this.htmlEtapa(e, i === etapas.length - 1 && !v.completo, etapas[i + 1], total); });
      if (v.completo) html += this.htmlCierre(v);
      html += '</div>';
      html += this.htmlFicha(v.paciente || {}, ultima, hubo, mon);
      html += '</div>';
      html += `<button class="btn ficha-boton${mon ? ' con-monitor' : ''}" type="button" data-ficha="abrir">${mon ? this.htmlMiniMonitor(mon) : 'Ficha del paciente'}${hubo ? '<span class="punto" aria-label="con cambios"></span>' : ''}</button>`;
      this.el.innerHTML = html;
      this.etapasVistas = etapas.length;
      this.recienRespondida = null;
      if (mon) this.montarMonitor(mon, ultima);
      if (hubo && this.modo !== 'revision' && !v.completo) this.mostrarTransicion(etapas[etapas.length - 1]);

      if (foco) {
        const f = this.el.querySelector('#' + CSS.escape(foco));
        if (f) { f.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
      }
      if (contenedor) contenedor.scrollTop = yc; else window.scrollTo(0, y);
    }

    htmlEtapa(e, actual, siguiente, total) {
      const tipoTxt = TIPOS_ETAPA[e.tipo] || '';
      const chip = tipoTxt ? `<span class="etapa-tipo"><span class="chip ${e.tipo === 'terapeutica' ? 'chip-terapia' : 'chip-primario'}">${esc(tipoTxt)}</span></span>` : '';
      const icoEtapa = IL ? ico(IL.ICONO_ETAPA[e.tipo] || 'estetoscopio') : e.numero;
      const momento = `<p class="etapa-momento"><span class="num">Etapa ${e.numero}${total ? ` de ${total}` : ''}</span>${e.momento ? `${ico('reloj')}<span>${esc(e.momento)}</span>` : ''}</p>`;
      let h = `<section class="etapa ${actual ? 'etapa-actual' : 'etapa-hecha'}" id="etapa-${esc(e.id)}">
        <div class="etapa-marca"><span class="etapa-num" title="Etapa ${e.numero}${tipoTxt ? ': ' + esc(tipoTxt) : ''}">${icoEtapa}</span></div><div class="etapa-cuerpo">
        ${momento}${chip ? `<p style="margin:6px 0 0">${chip}</p>` : ''}<h2>${esc(e.titulo || tipoTxt || 'Etapa ' + e.numero)}</h2>
        <div class="texto">${parrafos(e.texto)}</div>`;
      arr(e.imagenes).forEach((im) => {
        if (!im || !im.url) return;
        h += `<figure class="figura"><button type="button" class="figura-ampliar" data-ampliar="${esc(im.url)}" data-pie="${esc(im.pie || '')}" aria-label="Ampliar imagen${im.pie ? ': ' + esc(im.pie) : ''}"><img src="${esc(im.url)}" alt="${esc(im.pie || 'Imagen del caso')}" loading="lazy"></button>${im.pie ? `<figcaption>${linea(im.pie)}</figcaption>` : ''}</figure>`;
      });
      const f = e.ficha || {};
      const filas = [...arr(f.vitales), ...arr(f.labs)].filter((x) => x && x.nombre);
      if (filas.length) {
        h += `<div class="tabla-envoltura"><table class="tabla"><thead><tr><th>Parámetro</th><th>Resultado</th><th>Referencia</th></tr></thead><tbody>
          ${filas.map((x) => `<tr><td>${esc(x.nombre)}</td><td class="${x.alerta ? 'alerta' : ''}">${esc(x.valor)} ${esc(x.unidad || '')}${flecha(x)}${this.hist ? htmlTendencia(this.hist, x.nombre, e.numero) : ''}</td><td>${esc(x.ref || '')}</td></tr>`).join('')}
          </tbody></table></div>`;
      }
      if (Array.isArray(f.medicamentos)) {
        h += `<div class="meds-cambio"><strong>Medicamentos activos a partir de esta etapa:</strong> ${f.medicamentos.length ? f.medicamentos.map(esc).join('; ') : 'ninguno'}.</div>`;
      }
      if (e.texto_libre) h += this.htmlTextoLibre(e);
      arr(e.preguntas).forEach((p) => { h += this.htmlPregunta(p); });
      if (siguiente && !actual) h += `<a class="continuar" href="#etapa-${esc(siguiente.id)}">Continuar con la etapa ${siguiente.numero}</a>`;
      return h + '</div></section>';
    }

    htmlTextoLibre(e) {
      const tl = e.texto_libre;
      const info = infoTL(tl.tipo);
      const nombre = info.nombre;
      if (tl.respuesta != null) {
        return `<div class="texto-libre hecho"><p class="tl-etiqueta">Tu ${nombre}</p><p class="tl-texto">${esc(tl.respuesta)}</p></div>`;
      }
      if (this.modo === 'revision') return `<div class="texto-libre hecho"><p class="tl-etiqueta">Sin registrar todavía.</p></div>`;
      const id = 'tl-' + e.id;
      return `<div class="texto-libre"><label for="${esc(id)}">${esc(tl.indicacion || info.indicacion)}</label>
        <textarea id="${esc(id)}" rows="3" data-borrador="${esc(id)}" maxlength="2000">${esc(this.borradores[id] || '')}</textarea>
        <div class="preg-pie"><p class="nota">No se califica; lo usarás en tu reflexión final.</p>
        <button class="btn btn-primario" type="button" data-texto="${esc(e.id)}">Registrar mi ${nombre}</button></div>
        <p class="error-preg" data-error="${esc(id)}" hidden></p></div>`;
    }

    htmlPregunta(p) {
      const cab = `<div class="preg-cab"><span class="chip ${esTerapia(p) ? 'chip-terapia' : 'chip-primario'}">${esc(TIPOS_PREGUNTA[p.tipo] || '')}</span><span class="chip">${esc(nombreDominio(p.dominio))}</span></div>`;
      const enun = `<p class="preg-enunciado">${linea(p.enunciado)}</p>`;
      if (p.contestada) return `<div class="pregunta contestada" id="preg-${esc(p.id)}">${cab}${enun}${this.htmlRetro(p)}</div>`;
      if (this.modo === 'revision') return `<div class="pregunta" id="preg-${esc(p.id)}">${cab}${enun}<p class="nota">Sin responder todavía.</p></div>`;
      return `<div class="pregunta" id="preg-${esc(p.id)}">${cab}${enun}${this.htmlFormulario(p)}${this.htmlConfianza(p)}
        <div class="preg-pie"><p class="nota">Tu primera respuesta es la que cuenta.</p>
        <button class="btn btn-primario" type="button" data-responder="${esc(p.id)}">Responder</button></div>
        <p class="error-preg" data-error="preg-${esc(p.id)}" hidden></p></div>`;
    }

    pideConfianza() { return !!(this.vista && this.vista.ajustes && this.vista.ajustes.confianza); }

    htmlConfianza(p) {
      if (!this.pideConfianza()) return '';
      const b = String(this.borradores['conf:' + p.id] || '');
      return `<div class="confianza" role="radiogroup" aria-labelledby="ct-${esc(p.id)}"><p id="ct-${esc(p.id)}">¿Cuánta seguridad tienes en tu respuesta?</p><div class="confianza-ops">
        ${[1, 2, 3].map((n) => `<label><input type="radio" name="c-${esc(p.id)}" value="${n}" data-conf="${esc(p.id)}" ${b === String(n) ? 'checked' : ''}><span>${CONFIANZA[n]}</span></label>`).join('')}</div></div>`;
    }

    notaConfianza(p) {
      const c = Number((p.respuesta || {}).confianza);
      if (!c) return '';
      const s = Number((p.resultado || {}).puntaje || 0);
      let extra = '';
      if (c === 3 && s < 1) extra = ' Tenías mucha seguridad y no acertaste del todo: revisa en qué se apoyaba.';
      else if (c === 1 && s >= 1) extra = ' Acertaste aunque dudabas: ¿qué sabías sin saber que lo sabías?';
      return `<p class="nota" style="margin:-6px 0 14px">Tu seguridad: ${esc(CONFIANZA_CORTA[c] || c)}.${extra}</p>`;
    }

    htmlFormulario(p) {
      const b = this.borradores[p.id];
      if (p.tipo === 'unica' || p.tipo === 'monitoreo') {
        return `<div class="opciones" role="radiogroup">${arr(p.opciones).map((o, i) => `<label class="opcion">
          <input type="radio" name="r-${esc(p.id)}" value="${esc(o.id)}" data-preg="${esc(p.id)}" ${b === o.id ? 'checked' : ''}>
          <span class="opcion-letra">${letra(i)}</span><span>${linea(o.texto)}</span></label>`).join('')}</div>`;
      }
      if (esMarcar(p)) {
        const sel = Array.isArray(b) ? b : [];
        const guia = p.tipo === 'estudios'
          ? 'Marca todos los estudios que solicitarías en este momento. Pedir de más también tiene costo.'
          : 'Marca todas las que indicarías.';
        return `<p class="nota" style="margin-bottom:10px">${esc(guia)}</p><div class="opciones">${arr(p.opciones).map((o) => `<label class="opcion">
          <input type="checkbox" value="${esc(o.id)}" data-preg="${esc(p.id)}" ${sel.includes(o.id) ? 'checked' : ''}>
          <span class="opcion-letra"></span><span>${linea(o.texto)}</span></label>`).join('')}</div>`;
      }
      if (p.tipo === 'priorizacion') {
        if (!Array.isArray(b)) this.borradores[p.id] = arr(p.elementos).map((x) => x.id);
        const orden = this.borradores[p.id];
        const mapa = Object.fromEntries(arr(p.elementos).map((x) => [x.id, x.texto]));
        return `<p class="nota" style="margin-bottom:10px">Usa las flechas para ordenar de la primera a la última.</p><ol class="orden">${orden.map((id, i) => `<li>
          <span>${linea(mapa[id])}</span><span class="flechas">
          <button class="btn btn-icono" type="button" data-mover="${esc(p.id)}" data-idx="${i}" data-dir="-1" aria-label="Subir" ${i === 0 ? 'disabled' : ''}>▲</button>
          <button class="btn btn-icono" type="button" data-mover="${esc(p.id)}" data-idx="${i}" data-dir="1" aria-label="Bajar" ${i === orden.length - 1 ? 'disabled' : ''}>▼</button></span></li>`).join('')}</ol>`;
      }
      if (p.tipo === 'dosis') {
        return `<div class="dosis-campo"><label class="sr" for="d-${esc(p.id)}">Tu respuesta</label>
          <input id="d-${esc(p.id)}" type="text" inputmode="decimal" autocomplete="off" data-preg="${esc(p.id)}" value="${esc(b || '')}">
          <span>${esc(p.unidad || '')}</span></div>`;
      }
      return '';
    }

    htmlDist(p, opcionId, marcadas) {
      const d = p.distribucion;
      if (this.modo === 'vista_previa' || !d || !d.n) return '';
      if (opcionId == null) {
        const pc = Math.round(100 * (d.correctas || 0) / d.n);
        return `<p class="nota" style="margin-top:12px">${d.n === 1 ? 'Eres el primero de tu grupo en responder.' : `${pc}% de tu grupo respondió correctamente (${d.n} respuestas).`}</p>`;
      }
      if (d.n < 2) return '';
      const c = (d.opciones || {})[opcionId] || 0;
      const pc = Math.round(100 * c / d.n);
      return `<div class="dist"><span class="dist-barra"><i style="width:${pc}%"></i></span><span>${pc}% del grupo ${p.tipo === 'estudios' ? 'lo pidió' : (marcadas ? 'la indicó' : 'la eligió')}</span></div>`;
    }

    notaPrimero(p) {
      const d = p.distribucion;
      return this.modo !== 'vista_previa' && d && d.n === 1 ? '<p class="nota" style="margin-top:12px">Eres el primero de tu grupo en responder; aquí verás cómo respondieron los demás.</p>' : '';
    }

    htmlConsecuencia(c) {
      if (!c || !(c.texto || c.titulo)) return '';
      return `<div class="consecuencia" role="note"><h4>${esc(c.titulo || 'Lo que pasó con tu decisión')}</h4><p>${linea(c.texto || '')}</p>
        <p class="sigue">El caso continúa con el manejo adecuado.</p></div>`;
    }

    htmlRetro(p) {
      const r = p.resultado || {};
      const resp = p.respuesta || {};
      const clase = claseResultado(p);
      const icoRes = { optima: 'bien', aceptable: 'bien', suboptima: 'mal', danina: 'peligro' }[clase] || 'regular';
      const banner = `<div class="resultado res-${clase}${this.recienRespondida === p.id ? ' recien-resp' : ''}"><strong>${IL ? `<span class="res-ico">${ico(icoRes)}</span>` : ''}${esc(tituloResultado(p))}</strong><span>${puntosTexto(p)}</span></div>`;
      let cons = '';
      let h = '';

      if (p.tipo === 'unica' || p.tipo === 'monitoreo') {
        h += '<ul class="retro-lista">' + arr(p.opciones).map((o, i) => {
          const elegida = resp.opcion === o.id;
          if (elegida) cons = this.htmlConsecuencia(o.consecuencia);
          return `<li class="retro-op v-${esc(o.valor || 'suboptima')} ${elegida ? 'elegida' : ''}">
            <div class="retro-op-cab"><span class="opcion-letra">${letra(i)}</span><span class="retro-op-texto">${linea(o.texto)}</span>
            <span class="chip chip-${esc(o.valor || 'suboptima')}">${esc(etiquetaValor(p, o.valor))}</span>${elegida ? '<span class="tu-eleccion">Tu elección</span>' : ''}</div>
            ${o.justificacion ? `<p>${linea(o.justificacion)}</p>` : ''}${o.referencia ? `<p class="ref">${esc(o.referencia)}</p>` : ''}
            ${this.htmlDist(p, o.id)}</li>`;
        }).join('') + '</ul>' + this.notaPrimero(p);
      } else if (esMarcar(p)) {
        const marc = arr(resp.opciones);
        h += '<ul class="retro-lista">' + arr(p.opciones).map((o) => {
          const m = marc.includes(o.id);
          const val = o.valor || 'innecesaria';
          if (m && o.consecuencia) cons += this.htmlConsecuencia(o.consecuencia);
          return `<li class="retro-op v-${esc(val)} ${m ? 'elegida' : ''}">
            <div class="retro-op-cab"><span class="retro-op-texto">${linea(o.texto)}</span><span class="chip chip-${esc(val)}">${esc(etiquetaValor(p, val))}</span>
            <span class="tu-eleccion">${m ? (p.tipo === 'estudios' ? 'Lo pediste' : 'La indicaste') : (val === 'indicada' ? (p.tipo === 'estudios' ? 'No lo pediste' : 'No la indicaste') : '')}</span></div>
            ${o.justificacion ? `<p>${linea(o.justificacion)}</p>` : ''}${o.referencia ? `<p class="ref">${esc(o.referencia)}</p>` : ''}
            ${this.htmlDist(p, o.id, true)}</li>`;
        }).join('') + '</ul>' + this.notaPrimero(p);
      } else if (p.tipo === 'priorizacion') {
        const tuyo = arr(resp.orden);
        h += '<p class="nota" style="margin-bottom:8px">Orden recomendado y la posición en que tú lo pusiste:</p><ol class="retro-lista">' + arr(p.elementos).map((x, i) => {
          const pos = tuyo.indexOf(x.id);
          const bien = pos === i;
          return `<li class="retro-op ${bien ? 'v-optima' : 'v-suboptima'}"><div class="retro-op-cab"><span class="opcion-letra">${i + 1}</span>
            <span class="retro-op-texto">${linea(x.texto)}</span><span class="tu-eleccion">${bien ? 'En su lugar' : `Tú lo pusiste en ${pos + 1}.º lugar`}</span></div>
            ${x.justificacion ? `<p>${linea(x.justificacion)}</p>` : ''}</li>`;
        }).join('') + '</ol>' + this.htmlDist(p, null);
      } else if (p.tipo === 'dosis') {
        const d = p.dosis || {};
        h += `<p><strong>Tu respuesta:</strong> ${num(r.valor, 3)} ${esc(d.unidad || '')}<br><strong>Respuesta correcta:</strong> ${num(d.correcta, 3)} ${esc(d.unidad || '')}${Number(d.tolerancia) ? ` (se acepta ± ${num(d.tolerancia, 3)})` : ''}</p>`;
        if (d.calculo) h += `<div class="calculo"><strong>Cálculo</strong>${parrafos(d.calculo)}</div>`;
        if (r.danina) cons = this.htmlConsecuencia(d.consecuencia);
        h += this.htmlDist(p, null);
      }
      h = banner + this.notaConfianza(p) + cons + h;
      if (p.explicacion || p.referencia) {
        h += `<div class="explicacion"><h4>Para recordar</h4>${parrafos(p.explicacion)}${p.referencia ? `<p class="ref">${esc(p.referencia)}</p>` : ''}</div>`;
      }
      if (p.perla) h += `<div class="perla">${ico('gema')}<div><h4>Perla clínica</h4><p>${linea(p.perla)}</p></div></div>`;
      return h;
    }

    // Datos para el monitor animado; null si el caso no trae signos que dibujar
    datosMonitor(v) {
      const M = window.CCMonitor;
      if (!M) return null;
      const { datos, otros } = M.leerVitales(arr((v.paciente || {}).vitales));
      if (!datos.fc && !datos.spo2 && !datos.ta) return null;
      return { datos, otros, ecg: M.leerECG(v.etapas, datos) };
    }

    montarMonitor(mon, ultima) {
      const hueco = this.el.querySelector('.monitor-hueco');
      if (!hueco) return;
      if (!this.monitor) this.monitor = new window.CCMonitor.Monitor();
      hueco.replaceWith(this.monitor.el);
      this.monitor.etapaActual = ultima;
      this.monitor.actualizar(mon.datos, mon.ecg);
    }

    htmlMiniMonitor(mon) {
      const d = mon.datos;
      const sinPulso = mon.ecg.ritmo === 'fv' || mon.ecg.ritmo === 'asistolia';
      const partes = [];
      if (d.fc || sinPulso) partes.push(`<span class="mini-fc${d.fc && (d.fc.alerta || d.fc.v > 120 || d.fc.v < 50) || sinPulso ? ' alarma' : ''}"><i aria-hidden="true">♥</i>${sinPulso ? '---' : esc(Math.round(d.fc.v))}</span>`);
      if (d.spo2 && !sinPulso) partes.push(`<span class="mini-spo2${d.spo2.alerta || d.spo2.v < 90 ? ' alarma' : ''}">SpO₂ ${esc(Math.round(d.spo2.v))}</span>`);
      if (d.ta) partes.push(`<span class="mini-ta${d.ta.alerta || (d.pam && d.pam.v < 65) ? ' alarma' : ''}">${esc(d.ta.sis)}/${esc(d.ta.dia)}</span>`);
      const av = this.perfil ? IL.avatar(this.perfil.datos, this.perfil.estado, this.perfil.extras) : '';
      return `<span class="mini-monitor" aria-label="Monitor y ficha del paciente">${av}${partes.join('')}</span>`;
    }

    // Perfil del paciente para la ilustración: sexo y edad del autor o de la descripción
    datosPerfil(v, mon) {
      if (!IL) return null;
      const datos = IL.leerPerfil(v.paciente_inicial, (v.paciente || {}).descripcion);
      if (!datos) return null;
      const d = (mon && mon.datos) || {};
      const meds = arr((v.paciente || {}).medicamentos).join(' ').toLowerCase();
      const extras = {
        oxigeno: (d.spo2 && (d.spo2.v < 92 || d.spo2.alerta)) || /ox[ií]geno|c[aá]nula|alto flujo|mascarilla|puntas nasales/.test(meds),
        fiebre: d.temp && d.temp.v >= 38.3
      };
      return { datos, estado: IL.estadoClinico(mon), extras };
    }

    mostrarTransicion(e) {
      if (!e || !e.momento || sinMovimiento()) return;
      document.querySelectorAll('.transicion').forEach((x) => x.remove());
      const t = document.createElement('div');
      t.className = 'transicion'; t.setAttribute('aria-hidden', 'true');
      t.innerHTML = `<div><small>${ico('reloj')}Etapa ${esc(e.numero)}</small><strong>${esc(e.momento)}</strong></div>`;
      document.body.appendChild(t);
      setTimeout(() => t.remove(), 2500);
    }

    abrirVisor(url, pie, origen) {
      const v = document.createElement('div');
      v.className = 'visor'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true'); v.setAttribute('aria-label', pie || 'Imagen ampliada');
      v.innerHTML = `<button type="button" class="btn visor-cerrar" data-cerrar-visor>${ico('cerrar')} Cerrar</button><img src="${esc(url)}" alt="${esc(pie || 'Imagen del caso')}">${pie ? `<p>${linea(pie)}</p>` : ''}`;
      const cerrar = () => { v.remove(); document.removeEventListener('keydown', tecla); if (origen) origen.focus(); };
      const tecla = (ev) => { if (ev.key === 'Escape') cerrar(); };
      v.addEventListener('click', (ev) => {
        if (ev.target.closest('[data-cerrar-visor]') || ev.target === v) return cerrar();
        if (ev.target.tagName === 'IMG') v.classList.toggle('zoom');
      });
      document.addEventListener('keydown', tecla);
      document.body.appendChild(v);
      v.querySelector('[data-cerrar-visor]').focus();
    }

    htmlFicha(pac, ultima, animar, mon) {
      const marca = (x) => (x.etapa && x.etapa === ultima ? ' nuevo' + (animar ? ' recien' : '') : '');
      const vit = mon ? mon.otros : arr(pac.vitales);
      const labs = arr(pac.labs);
      const meds = arr(pac.medicamentos);
      const tend = (x) => (this.hist ? htmlTendencia(this.hist, x.nombre) : '');
      const tarjetas = (lista) => `<dl class="vitales">${lista.map((x) => `<div class="vital${x.alerta ? ' alerta' : ''}${marca(x)}"><dt>${esc(x.nombre)}</dt><dd>${esc(x.valor)}<small>${esc(x.unidad || '')}</small>${flecha(x)}</dd>${tend(x)}</div>`).join('')}</dl>`;
      const pf = this.perfil;
      const cabeza = pf
        ? `<div class="paciente-perfil">${IL.avatar(pf.datos, pf.estado, pf.extras)}<div class="perfil-texto"><h2>${esc(pf.datos.nombre || pf.datos.resumen)}</h2>${pf.datos.nombre ? `<p>${esc(pf.datos.resumen)}</p>` : ''}<span class="estado-clinico estado-${pf.estado}">${esc(IL.ESTADOS[pf.estado])}</span></div></div>`
        : `<h2>${mon ? 'Paciente' : 'Ficha del paciente'}</h2>`;
      const desc = pac.descripcion
        ? (mon ? `<details class="ficha-antecedentes"${(this.antecedentesAbierto ?? this.etapasVistas <= 1) ? ' open' : ''}><summary>Antecedentes y presentación</summary><p class="ficha-desc">${linea(pac.descripcion)}</p></details>`
          : `<p class="ficha-desc">${linea(pac.descripcion)}</p>`)
        : '';
      return `<aside class="ficha${mon ? ' con-monitor' : ''}" id="ficha" aria-label="Ficha del paciente"><div class="ficha-papel">
        <div class="ficha-titulo">${cabeza}
        <button class="btn btn-chico ficha-cerrar" type="button" data-ficha="cerrar">Cerrar</button></div>
        ${mon ? '<div class="monitor-hueco"></div>' : ''}
        ${desc}
        ${vit.length ? `<h3>${mon ? 'Otros parámetros' : 'Signos vitales'}</h3>${tarjetas(vit)}` : ''}
        ${labs.length ? `<h3>Laboratorio y estudios</h3><table class="labs"><tbody>${labs.map((x) => `<tr class="${x.alerta ? 'alerta' : ''}${marca(x)}"><td>${esc(x.nombre)}${x.ref ? `<small>${esc(x.ref)}</small>` : ''}</td><td>${esc(x.valor)} <small style="display:inline">${esc(x.unidad || '')}</small>${flecha(x)}${tend(x)}</td></tr>`).join('')}</tbody></table>` : ''}
        ${meds.length ? `<h3>Medicamentos activos</h3><ul class="meds">${meds.map((m) => `<li class="${pac.medicamentos_etapa === ultima && ultima > 0 ? 'nuevo' + (animar ? ' recien' : '') : ''}">${linea(m)}</li>`).join('')}</ul>` : ''}
      </div></aside>`;
    }

    htmlCierre(v) {
      const c = v.cierre || {};
      const cal = v.calificacion || {};
      let h = `<section class="cierre" id="cierre"><h2>Discusión del caso</h2>`;
      if (c.diagnostico) h += `<h3>Diagnóstico final</h3><div class="dx-final">${linea(c.diagnostico)}</div>`;
      if (c.fisiopatologia) h += `<h3>Fisiopatología</h3><div class="texto">${parrafos(c.fisiopatologia)}</div>`;
      if (c.plan) h += `<h3>Plan terapéutico</h3><div class="texto">${parrafos(c.plan)}</div>`;
      if (c.epilogo) h += `<h3>Qué pasó después</h3><div class="texto">${parrafos(c.epilogo)}</div>`;
      if (arr(c.puntos_clave).length) h += `<h3>Puntos clave</h3><ul class="lista-clave">${arr(c.puntos_clave).map((x) => `<li>${linea(x)}</li>`).join('')}</ul>`;
      if (arr(c.puntos_diagnosticos).length || arr(c.puntos_terapeuticos).length) {
        h += `<div class="puntos-clave">
          ${arr(c.puntos_diagnosticos).length ? `<div><h3>Puntos clave diagnósticos</h3><ul>${arr(c.puntos_diagnosticos).map((x) => `<li>${linea(x)}</li>`).join('')}</ul></div>` : ''}
          ${arr(c.puntos_terapeuticos).length ? `<div><h3>Puntos clave terapéuticos</h3><ul>${arr(c.puntos_terapeuticos).map((x) => `<li>${linea(x)}</li>`).join('')}</ul></div>` : ''}</div>`;
      }
      if (arr(c.referencias).length) h += `<h3>Referencias</h3><ol class="refs">${arr(c.referencias).map((x) => `<li>${esc(x)}</li>`).join('')}</ol>`;
      h += '</section>';

      // Desempeño
      const orden = [];
      arr(v.etapas).forEach((e) => arr(e.preguntas).forEach((p) => { const d = p.dominio || 'diagnostico'; if (!orden.includes(d)) orden.push(d); }));
      const ix = (d) => { const i = orden.indexOf(d); return i < 0 ? 999 : i; };
      const doms = Object.entries(cal.por_dominio || {}).sort((a, b) => ix(a[0]) - ix(b[0]));
      const daninas = [];
      arr(v.etapas).forEach((e) => arr(e.preguntas).forEach((p) => { if (p.resultado && p.resultado.danina) daninas.push({ e, p }); }));
      let contestadas = 0;
      arr(v.etapas).forEach((e) => arr(e.preguntas).forEach((p) => { if (p.contestada) contestadas++; }));
      const pf = this.perfil;
      const dur = duracion(v.iniciado, v.terminado);
      const datos = [
        pf ? ['Paciente', pf.datos.nombre || pf.datos.resumen, ''] : null,
        ['Etapas', String(v.total_etapas || arr(v.etapas).length), ''],
        ['Decisiones', String(contestadas), ''],
        ['Decisiones dañinas', String(daninas.length), daninas.length ? 'malo' : 'bueno'],
        dur ? ['Duración', dur, ''] : null
      ].filter(Boolean);
      const ins = Array.isArray(v.insignias) && IL
        ? `<p class="reporte-sub">${this.modo === 'revision' ? 'Insignias' : 'Tus insignias'}</p><div class="insignias">${Object.keys(IL.INSIGNIAS).map((k) => IL.htmlInsignia(k, v.insignias.includes(k))).join('')}</div>` : '';
      h += `<section class="desempeno reporte" id="desempeno"><div class="reporte-cab"><div><p class="reporte-tipo">Reporte de guardia</p><h2>${this.modo === 'revision' ? 'Desempeño' : 'Tu desempeño'}</h2></div>
        <div class="puntaje"><b>${num(cal.puntaje)}</b><span>de 100</span></div></div><div class="reporte-cuerpo">
        <dl class="reporte-datos">${datos.map(([t, d, c]) => `<div class="${c}"><dt>${esc(t)}</dt><dd>${esc(d)}</dd></div>`).join('')}</dl>
        ${ins}<p class="reporte-sub">Por nivel</p>
        <div class="dominios">${doms.map(([d, x]) => `<div class="dominio"><span>${esc(nombreDominio(d))}</span><span class="dominio-barra"><i style="width:${Math.max(0, Math.min(100, x.porcentaje))}%"></i></span><b>${num(x.porcentaje, 0)}%</b></div>`).join('')}</div>
        ${daninas.length ? `<div class="alertas"><h3>${daninas.length === 1 ? 'Una decisión habría dañado al paciente' : `${daninas.length} decisiones habrían dañado al paciente`}</h3><ul>${daninas.map(({ e, p }) => `<li><a href="#preg-${esc(p.id)}">Etapa ${e.numero}: ${esc(corto(p.enunciado, 90))}</a></li>`).join('')}</ul></div>` : ''}
        ${this.htmlCalibracion(v)}</div></section>`;
      h += this.htmlReflexion(v);
      return h;
    }

    htmlCalibracion(v) {
      const filas = [];
      arr(v.etapas).forEach((e) => arr(e.preguntas).forEach((p) => {
        const c = Number((p.respuesta || {}).confianza);
        if (p.contestada && c) filas.push({ e, p, c, s: Number((p.resultado || {}).puntaje || 0) });
      }));
      if (!filas.length) return '';
      const su = this.modo === 'revision';
      const resumen = [3, 2, 1].map((n) => {
        const g = filas.filter((f) => f.c === n);
        if (!g.length) return '';
        const ok = g.filter((f) => f.s >= 1).length;
        const prom = Math.round(100 * g.reduce((a, f) => a + f.s, 0) / g.length);
        return `<tr><td>${CONFIANZA_CORTA[n]} seguridad</td><td class="num">${g.length}</td><td class="num">${ok}</td><td class="num">${prom}%</td></tr>`;
      }).join('');
      const marca = (f) => (f.c === 3 && f.s < 1 ? ' class="desajuste"' : (f.c === 1 && f.s >= 1 ? ' class="sorpresa"' : ''));
      const detalle = filas.map((f) => `<tr${marca(f)}><td><a href="#preg-${esc(f.p.id)}">Etapa ${f.e.numero}</a>: ${esc(corto(f.p.enunciado, 80))}</td><td>${CONFIANZA_CORTA[f.c]}</td><td class="num">${Math.round(100 * f.s)}%</td></tr>`).join('');
      return `<div class="calibracion" id="calibracion"><h3>${su ? 'Su seguridad frente a sus resultados' : 'Tu seguridad frente a tus resultados'}</h3>
        <div class="tabla-envoltura"><table class="tabla"><thead><tr><th>Seguridad al responder</th><th class="num">Preguntas</th><th class="num">Correctas</th><th class="num">Puntaje promedio</th></tr></thead><tbody>${resumen}</tbody></table></div>
        <details><summary>Ver pregunta por pregunta</summary><div class="tabla-envoltura"><table class="tabla"><thead><tr><th>Pregunta</th><th>Seguridad</th><th class="num">Puntaje</th></tr></thead><tbody>${detalle}</tbody></table></div>
        <p class="nota">En rojo: mucha seguridad sin acierto completo. En verde: acierto completo con poca seguridad.</p></details></div>`;
    }

    htmlReflexion(v) {
      const rf = v.reflexion;
      const base = construirReflexion(v);
      let h = `<section class="reflexion-sec" id="reflexion"><h2>${this.modo === 'revision' ? 'Reflexión del alumno' : 'Tu reflexión'}</h2>`;

      const mostrarRecorrido = () => base.textos.length ? `<h3>Tu recorrido</h3><ul class="recorrido">${base.textos.map((t) => `<li><small>Etapa ${t.etapa.numero}, ${infoTL(t.tipo).tu}</small>${esc(t.texto)}</li>`).join('')}</ul>` : '';

      if (rf && !this.editandoReflexion) {
        const c = rf.contenido || {};
        h += `<p class="nota">Enviada el ${esc(fecha(rf.creado))}.</p>`;
        arr(c.items).forEach((it) => {
          h += `<div class="reflexion-item"><p class="prompt">${esc(it.prompt)}</p>${it.tipo_error ? `<p><span class="chip">${esc(ERRORES[it.tipo_error] || it.tipo_error)}</span></p>` : ''}<p style="white-space:pre-wrap;margin:0">${esc(it.texto)}</p></div>`;
        });
        arr(c.generales).forEach((g) => { h += `<div class="reflexion-item"><p class="prompt">${esc(g.prompt)}</p><p style="white-space:pre-wrap;margin:0">${esc(g.texto)}</p></div>`; });
        if (rf.retro) {
          h += `<div class="retro-docente"><h3>${this.modo === 'revision' ? 'Retroalimentación enviada' : 'Retroalimentación de tu profesor'}</h3><p>${esc(rf.retro)}</p>${rf.retro_fecha ? `<p class="nota">${esc(fecha(rf.retro_fecha))}</p>` : ''}</div>`;
        } else if (this.modo !== 'revision') {
          h += `<div class="preg-pie"><p class="nota">Tu profesor la leerá y te responderá aquí mismo.</p><button class="btn" type="button" data-editar-reflexion>Editar mi reflexión</button></div>`;
        }
        return h + '</section>';
      }
      if (this.modo === 'revision') return h + '<p class="nota">El alumno todavía no envía su reflexión.</p></section>';

      const prev = (rf && rf.contenido) || {};
      const prevItem = (pid) => arr(prev.items).find((x) => x.pregunta_id === pid) || {};
      const prevGen = (txt) => (arr(prev.generales).find((x) => x.prompt === txt) || {}).texto || '';
      h += `<p class="texto">Antes de cerrar, revisa lo que pensaste en cada momento${base.conErrores ? ' y dónde te equivocaste' : ' del caso'}. Esto no cambia tu puntaje: sirve para que entiendas tu propio razonamiento.</p>`;
      h += mostrarRecorrido();
      const hayCalibracion = arr(v.etapas).some((e) => arr(e.preguntas).some((p) => (p.respuesta || {}).confianza));
      if (!base.conErrores && !hayCalibracion && base.revisar.length) {
        h += `<h3>Preguntas para revisar</h3><ul class="recorrido">${base.revisar.map(({ p, e, r }) => `<li><small>Etapa ${e.numero}, ${Math.round(100 * (r.puntaje || 0))}%</small><a href="#preg-${esc(p.id)}">${esc(corto(p.enunciado, 110))}</a></li>`).join('')}</ul>`;
      }
      if (hayCalibracion && !base.items.length) h += '<p class="nota" style="margin-top:12px">Para responder, apóyate en tu recorrido, en tu desempeño por nivel y en la tabla de tu seguridad frente a tus resultados.</p>';
      base.items.forEach((it, i) => {
        const opciones = esTerapia(it.p) ? ERRORES_TX : ERRORES_DX;
        const pv = prevItem(it.p.id);
        h += `<div class="reflexion-item" data-item="${i}"><p class="prompt">${esc(it.prompt)}</p>
          <label class="campo"><span>¿Qué tipo de error fue?</span><select data-campo="tipo">
          <option value="">Elige una opción</option>${Object.entries(opciones).map(([k, t]) => `<option value="${k}" ${pv.tipo_error === k ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
          <label class="campo"><span>Tu análisis</span><textarea rows="3" data-campo="texto" maxlength="3000">${esc(pv.texto || '')}</textarea></label></div>`;
      });
      base.generales.forEach((g, i) => {
        h += `<div class="reflexion-item" data-general="${i}"><label class="campo"><span class="prompt" style="font-family:var(--serif);font-weight:500;font-size:1.02rem">${esc(g)}</span>
          <textarea rows="3" maxlength="3000">${esc(prevGen(g))}</textarea></label></div>`;
      });
      h += `<div class="preg-pie"><p class="nota">${this.modo === 'vista_previa' ? 'En la vista previa la reflexión no se guarda.' : 'Puedes editarla hasta que tu profesor responda.'}</p>
        <button class="btn btn-primario" type="button" data-enviar-reflexion>Enviar reflexión</button></div>
        <p class="error-preg" data-error="reflexion" hidden></p></section>`;
      return h;
    }

    // ---------- Eventos ----------
    alEscribir(ev) {
      const t = ev.target;
      if (t.dataset.borrador) { this.borradores[t.dataset.borrador] = t.value; return; }
      if (t.dataset.conf) { this.borradores['conf:' + t.dataset.conf] = t.value; return; }
      const pid = t.dataset.preg;
      if (!pid) return;
      if (t.type === 'radio') this.borradores[pid] = t.value;
      else if (t.type === 'checkbox') {
        const s = new Set(arr(this.borradores[pid]));
        t.checked ? s.add(t.value) : s.delete(t.value);
        this.borradores[pid] = [...s];
      } else this.borradores[pid] = t.value;
    }

    mostrarError(clave, msg) {
      const el = this.el.querySelector(`[data-error="${CSS.escape(clave)}"]`);
      if (el) { el.textContent = msg; el.hidden = !msg; } else if (msg) toast(msg);
    }

    async alClic(ev) {
      const b = ev.target.closest('button, a');
      if (!b || !this.el.contains(b)) return;

      if (b.dataset.ficha) {
        const f = this.el.querySelector('#ficha');
        if (f) f.classList.toggle('abierta', b.dataset.ficha === 'abrir');
        return;
      }
      if (b.dataset.ampliar) { this.abrirVisor(b.dataset.ampliar, b.dataset.pie, b); return; }
      if (b.matches('a[href^="#"]')) {
        const dest = this.el.querySelector(b.getAttribute('href'));
        if (dest) { ev.preventDefault(); dest.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
        return;
      }
      if (b.dataset.mover) {
        const pid = b.dataset.mover; const i = Number(b.dataset.idx); const j = i + Number(b.dataset.dir);
        const o = this.borradores[pid];
        [o[i], o[j]] = [o[j], o[i]];
        const lista = b.closest('.pregunta');
        const p = this.buscarPregunta(pid);
        const nuevo = document.createElement('div');
        nuevo.innerHTML = this.htmlFormulario(p);
        lista.querySelector('.orden').replaceWith(nuevo.querySelector('.orden'));
        const boton = lista.querySelectorAll('.orden li')[j].querySelector(`[data-dir="${b.dataset.dir}"]`) || lista.querySelectorAll('.orden li')[j].querySelector('button:not([disabled])');
        if (boton) boton.focus();
        return;
      }
      if (this.ocupado) return;

      if (b.dataset.texto) {
        const eid = b.dataset.texto; const clave = 'tl-' + eid;
        const txt = (this.borradores[clave] || '').trim();
        if (txt.length < 3) return this.mostrarError(clave, 'Escribe al menos unas palabras antes de continuar.');
        await this.accion(b, () => this.motor.texto(eid, txt), 'etapa-' + eid);
        return;
      }
      if (b.dataset.responder) {
        const pid = b.dataset.responder; const p = this.buscarPregunta(pid);
        const resp = this.armarRespuesta(p);
        if (resp.error) return this.mostrarError('preg-' + pid, resp.error);
        if (this.pideConfianza()) {
          const c = Number(this.borradores['conf:' + pid]);
          if (!c) return this.mostrarError('preg-' + pid, 'Indica cuánta seguridad tienes antes de responder.');
          resp.valor.confianza = c;
        }
        this.recienRespondida = pid;
        await this.accion(b, () => this.motor.responder(pid, resp.valor), 'preg-' + pid);
        this.recienRespondida = null;
        return;
      }
      if (b.hasAttribute('data-editar-reflexion')) { this.editandoReflexion = true; this.pintar(this.vista, 'reflexion'); return; }
      if (b.hasAttribute('data-enviar-reflexion')) {
        const c = this.leerReflexion();
        if (c.error) return this.mostrarError('reflexion', c.error);
        this.editandoReflexion = false;
        await this.accion(b, () => this.motor.reflexion(c.valor), 'reflexion');
        if (this.modo !== 'vista_previa') toast('Reflexión enviada');
      }
    }

    async accion(boton, fn, foco) {
      this.ocupado = true;
      const txt = boton.textContent;
      boton.disabled = true; boton.textContent = 'Guardando…';
      try {
        const v = await fn();
        this.pintar(v, foco);
      } catch (e) {
        boton.disabled = false; boton.textContent = txt;
        const m = mensajeError(e);
        toast(m);
        if (/sesión/i.test(m) && this.motor.alPerderSesion) this.motor.alPerderSesion();
      } finally { this.ocupado = false; }
    }

    buscarPregunta(pid) {
      for (const e of arr(this.vista.etapas)) for (const p of arr(e.preguntas)) if (p.id === pid) return p;
      return null;
    }

    armarRespuesta(p) {
      const b = this.borradores[p.id];
      if (p.tipo === 'unica' || p.tipo === 'monitoreo') return b ? { valor: { opcion: b } } : { error: 'Elige una opción antes de responder.' };
      if (esMarcar(p)) return arr(b).length ? { valor: { opciones: arr(b) } } : { error: p.tipo === 'estudios' ? 'Marca al menos un estudio antes de responder.' : 'Marca al menos una indicación antes de responder.' };
      if (p.tipo === 'priorizacion') return { valor: { orden: arr(b).length ? b : arr(p.elementos).map((x) => x.id) } };
      if (p.tipo === 'dosis') {
        const t = String(b || '').trim().replace(',', '.');
        if (!t || !Number.isFinite(Number(t))) return { error: 'Escribe solo el número (por ejemplo 12.5).' };
        return { valor: { valor: t } };
      }
      return { error: 'Tipo de pregunta desconocido.' };
    }

    leerReflexion() {
      const base = construirReflexion(this.vista);
      const sec = this.el.querySelector('#reflexion');
      const items = []; const generales = [];
      for (const [i, it] of base.items.entries()) {
        const box = sec.querySelector(`[data-item="${i}"]`);
        const tipo = box.querySelector('[data-campo="tipo"]').value;
        const texto = box.querySelector('[data-campo="texto"]').value.trim();
        if (!tipo) return { error: 'Indica el tipo de error en cada pregunta.' };
        if (texto.length < 15) return { error: 'Escribe un análisis un poco más completo en cada pregunta (al menos una oración).' };
        items.push({ pregunta_id: it.p.id, dominio: it.p.dominio, prompt: it.prompt, tipo_error: tipo, texto });
      }
      for (const [i, g] of base.generales.entries()) {
        const texto = sec.querySelector(`[data-general="${i}"] textarea`).value.trim();
        if (texto.length < 15) return { error: 'Responde cada pregunta de reflexión con al menos una oración.' };
        generales.push({ prompt: g, texto });
      }
      return { valor: { items, generales } };
    }
  }

  window.CC = {
    sb, configurado, rpc, mensajeError, esc, linea, parrafos, corto, num, fecha, arr, toast,
    TIPOS_ETAPA, DOMINIOS, TIPOS_PREGUNTA, VALORES, ERRORES, ERRORES_DX, ERRORES_TX,
    TEXTO_LIBRE, CONFIANZA, nombreDominio, etiquetaValor, construirReflexion, Reproductor
  };
})();
