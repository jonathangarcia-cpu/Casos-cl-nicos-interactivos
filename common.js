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
    unica: 'Una sola mejor respuesta', indicaciones: 'Hoja de indicaciones', priorizacion: 'Priorización',
    dosis: 'Dosificación', monitoreo: 'Monitoreo y ajuste'
  };
  const VALORES = { optima: 'Óptima', aceptable: 'Aceptable', suboptima: 'Subóptima', danina: 'Dañina', indicada: 'Indicada', innecesaria: 'Innecesaria' };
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
    const items = [];
    const textos = [];
    arr(v.etapas).forEach((e) => {
      if (e.texto_libre && e.texto_libre.respuesta) textos.push({ etapa: e, tipo: e.texto_libre.tipo, texto: e.texto_libre.respuesta });
      arr(e.preguntas).forEach((p) => {
        if (!p.contestada) return;
        const r = p.resultado || {};
        if (r.puntaje >= 1 && !r.danina) return;
        items.push({ p, e, r, prompt: promptDe(p, e, r) });
      });
    });
    // Si el caso trae sus propias preguntas de reflexión (cierre.reflexion), se usan solo esas
    const propias = arr((v.cierre || {}).reflexion).map((s) => String(s == null ? '' : s).trim()).filter(Boolean);
    if (propias.length) return { items: [], textos, generales: propias };
    items.sort((a, b) => (b.r.danina ? 1 : 0) - (a.r.danina ? 1 : 0) ||
      (esTerapia(b.p) ? 1 : 0) - (esTerapia(a.p) ? 1 : 0) || (a.r.puntaje || 0) - (b.r.puntaje || 0));
    const generales = [];
    const plan = textos.find((t) => t.tipo === 'plan');
    const hip = textos.find((t) => t.tipo === 'hipotesis');
    if (!items.length) generales.push('Respondiste todas las preguntas sin errores. ¿En qué momento dudaste y qué dato te ayudó a decidir?');
    if (plan) generales.push(`Compara el plan que escribiste en la etapa ${plan.etapa.numero} con el plan terapéutico de la discusión. ¿Qué coincidió, qué te faltó y por qué?`);
    if (hip) generales.push(`Revisa la hipótesis que escribiste en la etapa ${hip.etapa.numero}. ¿Se sostuvo con la información posterior? ¿Qué dato la confirmó o debió hacerte cambiarla?`);
    generales.push('Si mañana llegara a tu guardia un paciente parecido, ¿qué harías diferente?');
    return { items: items.slice(0, 4), textos, generales };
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
    if (p.tipo === 'indicaciones') {
      const marc = arr(resp.opciones);
      const dan = ops.filter((o) => o.valor === 'danina' && marc.includes(o.id)).map((o) => cita(o.texto, 70));
      const falt = ops.filter((o) => o.valor === 'indicada' && !marc.includes(o.id)).map((o) => cita(o.texto, 70));
      const inn = ops.filter((o) => (o.valor || 'innecesaria') === 'innecesaria' && marc.includes(o.id)).map((o) => cita(o.texto, 70));
      const partes = [];
      if (dan.length) partes.push(`indicaste ${dan.join(' y ')}, que dañaría al paciente`);
      if (falt.length) partes.push(`omitiste ${falt.join(' y ')}`);
      if (inn.length) partes.push(`agregaste ${inn.join(' y ')}, que no era necesario`);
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
      this.vista = v;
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
      etapas.forEach((e, i) => { html += this.htmlEtapa(e, i === etapas.length - 1 && !v.completo, etapas[i + 1]); });
      if (v.completo) html += this.htmlCierre(v);
      html += '</div>';
      html += this.htmlFicha(v.paciente || {}, ultima, nuevas && this.etapasVistas > 0);
      html += '</div>';
      html += `<button class="btn ficha-boton" type="button" data-ficha="abrir">Ficha del paciente${nuevas && this.etapasVistas > 0 ? '<span class="punto" aria-label="con cambios"></span>' : ''}</button>`;
      this.el.innerHTML = html;
      this.etapasVistas = etapas.length;

      if (foco) {
        const f = this.el.querySelector('#' + CSS.escape(foco));
        if (f) { f.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
      }
      if (contenedor) contenedor.scrollTop = yc; else window.scrollTo(0, y);
    }

    htmlEtapa(e, actual, siguiente) {
      const tipoTxt = TIPOS_ETAPA[e.tipo] || '';
      const chip = tipoTxt ? `<p class="etapa-tipo"><span class="chip ${e.tipo === 'terapeutica' ? 'chip-terapia' : 'chip-primario'}">${esc(tipoTxt)}</span></p>` : '';
      let h = `<section class="etapa ${actual ? 'etapa-actual' : ''}" id="etapa-${esc(e.id)}">
        <div class="etapa-marca"><span class="etapa-num">${e.numero}</span></div><div class="etapa-cuerpo">
        ${chip}<h2>${esc(e.titulo || tipoTxt || 'Etapa ' + e.numero)}</h2>
        <div class="texto">${parrafos(e.texto)}</div>`;
      arr(e.imagenes).forEach((im) => {
        if (!im || !im.url) return;
        h += `<figure class="figura"><a href="${esc(im.url)}" target="_blank" rel="noopener"><img src="${esc(im.url)}" alt="${esc(im.pie || 'Imagen del caso')}" loading="lazy"></a>${im.pie ? `<figcaption>${linea(im.pie)}</figcaption>` : ''}</figure>`;
      });
      const f = e.ficha || {};
      const filas = [...arr(f.vitales), ...arr(f.labs)].filter((x) => x && x.nombre);
      if (filas.length) {
        h += `<div class="tabla-envoltura"><table class="tabla"><thead><tr><th>Parámetro</th><th>Resultado</th><th>Referencia</th></tr></thead><tbody>
          ${filas.map((x) => `<tr><td>${esc(x.nombre)}</td><td class="${x.alerta ? 'alerta' : ''}">${esc(x.valor)} ${esc(x.unidad || '')}</td><td>${esc(x.ref || '')}</td></tr>`).join('')}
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
      const nombre = tl.tipo === 'plan' ? 'plan terapéutico' : 'hipótesis diagnóstica';
      if (tl.respuesta != null) {
        return `<div class="texto-libre hecho"><p class="tl-etiqueta">Tu ${nombre}</p><p class="tl-texto">${esc(tl.respuesta)}</p></div>`;
      }
      if (this.modo === 'revision') return `<div class="texto-libre hecho"><p class="tl-etiqueta">Sin registrar todavía.</p></div>`;
      const id = 'tl-' + e.id;
      return `<div class="texto-libre"><label for="${esc(id)}">${esc(tl.indicacion || (tl.tipo === 'plan' ? 'Antes de ver las opciones, escribe tu plan terapéutico.' : 'Antes de ver las opciones, escribe tu hipótesis diagnóstica.'))}</label>
        <textarea id="${esc(id)}" rows="3" data-borrador="${esc(id)}" maxlength="2000">${esc(this.borradores[id] || '')}</textarea>
        <div class="preg-pie"><p class="nota">No se califica; lo usarás en tu reflexión final.</p>
        <button class="btn btn-primario" type="button" data-texto="${esc(e.id)}">Registrar mi ${nombre}</button></div>
        <p class="error-preg" data-error="${esc(id)}" hidden></p></div>`;
    }

    htmlPregunta(p) {
      const cab = `<div class="preg-cab"><span class="chip ${esTerapia(p) ? 'chip-terapia' : 'chip-primario'}">${esc(TIPOS_PREGUNTA[p.tipo] || '')}</span><span class="chip">${esc(DOMINIOS[p.dominio] || '')}</span></div>`;
      const enun = `<p class="preg-enunciado">${linea(p.enunciado)}</p>`;
      if (p.contestada) return `<div class="pregunta contestada" id="preg-${esc(p.id)}">${cab}${enun}${this.htmlRetro(p)}</div>`;
      if (this.modo === 'revision') return `<div class="pregunta" id="preg-${esc(p.id)}">${cab}${enun}<p class="nota">Sin responder todavía.</p></div>`;
      return `<div class="pregunta" id="preg-${esc(p.id)}">${cab}${enun}${this.htmlFormulario(p)}
        <div class="preg-pie"><p class="nota">Tu primera respuesta es la que cuenta.</p>
        <button class="btn btn-primario" type="button" data-responder="${esc(p.id)}">Responder</button></div>
        <p class="error-preg" data-error="preg-${esc(p.id)}" hidden></p></div>`;
    }

    htmlFormulario(p) {
      const b = this.borradores[p.id];
      if (p.tipo === 'unica' || p.tipo === 'monitoreo') {
        return `<div class="opciones" role="radiogroup">${arr(p.opciones).map((o, i) => `<label class="opcion">
          <input type="radio" name="r-${esc(p.id)}" value="${esc(o.id)}" data-preg="${esc(p.id)}" ${b === o.id ? 'checked' : ''}>
          <span class="opcion-letra">${letra(i)}</span><span>${linea(o.texto)}</span></label>`).join('')}</div>`;
      }
      if (p.tipo === 'indicaciones') {
        const sel = Array.isArray(b) ? b : [];
        return `<p class="nota" style="margin-bottom:10px">Marca todas las que indicarías.</p><div class="opciones">${arr(p.opciones).map((o) => `<label class="opcion">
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
      return `<div class="dist"><span class="dist-barra"><i style="width:${pc}%"></i></span><span>${pc}% del grupo ${marcadas ? 'la indicó' : 'la eligió'}</span></div>`;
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
      const banner = `<div class="resultado res-${clase}"><strong>${esc(tituloResultado(p))}</strong><span>${puntosTexto(p)}</span></div>`;
      let cons = '';
      let h = '';

      if (p.tipo === 'unica' || p.tipo === 'monitoreo') {
        h += '<ul class="retro-lista">' + arr(p.opciones).map((o, i) => {
          const elegida = resp.opcion === o.id;
          if (elegida) cons = this.htmlConsecuencia(o.consecuencia);
          return `<li class="retro-op v-${esc(o.valor || 'suboptima')} ${elegida ? 'elegida' : ''}">
            <div class="retro-op-cab"><span class="opcion-letra">${letra(i)}</span><span class="retro-op-texto">${linea(o.texto)}</span>
            <span class="chip chip-${esc(o.valor || 'suboptima')}">${VALORES[o.valor] || 'Subóptima'}</span>${elegida ? '<span class="tu-eleccion">Tu elección</span>' : ''}</div>
            ${o.justificacion ? `<p>${linea(o.justificacion)}</p>` : ''}${o.referencia ? `<p class="ref">${esc(o.referencia)}</p>` : ''}
            ${this.htmlDist(p, o.id)}</li>`;
        }).join('') + '</ul>' + this.notaPrimero(p);
      } else if (p.tipo === 'indicaciones') {
        const marc = arr(resp.opciones);
        h += '<ul class="retro-lista">' + arr(p.opciones).map((o) => {
          const m = marc.includes(o.id);
          const val = o.valor || 'innecesaria';
          if (m && o.consecuencia) cons += this.htmlConsecuencia(o.consecuencia);
          return `<li class="retro-op v-${esc(val)} ${m ? 'elegida' : ''}">
            <div class="retro-op-cab"><span class="retro-op-texto">${linea(o.texto)}</span><span class="chip chip-${esc(val)}">${VALORES[val]}</span>
            <span class="tu-eleccion">${m ? 'La indicaste' : (val === 'indicada' ? 'No la indicaste' : '')}</span></div>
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
      h = banner + cons + h;
      if (p.explicacion || p.referencia) {
        h += `<div class="explicacion"><h4>Para recordar</h4>${parrafos(p.explicacion)}${p.referencia ? `<p class="ref">${esc(p.referencia)}</p>` : ''}</div>`;
      }
      return h;
    }

    htmlFicha(pac, ultima, animar) {
      const marca = (x) => (x.etapa && x.etapa === ultima ? ' nuevo' + (animar ? ' recien' : '') : '');
      const vit = arr(pac.vitales);
      const labs = arr(pac.labs);
      const meds = arr(pac.medicamentos);
      return `<aside class="ficha" id="ficha" aria-label="Ficha del paciente"><div class="ficha-papel">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h2>Ficha del paciente</h2>
        <button class="btn btn-chico ficha-cerrar" type="button" data-ficha="cerrar">Cerrar</button></div>
        ${pac.descripcion ? `<p class="ficha-desc">${linea(pac.descripcion)}</p>` : ''}
        ${vit.length ? `<h3>Signos vitales</h3><dl class="vitales">${vit.map((x) => `<div class="vital${x.alerta ? ' alerta' : ''}${marca(x)}"><dt>${esc(x.nombre)}</dt><dd>${esc(x.valor)}<small>${esc(x.unidad || '')}</small></dd></div>`).join('')}</dl>` : ''}
        ${labs.length ? `<h3>Laboratorio y estudios</h3><table class="labs"><tbody>${labs.map((x) => `<tr class="${x.alerta ? 'alerta' : ''}${marca(x)}"><td>${esc(x.nombre)}${x.ref ? `<small>${esc(x.ref)}</small>` : ''}</td><td>${esc(x.valor)} <small style="display:inline">${esc(x.unidad || '')}</small></td></tr>`).join('')}</tbody></table>` : ''}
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
      if (arr(c.puntos_diagnosticos).length || arr(c.puntos_terapeuticos).length) {
        h += `<div class="puntos-clave">
          ${arr(c.puntos_diagnosticos).length ? `<div><h3>Puntos clave diagnósticos</h3><ul>${arr(c.puntos_diagnosticos).map((x) => `<li>${linea(x)}</li>`).join('')}</ul></div>` : ''}
          ${arr(c.puntos_terapeuticos).length ? `<div><h3>Puntos clave terapéuticos</h3><ul>${arr(c.puntos_terapeuticos).map((x) => `<li>${linea(x)}</li>`).join('')}</ul></div>` : ''}</div>`;
      }
      if (arr(c.referencias).length) h += `<h3>Referencias</h3><ol class="refs">${arr(c.referencias).map((x) => `<li>${esc(x)}</li>`).join('')}</ol>`;
      h += '</section>';

      // Desempeño
      const doms = Object.entries(cal.por_dominio || {}).sort((a, b) => Object.keys(DOMINIOS).indexOf(a[0]) - Object.keys(DOMINIOS).indexOf(b[0]));
      const daninas = [];
      arr(v.etapas).forEach((e) => arr(e.preguntas).forEach((p) => { if (p.resultado && p.resultado.danina) daninas.push({ e, p }); }));
      h += `<section class="desempeno" id="desempeno"><h2>${this.modo === 'revision' ? 'Desempeño' : 'Tu desempeño'}</h2>
        <div class="puntaje"><b>${num(cal.puntaje)}</b><span>de 100</span></div>
        <div class="dominios">${doms.map(([d, x]) => `<div class="dominio"><span>${esc(DOMINIOS[d] || d)}</span><span class="dominio-barra"><i style="width:${Math.max(0, Math.min(100, x.porcentaje))}%"></i></span><b>${num(x.porcentaje, 0)}%</b></div>`).join('')}</div>
        ${daninas.length ? `<div class="alertas"><h3>${daninas.length === 1 ? 'Una decisión habría dañado al paciente' : `${daninas.length} decisiones habrían dañado al paciente`}</h3><ul>${daninas.map(({ e, p }) => `<li><a href="#preg-${esc(p.id)}">Etapa ${e.numero}: ${esc(corto(p.enunciado, 90))}</a></li>`).join('')}</ul></div>` : ''}
        </section>`;
      h += this.htmlReflexion(v);
      return h;
    }

    htmlReflexion(v) {
      const rf = v.reflexion;
      const base = construirReflexion(v);
      let h = `<section class="reflexion-sec" id="reflexion"><h2>${this.modo === 'revision' ? 'Reflexión del alumno' : 'Tu reflexión'}</h2>`;

      const mostrarRecorrido = () => base.textos.length ? `<h3>Tu recorrido</h3><ul class="recorrido">${base.textos.map((t) => `<li><small>Etapa ${t.etapa.numero}, ${t.tipo === 'plan' ? 'tu plan' : 'tu hipótesis'}</small>${esc(t.texto)}</li>`).join('')}</ul>` : '';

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
      h += `<p class="texto">Antes de cerrar, revisa lo que pensaste en cada momento y dónde te equivocaste. Esto no cambia tu puntaje: sirve para que entiendas tu propio razonamiento.</p>`;
      h += mostrarRecorrido();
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
        await this.accion(b, () => this.motor.responder(pid, resp.valor), 'preg-' + pid);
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
      if (p.tipo === 'indicaciones') return arr(b).length ? { valor: { opciones: arr(b) } } : { error: 'Marca al menos una indicación antes de responder.' };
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
    construirReflexion, Reproductor
  };
})();
