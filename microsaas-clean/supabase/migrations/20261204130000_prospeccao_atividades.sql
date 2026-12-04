-- Registro de cada contato da prospecção: toque em "WhatsApp" ou em "Ligar" (com a duração e se atendeu).
create table if not exists public.prospeccao_atividades (
  id uuid primary key default gen_random_uuid(),
  dealership text not null,
  contato_id uuid not null references public.prospeccao_contatos(id) on delete cascade,
  vendedor_id uuid not null references public.posvenda_equipe(id) on delete cascade,
  tipo text not null check (tipo in ('whatsapp','ligacao')),
  iniciado_em timestamptz not null default now(),
  duracao_seg integer check (duracao_seg is null or (duracao_seg >= 0 and duracao_seg <= 14400)),
  atendeu boolean,
  created_at timestamptz not null default now()
);
create index if not exists prospeccao_atividades_contato_idx on public.prospeccao_atividades (contato_id);
create index if not exists prospeccao_atividades_vend_idx on public.prospeccao_atividades (dealership, vendedor_id, iniciado_em);
alter table public.prospeccao_atividades enable row level security;
