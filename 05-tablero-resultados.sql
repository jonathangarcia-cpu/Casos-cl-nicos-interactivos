-- =====================================================================
--  Actualización 05 (14 de diciembre de 2026)
--  Nuevo tablero de Resultados del panel docente: la tabla de alumnos
--  muestra las insignias de cada uno.
--  Requiere haber ejecutado antes la actualización 04.
--
--  Copie TODO este archivo, péguelo en Supabase > SQL Editor y pulse Run.
--  No borra ni modifica datos. Se puede ejecutar más de una vez.
-- =====================================================================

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
