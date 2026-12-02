-- SOLICITAÇÕES INTERNAS: pedidos de serviço nos carros da loja (lavagem, polimento, estética, martelinho de
-- ouro, funilaria, mecânica, auto elétrica, injeção, peças, acessórios/insulfilm) com a agenda de quando o
-- carro tem que estar pronto. Quem pede: gerente de manutenção, gerente geral e o apoio. Quem faz a correria
-- (levar, trazer, comprar peça): o apoio de manutenção. Tudo pelos links da equipe (dealer-api).
create table if not exists public.solicitacoes_internas (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity,
  dealership text not null,
  tipo text not null check (tipo in ('lavagem', 'polimento', 'estetica', 'martelinho', 'funilaria', 'mecanica',
    'auto_eletrica', 'injecao', 'pecas', 'acessorios', 'outro')),
  descricao text not null,
  vehicle_id text,                         -- id do anúncio no estoque (marketplace), quando é um carro do estoque
  car_desc text,
  placa text,
  entregar_em timestamptz,                 -- agenda: quando o carro (ou a peça) tem que estar pronto
  prioridade text not null default 'normal' check (prioridade in ('normal', 'urgente')),
  fornecedor text,                         -- onde fazer / comprar (opcional)
  status text not null default 'aberta' check (status in ('aberta', 'em_andamento', 'concluida', 'cancelada')),
  solicitado_por text,
  solicitado_por_id uuid references public.posvenda_equipe(id) on delete set null,
  responsavel_id uuid references public.posvenda_equipe(id) on delete set null,
  responsavel_nome text,
  assumida_em timestamptz,
  concluida_em timestamptz,
  concluida_por text,
  obs_conclusao text,
  valor numeric(10,2),
  cancelada_em timestamptz,
  cancelada_por text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists solicitacoes_internas_loja_idx on public.solicitacoes_internas (dealership, status, entregar_em);
alter table public.solicitacoes_internas enable row level security;
