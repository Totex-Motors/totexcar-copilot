-- CONVERSAS (CRM): histórico das mensagens do GRUPO DA LOJA no WhatsApp, gravadas pelo webhook do número do
-- Canal (grupo-agente). Só grupos autorizados pela loja. do_sistema = aviso enviado pelo próprio Co-pilot.
create table if not exists public.grupo_mensagens (
  id uuid primary key default gen_random_uuid(),
  dealership text not null,
  grupo_id text not null,
  msg_id text not null,
  autor_nome text,
  autor_tel text,
  membro_id uuid references public.posvenda_equipe(id) on delete set null,
  do_sistema boolean not null default false,
  texto text,
  created_at timestamptz not null default now(),
  unique (grupo_id, msg_id)
);
create index if not exists grupo_mensagens_loja_idx on public.grupo_mensagens (dealership, created_at desc);
alter table public.grupo_mensagens enable row level security;
