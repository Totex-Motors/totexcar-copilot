-- DIVULGAR HOJE: cada vendedor tem um código curto (ref) que vai no link dos carros que ele posta, e cada toque
-- de uma pessoa nesse link fica registrado (vendedor + carro). Acesso só pelo servidor.
alter table public.posvenda_equipe add column if not exists ref text unique;
create table if not exists public.divulgacao_cliques (
  id uuid primary key default gen_random_uuid(), dealership text not null,
  vendedor_id uuid not null references public.posvenda_equipe(id) on delete cascade,
  car_id text, created_at timestamptz not null default now()
);
create index if not exists divulgacao_cliques_vend_idx on public.divulgacao_cliques (vendedor_id, created_at);
alter table public.divulgacao_cliques enable row level security;
