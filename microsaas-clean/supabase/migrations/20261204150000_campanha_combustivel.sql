-- CAMPANHA "1 MÊS DE COMBUSTÍVEL GRÁTIS": configuração por loja (teto, dias, vagas do lote, prazo), participantes,
-- postos parceiros e as notas de abastecimento enviadas pelo cliente. Acesso só pelo servidor.
create table if not exists public.campanhas_combustivel (
  id uuid primary key default gen_random_uuid(), dealership text not null unique, nome text not null default '1 mês de combustível grátis',
  teto numeric(10,2) not null default 2000, dias integer not null default 30, vagas_lote integer not null default 10, lote integer not null default 1,
  prazo date, ativa boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.campanhas_combustivel enable row level security;
create table if not exists public.combustivel_participantes (
  id uuid primary key default gen_random_uuid(), dealership text not null, numero bigint generated always as identity,
  cliente_base_id uuid references public.clientes_base(id) on delete set null, journey_id uuid references public.postsale_journeys(id) on delete set null,
  vendedor_id uuid references public.posvenda_equipe(id) on delete set null, nome text not null, telefone text not null, carro text, placa text,
  lote integer not null default 1, inicio date not null, fim date not null, teto numeric(10,2) not null,
  status text not null default 'ativa' check (status in ('ativa','encerrada','cancelada')), incluido_por text, created_at timestamptz not null default now()
);
create index if not exists combustivel_part_loja_idx on public.combustivel_participantes (dealership, status);
create index if not exists combustivel_part_fone_idx on public.combustivel_participantes (telefone);
alter table public.combustivel_participantes enable row level security;
create table if not exists public.combustivel_postos (
  id uuid primary key default gen_random_uuid(), dealership text not null, nome text not null, cnpj text, endereco text, cidade text, telefone text,
  ativo boolean not null default true, created_at timestamptz not null default now()
);
create index if not exists combustivel_postos_loja_idx on public.combustivel_postos (dealership, ativo);
alter table public.combustivel_postos enable row level security;
create table if not exists public.combustivel_notas (
  id uuid primary key default gen_random_uuid(), dealership text not null,
  participante_id uuid not null references public.combustivel_participantes(id) on delete cascade,
  valor numeric(10,2) not null check (valor > 0), valor_aceito numeric(10,2) not null default 0, litros numeric(8,2),
  posto_id uuid references public.combustivel_postos(id) on delete set null, posto_nome text, cnpj text, data_nota date, numero_nota text, foto text,
  status text not null default 'pendente' check (status in ('aprovada','pendente','recusada')), motivo text, origem text not null default 'whatsapp',
  decidido_por text, created_at timestamptz not null default now()
);
create index if not exists combustivel_notas_part_idx on public.combustivel_notas (participante_id, status);
alter table public.combustivel_notas enable row level security;
