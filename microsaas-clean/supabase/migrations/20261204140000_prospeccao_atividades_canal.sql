-- Ligação da prospecção: por telefone ou por chamada de voz do WhatsApp.
alter table public.prospeccao_atividades add column if not exists canal text not null default 'telefone' check (canal in ('telefone','whatsapp'));
