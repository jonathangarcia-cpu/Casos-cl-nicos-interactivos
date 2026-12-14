/* Casos Clínicos Interactivos · íconos, insignias y paciente ilustrado (sin datos del servidor) */
(function () {
  'use strict';

  // Íconos de línea, 24 × 24
  const P = {
    corazon: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/><path d="M5.5 12h3l1.6-2.6 2.2 5 1.6-2.4h4.6"/>',
    pulmon: '<path d="M12 3v7m0 0-2.2 2.2M12 10l2.2 2.2"/><path d="M9.8 8.6C8.4 6.8 5.9 7 5 10c-.9 3-1 6.6 0 8.6.9 1.6 3.6 1.2 4.8-.8V8.6z"/><path d="M14.2 8.6c1.4-1.8 3.9-1.6 4.8 1.4.9 3 1 6.6 0 8.6-.9 1.6-3.6 1.2-4.8-.8V8.6z"/>',
    rinon: '<path d="M8.6 4.5C5.6 4.5 4 8 4 12s1.6 7.5 4.6 7.5c2.6 0 3.5-2 2.5-4.2-.7-1.6-.7-5 0-6.6 1-2.2.1-4.2-2.5-4.2z"/><path d="M15.4 4.5c3 0 4.6 3.5 4.6 7.5s-1.6 7.5-4.6 7.5c-2.6 0-3.5-2-2.5-4.2.7-1.6.7-5 0-6.6-1-2.2-.1-4.2 2.5-4.2z"/>',
    cerebro: '<path d="M12 5.2a3 3 0 0 0-5.6 1.3A3 3 0 0 0 4 10a3 3 0 0 0 1.2 4.4A3.2 3.2 0 0 0 9 19a3 3 0 0 0 3-.6"/><path d="M12 5.2a3 3 0 0 1 5.6 1.3A3 3 0 0 1 20 10a3 3 0 0 1-1.2 4.4A3.2 3.2 0 0 1 15 19a3 3 0 0 1-3-.6"/><path d="M12 5.2v13.2M8.5 10.5c1 .4 2 .2 2.6-.6M15.5 10.5c-1 .4-2 .2-2.6-.6"/>',
    microbio: '<circle cx="12" cy="12" r="5"/><path d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/><circle cx="10.4" cy="11" r=".9"/><circle cx="13.6" cy="13.4" r=".9"/>',
    gota: '<path d="M12 3C9 7.5 6 10.6 6 14.2a6 6 0 0 0 12 0C18 10.6 15 7.5 12 3z"/><path d="M9.4 14.6a2.7 2.7 0 0 0 2.6 2.6"/>',
    higado: '<path d="M4 9.5C4 7.3 6 6 9.2 6H18c2.3 0 3.2 1.4 2.2 3.4-1.6 3.1-5.2 6.8-9.4 7.8C6.8 18.2 4 14.4 4 9.5z"/><path d="M13 6.5c-.6 2.6-.2 5.6 1.2 8.3"/>',
    estetoscopio: '<path d="M6 3.5V8a4 4 0 0 0 8 0V3.5"/><path d="M10 12v2.5a5 5 0 0 0 10 0V13"/><circle cx="20" cy="11" r="2"/>',
    ambulancia: '<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.6"/><circle cx="17" cy="17.5" r="1.6"/><path d="M8.5 9.3v4.4M6.3 11.5h4.4"/>',
    dialogo: '<path d="M4 5h16v10H9.5L5 19v-4H4z"/><path d="M8 9h8M8 12h5"/>',
    matraz: '<path d="M9 3h6M10 3v6l-5.2 9a2 2 0 0 0 1.7 3h11a2 2 0 0 0 1.7-3L14 9V3"/><path d="M7.4 15h9.2"/>',
    lupa: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.6-4.6M8.5 11h5M11 8.5v5"/>',
    pastilla: '<rect x="3" y="8.5" width="18" height="7" rx="3.5" transform="rotate(-45 12 12)"/><path d="m9.5 9.5 5 5"/>',
    grafica: '<path d="M3 20h18M4 16l4.5-5 4 3 6.5-8"/><path d="M15 6h4v4"/>',
    casa: '<path d="m3 11 9-7 9 7"/><path d="M5.5 9.5V20h13V9.5M10 20v-5h4v5"/>',
    reloj: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    escudo: '<path d="M12 3 19 6v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6z"/><path d="m9 12 2 2 4-4"/>',
    diana: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
    estrella: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.5 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
    pluma: '<path d="M19.5 4.5C13 4.5 8 9.5 7.5 16.5"/><path d="M19.5 4.5c-.5 7-5 11.5-12 12L5 20"/><path d="M10 13.5h4.5"/>',
    gema: '<path d="M6.5 4h11L21 9l-9 11L3 9z"/><path d="M3 9h18M9.5 4 12 9l2.5-5M12 9v11"/>',
    bien: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    regular: '<path d="M5 12h14"/>',
    mal: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    peligro: '<path d="M12 3.5 21.5 20h-19z"/><path d="M12 10v4.5M12 17.3v.2"/>',
    sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2m0 15v2M2.5 12h2m15 0h2M5.3 5.3l1.4 1.4m10.6 10.6 1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    luna: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
    imagen: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="m21 16-5-5-9 8"/>',
    cerrar: '<path d="M6 6l12 12M18 6 6 18"/>',
    candado: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'
  };
  const icono = (n, clase = '') => `<svg class="ico ${clase}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || P.estetoscopio}</svg>`;

  const ICONO_ETAPA = {
    presentacion: 'ambulancia', historia: 'dialogo', exploracion: 'estetoscopio', estudios: 'matraz',
    diagnostico: 'lupa', terapeutica: 'pastilla', evolucion: 'grafica', desenlace: 'casa'
  };

  // Ícono y color de la tarjeta de un caso: el que elija el docente o uno deducido del título
  const ICONOS_CASO = {
    corazon: { nombre: 'Corazón', tono: 'rojo' }, pulmon: { nombre: 'Pulmón', tono: 'azul' },
    rinon: { nombre: 'Riñón', tono: 'morado' }, cerebro: { nombre: 'Sistema nervioso', tono: 'ambar' },
    microbio: { nombre: 'Infección', tono: 'verde' }, gota: { nombre: 'Metabolismo y endocrino', tono: 'cian' },
    higado: { nombre: 'Hígado y digestivo', tono: 'cafe' }, estetoscopio: { nombre: 'General', tono: 'azul' }
  };
  const REGLAS = [
    ['corazon', /coraz|cardi|infarto|corona|arritm|fibrilaci|hipertens/],
    ['pulmon', /pulm|neumon|asma|epoc|respir|bronq|tromboembol/],
    ['rinon', /ri[nñ]on|renal|nefr|potas|erc\b|electrolit|sodio|acido|ácido/],
    ['cerebro', /neuro|cerebr|miasten|ictus|convuls|epileps|parkinson|demencia|delirio/],
    ['microbio', /sepsis|infecc|bacter|viral|vih|tuberc|fiebre/],
    ['gota', /diabet|gluc|tiroid|endocr|suprarren|cetoacid|insulin/],
    ['higado', /h[ií]gado|hepat|cirrosis|pancrea|digest|intestin|g[aá]str/]
  ];
  function iconoCaso(c) {
    if (c && ICONOS_CASO[c.icono]) return c.icono;
    // Primero decide el título; la introducción solo si el título no dice nada
    for (const t of [(c && c.titulo) || '', (c && c.introduccion) || '']) {
      const r = REGLAS.find(([, re]) => re.test(t.toLowerCase()));
      if (r) return r[0];
    }
    return 'estetoscopio';
  }

  const INSIGNIAS = {
    sin_danos: { nombre: 'Primero no dañar', desc: 'Terminaste sin ninguna decisión dañina.', icono: 'escudo' },
    calibrado: { nombre: 'Bien calibrado', desc: 'Tu seguridad coincidió con tus aciertos.', icono: 'diana' },
    excelencia: { nombre: 'Excelencia clínica', desc: 'Obtuviste 90 o más de 100.', icono: 'estrella' },
    reflexion: { nombre: 'Pensamiento reflexivo', desc: 'Enviaste tu reflexión del caso.', icono: 'pluma' }
  };
  const htmlInsignia = (k, ganada, n) => {
    const d = INSIGNIAS[k];
    return `<div class="insignia${ganada ? ' ganada' : ''}" title="${d.desc}"><span class="insignia-sello">${icono(d.icono)}${n > 1 ? `<b>×${n}</b>` : ''}</span><span class="insignia-texto"><strong>${d.nombre}</strong><small>${ganada ? d.desc : (k === 'reflexion' ? 'Envía tu reflexión para ganarla.' : d.desc)}</small></span></div>`;
  };

  // ---------- Paciente ilustrado ----------
  // perfil: { sexo: 'h' | 'm', edad }, estado: 'estable' | 'delicado' | 'grave' | 'critico'
  function leerPerfil(inicial, descripcion) {
    const i = inicial || {};
    const txt = String(i.descripcion || descripcion || '').toLowerCase();
    let sexo = /^m/i.test(i.sexo || '') ? 'm' : (/^h/i.test(i.sexo || '') ? 'h' : '');
    if (!sexo) {
      if (/\b(mujer|femenin|paciente femenina|se[ñn]ora|ella)\b/.test(txt)) sexo = 'm';
      else if (/\b(hombre|var[oó]n|masculin|se[ñn]or)\b/.test(txt)) sexo = 'h';
    }
    let edad = Number(i.edad);
    if (!Number.isFinite(edad) || edad <= 0) { const m = txt.match(/(\d{1,3})\s*a[ñn]os/); edad = m ? Number(m[1]) : NaN; }
    if (!sexo) return null;
    const nombre = String(i.nombre || '').trim();
    const resumen = `${sexo === 'm' ? 'Mujer' : 'Hombre'}${Number.isFinite(edad) ? `, ${edad} años` : ''}`;
    return { sexo, edad: Number.isFinite(edad) ? edad : 45, nombre, resumen };
  }

  const ESTADOS = { estable: 'Estable', delicado: 'Delicado', grave: 'Grave', critico: 'Crítico' };
  function estadoClinico(mon) {
    if (!mon) return 'estable';
    const d = mon.datos || {};
    const v = (k) => (d[k] && Number.isFinite(d[k].v) ? d[k].v : null);
    if (mon.ecg && ['fv', 'asistolia', 'tv'].includes(mon.ecg.ritmo)) return 'critico';
    const fc = v('fc'), sp = v('spo2'), fr = v('fr'), pam = v('pam'), t = v('temp');
    const sis = d.ta ? d.ta.sis : null;
    const grave = (sp != null && sp < 88) || (pam != null && pam < 65) || (sis != null && sis < 90) ||
      (fc != null && (fc > 130 || fc < 40)) || (fr != null && fr >= 30);
    if (grave) return 'grave';
    const alerta = Object.values(d).some((x) => x && x.alerta) ||
      (sp != null && sp < 92) || (pam != null && pam < 65) || (fc != null && (fc > 110 || fc < 50)) ||
      (fr != null && fr > 22) || (t != null && t >= 38.3);
    return alerta ? 'delicado' : 'estable';
  }

  function avatar(perfil, estado, extras = {}) {
    if (!perfil) return '';
    const mujer = perfil.sexo === 'm';
    const mayor = perfil.edad >= 60;
    const piel = { estable: '#d9a27e', delicado: '#d8ab8b', grave: '#dcbca6', critico: '#c8b8ad' }[estado] || '#d9a27e';
    const sombra = { estable: '#c48a66', delicado: '#c39375', grave: '#c7a48e', critico: '#b3a397' }[estado] || '#c48a66';
    const pelo = mayor ? (perfil.edad >= 75 ? '#d9d6d0' : '#a9a49c') : (mujer ? '#3a2419' : '#2e2119');
    let atras = '', frente = '';
    if (mujer) {
      atras = `<path d="M27 50c-3-21 8-32 23-32s26 11 23 32l1 17c-6 4-13 4-17 0V44H43v23c-4 4-11 4-17 0z" fill="${pelo}"/>`;
      frente = `<path d="M31 41c2-12 10-18 19-18s17 6 19 18c-5-6-11-8-17-8-2 3-5 5-9 6-5 0-9 1-12 2z" fill="${pelo}"/>`;
    } else if (perfil.edad >= 70) {
      frente = `<path d="M31 47c-1-7 1-12 4-14l1 13zM69 47c1-7-1-12-4-14l-1 13z" fill="${pelo}"/>`;
    } else {
      frente = `<path d="M31 43c-1-15 8-22 19-22s20 7 19 22c-3-7-9-10-19-10s-16 3-19 10z" fill="${pelo}"/>`;
    }
    const ojos = {
      estable: '<circle cx="42.5" cy="46" r="2.3" fill="#2a1f1a"/><circle cx="57.5" cy="46" r="2.3" fill="#2a1f1a"/>',
      delicado: '<path d="M39.5 46.5q3 1.8 6 0M54.5 46.5q3 1.8 6 0" stroke="#2a1f1a" stroke-width="1.8" fill="none" stroke-linecap="round"/>',
      grave: '<path d="M39.5 47q3-1.6 6 0M54.5 47q3-1.6 6 0" stroke="#2a1f1a" stroke-width="1.8" fill="none" stroke-linecap="round"/>'
    };
    const cejas = estado === 'estable'
      ? '<path d="M38.5 40.5h8M53.5 40.5h8" stroke="#3b2a20" stroke-width="1.6" stroke-linecap="round"/>'
      : '<path d="M38.5 41l8-2.2M53.5 38.8l8 2.2" stroke="#3b2a20" stroke-width="1.6" stroke-linecap="round"/>';
    const boca = {
      estable: '<path d="M44.5 56q5.5 4 11 0" stroke="#8a4a3c" stroke-width="1.8" fill="none" stroke-linecap="round"/>',
      delicado: '<path d="M45 57.5q5 -1.6 10 0" stroke="#8a4a3c" stroke-width="1.8" fill="none" stroke-linecap="round"/>',
      grave: '<ellipse cx="50" cy="57.5" rx="3" ry="2.6" fill="#6d3a31"/>'
    };
    const e = estado === 'critico' ? 'grave' : estado;
    const sudor = (estado === 'grave' || estado === 'critico' || extras.fiebre)
      ? '<path d="M68 31c-2 3-3 4.6-3 6a3 3 0 0 0 6 0c0-1.4-1-3-3-6z" fill="#8fd3ff" stroke="#5aaed8" stroke-width=".8"/>' : '';
    const canula = extras.oxigeno
      ? '<path d="M31 50q4 7 15 2.5M69 50q-4 7-15 2.5" stroke="#9fd6e8" stroke-width="1.6" fill="none"/><path d="M46.5 52.6h7" stroke="#9fd6e8" stroke-width="2.2" stroke-linecap="round"/>' : '';
    const mejillas = estado === 'estable' ? '<circle cx="38" cy="52" r="3.2" fill="#e8907a" opacity=".35"/><circle cx="62" cy="52" r="3.2" fill="#e8907a" opacity=".35"/>' : '';
    const lentes = mayor && !mujer && perfil.edad >= 65
      ? '<g stroke="#4a4a4a" stroke-width="1.3" fill="none"><rect x="37" y="42" width="11" height="8" rx="3"/><rect x="52" y="42" width="11" height="8" rx="3"/><path d="M48 45.5h4"/></g>' : '';
    return `<svg class="avatar avatar-${estado}" viewBox="0 0 100 100" role="img" aria-label="${perfil.resumen}, ${ESTADOS[estado] || ''}">
      <circle cx="50" cy="50" r="50" class="avatar-fondo"/>
      <g clip-path="circle(50px at 50px 50px)">
      ${atras}
      <path d="M10 104c2-21 19-30 40-30s38 9 40 30z" fill="#cfe3ee"/><path d="M41 74.5l9 9 9-9" stroke="#97b8c9" stroke-width="2" fill="none"/>
      <circle cx="30" cy="90" r="1.3" fill="#97b8c9"/><circle cx="70" cy="92" r="1.3" fill="#97b8c9"/><circle cx="24" cy="98" r="1.3" fill="#97b8c9"/><circle cx="76" cy="99" r="1.3" fill="#97b8c9"/>
      <rect x="42" y="58" width="16" height="17" rx="6" fill="${sombra}"/>
      <ellipse cx="31" cy="48" rx="3.6" ry="5.6" fill="${sombra}"/><ellipse cx="69" cy="48" rx="3.6" ry="5.6" fill="${sombra}"/>
      <ellipse cx="50" cy="45" rx="19" ry="22" fill="${piel}"/>
      ${frente}${mejillas}${cejas}${ojos[e]}${lentes}
      <path d="M50 47.5v5.5l-2 1" stroke="${sombra}" stroke-width="1.6" fill="none" stroke-linecap="round"/>
      ${boca[e]}${canula}${sudor}</g></svg>`;
  }

  window.CCIlus = { icono, ICONO_ETAPA, ICONOS_CASO, iconoCaso, INSIGNIAS, htmlInsignia, leerPerfil, estadoClinico, ESTADOS, avatar };
})();
