-- Marcações feitas no carro 3D ao enviar para estética e funilaria (peça, avaria, gravidade, serviços e
-- valores de referência) e o total estimado do pedido.
alter table public.ordens_servico add column if not exists marcacoes jsonb, add column if not exists valor_estimado numeric(10,2);
