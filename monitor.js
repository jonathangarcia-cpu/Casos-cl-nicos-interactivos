/* Casos Clínicos Interactivos · Monitor de signos vitales animado
   Dibuja ECG, pletismografía y respiración a partir de los signos vitales de la
   etapa actual. Cuando cambian, los números y las curvas pasan poco a poco a los
   nuevos valores. No usa datos del servidor: solo lo que el alumno ya ve. */
(function () {
  'use strict';

  // ---------- Lectura de los signos vitales ----------
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/₂/g, '2').replace(/[^a-z0-9/ ]/g, '').trim();
  const numero = (s) => { const m = String(s ?? '').replace(',', '.').match(/-?\d+(\.\d+)?/); return m ? Number(m[0]) : null; };
  const CLAVES = [
    ['pam', /^(pam|presion arterial media|tam)\b/],
    ['ta', /^(ta|pa|tas|presion arterial|presion|pani|pas)\b/],
    ['fc', /^(fc|frecuencia cardiaca|pulso|fcard)\b/],
    ['fr', /^(fr|frecuencia respiratoria)\b/],
    ['spo2', /^(spo2|sp o2|sato2|sat o2|saturacion|sat|so2)\b/],
    ['temp', /^(temp|temperatura|t)\b/]
  ];
  const RITMOS = {
    sinusal: 'Sinusal', fa: 'Fibrilación auricular', flutter: 'Flutter auricular',
    tv: 'Taquicardia ventricular', fv: 'Fibrilación ventricular', asistolia: 'Asistolia'
  };
  const ECG_ALTERACIONES = {
    st_elevado: 'ST elevado', st_deprimido: 'ST deprimido', t_picudas: 'T picudas',
    t_invertidas: 'T invertidas', qrs_ancho: 'QRS ancho'
  };

  // Devuelve { datos, otros } a partir de la lista de signos vitales de la ficha
  function leerVitales(vitales) {
    const datos = {};
    const otros = [];
    (Array.isArray(vitales) ? vitales : []).forEach((x) => {
      if (!x || !x.nombre) return;
      const n = norm(x.nombre);
      const c = CLAVES.find(([, re]) => re.test(n));
      if (!c || datos[c[0]]) { otros.push(x); return; }
      const k = c[0];
      const d = { fila: x, alerta: !!x.alerta, etapa: x.etapa };
      if (k === 'ta') {
        const m = String(x.valor || '').match(/(\d+)\s*\/\s*(\d+)/);
        if (!m) { otros.push(x); return; }
        d.sis = Number(m[1]); d.dia = Number(m[2]);
      } else {
        d.v = numero(x.valor);
        if (d.v == null) { otros.push(x); return; }
      }
      d.texto = String(x.unidad || '');
      datos[k] = d;
    });
    if (datos.ta && !datos.pam) datos.pam = { v: Math.round((datos.ta.sis + 2 * datos.ta.dia) / 3), calculada: true, etapa: datos.ta.etapa };
    return { datos, otros };
  }

  // Ritmo y alteraciones vigentes: el último que indique alguna etapa visible
  function leerECG(etapas, datos) {
    let ritmo = null;
    let ecg = null;
    (Array.isArray(etapas) ? etapas : []).forEach((e) => {
      const m = e && e.ficha && e.ficha.monitor;
      if (!m || typeof m !== 'object') return;
      if (m.ritmo && RITMOS[m.ritmo]) ritmo = m.ritmo;
      if (m.ecg) ecg = ECG_ALTERACIONES[m.ecg] ? m.ecg : null; // 'ninguna' quita la alteración previa
    });
    if (!ritmo) {
      const txt = norm((datos.fc && datos.fc.texto) || '');
      ritmo = /irregular|fibrilacion|\bfa\b/.test(txt) ? 'fa' : 'sinusal';
    }
    return { ritmo, ecg };
  }

  // Límites de alarma que usaría un monitor real
  const fuera = {
    fc: (v) => v < 50 || v > 120,
    spo2: (v) => v < 90,
    fr: (v) => v < 10 || v > 24,
    pam: (v) => v < 65 || v > 110,
    ta: (s, d) => s < 90 || s > 180 || d > 110,
    temp: (v) => v < 36 || v >= 38.3
  };

  // ---------- Formas de onda ----------
  const g = (t, c, a, w) => a * Math.exp(-((t - c) * (t - c)) / (2 * w * w));

  // Un latido de ECG; f es la fase en segundos desde el inicio del complejo
  function latido(f, rr, ritmo, alt) {
    const ancho = alt === 'qrs_ancho' || ritmo === 'tv' ? 2.4 : 1;
    let y = 0;
    if (ritmo === 'sinusal') y += g(f, 0.10, 0.12, 0.022);
    const q = 0.22;
    if (ritmo === 'tv') {
      y += g(f, q + 0.06, 1.0, 0.05) - g(f, q + 0.17, 0.75, 0.06);
      return y;
    }
    y += -g(f, q - 0.018 * ancho, 0.10, 0.008 * ancho) + g(f, q, 1.0, 0.011 * ancho) - g(f, q + 0.024 * ancho, 0.26, 0.010 * ancho);
    const tc = q + Math.min(0.32, 0.18 + rr * 0.12);
    let ta = 0.24, tw = 0.045;
    if (alt === 't_picudas') { ta = 0.62; tw = 0.022; }
    if (alt === 't_invertidas') ta = -0.2;
    let st = 0;
    if (alt === 'st_elevado') st = 0.3;
    if (alt === 'st_deprimido') st = -0.18;
    if (st) y += st * (f > q + 0.03 * ancho && f < tc ? 1 : 0) * (1 - Math.max(0, (f - (tc - 0.05)) / 0.05));
    y += g(f, tc, ta, tw);
    return y;
  }

  // ---------- Monitor ----------
  class Monitor {
    constructor() {
      this.el = document.createElement('div');
      this.el.className = 'monitor';
      this.el.setAttribute('role', 'group');
      this.el.setAttribute('aria-label', 'Monitor de signos vitales');
      this.el.innerHTML = `
        <div class="mon-cab"><span class="mon-estado" data-m="estado">Monitor</span><span class="mon-alarma" data-m="alarma" hidden></span>
          <button type="button" class="mon-sonido" data-m="sonido" aria-pressed="false" title="Activar el sonido del pulso">Sonido</button></div>
        <div class="mon-fila mon-ecg"><div class="mon-curva"><span class="mon-etq">II · <span data-m="ritmo">Sinusal</span></span><canvas data-c="ecg"></canvas></div>
          <div class="mon-num" data-k="fc"><span class="mon-etq">FC <i class="mon-corazon" aria-hidden="true">♥</i></span><b data-v>--</b><small>lpm</small></div></div>
        <div class="mon-fila mon-pleth"><div class="mon-curva"><span class="mon-etq">Pleth</span><canvas data-c="pleth"></canvas></div>
          <div class="mon-num" data-k="spo2"><span class="mon-etq">SpO₂</span><b data-v>--</b><small>%</small></div></div>
        <div class="mon-fila mon-resp"><div class="mon-curva"><span class="mon-etq">Resp</span><canvas data-c="resp"></canvas></div>
          <div class="mon-num" data-k="fr"><span class="mon-etq">FR</span><b data-v>--</b><small>rpm</small></div></div>
        <div class="mon-pie">
          <div class="mon-num mon-pani" data-k="ta"><span class="mon-etq">PANI <small>mmHg</small></span><b data-v>--/--</b><span class="mon-pam" data-k="pam">(<span data-v>--</span>)</span></div>
          <div class="mon-num mon-temp" data-k="temp"><span class="mon-etq">Temp <small>°C</small></span><b data-v>--</b></div>
        </div>`;
      this.cv = {};
      this.el.querySelectorAll('canvas').forEach((c) => { this.cv[c.dataset.c] = { c, x: c.getContext('2d'), pos: 0, ult: null }; });
      // Estado animado (valor mostrado) y objetivo
      this.val = {};
      this.obj = {};
      this.ritmo = 'sinusal';
      this.alt = null;
      this.sonido = false;
      this.t = 0;
      this.proxLatido = 0.3;
      this.latidos = [];
      this.anterior = null;
      this.visible = true;
      this.reducido = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.el.querySelector('[data-m="sonido"]').addEventListener('click', () => this.alternarSonido());
      this.cuadro = this.cuadro.bind(this);
      if ('IntersectionObserver' in window) {
        new IntersectionObserver((es) => { this.visible = es.some((e) => e.isIntersecting); }).observe(this.el);
      }
      document.addEventListener('visibilitychange', () => { this.anterior = null; });
      requestAnimationFrame(this.cuadro);
    }

    // datos: { fc, spo2, fr, ta, pam, temp } de leerVitales; ecg: { ritmo, ecg }
    actualizar(datos, ecg) {
      const prim = !Object.keys(this.obj).length;
      const o = {};
      if (datos.fc) o.fc = datos.fc.v;
      if (datos.spo2) o.spo2 = datos.spo2.v;
      if (datos.fr) o.fr = datos.fr.v;
      if (datos.ta) { o.sis = datos.ta.sis; o.dia = datos.ta.dia; }
      if (datos.pam) o.pam = datos.pam.v;
      if (datos.temp) o.temp = datos.temp.v;
      const sinPulso = ecg.ritmo === 'fv' || ecg.ritmo === 'asistolia';
      if (sinPulso) { o.fc = 0; o.sinPulso = true; }
      this.obj = o;
      this.datos = datos;
      if (prim || this.reducido) Object.assign(this.val, o);
      Object.keys(o).forEach((k) => { if (this.val[k] == null) this.val[k] = o[k]; });
      this.ritmo = ecg.ritmo;
      this.alt = ecg.ecg;
      this.el.classList.toggle('sin-pulso', sinPulso);
      this.el.querySelector('[data-m="ritmo"]').textContent = RITMOS[this.ritmo] + (this.alt ? ' · ' + ECG_ALTERACIONES[this.alt] : '');
      // Muestra u oculta lo que el caso no trae
      [['fc', 'fc'], ['spo2', 'spo2'], ['fr', 'fr'], ['ta', 'sis'], ['temp', 'temp'], ['pam', 'pam']].forEach(([k, ok]) => {
        const n = this.el.querySelector(`[data-k="${k}"]`);
        if (n) n.classList.toggle('mon-vacio', o[ok] == null && !(k === 'fc' && sinPulso));
      });
      this.el.querySelector('.mon-resp').hidden = o.fr == null;
      this.el.querySelector('.mon-pleth').hidden = o.spo2 == null && !sinPulso;
      this.el.querySelector('.mon-pie').hidden = o.sis == null && o.temp == null;
      // Marca lo que cambió en esta etapa
      const nuevos = new Set(Object.entries(datos).filter(([, d]) => d && d.etapa && d.etapa === this.etapaActual).map(([k]) => k));
      if (nuevos.has('pam')) nuevos.add('ta');
      this.el.querySelectorAll('.mon-num').forEach((n) => n.classList.toggle('cambio', nuevos.has(n.dataset.k) && !prim));
      if (this.reducido) this.dibujarEstatico();
      this.pintarNumeros(true);
    }

    alternarSonido() {
      this.sonido = !this.sonido;
      const b = this.el.querySelector('[data-m="sonido"]');
      b.setAttribute('aria-pressed', String(this.sonido));
      b.classList.toggle('activo', this.sonido);
      b.title = this.sonido ? 'Silenciar el pulso' : 'Activar el sonido del pulso';
      if (this.sonido && !this.audio) {
        try { this.audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { this.audio = null; }
      }
      if (this.audio && this.audio.state === 'suspended') this.audio.resume();
    }

    bip() {
      if (!this.sonido || !this.audio) return;
      // Como en los oxímetros: el tono baja cuando baja la saturación
      const s = this.val.spo2 == null ? 97 : this.val.spo2;
      const fr = 440 + Math.max(0, Math.min(1, (s - 70) / 30)) * 440;
      const a = this.audio;
      const o = a.createOscillator();
      const v = a.createGain();
      o.type = 'sine'; o.frequency.value = fr;
      v.gain.setValueAtTime(0.0001, a.currentTime);
      v.gain.exponentialRampToValueAtTime(0.12, a.currentTime + 0.01);
      v.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + 0.12);
      o.connect(v); v.connect(a.destination);
      o.start(); o.stop(a.currentTime + 0.14);
    }

    pintarNumeros(forzar) {
      const v = this.val;
      const o = this.obj;
      const pon = (k, txt) => { const n = this.el.querySelector(`[data-k="${k}"] [data-v]`); if (n && n.textContent !== txt) n.textContent = txt; };
      const r = (x) => (x == null ? '--' : String(Math.round(x)));
      pon('fc', o.sinPulso ? (this.ritmo === 'asistolia' ? '0' : '---') : r(v.fc));
      pon('spo2', o.sinPulso ? '---' : r(v.spo2));
      pon('fr', r(v.fr));
      pon('ta', v.sis == null ? '--/--' : `${r(v.sis)}/${r(v.dia)}`);
      pon('pam', r(v.pam));
      pon('temp', v.temp == null ? '--' : (Math.round(v.temp * 10) / 10).toFixed(1));
      // Alarmas: las que marcó el autor o las que saltarían en un monitor real
      const d = this.datos || {};
      const al = (k, cond) => { const n = this.el.querySelector(`[data-k="${k}"]`); if (n) n.classList.toggle('alarma', !!cond); return !!cond; };
      const lista = [];
      if (al('fc', o.sinPulso || (o.fc != null && ((d.fc && d.fc.alerta) || fuera.fc(o.fc))))) lista.push(o.sinPulso ? 'SIN PULSO' : (o.fc > 120 ? 'TAQUICARDIA' : 'BRADICARDIA'));
      if (al('spo2', !o.sinPulso && o.spo2 != null && ((d.spo2 && d.spo2.alerta) || fuera.spo2(o.spo2)))) lista.push('SpO₂ BAJA');
      if (al('fr', o.fr != null && ((d.fr && d.fr.alerta) || fuera.fr(o.fr)))) lista.push(o.fr > 24 ? 'TAQUIPNEA' : 'BRADIPNEA');
      const pamMal = o.pam != null && ((d.pam && d.pam.alerta && !d.pam.calculada) || fuera.pam(o.pam));
      if (al('ta', (o.sis != null && ((d.ta && d.ta.alerta) || fuera.ta(o.sis, o.dia))) || pamMal)) lista.push(o.pam != null && o.pam < 65 ? 'HIPOTENSIÓN' : 'PRESIÓN ARTERIAL');
      if (al('temp', o.temp != null && ((d.temp && d.temp.alerta) || fuera.temp(o.temp)))) lista.push(o.temp >= 38.3 ? 'FIEBRE' : 'HIPOTERMIA');
      const a = this.el.querySelector('[data-m="alarma"]');
      const txt = lista.slice(0, 2).join(' · ');
      if (forzar || a.textContent !== txt) {
        a.textContent = txt; a.hidden = !txt;
        this.el.querySelector('[data-m="estado"]').hidden = !!txt;
      }
      this.el.classList.toggle('critico', !!o.sinPulso || (o.pam != null && o.pam < 60) || (o.spo2 != null && o.spo2 < 85));
    }

    // Los valores mostrados se acercan al objetivo en unos 4 segundos
    acercar(dt) {
      const k = 1 - Math.exp(-dt / 1.4);
      let cambia = false;
      Object.keys(this.obj).forEach((c) => {
        const o = this.obj[c];
        if (typeof o !== 'number') return;
        const v = this.val[c];
        if (v == null || Math.abs(o - v) < 0.05) { this.val[c] = o; return; }
        this.val[c] = v + (o - v) * k;
        cambia = true;
      });
      return cambia;
    }

    ajustar() {
      Object.values(this.cv).forEach((cv) => {
        const r = cv.c.getBoundingClientRect();
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = Math.max(10, Math.round(r.width * dpr));
        const h = Math.max(10, Math.round(r.height * dpr));
        if (cv.c.width !== w || cv.c.height !== h) { cv.c.width = w; cv.c.height = h; cv.pos = 0; cv.ult = null; cv.x.clearRect(0, 0, w, h); }
        cv.dpr = dpr;
      });
    }

    // Valores de las curvas en el tiempo t (segundos)
    muestras(t) {
      const fc = this.val.fc || 0;
      // Programa los latidos (en FA los intervalos son irregulares)
      while (this.proxLatido <= t + 0.5) {
        const base = fc > 0 ? 60 / fc : 1e9;
        let rr = base;
        if (this.ritmo === 'fa') rr = base * (0.62 + Math.random() * 0.76);
        else if (this.ritmo === 'sinusal') rr = base * (1 + (Math.random() - 0.5) * 0.03);
        this.latidos.push({ t: this.proxLatido, rr: Math.min(rr, 3), sonado: false });
        this.proxLatido += Math.max(0.25, Math.min(rr, 3));
        if (this.latidos.length > 8) this.latidos.shift();
      }
      let ecg = 0;
      let pleth = 0;
      const sinPulso = this.obj.sinPulso;
      if (this.ritmo === 'fv') {
        ecg = 0.45 * Math.sin(t * 2 * Math.PI * 4.6) * (0.6 + 0.4 * Math.sin(t * 1.3)) + 0.25 * Math.sin(t * 2 * Math.PI * 7.1 + 1);
      } else if (this.ritmo === 'asistolia') {
        ecg = 0.03 * Math.sin(t * 1.7);
      } else {
        if (this.ritmo === 'fa') ecg += 0.045 * Math.sin(t * 2 * Math.PI * 6.3) + 0.03 * Math.sin(t * 2 * Math.PI * 8.9 + 2);
        if (this.ritmo === 'flutter') { const ph = (t * 5) % 1; ecg += 0.12 * (ph < 0.8 ? -ph / 0.8 : (ph - 1) / 0.2 + 0) + 0.06; }
        // Perfusión: la onda de pulso se achica con PAM baja
        const pam = this.val.pam == null ? 80 : this.val.pam;
        const amp = Math.max(0.25, Math.min(1, (pam - 35) / 45));
        this.latidos.forEach((b) => {
          const f = t - b.t + 0.22;
          if (f > -0.05 && f < 1.2) ecg += latido(f, b.rr, this.ritmo, this.alt);
          const p = t - b.t - 0.18;
          if (p > 0 && p < 1.4) {
            const sube = 1 - Math.exp(-p / 0.05);
            const baja = Math.exp(-p / 0.28);
            pleth += amp * (sube * baja * 1.6 + g(p, 0.36, 0.18, 0.04) * baja * 2);
          }
          if (!b.sonado && t >= b.t) { b.sonado = true; if (!sinPulso) this.latir(); }
        });
      }
      if (sinPulso) pleth = 0.01 * Math.sin(t * 2);
      const fr = this.val.fr || 0;
      const resp = fr > 0 ? 0.5 - 0.5 * Math.cos(t * 2 * Math.PI * fr / 60) : 0;
      return { ecg, pleth, resp };
    }

    latir() {
      this.bip();
      const c = this.el.querySelector('.mon-corazon');
      if (c) { c.classList.remove('late'); void c.offsetWidth; c.classList.add('late'); }
    }

    cuadro(ms) {
      requestAnimationFrame(this.cuadro);
      if (!this.el.isConnected || !this.visible || document.hidden || this.reducido) { this.anterior = null; return; }
      const ahora = ms / 1000;
      if (this.anterior == null) { this.anterior = ahora; this.ajustar(); return; }
      let dt = Math.min(0.1, ahora - this.anterior);
      this.anterior = ahora;
      if (this.acercar(dt)) this.pintarNumeros();
      else if (!this.pintado) { this.pintarNumeros(); this.pintado = true; }
      this.ajustar();
      // Barrido: 5 segundos de trazo por ancho de pantalla, como un monitor real
      const pasos = Math.max(1, Math.round(dt * 120));
      const h = dt / pasos;
      for (let i = 0; i < pasos; i++) {
        this.t += h;
        const m = this.muestras(this.t);
        this.trazar('ecg', m.ecg, -0.35, 1.15, h);
        this.trazar('pleth', m.pleth, -0.1, 1.3, h);
        this.trazar('resp', m.resp, -0.15, 1.15, h);
      }
    }

    trazar(k, y, min, max, dt) {
      const cv = this.cv[k];
      if (!cv || cv.c.offsetParent === null) return;
      const { c, x } = cv;
      const w = c.width; const hgt = c.height;
      const vel = w / 5;
      const nuevo = cv.pos + vel * dt;
      const py = hgt - ((y - min) / (max - min)) * hgt;
      // Borra un poco por delante del trazo
      const borra = 10 * (cv.dpr || 1);
      x.clearRect(Math.floor(cv.pos) + 1, 0, Math.ceil(nuevo - cv.pos) + borra, hgt);
      if (nuevo + borra > w) x.clearRect(0, 0, (nuevo + borra) - w, hgt);
      if (cv.ult != null) {
        x.strokeStyle = getComputedStyle(c).color;
        x.lineWidth = 1.6 * (cv.dpr || 1);
        x.lineJoin = 'round';
        x.beginPath(); x.moveTo(cv.pos, cv.ult); x.lineTo(nuevo, py); x.stroke();
      }
      cv.ult = py;
      cv.pos = nuevo;
      if (cv.pos >= w) { cv.pos = 0; cv.ult = null; }
    }

    // Con movimiento reducido: una tira fija de 5 segundos
    dibujarEstatico() {
      requestAnimationFrame(() => {
        this.ajustar();
        const guarda = { t: this.t, prox: this.proxLatido, lat: this.latidos.slice() };
        this.t = 0; this.proxLatido = 0.3; this.latidos = [];
        Object.values(this.cv).forEach((cv) => { cv.pos = 0; cv.ult = null; cv.x.clearRect(0, 0, cv.c.width, cv.c.height); });
        const s = this.sonido; this.sonido = false;
        for (let i = 0; i < 600; i++) {
          this.t += 5 / 600;
          const m = this.muestras(this.t);
          this.trazar('ecg', m.ecg, -0.35, 1.15, 5 / 600 * 0.998);
          this.trazar('pleth', m.pleth, -0.1, 1.3, 5 / 600 * 0.998);
          this.trazar('resp', m.resp, -0.15, 1.15, 5 / 600 * 0.998);
        }
        this.sonido = s;
        Object.assign(this, { t: guarda.t, proxLatido: guarda.prox, latidos: guarda.lat });
      });
    }
  }

  window.CCMonitor = { Monitor, leerVitales, leerECG, RITMOS, ECG_ALTERACIONES };
})();
