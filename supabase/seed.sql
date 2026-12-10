-- OTOMATİK ÜRETİLDİ: node supabase/scripts/generate-seed.mjs — elle düzenlemeyin.
-- Başlangıç verisi; mevcut kayıtların üzerine yazmaz (on conflict do nothing).

insert into public.app_settings (key, value, is_public, description) values
  ('business.info', '{"name":"Serenity Cafe","slogan":"Keyfin en huzurlu hali.","instagram":"serentycafe","instagramUrl":"https://www.instagram.com/serentycafe/","phone":"0551 706 31 31","phoneTel":"tel:+905517063131","region":"Harbiye, Defne / Hatay","address":"Harbiye Mah., Defne / Hatay","mapsUrl":"https://maps.google.com/?q=Serenity+Cafe+Harbiye+Defne+Hatay","hours":[{"day":"Hafta içi","time":"08:00 – 00:00"},{"day":"Hafta sonu","time":"09:00 – 01:00"}]}'::jsonb, true, 'İşletme bilgileri (ana sayfa, profil, iletişim)'),
  ('loyalty.stamp_goal', '8'::jsonb, true, 'Kaç yaprakta 1 ücretsiz kahve'),
  ('loyalty.welcome_stamps', '0'::jsonb, true, 'Yeni üyeye hoş geldin yaprağı'),
  ('loyalty.qr_ttl_seconds', '120'::jsonb, false, 'Kasa QR kodunun geçerlilik süresi (sn, 30–900)'),
  ('loyalty.max_qr_per_day', '10'::jsonb, false, 'Bir müşterinin günde en fazla yaprak okutması'),
  ('loyalty.max_stamps_per_qr', '10'::jsonb, false, 'Tek QR ile verilebilecek en fazla yaprak'),
  ('loyalty.birthday_notification', 'true'::jsonb, false, 'Doğum gününde kutlama bildirimi gönder'),
  ('referral.reward_stamps', '1'::jsonb, true, 'Davet ödülü (iki tarafa) yaprak'),
  ('referral.window_days', '14'::jsonb, true, 'Kayıttan sonra davet kodu girme süresi (gün)'),
  ('gift.enabled', 'true'::jsonb, true, 'Ücretsiz kahveyi arkadaşa hediye etme'),
  ('wheel.enabled', 'true'::jsonb, true, 'Günün Çarkı açık'),
  ('wheel.cooldown_hours', '24'::jsonb, true, 'İki çevirme arası süre (saat)'),
  ('wheel.coupon_days', '7'::jsonb, true, 'Çark kuponu geçerlilik süresi (gün)'),
  ('games.prize', '{"title":"Her ay oyunlarda 1. olana ücretsiz kahve","sub":"Her oyunun ay sonu birincisine ücretsiz kahve"}'::jsonb, true, 'Oyun ödülü metni'),
  ('games.prize_rewards', '1'::jsonb, true, 'Ay birincisine verilen ücretsiz kahve'),
  ('legal.terms_version', '"1.0"'::jsonb, true, 'Geçerli sözleşme sürümü (değişince kullanıcıdan yeniden onay alınır)'),
  ('app.min_version', '{"ios":"1.0.0","android":"1.0.0"}'::jsonb, true, 'Zorunlu güncelleme için en düşük sürüm'),
  ('app.store_urls', '{"ios":null,"android":null}'::jsonb, true, 'Mağaza bağlantıları')
on conflict do nothing;

insert into public.menu_categories (key, label, sort) values
  ('hot', 'Sıcak Kahveler', 0),
  ('cold', 'Soğuk İçecekler', 10),
  ('tea', 'Çay & Bitki', 20),
  ('dessert', 'Tatlılar', 30),
  ('food', 'Kahvaltı & Atıştırmalık', 40)
on conflict do nothing;

insert into public.products (id, category_key, name, description, price, art, tint, tags, kcal, popular, image_key, sort) values
  ('p1', 'hot', 'Serenity Latte', 'Çift shot espresso, ipeksi süt köpüğü ve hafif vanilya. Evimizin imzası.', 135, 'latte', '#C9A27A', array['İmza']::text[], 190, true, 'p1', 0),
  ('p2', 'hot', 'Flat White', 'Yoğun ristretto ve ince mikro köpük.', 125, 'latte', '#B58B63', '{}'::text[], 120, false, 'p2', 10),
  ('p3', 'hot', 'Türk Kahvesi', 'Közde pişmiş, yanında lokum ve su ile.', 85, 'turkish', '#6B4426', array['Klasik']::text[], 10, true, 'p3', 20),
  ('p4', 'hot', 'Americano', 'Espresso ve sıcak su, sade ve dengeli.', 105, 'espresso', '#5B3A24', '{}'::text[], 15, false, 'p4', 30),
  ('p5', 'hot', 'Fıstıklı Latte', 'Antep fıstığı sosu, espresso ve süt. Üzerinde fıstık kırığı.', 150, 'latte', '#8FA86B', array['Yeni']::text[], 260, true, 'p5', 40),
  ('p6', 'hot', 'Mocha', 'Belçika çikolatası, espresso ve süt köpüğü.', 140, 'latte', '#7A5235', '{}'::text[], 290, false, 'p6', 50),
  ('p7', 'cold', 'Iced Latte', 'Buz, espresso ve soğuk süt. Yaz klasiği.', 140, 'iced', '#D2B48C', '{}'::text[], 150, true, 'p7', 60),
  ('p8', 'cold', 'Cold Brew', '18 saat soğuk demleme, düşük asidite.', 145, 'iced', '#5B3A24', array['Yeni']::text[], 5, false, 'p8', 70),
  ('p9', 'cold', 'Matcha Iced Latte', 'Seremoni matcha, buz ve süt.', 155, 'iced', '#8DB36B', '{}'::text[], 170, false, 'p9', 80),
  ('p10', 'cold', 'Ev Yapımı Limonata', 'Taze sıkım limon ve nane, Harbiye esintisi.', 110, 'lemonade', '#F2D36B', '{}'::text[], 120, false, 'p10', 90),
  ('p11', 'cold', 'Nar Ekşili Soda', 'Hatay narı ve maden suyu.', 95, 'lemonade', '#C8553D', array['Yöresel']::text[], 60, false, 'p11', 100),
  ('p12', 'tea', 'İnce Belli Çay', 'Taze demlenmiş Rize çayı.', 35, 'tea', '#B5502B', '{}'::text[], 2, false, 'p12', 110),
  ('p13', 'tea', 'Defne & Ihlamur', 'Defne yaprağı ve ıhlamur ile sakinleştirici bitki çayı.', 75, 'herbal', '#A3B86C', array['Huzur']::text[], 4, false, 'p13', 120),
  ('p14', 'dessert', 'Künefe', 'Hatay usulü, taze peynir ve kadayıf; yanında kaymak.', 180, 'kunefe', '#E39B3B', array['Yöresel']::text[], 520, true, 'p14', 130),
  ('p15', 'dessert', 'San Sebastian', 'Yanık cheesecake, akışkan iç.', 165, 'cake', '#D9A36B', '{}'::text[], 430, true, 'p15', 140),
  ('p16', 'dessert', 'Tiramisu', 'Mascarpone kreması ve espresso emdirilmiş kedi dili.', 155, 'cake', '#8B5E3C', '{}'::text[], 410, false, 'p16', 150),
  ('p17', 'dessert', 'Brownie & Dondurma', 'Sıcak brownie, vanilyalı dondurma.', 145, 'cake', '#5B3A24', '{}'::text[], 480, false, 'p17', 160),
  ('p18', 'food', 'Tereyağlı Kruvasan', 'Fransız tereyağıyla günlük pişen kruvasan.', 95, 'croissant', '#E1B66B', '{}'::text[], 330, false, 'p18', 170),
  ('p19', 'food', 'Serenity Kahvaltı Tabağı', 'Hatay peynirleri, zeytin, cevizli biber, bal-kaymak, sıcaklar.', 420, 'plate', '#78936A', array['Hafta sonu']::text[], 780, false, 'p19', 180),
  ('p20', 'food', 'Avokadolu Tost', 'Ekşi maya ekmek, avokado ezmesi, poşe yumurta.', 175, 'plate', '#8DB36B', '{}'::text[], 450, false, 'p20', 190)
on conflict do nothing;

insert into public.product_picks (product_id, reason, note, sort) values
  ('p19', 'Hatay''ın imzası', 'Hatay peynirleri, cevizli biber ve bal-kaymakla hafta sonu sofrası.', 0),
  ('p5', 'Yeni · Antep fıstığıyla', 'Fıstık sosu, çift shot espresso ve ipeksi süt.', 10),
  ('p13', 'Harbiye defnesiyle', 'Defne yaprağı ve ıhlamurla akşamüstü sakinliği.', 20),
  ('p11', 'Hatay''dan serinlik', 'Nar ekşisi, taze nane ve maden suyu; hafif ekşi, çok ferah.', 30),
  ('p9', 'Barista önerisi', 'Seremonik matcha, buz ve süt; kahveye yeşil bir ara.', 40)
on conflict do nothing;

insert into public.campaigns (id, eyebrow, title, text, detail, colors, icon, badge, image_key, sort) values
  ('c1', 'HER GÜN 14:00 – 17:00', 'Huzur Saati', 'Tüm soğuk içeceklerde %20 indirim.', 'Öğleden sonra molası için birebir: Huzur Saati boyunca menüdeki tüm soğuk içecekler %20 indirimli. Kasadaki QR''ı uygulamadan okutman yeterli.', array['#2D5925', '#193B24']::text[], 'weather-sunny', '%20', 'o3', 0),
  ('c2', 'CUMARTESİ & PAZAR', 'Harbiye Brunch', 'Kahvaltı tabağına sınırsız çay bizden.', 'Hafta sonu 09:00–13:00 arası Serenity Kahvaltı Tabağı siparişlerinde sınırsız ince belli çay ikramımızdır. Rezervasyon için bizi arayabilirsin.', array['#C5A46D', '#9C7B45']::text[], 'food-croissant', 'ÇAY', 'o2', 10),
  ('c3', 'ÖĞRENCİLERE ÖZEL', 'Kampüs Kartı', 'Öğrenci kimliğine tüm kahvelerde %15.', 'Hatay''daki tüm üniversite öğrencilerine hafta içi her gün tüm kahvelerde %15 indirim. Kimliğini kasada göstermen yeterli.', array['#78936A', '#4F6B45']::text[], 'school-outline', '%15', null, 20),
  ('c4', 'DOĞUM GÜNÜN KUTLU OLSUN', 'Pastan Bizden', 'Doğum gününde bir dilim pasta hediye.', 'Doğum gününde Serenity''ye uğra, dilediğin pastadan bir dilim bizden. Uygulamada doğum tarihinin kayıtlı olması yeterli.', array['#233026', '#3C4C3F']::text[], 'cake-variant-outline', 'Hediye', null, 30),
  ('c5', 'SANA ÖZEL · 08:00 – 11:00', 'Sabah Kahven %15', 'Saat 11:00''e kadar tüm sıcak kahvelerde %15 indirim.', 'Sabahları Serenity Latte''ni aksatmadığını biliyoruz. Bu hafta 08:00 ile 11:00 arasında aldığın tüm sıcak kahveler senin için %15 indirimli. Kasadaki QR''ı okutman yeterli; indirim otomatik uygulanır.', array['#2D5925', '#193B24']::text[], 'sun', '%15', 'o1', 40),
  ('c6', 'SANA ÖZEL · PAZAR AKŞAMINA KADAR', 'Tatlı Molası', 'Kahvenin yanında tüm tatlılarda %25 indirim.', 'Geçen hafta San Sebastian''ı çok sevdin. Bu hafta kahvenin yanında aldığın tüm tatlılar senin için %25 indirimli: künefe, tiramisu, brownie ya da yine San Sebastian.', array['#7A5235', '#3D2A1C']::text[], 'cake-slice', '%25', 'o4', 50)
on conflict do nothing;

insert into public.offers (id, campaign_id, eyebrow, title, text, expires_label, highlight, image_key, sort) values
  ('of1', 'c5', 'Sabah ritüelin', '{ad}, sabah kahven %15 indirimli', '11:00''e kadar tüm sıcak kahvelerde', '3 gün kaldı', true, 'o1', 0),
  ('of2', 'c6', 'San Sebastian''ı sevdin', 'Kahvenin yanına tatlı, %25 indirimle', 'Tüm tatlılarda, kahve siparişinle birlikte', 'Pazar akşamına kadar', true, 'o4', 10),
  ('of3', 'c1', 'Her gün 14:00 – 17:00', 'Huzur Saati: soğuk içecekler %20', 'Öğleden sonra molası için birebir', 'Her gün', false, 'o3', 20),
  ('of4', 'c2', 'Cumartesi & pazar', 'Harbiye Brunch''ta çay bizden', 'Kahvaltı tabağına sınırsız ince belli çay', 'Bu hafta sonu', false, 'o2', 30)
on conflict do nothing;

insert into public.posts (id, category, title, excerpt, author, author_role, minutes, body, image_key, featured, published_at, sort) values
  ('j1', 'Demleme', 'Evde V60: dört adımda berrak bir fincan', 'Filtre kahvenin sırrı pahalı ekipman değil; doğru öğütüm, doğru su ve biraz sabır.', 'Deniz Aksoy', 'Baş barista', 4, '["Serenity''de her sabah bar açılmadan önce ilk demlemeyi V60 ile yaparız. Hem günün kahvesini tadarız hem de makinelerin uğultusu başlamadan birkaç dakikalık sessizliğin keyfini çıkarırız. Bu ritüeli evinize taşımak sandığınızdan kolay.",{"h":"Önce oranı belirleyin"},"Başlangıç için 15 gram kahveye 250 gram su iyi bir dengedir. Kahveyi demlemeden hemen önce, iri deniz tuzu kalınlığında öğütün. Fazla ince öğütüm acı, fazla kalın öğütüm ise sulu ve ekşi bir fincan demektir.",{"h":"Suyun sıcaklığı"},"Kaynayan suyu ocaktan alıp otuz saniye bekletin; aradığınız sıcaklık 92–94 derece civarıdır. Filtre kâğıdını sıcak suyla ıslatmayı unutmayın: Hem kâğıt tadını giderir hem de demliği ısıtır.","İlk 40 gram suyu kahvenin tamamını ıslatacak şekilde dökün ve 30 saniye bekleyin. Taze kavrulmuş kahve bu sırada kabarır ve içindeki karbondioksiti bırakır. Biz buna kahvenin nefes alması diyoruz.",{"quote":"İyi bir filtre kahve acele etmez; siz de etmeyin."},"Kalan suyu ortadan dışa doğru, küçük dairelerle ve üç seferde dökün. Toplam demleme süresi iki buçuk ile üç dakika arasında olmalı. Fincanınız ılıdıkça yeniden tadın; iyi bir kahvenin asıl karakteri sıcaklık biraz düştüğünde ortaya çıkar.","Hangi çekirdekle başlayacağınızdan emin değilseniz kasada sormanız yeterli. Haftanın filtre kahvesini 250 gramlık paketler halinde, sizin demleme yönteminize göre öğütüp veriyoruz."]'::jsonb, 'b1', true, '2026-11-28T09:00:00+03:00', 0),
  ('j2', 'Barista notları', 'Latte art bir süs değil, bir ölçü', 'Fincandaki yaprak deseni, sütün doğru sıcaklıkta ve doğru dokuda olduğunu söyler.', 'Deniz Aksoy', 'Baş barista', 3, '["Bir latte''nin üzerindeki yaprak ya da kalp deseni çoğu zaman fotoğraf için yapılmış bir süs gibi görünür. Oysa barista için bu desen, işin doğru yapıldığının en hızlı kanıtıdır.",{"h":"Sütün dokusu"},"Desen ancak mikro köpükle çizilebilir: Göz görmeyecek kadar küçük kabarcıklardan oluşan, boya kıvamında parlak bir süt. Sütü fazla havalandırırsanız köpük kalınlaşır ve fincanda dağılır; az havalandırırsanız desen yüzeye hiç çıkmaz.",{"h":"Doğru sıcaklık"},"Sütü 60–65 derecede bırakırız. Bu sıcaklıkta süt en tatlı halindedir ve kahvenin aromasını bastırmaz. Daha sıcak bir süt hem tadı düzleştirir hem de deseni bozar.",{"quote":"Güzel bir desen, iyi bir yudumun habercisidir."},"Serenity Latte''de çift shot espresso ve hafif vanilya kullanıyoruz; desen ise her baristanın kendi imzası. Bir sonraki ziyaretinizde bar önünde birkaç dakika durup izleyin: Sabahları Deniz''in yaprakları, akşamları Ece''nin kuğuları meşhurdur."]'::jsonb, 'b2', false, '2026-11-24T09:00:00+03:00', 10),
  ('j3', 'Yeni kavrum', 'Bu ayın filtre kahvesi: Etiyopya Guji', 'Şeftali, yasemin ve bergamot notalarıyla, sade içildiğinde parlayan bir kahve.', 'Serenity Mutfağı', 'Kavurma ekibi', 3, '["Bu ay filtre kahve demliğimizde Etiyopya''nın güneyindeki Guji bölgesinden gelen yıkanmış bir kahve var. Deniz seviyesinden yaklaşık 2000 metre yükseklikte yetişen bu çekirdekler, yavaş olgunlaşmanın verdiği tatlılıkla tanınır.",{"h":"Fincanda neler var?"},"Açık kavurduk; amacımız çekirdeğin doğal meyvemsiliğini korumaktı. İlk yudumda şeftali ve olgun kayısı, kahve ılıdıkça yasemin ve hafif bir bergamot hissedeceksiniz. Gövdesi hafif, bitişi temiz ve çay gibi.","Sütlü içeceklerde değil, sade içildiğinde en iyi halini gösteren bir kahve. Bu yüzden onu V60 ile servis ediyoruz. Soğuk demleme sevenler için hafta sonları sınırlı sayıda Guji cold brew de hazırlıyoruz.",{"quote":"Açık kavrum, çekirdeğin geldiği yeri anlatmasına izin verir."},"Guji, ay sonuna kadar ya da çuvallar bitene kadar menüde. Kasada çekirdek olarak da satın alabilirsiniz; Huzur Kartınızı okutursanız her paket kartınıza bir yaprak ekler."]'::jsonb, 'b3', false, '2026-11-20T09:00:00+03:00', 20),
  ('j4', 'Etkinlik', 'Kitap & Kahve akşamları başlıyor', 'Her perşembe 19:00''da, pencere kenarındaki uzun masada bir kitap ve bir fincan kahve.', 'Serenity Mutfağı', 'Etkinlik ekibi', 2, '["Harbiye''nin akşamları sakindir; biz de bu sakinliği paylaşmak istedik. Aralık ayından itibaren her perşembe saat 19:00''da Serenity''nin uzun masası okurlara ayrılıyor.",{"h":"Nasıl işliyor?"},"Her ay bir kitap seçiyor ve dört perşembe boyunca bölüm bölüm konuşuyoruz. Aralık kitabı, Hatay''ın bereketli topraklarını ve mutfağını anlatan bir anı kitabı. Kitabı bitirmemiş olsanız da gelebilirsiniz; dinlemek de bir katılımdır.","Katılım ücretsiz. Akşam boyunca filtre kahve ve defne-ıhlamur demlemesi bizden, tatlılarda ise kitap kulübü üyelerine %15 indirim var. Yer sınırlı olduğu için telefonla yerinizi ayırtmanızı öneririz.",{"quote":"Bazı kitaplar yalnız okunur, bazıları bir masada paylaşılınca güzelleşir."},"Bir kitap önermek isterseniz kasadaki deftere yazabilir ya da Instagram''da @serentycafe hesabımıza mesaj gönderebilirsiniz."]'::jsonb, 'b4', false, '2026-11-18T09:00:00+03:00', 30),
  ('j5', 'Hikâyemiz', 'Harbiye''de, acele etmeyenler için bir köşe', 'Şelalelerin ve defne ağaçlarının gölgesinde Serenity nasıl doğdu?', 'Serenity Mutfağı', 'Serenity Cafe', 4, '["Harbiye, Antakya''nın birkaç kilometre güneyinde, şelaleleri ve defne ağaçlarıyla bilinen yeşil bir yamaçtır. Antik çağda Daphne adıyla anılan bu yer, yüzyıllardır şehirden kaçıp nefes almak isteyenlerin durağı olmuş.","Serenity''yi kurarken tam da bu duyguyu hedefledik: Kapıdan girdiğinizde telaşın dışarıda kalması. Ahşap masalar, bol yeşil, akşamları yanan sıcak ışıklar ve aceleye getirilmemiş bir fincan kahve.",{"h":"Adımızın hikâyesi"},"Serenity, İngilizcede dinginlik demek. Logomuzdaki defne yaprağı ise Harbiye''ye bir selam: Bu topraklarda defne, hem bereketin hem de huzurun simgesi. Menümüzdeki defne-ıhlamur çayı da bu yüzden var.",{"quote":"Keyfin en huzurlu hali, biraz da yavaşlamaktır."},"Bugün Serenity; sabah işe gitmeden kahvesini alanların, öğleden sonra ders çalışan öğrencilerin ve akşamları kitabını getirenlerin ortak köşesi. Sizi de bekliyoruz; masanız hazır."]'::jsonb, 's3', false, '2026-11-10T09:00:00+03:00', 40),
  ('j6', 'Hatay mutfağı', 'Künefenin yanına neden sade kahve?', 'Hatay''ın en sevilen tatlısı ile Türk kahvesinin yüzyıllık dostluğu.', 'Serenity Mutfağı', 'Mutfak ekibi', 3, '["Hatay''da bir sofradan künefe kalkmadan önce mutlaka kahve gelir. Bu bir alışkanlıktan çok bir denge meselesidir: Şerbetin tatlılığı ve peynirin hafif tuzu, sade bir kahvenin acılığıyla yerine oturur.",{"h":"Doğru künefe"},"Künefemizi Hatay usulü, taze künefe peyniri ve tel kadayıfla hazırlıyoruz. Sipariş geldiğinde bakır tepside pişer, yanında kaymakla servis edilir. Birkaç dakika beklemek gerekir; çünkü künefe ancak sıcakken künefedir.","Yanına şekerli kahve yerine sade ya da az şekerli Türk kahvesi öneririz. Kahve tercih etmeyenler için ince belli bardakta taze demlenmiş çay da aynı dengeyi kurar.",{"quote":"Tatlıyı tatlı yapan, yanındaki acıdır."},"Künefe ve Türk kahvesi ikilisi her gün menüde. Kasadaki QR''ı okutmayı unutma; kahven kartına bir yaprak olarak işlenir."]'::jsonb, 'p14', false, '2026-11-06T09:00:00+03:00', 50),
  ('j7', 'Barista notları', 'Espresso: yirmi beş saniyenin hikâyesi', 'Her latte''nin, her americano''nun temelinde aynı kısa ve hassas an var.', 'Ece Karaman', 'Barista', 3, '["Menümüzdeki kahvelerin çoğu aynı yerden başlar: Portafiltreden süzülen koyu ve yoğun bir espresso. Bu birkaç yudumluk kahve, 18 gram çekirdekle yaklaşık 25 saniyede hazırlanır.",{"h":"Neye dikkat ediyoruz?"},"Her sabah ilk iş öğütücü ayarını yaparız. Havadaki nem bile çekirdeğin davranışını değiştirir; bu yüzden gün içinde birkaç kez tadıp ayarı yeniden kontrol ederiz. Akış çok hızlıysa kahve ekşi, çok yavaşsa acı olur.","İyi bir espressonun üzerinde fındık renginde, ince ve kalıcı bir krema bulunur. Kremanın rengi ve dokusu, çekimin dengeli olup olmadığını gösteren ilk ipucudur.",{"quote":"Yirmi beş saniye kısa görünür; ama kahvenin bütün karakteri o sürede belirlenir."},"Sade espressoyu denemek isterseniz yanında bir bardak maden suyu isteyin. Önce bir yudum su, sonra espresso: Damağınız temizlenir ve kahvenin tatlılığını çok daha net hissedersiniz."]'::jsonb, 's5', false, '2026-11-02T09:00:00+03:00', 60)
on conflict do nothing;

insert into public.stories (id, eyebrow, title, post_id, image_key, sort) values
  ('st1', 'Barista''dan', 'Sabahın ilk yaprağı', 'j2', 's1', 0),
  ('st2', 'Yeni kavrum', 'Etiyopya Guji geldi', 'j3', 's2', 10),
  ('st3', 'Köşemiz', 'Harbiye''de bir akşam', 'j5', 's3', 20),
  ('st4', 'Etkinlik', 'Kitap & Kahve perşembeleri', 'j4', 's4', 30),
  ('st5', 'Bar arkası', 'Yirmi beş saniye', 'j7', 's5', 40)
on conflict do nothing;

insert into public.tiers (id, name, min_coffee, perk, icon, sort) values
  ('filiz', 'Filiz', 0, 'Her 8 kahvede 1 kahve hediye', 'sprout', 0),
  ('defne', 'Defne', 15, 'Doğum gününde tatlı + kahve', 'leaf', 10),
  ('zeytin', 'Zeytin', 40, 'Hafta içi %10 üyelik indirimi', 'tree', 20),
  ('cinar', 'Çınar', 80, 'Ayda 1 ücretsiz brunch tabağı', 'pine-tree', 30)
on conflict do nothing;

insert into public.achievements (id, name, description, icon, metric, target, sort) values
  ('a1', 'İlk Yudum', 'İlk kahveni al', 'coffee-outline', 'total_coffee', 1, 0),
  ('a2', 'Müdavim', '10 kahve', 'coffee', 'total_coffee', 10, 10),
  ('a3', 'Defne Dostu', '25 kahve', 'leaf', 'total_coffee', 25, 20),
  ('a4', 'Harbiye Efsanesi', '50 kahve', 'crown-outline', 'total_coffee', 50, 30),
  ('a5', 'Hediye Avcısı', 'İlk ücretsiz kahven', 'gift-outline', 'rewards_redeemed', 1, 40),
  ('a6', 'Cömert Kalp', 'Bir arkadaşına kahve gönder', 'hand-heart-outline', 'gifts_sent', 1, 50),
  ('a7', 'Davetkâr', '3 arkadaş davet et', 'account-multiple-plus-outline', 'invites', 3, 60),
  ('a8', 'Sabah Kuşu', '09:00''dan önce 5 kahve', 'weather-sunset-up', 'morning_coffee', 5, 70),
  ('a9', 'Gece Kuşu', '23:00''dan sonra 5 kahve', 'weather-night', 'night_coffee', 5, 80),
  ('a10', 'Oyun Ustası', 'Bir oyunda ilk 3''e gir', 'trophy-outline', 'game_top3', 1, 90),
  ('a11', 'Seri Katılımcı', '7 farklı gün oyna', 'fire', 'game_days', 7, 100),
  ('a12', 'Şanslı Gün', 'İlk çark kuponunu kullan', 'ticket-percent', 'coupons_used', 1, 110)
on conflict do nothing;

insert into public.games (id, name, tagline, genre, colors, icon, badge, prize, max_score, sort) values
  ('spoon-hit', 'Kaşık Hit', 'Dönen hedefe kaşıkları sapla', 'Refleks', array['#3D2A1C', '#193B24']::text[], 'silverware-spoon', 'Popüler', true, 2000, 0),
  ('parrot', 'Papağan Uçuşu', 'Harbiye''nin üstünde süzül', 'Arcade', array['#4E8A3F', '#193B24']::text[], 'bird', 'Ödüllü', true, 5000, 10),
  ('stack', 'Latte Kulesi', 'Katmanları tam üst üste bırak', 'Zamanlama', array['#C5A46D', '#7A5235']::text[], 'layers-triple-outline', 'Yeni', true, 2000, 20),
  ('jet-barista', 'Jet Barista', 'Espresso jetiyle kafede uç', 'Koşu', array['#2D5925', '#0F2617']::text[], 'rocket-launch-outline', 'Yeni', true, 200000, 30),
  ('blocks', 'Serenity Blok', 'Blokları diz, satırları temizle', 'Bulmaca', array['#78936A', '#2D5925']::text[], 'view-grid-outline', null, true, 2000000, 40),
  ('bean-chase', 'Çekirdek Avı', 'Labirentte çekirdekleri topla', 'Labirent', array['#233026', '#0F2617']::text[], 'ghost-outline', 'Yeni', true, 1000000, 50)
on conflict do nothing;

insert into public.wheel_prizes (id, icon, value, label, title, detail, weight, tone, sort) values
  ('dessert20', 'cake-slice', '%20', 'Tatlı', 'Tatlılarda %20 indirim', 'Tüm tatlılarda, tek porsiyon için', 16, 'cream', 0),
  ('cold15', 'cup-soda', '%15', 'Soğuk', 'Soğuk içeceklerde %15 indirim', 'Tüm soğuk içeceklerde geçerli', 15, 'green', 10),
  ('pizza25', 'pizza', '%25', 'Pizza', 'Pizzalarda %25 indirim', 'Tüm pizza çeşitlerinde, tek pizza için', 12, 'gold', 20),
  ('park1h', 'ferris-wheel', '1 saat', 'Oyun parkı', 'Çocuk oyun parkı 1 saat ücretsiz', 'Bir çocuk için, 1 saatlik giriş', 8, 'forest', 30),
  ('burger20', 'hamburger', '%20', 'Burger', 'Hamburgerlerde %20 indirim', 'Tüm hamburger çeşitlerinde geçerli', 15, 'cream', 40),
  ('coffee50', 'coffee', '%50', '2. kahve', 'İkinci kahven %50 indirimli', 'Aynı siparişteki ikinci kahvede', 10, 'green', 50),
  ('brunch15', 'croissant', '%15', 'Kahvaltı', 'Kahvaltı tabağında %15 indirim', 'Serenity Kahvaltı Tabağı, tek tabak için', 6, 'gold', 60),
  ('park50', 'ferris-wheel', '%50', 'Oyun parkı', 'Çocuk oyun parkında %50 indirim', 'Bir çocuk için, tüm gün geçerli', 18, 'forest', 70)
on conflict do nothing;

insert into public.legal_documents (slug, title, body_md, version, sort) values
  ('kullanim-kosullari', 'Kullanım Koşulları', 'Bu Kullanım Koşulları; Serenity Cafe mobil uygulamasının ("Uygulama") ve https://serenitycafetr.com web sitesinin ("Site") kullanımına ilişkin kuralları belirler. Uygulamayı ve Site''yi [Ticari unvan girilecek] ("Serenity Cafe", "biz") işletir. Uygulamaya üye olarak veya Uygulamayı kullanarak bu koşulları okuduğunuzu ve kabul ettiğinizi beyan edersiniz. Kabul etmiyorsanız lütfen Uygulamayı kullanmayın.

Kişisel verilerinizin nasıl işlendiği [Gizlilik Politikası](/gizlilik-politikasi/) ve [KVKK Aydınlatma Metni](/kvkk-aydinlatma-metni/) içinde, Uygulamadaki davranış kuralları ise [Topluluk Kuralları](/topluluk-kurallari/) içinde anlatılır. Bu belgeler Kullanım Koşulları''nın ayrılmaz parçasıdır.

## 1. Taraflar ve iletişim

- **İşletmeci:** [Ticari unvan girilecek]
- **İşletme adı:** Serenity Cafe
- **Adres:** [Açık adres girilecek]
- **Vergi dairesi / numarası:** [Vergi dairesi girilecek] / [Vergi numarası girilecek]
- **MERSİS numarası:** [MERSİS numarası girilecek]
- **E-posta:** [E-posta adresi girilecek]
- **KEP adresi:** [KEP adresi girilecek]
- **Telefon:** 0551 706 31 31

## 2. Hizmetin kapsamı

Uygulama, Serenity Cafe müşterileri için ücretsiz bir sadakat ve topluluk uygulamasıdır. Uygulama ile:

- kafede aldığınız kahveler için kasadaki QR kodu okutarak "yaprak" toplayabilir, yeterli yaprakla ücretsiz kahve kazanabilirsiniz ("Huzur Kartı");
- üyelik seviyenizi ve kahve geçmişinizi görebilirsiniz;
- Günün Çarkı''nı çevirerek indirim kuponu kazanabilirsiniz;
- mini oyunlar oynayabilir, aylık liderlik tablolarında yer alabilirsiniz;
- ücretsiz kahvenizi bir arkadaşınıza hediye edebilir, arkadaşlarınızı davet edebilirsiniz;
- menüyü, kampanyaları ve Serenity Journal yazılarını okuyabilir, görüş ve önerilerinizi iletebilirsiniz.

Uygulama ve Site üzerinden **satış, sipariş veya ödeme yapılmaz.** Menü ve fiyatlar bilgi amaçlıdır; geçerli fiyatlar kafede ilan edilen fiyatlardır. Kafedeki alışverişleriniz kafede yapılır ve tüketici mevzuatına tabidir.

## 3. Üyelik

### 3.1 Kimler üye olabilir

Uygulamaya **13 yaşını doldurmuş** kişiler üye olabilir. 18 yaşından küçükseniz Uygulamayı yalnızca anne, baba veya vasinizin izniyle ve onların gözetiminde kullanmalısınız. 13 yaşından küçük olduğu anlaşılan kullanıcıların hesaplarını kapatabiliriz.

### 3.2 Hesap oluşturma

Üyelik; e-posta ve şifre ile, **Apple ile Giriş Yap** ya da **Google ile Oturum Aç** seçenekleriyle oluşturulur. Ad ve soyadınızı doğru girmeniz gerekir; çünkü ödüller ve hediyeler kafede bu bilgiyle teslim edilir. Telefon numarası ve doğum tarihi isteğe bağlıdır.

Her kişi yalnızca **bir** hesap açabilir. Hesap kişiseldir; başkasına devredilemez, satılamaz veya ortak kullanılamaz.

### 3.3 Hesap güvenliği

Şifrenizi ve cihazınızın güvenliğini korumak sizin sorumluluğunuzdadır. Hesabınızın izniniz dışında kullanıldığını düşünüyorsanız hemen şifrenizi değiştirin ve bize [E-posta adresi girilecek] adresinden haber verin. Serenity Cafe çalışanları sizden hiçbir zaman şifrenizi istemez.

### 3.4 Üyeliğin sona ermesi

Hesabınızı dilediğiniz zaman Uygulamada **Profil → Hesap → Hesabımı sil** adımlarıyla silebilirsiniz. Ayrıntılar [Hesap Silme](/hesap-silme/) sayfasındadır. Hesap silindiğinde kullanılmamış yapraklar, ücretsiz kahveler ve kuponlar geri getirilemez şekilde sona erer.

**Hareketsiz hesaplar:** Bir hesapla **3 yıl** boyunca hiç giriş yapılmaz ve sadakat işlemi gerçekleştirilmezse, hesabı silmeden en az 30 gün önce kayıtlı e-posta adresinize bildirim göndeririz. Bu süre içinde giriş yapmazsanız hesap silinir veya anonim hale getirilir; kullanılmamış ödüller sona erer.

## 4. Huzur Kartı: sadakat programı kuralları

### 4.1 Yaprak kazanma

- Kafede satın aldığınız **her kahve için 1 yaprak** kazanırsınız. Yaprak, ödeme sırasında kasadaki QR kodu Uygulama ile okutmanızla hesabınıza işlenir.
- **8 yaprak = 1 ücretsiz kahve.** Sekizinci yaprak işlendiğinde hesabınıza 1 ücretsiz kahve tanımlanır.
- QR kod yalnızca kafede, kasada ve alışveriş anında okutulabilir. QR kodun fotoğrafını çekip daha sonra veya başka bir yerden okutmak, başkası adına okutmak ya da aynı alışveriş için birden fazla okutmak yasaktır.
- Kampanya veya ikram olarak ücretsiz verilen ürünler, aksi duyurulmadıkça yaprak kazandırmaz.

### 4.2 Ücretsiz kahvenin kullanılması

Ücretsiz kahvenizi kafede, kasadaki QR kodu Uygulamada "ücretsiz kahve kullan" seçeneğiyle okutarak kullanırsınız. Ücretsiz kahvenin hangi ürünlerde geçerli olduğu Uygulamada belirtilir.

### 4.3 Seviyeler

Toplam kazandığınız yaprak sayısına göre üyelik seviyeniz belirlenir: **Filiz** (0+), **Defne** (15+), **Zeytin** (40+) ve **Çınar** (80+). Her seviyenin ayrıcalıkları Uygulamada duyurulur. Ayrıcalıklar bu Koşullar''ın 4.6 maddesine göre değiştirilebilir.

### 4.4 Yapraklar ve ödüllerin niteliği

- Yapraklar, ücretsiz kahveler, seviyeler ve kuponlar **nakde çevrilemez**, para iadesine konu olmaz, başka bir ürün veya hizmetle değiştirilemez, faiz veya değer artışı sağlamaz.
- Yapraklar ve ödüller **devredilemez, satılamaz, birleştirilemez.** Tek istisna, Uygulamadaki **hediye kahve** özelliğidir: kazandığınız bir ücretsiz kahveyi, Uygulamada arkadaşınızın 6 haneli üye kodunu girerek ona gönderebilirsiniz. Hediye gönderildiğinde sizin hesabınızdan düşer, alıcının hesabına eklenir ve geri alınamaz. Hediyeye en fazla 80 karakterlik bir not ekleyebilirsiniz; alıcı adınızı ve notunuzu görür.
- Yapraklar ve ödüller bir hesaba aittir; hesaplar arasında aktarılamaz (hediye kahve hariç).

### 4.5 Kötüye kullanım

Aşağıdaki durumlarda ilgili yaprakları, ödülleri ve kuponları iptal edebilir, hesabı geçici olarak askıya alabilir veya kapatabiliriz:

- QR kodun kopyalanması, uzaktan veya hileli şekilde okutulması;
- birden fazla hesap açılması, sahte hesaplarla davet veya hediye döngüsü kurulması;
- Uygulamanın, oyunların veya sunucuların otomasyon, değiştirilmiş yazılım ya da başka teknik yollarla manipüle edilmesi;
- çalışanlara veya diğer kullanıcılara yönelik taciz, tehdit veya [Topluluk Kuralları](/topluluk-kurallari/) ihlalleri.

Hesabı askıya almadan önce, durumun niteliği elverdiği ölçüde sizi bilgilendirir ve açıklama yapma imkânı tanırız. Kararımıza [E-posta adresi girilecek] adresinden itiraz edebilirsiniz.

### 4.6 Programın değiştirilmesi veya sona erdirilmesi

Sadakat programını, yaprak ve ödül oranlarını, seviye ayrıcalıklarını değiştirebilir veya programı sona erdirebiliriz. Bu durumda değişikliği **en az 30 gün önceden** Uygulama içinde ve kayıtlı e-posta adresinize duyururuz. Değişiklik, duyurudan önce kazanılmış yaprakları ve ücretsiz kahveleri geriye dönük olarak ortadan kaldırmaz; program sona erdirilirse kazanılmış ücretsiz kahveleri duyuru tarihinden itibaren en az 30 gün boyunca kullanabilirsiniz.

## 5. Günün Çarkı ve kuponlar

- Her üye 24 saatte bir kez Günün Çarkı''nı çevirebilir. Çarkın sonucu rastgele belirlenir; olasılıklar ödüle göre farklıdır.
- Çarktan kazanılan kupon, kazanıldığı andan itibaren **7 gün** geçerlidir. Süresi dolan kupon kendiliğinden sona erer ve yenilenmez.
- Kuponlar tek kullanımlıktır; kafede kasadaki QR kod okutularak kullanılır, başka kampanyalarla birleştirilemez, nakde çevrilemez ve devredilemez.
- Kuponun kapsamı (ürün, oran, saat sınırı gibi) kupon üzerinde yazılıdır.
- Çark ve kampanyalar alkollü içki veya tütün ürünlerine yönelik promosyon içermez.
- Diğer kampanyaların koşulları ve geçerlilik süreleri ilgili kampanya sayfasında gösterilir.

## 6. Oyunlar, liderlik tablosu ve aylık ödüller

- Uygulamada ücretsiz oynanan altı mini oyun bulunur. Oyunlarda para ile satın alınan bir içerik, şans oyunu veya bahis yoktur.
- Her oyunun ayrı bir **aylık liderlik tablosu** vardır. Tablolar her ayın ilk günü saat 00:00''da (Türkiye saati) sıfırlanır.
- Liderlik tablosunda adınız diğer kullanıcılara **"Ad S."** biçiminde (adınız ve soyadınızın baş harfi) gösterilir.
- Her oyunun ay sonundaki birincisi **1 ücretsiz kahve** kazanır. Ödül, ayın bitiminden sonraki 7 gün içinde hesabınıza tanımlanır ve bildirimle duyurulur. Eşitlik halinde skora daha önce ulaşan kullanıcı birinci sayılır.
- Ödül alabilmek için hesabın aktif olması ve bu Koşullar''a uygun kullanılması gerekir.
- Skorların hile, otomasyon (bot, makro, otomatik tıklayıcı), değiştirilmiş uygulama, oyun dosyalarına veya ağ trafiğine müdahale, birden fazla hesap ya da başka bir haksız yolla elde edildiğini tespit edersek ilgili skorları siler, **ödülü iptal eder** ve ödülü sıradaki uygun kullanıcıya verebiliriz. Ödül kullanılmışsa hesabın diğer ödüllerinden mahsup edebiliriz.
- Teknik bir arıza nedeniyle kaydedilemeyen skorlar için sorumluluk kabul edemeyiz; ancak sistem kaynaklı açık hataları düzeltmek için gerekli adımları atarız.

## 7. Davet

Uygulamadaki davet kodunuzla arkadaşlarınızı davet edebilirsiniz. Davet ödülleri Uygulamada duyurulan koşullara tabidir. Kendinizi, sahte veya geçici hesapları davet etmek, davet kodunu reklam, spam veya toplu mesaj yoluyla dağıtmak yasaktır; bu yolla kazanılan ödüller iptal edilir.

## 8. Kullanıcı içerikleri

Hediye notları, görüş ve öneri mesajları ile profilinizde gösterilen adınız sizin sorumluluğunuzdadır ve [Topluluk Kuralları](/topluluk-kurallari/)''na uygun olmalıdır. Bu içerikleri yalnızca hizmeti sunmak (ör. notu alıcıya göstermek, mesajınızı yanıtlamak) için kullanırız. Kurallara aykırı içerikleri kaldırabiliriz.

## 9. Bildirimler ve iletişim

Uygulama; yaprak kazandığınızda, hediye aldığınızda, kuponunuzun süresi dolmak üzereyken veya hesabınızla ilgili önemli bir değişiklikte işlemsel bildirim gönderir. Kampanya ve tanıtım içerikli ticari elektronik iletileri **yalnızca onay vermeniz halinde** göndeririz; ayrıntılar [Açık Rıza ve Ticari Elektronik İleti Metni](/acik-riza-metni/)''ndedir. Bildirim tercihlerinizi **Profil → Bildirimler** bölümünden değiştirebilirsiniz.

## 10. Kamera izni

Uygulama, kameranızı yalnızca kasadaki QR kodu okutmanız için ve yalnızca siz okutma ekranını açtığınızda kullanır. Kamera görüntüsü kaydedilmez, saklanmaz ve hiçbir yere gönderilmez. Kamera iznini cihaz ayarlarından dilediğiniz zaman kapatabilirsiniz; bu durumda yaprak kazanmak için QR okutma özelliği çalışmaz.

## 11. Fikri mülkiyet

Uygulama, Site, "Serenity Cafe" adı ve logosu, tasarımlar, metinler, oyunlar, oyun karakterleri ve görseller Serenity Cafe''ye veya lisans verenlerine aittir ve fikri mülkiyet mevzuatıyla korunur. Size; Uygulamayı kişisel ve ticari olmayan amaçla, bu Koşullar''a uygun şekilde kullanmanız için devredilemez, münhasır olmayan ve geri alınabilir bir kullanım hakkı tanınır. Uygulamayı kopyalamak, tersine mühendislik yapmak, değiştirmek, içeriklerini toplu olarak çekmek veya ticari amaçla kullanmak yasaktır. Uygulamada kullanılan üçüncü taraf açık kaynak bileşenler ve varlıklar kendi lisanslarına tabidir.

## 12. Hizmetin sürekliliği ve sorumluluk

- Uygulamayı ve Site''yi kesintisiz ve hatasız sunmak için makul özeni gösteririz; ancak bakım, güncelleme, internet bağlantısı, cihaz veya üçüncü taraf hizmet sağlayıcılarından kaynaklanan kesintiler yaşanabilir. Özellikleri geliştirebilir, değiştirebilir veya kaldırabiliriz.
- Uygulama ücretsizdir. Mevzuatın izin verdiği ölçüde; dolaylı zararlardan, kâr kaybından ve sizin veya üçüncü kişilerin kusurundan doğan zararlardan sorumlu değiliz.
- Bu sınırlamalar; **kast veya ağır kusurumuzdan** doğan zararlar, kişisel verilerin korunmasına ilişkin yükümlülüklerimiz ve tüketici mevzuatından doğan, sözleşmeyle sınırlandırılamayan haklarınız bakımından uygulanmaz.
- Kafede sunulan ürünlere ilişkin haklarınız (ayıplı ürün vb.) tüketici mevzuatına tabidir ve bu Koşullar''dan etkilenmez.

## 13. Koşullardaki değişiklikler

Bu Koşulları; mevzuat değişiklikleri, yeni özellikler veya hizmetin işleyişindeki değişiklikler nedeniyle güncelleyebiliriz. Güncel metin her zaman https://serenitycafetr.com/kullanim-kosullari/ adresinde ve Uygulamada yayımlanır; sürüm numarası ve "Son güncelleme" tarihi değişir. Haklarınızı esaslı biçimde etkileyen değişiklikleri yürürlüğe girmeden **en az 15 gün önce** Uygulama içinde veya e-posta ile duyururuz. Değişiklikleri kabul etmiyorsanız hesabınızı silebilirsiniz; yürürlük tarihinden sonra Uygulamayı kullanmaya devam etmeniz yeni Koşulları kabul ettiğiniz anlamına gelir.

## 14. Uygulanacak hukuk ve uyuşmazlıklar

Bu Koşullar **Türkiye Cumhuriyeti hukukuna** tabidir. Uyuşmazlıklarda **Hatay (Antakya) Mahkemeleri ve İcra Daireleri** yetkilidir. Ancak tüketici sıfatıyla hareket ettiğiniz işlemlerde, 6502 sayılı Tüketicinin Korunması Hakkında Kanun uyarınca her yıl belirlenen parasal sınırlar dahilinde yerleşim yerinizdeki veya işlemin yapıldığı yerdeki **tüketici hakem heyetlerine**, bu sınırları aşan uyuşmazlıklarda **tüketici mahkemelerine** başvurma hakkınız saklıdır.

## 15. Diğer hükümler

- Bu Koşullar''ın herhangi bir hükmünün geçersiz sayılması, diğer hükümlerin geçerliliğini etkilemez.
- Bir hakkımızı kullanmamamız, o haktan vazgeçtiğimiz anlamına gelmez.
- Apple App Store veya Google Play üzerinden indirdiğiniz Uygulama için bu mağazaların kullanım koşulları da geçerlidir. Apple ve Google, Uygulamanın sağlayıcısı değildir; Uygulamaya ilişkin destek ve sorumluluk Serenity Cafe''ye aittir.

Sorularınız için: [E-posta adresi girilecek] · 0551 706 31 31
', '1.0', 0),
  ('gizlilik-politikasi', 'Gizlilik Politikası', 'Bu Gizlilik Politikası; Serenity Cafe mobil uygulamasını ("Uygulama") ve https://serenitycafetr.com web sitesini ("Site") kullandığınızda hangi kişisel verilerinizi, neden ve nasıl işlediğimizi, kimlerle paylaştığımızı, ne kadar sakladığımızı ve haklarınızı sade bir dille anlatır. 6698 sayılı Kişisel Verilerin Korunması Kanunu ("KVKK") kapsamındaki resmi bilgilendirmemiz [KVKK Aydınlatma Metni](/kvkk-aydinlatma-metni/)''ndedir.

## 1. Kısaca

- Yalnızca sadakat programını, oyunları ve Uygulamayı çalıştırmak için gereken verileri topluyoruz.
- **Konumunuzu, rehberinizi ve fotoğraflarınızı almıyoruz.** Kamera yalnızca kasadaki QR kodu okutmak için açılır; görüntü kaydedilmez ve gönderilmez.
- **Reklam yok, uygulamalar arası takip yok, veri satışı yok.** Uygulamada reklam veya pazarlama analitiği SDK''sı bulunmaz.
- Kampanya mesajlarını yalnızca onay verirseniz gönderiyoruz ve onayınızı her an geri alabilirsiniz.
- Hesabınızı Uygulama içinden tek adımda silebilirsiniz: **Profil → Hesap → Hesabımı sil.** Ayrıntılar: [Hesap Silme](/hesap-silme/).

## 2. Veri sorumlusu

Kişisel verileriniz, veri sorumlusu sıfatıyla **[Ticari unvan girilecek]** ("Serenity Cafe", "biz") tarafından işlenir.

- **Adres:** [Açık adres girilecek]
- **E-posta:** [E-posta adresi girilecek]
- **KEP adresi:** [KEP adresi girilecek]
- **Telefon:** 0551 706 31 31

## 3. Hangi verileri topluyoruz

### 3.1 Sizin verdiğiniz bilgiler

- **Hesap bilgileri:** ad, soyad, e-posta adresi ve şifre (şifreniz yalnızca geri döndürülemez biçimde, şifrelenmiş özet olarak saklanır; biz göremeyiz).
- **İsteğe bağlı bilgiler:** telefon numarası; doğum tarihi (yalnızca doğum günü ikramı için).
- **Apple veya Google ile giriş:** Bu seçenekleri kullanırsanız Apple veya Google bize hesabınıza özgü bir kimlik numarası ile adınızı ve e-posta adresinizi iletir. Apple ile girişte "E-postamı Gizle" seçeneğini kullanırsanız Apple''ın verdiği yönlendirme adresini alırız. Apple veya Google şifrenizi hiçbir zaman görmeyiz.
- **Hediye notları:** Bir arkadaşınıza ücretsiz kahve gönderirken yazdığınız en fazla 80 karakterlik not.
- **Görüş, öneri ve şikâyetler:** "Görüş & öneri" bölümünden veya e-postayla bize yazdığınız mesajlar.
- **Tercihler:** favori ürünleriniz, bildirim tercihleriniz, pazarlama izniniz ve bu iznin verildiği/geri alındığı zamanlar.

### 3.2 Uygulamayı kullanırken oluşan bilgiler

- **Üyelik bilgileri:** 6 haneli üye kodunuz, davet kodunuz, kimin davetiyle katıldığınız, üyelik tarihiniz ve seviyeniz.
- **Sadakat hareketleri:** kazandığınız ve kullandığınız yapraklar ve ücretsiz kahveler, kasadaki QR kodu okuttuğunuz zaman ve bu işlemlere ait kayıtlar.
- **Kuponlar:** Günün Çarkı''nı çevirdiğiniz zaman, kazandığınız kupon, geçerlilik süresi ve kullanım durumu.
- **Oyun verileri:** oyun skorlarınız ve skorların kaydedildiği zaman.
- **Hediye kahveler:** gönderdiğiniz ve aldığınız hediyeler, karşı tarafın üye kodu ve adı.
- **Cihaz ve bildirim bilgileri:** push bildirim jetonu (bildirimleri cihazınıza iletmek için), cihaz platformu (iOS/Android) ve Uygulama sürümü.
- **Güvenlik kayıtları:** Altyapı sağlayıcılarımızın sunucuları, hizmetin güvenliği için oturum açma zamanı ve IP adresi gibi teknik kayıtları tutar.

### 3.3 Toplamadığımız bilgiler

Konum, rehber, fotoğraf galerisi, mikrofon, sağlık verisi, kimlik numarası, banka veya kart bilgisi toplamıyoruz. Uygulama içinde satın alma veya ödeme yoktur. Reklam kimliğinize (IDFA/AAID) erişmiyoruz ve sizi başka şirketlerin uygulamaları veya web siteleri arasında takip etmiyoruz.

## 4. Verilerinizi neden kullanıyoruz

- **Hesabınızı oluşturmak ve oturumunuzu yönetmek.**
- **Huzur Kartı''nı yürütmek:** yaprak eklemek, ücretsiz kahve tanımlamak, seviyenizi hesaplamak, kuponları ve hediyeleri yönetmek. Kafe personeli, kasada size hizmet verirken yönetim panelinde adınızı, üye kodunuzu ve sadakat bilgilerinizi görür.
- **Oyunlar ve liderlik tabloları:** skorlarınızı kaydetmek, aylık sıralamayı oluşturmak ve ödülleri vermek. Liderlik tablosunda adınız diğer kullanıcılara yalnızca **"Ad S."** biçiminde görünür.
- **Hediye ve davet:** hediye kahveyi ve notunuzu alıcıya iletmek, davet ödüllerini tanımlamak.
- **Doğum günü ikramı:** doğum tarihinizi paylaştıysanız doğum gününüzde ikramınızı tanımlamak.
- **İşlemsel bildirimler:** yaprak kazandığınızda, hediye aldığınızda, kuponunuzun süresi dolarken, oyun ödülü kazandığınızda veya hesabınızla ilgili önemli bir durumda size haber vermek.
- **Taleplerinizi yanıtlamak:** görüş, öneri, şikâyet ve KVKK başvurularınızı sonuçlandırmak.
- **Güvenlik ve hile önleme:** sahte hesapları, QR kodu kötüye kullanımını ve oyun hilelerini tespit etmek, hizmeti korumak.
- **Hukuki yükümlülükler:** mevzuattan doğan yükümlülükleri yerine getirmek ve yetkili makamların hukuka uygun taleplerini yanıtlamak.
- **Kampanya iletişimi (yalnızca onayınızla):** onay verdiyseniz kampanya, indirim ve etkinlik duyurularını göndermek. Bkz. [Açık Rıza ve Ticari Elektronik İleti Metni](/acik-riza-metni/).

Verilerinizi otomatik karar verme yoluyla sizi hukuken etkileyen bir sonuç doğuracak şekilde kullanmıyoruz. Hile tespitinde otomatik kontroller yalnızca şüpheli işlemleri işaretler; askıya alma kararlarını bir çalışanımız inceleyerek verir.

## 5. Hukuki dayanaklarımız

Verilerinizi KVKK''nın 5. maddesindeki şu hukuki sebeplere dayanarak işleriz: üyelik sözleşmesinin kurulması ve ifası (hesap, sadakat programı, oyunlar, hediyeler, işlemsel bildirimler); hukuki yükümlülüklerimiz; bir hakkın tesisi, kullanılması veya korunması; temel hak ve özgürlüklerinize zarar vermemek kaydıyla meşru menfaatimiz (güvenlik, hile önleme, hizmetin iyileştirilmesi). Pazarlama amaçlı işleme ve ticari elektronik ileti gönderimi ise **yalnızca açık rızanıza / onayınıza** dayanır. Ayrıntılı eşleştirme [KVKK Aydınlatma Metni](/kvkk-aydinlatma-metni/)''nde yer alır.

## 6. Verilerinizi kimlerle paylaşıyoruz

Verilerinizi **satmayız** ve reklam amaçlı paylaşmayız. Yalnızca hizmeti sunmak için çalıştığımız aşağıdaki hizmet sağlayıcılarına (veri işleyenlere), işin gerektirdiği kadar aktarırız:

- **Supabase Inc.** — veritabanı, kimlik doğrulama, dosya depolama ve sunucu fonksiyonları. Sunucular yurt dışındadır.
- **Expo (650 Industries, Inc.)** — push bildirimlerinin cihazınıza iletilmesi (bildirim jetonu ve bildirim içeriği).
- **Apple Inc.** — Apple ile Giriş Yap, iOS bildirim altyapısı (APNs) ve App Store üzerinden dağıtım.
- **Google LLC** — Google ile Oturum Aç, Android bildirim altyapısı (Firebase Cloud Messaging) ve Google Play üzerinden dağıtım.
- **Cloudflare, Inc.** — bu web sitesinin ve kafe yönetim panelinin barındırılması ve içerik dağıtım ağı (CDN).

Bunların dışında verilerinizi yalnızca kanunen yetkili kamu kurum ve kuruluşlarına (ör. mahkemeler, savcılıklar, Kişisel Verileri Koruma Kurumu) hukuka uygun bir talep olduğunda paylaşırız.

Uygulamanın doğası gereği bazı bilgiler diğer kullanıcılara da görünür: liderlik tablosunda **"Ad S."** biçimindeki adınız ve skorunuz; hediye gönderdiğinizde alıcıya adınız ve notunuz.

## 7. Yurt dışına aktarım

Hizmet sağlayıcılarımızın sunucuları Türkiye dışında (ağırlıklı olarak Avrupa Birliği ve Amerika Birleşik Devletleri) bulunabilir. Bu aktarımları KVKK''nın 9. maddesine uygun olarak, Kişisel Verileri Koruma Kurulu''nun ilan ettiği **standart sözleşmeler** gibi uygun güvencelere dayanarak yaparız. Ayrıntılar [KVKK Aydınlatma Metni](/kvkk-aydinlatma-metni/)''ndedir.

## 8. Ne kadar süre saklıyoruz

- **Hesap ve sadakat verileri:** hesabınız açık olduğu sürece. Hesabınızı sildiğinizde hemen silinir veya anonim hale getirilir.
- **Hareketsiz hesaplar:** 3 yıl boyunca hiç kullanılmayan hesaplar, 30 gün önceden e-posta ile bildirim yapılarak silinir veya anonimleştirilir.
- **Kuponlar:** geçerlilik süreleri 7 gündür; kullanılmış veya süresi dolmuş kupon kayıtları hesabınızla birlikte saklanır ve hesapla birlikte silinir.
- **Push bildirim jetonu:** oturumu kapattığınızda, hesabınızı sildiğinizde veya jeton geçersiz hale geldiğinde silinir.
- **Görüş ve şikâyet mesajları:** sonuçlandırıldıktan sonra en fazla 2 yıl; hesabınızı silerseniz mesajın hesabınızla bağlantısı kaldırılır.
- **Pazarlama onay ve ret kayıtları:** ilgili mevzuat gereği onayın geçerliliğinin sona ermesinden itibaren 3 yıl.
- **Güvenlik kayıtları:** en fazla 1 yıl.
- **Yedekler:** silinen veriler, otomatik yedekleme döngüsü içinde en geç 30 gün içinde yedeklerden de kalkar.

Bir uyuşmazlık, resmi soruşturma veya yasal saklama yükümlülüğü varsa ilgili kayıtları yalnızca bu süreç için gereken süre boyunca ve erişimi kısıtlı olarak saklarız. Saklama süresi biten veriler silinir, yok edilir veya anonim hale getirilir. Kimliğinizle ilişkilendirilemeyen anonim istatistikler (ör. günlük toplam kahve sayısı) saklanabilir.

## 9. Güvenlik

Verileriniz aktarım sırasında TLS ile şifrelenir. Veritabanında satır düzeyinde erişim kuralları uygulanır: her kullanıcı yalnızca kendi verisine erişebilir. Şifreler özetlenerek saklanır. Yönetim paneline yalnızca yetkili kafe personeli, kişisel hesaplarıyla ve görevleri için gerekli ölçüde erişir. Hiçbir sistem kusursuz değildir; bir veri ihlali olursa KVKK''ya uygun olarak Kurul''a ve etkilenen kullanıcılara bildirimde bulunuruz.

## 10. Çocuklar

Uygulama 13 yaşından küçük çocuklara yönelik değildir ve bilerek 13 yaş altı çocukların verilerini toplamayız. 18 yaşından küçükseniz Uygulamayı anne, baba veya vasinizin izniyle kullanmalısınız. 13 yaşından küçük bir çocuğun hesap açtığını fark ederseniz bize [E-posta adresi girilecek] adresinden bildirin; hesabı ve verileri sileriz.

## 11. Bildirimler ve pazarlama izni

İşlemsel bildirimler hizmetin bir parçasıdır. Kampanya ve tanıtım iletileri ise yalnızca onayınızla gönderilir. Tüm bildirim tercihlerinizi **Profil → Bildirimler** bölümünden yönetebilir, push bildirimlerini cihaz ayarlarından tamamen kapatabilirsiniz.

## 12. Haklarınız

KVKK''nın 11. maddesi uyarınca; verilerinizin işlenip işlenmediğini öğrenme, bilgi ve kopya isteme, düzeltme, silme, itiraz etme ve zararın giderilmesini talep etme haklarına sahipsiniz. Bilgilerinizin çoğunu Uygulamada **Profil** bölümünden kendiniz görüntüleyip düzeltebilirsiniz. Diğer talepleriniz için [E-posta adresi girilecek] adresine yazabilirsiniz; en geç **30 gün** içinde ücretsiz yanıt veririz. Başvuru yolları [KVKK Aydınlatma Metni](/kvkk-aydinlatma-metni/)''nde anlatılmıştır.

## 13. Hesabınızı ve verilerinizi silme

- **Uygulamada:** **Profil → Hesap → Hesabımı sil** adımlarını izleyip onaylayın. Hesabınız ve verileriniz hemen silinir.
- **E-postayla:** Uygulamaya erişemiyorsanız, hesabınıza kayıtlı e-posta adresinden [E-posta adresi girilecek] adresine "Hesap silme talebi" konulu bir e-posta gönderin. Talebinizi en geç 30 gün içinde sonuçlandırırız.

Hangi verilerin silindiği ve hangilerinin ne kadar saklandığı [Hesap Silme](/hesap-silme/) sayfasında ayrıntılı olarak anlatılmıştır.

## 14. Web sitesi ve çerezler

Bu web sitesi çerez kullanmaz, ziyaretçi analitiği veya reklam izleyicisi içermez ve yazı tiplerini kendi sunucusundan yükler. Barındırma sağlayıcımız Cloudflare, güvenlik ve hizmetin işletilmesi için sunucu kayıtları (IP adresi, tarayıcı bilgisi, istek zamanı) tutar. Ayrıntılar: [Çerez Politikası](/cerez-politikasi/).

## 15. Değişiklikler

Bu politikayı güncelleyebiliriz. Güncel metin her zaman https://serenitycafetr.com/gizlilik-politikasi/ adresinde ve Uygulamada yayımlanır; sürüm numarası ve "Son güncelleme" tarihi değişir. Önemli değişiklikleri Uygulama içinde veya e-posta ile önceden duyururuz.

## 16. İletişim

Gizlilikle ilgili her türlü soru için: **[E-posta adresi girilecek]** · 0551 706 31 31 · [Açık adres girilecek]
', '1.0', 10),
  ('kvkk-aydinlatma-metni', 'KVKK Aydınlatma Metni', 'Bu metin, 6698 sayılı Kişisel Verilerin Korunması Kanunu''nun ("Kanun") 10. maddesi ve Aydınlatma Yükümlülüğünün Yerine Getirilmesinde Uyulacak Usul ve Esaslar Hakkında Tebliğ uyarınca; Serenity Cafe mobil uygulamasının ("Uygulama") ve https://serenitycafetr.com web sitesinin kullanıcılarını, kişisel verilerinin işlenmesi hakkında bilgilendirmek amacıyla hazırlanmıştır.

## 1. Veri sorumlusu

- **Veri sorumlusu:** [Ticari unvan girilecek] ("Serenity Cafe")
- **Adres:** [Açık adres girilecek]
- **MERSİS numarası:** [MERSİS numarası girilecek]
- **Vergi dairesi / numarası:** [Vergi dairesi girilecek] / [Vergi numarası girilecek]
- **E-posta:** [E-posta adresi girilecek]
- **KEP adresi:** [KEP adresi girilecek]
- **Telefon:** 0551 706 31 31

## 2. İşlenen kişisel veri kategorileri

- **Kimlik:** ad, soyad; isteğe bağlı olarak doğum tarihi.
- **İletişim:** e-posta adresi; isteğe bağlı olarak telefon numarası.
- **Müşteri işlem:** 6 haneli üye kodu, davet kodu ve davet ilişkisi, üyelik tarihi ve seviyesi, yaprak ve ücretsiz kahve hareketleri, kasadaki QR kodun okutulma zamanları ve işlem kayıtları, Günün Çarkı kuponları ve kullanım durumları, oyun skorları, gönderilen ve alınan hediye kahveler ile hediye notları, favori ürünler.
- **Talep / şikâyet yönetimi:** Uygulamadaki "Görüş & öneri" bölümünden veya e-postayla iletilen mesajlar ve yanıtları.
- **İşlem güvenliği:** şifre özeti (şifrenin kendisi saklanmaz), Apple veya Google hesap kimliği, oturum bilgileri, push bildirim jetonu, cihaz platformu, Uygulama sürümü, sunucu güvenlik kayıtları (IP adresi, istek zamanı).
- **Pazarlama:** ticari elektronik ileti onayı, onay ve ret zamanları, bildirim tercihleri ve (açık rızanız varsa) kampanya kişiselleştirmesinde kullanılan tercihler.

Konum, rehber, fotoğraf, biyometrik veri ve Kanun''un 6. maddesindeki özel nitelikli kişisel veriler işlenmez. Kamera yalnızca QR kod okutmak için kullanılır; görüntü kaydedilmez ve aktarılmaz.

## 3. İşleme amaçları ve hukuki sebepler

Kişisel verileriniz aşağıdaki amaçlarla ve karşılarında belirtilen Kanun''un 5. maddesindeki hukuki sebeplere dayanılarak işlenir:

- **Üyelik kaydının oluşturulması, kimlik doğrulama ve hesabın yönetilmesi** — Kanun md. 5/2-c: bir sözleşmenin kurulması veya ifasıyla doğrudan ilgili olması (Kullanım Koşulları).
- **Sadakat programının yürütülmesi** (yaprak ve ücretsiz kahve tanımlanması, seviye hesaplanması, kuponların ve hediye kahvelerin yönetimi, ödüllerin kafede personel tarafından teslimi) — md. 5/2-c.
- **Oyunların, aylık liderlik tablolarının ve ödüllerin yönetimi**, adınızın liderlik tablosunda "Ad S." biçiminde gösterilmesi — md. 5/2-c.
- **Doğum günü ikramının tanımlanması** (doğum tarihinizi paylaşmanız halinde) — md. 5/2-c.
- **Davet ve hediye özelliklerinin çalıştırılması** — md. 5/2-c.
- **İşlemsel bildirimlerin gönderilmesi** (yaprak, hediye, kupon süresi, ödül, hesap güvenliği) — md. 5/2-c.
- **Talep, öneri ve şikâyetlerin alınması ve sonuçlandırılması** — md. 5/2-c ve md. 5/2-f: meşru menfaat; şikâyetin tüketici mevzuatından doğan bir yükümlülükle ilgili olması halinde md. 5/2-ç: hukuki yükümlülük.
- **Bilgi güvenliğinin sağlanması, sahte hesap, QR kod kötüye kullanımı ve oyun hilelerinin önlenmesi** — md. 5/2-f: temel hak ve özgürlüklerinize zarar vermemek kaydıyla meşru menfaatimiz; md. 5/2-ç.
- **Mevzuattan doğan yükümlülüklerin yerine getirilmesi ve yetkili kurumların taleplerinin karşılanması** — md. 5/2-ç: hukuki yükümlülük.
- **Uyuşmazlık halinde hakların tesisi, kullanılması veya korunması** — md. 5/2-e.
- **Hizmetin iyileştirilmesi için anonim istatistik üretilmesi** — md. 5/2-f.
- **Ticari elektronik ileti gönderilmesi, kampanya ve etkinlik duyuruları, kişiselleştirilmiş kampanya önerileri** — md. 5/1: **açık rıza** ve 6563 sayılı Kanun uyarınca alınan onay. Açık rıza vermek isteğe bağlıdır; üyelik ve sadakat programı bundan etkilenmez. Bkz. [Açık Rıza ve Ticari Elektronik İleti Metni](/acik-riza-metni/).

## 4. Kişisel verilerin toplanma yöntemi

Kişisel verileriniz; Uygulamadaki üyelik, profil ve geri bildirim formları, Apple ile Giriş Yap veya Google ile Oturum Aç hizmetleri (bu seçenekleri kullanmanız halinde), kasadaki QR kodun Uygulama ile okutulması, Uygulama içindeki işlemleriniz (çark, oyun, hediye, davet, favori), cihazınızın bildirim altyapısı ve e-posta yazışmaları aracılığıyla **elektronik ortamda, otomatik veya kısmen otomatik yollarla** toplanır.

## 5. Kişisel verilerin aktarılması

### 5.1 Yurt içindeki alıcılar

- **Yetkili kamu kurum ve kuruluşları ile adli makamlar:** hukuki yükümlülüklerimiz kapsamında ve yalnızca hukuka uygun bir talep halinde (md. 5/2-ç, md. 8).

Kafe personeli, size hizmet verirken yönetim panelinde adınızı, üye kodunuzu ve sadakat bilgilerinizi görür. Personel veri sorumlusunun bünyesindedir; bu erişim bir aktarım değildir ve görev gereği ile sınırlıdır.

Liderlik tablosundaki "Ad S." biçimindeki adınız ve skorunuz diğer kullanıcılara, hediye gönderdiğinizde adınız ve notunuz alıcıya gösterilir. Bu gösterimler ilgili özelliklerin işleyişinin doğal bir parçasıdır (md. 5/2-c).

### 5.2 Yurt dışına aktarım

Hizmeti sunabilmek için kişisel verileriniz, veri işleyen sıfatıyla çalıştığımız ve sunucuları Türkiye dışında bulunan aşağıdaki hizmet sağlayıcılarına aktarılır:

- **Supabase Inc.** (ABD merkezli) — veritabanı, kimlik doğrulama, dosya depolama ve sunucu fonksiyonları; tüm veri kategorileri.
- **650 Industries, Inc. (Expo)** (ABD) — push bildirimlerinin iletilmesi; bildirim jetonu, cihaz platformu ve bildirim içeriği.
- **Apple Inc.** (ABD) — Apple ile Giriş Yap ve Apple Push Notification service (APNs); hesap kimliği, bildirim jetonu ve içeriği.
- **Google LLC** (ABD) — Google ile Oturum Aç ve Firebase Cloud Messaging (FCM); hesap kimliği, bildirim jetonu ve içeriği.
- **Cloudflare, Inc.** (ABD) — web sitesinin ve yönetim panelinin barındırılması ve içerik dağıtım ağı; sunucu kayıtları ve panel üzerinden görüntülenen veriler.

Bu aktarımlar, 7499 sayılı Kanun ile değişik Kanun''un 9. maddesi uyarınca; aktarılan ülke hakkında Kurul''un yeterlilik kararı bulunmaması nedeniyle, **Kurul''ca ilan edilen standart sözleşmelerin** imzalanması ve imzadan itibaren beş iş günü içinde Kurum''a bildirilmesi suretiyle, Kanun''un 5. maddesindeki işleme şartlarından birine dayanılarak ve Kanun''un 9. maddesinde öngörülen uygun güvenceler sağlanarak yapılır.

## 6. Saklama süreleri

Verileriniz, işlenme amacının gerektirdiği süre ve ilgili mevzuattaki süreler boyunca saklanır: hesap ve sadakat verileri hesabınız açık olduğu sürece; hareketsiz hesaplar 3 yıl sonunda, 30 gün önceden bildirim yapılarak; talep ve şikâyet kayıtları sonuçlandırılmalarından itibaren en fazla 2 yıl; ticari elektronik ileti onay kayıtları onayın geçerliliğinin sona ermesinden itibaren 3 yıl; güvenlik kayıtları en fazla 1 yıl. Süre sonunda veriler, Kişisel Verilerin Silinmesi, Yok Edilmesi veya Anonim Hale Getirilmesi Hakkında Yönetmelik''e uygun olarak silinir, yok edilir veya anonim hale getirilir. Ayrıntılar: [Gizlilik Politikası](/gizlilik-politikasi/) ve [Hesap Silme](/hesap-silme/).

## 7. Kanun''un 11. maddesi kapsamındaki haklarınız

Veri sorumlusuna başvurarak:

- a) kişisel verilerinizin işlenip işlenmediğini öğrenme,
- b) işlenmişse buna ilişkin bilgi talep etme,
- c) işlenme amacını ve amacına uygun kullanılıp kullanılmadığını öğrenme,
- ç) yurt içinde veya yurt dışında aktarıldığı üçüncü kişileri bilme,
- d) eksik veya yanlış işlenmişse düzeltilmesini isteme,
- e) Kanun''un 7. maddesindeki şartlar çerçevesinde silinmesini veya yok edilmesini isteme,
- f) (d) ve (e) bentleri uyarınca yapılan işlemlerin, verilerin aktarıldığı üçüncü kişilere bildirilmesini isteme,
- g) işlenen verilerin münhasıran otomatik sistemler vasıtasıyla analiz edilmesi suretiyle aleyhinize bir sonucun ortaya çıkmasına itiraz etme,
- ğ) kanuna aykırı işleme sebebiyle zarara uğramanız halinde zararın giderilmesini talep etme

haklarına sahipsiniz.

## 8. Başvuru yolu

Veri Sorumlusuna Başvuru Usul ve Esasları Hakkında Tebliğ uyarınca başvurunuzu Türkçe olarak:

- ıslak imzalı bir dilekçeyle şahsen veya noter aracılığıyla **[Açık adres girilecek]** adresine,
- **kayıtlı elektronik posta (KEP)** ile **[KEP adresi girilecek]** adresine, güvenli elektronik imza veya mobil imza ile,
- daha önce bize bildirdiğiniz ve sistemimizde kayıtlı olan (Uygulama hesabınıza ait) e-posta adresinizden **[E-posta adresi girilecek]** adresine

iletebilirsiniz.

Başvurunuzda; adınız, soyadınız, yazılı başvurularda imzanız, Türkiye Cumhuriyeti vatandaşları için T.C. kimlik numaranız (yabancılar için uyruk ile pasaport veya kimlik numaranız), tebligata esas yerleşim yeri veya iş yeri adresiniz, varsa bildirime esas e-posta adresiniz, telefon numaranız ve talep konunuz bulunmalıdır. Kimliğinizi doğrulamak için hesabınıza kayıtlı e-posta adresine doğrulama iletisi gönderebiliriz.

Başvurunuz, talebin niteliğine göre **en kısa sürede ve en geç 30 gün içinde ücretsiz** olarak sonuçlandırılır. İşlemin ayrıca bir maliyet gerektirmesi halinde, Kurul''ca belirlenen tarifedeki ücret alınabilir. Başvurunuzun reddedilmesi, verilen cevabı yetersiz bulmanız veya süresinde cevap verilmemesi hallerinde; cevabı öğrendiğiniz tarihten itibaren 30 gün ve her halde başvuru tarihinden itibaren 60 gün içinde **Kişisel Verileri Koruma Kurulu''na** şikâyette bulunabilirsiniz (Kanun md. 14).
', '1.0', 20),
  ('acik-riza-metni', 'Açık Rıza ve Ticari Elektronik İleti Metni', 'Bu metin; Serenity Cafe uygulamasında **isteğe bağlı** olarak verebileceğiniz pazarlama iznini açıklar. İzin vermeseniz de üye olabilir, yaprak toplayabilir, ücretsiz kahve kazanabilir ve Uygulamanın tüm özelliklerini kullanabilirsiniz. İzin kutusu önceden işaretli gelmez; yalnızca siz işaretlerseniz izin vermiş olursunuz.

İzin; 6563 sayılı Elektronik Ticaretin Düzenlenmesi Hakkında Kanun ile Ticari İletişim ve Ticari Elektronik İletiler Hakkında Yönetmelik kapsamındaki **ticari elektronik ileti onayını** ve 6698 sayılı Kişisel Verilerin Korunması Kanunu ("KVKK") kapsamındaki **açık rızanızı** birlikte içerir. Kişisel verilerinizin işlenmesine ilişkin genel bilgilendirme [KVKK Aydınlatma Metni](/kvkk-aydinlatma-metni/)''nde yer alır.

## 1. İletiyi gönderen

- **Hizmet sağlayıcı:** [Ticari unvan girilecek] ("Serenity Cafe")
- **MERSİS numarası:** [MERSİS numarası girilecek]
- **Vergi dairesi / numarası:** [Vergi dairesi girilecek] / [Vergi numarası girilecek]
- **Adres:** [Açık adres girilecek]
- **E-posta:** [E-posta adresi girilecek]
- **Telefon:** 0551 706 31 31

## 2. Onay verdiğinizde ne gönderiyoruz

Onay vermeniz halinde Serenity Cafe''nin; yeni ürünler, kampanyalar, indirimler, etkinlikler (ör. Kitap & Kahve akşamları), Serenity Journal yazıları, doğum günü ve üyelik seviyesi sürprizleri gibi **tanıtım ve kampanya içerikli** iletileri size gönderilir.

**Kanallar:** e-posta ve Uygulama anlık bildirimi (push). SMS veya sesli arama ile ticari ileti gönderilmez; bu kanallar ileride kullanılmak istenirse sizden ayrıca onay alınır.

İletilerde gönderenin kimliği ve iletişim bilgileri ile **ücretsiz ret yolu** her zaman yer alır. İletileri makul sıklıkta göndeririz.

## 3. Açık rızanızla işlenen veriler ve amaç

Onay vermeniz halinde aşağıdaki verileriniz, size yukarıdaki iletileri göndermek ve **ilginizi çekebilecek kampanyaları seçmek** (ör. sık tercih ettiğiniz içecek türüne veya favori ürünlerinize uygun bir kampanyayı öne çıkarmak) amacıyla işlenir:

- ad, soyad, e-posta adresi, push bildirim jetonu;
- sadakat hareketleriniz (yaprak ve ücretsiz kahve geçmişi, ziyaret zamanları), favori ürünleriniz, üyelik seviyeniz, doğum tarihiniz (paylaştıysanız);
- onay, ret ve tercih değişikliklerinizin zamanları.

Bu işlem KVKK''nın 5/1. maddesi uyarınca açık rızanıza dayanır. Veriler, hizmet sağlayıcılarımız Supabase Inc. (veritabanı) ve 650 Industries, Inc. (Expo), Apple Inc. ve Google LLC (bildirim iletimi) sunucularında, [KVKK Aydınlatma Metni](/kvkk-aydinlatma-metni/)''nde açıklanan güvencelerle yurt dışında işlenir. Pazarlama verileriniz reklam ağlarıyla paylaşılmaz ve satılmaz.

## 4. İleti Yönetim Sistemi (İYS)

Mevzuat gereği, verdiğiniz e-posta onayı ve ret talepleriniz **İleti Yönetim Sistemi''ne (İYS)** kaydedilir. İYS''ye kayıtlı olmayan onaylarla e-posta yoluyla ticari ileti gönderilmez. Onaylarınızı İYS üzerinden de ([iys.org.tr](https://iys.org.tr), e-Devlet veya İYS mobil uygulaması) görebilir ve yönetebilirsiniz.

## 5. Onayı geri alma (ret)

Onayınızı **dilediğiniz zaman, hiçbir gerekçe göstermeden ve ücretsiz** geri alabilirsiniz:

- Uygulamada **Profil → Bildirimler** bölümündeki kampanya ve pazarlama seçeneklerini kapatarak,
- e-postalarımızdaki **"abonelikten çık"** bağlantısıyla,
- İYS üzerinden,
- [E-posta adresi girilecek] adresine yazarak.

Ret talebiniz en geç **3 iş günü** içinde işleme alınır. Onayın geri alınması, geri alma tarihine kadar yapılan işlemlerin hukuka uygunluğunu etkilemez. Ret sonrasında yalnızca hizmetin işleyişi için gerekli **işlemsel bildirimleri** (ör. yaprak kazandınız, hediye aldınız, kuponunuzun süresi doluyor, hesap güvenliği) almaya devam edersiniz; bunlar ticari elektronik ileti değildir. Push bildirimlerinin tamamını cihaz ayarlarından kapatabilirsiniz.

## 6. Kayıtların saklanması

Onay ve ret kayıtlarınız, mevzuat gereği onayın geçerliliğinin sona erdiği tarihten itibaren **3 yıl** saklanır. Bu süre dolduktan sonra veya hesabınızı sildiğinizde, kanuni saklama süresi dışındaki pazarlama verileri silinir.

## 7. 18 yaşından küçükler

18 yaşından küçükseniz pazarlama iznini yalnızca anne, baba veya vasinizin onayıyla verebilirsiniz.

## 8. Onay beyanı

Uygulamadaki izin kutusunu işaretleyerek: bu metni okuduğumu ve anladığımı; [Ticari unvan girilecek] tarafından yukarıda belirtilen kanallardan tarafıma ticari elektronik ileti gönderilmesine onay verdiğimi ve kişisel verilerimin bu metinde açıklanan pazarlama ve kampanya kişiselleştirme amaçlarıyla işlenmesine ve bu amaçla yurt dışındaki hizmet sağlayıcılarına aktarılmasına özgür irademle açık rıza gösterdiğimi; onayımı her zaman geri alabileceğimi kabul ve beyan ederim.
', '1.0', 30),
  ('cerez-politikasi', 'Çerez Politikası', 'Bu politika; https://serenitycafetr.com web sitesinin ("Site") ve Serenity Cafe mobil uygulamasının ("Uygulama") çerez ve benzeri teknolojileri nasıl kullandığını açıklar. Site ve Uygulama [Ticari unvan girilecek] tarafından işletilir.

## 1. Kısaca

**Bu web sitesi analitik, reklam veya izleme çerezi kullanmaz.** Ziyaretçi analitiği, reklam, sosyal medya eklentisi, harita gömmesi veya başka bir izleme aracı yoktur. Yalnız barındırma sağlayıcımızın güvenlik koruması, gerektiğinde zorunlu bir güvenlik çerezi yerleştirebilir (aşağıda 3. bölüm). Zorunlu çerezler için izin gerekmediğinden sitede çerez izni penceresi göstermiyoruz.

## 2. Çerez nedir

Çerezler, ziyaret ettiğiniz web sitelerinin tarayıcınıza kaydettiği küçük metin dosyalarıdır. Yerel depolama (localStorage) ve piksel gibi teknolojiler de benzer amaçlarla kullanılabilir.

## 3. Web sitesinde kullanılan teknolojiler

- **Çerez:** analitik, reklam veya izleme çerezi yok; yalnız gerektiğinde Cloudflare güvenlik çerezi (aşağıda).
- **Tarayıcı depolaması (localStorage, sessionStorage):** kullanılmaz.
- **Analitik ve reklam izleyicileri:** yok.
- **Üçüncü taraf içerik:** Site yazı tiplerini ve görselleri kendi sunucusundan yükler; Google Fonts, harita veya video gömmesi kullanılmaz. Sitedeki Instagram, Google Haritalar, App Store ve Google Play bağlantıları yalnızca siz tıkladığınızda ilgili siteyi açar; bu sitelerin çerez uygulamaları kendi politikalarına tabidir.
- **Sunucu kayıtları:** Siteyi barındıran Cloudflare, Inc., güvenlik, kötüye kullanımın önlenmesi ve hizmetin işletilmesi için her istekte IP adresi, tarayıcı bilgisi, istenen sayfa ve zaman gibi teknik kayıtları kısa süreyle tutar. Bu kayıtlar çerez değildir ve sizi tanımlamak veya izlemek için kullanılmaz.
- **Güvenlik çerezi (yalnız gerektiğinde):** Cloudflare, siteyi otomatik saldırılara karşı korurken şüpheli trafik algıladığında tarayıcınıza kısa ömürlü, zorunlu bir güvenlik çerezi (ör. `__cf_bm`, `cf_clearance`) yerleştirebilir. Bu çerezler yalnız bot trafiğini ayırt etmek için kullanılır; reklam veya izleme amacı taşımaz.

İleride sitede çerez veya analitik aracı kullanmaya karar verirsek, zorunlu olmayanlar için önceden açık rızanızı alacak bir izin mekanizması ekler ve bu politikayı güncelleriz.

## 4. Mobil uygulamada cihaz depolaması

Uygulama çerez veya reklam kimliği kullanmaz; sizi başka şirketlerin uygulamaları ve web siteleri arasında takip etmez. Uygulama, cihazınızın yerel depolama alanını yalnızca hizmetin çalışması için kullanır:

- **Oturum bilgisi:** her açılışta yeniden giriş yapmanız gerekmesin diye oturum anahtarı cihazınızda saklanır. Oturumu kapattığınızda veya hesabınızı sildiğinizde silinir.
- **Uygulama tercihleri ve önbellek:** tanıtım ekranının görülüp görülmediği, bildirim tercihleri ve daha hızlı açılış için kısa süreli önbellek.

Bu veriler cihazınızda kalır, üçüncü taraflarla paylaşılmaz. Uygulamayı kaldırdığınızda cihazdan silinir. Uygulamayı kaldırmak hesabınızı silmez; hesabınızı silmek için [Hesap Silme](/hesap-silme/) sayfasına bakın.

## 5. Yönetim paneli

Kafe personelinin kullandığı yönetim paneli ayrı ve kamuya kapalı bir uygulamadır; personel oturumunu sürdürmek için yalnızca zorunlu oturum çerezleri kullanabilir. Bu çerezler müşterilere ve site ziyaretçilerine uygulanmaz.

## 6. Tercihlerinizi yönetme

Tarayıcınızın ayarlarından çerezleri ve site verilerini dilediğiniz zaman silebilir veya engelleyebilirsiniz; bu Site analitik veya izleme çerezi kullanmadığından deneyiminiz değişmez (güvenlik çerezini engellerseniz bazı durumlarda ek doğrulama istenebilir).

## 7. İletişim

Sorularınız için: [E-posta adresi girilecek]. Kişisel verilerinizle ilgili ayrıntılar: [Gizlilik Politikası](/gizlilik-politikasi/) ve [KVKK Aydınlatma Metni](/kvkk-aydinlatma-metni/).
', '1.0', 40),
  ('topluluk-kurallari', 'Topluluk Kuralları', 'Serenity Cafe''nin sakin, saygılı ve adil bir yer olmasını istiyoruz. Bu kurallar Serenity Cafe uygulamasındaki herkes için geçerlidir ve [Kullanım Koşulları](/kullanim-kosullari/)''nın parçasıdır.

## 1. Kapsam

Kurallar, Uygulamada başkalarının görebildiği veya bize ilettiğiniz her şeyi kapsar:

- **Görünen adınız:** liderlik tablolarında diğer üyelere "Ad S." biçiminde gösterilen ad ve soyadınız;
- **Hediye notları:** arkadaşınıza ücretsiz kahve gönderirken yazdığınız en fazla 80 karakterlik notlar;
- **Görüş & öneri mesajları:** Uygulama üzerinden veya e-postayla bize yazdıklarınız;
- **Davetler:** davet kodunuzu nasıl ve kimlerle paylaştığınız;
- **Oyunlar ve sadakat programı:** skor, yaprak, kupon ve ödülleri nasıl kazandığınız.

## 2. Saygılı olun

Aşağıdakiler yasaktır:

- nefret söylemi; ırk, etnik köken, din, dil, cinsiyet, cinsel yönelim, engellilik, yaş veya başka bir özellik nedeniyle aşağılama veya ayrımcılık;
- taciz, tehdit, zorbalık, hakaret ve küfür;
- müstehcen, cinsel veya şiddet içeren ifadeler;
- başkalarının kişisel bilgilerini (telefon, adres, üye kodu gibi) izinsiz paylaşmak;
- çalışanlarımıza veya diğer misafirlere yönelik saygısız davranışlar.

## 3. Kendiniz olun

- Hesabınızda gerçek adınızı kullanın. Başka bir kişiyi, bir ünlüyü, Serenity Cafe''yi veya çalışanlarını taklit etmek yasaktır.
- Her kişi yalnızca bir hesap kullanabilir. Hesabınızı başkasıyla paylaşmayın, satmayın veya devretmeyin.
- Adınız ve notlarınız reklam, bağlantı, telefon numarası veya yanıltıcı ifade içeremez.

## 4. Adil oynayın

Aşağıdakiler hile sayılır ve yasaktır:

- oyunlarda bot, makro, otomatik tıklayıcı, hız değiştirici veya başka otomasyon araçları kullanmak;
- Uygulamayı, oyun dosyalarını, cihaz saatini veya ağ trafiğini değiştirerek skor, yaprak veya kupon elde etmek;
- birden fazla hesapla liderlik tablosunda yer almak veya ödül toplamak;
- kasadaki QR kodun fotoğrafını çekip uzaktan okutmak, başkası adına okutmak veya aynı alışveriş için birden fazla okutmak;
- Uygulamadaki bir hatadan bilerek yararlanmak (bir hata fark ederseniz bize bildirin, teşekkür ederiz).

## 5. Spam yapmayın

- Davet kodunuzu toplu mesaj, spam, sahte ilan veya yanıltıcı vaatlerle dağıtmayın; kendinizi veya sahte hesapları davet etmeyin.
- Hediye notlarını ve geri bildirim formunu reklam, zincir mesaj veya tekrar eden anlamsız içerik için kullanmayın.
- Uygulamayı veya sunucularımızı otomatik araçlarla taramayın, aşırı istek göndermeyin.

## 6. Kuralları çiğnerseniz

İhlalin ağırlığına ve tekrarına göre şu adımlardan birini veya birkaçını uygulayabiliriz:

- uygunsuz notu veya içeriği kaldırmak, görünen adın düzeltilmesini istemek;
- uyarı vermek;
- ilgili skorları silmek, liderlik tablosundan çıkarmak, kazanılan **ödülleri, yaprakları veya kuponları iptal etmek**;
- hesabı geçici olarak askıya almak;
- ağır veya tekrarlanan ihlallerde hesabı kalıcı olarak kapatmak.

Suç teşkil edebilecek durumları yetkili makamlara bildirebiliriz. Kararlarımızı mümkün olduğunda gerekçesiyle size iletiriz; itirazınızı [E-posta adresi girilecek] adresine yazabilirsiniz, itirazlar bir çalışanımız tarafından incelenir.

## 7. Nasıl bildirirsiniz

Kurallara aykırı bir ad, not, davranış veya hile fark ederseniz:

- Uygulamada **Profil → Görüş & öneri** bölümünden bize yazın, ya da
- **[E-posta adresi girilecek]** adresine e-posta gönderin.

Lütfen ilgili kişinin liderlik tablosunda görünen adını, oyunu veya tarihi ve kısa bir açıklama ekleyin. Bildirimleri gizli tutarız ve makul sürede, genellikle 7 gün içinde inceleriz. Acil bir güvenlik durumu varsa lütfen önce yetkili makamlara başvurun.

## 8. Değişiklikler

Bu kuralları gerektiğinde güncelleriz. Güncel metin her zaman https://serenitycafetr.com/topluluk-kurallari/ adresinde ve Uygulamada yer alır.
', '1.0', 50),
  ('hesap-silme', 'Hesap Silme', 'Bu sayfa, **Serenity Cafe** mobil uygulamasındaki (iOS ve Android) hesabınızı ve hesabınıza bağlı kişisel verilerinizi nasıl silebileceğinizi açıklar. Uygulamanın geliştiricisi ve veri sorumlusu **[Ticari unvan girilecek]**''dır.

Hesabınızı iki yoldan silebilirsiniz: **Uygulama içinden hemen** veya **e-postayla talep ederek.** Uygulamayı yeniden indirmeniz gerekmez.

## 1. Uygulama içinden silme (hemen)

1. Serenity Cafe uygulamasını açın ve hesabınıza giriş yapın.
2. Alt menüden **Profil** sekmesine dokunun.
3. **Hesap** bölümüne girin.
4. **Hesabımı sil** seçeneğine dokunun.
5. Ekranda silinecek veriler ve kaybedeceğiniz ödüller gösterilir. Okuyup **onaylayın**. Güvenliğiniz için şifrenizi veya Apple/Google girişinizi yeniden doğrulamanız istenebilir.

Onayladığınız anda hesabınız kapatılır, oturumunuz sonlanır ve aşağıda "Silinen veriler" başlığında sayılan veriler silinir.

Apple ile giriş yaptıysanız, hesabınızı sildiğimizde Apple ile Giriş Yap bağlantınız da iptal edilir. Dilerseniz iPhone''da **Ayarlar → [adınız] → Apple ile Giriş Yap** bölümünden de kontrol edebilirsiniz. Google ile giriş yaptıysanız bağlantıyı Google Hesabınızın **Güvenlik → Üçüncü taraf uygulamalar** bölümünden kaldırabilirsiniz.

## 2. E-postayla silme talebi

Uygulamaya erişemiyorsanız (ör. telefonunuzu değiştirdiyseniz veya Uygulamayı kaldırdıysanız):

1. Hesabınıza **kayıtlı e-posta adresinizden** [E-posta adresi girilecek] adresine **"Hesap silme talebi"** konulu bir e-posta gönderin.
2. E-postada hesabınıza kayıtlı **e-posta adresini** ve **adınızı soyadınızı** belirtin. Biliyorsanız 6 haneli üye kodunuzu da ekleyebilirsiniz.
3. Talebin size ait olduğunu doğrulamak için kayıtlı e-posta adresinize bir onay iletisi gönderebiliriz.

**Sizden asla şifrenizi istemeyiz.** Şifre isteyen bir mesaj alırsanız yanıtlamayın ve bize bildirin.

E-postayla gelen talepler, kimlik doğrulaması tamamlandıktan sonra **en geç 30 gün içinde** sonuçlandırılır ve sonuç size e-postayla bildirilir.

## 3. Silinen veriler

Hesabınız silindiğinde aşağıdaki veriler kalıcı olarak silinir:

- **Profil bilgileri:** ad, soyad, e-posta, telefon, doğum tarihi, Apple/Google hesap kimliği, şifre özeti, 6 haneli üye kodu ve davet kodu;
- **Sadakat verileri:** yaprak bakiyesi ve geçmişi, ücretsiz kahveler, üyelik seviyesi, QR okutma kayıtları;
- **Kuponlar:** Günün Çarkı kuponları ve çark geçmişi;
- **Oyun verileri:** oyun skorlarınız; adınız güncel ve geçmiş liderlik tablolarından kaldırılır;
- **Hediyeler:** gönderdiğiniz ve aldığınız hediye kahve kayıtları ve notlar (alıcının hesabına önceden geçmiş bir hediye, alıcıya ait olmaya devam eder; gönderen olarak adınız kaldırılır);
- **Bildirimler:** bildirim geçmişi, bildirim tercihleri ve **push bildirim jetonları**;
- **Tercihler:** favori ürünler ve pazarlama izni (ticari ileti onayınız da sona erer);
- **Görüş & öneri mesajları:** mesajlarınızın hesabınızla bağlantısı kaldırılır; mesaj metinleri kimliğinizi içermeyecek şekilde anonimleştirilir veya silinir.

## 4. Saklanan veriler ve süreleri

Bazı bilgileri, yalnızca aşağıdaki amaçlarla ve sınırlı süre saklamamız gerekebilir:

- **Anonim istatistikler:** kimliğinizle ilişkilendirilemeyen toplu sayılar (ör. bir günde verilen toplam kahve sayısı). Bunlar kişisel veri değildir ve süresiz tutulabilir.
- **Ticari ileti onay ve ret kayıtları:** daha önce pazarlama izni verdiyseniz, mevzuat gereği onayın sona ermesinden itibaren **3 yıl**.
- **Kanunen saklanması gereken kayıtlar:** yetkili makamların hukuka uygun bir talebi, devam eden bir uyuşmazlık veya yasal bir saklama yükümlülüğü varsa, yalnızca ilgili kayıtlar bu süreç için gerekli süre boyunca ve erişimi kısıtlı olarak.
- **Güvenlik ve kötüye kullanım önleme kayıtları:** sunucu güvenlik kayıtları ile kurallar ihlal edildiği için askıya alınmış hesaplara ilişkin asgari kayıtlar, gerekli olduğu sürece ve **en fazla 1 yıl**.
- **Yedekler:** silinen veriler otomatik yedeklerden de yedekleme döngüsü içinde, **en geç 30 gün** içinde kendiliğinden silinir. Bu süre içinde yedeklere erişilmez.

## 5. Bilmeniz gerekenler

- **Kullanılmamış ödüller kaybolur.** Silme işlemiyle birlikte kalan yapraklarınız, kullanılmamış **ücretsiz kahveleriniz ve kuponlarınız** sona erer; geri getirilemez, nakde çevrilemez ve başka bir hesaba aktarılamaz. Silmeden önce ücretsiz kahvenizi kafede kullanabilir veya Uygulamadaki hediye özelliğiyle bir arkadaşınıza gönderebilirsiniz.
- **Silme geri alınamaz.** Daha sonra yeniden üye olursanız boş bir hesapla başlarsınız.
- **Uygulamayı kaldırmak hesabı silmez.** Hesabınızı silmek için yukarıdaki adımlardan birini izleyin.
- Uygulamada abonelik veya ücretli içerik bulunmadığından, silmeden önce iptal etmeniz gereken bir ödeme yoktur.

## 6. Hesabı silmeden verileri silmek

Hesabınızı korumak ama bazı verileri silmek isterseniz: telefon numaranızı ve doğum tarihinizi **Profil** bölümünden kaldırabilir, pazarlama iznini ve bildirimleri **Profil → Bildirimler** bölümünden kapatabilirsiniz. Diğer verilerin silinmesi için [E-posta adresi girilecek] adresine yazabilirsiniz.

## 7. İletişim

- **Uygulama:** Serenity Cafe (iOS ve Android)
- **Geliştirici / veri sorumlusu:** [Ticari unvan girilecek]
- **Adres:** [Açık adres girilecek]
- **E-posta:** [E-posta adresi girilecek]
- **Telefon:** 0551 706 31 31

Kişisel verilerinize ilişkin diğer haklarınız için [KVKK Aydınlatma Metni](/kvkk-aydinlatma-metni/) ve [Gizlilik Politikası](/gizlilik-politikasi/) sayfalarına bakabilirsiniz.
', '1.0', 60)
on conflict do nothing;
