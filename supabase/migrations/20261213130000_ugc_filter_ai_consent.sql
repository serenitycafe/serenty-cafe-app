-- App Store 1.2 (kullanıcı içeriği) ve 5.1.2(i) (üçüncü taraf yapay zekâ) için:
-- 1) Uygunsuz ifade filtresi: blog yorumları (ekle/düzenle) ve hediye notları yayınlanmadan önce kontrol edilir.
-- 2) Fal için yapay zekâ izni: profiles.ai_consent_at + set_ai_consent RPC (uygulama ilk faldan önce sorar).

-- -----------------------------------------------------------------------------
-- 1) Uygunsuz ifade filtresi
-- -----------------------------------------------------------------------------
-- Normalleştirme: küçük harf, yaygın rakam/simge yerine koymaları (0→o, 1→i, 3→e, 4→a, 5→s, @→a, $→s),
-- kelime içindeki ayraçlar (s.i.k, s-i-k, s*i*k) silinir. Kelimeler arası boşluk korunur
-- (ör. "tamam inan" → "tamaminan" gibi yanlış eşleşme olmasın).
-- Türkçe "ı" → "i" ÇEVRİLMEZ: "sık", "sıkıntı" gibi masum kelimeler yakalanmasın.
create or replace function public._text_is_offensive(p_text text)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  v text;
begin
  if p_text is null or btrim(p_text) = '' then
    return false;
  end if;
  v := lower(p_text);
  v := translate(v, '013457@$', 'oieastas');
  v := regexp_replace(v, '([[:alpha:]])[.\-_*+~^''`]+(?=[[:alpha:]])', '\1', 'g');

  -- Tek başına kelime olarak geçenler (başka kelimelerin parçası olabilecek kısa ifadeler)
  if v ~ '(^|[^[:alpha:]])(amk|aq|amq|mk|oç|piç|piçler|göt|götü|götün|sik|sikik|sikko|ibne|ibneler|puşt|pust|yarak|dick|cunt|slut|whore|bitch|bitches|shit|shitty|fag|fags|nigga|niggas)([^[:alpha:]]|$)' then
    return true;
  end if;

  -- Kelime başında geçenler ("tamamına" gibi masum kelimeler yakalanmasın)
  if v ~ '(^|[^[:alpha:]])(amına|amina|amını)' then
    return true;
  end if;

  -- Kelime içinde geçtiği her yerde uygunsuz olanlar
  if v ~ '(orospu|orosbu|siktir|sikerim|sikeyim|sikiyim|siktiğ|sikiş|yarrak|dalyarak|amcık|amcik|amina koy|aminakoy|amınako|aminako|ananı sik|anani sik|pezevenk|kahpe|yavşak|yavsak|gavat|kaltak|şerefsiz|serefsiz|fahişe|fahise|götveren|gotveren|kerhane|sürtük|surtuk|fuck|bullshit|asshole|motherf|faggot|nigger|pussy|bastard)' then
    return true;
  end if;

  return false;
end $$;

revoke all on function public._text_is_offensive(text) from public, anon, authenticated;

-- Blog yorumu ekle — öncekiyle aynı, ek olarak uygunsuz ifade kontrolü
create or replace function public.post_comment_add(p_post text, p_body text, p_parent uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user   uuid := public._require_user();
  v_body   text := btrim(coalesce(p_body, ''));
  v_parent uuid;
  v_row    public.post_comments;
  v_pr     public.profiles;
begin
  if char_length(v_body) = 0 then
    return jsonb_build_object('ok', false, 'code', 'empty', 'message', 'Yorum boş olamaz');
  end if;
  if char_length(v_body) > 1000 then
    return jsonb_build_object('ok', false, 'code', 'long', 'message', 'Yorum en fazla 1000 karakter olabilir');
  end if;
  if public._text_is_offensive(v_body) then
    return jsonb_build_object('ok', false, 'code', 'offensive', 'message', 'Yorumun Topluluk Kuralları''na uymayan ifadeler içeriyor. Lütfen düzenleyip tekrar dene.');
  end if;
  if not public._post_live(p_post) then
    return jsonb_build_object('ok', false, 'code', 'post', 'message', 'Yazı bulunamadı');
  end if;
  if p_parent is not null then
    select coalesce(c.parent_id, c.id) into v_parent from public.post_comments c where c.id = p_parent and c.post_id = p_post;
    if v_parent is null then
      return jsonb_build_object('ok', false, 'code', 'parent', 'message', 'Yanıtlanan yorum silinmiş');
    end if;
  end if;
  if exists (select 1 from public.post_comments where user_id = v_user and created_at > now() - interval '15 seconds') then
    return jsonb_build_object('ok', false, 'code', 'rate', 'message', 'Biraz bekleyip tekrar dene');
  end if;
  if (select count(*) from public.post_comments where user_id = v_user and created_at > now() - interval '1 day') >= 30 then
    return jsonb_build_object('ok', false, 'code', 'daily', 'message', 'Bugünlük yorum sınırına ulaştın');
  end if;

  insert into public.post_comments (post_id, user_id, body, parent_id)
  values (p_post, v_user, v_body, v_parent) returning * into v_row;
  select * into v_pr from public.profiles where id = v_user;
  return jsonb_build_object('ok', true, 'comment',
    public._post_comment_json(v_row, v_pr.first_name, v_pr.last_name) || jsonb_build_object('replies', '[]'::jsonb));
end $$;

-- Kendi yorumunu düzenle — öncekiyle aynı, ek olarak uygunsuz ifade kontrolü
create or replace function public.post_comment_update(p_id uuid, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public._require_user();
  v_body text := btrim(coalesce(p_body, ''));
  v_row  public.post_comments;
begin
  if char_length(v_body) = 0 then
    return jsonb_build_object('ok', false, 'code', 'empty', 'message', 'Yorum boş olamaz');
  end if;
  if char_length(v_body) > 1000 then
    return jsonb_build_object('ok', false, 'code', 'long', 'message', 'Yorum en fazla 1000 karakter olabilir');
  end if;
  if public._text_is_offensive(v_body) then
    return jsonb_build_object('ok', false, 'code', 'offensive', 'message', 'Yorumun Topluluk Kuralları''na uymayan ifadeler içeriyor. Lütfen düzenleyip tekrar dene.');
  end if;
  update public.post_comments
     set body = v_body, edited_at = case when body is distinct from v_body then now() else edited_at end
   where id = p_id and user_id = v_user
  returning * into v_row;
  if v_row.id is null then
    return jsonb_build_object('ok', false, 'code', 'not_found', 'message', 'Yorum bulunamadı');
  end if;
  return jsonb_build_object('ok', true, 'comment',
    jsonb_build_object('id', v_row.id, 'body', v_row.body, 'edited', v_row.edited_at is not null));
end $$;

-- Güvenlik ağı: yorum tablosuna hangi yoldan yazılırsa yazılsın uygunsuz içerik kaydedilmez.
create or replace function public._post_comments_filter()
returns trigger language plpgsql set search_path = '' as $$
begin
  if public._text_is_offensive(new.body) then
    raise exception 'Yorumun Topluluk Kuralları''na uymayan ifadeler içeriyor.' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists post_comments_filter on public.post_comments;
create trigger post_comments_filter before insert or update of body on public.post_comments
  for each row execute function public._post_comments_filter();

-- Hediye notları (alıcıya görünür): uygunsuz notla hediye gönderilemez.
create or replace function public._coffee_gifts_filter()
returns trigger language plpgsql set search_path = '' as $$
begin
  if public._text_is_offensive(new.note) then
    raise exception 'Hediye notun Topluluk Kuralları''na uymayan ifadeler içeriyor. Lütfen notu düzenle.' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists coffee_gifts_filter on public.coffee_gifts;
create trigger coffee_gifts_filter before insert or update of note on public.coffee_gifts
  for each row execute function public._coffee_gifts_filter();

-- -----------------------------------------------------------------------------
-- 2) Fal için yapay zekâ (OpenAI) izni
-- -----------------------------------------------------------------------------
alter table public.profiles add column if not exists ai_consent_at timestamptz;

-- p_accept true → izin verildi (zaman damgası), false → izin geri alındı. Dönüş: { ok, ai_consent_at }
create or replace function public.set_ai_consent(p_accept boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public._require_user();
  v_at   timestamptz;
begin
  update public.profiles
     set ai_consent_at = case when p_accept then coalesce(ai_consent_at, now()) else null end
   where id = v_user
  returning ai_consent_at into v_at;
  return jsonb_build_object('ok', true, 'ai_consent_at', v_at);
end $$;

-- İzin durumu: { ai_consent_at } (null → izin yok)
create or replace function public.my_ai_consent()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('ai_consent_at', p.ai_consent_at)
    from public.profiles p where p.id = public._require_user();
$$;

revoke all on function public.set_ai_consent(boolean) from public, anon;
revoke all on function public.my_ai_consent() from public, anon;
grant execute on function public.set_ai_consent(boolean) to authenticated;
grant execute on function public.my_ai_consent() to authenticated;
