-- GASTOS DOS MOTORISTAS: cada notinha (combustível, pedágio, estacionamento, alimentação, transporte) com
-- valor e foto, ligada à demanda. A soma vira o gasto da demanda.
create table if not exists public.motorista_gastos (
  id uuid primary key default gen_random_uuid(),
  dealership text not null,
  solicitacao_id uuid not null references public.solicitacoes_internas(id) on delete cascade,
  tipo text not null check (tipo in ('combustivel','pedagio','estacionamento','alimentacao','transporte','outro')),
  valor numeric(10,2) not null check (valor > 0),
  obs text,
  foto text not null,
  lancado_por text,
  lancado_por_id uuid references public.posvenda_equipe(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists motorista_gastos_sol_idx on public.motorista_gastos (solicitacao_id);
create index if not exists motorista_gastos_loja_idx on public.motorista_gastos (dealership, created_at);
alter table public.motorista_gastos enable row level security;
