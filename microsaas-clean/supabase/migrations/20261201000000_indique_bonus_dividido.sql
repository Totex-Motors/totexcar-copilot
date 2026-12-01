-- INDIQUE E GANHE: bônus por indicação que o indicador divide com o amigo.
-- A loja paga um bônus total por venda indicada (app_settings.referral_bonus_total, R$ 1.000).
-- O indicador escolhe quanto vira presente para o amigo (users.indicacao_presente); o resto é a comissão dele.
-- O presente fica gravado no lead e na venda (o que foi prometido ao amigo não muda depois).
-- Venda confirmada: primeira troca de óleo grátis para o indicador e para o amigo (datas de uso abaixo).

alter table public.app_settings add column if not exists referral_bonus_total numeric not null default 1000;

alter table public.users add column if not exists indicacao_presente numeric not null default 500;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'users_indicacao_presente_faixa') then
    alter table public.users add constraint users_indicacao_presente_faixa check (indicacao_presente >= 0 and indicacao_presente <= 5000);
  end if;
end $$;

alter table public.referral_events add column if not exists presente numeric;
alter table public.referral_events add column if not exists bonus_total numeric;
alter table public.referral_events add column if not exists oleo_indicador_at timestamptz;
alter table public.referral_events add column if not exists oleo_amigo_at timestamptz;

update public.app_settings
   set referral_buyer_offer = 'presente em dinheiro na compra e a primeira troca de óleo grátis'
 where id = 1;
