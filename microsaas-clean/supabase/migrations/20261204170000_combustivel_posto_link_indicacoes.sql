-- Campanha do combustível: link do posto (o frentista consulta o saldo e registra o abastecimento), aviso de
-- fim do benefício, e indicações do participante (prêmio em Pix quando o indicado compra).
alter table public.campanhas_combustivel add column if not exists premio_indicacao numeric(10,2) not null default 500;
alter table public.combustivel_postos add column if not exists link_token text unique;
alter table public.combustivel_participantes add column if not exists aviso_fim_em timestamptz, add column if not exists pix_chave text;
create table if not exists public.combustivel_indicacoes (
  id uuid primary key default gen_random_uuid(), dealership text not null,
  participante_id uuid not null references public.combustivel_participantes(id) on delete cascade,
  nome text not null, telefone text not null,
  status text not null default 'nova' check (status in ('nova','em_contato','comprou','paga','nao_comprou')),
  premio numeric(10,2) not null, obs text, comprou_em timestamptz, paga_em timestamptz, paga_por text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists combustivel_indicacoes_loja_idx on public.combustivel_indicacoes (dealership, status);
alter table public.combustivel_indicacoes enable row level security;
