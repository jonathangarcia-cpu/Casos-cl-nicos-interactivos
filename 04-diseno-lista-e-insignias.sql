-- =====================================================================
--  Actualización 04 (14 de diciembre de 2026)
--  Nuevo diseño de la página del alumno:
--   - La lista de casos muestra en qué etapa va el alumno y sus insignias.
--   - La ficha guarda los datos del paciente al ingreso, para dibujar la
--     tendencia de los laboratorios y el perfil del paciente.
--  No cambia la calificación ni lo que el alumno ve antes de contestar.
--
--  Copie TODO este archivo, péguelo en Supabase > SQL Editor y pulse Run.
--  No borra ni modifica datos. Se puede ejecutar más de una vez.
-- =====================================================================

create or replace function public.cc_vista(p_contenido jsonb, p_respuestas jsonb default '{}'::jsonb, p_textos jsonb default '{}'::jsonb)
returns jsonb language plpgsql immutable as $$
declare
  v_lista jsonb := public.cc_arr(p_contenido->'etapas');
  v_total int;
  v_etapas jsonb := '[]'::jsonb;
  v_paciente jsonb;
  v_completo boolean := true;
  e jsonb; n bigint; p jsonb; r jsonb;
  v_preg jsonb; v_pend boolean; v_tl jsonb; v_tl_resp text; v_ocultas boolean;
  v_out jsonb;
begin
  p_respuestas := coalesce(p_respuestas, '{}'::jsonb);
  p_textos := coalesce(p_textos, '{}'::jsonb);
  v_total := jsonb_array_length(v_lista);
  if v_total = 0 then v_completo := false; end if;
  v_paciente := public.cc_merge_ficha('{}'::jsonb, p_contenido->'paciente', 0);

  for e, n in select x, o from jsonb_array_elements(v_lista) with ordinality t(x, o) loop
    v_paciente := public.cc_merge_ficha(v_paciente, e->'ficha', n::int);
    v_tl := case when jsonb_typeof(e->'texto_libre') = 'object'
                  and coalesce(e->'texto_libre'->>'tipo', '') in ('hipotesis', 'plan', 'prediccion', 'explicacion')
                 then e->'texto_libre' end;
    v_tl_resp := p_textos->>(e->>'id');
    v_ocultas := v_tl is not null and v_tl_resp is null;
    v_preg := '[]'::jsonb;
    v_pend := v_ocultas;

    if not v_ocultas then
      for p in select x from jsonb_array_elements(public.cc_arr(e->'preguntas')) x loop
        p := public.cc_mezclar(p, p_contenido->>'titulo');
        r := p_respuestas->(p->>'id');
        if r is null then
          v_pend := true;
          v_preg := v_preg || jsonb_build_array(public.cc_sanear(p));
        else
          v_preg := v_preg || jsonb_build_array(p || jsonb_build_object(
            'contestada', true, 'respuesta', r->'respuesta', 'resultado', r->'resultado'));
        end if;
      end loop;
    end if;

    v_out := (e - 'preguntas' - 'texto_libre') || jsonb_build_object(
      'numero', n,
      'preguntas', v_preg,
      'preguntas_ocultas', v_ocultas,
      'n_preguntas', jsonb_array_length(public.cc_arr(e->'preguntas')),
      'texto_libre', case when v_tl is null then null
                          else v_tl || jsonb_build_object('respuesta', v_tl_resp) end);
    v_etapas := v_etapas || jsonb_build_array(v_out);

    if v_pend then v_completo := false; exit; end if;
  end loop;

  v_out := jsonb_build_object(
    'titulo', p_contenido->'titulo', 'materia', p_contenido->'materia',
    'introduccion', p_contenido->'introduccion', 'objetivos', p_contenido->'objetivos',
    'tiempo_min', p_contenido->'tiempo_min',
    'ajustes', coalesce(p_contenido->'ajustes', '{}'::jsonb),
    'paciente', v_paciente, 'paciente_inicial', coalesce(p_contenido->'paciente', '{}'::jsonb),
    'etapas', v_etapas,
    'total_etapas', v_total, 'completo', v_completo);
  if v_completo then
    v_out := v_out || jsonb_build_object(
      'cierre', coalesce(p_contenido->'cierre', '{}'::jsonb),
      'calificacion', public.cc_calificacion(p_contenido, p_respuestas));
  end if;
  return v_out;
end $$;

create or replace function public.cc_insignias(p_intento uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  i public.intentos;
  v_n int; v_dan int; v_conf int; v_desajuste int;
  r jsonb := '[]'::jsonb;
begin
  select * into i from public.intentos where id = p_intento;
  if i.id is null or i.terminado is null then return r; end if;
  select count(*),
         count(*) filter (where coalesce(resultado->>'danina', 'false') = 'true'),
         count(*) filter (where public.cc_num(respuesta->>'confianza') between 1 and 3),
         count(*) filter (where (public.cc_num(respuesta->>'confianza') = 3 and coalesce(public.cc_num(resultado->>'puntaje'), 0) < 1)
                             or (public.cc_num(respuesta->>'confianza') = 1 and coalesce(public.cc_num(resultado->>'puntaje'), 0) >= 1))
    into v_n, v_dan, v_conf, v_desajuste
    from public.respuestas where intento_id = i.id;
  if v_n > 0 and v_dan = 0 then r := r || '["sin_danos"]'::jsonb; end if;
  if v_conf >= 3 and v_desajuste <= v_conf * 0.2 then r := r || '["calibrado"]'::jsonb; end if;
  if coalesce(i.puntaje, 0) >= 90 then r := r || '["excelencia"]'::jsonb; end if;
  if exists (select 1 from public.reflexiones where intento_id = i.id) then r := r || '["reflexion"]'::jsonb; end if;
  return r;
end $$;

create or replace function public.cc_vista_intento(p_intento uuid, p_marcar boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  i public.intentos;
  a public.alumnos;
  s public.asignaciones;
  rf public.reflexiones;
  v jsonb;
begin
  select * into i from public.intentos where id = p_intento;
  if i.id is null then raise exception 'No se encontró ese intento.'; end if;
  select * into a from public.alumnos where id = i.alumno_id;
  select * into s from public.asignaciones where caso_id = i.caso_id and grupo_id = a.grupo_id;

  v := public.cc_vista(i.contenido, public.cc_mapa_respuestas(i.id), public.cc_mapa_textos(i.id));

  v := jsonb_set(v, '{etapas}', coalesce((
    select jsonb_agg(
      jsonb_set(e, '{preguntas}', coalesce((
        select jsonb_agg(case when coalesce((q->>'contestada')::boolean, false)
                              then q || jsonb_build_object('distribucion', public.cc_distribucion(i.caso_id, a.grupo_id, q->>'id'))
                              else q end order by qo)
          from jsonb_array_elements(public.cc_arr(e->'preguntas')) with ordinality tq(q, qo)), '[]'::jsonb))
      order by eo)
      from jsonb_array_elements(v->'etapas') with ordinality te(e, eo)), '[]'::jsonb));

  select * into rf from public.reflexiones where intento_id = i.id;
  v := v || jsonb_build_object(
    'caso_id', i.caso_id, 'intento_id', i.id,
    'iniciado', i.iniciado, 'terminado', i.terminado,
    'abierto', coalesce(s.id is not null and public.cc_abierta(s), false),
    'cierra', s.cierra,
    'insignias', public.cc_insignias(i.id),
    'reflexion', case when rf.intento_id is null then null else jsonb_build_object(
      'contenido', rf.contenido, 'creado', rf.creado,
      'retro', rf.retro, 'retro_fecha', rf.retro_fecha) end);

  if p_marcar and rf.retro is not null and not rf.retro_leida then
    update public.reflexiones set retro_leida = true where intento_id = i.id;
  end if;
  return v;
end $$;

create or replace function public.cc_mis_casos(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  a public.alumnos := public.cc_alumno(p_token);
  g public.grupos;
begin
  select * into g from public.grupos where id = a.grupo_id;
  return jsonb_build_object(
    'alumno', jsonb_build_object('nombre', a.nombre, 'codigo', a.codigo, 'grupo', g.nombre),
    'casos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id,
        'titulo', coalesce(c.contenido->>'titulo', c.titulo),
        'materia', c.contenido->>'materia',
        'icono', c.contenido->>'icono',
        'introduccion', c.contenido->>'introduccion',
        'tiempo_min', c.contenido->'tiempo_min',
        'abre', s.abre, 'cierra', s.cierra,
        'abierto', public.cc_abierta(s),
        'estado', case when i.id is null then 'nuevo' when i.terminado is null then 'en_curso' else 'terminado' end,
        'puntaje', i.puntaje,
        'reflexion', rf.intento_id is not null,
        'retro', rf.retro is not null,
        'retro_leida', coalesce(rf.retro_leida, false),
        'total_etapas', jsonb_array_length(public.cc_arr(coalesce(i.contenido, c.contenido)->'etapas')),
        'etapa', case when i.id is not null and i.terminado is null
                      then jsonb_array_length(public.cc_vista(i.contenido, public.cc_mapa_respuestas(i.id), public.cc_mapa_textos(i.id))->'etapas') end,
        'insignias', case when i.terminado is not null then public.cc_insignias(i.id) else '[]'::jsonb end)
        order by s.abre nulls first, c.titulo)
      from public.asignaciones s
      join public.casos c on c.id = s.caso_id
      left join public.intentos i on i.caso_id = c.id and i.alumno_id = a.id
      left join public.reflexiones rf on rf.intento_id = i.id
      where s.grupo_id = a.grupo_id), '[]'::jsonb));
end $$;

-- La función de insignias es interna: nadie la llama desde fuera
revoke all on function public.cc_insignias(uuid) from public, anon, authenticated;
