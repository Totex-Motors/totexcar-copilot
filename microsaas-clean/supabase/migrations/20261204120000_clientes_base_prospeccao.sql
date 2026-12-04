-- BASE DE CLIENTES da loja (histórico de compras) e PROSPECÇÃO: clientes da base liberados para cada vendedor
-- entrar em contato (recompra/troca). Um cliente vai para um vendedor só. Acesso apenas pelo servidor.
create table if not exists public.clientes_base (
  id uuid primary key default gen_random_uuid(),
  dealership text not null, nome text not null, telefone text, email text, idade integer,
  compras integer not null default 0, faturamento numeric(14,2), carro_mais_caro numeric(14,2),
  primeira_compra date, ultima_compra date, tempo_medio numeric(10,1), ultimo_modelo text,
  nao_contatar boolean not null default false, origem text, importado_em timestamptz not null default now()
);
create index if not exists clientes_base_loja_compra_idx on public.clientes_base (dealership, ultima_compra);
create index if not exists clientes_base_fone_idx on public.clientes_base (dealership, telefone);
alter table public.clientes_base enable row level security;

create table if not exists public.prospeccao_contatos (
  id uuid primary key default gen_random_uuid(),
  dealership text not null,
  cliente_id uuid not null references public.clientes_base(id) on delete cascade,
  vendedor_id uuid not null references public.posvenda_equipe(id) on delete cascade,
  lote text not null,
  status text not null default 'novo' check (status in ('novo','sem_resposta','conversando','interessado','agendou','vendeu','sem_interesse','numero_errado','nao_contatar')),
  obs text, liberado_em timestamptz not null default now(), primeiro_contato_em timestamptz, updated_at timestamptz not null default now(),
  unique (cliente_id)
);
create index if not exists prospeccao_vendedor_idx on public.prospeccao_contatos (dealership, vendedor_id, status);
alter table public.prospeccao_contatos enable row level security;
-- a função prospeccao_distribuir(loja, por_vendedor, lote, anos) foi criada direto no banco (migração prospeccao_distribuir)
