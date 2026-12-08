-- Agrega la estación a cada producto (barra o cocina).
-- Los productos sin estación (NULL) no aparecen para cargos de cocina ni barra.
alter table productos
  add column if not exists estacion text
  check (estacion in ('barra', 'cocina'));
