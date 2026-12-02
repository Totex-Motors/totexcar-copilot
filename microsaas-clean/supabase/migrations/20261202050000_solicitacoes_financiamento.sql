-- SOLICITAÇÃO DO VENDEDOR com carro em financiamento: as 4 fotos do banco são exigidas no pedido de saída do
-- carro (lavagem, funilaria, laudo...). financiado = resposta do vendedor; fin_fotos = caminho de cada foto.
alter table public.solicitacoes_internas
  add column if not exists financiado boolean,
  add column if not exists fin_fotos jsonb not null default '{}'::jsonb;
