-- Parceiros separados por tipo de serviço: mecânica, estética/funilaria e autoelétrica.
-- Cada tipo só recebe os serviços e as mensagens que fazem sentido para ele.
alter table public.oficinas_parceiras add column if not exists categoria text not null default 'mecanica';
do $$ begin
  alter table public.oficinas_parceiras add constraint oficinas_parceiras_categoria_chk check (categoria in ('mecanica', 'estetica', 'eletrica'));
exception when duplicate_object then null; end $$;
