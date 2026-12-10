-- =============================================================================
-- Ödül ürünü: seed metinlerini yer tutucuya çevir
-- =============================================================================
-- Seviye avantajları, başarım açıklamaları, çark ödülü ve oyun ödülü metinleri düz "kahve" yazıyordu;
-- panelde ürün değişince (bira, çay…) bunlar eski kalıyordu. Mobil uygulama bu alanları
-- fillItem ile doldurur (src/state/catalog.js), panel önizlemeleri de doldurur.
-- Yalnız satır hâlâ ilk seed değerindeyse güncellenir: yöneticinin düzenlediği metne dokunulmaz.
-- Tekrar çalıştırılabilir.
-- =============================================================================

update public.tiers set perk = 'Her 8 {urun.loc} 1 {urun} hediye'
 where id = 'filiz' and perk = 'Her 8 kahvede 1 kahve hediye';
update public.tiers set perk = 'Doğum gününde tatlı + {urun}'
 where id = 'defne' and perk = 'Doğum gününde tatlı + kahve';

update public.achievements a set description = v.new
  from (values
    ('a1', 'İlk kahveni al',               'İlk {urun.poss2_acc} al'),
    ('a2', '10 kahve',                     '10 {urun}'),
    ('a3', '25 kahve',                     '25 {urun}'),
    ('a4', '50 kahve',                     '50 {urun}'),
    ('a5', 'İlk ücretsiz kahven',          'İlk ücretsiz {urun.poss2}'),
    ('a6', 'Bir arkadaşına kahve gönder',  'Bir arkadaşına {urun} gönder'),
    ('a8', '09:00''dan önce 5 kahve',      '09:00''dan önce 5 {urun}'),
    ('a9', '23:00''dan sonra 5 kahve',     '23:00''dan sonra 5 {urun}')
  ) v(id, old, new)
 where a.id = v.id and a.description = v.old;

update public.wheel_prizes
   set label = '2. {urun}',
       title = 'İkinci {urun.poss2} %50 indirimli',
       detail = 'Aynı siparişteki ikinci {urun.loc}'
 where id = 'coffee50' and label = '2. kahve' and title = 'İkinci kahven %50 indirimli'
   and detail = 'Aynı siparişteki ikinci kahvede';

update public.app_settings
   set value = jsonb_build_object(
         'title', 'Her ay oyunlarda 1. olana ücretsiz {urun}',
         'sub',   'Her oyunun ay sonu birincisine ücretsiz {urun}')
       || (value - 'title' - 'sub')
 where key = 'games.prize'
   and value->>'title' = 'Her ay oyunlarda 1. olana ücretsiz kahve'
   and value->>'sub'   = 'Her oyunun ay sonu birincisine ücretsiz kahve';
