-- DIRETORIA: quem acompanha a loja inteira só para ver (dona/sócia). Mesmo link da gerência, em leitura,
-- com linguagem simples; fica fora da escada de atendimento do pós-venda e não aprova nem executa nada.
alter table public.posvenda_equipe drop constraint if exists posvenda_equipe_papel_check;
alter table public.posvenda_equipe add constraint posvenda_equipe_papel_check check (papel = any (array['vendedor','gerente_manutencao','apoio_manutencao','gerente_geral','diretoria']));
