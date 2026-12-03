-- MEMÓRIA DO ESTOQUE: o feed da Autoconf e o marketplace só trazem os carros que estão no estoque AGORA;
-- quando a venda é lançada na Autoconf o carro some. Aqui o Co-pilot guarda cada carro enquanto está no
-- estoque (chave = id do anúncio na Autoconf) e marca quando ele sai (saiu_em), para o vendedor ainda
-- encontrar o carro vendido ao registrar a venda, pedir serviço e fazer a entrega.
create table if not exists public.estoque_memoria (
  id uuid primary key default gen_random_uuid(),
  dealership text not null,
  chave text not null,                     -- erp:<id da Autoconf> ou mkt:<id do marketplace>
  vehicle_id text,
  erp_id text,
  placa text,
  descricao text,
  versao text,
  cor text,
  km int,
  preco numeric,
  capa text,
  origem text not null default 'estoque',  -- estoque | historico (carro que só conhecemos por OS/preparação)
  primeira_vez timestamptz not null default now(),
  ultima_vez timestamptz not null default now(),
  saiu_em timestamptz,
  unique (dealership, chave)
);
create index if not exists estoque_memoria_saiu_idx on public.estoque_memoria (dealership, saiu_em desc);
alter table public.estoque_memoria enable row level security;
