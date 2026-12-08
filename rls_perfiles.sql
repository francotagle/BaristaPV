-- Solo master y admin pueden cambiar cargos (perfiles.rol).
-- REVISAR y ejecutar en Supabase (SQL Editor) en un proyecto de prueba primero.

-- Función auxiliar: evita recursión dentro de las políticas de perfiles
create or replace function es_master_o_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from perfiles
    where id = auth.uid() and rol in ('master', 'admin')
  );
$$;

alter table perfiles enable row level security;

-- Cada uno ve su propio perfil; master y admin ven todos
drop policy if exists "ver propio perfil" on perfiles;
create policy "ver propio perfil" on perfiles
  for select
  using (auth.uid() = id or es_master_o_admin());

-- Solo master y admin cambian cargos
drop policy if exists "cambiar cargos solo master y admin" on perfiles;
create policy "cambiar cargos solo master y admin" on perfiles
  for update
  using (es_master_o_admin())
  with check (es_master_o_admin());
