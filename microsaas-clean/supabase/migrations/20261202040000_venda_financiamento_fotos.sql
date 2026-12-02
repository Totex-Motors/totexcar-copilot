-- FINANCIAMENTO: venda financiada precisa das fotos que o banco exige (placa, dianteira, traseira, painel)
-- ANTES de o carro sair da loja. fin_fotos guarda o caminho de cada foto; fin_fotos_ok_em = quando completou.
alter table public.postsale_journeys
  add column if not exists financiado boolean not null default false,
  add column if not exists fin_fotos jsonb not null default '{}'::jsonb,
  add column if not exists fin_fotos_ok_em timestamptz,
  add column if not exists placa text;
create index if not exists postsale_journeys_fin_idx on public.postsale_journeys (dealership, financiado) where financiado;
