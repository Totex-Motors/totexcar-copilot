-- LANÇAMENTO NO AUTOCONF (ERP da loja): o fornecedor do Autoconf de cada parceiro e, em cada ordem de
-- serviço, o número da OS criada lá (quem lançou e quando). Sem número = ainda falta lançar.
alter table public.oficinas_parceiras add column if not exists autoconf_fornecedor_id integer, add column if not exists autoconf_fornecedor_nome text;
alter table public.ordens_servico add column if not exists autoconf_os text, add column if not exists autoconf_em timestamptz, add column if not exists autoconf_por text;
