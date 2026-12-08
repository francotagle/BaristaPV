-- Estación (barra / cocina) en productos y categorías.
-- APLICADO en Supabase (proyecto BarraBarista) como "estacion_productos_categorias".
alter table public.productos add column if not exists estacion text
  check (estacion in ('barra', 'cocina'));

alter table public.categorias add column if not exists estacion text
  check (estacion in ('barra', 'cocina'));

-- Políticas de cargos (APLICADO como "admin_puede_asignar_cargos"):
-- master y admin asignan cargos; admin no cambia al master; nadie cambia su propio cargo.
drop policy if exists "perfiles asignar cargo" on public.perfiles;

create policy "perfiles asignar cargo" on public.perfiles
  for update
  to authenticated
  using (
    id <> auth.uid()
    and rol is distinct from 'master'
    and (es_master() or public.rol_actual() = 'admin')
  )
  with check (
    (es_master() or public.rol_actual() = 'admin')
    and (rol is null or rol in ('admin', 'cocina', 'barra', 'cocina_babilonia', 'barra_babilonia'))
  );

-- Permitir crear categorías (APLICADO como "permitir_crear_categorias").
-- Sin esta política, ningún cargo podía insertar categorías: la política
-- restrictiva "solo su bar" sigue limitando en qué bar se crea cada una.
create policy "autenticados pueden crear categorias" on public.categorias
  for insert
  to authenticated
  with check (true);
