-- Página pessoal da campanha para o cliente da prospecção: link próprio, quando abriu e quando pediu contato.
alter table public.prospeccao_contatos add column if not exists link_token text unique, add column if not exists link_visto_em timestamptz, add column if not exists interesse_em timestamptz;
