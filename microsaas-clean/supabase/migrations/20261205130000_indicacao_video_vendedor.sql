-- Indicação depois da entrega: registro do envio do vídeo (20h30 do dia da entrega) e a indicação ligada ao vendedor.
alter table public.entrega_checklists add column if not exists indicacao_video_em timestamptz, add column if not exists indicacao_video_res text;
alter table public.referral_events add column if not exists vendedor_id uuid references public.posvenda_equipe(id) on delete set null,
  add column if not exists lead_phone text, add column if not exists lead_nome text;
create index if not exists referral_events_vendedor_idx on public.referral_events (vendedor_id, created_at);
-- checklists antigos não recebem o vídeo retroativamente
update public.entrega_checklists set indicacao_video_em = now(), indicacao_video_res = 'anterior' where indicacao_video_em is null and status = 'ok';
