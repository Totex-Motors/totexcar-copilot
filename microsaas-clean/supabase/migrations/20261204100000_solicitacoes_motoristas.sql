-- DEMANDAS DOS MOTORISTAS: buscar veículo (locadora, concessionária, particular), levar e buscar carro nos
-- parceiros. Usam a mesma agenda das solicitações internas, com de onde retirar, onde entregar e o contato.
alter table public.solicitacoes_internas drop constraint if exists solicitacoes_internas_tipo_check;
alter table public.solicitacoes_internas add constraint solicitacoes_internas_tipo_check check (tipo in ('lavagem','polimento','estetica','martelinho','funilaria','mecanica','auto_eletrica','injecao','pecas','acessorios','laudo_cautelar','laudo_ecv','outro','mot_buscar','mot_levar_parceiro','mot_buscar_parceiro','mot_outro'));
alter table public.solicitacoes_internas add column if not exists origem_tipo text, add column if not exists local_retirada text, add column if not exists local_entrega text, add column if not exists contato text;
