-- =============================================================================
-- Koordinat paneliyle eşitlik — Bildirim Gönder + Öneri & Şikayet
-- =============================================================================
-- Koordinat karşılıkları: bildirim_taslak_tekrar.sql, bildirim_hedefli_zamanli.sql,
-- push_test.sql, feedback_admin_start.sql, feedback_acilis_mesaji_ve_saklama.sql.
--
-- BİLDİRİM
--   1) notifications: subtitle (iOS alt başlık), link_url (https web bağlantısı —
--      uygulamadaki bildirim detayından açılır), in_app ("Uygulama içi bildirimlere
--      de ekle": false → yalnız push, Bildirimler ekranında görünmez), is_test
--      ("Önce kendine dene" gönderimi — panel geçmişinde listelenmez), send_key
--      (çift tıklama / ağ tekrarı koruması: aynı anahtarla ikinci gönderim olmaz),
--      schedule_id (geçmişte 🔁 — bir plandan gönderildi).
--   2) notification_drafts — panelde yarım kalan bildirimler (payload = panel formu
--      + zamanlama). Başlık/mesaj zorunlu DEĞİL (yalnız başlıkla taslak olur).
--      Eskiden taslaklar notifications.status='draft' satırlarıydı → buraya taşınır.
--   3) notification_schedules — ileri tarihli (tek seferlik) ve TEKRARLAYAN
--      gönderim planları; duraklat / sürdür / iptal. Eski 'scheduled' satırlar
--      buraya taşınır. Her tur, schedule_id'li yeni bir notifications satırı
--      üretir (uygulamada sıradan bir bildirim olarak görünür).
--      Tekrar kuralı (Koordinat ile aynı):
--        { freq: daily|weekly|monthly|yearly, time: "HH:MM" (TSİ), days: [1..7],
--          day: 1..31, month: 1..12, start?, until?, count? }
--      Hata politikası: boş kitle → tur atlanır (skipped); art arda 3 hata → failed;
--      6 saatten fazla kaçırılan tur gönderilmez.
--   4) notification_compose — panelin tek yazma yolu (send-notification edge
--      function kullanıcı JWT'siyle çağırır): hemen / ileri tarihte / tekrarlayan /
--      planı güncelle. notification_test_create — "Kendime dene".
--   5) my_notifications: subtitle + link_url döner, in_app=false satırları gizler.
--
-- GÖRÜŞ & ÖNERİ
--   6) feedback_threads.kind ('user' | 'admin'): panelden başlatılan konuşma
--      (feedback_admin_start). Yönetici sohbetinde puan yoktur (rating null).
--   7) Konuşma / tek mesaj silme (feedback_admin_delete_thread / _message).
--   8) 30 gün saklama: feedback_purge_old (pg_cron, her gece 03:30 TSİ).
--      Açılış mesajı: Serenity'de feedback_create açılış metnini zaten
--      feedback_messages'a sunucuda yazar (Koordinat'taki kayıp yaşanmaz);
--      mesajsız (yalnız puanlı) görüşte açılış kartı panelde/uygulamada puandan
--      çizilir.
--   9) Panel yardımcıları: feedback_user_search (Yeni mesaj alıcı arama, e-posta
--      maskeli), feedback_peer_info (Son görülme).
--
-- ⚠️ Yeniden tanımlananlar (başka migration'lar da değiştirebilir — çakışmaya dikkat):
--    my_notifications(int), my_feedback(), dispatch_due_notifications(),
--    notifications_user_read politikası.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) notifications sütunları
-- -----------------------------------------------------------------------------
alter table public.notifications add column if not exists subtitle text check (subtitle is null or char_length(subtitle) between 1 and 80);
alter table public.notifications add column if not exists link_url text check (link_url is null or (char_length(link_url) <= 500 and link_url ~ '^https://[^\s<>]+$'));
alter table public.notifications add column if not exists in_app boolean not null default true;
alter table public.notifications add column if not exists is_test boolean not null default false;
alter table public.notifications add column if not exists send_key text check (send_key is null or send_key ~ '^[A-Za-z0-9_-]{8,80}$');
create unique index if not exists notifications_send_key_idx on public.notifications (send_key) where send_key is not null;

-- Uygulama içi kutuda yalnız in_app satırlar görünür (panel hepsini görür).
drop policy if exists notifications_user_read on public.notifications;
create policy notifications_user_read on public.notifications for select to authenticated
  using (
    (status in ('sending', 'sent', 'failed') and sent_at is not null and in_app and (expires_at is null or expires_at > now()) and (
      target = 'all'
      or exists (select 1 from public.notification_recipients r where r.notification_id = notifications.id and r.user_id = auth.uid())
    ))
    or public.has_panel_perm('notifications')
  );

create or replace function public.my_notifications(p_limit int default 50)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := public._require_user(); v_since timestamptz;
begin
  select created_at - interval '30 days' into v_since from public.profiles where id = v_user;
  return coalesce((select jsonb_agg(x order by x.sent_at desc) from (
    select n.id, n.type, n.title, n.subtitle, n.body, n.icon, n.image_url, n.href, n.link_url, n.sent_at,
           (n.schedule_id is not null) as recurring, (r.read_at is not null) as read
      from public.notifications n
      left join public.notification_reads r on r.notification_id = n.id and r.user_id = v_user
     where n.status in ('sending', 'sent', 'failed') and n.sent_at is not null and n.sent_at >= v_since
       and n.in_app
       and (n.expires_at is null or n.expires_at > now())
       and (n.target = 'all' or exists (select 1 from public.notification_recipients rc where rc.notification_id = n.id and rc.user_id = v_user))
       and coalesce(r.hidden, false) = false
     order by n.sent_at desc
     limit least(greatest(coalesce(p_limit, 50), 1), 200)) x), '[]'::jsonb);
end $$;

-- -----------------------------------------------------------------------------
-- 2) Taslaklar
-- -----------------------------------------------------------------------------
create table if not exists public.notification_drafts (
  id uuid primary key default gen_random_uuid(),
  payload jsonb not null default '{}'::jsonb
    check (jsonb_typeof(payload) = 'object' and length(payload::text) <= 20000),
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists notification_drafts_updated_idx on public.notification_drafts (updated_at desc);
alter table public.notification_drafts enable row level security;

create or replace function public._notification_drafts_stamp()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.created_at := now();
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists notification_drafts_stamp on public.notification_drafts;
create trigger notification_drafts_stamp before insert or update on public.notification_drafts
  for each row execute function public._notification_drafts_stamp();

drop policy if exists notification_drafts_read on public.notification_drafts;
create policy notification_drafts_read on public.notification_drafts for select to authenticated
  using (public.has_panel_perm('notifications'));
drop policy if exists notification_drafts_write on public.notification_drafts;
create policy notification_drafts_write on public.notification_drafts for all to authenticated
  using (public.has_panel_perm('notifications', true)) with check (public.has_panel_perm('notifications', true));
revoke all on public.notification_drafts from anon, authenticated;
grant select, insert, update, delete on public.notification_drafts to authenticated;

-- -----------------------------------------------------------------------------
-- 3) Bildirim içeriği doğrulama (taslak hariç her yol buradan geçer)
-- -----------------------------------------------------------------------------
-- Kanonik payload: { type, title, subtitle?, message, image?, launchUrl?, linkUrl?,
--   saveInApp, target: all|segment|user, segment: {…}, expiresAt? }
create or replace function public._notif_payload_norm(p jsonb)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_type text := coalesce(nullif(p ->> 'type', ''), 'campaign');
  v_title text := btrim(coalesce(p ->> 'title', ''));
  v_sub text := nullif(btrim(coalesce(p ->> 'subtitle', '')), '');
  v_msg text := btrim(coalesce(p ->> 'message', ''));
  v_img text := nullif(btrim(coalesce(p ->> 'image', '')), '');
  v_href text := nullif(btrim(coalesce(p ->> 'launchUrl', '')), '');
  v_link text := nullif(btrim(coalesce(p ->> 'linkUrl', '')), '');
  v_target text := coalesce(nullif(p ->> 'target', ''), 'all');
  v_seg jsonb := coalesce(p -> 'segment', '{}'::jsonb);
  v_exp timestamptz;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'Geçersiz bildirim içeriği';
  end if;
  if v_type not in ('campaign', 'loyalty', 'game', 'system') then
    raise exception 'Geçersiz bildirim türü';
  end if;
  if char_length(v_title) not between 1 and 120 then
    raise exception 'Başlık 1–120 karakter olmalı';
  end if;
  if char_length(v_msg) not between 1 and 500 then
    raise exception 'Mesaj 1–500 karakter olmalı';
  end if;
  if v_sub is not null and char_length(v_sub) > 80 then
    raise exception 'Alt başlık en fazla 80 karakter olabilir';
  end if;
  if v_img is not null and v_img !~ '^https://' then
    raise exception 'Görsel adresi https:// ile başlamalı';
  end if;
  if not public.valid_href(v_href) then
    raise exception 'Geçersiz hedef ekran';
  end if;
  if v_link is not null and (char_length(v_link) > 500 or v_link !~ '^https://[^\s<>]+$') then
    raise exception 'Web bağlantısı https:// ile başlamalı';
  end if;
  if v_target not in ('all', 'segment', 'user') then
    raise exception 'Geçersiz hedef kitle';
  end if;
  if jsonb_typeof(v_seg) <> 'object' then
    raise exception 'Geçersiz hedef kitle ölçütü';
  end if;
  if v_target = 'all' then
    v_seg := '{}'::jsonb;
  elsif v_target = 'user' then
    if jsonb_typeof(v_seg -> 'user_ids') is distinct from 'array' or jsonb_array_length(v_seg -> 'user_ids') = 0 then
      raise exception 'En az bir kişi seç';
    end if;
    v_seg := jsonb_build_object('user_ids', v_seg -> 'user_ids');
  end if;
  if coalesce(p ->> 'expiresAt', '') <> '' then
    begin
      v_exp := (p ->> 'expiresAt')::timestamptz;
    exception when others then
      raise exception 'Geçersiz bitiş zamanı';
    end;
  end if;
  return jsonb_strip_nulls(jsonb_build_object(
    'type', v_type, 'title', v_title, 'subtitle', v_sub, 'message', v_msg, 'image', v_img,
    'launchUrl', v_href, 'linkUrl', v_link,
    'saveInApp', coalesce((p ->> 'saveInApp')::boolean, true),
    'target', v_target, 'segment', v_seg, 'expiresAt', v_exp));
end $$;

-- Payload'dan gönderilmeye hazır (status = draft) notifications satırı.
create or replace function public._notification_insert(p jsonb, p_creator uuid, p_schedule uuid default null,
  p_key text default null, p_test boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_exp timestamptz := nullif(p ->> 'expiresAt', '')::timestamptz;
begin
  insert into public.notifications (type, title, subtitle, body, image_url, href, link_url, target, segment, send_push,
                                    in_app, is_test, send_key, schedule_id, expires_at, status, created_by)
  values (p ->> 'type', p ->> 'title', p ->> 'subtitle', p ->> 'message', p ->> 'image', p ->> 'launchUrl', p ->> 'linkUrl',
          p ->> 'target', coalesce(p -> 'segment', '{}'::jsonb), true,
          coalesce((p ->> 'saveInApp')::boolean, true), p_test, p_key, p_schedule,
          case when v_exp > now() then v_exp end, 'draft', p_creator)
  returning id into v_id;
  return v_id;
end $$;

-- -----------------------------------------------------------------------------
-- 4) Planlar (tek seferlik + tekrarlayan)
-- -----------------------------------------------------------------------------
create table if not exists public.notification_schedules (
  id uuid primary key default gen_random_uuid(),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and length(payload::text) <= 20000),
  send_at timestamptz not null,
  recurrence jsonb,
  status text not null default 'pending' check (status in ('pending', 'paused', 'sending', 'sent', 'failed', 'cancelled')),
  result jsonb,
  run_count int not null default 0,
  fail_streak int not null default 0,
  last_run_at timestamptz,
  claimed_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists notification_schedules_due_idx on public.notification_schedules (send_at) where status = 'pending';
alter table public.notification_schedules enable row level security;

alter table public.notifications
  add column if not exists schedule_id uuid references public.notification_schedules (id) on delete set null;
create index if not exists notifications_schedule_idx on public.notifications (schedule_id) where schedule_id is not null;

drop policy if exists notification_schedules_read on public.notification_schedules;
create policy notification_schedules_read on public.notification_schedules for select to authenticated
  using (public.has_panel_perm('notifications'));
-- Panel doğrudan yalnız durum değiştirir (duraklat / sürdür / iptal); içerik
-- notification_compose ile yazılır. Bekçi tetikleyici sayaçları korur.
drop policy if exists notification_schedules_update on public.notification_schedules;
create policy notification_schedules_update on public.notification_schedules for update to authenticated
  using (public.has_panel_perm('notifications', true)) with check (public.has_panel_perm('notifications', true));
revoke all on public.notification_schedules from anon, authenticated;
grant select on public.notification_schedules to authenticated;
grant update (status) on public.notification_schedules to authenticated;

-- Tekrar kuralını doğrular ve normalize eder (fazla anahtarları atar).
create or replace function public._notif_recurrence_norm(r jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare f text; t text; v_days int[]; d int; m int; c int; u date; s date; outj jsonb;
begin
  if r is null or jsonb_typeof(r) <> 'object' then
    raise exception 'Geçersiz tekrar kuralı';
  end if;
  f := r ->> 'freq';
  t := coalesce(r ->> 'time', '');
  if f is null or f not in ('daily', 'weekly', 'monthly', 'yearly') then
    raise exception 'Geçersiz tekrar sıklığı';
  end if;
  if t !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    raise exception 'Geçersiz saat (SS:DD olmalı)';
  end if;
  outj := jsonb_build_object('freq', f, 'time', t);
  if f = 'weekly' then
    if jsonb_typeof(r -> 'days') is distinct from 'array'
       or exists (select 1 from jsonb_array_elements_text(r -> 'days') x where x !~ '^[1-7]$') then
      raise exception 'Haftalık tekrar için geçerli gün(ler) seç';
    end if;
    select array_agg(distinct x::int order by x::int) into v_days from jsonb_array_elements_text(r -> 'days') x;
    if v_days is null then
      raise exception 'Haftalık tekrar için en az bir gün seç';
    end if;
    outj := outj || jsonb_build_object('days', to_jsonb(v_days));
  elsif f in ('monthly', 'yearly') then
    if coalesce(r ->> 'day', '') !~ '^[0-9]{1,2}$' then
      raise exception 'Tekrar için ayın gününü seç';
    end if;
    d := (r ->> 'day')::int;
    if d not between 1 and 31 then
      raise exception 'Ayın günü 1–31 arasında olmalı';
    end if;
    outj := outj || jsonb_build_object('day', d);
    if f = 'yearly' then
      if coalesce(r ->> 'month', '') !~ '^[0-9]{1,2}$' then
        raise exception 'Yıllık tekrar için ayı seç';
      end if;
      m := (r ->> 'month')::int;
      if m not between 1 and 12 then
        raise exception 'Ay 1–12 arasında olmalı';
      end if;
      outj := outj || jsonb_build_object('month', m);
    end if;
  end if;
  if coalesce(r ->> 'start', '') <> '' then
    begin
      s := (r ->> 'start')::date;
    exception when others then
      raise exception 'Geçersiz başlangıç tarihi';
    end;
    outj := outj || jsonb_build_object('start', to_char(s, 'YYYY-MM-DD'));
  end if;
  if coalesce(r ->> 'until', '') <> '' then
    begin
      u := (r ->> 'until')::date;
    exception when others then
      raise exception 'Geçersiz bitiş tarihi';
    end;
    outj := outj || jsonb_build_object('until', to_char(u, 'YYYY-MM-DD'));
  end if;
  if coalesce(r ->> 'count', '') <> '' then
    if (r ->> 'count') !~ '^[0-9]{1,4}$' then
      raise exception 'Geçersiz gönderim sayısı';
    end if;
    c := (r ->> 'count')::int;
    if c not between 1 and 1000 then
      raise exception 'Gönderim sayısı 1–1000 arasında olmalı';
    end if;
    outj := outj || jsonb_build_object('count', c);
  end if;
  return outj;
end $$;

-- p_after'dan SONRAKİ ilk gönderim anı (Türkiye saatiyle). until geçildiyse ya da
-- ~13 ay içinde uyan gün yoksa null. count'u çağıran uygular.
create or replace function public.notification_next_run(r jsonb, p_after timestamptz)
returns timestamptz language plpgsql stable set search_path = '' as $$
declare
  tz constant text := 'Europe/Istanbul';
  d date := greatest((p_after at time zone tz)::date, coalesce(nullif(r ->> 'start', '')::date, '-infinity'::date));
  tm time := (r ->> 'time')::time;
  until_d date := nullif(r ->> 'until', '')::date;
  cand timestamptz; hit boolean; last_d int; i int;
begin
  for i in 0..400 loop
    if until_d is not null and d > until_d then
      return null;
    end if;
    last_d := extract(day from (date_trunc('month', d) + interval '1 month - 1 day'))::int;
    hit := case r ->> 'freq'
             when 'daily' then true
             when 'weekly' then (r -> 'days') @> to_jsonb(extract(isodow from d)::int)
             when 'monthly' then extract(day from d)::int = least((r ->> 'day')::int, last_d)
             when 'yearly' then extract(month from d)::int = (r ->> 'month')::int
                                and extract(day from d)::int = least((r ->> 'day')::int, last_d)
             else false
           end;
    if hit then
      cand := (d + tm) at time zone tz;
      if cand > p_after then
        return cand;
      end if;
    end if;
    d := d + 1;
  end loop;
  return null;
end $$;

-- Panel önizlemesi: kuralın önümüzdeki en çok 10 gönderimi (count dahil).
create or replace function public.notification_preview_runs(p_recurrence jsonb, p_n int default 5)
returns timestamptz[] language plpgsql stable security definer set search_path = '' as $$
declare r jsonb; t timestamptz := now(); outa timestamptz[] := '{}'; i int;
begin
  perform public._need('notifications');
  r := public._notif_recurrence_norm(p_recurrence);
  for i in 1..least(greatest(coalesce(p_n, 5), 1), 10) loop
    exit when (r ? 'count') and i > (r ->> 'count')::int;
    t := public.notification_next_run(r, t);
    exit when t is null;
    outa := outa || t;
  end loop;
  return outa;
end $$;

-- Panelden (authenticated, RLS) yapılan değişikliklerin bekçisi + tekrarlayan
-- planlarda send_at hesabı. Sunucu fonksiyonları (security definer) ayrıcalıklıdır.
create or replace function public._notification_schedules_guard()
returns trigger language plpgsql set search_path = '' as $$
declare privileged boolean := current_user not in ('authenticated', 'anon');
begin
  if not privileged then
    if tg_op = 'INSERT' then
      raise exception 'Planlar notification_compose ile oluşturulur';
    end if;
    if old.status in ('sending', 'sent', 'cancelled') then
      raise exception 'Bu plan artık değiştirilemez';
    end if;
    if new.status not in ('pending', 'paused', 'cancelled') then
      raise exception 'Geçersiz durum';
    end if;
    new.payload := old.payload;
    new.recurrence := old.recurrence;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.run_count := old.run_count;
    new.last_run_at := old.last_run_at;
    new.result := old.result;
    new.claimed_at := old.claimed_at;
    new.fail_streak := case when old.status in ('paused', 'failed') and new.status = 'pending' then 0 else old.fail_streak end;
    if new.status = 'pending' and old.status in ('paused', 'failed') and old.recurrence is null then
      -- Tek seferlik plan sürdürülemez (zamanı geçmiş olabilir): panelden düzenlenip yeniden zamanlanır.
      raise exception 'Tek seferlik plan sürdürülemez; düzenleyip yeniden zamanla';
    end if;
    new.updated_by := auth.uid();
  end if;

  if new.status = 'paused' and new.recurrence is null then
    raise exception 'Yalnızca tekrarlayan planlar duraklatılabilir';
  end if;

  if new.recurrence is not null then
    new.recurrence := public._notif_recurrence_norm(new.recurrence);
    if (new.recurrence ? 'count') and new.run_count >= (new.recurrence ->> 'count')::int and new.status = 'pending' then
      raise exception 'Bu plan gönderim sayısı sınırına zaten ulaştı (%)', new.run_count;
    end if;
    -- İlk kurulum, kural değişikliği ya da duraklatma/hatadan dönüş → sonraki
    -- gönderimi ŞİMDİDEN hesapla (geçmişteki bir tur birden gönderilmesin).
    if new.status = 'pending' and (tg_op = 'INSERT' or old.recurrence is distinct from new.recurrence
                                   or old.status in ('paused', 'failed')) then
      new.send_at := public.notification_next_run(new.recurrence, now());
      if new.send_at is null then
        raise exception 'Bu tekrar kuralına göre ileride gönderim yok (bitiş tarihini kontrol et)';
      end if;
    end if;
    if tg_op = 'UPDATE' and old.recurrence is distinct from new.recurrence then
      new.fail_streak := 0;
    end if;
  end if;

  if new.send_at is null then
    raise exception 'Gönderim zamanı gerekli';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists notification_schedules_guard on public.notification_schedules;
create trigger notification_schedules_guard before insert or update on public.notification_schedules
  for each row execute function public._notification_schedules_guard();
drop trigger if exists notification_schedules_audit on public.notification_schedules;
create trigger notification_schedules_audit after insert or update or delete on public.notification_schedules
  for each row execute function public.audit_row_change();

-- Bir gönderim turunu kapatır (send-notification çağırır). p_outcome: sent | skipped | failed
create or replace function public.complete_notification_schedule(p_id uuid, p_outcome text, p_result jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.notification_schedules; res jsonb; runs int; streak int; nxt timestamptz; v_done boolean;
begin
  if p_outcome not in ('sent', 'skipped', 'failed') then
    raise exception 'Geçersiz sonuç: %', p_outcome;
  end if;
  select * into r from public.notification_schedules where id = p_id for update;
  if not found or r.status <> 'sending' then
    return;
  end if;
  res := coalesce(p_result, '{}'::jsonb) || jsonb_build_object('outcome', p_outcome, 'at', now(), 'for', r.send_at);
  runs := r.run_count + case when p_outcome = 'sent' then 1 else 0 end;
  streak := case when p_outcome = 'failed' then r.fail_streak + 1 else 0 end;

  if r.recurrence is null then
    update public.notification_schedules
       set status = case when p_outcome = 'failed' then 'failed' else 'sent' end,
           result = res, run_count = runs, fail_streak = streak, last_run_at = now(), claimed_at = null
     where id = p_id;
    return;
  end if;

  nxt := public.notification_next_run(r.recurrence, greatest(now(), r.send_at));
  v_done := nxt is null or ((r.recurrence ? 'count') and runs >= (r.recurrence ->> 'count')::int);
  update public.notification_schedules
     set status = case when streak >= 3 then 'failed' when v_done then 'sent' else 'pending' end,
         send_at = case when streak < 3 and not v_done then nxt else r.send_at end,
         result = res, run_count = runs, fail_streak = streak, last_run_at = now(), claimed_at = null
   where id = p_id;
end $$;

-- Vadesi gelenleri ATOMİK olarak "sending"e çeker (SKIP LOCKED: iki çağrı aynı
-- anda gelse de bir tur iki kez gitmez). 10 dk'dan uzun "sending" → hata;
-- 6 saatten fazla kaçırılan tekrar turu atlanır.
create or replace function public.claim_due_notification_schedules(p_limit int default 5)
returns setof public.notification_schedules language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  for v_id in
    select id from public.notification_schedules
     where status = 'sending' and coalesce(claimed_at, send_at) < now() - interval '10 minutes'
     for update skip locked
  loop
    perform public.complete_notification_schedule(v_id, 'failed', '{"error":"zaman aşımı"}'::jsonb);
  end loop;

  for v_id in
    select id from public.notification_schedules
     where status = 'pending' and recurrence is not null and send_at < now() - interval '6 hours'
     for update skip locked
  loop
    update public.notification_schedules set status = 'sending', claimed_at = now() where id = v_id;
    perform public.complete_notification_schedule(v_id, 'skipped',
      '{"error":"Gönderim zamanı kaçırıldı; sonraki tekrara geçildi"}'::jsonb);
  end loop;

  return query
  update public.notification_schedules s
     set status = 'sending', claimed_at = now()
   where s.id in (
     select id from public.notification_schedules
      where status = 'pending' and send_at <= now()
      order by send_at
      limit greatest(1, least(coalesce(p_limit, 5), 20))
      for update skip locked)
  returning s.*;
end $$;

-- Planın bir turu: bildirim satırını üretir ve yayımlar (hedef kitle o anda hesaplanır).
-- Boş kitle → { ok:false, code:'empty' } (tur atlanır).
create or replace function public.notification_schedule_materialize(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.notification_schedules; p jsonb; v_id uuid; v_pub jsonb;
begin
  select * into s from public.notification_schedules where id = p_id;
  if not found or s.status <> 'sending' then
    return jsonb_build_object('ok', false, 'code', 'invalid_status');
  end if;
  begin
    p := public._notif_payload_norm(s.payload);
  exception when others then
    return jsonb_build_object('ok', false, 'code', 'invalid', 'error', sqlerrm);
  end;
  -- Tekrarlayan planda sabit bir bitiş anı geçmişte kalır: her turda yok sayılır.
  if s.recurrence is not null then
    p := p - 'expiresAt';
  end if;
  if p ->> 'target' <> 'all' and not exists (
       select 1 from public.segment_user_ids(
         case when p ->> 'target' = 'user' then jsonb_build_object('user_ids', p -> 'segment' -> 'user_ids') else p -> 'segment' end)) then
    return jsonb_build_object('ok', false, 'code', 'empty', 'error', 'Hedef kitlede kimse yok; bu tur atlandı');
  end if;
  v_id := public._notification_insert(p, s.created_by, s.id);
  v_pub := public.notification_publish(v_id);
  return v_pub || jsonb_build_object('id', v_id);
end $$;

-- -----------------------------------------------------------------------------
-- 5) Panelin yazma yolu
-- -----------------------------------------------------------------------------
-- p_send_at null ve p_recurrence null → HEMEN: satır yazılır ({ id } döner), yayın + push
--   send-notification'da. p_key: aynı anahtarla ikinci çağrı → { duplicate: true }.
-- p_send_at → ileri tarihli tek gönderim · p_recurrence → tekrarlayan plan.
-- p_schedule → mevcut planı güncelle (beklemede / duraklatılmış / hatalı).
-- p_draft → başarıda taslak silinir.
create or replace function public.notification_compose(p_payload jsonb, p_send_at timestamptz default null,
  p_recurrence jsonb default null, p_schedule uuid default null, p_draft uuid default null, p_key text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p jsonb; v_id uuid; s public.notification_schedules; n public.notifications;
begin
  perform public._need('notifications', true);
  p := public._notif_payload_norm(p_payload);

  if p_schedule is not null or p_send_at is not null or p_recurrence is not null then
    if p_recurrence is null then
      if p_send_at is null or p_send_at < now() + interval '1 minute' then
        return jsonb_build_object('ok', false, 'code', 'too_soon');
      end if;
      if p_send_at > now() + interval '90 days' then
        return jsonb_build_object('ok', false, 'code', 'too_far');
      end if;
    end if;
    if p_schedule is not null then
      select * into s from public.notification_schedules where id = p_schedule for update;
      if not found or s.status not in ('pending', 'paused', 'failed') then
        return jsonb_build_object('ok', false, 'code', 'schedule_locked');
      end if;
      update public.notification_schedules
         set payload = p,
             recurrence = p_recurrence,
             send_at = coalesce(p_send_at, s.send_at),
             -- kural/zaman değişince sonraki tur yeniden hesaplansın
             status = case when s.status = 'paused' and p_recurrence is not null then 'paused' else 'pending' end,
             fail_streak = 0,
             updated_by = auth.uid()
       where id = p_schedule
       returning * into s;
      -- Kural aynı kaldıysa (yalnız içerik değişti) ve plan hatadan dönüyorsa send_at'i tazele.
      if s.recurrence is not null and s.status = 'pending' and s.send_at <= now() then
        update public.notification_schedules set send_at = public.notification_next_run(s.recurrence, now())
         where id = p_schedule returning * into s;
      end if;
    else
      insert into public.notification_schedules (payload, recurrence, send_at, created_by, updated_by)
      values (p, p_recurrence, coalesce(p_send_at, now() + interval '1 minute'), auth.uid(), auth.uid())
      returning * into s;
    end if;
    if p_draft is not null then
      delete from public.notification_drafts where id = p_draft;
    end if;
    perform public.log_admin_action(case when p_schedule is null then 'notification_schedule' else 'notification_schedule_update' end,
      'notification_schedule', s.id::text, jsonb_build_object('recurrence', s.recurrence, 'send_at', s.send_at));
    return jsonb_build_object('ok', true, 'scheduled', true, 'id', s.id, 'send_at', s.send_at, 'status', s.status);
  end if;

  -- Hemen gönderim
  if p_key is not null then
    select * into n from public.notifications where send_key = p_key;
    if found then
      if n.status in ('sending', 'sent') then
        return jsonb_build_object('ok', true, 'duplicate', true, 'id', n.id);
      end if;
      return jsonb_build_object('ok', true, 'id', n.id);
    end if;
  end if;
  v_id := public._notification_insert(p, auth.uid(), null, p_key);
  if p_draft is not null then
    delete from public.notification_drafts where id = p_draft;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

-- "Önce kendine dene": yalnız deneme alıcısına (boş = panel kullanıcısının kendisi)
-- uygulama içi satır + push. Panel geçmişinde görünmez (is_test).
create or replace function public.notification_test_create(p_payload jsonb, p_email text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p jsonb; v_user uuid; v_email text := lower(btrim(coalesce(p_email, ''))); v_id uuid; v_devices int;
begin
  perform public._need('notifications', true);
  p := public._notif_payload_norm(p_payload);
  if v_email <> '' then
    select id into v_user from public.profiles where lower(email) = v_email and is_active limit 1;
    if v_user is null then
      return jsonb_build_object('ok', false, 'code', 'test_user_not_found');
    end if;
  else
    v_user := auth.uid();
  end if;
  p := p || jsonb_build_object('target', 'user', 'segment', jsonb_build_object('user_ids', jsonb_build_array(v_user)));
  v_id := public._notification_insert(p, auth.uid(), null, null, true);
  insert into public.notification_recipients (notification_id, user_id) values (v_id, v_user);
  update public.notifications set status = 'sending', sent_at = now(), recipient_count = 1 where id = v_id;
  select count(*) into v_devices from public.push_tokens t where t.user_id = v_user and t.is_active;
  return jsonb_build_object('ok', true, 'id', v_id, 'user_id', v_user, 'devices', v_devices,
    'test_email', nullif(v_email, ''));
end $$;

-- -----------------------------------------------------------------------------
-- 6) Eski taslak / zamanlanmış satırların taşınması
-- -----------------------------------------------------------------------------
insert into public.notification_drafts (payload, created_by, updated_by, created_at, updated_at)
select jsonb_strip_nulls(jsonb_build_object(
         'type', n.type, 'title', n.title, 'message', n.body, 'image', n.image_url, 'launchUrl', n.href,
         'saveInApp', true, 'legacyTarget', n.target, 'legacySegment', n.segment,
         'expiresAt', n.expires_at,
         'timing', case when n.scheduled_at is not null then jsonb_build_object('mode', 'later', 'sendAt', n.scheduled_at) end)),
       n.created_by, n.created_by, n.created_at, n.updated_at
  from public.notifications n
 where n.status = 'draft' and n.created_by is not null;

insert into public.notification_schedules (payload, send_at, status, created_by, updated_by, created_at)
select jsonb_strip_nulls(jsonb_build_object(
         'type', n.type, 'title', n.title, 'message', n.body, 'image', n.image_url, 'launchUrl', n.href,
         'saveInApp', true, 'target', n.target, 'segment', n.segment, 'expiresAt', n.expires_at)),
       n.scheduled_at, 'pending', n.created_by, n.created_by, n.created_at
  from public.notifications n
 where n.status = 'scheduled' and n.scheduled_at is not null and n.created_by is not null;

-- (İçerik Takvimi'nin sunucuda yazdığı 'scheduled' satırlar — created_by boş — yerinde kalır;
--  eski dispatch yolu onları göndermeye devam eder.)
delete from public.notifications
 where created_by is not null and (status = 'draft' or (status = 'scheduled' and scheduled_at is not null));

-- -----------------------------------------------------------------------------
-- 7) Zamanlayıcı: yeni planları da uyandırır
-- -----------------------------------------------------------------------------
create or replace function public.dispatch_due_notifications()
returns void language plpgsql security definer set search_path = '' as $$
declare v_url text; v_secret text;
begin
  if not exists (select 1 from public.notifications n where n.status = 'scheduled' and n.scheduled_at <= now())
     and not exists (select 1 from public.push_queue q where q.processed_at is null)
     and not exists (select 1 from public.notifications n where n.status = 'sending' and n.sent_at < now() - interval '2 minutes')
     and not exists (select 1 from public.notification_schedules s where s.status = 'pending' and s.send_at <= now())
     and not exists (select 1 from public.notification_schedules s
                      where s.status = 'sending' and coalesce(s.claimed_at, s.send_at) < now() - interval '10 minutes') then
    return;
  end if;
  begin
    execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'project_url'$q$ into v_url;
    execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'$q$ into v_secret;
  exception when others then
    return;
  end;
  if v_url is null or v_secret is null then
    return;
  end if;
  execute 'select net.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := 30000)'
    using v_url || '/functions/v1/send-notification',
          jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
          jsonb_build_object('mode', 'dispatch');
end $$;

-- =============================================================================
-- GÖRÜŞ & ÖNERİ
-- =============================================================================
alter table public.feedback_threads alter column rating drop not null;
alter table public.feedback_threads add column if not exists kind text not null default 'user' check (kind in ('user', 'admin'));
alter table public.feedback_threads add column if not exists started_by uuid references auth.users (id) on delete set null;
-- Kullanıcının açtığı görüşte puan zorunlu kalır.
alter table public.feedback_threads drop constraint if exists feedback_threads_rating_kind_chk;
alter table public.feedback_threads add constraint feedback_threads_rating_kind_chk check (kind = 'admin' or rating is not null);

-- Panelden müşteriye konuşma başlat. Müşterinin açık bir yönetici sohbeti varsa
-- mesaj ona eklenir (dağınıklık olmasın). Uygulama içi bildirim + push.
create or replace function public.feedback_admin_start(p_user uuid, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_text text := btrim(coalesce(p_body, '')); v_id uuid; v_new boolean := false;
begin
  perform public._need('feedback', true);
  if v_text = '' then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if char_length(v_text) > 2000 then
    return jsonb_build_object('ok', false, 'code', 'too_long');
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_user and p.is_active and p.role = 'customer') then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  select t.id into v_id from public.feedback_threads t
   where t.user_id = p_user and t.kind = 'admin' and t.status <> 'closed'
   order by t.last_message_at desc limit 1
   for update;
  if v_id is null then
    insert into public.feedback_threads (user_id, rating, kind, started_by, status, unread_staff, unread_user)
    values (p_user, null, 'admin', auth.uid(), 'answered', false, true)
    returning id into v_id;
    v_new := true;
  end if;
  insert into public.feedback_messages (thread_id, sender, author_id, body) values (v_id, 'staff', auth.uid(), v_text);
  update public.feedback_threads
     set status = 'answered', unread_staff = false, unread_user = true, last_message_at = now()
   where id = v_id;
  perform public.notify_user(p_user, 'system', 'Serenity''den bir mesajın var', left(v_text, 140), '/feedback');
  perform public.log_admin_action('feedback_start', 'feedback_thread', v_id::text, jsonb_build_object('user', p_user, 'new', v_new));
  return jsonb_build_object('ok', true, 'thread_id', v_id, 'new_thread', v_new);
end $$;

create or replace function public.feedback_admin_delete_thread(p_thread uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public._need('feedback', true);
  delete from public.feedback_threads where id = p_thread;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  perform public.log_admin_action('feedback_delete', 'feedback_thread', p_thread::text, '{}'::jsonb);
  return jsonb_build_object('ok', true);
end $$;

-- Tek mesajı sil (yanlış gönderilen yanıt ya da uygunsuz içerik).
create or replace function public.feedback_admin_delete_message(p_id bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_thread uuid;
begin
  perform public._need('feedback', true);
  delete from public.feedback_messages where id = p_id returning thread_id into v_thread;
  if v_thread is null then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  update public.feedback_threads t
     set last_message_at = coalesce((select max(m.created_at) from public.feedback_messages m where m.thread_id = v_thread), t.created_at)
   where t.id = v_thread;
  perform public.log_admin_action('feedback_message_delete', 'feedback_thread', v_thread::text, jsonb_build_object('message', p_id));
  return jsonb_build_object('ok', true, 'thread_id', v_thread);
end $$;

-- Yeni mesaj: alıcı arama (ad / üye numarası / e-posta). E-posta maskelenir.
create or replace function public.feedback_user_search(p_query text, p_limit int default 8)
returns table (id uuid, name text, member_code text, email_hint text)
language plpgsql stable security definer set search_path = '' as $$
declare q text := btrim(coalesce(p_query, ''));
begin
  perform public._need('feedback', true);
  if length(q) < 2 then
    return;
  end if;
  q := replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_');
  return query
  select p.id, trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), p.member_code,
         case when p.email is null then null else left(p.email, 2) || '***@' || split_part(p.email, '@', 2) end
    from public.profiles p
   where p.role = 'customer' and p.is_active
     and (p.member_code = q or p.first_name ilike q || '%' or p.last_name ilike q || '%'
          or (p.first_name || ' ' || coalesce(p.last_name, '')) ilike '%' || q || '%' or p.email ilike q || '%')
   order by p.first_name
   limit least(greatest(coalesce(p_limit, 8), 1), 20);
end $$;

-- Sohbet başlığındaki "Son görülme" (uygulamanın son açılışı).
create or replace function public.feedback_peer_info(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._need('feedback');
  return (select jsonb_build_object('last_seen_at', p.last_seen_at, 'email_hint',
            case when p.email is null then null else left(p.email, 2) || '***@' || split_part(p.email, '@', 2) end)
            from public.profiles p where p.id = p_user);
end $$;

-- Uygulama: görüşlerim (yönetici sohbetleri dahil; kind + mesaj kimliği).
create or replace function public.my_feedback()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := public._require_user();
begin
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', t.id, 'kind', t.kind, 'rating', t.rating, 'topics', t.topics, 'status', t.status, 'unread', t.unread_user,
      'created_at', t.created_at, 'last_message_at', t.last_message_at,
      'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'sender', m.sender, 'body', m.body, 'at', m.created_at) order by m.created_at)
                             from public.feedback_messages m where m.thread_id = t.id), '[]'::jsonb)
    ) order by t.last_message_at desc) from public.feedback_threads t where t.user_id = v_user), '[]'::jsonb);
end $$;

-- 30 gün saklama: 30 günden eski mesajlar ve son hareketi 30 günden eski konuşmalar silinir.
create or replace function public.feedback_purge_old()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_cutoff timestamptz := now() - interval '30 days'; v_msgs int; v_threads int;
begin
  delete from public.feedback_messages where created_at < v_cutoff;
  get diagnostics v_msgs = row_count;
  delete from public.feedback_threads where last_message_at < v_cutoff;
  get diagnostics v_threads = row_count;
  return jsonb_build_object('messages_deleted', v_msgs, 'threads_deleted', v_threads);
end $$;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    -- 00:30 UTC = 03:30 TSİ
    perform cron.schedule('serenity-feedback-retention', '30 0 * * *', 'select public.feedback_purge_old()');
  end if;
end $$;

-- =============================================================================
-- Fonksiyon yetkileri
-- =============================================================================
revoke execute on function
  public._notif_payload_norm(jsonb),
  public._notification_insert(jsonb, uuid, uuid, text, boolean),
  public._notif_recurrence_norm(jsonb),
  public.notification_next_run(jsonb, timestamptz),
  public.notification_preview_runs(jsonb, int),
  public._notification_schedules_guard(),
  public._notification_drafts_stamp(),
  public.complete_notification_schedule(uuid, text, jsonb),
  public.claim_due_notification_schedules(int),
  public.notification_schedule_materialize(uuid),
  public.notification_compose(jsonb, timestamptz, jsonb, uuid, uuid, text),
  public.notification_test_create(jsonb, text),
  public.my_notifications(int),
  public.dispatch_due_notifications(),
  public.feedback_admin_start(uuid, text),
  public.feedback_admin_delete_thread(uuid),
  public.feedback_admin_delete_message(bigint),
  public.feedback_user_search(text, int),
  public.feedback_peer_info(uuid),
  public.my_feedback(),
  public.feedback_purge_old()
from public, anon, authenticated;

grant execute on function
  public._notif_payload_norm(jsonb),
  public._notification_insert(jsonb, uuid, uuid, text, boolean),
  public._notif_recurrence_norm(jsonb),
  public.notification_next_run(jsonb, timestamptz),
  public.notification_preview_runs(jsonb, int),
  public.complete_notification_schedule(uuid, text, jsonb),
  public.claim_due_notification_schedules(int),
  public.notification_schedule_materialize(uuid),
  public.notification_compose(jsonb, timestamptz, jsonb, uuid, uuid, text),
  public.notification_test_create(jsonb, text),
  public.my_notifications(int),
  public.dispatch_due_notifications(),
  public.feedback_admin_start(uuid, text),
  public.feedback_admin_delete_thread(uuid),
  public.feedback_admin_delete_message(bigint),
  public.feedback_user_search(text, int),
  public.feedback_peer_info(uuid),
  public.my_feedback(),
  public.feedback_purge_old()
to service_role;

-- Bekçi tetikleyicisi (panel kullanıcısı adına çalışır) normalize/sonraki-tur hesabını çağırır.
grant execute on function public._notif_recurrence_norm(jsonb), public.notification_next_run(jsonb, timestamptz) to authenticated;

-- Panel
grant execute on function
  public.notification_preview_runs(jsonb, int),
  public.notification_compose(jsonb, timestamptz, jsonb, uuid, uuid, text),
  public.notification_test_create(jsonb, text),
  public.feedback_admin_start(uuid, text),
  public.feedback_admin_delete_thread(uuid),
  public.feedback_admin_delete_message(bigint),
  public.feedback_user_search(text, int),
  public.feedback_peer_info(uuid)
to authenticated;

-- Mobil uygulama
grant execute on function public.my_notifications(int), public.my_feedback() to authenticated;
