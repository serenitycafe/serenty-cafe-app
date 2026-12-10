-- =============================================================================
-- Sadakat ödül ürünü panelden değiştirilebilir ("kahve" → "bira" / "çay" / …)
-- =============================================================================
-- Ayar: app_settings['loyalty.item'] (is_public): { name, acc, dat, loc, abl, gen, ins, plural,
--   poss2, poss2_acc, poss3, emoji }. Boş/eksik form `name` üzerinden Türkçe ses uyumuyla
--   türetilir; `name` de yoksa varsayılan "kahve" formları kullanılır (mobil src/lib/loyaltyItem.js
--   ile aynı algoritma).
--
--   public.loyalty_item(p_form default 'name')  → tek form; 'Name', 'Acc' … büyük harfle başlarsa
--                                                 ilk harf Türkçe kurala göre büyütülür (i→İ, ı→I).
--   public.loyalty_item_fill(p_text)            → {urun}, {urun.acc} … {urun.emoji}, {Urun…} doldurur;
--                                                 bilinmeyen yer tutucu olduğu gibi kalır.
--
-- Bildirimler: notifications satırı yayın durumuna ('sending' / 'sent') geçtiği anda (INSERT ya da
--   UPDATE) title/subtitle/body içindeki {urun…} yer tutucuları doldurulur (tetikleyici). Böylece
--   notify_user, notification_publish, dispatch, otomasyon, akıllı/AI kampanyaları, doğum günü ve
--   panelden yazılan tüm bildirimler + push'lar aynı yoldan geçer. Taslak/plan satırları yer tutucuyu
--   korur (panelde düzenlenebilir).
--
-- Sunucu metinleri: ödül ürününden söz eden fonksiyonlar EN SON tanımlarından birebir kopyalanıp
--   yalnız metinleri değiştirildi (create or replace → mevcut yetkiler korunur).
--
-- Tekrar çalıştırmak güvenlidir (insert … on conflict do nothing, create or replace, guarded update).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) Ayar (varsayılan: kahve). Panelin değerini ezmez.
-- -----------------------------------------------------------------------------
insert into public.app_settings (key, value, is_public, description) values
  ('loyalty.item', '{"name":"kahve","acc":"kahveyi","dat":"kahveye","loc":"kahvede","abl":"kahveden",
     "gen":"kahvenin","ins":"kahveyle","plural":"kahveler","poss2":"kahven","poss2_acc":"kahveni",
     "poss3":"kahvesi","emoji":"☕"}'::jsonb, true,
   'Sadakat ödül ürünü: ad ve Türkçe çekimleri (boş form addan türetilir)')
on conflict (key) do nothing;

-- -----------------------------------------------------------------------------
-- 2) Yardımcılar
-- -----------------------------------------------------------------------------
-- İlk harfi Türkçe kurala göre büyüt (i→İ, ı→I).
create or replace function public._tr_cap(p text)
returns text language sql immutable set search_path = '' as $$
  select case when p is null or p = '' then p
              else case left(p, 1) when 'i' then 'İ' when 'ı' then 'I'
                     else upper(translate(left(p, 1), 'çğöşüâîû', 'ÇĞÖŞÜÂÎÛ')) end || substr(p, 2) end
$$;

-- Ham ayar değeri → tam form kümesi (elle girilen dolu formlar korunur, boşlar türetilir).
create or replace function public._loyalty_item_forms(p_raw jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  r jsonb := case jsonb_typeof(p_raw) when 'object' then p_raw
                                      when 'string' then jsonb_build_object('name', p_raw #>> '{}')
                                      else '{}'::jsonb end;
  v_name text;
  v_head text := '';
  w text;
  p text;
  v text;
  v_last text;
  v_ve boolean;
  i text;
  a text;
  d text;
  v_poss2 text;
  der jsonb;
  res jsonb;
  f text;
  m text;
begin
  -- Türkçe küçük harf: I→ı, İ→i (lower() Türkçe bilmez; Türkçe büyük harfler elle eşlenir).
  v_name := case when jsonb_typeof(r -> 'name') = 'string' then r ->> 'name' else '' end;
  v_name := lower(translate(v_name, 'IİÇĞÖŞÜÂÎÛ', 'ıiçğöşüâîû'));
  v_name := regexp_replace(regexp_replace(v_name, '^\s+|\s+$', '', 'g'), '\s+', ' ', 'g');
  if v_name = '' then
    return '{"name":"kahve","acc":"kahveyi","dat":"kahveye","loc":"kahvede","abl":"kahveden",
      "gen":"kahvenin","ins":"kahveyle","plural":"kahveler","poss2":"kahven","poss2_acc":"kahveni",
      "poss3":"kahvesi","emoji":"☕"}'::jsonb;
  end if;
  -- Çok kelimeli adlarda ekler son kelimeye gelir.
  if strpos(v_name, ' ') > 0 then
    w := regexp_replace(v_name, '^.* ', '');
    v_head := left(v_name, length(v_name) - length(w));
  else
    w := v_name;
  end if;
  p := translate(w, 'âîû', 'aiu');                                   -- şapkalı ünlüler uyumda düz sayılır
  v := right(regexp_replace(p, '[^aıoueiöü]', '', 'g'), 1);          -- son ünlü ('' = ünlü yok → ince)
  i := case when v = '' then 'i' when v in ('a', 'ı') then 'ı' when v in ('e', 'i') then 'i'
            when v in ('o', 'u') then 'u' else 'ü' end;
  a := case when v in ('a', 'ı', 'o', 'u') then 'a' else 'e' end;
  v_last := right(p, 1);
  v_ve := v_last <> '' and strpos('aıoueiöü', v_last) > 0;
  d := case when v_last <> '' and strpos('fstkçşhp', v_last) > 0 then 't' else 'd' end;
  v_poss2 := w || case when v_ve then '' else i end || 'n';
  der := jsonb_build_object(
    'acc', w || case when v_ve then 'y' else '' end || i,
    'dat', w || case when v_ve then 'y' else '' end || a,
    'loc', w || d || a,
    'abl', w || d || a || 'n',
    'gen', w || case when v_ve then 'n' else '' end || i || 'n',
    'ins', w || case when v_ve then 'y' else '' end || 'l' || a,
    'plural', w || 'l' || a || 'r',
    'poss2', v_poss2,
    'poss2_acc', v_poss2 || i,
    'poss3', w || case when v_ve then 's' else '' end || i);
  res := jsonb_build_object('name', v_name);
  foreach f in array array['acc', 'dat', 'loc', 'abl', 'gen', 'ins', 'plural', 'poss2', 'poss2_acc', 'poss3'] loop
    m := case when jsonb_typeof(r -> f) = 'string' then regexp_replace(r ->> f, '^\s+|\s+$', '', 'g') else '' end;
    res := res || jsonb_build_object(f, case when m <> '' then m else v_head || (der ->> f) end);
  end loop;
  m := case when jsonb_typeof(r -> 'emoji') = 'string' then regexp_replace(r ->> 'emoji', '^\s+|\s+$', '', 'g') else '' end;
  return res || jsonb_build_object('emoji', case when m <> '' then m else '☕' end);
end $$;

-- Tek form. Bilinmeyen form adı → name.
create or replace function public.loyalty_item(p_form text default 'name')
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  v jsonb := public._loyalty_item_forms(public.setting('loyalty.item'));
  s text;
begin
  s := coalesce(v ->> lower(coalesce(nullif(btrim(p_form), ''), 'name')), v ->> 'name');
  if coalesce(p_form, '') ~ '^[A-Z]' then
    s := public._tr_cap(s);
  end if;
  return s;
end $$;

-- Serbest metindeki {urun…}/{Urun…} yer tutucularını doldurur.
create or replace function public.loyalty_item_fill(p_text text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  v jsonb;
  m text[];
  s text := p_text;
  val text;
begin
  if p_text is null or p_text !~ '\{[Uu]run(\.[a-z0-9_]+)?\}' then
    return p_text;
  end if;
  v := public._loyalty_item_forms(public.setting('loyalty.item'));
  for m in select distinct x.m from regexp_matches(p_text, '\{([Uu])run(?:\.([a-z0-9_]+))?\}', 'g') as x(m) loop
    val := v ->> coalesce(m[2], 'name');
    continue when val is null;
    if m[1] = 'U' then
      val := public._tr_cap(val);
    end if;
    s := replace(s, '{' || m[1] || 'run' || coalesce('.' || m[2], '') || '}', val);
  end loop;
  return s;
end $$;

revoke all on function public._tr_cap(text), public._loyalty_item_forms(jsonb) from public, anon, authenticated;
grant execute on function public._tr_cap(text), public._loyalty_item_forms(jsonb) to service_role;
revoke all on function public.loyalty_item(text), public.loyalty_item_fill(text) from public;
grant execute on function public.loyalty_item(text), public.loyalty_item_fill(text) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3) Bildirim + push: yayına geçerken {urun…} doldurulur
-- -----------------------------------------------------------------------------
create or replace function public._notifications_fill_item()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('sending', 'sent') then
    new.title := left(public.loyalty_item_fill(new.title), 120);
    new.subtitle := left(public.loyalty_item_fill(new.subtitle), 80);
    new.body := left(public.loyalty_item_fill(new.body), 500);
  end if;
  return new;
end $$;
revoke all on function public._notifications_fill_item() from public, anon, authenticated;
grant execute on function public._notifications_fill_item() to service_role;

drop trigger if exists notifications_fill_item on public.notifications;
create trigger notifications_fill_item before insert or update of status, title, subtitle, body on public.notifications
  for each row execute function public._notifications_fill_item();

-- -----------------------------------------------------------------------------
-- 4) Ödül ürününden söz eden sunucu fonksiyonları (EN SON tanımlar; yalnız metin değişti)
-- -----------------------------------------------------------------------------

-- ===== _add_stamps (kaynak: 20261212100400_settings_parity.sql)
create or replace function public._add_stamps(p_user uuid, p_count int, p_kind text, p_title text, p_desc text,
  p_staff uuid default null, p_ref text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_goal int := public.loyalty_stamp_goal();
  v_free int := public.loyalty_free_per_card();
  v_count int := coalesce(p_count, 0);
  v_cap int;
  v_got int;
  a public.loyalty_accounts;
  v_total int;
  v_earned int;
begin
  select * into a from public.loyalty_accounts where user_id = p_user for update;
  if not found then
    insert into public.loyalty_accounts (user_id) values (p_user) returning * into a;
  end if;

  -- Davet tavanı (istismar koruması): davet edenin davetlerden kazandığı toplam yaprak.
  if p_kind = 'referral' and p_title = 'Davet ödülü' and v_count > 0 then
    v_cap := greatest(0, public.setting_int('referral.max_stamps', 10));
    if v_cap > 0 then
      select coalesce(sum(e.stamps_delta), 0) into v_got
        from public.loyalty_events e
       where e.user_id = p_user and e.kind = 'referral' and e.title = 'Davet ödülü';
      v_count := least(v_count, greatest(0, v_cap - v_got));
    end if;
  end if;

  if v_count <= 0 then
    return jsonb_build_object('stamps', a.stamps, 'rewards', a.rewards, 'rewards_earned', 0, 'goal', v_goal);
  end if;
  v_total := a.stamps + v_count;
  v_earned := (v_total / v_goal) * v_free;
  update public.loyalty_accounts
     set stamps = v_total % v_goal, rewards = rewards + v_earned
   where user_id = p_user
  returning * into a;

  insert into public.loyalty_events (user_id, kind, stamps_delta, title, description, staff_id, ref)
  values (p_user, p_kind, v_count, p_title, p_desc, p_staff, p_ref);
  if v_earned > 0 then
    insert into public.loyalty_events (user_id, kind, rewards_delta, title, description, staff_id, ref)
    values (p_user, 'reward_earned', v_earned, 'Kartın doldu',
      case when v_earned = 1 then '1 ' || public.loyalty_item() || ' hediye tanımlandı' else v_earned || ' ' || public.loyalty_item() || ' hediye tanımlandı' end,
      p_staff, p_ref);
  end if;
  return jsonb_build_object('stamps', a.stamps, 'rewards', a.rewards, 'rewards_earned', v_earned, 'goal', v_goal);
end $$;

-- ===== _loyalty_write_rule (kaynak: 20261212100400_settings_parity.sql)
create or replace function public._loyalty_write_rule(p_goal int, p_free int)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.app_settings (key, value, is_public, description, updated_by)
  values ('loyalty.stamp_goal', to_jsonb(p_goal), true, 'Ücretsiz ödül ürünü için yaprak', auth.uid()),
         ('loyalty.free_per_card', to_jsonb(p_free), true, 'Kart dolunca verilecek ücretsiz ödül ürünü', auth.uid())
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by;
end $$;

-- ===== set_loyalty_config (kaynak: 20261212100400_settings_parity.sql)
create or replace function public.set_loyalty_config(p_stamps_per_card int, p_free_per_card int default 1, p_dry_run boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_old int := public.loyalty_stamp_goal();
  v_old_free int := public.loyalty_free_per_card();
  v_new int := p_stamps_per_card;
  v_free int := coalesce(p_free_per_card, 1);
  v_changed boolean;
  v_affected int := 0;
  v_freed int := 0;
  v_version bigint;
begin
  if not public.has_panel_perm_any(array['loyalty', 'settings'], true) then
    return jsonb_build_object('success', false, 'message', 'Yetkisiz işlem');
  end if;
  if v_new is null or v_new < 1 or v_new > 50 then
    return jsonb_build_object('success', false, 'message', public.loyalty_item('Name') || ' sayısı 1 ile 50 arasında olmalı');
  end if;
  if v_free < 1 or v_free > 10 then
    return jsonb_build_object('success', false, 'message', 'Ücretsiz ' || public.loyalty_item() || ' sayısı 1 ile 10 arasında olmalı');
  end if;
  v_changed := v_old is distinct from v_new;

  if p_dry_run then
    if v_changed then
      select count(*), coalesce(sum((ceil(a.stamps::numeric * v_new / v_old)::int / v_new) * v_free), 0)
        into v_affected, v_freed
        from public.loyalty_accounts a where a.stamps > 0;
    end if;
    return jsonb_build_object('success', true, 'dry_run', true, 'changed', v_changed,
      'previous_stamps_per_card', v_old, 'stamps_per_card', v_new, 'free_per_card', v_free,
      'users_updated', v_affected, 'free_coffees_granted', v_freed,
      'message', case when v_changed then v_affected || ' kullanıcının yaprağı dönüşecek, ' || v_freed || ' ücretsiz ' || public.loyalty_item() || ' tanımlanacak'
                      else 'Eşik değişmiyor — yapraklara dokunulmayacak' end);
  end if;

  if v_changed then
    v_version := public._loyalty_snapshot(v_new, v_free, 'Eşik ' || v_old || ' → ' || v_new);
  end if;
  perform public._loyalty_write_rule(v_new, v_free);

  if v_changed then
    with scaled as (
      select a.user_id, a.stamps as old_stamps, ceil(a.stamps::numeric * v_new / v_old)::int as raw
        from public.loyalty_accounts a where a.stamps > 0
    ), upd as (
      update public.loyalty_accounts a
         set stamps = s.raw % v_new, rewards = a.rewards + (s.raw / v_new) * v_free
        from scaled s
       where a.user_id = s.user_id
      returning a.user_id, s.old_stamps, a.stamps as new_stamps, (s.raw / v_new) * v_free as earned
    ), ev as (
      insert into public.loyalty_events (user_id, kind, stamps_delta, rewards_delta, title, description, staff_id, ref)
      select u.user_id, 'admin_adjust', u.new_stamps - u.old_stamps, u.earned, 'Kart kuralı değişti',
             'Kart ' || v_old || ' → ' || v_new || ' yaprak: ' || u.old_stamps || '/' || v_old || ' → ' || u.new_stamps || '/' || v_new
               || case when u.earned > 0 then ' + ' || u.earned || ' ücretsiz ' || public.loyalty_item() else '' end,
             auth.uid(), 'loyalty_version:' || v_version
        from upd u
      returning rewards_delta
    )
    select count(*), coalesce(sum(rewards_delta), 0) into v_affected, v_freed from ev;
  end if;

  perform public.log_admin_action('set_loyalty_config', 'app_settings', 'loyalty.stamp_goal',
    jsonb_build_object('from', v_old, 'to', v_new, 'free_from', v_old_free, 'free_to', v_free,
      'users_updated', v_affected, 'free_coffees_granted', v_freed, 'version_id', v_version));

  return jsonb_build_object('success', true, 'changed', v_changed, 'version_id', v_version,
    'stamps_per_card', v_new, 'free_per_card', v_free,
    'previous_stamps_per_card', v_old, 'previous_free_per_card', v_old_free,
    'users_updated', v_affected, 'free_coffees_granted', v_freed,
    'message', case when v_changed then 'Sadakat kuralı güncellendi: ' || v_new || ' ' || public.loyalty_item() || ' = ' || v_free || ' ücretsiz ' || public.loyalty_item()
                    else 'Ayar kaydedildi — eşik değişmediği için yapraklara dokunulmadı' end);
end $$;

-- ===== restore_loyalty_version (kaynak: 20261212100400_settings_parity.sql)
create or replace function public.restore_loyalty_version(p_version_id bigint, p_dry_run boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.loyalty_versions;
  v_restore int := 0;
  v_gone int := 0;
  v_undo bigint;
begin
  if not public.has_panel_perm_any(array['loyalty', 'settings'], true) then
    return jsonb_build_object('success', false, 'message', 'Yetkisiz işlem');
  end if;
  select * into v from public.loyalty_versions where id = p_version_id;
  if not found then
    return jsonb_build_object('success', false, 'message', 'Sürüm bulunamadı');
  end if;
  select count(*) filter (where a.user_id is not null and (a.stamps <> r.stamps or a.rewards <> r.rewards)),
         count(*) filter (where a.user_id is null)
    into v_restore, v_gone
    from public.loyalty_version_rows r
    left join public.loyalty_accounts a on a.user_id = r.user_id
   where r.version_id = p_version_id;

  if p_dry_run then
    return jsonb_build_object('success', true, 'dry_run', true, 'version_id', p_version_id,
      'stamps_per_card', v.stamps_per_card, 'free_per_card', v.free_per_card,
      'users_to_restore', v_restore, 'users_gone', v_gone,
      'message', v_restore || ' kullanıcının yaprak/ücretsiz ' || public.loyalty_item('poss3') || ' ' || v.stamps_per_card || '''lik sürüme dönecek');
  end if;

  v_undo := public._loyalty_snapshot(v.stamps_per_card, v.free_per_card, 'Geri alma öncesi — hedef sürüm #' || p_version_id);
  perform public._loyalty_write_rule(v.stamps_per_card, v.free_per_card);

  with upd as (
    update public.loyalty_accounts a
       set stamps = r.stamps, rewards = r.rewards
      from public.loyalty_version_rows r
     where r.version_id = p_version_id and a.user_id = r.user_id
       and (a.stamps <> r.stamps or a.rewards <> r.rewards)
    returning a.user_id, r.stamps as new_stamps, r.rewards as new_rewards
  ), old as (
    select vr.user_id, vr.stamps, vr.rewards from public.loyalty_version_rows vr where vr.version_id = v_undo
  )
  insert into public.loyalty_events (user_id, kind, stamps_delta, rewards_delta, title, description, staff_id, ref)
  select u.user_id, 'admin_adjust', u.new_stamps - o.stamps, u.new_rewards - o.rewards, 'Sadakat sürümü geri alındı',
         v.stamps_per_card || ' yapraklık sürüme dönüldü', auth.uid(), 'loyalty_version:' || p_version_id
    from upd u join old o on o.user_id = u.user_id;

  update public.loyalty_versions set restored_at = now(), restored_by = auth.uid() where id = p_version_id;
  perform public.log_admin_action('restore_loyalty_version', 'loyalty_version', p_version_id::text,
    jsonb_build_object('users_restored', v_restore, 'undo_version_id', v_undo));

  return jsonb_build_object('success', true, 'version_id', p_version_id, 'undo_version_id', v_undo,
    'stamps_per_card', v.stamps_per_card, 'free_per_card', v.free_per_card,
    'users_restored', v_restore, 'users_gone', v_gone,
    'message', v_restore || ' kullanıcı ' || v.stamps_per_card || ' yapraklık sürüme döndürüldü');
end $$;

-- ===== claim_qr_token (kaynak: 20261210100300_loyalty.sql)
create or replace function public.claim_qr_token(p_token text, p_mode text default 'stamp', p_coupon uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public._require_user();
  t public.qr_tokens;
  p public.profiles;
  a public.loyalty_accounts;
  c public.user_coupons;
  v_res jsonb;
  v_ref_res jsonb;
  v_today_count int;
  v_ref_bonus int := 0;
  v_ref_stamps int := greatest(0, public.setting_int('referral.reward_stamps', 1));
  v_name text;
  v_mode text := coalesce(p_mode, 'stamp');
begin
  if v_mode not in ('stamp', 'redeem', 'coupon') then
    return jsonb_build_object('ok', false, 'code', 'invalid_mode');
  end if;
  -- Kaba kuvvet denemesine karşı: dakikada en fazla 20 okutma denemesi.
  if not public._rate_ok(v_user, 'qr_claim', 20, interval '1 minute') then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;
  if p_token is null or p_token !~ '^[A-Za-z0-9]{20,40}$' then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  select * into t from public.qr_tokens where token = p_token for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if t.used_at is not null then
    return jsonb_build_object('ok', false, 'code', case when t.used_by = v_user then 'already_yours' else 'used' end);
  end if;
  if t.cancelled_at is not null or t.expires_at <= now() then
    return jsonb_build_object('ok', false, 'code', 'expired');
  end if;

  select * into p from public.profiles where id = v_user;
  v_name := public.short_name(p.first_name, p.last_name);
  select * into a from public.loyalty_accounts where user_id = v_user for update;

  -- ---- Ücretsiz kahve kullanımı ----
  if v_mode = 'redeem' then
    if a.rewards < 1 then
      return jsonb_build_object('ok', false, 'code', 'no_reward');
    end if;
    update public.loyalty_accounts set rewards = rewards - 1, rewards_redeemed = rewards_redeemed + 1 where user_id = v_user
    returning * into a;
    insert into public.loyalty_events (user_id, kind, rewards_delta, title, description, staff_id, ref)
    values (v_user, 'reward_redeemed', -1, 'Ücretsiz ' || public.loyalty_item() || ' kullanıldı', 'Afiyet olsun!', t.created_by, 'qr:' || left(p_token, 8));
    update public.qr_tokens set used_at = now(), used_by = v_user, used_action = 'redeem',
      used_label = left(v_name || ' · ücretsiz ' || public.loyalty_item() || ' kullandı', 160) where token = p_token;
    return jsonb_build_object('ok', true, 'mode', 'redeem', 'stamps', a.stamps, 'rewards', a.rewards);
  end if;

  -- ---- Çark kuponu kullanımı ----
  if v_mode = 'coupon' then
    select * into c from public.user_coupons where id = p_coupon and user_id = v_user for update;
    if not found then
      return jsonb_build_object('ok', false, 'code', 'coupon_not_found');
    end if;
    if c.used_at is not null then
      return jsonb_build_object('ok', false, 'code', 'coupon_used');
    end if;
    if c.expires_at <= now() then
      return jsonb_build_object('ok', false, 'code', 'coupon_expired');
    end if;
    update public.user_coupons set used_at = now(), used_token = left(p_token, 8) where id = c.id;
    insert into public.loyalty_events (user_id, kind, title, description, staff_id, ref)
    values (v_user, 'coupon_used', 'Çark kuponu kullanıldı', c.prize ->> 'title', t.created_by, 'coupon:' || c.id);
    update public.qr_tokens set used_at = now(), used_by = v_user, used_action = 'coupon',
      used_label = left(v_name || ' · kupon: ' || coalesce(c.prize ->> 'title', 'İndirim'), 160) where token = p_token;
    return jsonb_build_object('ok', true, 'mode', 'coupon', 'coupon_id', c.id, 'prize', c.prize, 'stamps', a.stamps, 'rewards', a.rewards);
  end if;

  -- ---- Yaprak ----
  select count(*) into v_today_count from public.loyalty_events e
   where e.user_id = v_user and e.kind = 'purchase'
     and e.created_at >= (public.tr_today()::timestamp at time zone 'Europe/Istanbul');
  if v_today_count >= public.setting_int('loyalty.max_qr_per_day', 10) then
    return jsonb_build_object('ok', false, 'code', 'daily_limit');
  end if;

  update public.qr_tokens set used_at = now(), used_by = v_user, used_action = 'stamp',
    used_label = v_name || ' · +' || t.stamps || ' yaprak' where token = p_token;

  v_res := public._add_stamps(v_user, t.stamps, 'purchase', coalesce(t.note, 'Kasada okutma'),
    '+' || t.stamps || ' yaprak', t.created_by, 'qr:' || left(p_token, 8));
  update public.loyalty_accounts
     set total_coffee = total_coffee + t.stamps, last_purchase_at = now()
   where user_id = v_user;

  -- Davet ödülü: davet edilen ilk kahvesini alınca iki tarafa da yaprak.
  if p.referred_by is not null and p.referral_rewarded_at is null and v_ref_stamps > 0 then
    update public.profiles set referral_rewarded_at = now() where id = v_user;
    v_ref_res := public._add_stamps(v_user, v_ref_stamps, 'referral', 'Davet hediyesi', 'Arkadaşının davetiyle +' || v_ref_stamps || ' yaprak');
    if exists (select 1 from public.profiles r where r.id = p.referred_by and r.is_active) then
      perform public._add_stamps(p.referred_by, v_ref_stamps, 'referral', 'Davet ödülü',
        coalesce(nullif(p.first_name, ''), 'Arkadaşın') || ' katıldı · +' || v_ref_stamps || ' yaprak');
      perform public.notify_user(p.referred_by, 'loyalty', 'Davetin kabul edildi',
        coalesce(nullif(p.first_name, ''), 'Arkadaşın') || ' ilk ' || public.loyalty_item('acc') || ' aldı, kartına ' || v_ref_stamps || ' yaprak eklendi.', '/history');
    end if;
    v_ref_bonus := v_ref_stamps;
    v_res := jsonb_build_object('stamps', (v_ref_res ->> 'stamps')::int, 'rewards', (v_ref_res ->> 'rewards')::int,
      'rewards_earned', coalesce((v_res ->> 'rewards_earned')::int, 0) + coalesce((v_ref_res ->> 'rewards_earned')::int, 0),
      'goal', (v_res ->> 'goal')::int);
  end if;

  return jsonb_build_object(
    'ok', true,
    'mode', 'stamp',
    'stamps_added', t.stamps,
    'stamps', (v_res ->> 'stamps')::int,
    'rewards', (v_res ->> 'rewards')::int,
    'rewards_earned', coalesce((v_res ->> 'rewards_earned')::int, 0),
    'completed', coalesce((v_res ->> 'rewards_earned')::int, 0) > 0,
    'referral_bonus', v_ref_bonus,
    'goal', (v_res ->> 'goal')::int
  );
end $$;

-- ===== staff_redeem_reward (kaynak: 20261210100300_loyalty.sql)
create or replace function public.staff_redeem_reward(p_member_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_name text;
  a public.loyalty_accounts;
begin
  if not public.has_panel_perm('qr', true) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select id, public.short_name(first_name, last_name) into v_user, v_name
    from public.profiles where member_code = trim(p_member_code) and is_active;
  if v_user is null then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  select * into a from public.loyalty_accounts where user_id = v_user for update;
  if a.rewards < 1 then
    return jsonb_build_object('ok', false, 'code', 'no_reward', 'name', v_name);
  end if;
  update public.loyalty_accounts set rewards = rewards - 1, rewards_redeemed = rewards_redeemed + 1 where user_id = v_user
  returning * into a;
  insert into public.loyalty_events (user_id, kind, rewards_delta, title, description, staff_id, ref)
  values (v_user, 'reward_redeemed', -1, 'Ücretsiz ' || public.loyalty_item() || ' kullanıldı', 'Kasada kullanıldı. Afiyet olsun!', auth.uid(), 'member');
  perform public.log_admin_action('staff_redeem_reward', 'profile', v_user::text, '{}'::jsonb);
  return jsonb_build_object('ok', true, 'name', v_name, 'rewards', a.rewards);
end $$;

-- ===== gift_free_coffee (kaynak: 20261210100300_loyalty.sql)
create or replace function public.gift_free_coffee(p_member_code text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public._require_user();
  me public.profiles;
  r public.profiles;
  a public.loyalty_accounts;
  g public.coffee_gifts;
  v_note text := left(nullif(trim(coalesce(p_note, '')), ''), 80);
begin
  if not public.setting_bool('gift.enabled', true) then
    return jsonb_build_object('ok', false, 'code', 'disabled');
  end if;
  if not public._rate_ok(v_user, 'gift_send', 10, interval '1 day') then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;
  select * into r from public.profiles where member_code = trim(coalesce(p_member_code, '')) and is_active and role = 'customer';
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if r.id = v_user then
    return jsonb_build_object('ok', false, 'code', 'own');
  end if;
  select * into a from public.loyalty_accounts where user_id = v_user for update;
  if a.rewards < 1 then
    return jsonb_build_object('ok', false, 'code', 'no_reward');
  end if;
  select * into me from public.profiles where id = v_user;

  update public.loyalty_accounts set rewards = rewards - 1 where user_id = v_user returning * into a;
  update public.loyalty_accounts set rewards = rewards + 1 where user_id = r.id;
  insert into public.coffee_gifts (sender_id, receiver_id, note) values (v_user, r.id, v_note) returning * into g;
  insert into public.loyalty_events (user_id, kind, rewards_delta, title, description, ref)
  values (v_user, 'gift_sent', -1, public.loyalty_item('Name') || ' hediye edildi', public.short_name(r.first_name, r.last_name) || ' · ücretsiz ' || public.loyalty_item(), 'gift:' || g.id);
  insert into public.loyalty_events (user_id, kind, rewards_delta, title, description, ref)
  values (r.id, 'gift_received', 1, public.loyalty_item('Name') || ' hediyesi geldi',
    public.short_name(me.first_name, me.last_name) || ' sana bir ' || public.loyalty_item() || ' ısmarladı' || coalesce(': "' || v_note || '"', ''), 'gift:' || g.id);
  perform public.notify_user(r.id, 'loyalty', 'Sana bir ' || public.loyalty_item() || ' geldi',
    public.short_name(me.first_name, me.last_name) || ' sana bir ' || public.loyalty_item() || ' ısmarladı.' || coalesce(' "' || v_note || '"', ''), '/rewards');
  return jsonb_build_object('ok', true, 'id', g.id, 'rewards', a.rewards, 'receiver', public.short_name(r.first_name, r.last_name));
end $$;

-- ===== admin_adjust_loyalty (kaynak: 20261210100600_admin.sql)
create or replace function public.admin_adjust_loyalty(p_user uuid, p_stamps int default 0, p_rewards int default 0, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.loyalty_accounts;
begin
  perform public._need('customers', true);
  if abs(coalesce(p_stamps, 0)) > 100 or abs(coalesce(p_rewards, 0)) > 20 then
    return jsonb_build_object('ok', false, 'code', 'too_large');
  end if;
  if p_note is null or char_length(trim(p_note)) < 3 then
    return jsonb_build_object('ok', false, 'code', 'note_required');
  end if;
  select * into a from public.loyalty_accounts where user_id = p_user for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if coalesce(p_stamps, 0) > 0 then
    perform public._add_stamps(p_user, p_stamps, 'admin_adjust', 'Yaprak eklendi', left(p_note, 200), auth.uid(), 'admin');
  elsif coalesce(p_stamps, 0) < 0 then
    update public.loyalty_accounts set stamps = greatest(0, stamps + p_stamps) where user_id = p_user;
    insert into public.loyalty_events (user_id, kind, stamps_delta, title, description, staff_id, ref)
    values (p_user, 'admin_adjust', p_stamps, 'Yaprak düzeltmesi', left(p_note, 200), auth.uid(), 'admin');
  end if;
  if coalesce(p_rewards, 0) <> 0 then
    update public.loyalty_accounts set rewards = greatest(0, rewards + p_rewards) where user_id = p_user;
    insert into public.loyalty_events (user_id, kind, rewards_delta, title, description, staff_id, ref)
    values (p_user, 'admin_adjust', p_rewards, case when p_rewards > 0 then 'Hediye ' || public.loyalty_item() else 'Ücretsiz ' || public.loyalty_item() || ' düzeltmesi' end, left(p_note, 200), auth.uid(), 'admin');
  end if;
  if coalesce(p_rewards, 0) > 0 then
    perform public.notify_user(p_user, 'loyalty', 'Sana bir ' || public.loyalty_item() || ' ısmarladık', left(p_note, 200), '/rewards');
  end if;
  perform public.log_admin_action('adjust_loyalty', 'profile', p_user::text,
    jsonb_build_object('stamps', p_stamps, 'rewards', p_rewards, 'note', p_note));
  return jsonb_build_object('ok', true, 'account', (select to_jsonb(x) from public.loyalty_accounts x where x.user_id = p_user));
end $$;

-- ===== _game_award_distribute (kaynak: 20261212100100_fal_quests.sql)
create or replace function public._game_award_distribute(p_trigger text, p_by uuid, p_rewards int, p_scheduled_for timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_start timestamptz;
  v_end timestamptz := now();
  v_rewards int := greatest(1, least(10, coalesce(p_rewards, 1)));
  v_run bigint;
  g record;
  v_uid uuid;
  v_name text;
  v_score int;
  v_label text;
  v_results jsonb := '[]'::jsonb;
  v_winners int := 0;
begin
  perform pg_advisory_xact_lock(hashtext('serenity_game_award'));
  if p_trigger = 'schedule' and public._game_award_due_done(p_scheduled_for) then
    return jsonb_build_object('ok', false, 'code', 'already_done');
  end if;
  v_start := public.game_award_period_start();
  if v_start >= v_end then
    return jsonb_build_object('ok', false, 'code', 'period_empty');
  end if;
  v_label := to_char(v_start at time zone 'Europe/Istanbul', 'DD.MM') || '–' || to_char(v_end at time zone 'Europe/Istanbul', 'DD.MM.YYYY');

  insert into public.game_award_runs (period_start, period_end, trigger, scheduled_for, triggered_by, rewards)
  values (v_start, v_end, p_trigger, p_scheduled_for, p_by, v_rewards)
  returning id into v_run;

  for g in select * from public.games where prize order by sort, id loop
    if not g.is_active then
      v_results := v_results || jsonb_build_object('game', g.id, 'name', g.name, 'status', 'disabled');
      continue;
    end if;
    v_uid := null;
    select r.user_id, r.name, r.score into v_uid, v_name, v_score
      from public._game_period_ranked(g.id, v_start, v_end) r order by r.rank limit 1;
    if v_uid is null then
      v_results := v_results || jsonb_build_object('game', g.id, 'name', g.name, 'status', 'no_scores');
      continue;
    end if;

    insert into public.loyalty_accounts (user_id, rewards) values (v_uid, v_rewards)
    on conflict (user_id) do update set rewards = public.loyalty_accounts.rewards + excluded.rewards;
    insert into public.loyalty_events (user_id, kind, rewards_delta, title, description, staff_id, ref)
    values (v_uid, 'game_prize', v_rewards, 'Oyun ödülü', g.name || ' · ' || v_label || ' birincisi', p_by,
            'game:' || g.id || ':run:' || v_run);
    perform public.notify_user(v_uid, 'game', g.name || ' birincisisin!',
      'Sıralamada birinci oldun (' || v_score || ' puan); kartına ' || v_rewards || ' ücretsiz ' || public.loyalty_item() || ' tanımlandı.', '/rewards');
    insert into public.game_awards (month, game_id, user_id, score, rewards, awarded_by, run_id, period_start, period_end)
    values (public.tr_month(v_start), g.id, v_uid, v_score, v_rewards, p_by, v_run, v_start, v_end);

    v_winners := v_winners + 1;
    v_results := v_results || jsonb_build_object('game', g.id, 'name', g.name, 'status', 'awarded',
      'user_id', v_uid, 'user', v_name, 'score', v_score);
  end loop;

  update public.game_award_runs set results = v_results where id = v_run;
  if p_by is not null then
    perform public.log_admin_action('game_award_distribute', 'games', v_run::text,
      jsonb_build_object('trigger', p_trigger, 'rewards', v_rewards, 'results', v_results));
  end if;
  return jsonb_build_object('ok', true, 'run_id', v_run, 'period_start', v_start, 'period_end', v_end,
    'winners', v_winners, 'coffees', v_rewards, 'results', v_results);
end $$;

-- ===== game_award_set_schedule (kaynak: 20261212100100_fal_quests.sql)
create or replace function public.game_award_set_schedule(p_enabled boolean, p_day int, p_time text, p_coffees int)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public._need('games', true);
  if p_day is null or p_day < 1 or p_day > 31 then
    return jsonb_build_object('ok', false, 'code', 'invalid_day');
  end if;
  if p_time is null or p_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    return jsonb_build_object('ok', false, 'code', 'invalid_time');
  end if;
  if p_coffees is null or p_coffees < 1 or p_coffees > 10 then
    return jsonb_build_object('ok', false, 'code', 'invalid_coffees');
  end if;
  insert into public.app_settings (key, value, is_public, description, updated_by)
  values ('games.award_schedule',
          jsonb_build_object('enabled', coalesce(p_enabled, true), 'day', p_day, 'time', p_time, 'armed_at', now()),
          false, 'Oyun ödülü otomatik dağıtım planı (ayın günü, saat TSİ)', auth.uid())
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by;
  insert into public.app_settings (key, value, is_public, description, updated_by)
  values ('games.prize_rewards', to_jsonb(p_coffees), true, 'Ödül dönemi birincisine verilen ücretsiz ödül ürünü', auth.uid())
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by;
  return jsonb_build_object('ok', true, 'next_run_at', public.game_award_next_run());
end $$;

-- ===== admin_set_customer_role (kaynak: 20261212100500_students_roles_discounts.sql)
create or replace function public.admin_set_customer_role(p_user uuid, p_role text,
  p_apply_default_free boolean default true, p_forced_tier text default '__keep__')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_role text := nullif(trim(coalesce(p_role, '')), '');
  v_free int := 0;
  v_grant int := 0;
  v_touch boolean := p_forced_tier is distinct from '__keep__';
  v_tier text := nullif(trim(coalesce(p_forced_tier, '')), '');
  v_tier_name text;
  v_old public.profiles;
begin
  perform public._need_any(array['customers', 'discounts'], true);
  select * into v_old from public.profiles where id = p_user for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if v_role is not null then
    select r.default_free_coffees into v_free from public.custom_roles r where r.name = v_role;
    if not found then
      return jsonb_build_object('ok', false, 'code', 'unknown_role', 'message', 'Tanımsız rol: ' || v_role);
    end if;
  end if;
  if v_touch and v_tier is not null then
    select t.name into v_tier_name from public.tiers t where t.id = v_tier;
    if not found then
      return jsonb_build_object('ok', false, 'code', 'invalid_tier', 'message', 'Geçersiz seviye: ' || v_tier);
    end if;
  end if;

  update public.profiles
     set custom_role = v_role,
         forced_tier = case when v_touch then v_tier else forced_tier end
   where id = p_user;

  if v_role is not null and coalesce(p_apply_default_free, false) and coalesce(v_free, 0) > 0 then
    v_grant := v_free;
    insert into public.loyalty_accounts (user_id) values (p_user) on conflict (user_id) do nothing;
    update public.loyalty_accounts set rewards = rewards + v_grant where user_id = p_user;
    insert into public.loyalty_events (user_id, kind, rewards_delta, title, description, staff_id, ref)
    values (p_user, 'admin_adjust', v_grant, 'Hediye ' || public.loyalty_item(), v_grant || ' ücretsiz ' || public.loyalty_item() || ' · ' || v_role || ' rolü', auth.uid(), 'role');
    perform public.notify_user(p_user, 'loyalty', 'Sana özel!', v_grant || ' ücretsiz ' || public.loyalty_item() || ' hediye edildi.', '/rewards');
  end if;

  perform public.log_admin_action('set_customer_role', 'profile', p_user::text, jsonb_build_object(
    'role', v_role, 'old_role', v_old.custom_role, 'granted_free', v_grant,
    'forced_tier', case when v_touch then v_tier else v_old.forced_tier end, 'old_forced_tier', v_old.forced_tier));

  return jsonb_build_object(
    'ok', true,
    'message', case when v_role is null then 'Rol kaldırıldı' else 'Rol atandı: ' || v_role end
               || case when v_touch and v_tier is not null then ' • Seviye: ' || v_tier_name
                       when v_touch then ' • Seviye: otomatik' else '' end,
    'granted_free', v_grant,
    'forced_tier', case when v_touch then v_tier else v_old.forced_tier end);
end $$;

-- ===== _smart_grant (kaynak: 20261212100200_smart_modules.sql)
create or replace function public._smart_grant(p_user uuid, p_type text, p_amount int, p_title text,
  p_valid_days int default 7)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_coupon uuid;
begin
  if p_user is null or coalesce(p_amount, 0) <= 0 then return null; end if;
  if p_type = 'stamps' then
    perform public._add_stamps(p_user, least(p_amount, 10), 'gift_received', left(p_title, 120),
      '+' || least(p_amount, 10) || ' yaprak hediye');
  elsif p_type = 'free_coffee' then
    insert into public.loyalty_accounts (user_id) values (p_user) on conflict (user_id) do nothing;
    update public.loyalty_accounts set rewards = rewards + least(p_amount, 3) where user_id = p_user;
    insert into public.loyalty_events (user_id, kind, rewards_delta, title, description)
    values (p_user, 'gift_received', least(p_amount, 3), left(p_title, 120),
      least(p_amount, 3) || ' ücretsiz ' || public.loyalty_item() || ' hediye');
  elsif p_type = 'discount' then
    -- Kasada tek kullanımlık indirim kuponu (çark kuponuyla aynı kullanım: QR → kupon).
    insert into public.user_coupons (user_id, prize_id, prize, source, expires_at)
    values (p_user, null, jsonb_build_object('id', 'smart-discount', 'icon', 'ticket-percent',
        'value', '%' || least(p_amount, 50), 'label', 'İndirim', 'title', '%' || least(p_amount, 50) || ' indirim',
        'detail', left(p_title, 160), 'tone', 'gold'),
      'admin', now() + make_interval(days => greatest(1, least(60, coalesce(p_valid_days, 7)))))
    returning id into v_coupon;
  end if;
  return v_coupon;
end $$;

-- ===== _micro_campaign_on_scan (kaynak: 20261212100200_smart_modules.sql)
create or replace function public._micro_campaign_on_scan()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  wx jsonb; c public.micro_campaigns; v_found boolean := false; v_count int; v_day date; v_used int;
  v_bonus int := 0; v_disc int := 0; v_freeg int := 0; v_fmax int; v_promo jsonb; v_label text;
  v_before int; v_after int;
begin
  if new.used_by is null or new.used_action is distinct from 'stamp' then return new; end if;
  if not public._mod_on('smart.weather') then return new; end if;
  begin
    wx := public._weather_now();
    v_count := greatest(1, coalesce(new.stamps, 1));
    for c in select * from public.micro_campaigns where is_active
              order by priority desc, (free_coffees * 30 + bonus_stamps * 10 + discount_percent) desc, created_at loop
      if not public._micro_is_live(c, wx) then continue; end if;
      v_day := public._micro_window_day(c);
      select count(*) into v_used from public.micro_campaign_awards
       where campaign_id = c.id and user_id = new.used_by and local_day = v_day;
      if v_used >= c.per_user_daily_limit then continue; end if;
      if c.daily_cap is not null and (select count(*) from public.micro_campaign_awards
                                        where campaign_id = c.id and local_day = v_day) >= c.daily_cap then
        continue;
      end if;
      v_bonus := case when c.bonus_stamps = 0 or v_count < c.min_coffees then 0
                      when c.bonus_repeat then least(5, c.bonus_stamps * (v_count / c.min_coffees))
                      else c.bonus_stamps end;
      v_disc := c.discount_percent;
      v_freeg := case when c.free_coffees = 0 or v_count < c.min_coffees then 0
                      when c.bonus_repeat then least(3, c.free_coffees * (v_count / c.min_coffees))
                      else c.free_coffees end;
      if v_freeg > 0 then
        v_fmax := greatest(0, least(1000, coalesce(public._safe_num(public.setting('smart.weather') ->> 'free_coffee_daily_max')::int, 30)));
        if (select coalesce(sum(free_coffees), 0) from public.micro_campaign_awards where local_day = v_day) + v_freeg > v_fmax then
          v_freeg := 0;
        end if;
      end if;
      if v_bonus = 0 and v_disc = 0 and v_freeg = 0 then continue; end if;
      v_found := true;
      exit;
    end loop;
    if not v_found then return new; end if;

    insert into public.micro_campaign_activations (campaign_id, local_day, weather)
    values (c.id, v_day, wx) on conflict do nothing;

    select rewards into v_before from public.loyalty_accounts where user_id = new.used_by;
    if v_bonus > 0 then perform public._smart_grant(new.used_by, 'stamps', v_bonus, 'Fırsat bonusu: ' || c.title); end if;
    if v_freeg > 0 then perform public._smart_grant(new.used_by, 'free_coffee', v_freeg, 'Fırsat hediyesi: ' || c.title); end if;
    select rewards into v_after from public.loyalty_accounts where user_id = new.used_by;

    insert into public.micro_campaign_awards (campaign_id, campaign_title, user_id, token, local_day, coffee_count,
      bonus_stamps, earned_free, free_coffees, discount_percent, discount_label, weather)
    values (c.id, c.title, new.used_by, new.token, v_day, v_count, v_bonus,
      greatest(0, coalesce(v_after, 0) - coalesce(v_before, 0) - v_freeg), v_freeg, v_disc, c.discount_label, wx);

    v_promo := jsonb_build_object('campaign_id', c.id, 'title', c.title, 'title_en', c.title_en,
      'bonus_stamps', v_bonus, 'free_coffees', v_freeg, 'discount_percent', v_disc,
      'discount_label', c.discount_label, 'discount_label_en', c.discount_label_en,
      'discount_scope', c.discount_scope, 'condition', c.condition);
    new.result_promo := v_promo;
    -- Kasa ekranı (realtime used_label) ödülü görür; indirim kasada uygulanır.
    v_label := concat_ws(', ',
      case when v_bonus > 0 then '+' || v_bonus || ' yaprak' end,
      case when v_freeg > 0 then v_freeg || ' ücretsiz ' || public.loyalty_item() end,
      case when v_disc > 0 then '%' || v_disc || ' indirim' || coalesce(' (' || c.discount_label || ')', '') end);
    new.used_label := left(coalesce(new.used_label, '') || ' · ☔ ' || c.title || ': ' || v_label, 160);
  exception when others then
    raise warning '_micro_campaign_on_scan: %', sqlerrm;
  end;
  return new;
end $$;

-- ===== smart_segment_catalog (kaynak: 20261212100200_smart_modules.sql)
create or replace function public.smart_segment_catalog()
returns jsonb language sql stable security definer set search_path = '' as $$
  select '[
    {"key":"never_scanned","title":"Kayıt olup hiç gelmeyenler",
     "description":"Uygulamaya kayıt olmuş, en az N gündür hesabı olan ama hiç yaprak almamış kullanıcılar.",
     "params":[{"key":"min_days","label":"En az kaç gündür kayıtlı","default":14,"min":1,"max":365}]},
    {"key":"one_visit","title":"Tek kez gelip bir daha gelmeyenler",
     "description":"Yalnızca bir gün yaprak almış ve o ziyaretin üzerinden en az N gün geçmiş kullanıcılar.",
     "params":[{"key":"min_days","label":"İlk ziyaretten bu yana en az (gün)","default":7,"min":1,"max":180}]},
    {"key":"near_reward","title":"Kartı dolmak üzere olanlar",
     "description":"Ücretsiz ödüle en fazla N yaprak kalmış kullanıcılar.",
     "params":[{"key":"stamps_left","label":"En fazla kalan yaprak","default":1,"min":1,"max":5}]},
    {"key":"lapsed","title":"Gelmeyi bırakan müdavimler",
     "description":"Son ziyareti min–max gün önce olan kullanıcılar (ör. 30–60, 60–90, 90–365).",
     "params":[{"key":"min_days","label":"Son ziyaret en az (gün önce)","default":30,"min":7,"max":365},
               {"key":"max_days","label":"Son ziyaret en fazla (gün önce)","default":60,"min":14,"max":730}]},
    {"key":"regulars","title":"Sadık müdavimler",
     "description":"Son 30 günde en az N farklı gün gelen kullanıcılar (teşekkür / sadakat kampanyası).",
     "params":[{"key":"min_visits","label":"Son 30 günde en az ziyaret (gün)","default":4,"min":2,"max":30}]},
    {"key":"all","title":"Tüm kullanıcılar","description":"Kampanya bildirimine izin veren herkes.","params":[]}
  ]'::jsonb
  || case when public._mod_on('smart.churn') then '[
    {"key":"churn_risk","title":"Kaybetme riski olan müdavimler (AI tahmini)",
     "description":"Son 30 günde ziyaret sıklığı kendi alışkanlığına göre belirgin düşen ya da tipik ziyaret aralığını aşan düzenli müşteriler (gecelik risk puanı ≥ N).",
     "params":[{"key":"min_score","label":"En az risk puanı (0–100)","default":60,"min":30,"max":100}]}
  ]'::jsonb else '[]'::jsonb end
$$;

-- ===== ai_campaign_segment_catalog (kaynak: 20261212100750_content_analytics_parity_2.sql)
create or replace function public.ai_campaign_segment_catalog()
returns jsonb language sql immutable set search_path = '' as $$
  select '[
    {"key":"never_scanned","title":"Kayıt olup hiç gelmeyenler",
     "description":"Uygulamaya kayıt olmuş, en az N gündür hesabı olan ama kasada hiç okutma yapmamış müşteriler.",
     "params":[{"key":"min_days","label":"En az kaç gündür kayıtlı","default":14,"min":1,"max":365}]},
    {"key":"one_visit","title":"Tek kez gelip bir daha gelmeyenler",
     "description":"Yalnızca bir gün kasada okutma yapmış ve o ziyaretin üzerinden en az N gün geçmiş müşteriler.",
     "params":[{"key":"min_days","label":"İlk ziyaretten bu yana en az (gün)","default":7,"min":1,"max":180}]},
    {"key":"near_reward","title":"Kartı dolmak üzere olanlar",
     "description":"Ücretsiz ödüle en fazla N yaprak kalmış müşteriler.",
     "params":[{"key":"stamps_left","label":"En fazla kalan yaprak","default":1,"min":1,"max":5}]},
    {"key":"lapsed","title":"Gelmeyi bırakan müdavimler",
     "description":"Son ziyareti min–max gün önce olan müşteriler (ör. 30–60, 60–90, 90–365).",
     "params":[{"key":"min_days","label":"Son ziyaret en az (gün önce)","default":30,"min":7,"max":365},
               {"key":"max_days","label":"Son ziyaret en fazla (gün önce)","default":60,"min":14,"max":730}]},
    {"key":"regulars","title":"Sadık müdavimler",
     "description":"Son 30 günde en az N farklı gün gelen müşteriler (teşekkür / sadakat kampanyası).",
     "params":[{"key":"min_visits","label":"Son 30 günde en az ziyaret (gün)","default":4,"min":2,"max":30}]},
    {"key":"all","title":"Tüm müşteriler",
     "description":"Kampanya bildirimine ve ticari iletiye izin veren herkes.",
     "params":[]}
  ]'::jsonb
$$;

-- ===== ai_campaign_execute (kaynak: 20261212100750_content_analytics_parity_2.sql)
create or replace function public.ai_campaign_execute(p_campaign uuid, p_sent_by uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c public.ai_campaigns;
  v_count int;
  v_desc text;
  v_var jsonb;
  v_key text;
  v_nid uuid;
  v_n int;
  r record;
  v_out jsonb := '{}'::jsonb;
begin
  select * into c from public.ai_campaigns where id = p_campaign for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found', 'message', 'Kampanya bulunamadı');
  end if;
  if c.status <> 'draft' then
    return jsonb_build_object('ok', false, 'code', 'invalid_status', 'message', 'Bu kampanya zaten gönderildi ya da iptal edildi');
  end if;
  if not c.ab_test and c.chosen_variant is null then
    return jsonb_build_object('ok', false, 'code', 'no_variant', 'message', 'Bir bildirim metni seçmelisin');
  end if;

  -- Alıcılar: rastgele sıra → kontrol grubu → A/B (ya da seçilen tek varyant).
  insert into public.ai_campaign_recipients (campaign_id, user_id, variant)
  select c.id, a.user_id,
         case
           when a.rn <= floor(a.n * c.holdout_pct / 100.0) then 'holdout'
           when c.ab_test then case when a.rn % 2 = 0 then 'A' else 'B' end
           else c.chosen_variant
         end
    from (select u.user_id, row_number() over (order by random()) as rn, count(*) over () as n
            from public.ai_campaign_segment_users(c.segment, c.segment_params) u) a;
  get diagnostics v_count = row_count;
  if v_count = 0 then
    return jsonb_build_object('ok', false, 'code', 'empty', 'message', 'Bu segmentte şu an kimse yok');
  end if;

  -- Hediyeler (kontrol grubu hariç).
  v_desc := left('Kampanya hediyesi: ' || c.name, 200);
  for r in select cr.user_id from public.ai_campaign_recipients cr where cr.campaign_id = c.id and cr.variant <> 'holdout' loop
    if c.reward_type = 'stamps' then
      perform public._add_stamps(r.user_id, c.reward_amount, 'admin_adjust', 'Kampanya hediyesi', v_desc, null, 'ai:' || c.id);
    elsif c.reward_type = 'free_coffee' then
      update public.loyalty_accounts set rewards = rewards + c.reward_amount where user_id = r.user_id;
      insert into public.loyalty_events (user_id, kind, rewards_delta, title, description, ref)
      values (r.user_id, 'admin_adjust', c.reward_amount, 'Kampanya hediyesi',
              case when c.reward_amount = 1 then '1 ' || public.loyalty_item() || ' hediye tanımlandı' else c.reward_amount || ' ' || public.loyalty_item() || ' hediye tanımlandı' end,
              'ai:' || c.id);
    elsif c.reward_type = 'discount' then
      insert into public.user_coupons (user_id, prize_id, prize, source, expires_at)
      values (r.user_id, null, jsonb_build_object(
                'id', 'ai-' || left(c.id::text, 8), 'icon', 'ticket-percent', 'value', '%' || c.reward_amount,
                'label', '%' || c.reward_amount || ' indirim', 'title', '%' || c.reward_amount || ' kampanya indirimi',
                'detail', 'Kasada QR okuturken bu kuponu seç. Tek kullanımlık.', 'tone', 'gold', 'ai_campaign', c.id),
              'admin', now() + make_interval(days => c.reward_valid_days));
    end if;
  end loop;
  update public.ai_campaign_recipients set rewarded = (c.reward_type <> 'none')
   where campaign_id = c.id and variant <> 'holdout';

  -- Uygulama içi bildirim (varyant başına bir kayıt) + push kuyruğu.
  for v_var in select value from jsonb_array_elements(c.variants) loop
    v_key := v_var ->> 'key';
    select count(*) into v_n from public.ai_campaign_recipients cr where cr.campaign_id = c.id and cr.variant = v_key;
    continue when v_n = 0;
    insert into public.notifications (type, title, body, icon, target, segment, send_push, status, sent_at, recipient_count, created_by)
    values ('campaign', left(v_var ->> 'title', 120), left(v_var ->> 'message', 500), 'gift', 'user',
            jsonb_build_object('ai_campaign', c.id, 'variant', v_key), true, 'sent', now(), v_n, p_sent_by)
    returning id into v_nid;
    insert into public.notification_recipients (notification_id, user_id)
    select v_nid, cr.user_id from public.ai_campaign_recipients cr where cr.campaign_id = c.id and cr.variant = v_key;
    insert into public.push_queue (notification_id, user_id)
    select v_nid, cr.user_id from public.ai_campaign_recipients cr where cr.campaign_id = c.id and cr.variant = v_key;
    v_out := v_out || jsonb_build_object(v_key, jsonb_build_object('notification_id', v_nid, 'recipients', v_n));
  end loop;

  update public.ai_campaigns set status = 'sent', sent_at = now(), sent_by = p_sent_by, updated_at = now(),
    audience_count = v_count,
    results = jsonb_build_object('push', v_out, 'holdout',
      (select count(*) from public.ai_campaign_recipients where campaign_id = c.id and variant = 'holdout'))
   where id = c.id;
  perform public.log_admin_action('ai_campaign_send', 'ai_campaign', c.id::text,
    jsonb_build_object('audience', v_count, 'reward', c.reward_type, 'amount', c.reward_amount));

  return jsonb_build_object('ok', true, 'audience', v_count, 'notifications', v_out,
    'holdout', (select count(*) from public.ai_campaign_recipients where campaign_id = c.id and variant = 'holdout'));
end $$;

-- -----------------------------------------------------------------------------
-- 5) Tohum veriler: "Nasıl Çalışır" kartı yer tutuculu metne (yalnız el değmemiş tohum değeriyse)
-- -----------------------------------------------------------------------------
update public.app_settings
   set value = jsonb_build_object(
     'eyebrow', 'Kolay ve keyifli',
     'title', 'Huzur Kartı Nasıl Çalışır?',
     'subtitle', 'Daha fazla {urun}, daha fazla ödül. Sadece 3 adımda hemen başla.',
     'steps', jsonb_build_array(
       jsonb_build_object('title', 'Kasadaki QR kodu okut',
         'text', 'Ödemeden önce kasadaki QR kodu uygulamayla okut, yaprağını al.', 'image', ''),
       jsonb_build_object('title', 'Her {urun.loc} bir yaprak kazan',
         'text', 'Her alışverişte yaprak biriktir, seviyeni yükselt.', 'image', ''),
       jsonb_build_object('title', '{damga} yaprak, {bedava} {urun} bedava!',
         'text', '{damga} yaprak biriktirdiğinde {bedava} {urun.poss2} bizden.', 'image', '')))
 where key = 'home.how_it_works'
   and value = jsonb_build_object(
     'eyebrow', 'Kolay ve keyifli',
     'title', 'Huzur Kartı Nasıl Çalışır?',
     'subtitle', 'Daha fazla kahve, daha fazla ödül. Sadece 3 adımda hemen başla.',
     'steps', jsonb_build_array(
       jsonb_build_object('title', 'Kasadaki QR kodu okut',
         'text', 'Ödemeden önce kasadaki QR kodu uygulamayla okut, yaprağını al.', 'image', ''),
       jsonb_build_object('title', 'Her kahvede bir yaprak kazan',
         'text', 'Her alışverişte yaprak biriktir, seviyeni yükselt.', 'image', ''),
       jsonb_build_object('title', '{damga} yaprak, {bedava} kahve bedava!',
         'text', '{damga} yaprak biriktirdiğinde {bedava} kahven bizden.', 'image', '')));

-- Ayar açıklamaları (panelde görünür): yalnız tohum metniyse ürün-bağımsız metne.
update public.app_settings set description = 'Ücretsiz ödül ürünü için yaprak'
 where key = 'loyalty.stamp_goal' and description in ('Ücretsiz kahve için yaprak', 'Kaç yaprakta 1 ücretsiz kahve');
update public.app_settings set description = 'Kart dolunca verilecek ücretsiz ödül ürünü'
 where key = 'loyalty.free_per_card' and description = 'Kart dolunca verilecek ücretsiz kahve';
update public.app_settings set description = 'Ödül dönemi birincisine verilen ücretsiz ödül ürünü'
 where key = 'games.prize_rewards' and description in ('Ödül dönemi birincisine verilen ücretsiz kahve', 'Ay birincisine verilen ücretsiz kahve');
update public.app_settings set description = 'Ücretsiz ödül ürününü arkadaşa hediye etme'
 where key = 'gift.enabled' and description = 'Ücretsiz kahveyi arkadaşa hediye etme';
