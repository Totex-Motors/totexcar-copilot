-- Novo tipo de parceiro: chaveiro (cópia de chave, chave codificada, abertura/fechadura/ignição).
alter table public.oficinas_parceiras drop constraint if exists oficinas_parceiras_categoria_chk;
alter table public.oficinas_parceiras add constraint oficinas_parceiras_categoria_chk check (categoria in ('mecanica', 'estetica', 'eletrica', 'chaveiro'));
