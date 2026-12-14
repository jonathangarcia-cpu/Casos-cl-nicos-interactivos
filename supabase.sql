-- =====================================================================
--  Casos Clínicos Interactivos
--  Academia de Fisiopatología · CUCS · Universidad de Guadalajara
--
--  Cómo usar este archivo:
--  1. Baje hasta la ÚLTIMA sección y cambie el correo por el suyo.
--  2. Copie TODO el archivo, péguelo en Supabase > SQL Editor y pulse Run.
--  Se puede volver a ejecutar sin perder datos.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- 1. Tablas
-- ---------------------------------------------------------------------
create table if not exists public.docentes (
  email   text primary key,
  nombre  text,
  creado  timestamptz not null default now()
);

create table if not exists public.casos (
  id          uuid primary key default gen_random_uuid(),
  titulo      text not null default 'Caso sin título',
  materia     text,
  contenido   jsonb not null default '{}'::jsonb,
  creado      timestamptz not null default now(),
  actualizado timestamptz not null default now()
);

create table if not exists public.grupos (
  id      uuid primary key default gen_random_uuid(),
  nombre  text not null,
  clave   text not null unique,
  activo  boolean not null default true,
  creado  timestamptz not null default now()
);

create table if not exists public.asignaciones (
  id        uuid primary key default gen_random_uuid(),
  caso_id   uuid not null references public.casos(id) on delete cascade,
  grupo_id  uuid not null references public.grupos(id) on delete cascade,
  abre      timestamptz,
  cierra    timestamptz,
  creado    timestamptz not null default now(),
  unique (caso_id, grupo_id)
);

create table if not exists public.alumnos (
  id        uuid primary key default gen_random_uuid(),
  grupo_id  uuid not null references public.grupos(id) on delete cascade,
  codigo    text not null,
  nombre    text not null,
  pin_hash  text,
  token     uuid not null unique default gen_random_uuid(),
  fallidos  int not null default 0,
  creado    timestamptz not null default now(),
  unique (grupo_id, codigo)
);

-- Cada intento guarda una copia del caso tal como estaba al empezar,
-- así las correcciones posteriores no afectan a quien ya inició.
create table if not exists public.intentos (
  id         uuid primary key default gen_random_uuid(),
  alumno_id  uuid not null references public.alumnos(id) on delete cascade,
  caso_id    uuid not null references public.casos(id) on delete cascade,
  contenido  jsonb not null,
  puntaje    numeric,
  iniciado   timestamptz not null default now(),
  terminado  timestamptz,
  unique (alumno_id, caso_id)
);

create table if not exists public.respuestas (
  id           uuid primary key default gen_random_uuid(),
  intento_id   uuid not null references public.intentos(id) on delete cascade,
  pregunta_id  text not null,
  respuesta    jsonb not null,
  resultado    jsonb not null,
  creado       timestamptz not null default now(),
  unique (intento_id, pregunta_id)
);

create table if not exists public.textos_libres (
  intento_id  uuid not null references public.intentos(id) on delete cascade,
  etapa_id    text not null,
  texto       text not null,
  creado      timestamptz not null default now(),
  primary key (intento_id, etapa_id)
);

create table if not exists public.reflexiones (
  intento_id   uuid primary key references public.intentos(id) on delete cascade,
  contenido    jsonb not null,
  creado       timestamptz not null default now(),
  retro        text,
  retro_fecha  timestamptz,
  retro_leida  boolean not null default false
);

create index if not exists intentos_caso_idx on public.intentos (caso_id);
create index if not exists respuestas_pregunta_idx on public.respuestas (pregunta_id);
create index if not exists alumnos_grupo_idx on public.alumnos (grupo_id);

-- Título y materia se toman del contenido al guardar
create or replace function public.cc_casos_sync() returns trigger
language plpgsql as $$
begin
  new.titulo := coalesce(nullif(btrim(new.contenido->>'titulo'), ''), new.titulo, 'Caso sin título');
  new.materia := nullif(btrim(coalesce(new.contenido->>'materia', '')), '');
  new.actualizado := now();
  return new;
end $$;

drop trigger if exists casos_sync on public.casos;
create trigger casos_sync before insert or update on public.casos
  for each row execute function public.cc_casos_sync();

-- ---------------------------------------------------------------------
-- 2. Quién es docente
-- ---------------------------------------------------------------------
create or replace function public.es_docente() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.docentes d
    where lower(d.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- ---------------------------------------------------------------------
-- 3. Funciones puras: armar la vista del caso y calificar
--    (una sola fuente de verdad para alumnos y vista previa)
-- ---------------------------------------------------------------------
create or replace function public.cc_num(p text) returns numeric
language plpgsql immutable as $$
begin
  if p is null or btrim(p) = '' then return null; end if;
  return replace(btrim(p), ',', '.')::numeric;
exception when others then
  return null;
end $$;

create or replace function public.cc_arr(p jsonb) returns jsonb
language sql immutable as $$
  select case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end;
$$;

create or replace function public.cc_norm_codigo(p text) returns text
language sql immutable as $$
  select case
    when translate(upper(regexp_replace(coalesce(p, ''), '[\s\.\-]', '', 'g')), 'O', '0') ~ '^[0-9]+$'
      then translate(upper(regexp_replace(coalesce(p, ''), '[\s\.\-]', '', 'g')), 'O', '0')
    else upper(regexp_replace(coalesce(p, ''), '[\s\.\-]', '', 'g'))
  end;
$$;

-- Actualiza una lista de signos o laboratorios por nombre, marcando la etapa
create or replace function public.cc_merge_lista(p_base jsonb, p_upd jsonb, p_etapa int)
returns jsonb language plpgsql immutable as $$
declare
  res jsonb := public.cc_arr(p_base);
  it jsonb;
  idx int;
  encontrado boolean;
begin
  for it in select x from jsonb_array_elements(public.cc_arr(p_upd)) x loop
    if coalesce(btrim(it->>'nombre'), '') = '' then continue; end if;
    encontrado := false;
    for idx in 0 .. jsonb_array_length(res) - 1 loop
      if lower(btrim(res->idx->>'nombre')) = lower(btrim(it->>'nombre')) then
        res := jsonb_set(res, array[idx::text], it || jsonb_build_object('etapa', p_etapa));
        encontrado := true;
        exit;
      end if;
    end loop;
    if not encontrado then
      res := res || jsonb_build_array(it || jsonb_build_object('etapa', p_etapa));
    end if;
  end loop;
  return res;
end $$;

create or replace function public.cc_merge_ficha(p_base jsonb, p_upd jsonb, p_etapa int)
returns jsonb language plpgsql immutable as $$
declare
  r jsonb := coalesce(p_base, '{}'::jsonb);
begin
  if p_upd is null or jsonb_typeof(p_upd) <> 'object' then return r; end if;
  if coalesce(btrim(p_upd->>'descripcion'), '') <> '' then
    r := r || jsonb_build_object('descripcion', p_upd->'descripcion');
  end if;
  if jsonb_typeof(p_upd->'vitales') = 'array' then
    r := r || jsonb_build_object('vitales', public.cc_merge_lista(r->'vitales', p_upd->'vitales', p_etapa));
  end if;
  if jsonb_typeof(p_upd->'labs') = 'array' then
    r := r || jsonb_build_object('labs', public.cc_merge_lista(r->'labs', p_upd->'labs', p_etapa));
  end if;
  if jsonb_typeof(p_upd->'medicamentos') = 'array' then
    r := r || jsonb_build_object('medicamentos', p_upd->'medicamentos', 'medicamentos_etapa', p_etapa);
  end if;
  return r;
end $$;

-- Quita de una pregunta todo lo que revelaría la respuesta
-- Mezcla el orden de las opciones (única, monitoreo, indicaciones, estudios) para que la
-- respuesta correcta no quede siempre en la misma posición. El orden es fijo para
-- cada caso y pregunta: es el mismo antes y después de contestar, en la vista
-- previa y en las estadísticas del docente.
create or replace function public.cc_mezclar(p jsonb, p_sal text default '') returns jsonb
language sql immutable as $$
  select case
    when coalesce(nullif(p->>'tipo', ''), 'unica') in ('unica', 'monitoreo', 'indicaciones', 'estudios')
         and jsonb_typeof(p->'opciones') = 'array' and jsonb_array_length(p->'opciones') > 1
    then jsonb_set(p, '{opciones}', (
      select jsonb_agg(o order by md5(coalesce(p_sal, '') || '|' || coalesce(p->>'id', '') || '|' || coalesce(o->>'id', '')), n)
        from jsonb_array_elements(p->'opciones') with ordinality t(o, n)))
    else p
  end
$$;

create or replace function public.cc_sanear(p jsonb) returns jsonb
language plpgsql immutable as $$
declare
  v_tipo text := coalesce(nullif(p->>'tipo', ''), 'unica');
  r jsonb;
  v_mez jsonb;
  v_ids_mez jsonb;
  v_ids_orig jsonb;
begin
  r := jsonb_build_object(
    'id', p->'id', 'tipo', v_tipo, 'dominio', p->'dominio',
    'enunciado', p->'enunciado', 'puntos', coalesce(p->'puntos', '1'::jsonb),
    'contestada', false);

  if v_tipo in ('unica', 'monitoreo', 'indicaciones', 'estudios') then
    r := r || jsonb_build_object('opciones', coalesce((
      select jsonb_agg(jsonb_build_object('id', o->'id', 'texto', o->'texto') order by n)
      from jsonb_array_elements(public.cc_arr(p->'opciones')) with ordinality t(o, n)), '[]'::jsonb));

  elsif v_tipo = 'priorizacion' then
    select jsonb_agg(jsonb_build_object('id', e->'id', 'texto', e->'texto')
                     order by md5(coalesce(p->>'id', '') || coalesce(e->>'id', ''))),
           jsonb_agg(e->'id' order by md5(coalesce(p->>'id', '') || coalesce(e->>'id', '')))
      into v_mez, v_ids_mez
      from jsonb_array_elements(public.cc_arr(p->'elementos')) e;
    select jsonb_agg(e->'id' order by n) into v_ids_orig
      from jsonb_array_elements(public.cc_arr(p->'elementos')) with ordinality t(e, n);
    -- Si al mezclar quedó en el orden correcto, se invierte
    if v_ids_mez is not null and v_ids_mez = v_ids_orig then
      select jsonb_agg(x order by n desc) into v_mez
        from jsonb_array_elements(v_mez) with ordinality t(x, n);
    end if;
    r := r || jsonb_build_object('elementos', coalesce(v_mez, '[]'::jsonb));

  elsif v_tipo = 'dosis' then
    r := r || jsonb_build_object('unidad', p->'dosis'->'unidad');
  end if;
  return r;
end $$;

-- Califica una respuesta. Devuelve {puntaje 0-1, danina, ...detalle}
create or replace function public.cc_calificar(p_pregunta jsonb, p_respuesta jsonb)
returns jsonb language plpgsql immutable as $$
declare
  v_tipo text := coalesce(nullif(p_pregunta->>'tipo', ''), 'unica');
  v_op jsonb;
  v_valor text;
  v_credito numeric := coalesce(public.cc_num(p_pregunta->>'credito_aceptable'), 0.5);
  v_pen numeric := coalesce(public.cc_num(p_pregunta->>'penalizacion_innecesaria'), 0.25);
  v_marcadas jsonb;
  v_ind int; v_ok int; v_dan int; v_inn int;
  v_orden jsonb; v_correcto jsonb; v_n int; v_bien int := 0; i int;
  v_x numeric; v_c numeric; v_tol numeric; v_min numeric; v_max numeric;
  v_danina boolean;
begin
  p_respuesta := coalesce(p_respuesta, '{}'::jsonb);

  if v_tipo in ('unica', 'monitoreo') then
    select o into v_op from jsonb_array_elements(public.cc_arr(p_pregunta->'opciones')) o
     where o->>'id' = p_respuesta->>'opcion' limit 1;
    if v_op is null then raise exception 'Elige una opción antes de responder.'; end if;
    v_valor := coalesce(nullif(v_op->>'valor', ''), 'suboptima');
    return jsonb_build_object(
      'puntaje', case v_valor when 'optima' then 1 when 'aceptable' then least(1, greatest(0, v_credito)) else 0 end,
      'danina', v_valor = 'danina',
      'valor', v_valor);

  elsif v_tipo in ('indicaciones', 'estudios') then
    v_marcadas := public.cc_arr(p_respuesta->'opciones');
    if jsonb_array_length(v_marcadas) = 0 then
      raise exception 'Marca al menos una opción antes de responder.';
    end if;
    select count(*) filter (where o->>'valor' = 'indicada'),
           count(*) filter (where o->>'valor' = 'indicada' and v_marcadas ? (o->>'id')),
           count(*) filter (where o->>'valor' = 'danina' and v_marcadas ? (o->>'id')),
           count(*) filter (where coalesce(o->>'valor', 'innecesaria') = 'innecesaria' and v_marcadas ? (o->>'id'))
      into v_ind, v_ok, v_dan, v_inn
      from jsonb_array_elements(public.cc_arr(p_pregunta->'opciones')) o;
    return jsonb_build_object(
      'puntaje', round(greatest(0, least(1, (v_ok - v_dan - v_pen * v_inn) / greatest(v_ind, 1)::numeric)), 3),
      'danina', v_dan > 0,
      'indicadas', v_ind, 'aciertos', v_ok, 'daninas', v_dan, 'innecesarias', v_inn);

  elsif v_tipo = 'priorizacion' then
    v_orden := public.cc_arr(p_respuesta->'orden');
    select coalesce(jsonb_agg(e->>'id' order by n), '[]'::jsonb) into v_correcto
      from jsonb_array_elements(public.cc_arr(p_pregunta->'elementos')) with ordinality t(e, n);
    v_n := jsonb_array_length(v_correcto);
    if jsonb_array_length(v_orden) <> v_n or v_n = 0
       or (select count(distinct x) from jsonb_array_elements_text(v_orden) x
            where v_correcto ? x) <> v_n then
      raise exception 'Ordena todos los elementos antes de responder.';
    end if;
    for i in 0 .. v_n - 1 loop
      if v_orden->>i = v_correcto->>i then v_bien := v_bien + 1; end if;
    end loop;
    return jsonb_build_object(
      'puntaje', round(v_bien::numeric / v_n, 3), 'danina', false,
      'en_su_lugar', v_bien, 'total', v_n);

  elsif v_tipo = 'dosis' then
    v_x := public.cc_num(p_respuesta->>'valor');
    if v_x is null then raise exception 'Escribe un número antes de responder.'; end if;
    v_c := public.cc_num(p_pregunta->'dosis'->>'correcta');
    v_tol := coalesce(public.cc_num(p_pregunta->'dosis'->>'tolerancia'), 0);
    v_min := public.cc_num(p_pregunta->'dosis'->>'danino_menor');
    v_max := public.cc_num(p_pregunta->'dosis'->>'danino_mayor');
    v_danina := (v_min is not null and v_x < v_min) or (v_max is not null and v_x > v_max);
    return jsonb_build_object(
      'puntaje', case when v_c is not null and abs(v_x - v_c) <= v_tol then 1 else 0 end,
      'danina', v_danina, 'valor', v_x);
  end if;

  raise exception 'Tipo de pregunta desconocido: %', v_tipo;
end $$;

-- Puntaje global y por dominio a partir de las respuestas
create or replace function public.cc_calificacion(p_contenido jsonb, p_respuestas jsonb)
returns jsonb language sql immutable as $$
  with q as (
    select coalesce(nullif(p->>'dominio', ''), 'diagnostico') as dom,
           coalesce(public.cc_num(p->>'puntos'), 1) as pts,
           coalesce(p_respuestas, '{}'::jsonb) -> (p->>'id') as r
    from jsonb_array_elements(public.cc_arr(p_contenido->'etapas')) e,
         jsonb_array_elements(public.cc_arr(e->'preguntas')) p
  ), d as (
    select dom, sum(pts) as maximo,
           sum(coalesce((r->'resultado'->>'puntaje')::numeric, 0) * pts) as obtenido
    from q group by dom
  )
  select jsonb_build_object(
    'puntaje', (select case when sum(pts) > 0
                  then round(100 * sum(coalesce((r->'resultado'->>'puntaje')::numeric, 0) * pts) / sum(pts), 1)
                  else 0 end from q),
    'contestadas', (select count(*) from q where r is not null),
    'total', (select count(*) from q),
    'daninas', (select count(*) from q where coalesce((r->'resultado'->>'danina')::boolean, false)),
    'por_dominio', coalesce((select jsonb_object_agg(dom, jsonb_build_object(
        'obtenido', round(obtenido, 2), 'maximo', maximo,
        'porcentaje', case when maximo > 0 then round(100 * obtenido / maximo, 1) else 0 end))
      from d), '{}'::jsonb));
$$;

-- Arma lo que el alumno puede ver: etapas hasta la primera pendiente,
-- preguntas sin clave si no se han contestado, ficha del paciente acumulada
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

-- ---------------------------------------------------------------------
-- 4. Funciones internas para alumnos
-- ---------------------------------------------------------------------
create or replace function public.cc_abierta(s public.asignaciones) returns boolean
language sql stable as $$
  select (s.abre is null or s.abre <= now()) and (s.cierra is null or s.cierra > now());
$$;

create or replace function public.cc_alumno(p_token uuid) returns public.alumnos
language plpgsql stable security definer set search_path = public as $$
declare a public.alumnos;
begin
  select * into a from public.alumnos where token = p_token;
  if a.id is null then
    raise exception 'Tu sesión ya no es válida. Vuelve a entrar con tu código y tu PIN.';
  end if;
  return a;
end $$;

create or replace function public.cc_buscar_pregunta(p_contenido jsonb, p_id text) returns jsonb
language sql immutable as $$
  select p from jsonb_array_elements(public.cc_arr(p_contenido->'etapas')) e,
                jsonb_array_elements(public.cc_arr(e->'preguntas')) p
   where p->>'id' = p_id limit 1;
$$;

create or replace function public.cc_mapa_respuestas(p_intento uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(pregunta_id, jsonb_build_object('respuesta', respuesta, 'resultado', resultado)), '{}'::jsonb)
    from public.respuestas where intento_id = p_intento;
$$;

create or replace function public.cc_mapa_textos(p_intento uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(etapa_id, texto), '{}'::jsonb)
    from public.textos_libres where intento_id = p_intento;
$$;

-- Cuántos del grupo eligieron cada opción (p_grupo nulo = todos los grupos)
create or replace function public.cc_distribucion(p_caso uuid, p_grupo uuid, p_pregunta text) returns jsonb
language sql stable security definer set search_path = public as $$
  with r as (
    select rs.respuesta, rs.resultado
      from public.respuestas rs
      join public.intentos it on it.id = rs.intento_id
      join public.alumnos al on al.id = it.alumno_id
     where it.caso_id = p_caso and rs.pregunta_id = p_pregunta
       and (p_grupo is null or al.grupo_id = p_grupo)
  )
  select jsonb_build_object(
    'n', (select count(*) from r),
    'correctas', (select count(*) from r where (r.resultado->>'puntaje')::numeric >= 1),
    'daninas', (select count(*) from r where coalesce((r.resultado->>'danina')::boolean, false)),
    'promedio', (select round(avg((r.resultado->>'puntaje')::numeric), 3) from r),
    'opciones', coalesce((
      select jsonb_object_agg(k, c) from (
        select k, count(*) as c from (
          select r.respuesta->>'opcion' as k from r where r.respuesta ? 'opcion'
          union all
          select jsonb_array_elements_text(r.respuesta->'opciones') from r
           where jsonb_typeof(r.respuesta->'opciones') = 'array'
        ) u group by k) t), '{}'::jsonb));
$$;

-- Recalcula puntaje y si el intento ya terminó
create or replace function public.cc_actualizar_intento(p_intento uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  i public.intentos;
  v_resp jsonb;
  v_comp boolean;
begin
  select * into i from public.intentos where id = p_intento;
  v_resp := public.cc_mapa_respuestas(i.id);
  v_comp := coalesce((public.cc_vista(i.contenido, v_resp, public.cc_mapa_textos(i.id))->>'completo')::boolean, false);
  update public.intentos
     set puntaje = (public.cc_calificacion(i.contenido, v_resp)->>'puntaje')::numeric,
         terminado = case when v_comp then coalesce(terminado, now()) else null end
   where id = i.id;
end $$;

-- Insignias de un intento terminado (no cambian la calificación; solo motivan)
--   sin_danos: ninguna decisión dañina · calibrado: su seguridad coincidió con sus aciertos
--   excelencia: 90 o más · reflexion: envió su reflexión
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

-- Vista completa de un intento: lo que ve el alumno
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

-- ---------------------------------------------------------------------
-- 5. Funciones que llama la página del alumno
-- ---------------------------------------------------------------------
create or replace function public.cc_entrar(p_clave text, p_codigo text, p_nombre text, p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  g public.grupos;
  a public.alumnos;
  v_cod text := public.cc_norm_codigo(p_codigo);
  v_nom text := btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g'));
begin
  select * into g from public.grupos
   where lower(regexp_replace(clave, '[^[:alnum:]]', '', 'g')) = lower(regexp_replace(coalesce(p_clave, ''), '[^[:alnum:]]', '', 'g'))
     and activo;
  if g.id is null then
    return jsonb_build_object('error', 'No encontramos ese grupo. Revisa la clave que te dio tu profesor.');
  end if;
  if length(v_cod) < 4 then
    return jsonb_build_object('error', 'Escribe tu código de alumno completo.');
  end if;
  if coalesce(p_pin, '') !~ '^[0-9]{4}$' then
    return jsonb_build_object('error', 'El PIN debe tener exactamente 4 números.');
  end if;

  select * into a from public.alumnos where grupo_id = g.id and codigo = v_cod;

  if a.id is null then
    if length(v_nom) < 5 then
      return jsonb_build_object('error', 'Es tu primera vez: escribe tu nombre completo.');
    end if;
    insert into public.alumnos (grupo_id, codigo, nombre, pin_hash)
    values (g.id, v_cod, left(v_nom, 120), crypt(p_pin, gen_salt('bf')))
    returning * into a;
    return jsonb_build_object('token', a.token, 'nombre', a.nombre, 'codigo', a.codigo, 'grupo', g.nombre, 'nuevo', true);
  end if;

  if a.fallidos >= 8 then
    return jsonb_build_object('error', 'Tu acceso quedó bloqueado por varios PIN incorrectos. Pide a tu profesor que lo reinicie.');
  end if;

  if a.pin_hash is null then
    update public.alumnos set pin_hash = crypt(p_pin, gen_salt('bf')), fallidos = 0
     where id = a.id returning * into a;
    return jsonb_build_object('token', a.token, 'nombre', a.nombre, 'codigo', a.codigo, 'grupo', g.nombre, 'pin_nuevo', true);
  end if;

  if a.pin_hash <> crypt(p_pin, a.pin_hash) then
    update public.alumnos set fallidos = fallidos + 1 where id = a.id;
    return jsonb_build_object('error', 'Ese PIN no coincide con el que registraste. Si lo olvidaste, pide a tu profesor que lo reinicie.');
  end if;

  update public.alumnos set fallidos = 0 where id = a.id;
  return jsonb_build_object('token', a.token, 'nombre', a.nombre, 'codigo', a.codigo, 'grupo', g.nombre);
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

create or replace function public.cc_estado(p_token uuid, p_caso uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a public.alumnos := public.cc_alumno(p_token);
  s public.asignaciones;
  i public.intentos;
begin
  select * into s from public.asignaciones where caso_id = p_caso and grupo_id = a.grupo_id;
  if s.id is null then raise exception 'Este caso no está asignado a tu grupo.'; end if;
  select * into i from public.intentos where alumno_id = a.id and caso_id = p_caso;
  if i.id is null then
    if not public.cc_abierta(s) then
      raise exception 'Este caso no está abierto en este momento.';
    end if;
    insert into public.intentos (alumno_id, caso_id, contenido)
    select a.id, c.id, c.contenido from public.casos c where c.id = p_caso
    on conflict (alumno_id, caso_id) do nothing;
    select * into i from public.intentos where alumno_id = a.id and caso_id = p_caso;
    perform public.cc_actualizar_intento(i.id);
  end if;
  return public.cc_vista_intento(i.id, true);
end $$;

create or replace function public.cc_texto(p_token uuid, p_caso uuid, p_etapa text, p_texto text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a public.alumnos := public.cc_alumno(p_token);
  s public.asignaciones;
  i public.intentos;
  v jsonb;
begin
  select * into i from public.intentos where alumno_id = a.id and caso_id = p_caso;
  if i.id is null then raise exception 'Primero abre el caso.'; end if;
  if exists (select 1 from public.textos_libres where intento_id = i.id and etapa_id = p_etapa) then
    return public.cc_vista_intento(i.id, false);
  end if;
  select * into s from public.asignaciones where caso_id = p_caso and grupo_id = a.grupo_id;
  if s.id is null or not public.cc_abierta(s) then
    raise exception 'El caso ya está cerrado; no se pueden registrar respuestas.';
  end if;
  if length(btrim(coalesce(p_texto, ''))) < 3 then
    raise exception 'Escribe al menos unas palabras antes de continuar.';
  end if;
  v := public.cc_vista(i.contenido, public.cc_mapa_respuestas(i.id), public.cc_mapa_textos(i.id));
  if not exists (select 1 from jsonb_array_elements(v->'etapas') e
                  where e->>'id' = p_etapa and jsonb_typeof(e->'texto_libre') = 'object') then
    raise exception 'Esa etapa todavía no está disponible.';
  end if;
  insert into public.textos_libres (intento_id, etapa_id, texto)
  values (i.id, p_etapa, left(btrim(p_texto), 2000))
  on conflict do nothing;
  perform public.cc_actualizar_intento(i.id);
  return public.cc_vista_intento(i.id, false);
end $$;

create or replace function public.cc_responder(p_token uuid, p_caso uuid, p_pregunta text, p_respuesta jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a public.alumnos := public.cc_alumno(p_token);
  s public.asignaciones;
  i public.intentos;
  v jsonb;
  q jsonb;
  res jsonb;
begin
  select * into i from public.intentos where alumno_id = a.id and caso_id = p_caso;
  if i.id is null then raise exception 'Primero abre el caso.'; end if;
  if exists (select 1 from public.respuestas where intento_id = i.id and pregunta_id = p_pregunta) then
    return public.cc_vista_intento(i.id, false) || jsonb_build_object('ultima', p_pregunta);
  end if;
  select * into s from public.asignaciones where caso_id = p_caso and grupo_id = a.grupo_id;
  if s.id is null or not public.cc_abierta(s) then
    raise exception 'El caso ya está cerrado; no se pueden registrar respuestas.';
  end if;
  if length(coalesce(p_respuesta::text, '')) > 4000 then
    raise exception 'La respuesta es demasiado larga.';
  end if;

  v := public.cc_vista(i.contenido, public.cc_mapa_respuestas(i.id), public.cc_mapa_textos(i.id));
  if not exists (select 1 from jsonb_array_elements(v->'etapas') e,
                               jsonb_array_elements(public.cc_arr(e->'preguntas')) x
                  where x->>'id' = p_pregunta) then
    raise exception 'Esa pregunta todavía no está disponible.';
  end if;

  q := public.cc_buscar_pregunta(i.contenido, p_pregunta);
  res := public.cc_calificar(q, p_respuesta);
  insert into public.respuestas (intento_id, pregunta_id, respuesta, resultado)
  values (i.id, p_pregunta, p_respuesta, res)
  on conflict do nothing;
  perform public.cc_actualizar_intento(i.id);
  return public.cc_vista_intento(i.id, false) || jsonb_build_object('ultima', p_pregunta);
end $$;

create or replace function public.cc_reflexion(p_token uuid, p_caso uuid, p_contenido jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a public.alumnos := public.cc_alumno(p_token);
  i public.intentos;
begin
  select * into i from public.intentos where alumno_id = a.id and caso_id = p_caso;
  if i.id is null or i.terminado is null then
    raise exception 'Termina el caso antes de enviar tu reflexión.';
  end if;
  if length(coalesce(p_contenido::text, '')) > 40000 then
    raise exception 'La reflexión es demasiado larga.';
  end if;
  if exists (select 1 from public.reflexiones where intento_id = i.id and retro is not null) then
    raise exception 'Tu profesor ya respondió tu reflexión, así que ya no se puede modificar.';
  end if;
  insert into public.reflexiones (intento_id, contenido)
  values (i.id, p_contenido)
  on conflict (intento_id) do update set contenido = excluded.contenido, creado = now();
  return public.cc_vista_intento(i.id, true);
end $$;

-- ---------------------------------------------------------------------
-- 6. Funciones del panel docente
-- ---------------------------------------------------------------------
create or replace function public.cc_resultados(p_caso uuid, p_grupo uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.es_docente() then raise exception 'Acceso solo para docentes.'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'alumno_id', al.id, 'codigo', al.codigo, 'nombre', al.nombre,
      'grupo_id', g.id, 'grupo', g.nombre,
      'intento_id', it.id, 'iniciado', it.iniciado, 'terminado', it.terminado,
      'calificacion', case when it.id is null then null
                           else public.cc_calificacion(it.contenido, public.cc_mapa_respuestas(it.id)) end,
      'reflexion', rf.intento_id is not null,
      'retro', rf.retro is not null,
      'retro_leida', coalesce(rf.retro_leida, false),
      'insignias', case when it.terminado is not null then public.cc_insignias(it.id) else '[]'::jsonb end)
      order by g.nombre, al.nombre)
    from public.alumnos al
    join public.grupos g on g.id = al.grupo_id
    left join public.intentos it on it.alumno_id = al.id and it.caso_id = p_caso
    left join public.reflexiones rf on rf.intento_id = it.id
    where (p_grupo is not null and al.grupo_id = p_grupo)
       or (p_grupo is null and al.grupo_id in (select grupo_id from public.asignaciones where caso_id = p_caso))
  ), '[]'::jsonb);
end $$;

create or replace function public.cc_detalle(p_intento uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  i public.intentos;
  a public.alumnos;
begin
  if not public.es_docente() then raise exception 'Acceso solo para docentes.'; end if;
  select * into i from public.intentos where id = p_intento;
  select * into a from public.alumnos where id = i.alumno_id;
  return public.cc_vista_intento(p_intento, false)
      || jsonb_build_object('alumno', jsonb_build_object('nombre', a.nombre, 'codigo', a.codigo));
end $$;

create or replace function public.cc_estadisticas(p_caso uuid, p_grupo uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  c jsonb;
begin
  if not public.es_docente() then raise exception 'Acceso solo para docentes.'; end if;
  select contenido into c from public.casos where id = p_caso;
  return jsonb_build_object(
    'preguntas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p->>'id', 'etapa', e->>'titulo', 'numero_etapa', eo,
        'tipo', coalesce(nullif(p->>'tipo', ''), 'unica'), 'dominio', p->>'dominio',
        'enunciado', p->>'enunciado', 'opciones', public.cc_mezclar(p, c->>'titulo')->'opciones', 'elementos', p->'elementos',
        'dosis', p->'dosis',
        'distribucion', public.cc_distribucion(p_caso, p_grupo, p->>'id'))
        order by eo, po)
      from jsonb_array_elements(public.cc_arr(c->'etapas')) with ordinality te(e, eo),
           jsonb_array_elements(public.cc_arr(e->'preguntas')) with ordinality tp(p, po)), '[]'::jsonb),
    'errores', coalesce((
      select jsonb_object_agg(k, n) from (
        select x->>'tipo_error' as k, count(*) as n
          from public.reflexiones rf
          join public.intentos it on it.id = rf.intento_id
          join public.alumnos al on al.id = it.alumno_id,
          jsonb_array_elements(public.cc_arr(rf.contenido->'items')) x
         where it.caso_id = p_caso and (p_grupo is null or al.grupo_id = p_grupo)
           and coalesce(x->>'tipo_error', '') <> ''
         group by 1) t), '{}'::jsonb));
end $$;

-- ---------------------------------------------------------------------
-- 7. Seguridad: solo el docente toca las tablas; los alumnos solo
--    entran por las funciones de la sección 5
-- ---------------------------------------------------------------------
alter table public.docentes      enable row level security;
alter table public.casos         enable row level security;
alter table public.grupos        enable row level security;
alter table public.asignaciones  enable row level security;
alter table public.alumnos       enable row level security;
alter table public.intentos      enable row level security;
alter table public.respuestas    enable row level security;
alter table public.textos_libres enable row level security;
alter table public.reflexiones   enable row level security;

do $$
declare t text;
begin
  foreach t in array array['casos', 'grupos', 'asignaciones', 'alumnos', 'intentos',
                           'respuestas', 'textos_libres', 'reflexiones'] loop
    execute format('drop policy if exists "docente_todo" on public.%I', t);
    execute format('create policy "docente_todo" on public.%I for all to authenticated
                    using (public.es_docente()) with check (public.es_docente())', t);
  end loop;
end $$;

drop policy if exists "docente_lee" on public.docentes;
create policy "docente_lee" on public.docentes for select to authenticated using (public.es_docente());

revoke all on public.docentes, public.casos, public.grupos, public.asignaciones, public.alumnos,
              public.intentos, public.respuestas, public.textos_libres, public.reflexiones from anon;
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.casos, public.grupos, public.asignaciones, public.alumnos,
      public.intentos, public.respuestas, public.textos_libres, public.reflexiones to authenticated;
grant select on public.docentes to authenticated;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and (p.proname like 'cc\_%' or p.proname = 'es_docente') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;

grant execute on function
  public.cc_entrar(text, text, text, text),
  public.cc_mis_casos(uuid),
  public.cc_estado(uuid, uuid),
  public.cc_texto(uuid, uuid, text, text),
  public.cc_responder(uuid, uuid, text, jsonb),
  public.cc_reflexion(uuid, uuid, jsonb)
to anon, authenticated;

grant execute on function
  public.es_docente(),
  public.cc_vista(jsonb, jsonb, jsonb),
  public.cc_calificar(jsonb, jsonb),
  public.cc_calificacion(jsonb, jsonb),
  public.cc_sanear(jsonb),
  public.cc_mezclar(jsonb, text),
  public.cc_merge_ficha(jsonb, jsonb, int),
  public.cc_merge_lista(jsonb, jsonb, int),
  public.cc_num(text),
  public.cc_arr(jsonb),
  public.cc_resultados(uuid, uuid),
  public.cc_detalle(uuid),
  public.cc_estadisticas(uuid, uuid)
to authenticated;

-- ---------------------------------------------------------------------
-- 8. Imágenes de los casos (Storage). Lectura pública, carga solo docentes
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('imagenes-casos', 'imagenes-casos', true)
on conflict (id) do nothing;

drop policy if exists "docentes suben imagenes" on storage.objects;
create policy "docentes suben imagenes" on storage.objects for insert to authenticated
  with check (bucket_id = 'imagenes-casos' and public.es_docente());
drop policy if exists "docentes cambian imagenes" on storage.objects;
create policy "docentes cambian imagenes" on storage.objects for update to authenticated
  using (bucket_id = 'imagenes-casos' and public.es_docente());
drop policy if exists "docentes borran imagenes" on storage.objects;
create policy "docentes borran imagenes" on storage.objects for delete to authenticated
  using (bucket_id = 'imagenes-casos' and public.es_docente());

-- ---------------------------------------------------------------------
-- 9. ÚLTIMA SECCIÓN: escriba aquí el correo con el que entrará al panel
--    (el mismo que dará de alta en Authentication > Users)
-- ---------------------------------------------------------------------
insert into public.docentes (email, nombre)
values ('jonathan.garcia@academicos.udg.mx', 'Dr. Jonathan García')
on conflict (email) do nothing;
