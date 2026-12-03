-- Tabela de preços do parceiro (estética e funilaria): valores de mão de obra e de peças/material por serviço,
-- informados pela loja ou pelo próprio parceiro. Sem valor informado, vale a tabela de referência do sistema.
alter table public.oficinas_parceiras add column if not exists tabela jsonb not null default '{}'::jsonb, add column if not exists tabela_em timestamptz, add column if not exists tabela_por text;
