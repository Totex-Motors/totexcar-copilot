-- Valor do serviço do parceiro, separado em mão de obra e peças/materiais (obrigatório no registro do parceiro;
-- "sem custo" cobre garantia/cortesia). Base para levar os custos de preparação ao ERP da loja.
alter table public.ordens_servico add column if not exists valor_mao_obra numeric(10,2), add column if not exists valor_pecas numeric(10,2), add column if not exists sem_custo boolean not null default false;
