-- INDIQUE E GANHE: bônus fixo no carro da troca para o indicado (exclusivo da indicação).
-- Vale quando o amigo dá um carro na troca e apresenta o nome ou o código de quem indicou.
alter table public.app_settings add column if not exists referral_bonus_troca numeric not null default 2000;
alter table public.referral_events add column if not exists bonus_troca numeric;
