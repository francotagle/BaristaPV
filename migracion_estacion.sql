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

-- Cocina puede crear productos de su estación (APLICADO como "cocina_puede_crear_productos").
-- Antes, el trigger limitar_productos_por_cargo bloqueaba todo INSERT para cargos de cocina y barra.
-- Ahora: cocina crea solo con estacion = 'cocina'; barra no crea; nadie borra;
-- los cargos restringidos solo modifican stock_actual.

-- Cocina con permisos completos menos la sección de usuarios
-- (APLICADO como "cocina_permisos_completos_menos_usuarios"):
-- costos y recetas para cocina; productos solo de su estación;
-- admin ve la lista de usuarios; master y admin asignan cargos.

-- Recetario: cocina edita recetas y fotos (APLICADO como "cocina_edita_recetario_fotos").
-- Datos: categorías existentes sin estación pasan a barra; productos de esas
-- categorías pasan a barra.

-- Pizarras 86 y 101 por estación (APLICADO como "estacion_pizarras_86_101").
-- Las entradas existentes quedan como barra; cocina agrega con estacion = 'cocina'.
alter table public.ochenta_y_seis add column if not exists estacion text not null default 'barra'
  check (estacion in ('barra', 'cocina'));
alter table public.ciento_uno add column if not exists estacion text not null default 'barra'
  check (estacion in ('barra', 'cocina'));

-- Recetas por estación (APLICADO como "estacion_recetas"): existentes quedan como barra.
alter table public.recetas add column if not exists estacion text not null default 'barra'
  check (estacion in ('barra', 'cocina'));
