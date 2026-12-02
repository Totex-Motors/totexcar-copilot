-- SOLICITAÇÕES INTERNAS: laudos (cautelar e ECV) e pedidos do VENDEDOR, que entram aguardando a aprovação
-- do gerente de manutenção ou do gerente geral antes de ir para a agenda da equipe.
alter table public.solicitacoes_internas drop constraint if exists solicitacoes_internas_tipo_check;
alter table public.solicitacoes_internas add constraint solicitacoes_internas_tipo_check check (tipo in (
  'lavagem', 'polimento', 'estetica', 'martelinho', 'funilaria', 'mecanica', 'auto_eletrica', 'injecao',
  'pecas', 'acessorios', 'laudo_cautelar', 'laudo_ecv', 'outro'));
alter table public.solicitacoes_internas drop constraint if exists solicitacoes_internas_status_check;
alter table public.solicitacoes_internas add constraint solicitacoes_internas_status_check check (status in (
  'aguardando_aprovacao', 'aberta', 'em_andamento', 'concluida', 'cancelada', 'recusada'));
alter table public.solicitacoes_internas
  add column if not exists origem text not null default 'equipe',     -- equipe | vendedor
  add column if not exists aprovada_por text,
  add column if not exists aprovada_em timestamptz,
  add column if not exists recusada_por text,
  add column if not exists recusada_em timestamptz,
  add column if not exists motivo_recusa text;
