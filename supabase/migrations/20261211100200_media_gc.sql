-- =============================================================================
-- R2 görsel bakımı (ayda bir): kullanılmayan görselleri temizletir.
--
-- Panelden yüklenen görseller Cloudflare R2'de durur ve https://<site>/media/<modül>/<dosya>
-- adresiyle veritabanına yazılır (image_url, Markdown gövdeleri, ayar JSON'ları …).
-- Mobil uygulama da web sitesi de görsel adreslerini YALNIZ veritabanından okur; bu yüzden
-- "kullanılıyor mu?" sorusunun kesin cevabı veritabanıdır.
--
-- media_references(): public şemadaki TÜM tabloların TÜM metin/JSON sütunlarını tarar ve geçen
--   /media/… anahtarlarını döndürür (yeni tablo/sütun eklense de kendiliğinden kapsanır).
-- run_media_gc(): bu listeyi sitenin worker'ına gönderir (POST /serenity-p/api/media/gc).
--   Silme kararını worker verir (30 gün yeni görsel koruması, iki aşamalı onay, toplu silme
--   frenleri — bkz. serentycafe-landing/worker/media-gc.js).
--
-- Vault (docs/SUPABASE_SETUP.md):
--   media_gc_secret  Cloudflare Worker sırrı MEDIA_GC_SECRET ile aynı değer (en az 32 karakter)
--   site_url         isteğe bağlı; yoksa https://serenitycafetr.com
--
-- Elle deneme (silmeden rapor): select public.run_media_gc(true);
--   Sonuç: select status_code, content from net._http_response order by id desc limit 1;
-- =============================================================================

create or replace function public.media_references()
returns text[] language plpgsql stable security definer set search_path = '' as $$
declare
  r record;
  v_found text[];
  v_all text[] := '{}';
  c_re constant text := '/media/([a-z_]{2,30}/[a-z0-9-]{1,80}\.(?:webp|jpg|png))';
begin
  for r in
    select c.table_name, c.column_name
      from information_schema.columns c
      join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
     where c.table_schema = 'public'
       and t.table_type = 'BASE TABLE'
       and (c.data_type in ('text', 'character varying', 'json', 'jsonb')
            or (c.data_type = 'ARRAY' and c.udt_name in ('_text', '_varchar')))
  loop
    execute format(
      'select array_agg(distinct m[1]) from %I.%I x, lateral regexp_matches(x.%I::text, $1, ''g'') m where x.%I::text like ''%%/media/%%''',
      'public', r.table_name, r.column_name, r.column_name)
      into v_found using c_re;
    if v_found is not null then
      v_all := v_all || v_found;
    end if;
  end loop;
  return array(select distinct unnest(v_all) order by 1);
end $$;

create or replace function public.run_media_gc(p_dry_run boolean default false, p_force boolean default false)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_url text; v_secret text; v_id bigint;
begin
  begin
    execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'media_gc_secret'$q$ into v_secret;
    execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'site_url'$q$ into v_url;
  exception when others then
    return null;
  end;
  if v_secret is null then
    raise notice 'run_media_gc: vault.media_gc_secret yok, bakım atlandı';
    return null;
  end if;
  v_url := rtrim(coalesce(nullif(v_url, ''), 'https://serenitycafetr.com'), '/');
  execute 'select net.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := 60000)'
    into v_id
    using v_url || '/serenity-p/api/media/gc',
          jsonb_build_object('Content-Type', 'application/json', 'x-gc-secret', v_secret),
          jsonb_build_object('refs', to_jsonb(public.media_references()), 'dry_run', p_dry_run, 'force', p_force);
  return v_id;
end $$;

-- Yalnız veritabanı (cron / SQL editörü) çağırır; istemcilere kapalı.
revoke execute on function public.media_references(), public.run_media_gc(boolean, boolean) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    -- Her ayın 1'i, 03:30 UTC (06:30 TSİ).
    perform cron.schedule('serenity-media-gc', '30 3 1 * *', 'select public.run_media_gc()');
  end if;
end $$;
