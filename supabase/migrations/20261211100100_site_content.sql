-- Web sitesi ↔ yönetim paneli: şirket bilgileri (company.info) ve yasal metin şablonları.
--
-- Tanıtım sitesi (serentycafe-landing) sayfaları Cloudflare Worker'da bu verilerle üretir:
--   app_settings: company.info, business.info (anon okuyabilir, is_public)
--   rpc legal_documents_public(): yer tutucuları doldurulmuş yasal metinler
-- Uygulama da yasal metinleri aynı RPC ile okur; böylece şirket bilgisi panelden bir kez
-- değişince site, uygulama ve tüm yasal metinler birlikte güncellenir.

-- -----------------------------------------------------------------------------
-- company.* ayarları "İçerik" modülüne bağlı (business.* ile aynı yetki)
-- -----------------------------------------------------------------------------
create or replace function public.setting_module(p_key text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_key like 'loyalty.%' or p_key like 'referral.%' or p_key like 'gift.%' then 'loyalty'
    when p_key like 'wheel.%' then 'wheel'
    when p_key like 'games.%' then 'games'
    when p_key like 'home.%' or p_key like 'business.%' or p_key like 'company.%' then 'content'
    when p_key like 'legal.%' then 'legal'
    else 'settings'
  end
$$;

-- -----------------------------------------------------------------------------
-- Şirket (veri sorumlusu) bilgileri. Boş alan sitede ve metinlerde "[… girilecek]" görünür.
-- -----------------------------------------------------------------------------
insert into public.app_settings (key, value, is_public, description) values
  ('company.info', jsonb_build_object(
     'legalName', '',
     'tradeName', 'Serenity Cafe',
     'address', 'Harbiye, D420 No:31080, 31000 Defne/Hatay',
     'taxOffice', '',
     'taxNumber', '',
     'email', 'serenitycafeoriginal@gmail.com',
     'phone', '0551 706 31 31'
   ), true, 'Şirket bilgileri (web sitesi, yasal metinler)')
on conflict (key) do nothing;

update public.app_settings
set value = value || jsonb_build_object(
  'address', 'Harbiye, D420 No:31080, 31000 Defne/Hatay',
  'mapsUrl', 'https://maps.app.goo.gl/BVhpEwNRpMk43iDV9')
where key = 'business.info' and jsonb_typeof(value) = 'object';

-- -----------------------------------------------------------------------------
-- Yasal metin yer tutucuları: {{company.legalName}}, {{company.address}}, {{company.email}},
-- {{company.phone}}, {{company.taxOffice}}, {{company.taxNumber}}, {{company.tradeName}},
-- {{siteUrl}}, {{app.name}}. Değeri boş olan "[… girilecek]" olur; bir bağlantının adresindeyse
-- (ör. mailto:{{company.email}}) bağlantı kaldırılır, metni kalır.
-- serentycafe-landing/scripts/legal.mjs (fillPlaceholders) ile aynı kurallar.
-- -----------------------------------------------------------------------------
create or replace function public.legal_fill(p_md text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  c jsonb := coalesce(public.setting('company.info'), '{}'::jsonb);
  b jsonb := coalesce(public.setting('business.info'), '{}'::jsonb);
  v_md text := regexp_replace(coalesce(p_md, ''), '\{\{\s*([A-Za-z.]+)\s*\}\}', '{{\1}}', 'g');
  r record;
begin
  if jsonb_typeof(c) <> 'object' then c := '{}'::jsonb; end if;
  if jsonb_typeof(b) <> 'object' then b := '{}'::jsonb; end if;
  for r in
    select * from (values
      ('company.legalName', nullif(trim(c ->> 'legalName'), ''), '[Ticari unvan girilecek]'),
      ('company.tradeName', coalesce(nullif(trim(c ->> 'tradeName'), ''), nullif(trim(b ->> 'name'), '')), '[İşletme adı girilecek]'),
      ('company.address', coalesce(nullif(trim(c ->> 'address'), ''), nullif(trim(b ->> 'address'), '')), '[Açık adres girilecek]'),
      ('company.email', nullif(trim(c ->> 'email'), ''), '[E-posta adresi girilecek]'),
      ('company.phone', coalesce(nullif(trim(c ->> 'phone'), ''), nullif(trim(b ->> 'phone'), '')), '[Telefon numarası girilecek]'),
      ('company.taxOffice', nullif(trim(c ->> 'taxOffice'), ''), '[Vergi dairesi girilecek]'),
      ('company.taxNumber', nullif(trim(c ->> 'taxNumber'), ''), '[Vergi numarası girilecek]'),
      ('siteUrl', coalesce(nullif(trim(c ->> 'siteUrl'), ''), 'https://serenitycafetr.com'), ''),
      ('app.name', coalesce(nullif(trim(c ->> 'appName'), ''), 'Serenity Cafe'), '')
    ) as t(k, val, missing)
  loop
    if r.val is null then
      v_md := regexp_replace(v_md, '\[([^]\n]+)\]\([^)\s]*\{\{' || replace(r.k, '.', '\.') || '\}\}[^)\s]*\)', '\1', 'g');
      v_md := replace(v_md, '{{' || r.k || '}}', r.missing);
    else
      v_md := replace(v_md, '{{' || r.k || '}}', r.val);
    end if;
  end loop;
  return v_md;
end $$;

-- Yayındaki yasal metinler, yer tutucular doldurulmuş olarak (site ve uygulama bunu okur).
create or replace function public.legal_documents_public(p_slug text default null)
returns table (slug text, title text, body_md text, version text, published_at timestamptz, sort int)
language sql stable set search_path = '' as $$
  select d.slug, d.title, public.legal_fill(d.body_md), d.version, d.published_at, d.sort
  from public.legal_documents d
  where d.is_active and (p_slug is null or d.slug = p_slug)
  order by d.sort, d.slug
$$;

revoke execute on function public.legal_fill(text), public.legal_documents_public(text) from public;
grant execute on function public.legal_fill(text), public.legal_documents_public(text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Yasal metinleri şablon hâline getir (eskiden yer tutucular seed sırasında doldurulup
-- yazılıyordu; şirket bilgisi değişince metinler güncellenmiyordu). Kaynak:
-- serentycafe-landing/src/content/legal/*.md — MERSİS ve KEP satırları kaldırıldı.
-- -----------------------------------------------------------------------------
insert into public.legal_documents (slug, title, body_md, version, sort) values
  ('kullanim-kosullari', 'Kullanım Koşulları', $md$Bu Kullanım Koşulları; {{app.name}} mobil uygulamasının ("Uygulama") ve {{siteUrl}} web sitesinin ("Site") kullanımına ilişkin kuralları belirler. Uygulamayı ve Site'yi {{company.legalName}} ("Serenity Cafe", "biz") işletir. Uygulamaya üye olarak veya Uygulamayı kullanarak bu koşulları okuduğunuzu ve kabul ettiğinizi beyan edersiniz. Kabul etmiyorsanız lütfen Uygulamayı kullanmayın.

Kişisel verilerinizin nasıl işlendiği [Gizlilik Politikası](/gizlilik-politikasi/) ve [KVKK Aydınlatma Metni](/kvkk-aydinlatma-metni/) içinde, Uygulamadaki davranış kuralları ise [Topluluk Kuralları](/topluluk-kurallari/) içinde anlatılır. Bu belgeler Kullanım Koşulları'nın ayrılmaz parçasıdır.

## 1. Taraflar ve iletişim

- **İşletmeci:** {{company.legalName}}
- **İşletme adı:** {{app.name}}
- **Adres:** {{company.address}}
- **Vergi dairesi / numarası:** {{company.taxOffice}} / {{company.taxNumber}}
- **E-posta:** {{company.email}}
- **Telefon:** {{company.phone}}

## 2. Hizmetin kapsamı

Uygulama, Serenity Cafe müşterileri için ücretsiz bir sadakat ve topluluk uygulamasıdır. Uygulama ile:

- kafede aldığınız kahveler için kasadaki QR kodu okutarak "yaprak" toplayabilir, yeterli yaprakla ücretsiz kahve kazanabilirsiniz ("Huzur Kartı");
- üyelik seviyenizi ve kahve geçmişinizi görebilirsiniz;
- Günün Çarkı'nı çevirerek indirim kuponu kazanabilirsiniz;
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

Şifrenizi ve cihazınızın güvenliğini korumak sizin sorumluluğunuzdadır. Hesabınızın izniniz dışında kullanıldığını düşünüyorsanız hemen şifrenizi değiştirin ve bize {{company.email}} adresinden haber verin. Serenity Cafe çalışanları sizden hiçbir zaman şifrenizi istemez.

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

Toplam kazandığınız yaprak sayısına göre üyelik seviyeniz belirlenir: **Filiz** (0+), **Defne** (15+), **Zeytin** (40+) ve **Çınar** (80+). Her seviyenin ayrıcalıkları Uygulamada duyurulur. Ayrıcalıklar bu Koşullar'ın 4.6 maddesine göre değiştirilebilir.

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

Hesabı askıya almadan önce, durumun niteliği elverdiği ölçüde sizi bilgilendirir ve açıklama yapma imkânı tanırız. Kararımıza {{company.email}} adresinden itiraz edebilirsiniz.

### 4.6 Programın değiştirilmesi veya sona erdirilmesi

Sadakat programını, yaprak ve ödül oranlarını, seviye ayrıcalıklarını değiştirebilir veya programı sona erdirebiliriz. Bu durumda değişikliği **en az 30 gün önceden** Uygulama içinde ve kayıtlı e-posta adresinize duyururuz. Değişiklik, duyurudan önce kazanılmış yaprakları ve ücretsiz kahveleri geriye dönük olarak ortadan kaldırmaz; program sona erdirilirse kazanılmış ücretsiz kahveleri duyuru tarihinden itibaren en az 30 gün boyunca kullanabilirsiniz.

## 5. Günün Çarkı ve kuponlar

- Her üye 24 saatte bir kez Günün Çarkı'nı çevirebilir. Çarkın sonucu rastgele belirlenir; olasılıklar ödüle göre farklıdır.
- Çarktan kazanılan kupon, kazanıldığı andan itibaren **7 gün** geçerlidir. Süresi dolan kupon kendiliğinden sona erer ve yenilenmez.
- Kuponlar tek kullanımlıktır; kafede kasadaki QR kod okutularak kullanılır, başka kampanyalarla birleştirilemez, nakde çevrilemez ve devredilemez.
- Kuponun kapsamı (ürün, oran, saat sınırı gibi) kupon üzerinde yazılıdır.
- Çark ve kampanyalar alkollü içki veya tütün ürünlerine yönelik promosyon içermez.
- Diğer kampanyaların koşulları ve geçerlilik süreleri ilgili kampanya sayfasında gösterilir.

## 6. Oyunlar, liderlik tablosu ve aylık ödüller

- Uygulamada ücretsiz oynanan altı mini oyun bulunur. Oyunlarda para ile satın alınan bir içerik, şans oyunu veya bahis yoktur.
- Her oyunun ayrı bir **aylık liderlik tablosu** vardır. Tablolar her ayın ilk günü saat 00:00'da (Türkiye saati) sıfırlanır.
- Liderlik tablosunda adınız diğer kullanıcılara **"Ad S."** biçiminde (adınız ve soyadınızın baş harfi) gösterilir.
- Her oyunun ay sonundaki birincisi **1 ücretsiz kahve** kazanır. Ödül, ayın bitiminden sonraki 7 gün içinde hesabınıza tanımlanır ve bildirimle duyurulur. Eşitlik halinde skora daha önce ulaşan kullanıcı birinci sayılır.
- Ödül alabilmek için hesabın aktif olması ve bu Koşullar'a uygun kullanılması gerekir.
- Skorların hile, otomasyon (bot, makro, otomatik tıklayıcı), değiştirilmiş uygulama, oyun dosyalarına veya ağ trafiğine müdahale, birden fazla hesap ya da başka bir haksız yolla elde edildiğini tespit edersek ilgili skorları siler, **ödülü iptal eder** ve ödülü sıradaki uygun kullanıcıya verebiliriz. Ödül kullanılmışsa hesabın diğer ödüllerinden mahsup edebiliriz.
- Teknik bir arıza nedeniyle kaydedilemeyen skorlar için sorumluluk kabul edemeyiz; ancak sistem kaynaklı açık hataları düzeltmek için gerekli adımları atarız.

## 7. Davet

Uygulamadaki davet kodunuzla arkadaşlarınızı davet edebilirsiniz. Davet ödülleri Uygulamada duyurulan koşullara tabidir. Kendinizi, sahte veya geçici hesapları davet etmek, davet kodunu reklam, spam veya toplu mesaj yoluyla dağıtmak yasaktır; bu yolla kazanılan ödüller iptal edilir.

## 8. Kullanıcı içerikleri

Hediye notları, görüş ve öneri mesajları ile profilinizde gösterilen adınız sizin sorumluluğunuzdadır ve [Topluluk Kuralları](/topluluk-kurallari/)'na uygun olmalıdır. Bu içerikleri yalnızca hizmeti sunmak (ör. notu alıcıya göstermek, mesajınızı yanıtlamak) için kullanırız. Kurallara aykırı içerikleri kaldırabiliriz.

## 9. Bildirimler ve iletişim

Uygulama; yaprak kazandığınızda, hediye aldığınızda, kuponunuzun süresi dolmak üzereyken veya hesabınızla ilgili önemli bir değişiklikte işlemsel bildirim gönderir. Kampanya ve tanıtım içerikli ticari elektronik iletileri **yalnızca onay vermeniz halinde** göndeririz; ayrıntılar [Açık Rıza ve Ticari Elektronik İleti Metni](/acik-riza-metni/)'ndedir. Bildirim tercihlerinizi **Profil → Bildirimler** bölümünden değiştirebilirsiniz.

## 10. Kamera izni

Uygulama, kameranızı yalnızca kasadaki QR kodu okutmanız için ve yalnızca siz okutma ekranını açtığınızda kullanır. Kamera görüntüsü kaydedilmez, saklanmaz ve hiçbir yere gönderilmez. Kamera iznini cihaz ayarlarından dilediğiniz zaman kapatabilirsiniz; bu durumda yaprak kazanmak için QR okutma özelliği çalışmaz.

## 11. Fikri mülkiyet

Uygulama, Site, "Serenity Cafe" adı ve logosu, tasarımlar, metinler, oyunlar, oyun karakterleri ve görseller Serenity Cafe'ye veya lisans verenlerine aittir ve fikri mülkiyet mevzuatıyla korunur. Size; Uygulamayı kişisel ve ticari olmayan amaçla, bu Koşullar'a uygun şekilde kullanmanız için devredilemez, münhasır olmayan ve geri alınabilir bir kullanım hakkı tanınır. Uygulamayı kopyalamak, tersine mühendislik yapmak, değiştirmek, içeriklerini toplu olarak çekmek veya ticari amaçla kullanmak yasaktır. Uygulamada kullanılan üçüncü taraf açık kaynak bileşenler ve varlıklar kendi lisanslarına tabidir.

## 12. Hizmetin sürekliliği ve sorumluluk

- Uygulamayı ve Site'yi kesintisiz ve hatasız sunmak için makul özeni gösteririz; ancak bakım, güncelleme, internet bağlantısı, cihaz veya üçüncü taraf hizmet sağlayıcılarından kaynaklanan kesintiler yaşanabilir. Özellikleri geliştirebilir, değiştirebilir veya kaldırabiliriz.
- Uygulama ücretsizdir. Mevzuatın izin verdiği ölçüde; dolaylı zararlardan, kâr kaybından ve sizin veya üçüncü kişilerin kusurundan doğan zararlardan sorumlu değiliz.
- Bu sınırlamalar; **kast veya ağır kusurumuzdan** doğan zararlar, kişisel verilerin korunmasına ilişkin yükümlülüklerimiz ve tüketici mevzuatından doğan, sözleşmeyle sınırlandırılamayan haklarınız bakımından uygulanmaz.
- Kafede sunulan ürünlere ilişkin haklarınız (ayıplı ürün vb.) tüketici mevzuatına tabidir ve bu Koşullar'dan etkilenmez.

## 13. Koşullardaki değişiklikler

Bu Koşulları; mevzuat değişiklikleri, yeni özellikler veya hizmetin işleyişindeki değişiklikler nedeniyle güncelleyebiliriz. Güncel metin her zaman {{siteUrl}}/kullanim-kosullari/ adresinde ve Uygulamada yayımlanır; sürüm numarası ve "Son güncelleme" tarihi değişir. Haklarınızı esaslı biçimde etkileyen değişiklikleri yürürlüğe girmeden **en az 15 gün önce** Uygulama içinde veya e-posta ile duyururuz. Değişiklikleri kabul etmiyorsanız hesabınızı silebilirsiniz; yürürlük tarihinden sonra Uygulamayı kullanmaya devam etmeniz yeni Koşulları kabul ettiğiniz anlamına gelir.

## 14. Uygulanacak hukuk ve uyuşmazlıklar

Bu Koşullar **Türkiye Cumhuriyeti hukukuna** tabidir. Uyuşmazlıklarda **Hatay (Antakya) Mahkemeleri ve İcra Daireleri** yetkilidir. Ancak tüketici sıfatıyla hareket ettiğiniz işlemlerde, 6502 sayılı Tüketicinin Korunması Hakkında Kanun uyarınca her yıl belirlenen parasal sınırlar dahilinde yerleşim yerinizdeki veya işlemin yapıldığı yerdeki **tüketici hakem heyetlerine**, bu sınırları aşan uyuşmazlıklarda **tüketici mahkemelerine** başvurma hakkınız saklıdır.

## 15. Diğer hükümler

- Bu Koşullar'ın herhangi bir hükmünün geçersiz sayılması, diğer hükümlerin geçerliliğini etkilemez.
- Bir hakkımızı kullanmamamız, o haktan vazgeçtiğimiz anlamına gelmez.
- Apple App Store veya Google Play üzerinden indirdiğiniz Uygulama için bu mağazaların kullanım koşulları da geçerlidir. Apple ve Google, Uygulamanın sağlayıcısı değildir; Uygulamaya ilişkin destek ve sorumluluk Serenity Cafe'ye aittir.

Sorularınız için: {{company.email}} · {{company.phone}}
$md$, '1.0', 0)
on conflict (slug) do update set body_md = excluded.body_md;

insert into public.legal_documents (slug, title, body_md, version, sort) values
  ('gizlilik-politikasi', 'Gizlilik Politikası', $md$Bu Gizlilik Politikası; {{app.name}} mobil uygulamasını ("Uygulama") ve {{siteUrl}} web sitesini ("Site") kullandığınızda hangi kişisel verilerinizi, neden ve nasıl işlediğimizi, kimlerle paylaştığımızı, ne kadar sakladığımızı ve haklarınızı sade bir dille anlatır. 6698 sayılı Kişisel Verilerin Korunması Kanunu ("KVKK") kapsamındaki resmi bilgilendirmemiz [KVKK Aydınlatma Metni](/kvkk-aydinlatma-metni/)'ndedir.

## 1. Kısaca

- Yalnızca sadakat programını, oyunları ve Uygulamayı çalıştırmak için gereken verileri topluyoruz.
- **Konumunuzu, rehberinizi ve fotoğraflarınızı almıyoruz.** Kamera yalnızca kasadaki QR kodu okutmak için açılır; görüntü kaydedilmez ve gönderilmez.
- **Reklam yok, uygulamalar arası takip yok, veri satışı yok.** Uygulamada reklam veya pazarlama analitiği SDK'sı bulunmaz.
- Kampanya mesajlarını yalnızca onay verirseniz gönderiyoruz ve onayınızı her an geri alabilirsiniz.
- Hesabınızı Uygulama içinden tek adımda silebilirsiniz: **Profil → Hesap → Hesabımı sil.** Ayrıntılar: [Hesap Silme](/hesap-silme/).

## 2. Veri sorumlusu

Kişisel verileriniz, veri sorumlusu sıfatıyla **{{company.legalName}}** ("Serenity Cafe", "biz") tarafından işlenir.

- **Adres:** {{company.address}}
- **E-posta:** {{company.email}}
- **Telefon:** {{company.phone}}

## 3. Hangi verileri topluyoruz

### 3.1 Sizin verdiğiniz bilgiler

- **Hesap bilgileri:** ad, soyad, e-posta adresi ve şifre (şifreniz yalnızca geri döndürülemez biçimde, şifrelenmiş özet olarak saklanır; biz göremeyiz).
- **İsteğe bağlı bilgiler:** telefon numarası; doğum tarihi (yalnızca doğum günü ikramı için).
- **Apple veya Google ile giriş:** Bu seçenekleri kullanırsanız Apple veya Google bize hesabınıza özgü bir kimlik numarası ile adınızı ve e-posta adresinizi iletir. Apple ile girişte "E-postamı Gizle" seçeneğini kullanırsanız Apple'ın verdiği yönlendirme adresini alırız. Apple veya Google şifrenizi hiçbir zaman görmeyiz.
- **Hediye notları:** Bir arkadaşınıza ücretsiz kahve gönderirken yazdığınız en fazla 80 karakterlik not.
- **Görüş, öneri ve şikâyetler:** "Görüş & öneri" bölümünden veya e-postayla bize yazdığınız mesajlar.
- **Tercihler:** favori ürünleriniz, bildirim tercihleriniz, pazarlama izniniz ve bu iznin verildiği/geri alındığı zamanlar.

### 3.2 Uygulamayı kullanırken oluşan bilgiler

- **Üyelik bilgileri:** 6 haneli üye kodunuz, davet kodunuz, kimin davetiyle katıldığınız, üyelik tarihiniz ve seviyeniz.
- **Sadakat hareketleri:** kazandığınız ve kullandığınız yapraklar ve ücretsiz kahveler, kasadaki QR kodu okuttuğunuz zaman ve bu işlemlere ait kayıtlar.
- **Kuponlar:** Günün Çarkı'nı çevirdiğiniz zaman, kazandığınız kupon, geçerlilik süresi ve kullanım durumu.
- **Oyun verileri:** oyun skorlarınız ve skorların kaydedildiği zaman.
- **Hediye kahveler:** gönderdiğiniz ve aldığınız hediyeler, karşı tarafın üye kodu ve adı.
- **Cihaz ve bildirim bilgileri:** push bildirim jetonu (bildirimleri cihazınıza iletmek için), cihaz platformu (iOS/Android) ve Uygulama sürümü.
- **Güvenlik kayıtları:** Altyapı sağlayıcılarımızın sunucuları, hizmetin güvenliği için oturum açma zamanı ve IP adresi gibi teknik kayıtları tutar.

### 3.3 Toplamadığımız bilgiler

Konum, rehber, fotoğraf galerisi, mikrofon, sağlık verisi, kimlik numarası, banka veya kart bilgisi toplamıyoruz. Uygulama içinde satın alma veya ödeme yoktur. Reklam kimliğinize (IDFA/AAID) erişmiyoruz ve sizi başka şirketlerin uygulamaları veya web siteleri arasında takip etmiyoruz.

## 4. Verilerinizi neden kullanıyoruz

- **Hesabınızı oluşturmak ve oturumunuzu yönetmek.**
- **Huzur Kartı'nı yürütmek:** yaprak eklemek, ücretsiz kahve tanımlamak, seviyenizi hesaplamak, kuponları ve hediyeleri yönetmek. Kafe personeli, kasada size hizmet verirken yönetim panelinde adınızı, üye kodunuzu ve sadakat bilgilerinizi görür.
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

Verilerinizi KVKK'nın 5. maddesindeki şu hukuki sebeplere dayanarak işleriz: üyelik sözleşmesinin kurulması ve ifası (hesap, sadakat programı, oyunlar, hediyeler, işlemsel bildirimler); hukuki yükümlülüklerimiz; bir hakkın tesisi, kullanılması veya korunması; temel hak ve özgürlüklerinize zarar vermemek kaydıyla meşru menfaatimiz (güvenlik, hile önleme, hizmetin iyileştirilmesi). Pazarlama amaçlı işleme ve ticari elektronik ileti gönderimi ise **yalnızca açık rızanıza / onayınıza** dayanır. Ayrıntılı eşleştirme [KVKK Aydınlatma Metni](/kvkk-aydinlatma-metni/)'nde yer alır.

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

Hizmet sağlayıcılarımızın sunucuları Türkiye dışında (ağırlıklı olarak Avrupa Birliği ve Amerika Birleşik Devletleri) bulunabilir. Bu aktarımları KVKK'nın 9. maddesine uygun olarak, Kişisel Verileri Koruma Kurulu'nun ilan ettiği **standart sözleşmeler** gibi uygun güvencelere dayanarak yaparız. Ayrıntılar [KVKK Aydınlatma Metni](/kvkk-aydinlatma-metni/)'ndedir.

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

Verileriniz aktarım sırasında TLS ile şifrelenir. Veritabanında satır düzeyinde erişim kuralları uygulanır: her kullanıcı yalnızca kendi verisine erişebilir. Şifreler özetlenerek saklanır. Yönetim paneline yalnızca yetkili kafe personeli, kişisel hesaplarıyla ve görevleri için gerekli ölçüde erişir. Hiçbir sistem kusursuz değildir; bir veri ihlali olursa KVKK'ya uygun olarak Kurul'a ve etkilenen kullanıcılara bildirimde bulunuruz.

## 10. Çocuklar

Uygulama 13 yaşından küçük çocuklara yönelik değildir ve bilerek 13 yaş altı çocukların verilerini toplamayız. 18 yaşından küçükseniz Uygulamayı anne, baba veya vasinizin izniyle kullanmalısınız. 13 yaşından küçük bir çocuğun hesap açtığını fark ederseniz bize {{company.email}} adresinden bildirin; hesabı ve verileri sileriz.

## 11. Bildirimler ve pazarlama izni

İşlemsel bildirimler hizmetin bir parçasıdır. Kampanya ve tanıtım iletileri ise yalnızca onayınızla gönderilir. Tüm bildirim tercihlerinizi **Profil → Bildirimler** bölümünden yönetebilir, push bildirimlerini cihaz ayarlarından tamamen kapatabilirsiniz.

## 12. Haklarınız

KVKK'nın 11. maddesi uyarınca; verilerinizin işlenip işlenmediğini öğrenme, bilgi ve kopya isteme, düzeltme, silme, itiraz etme ve zararın giderilmesini talep etme haklarına sahipsiniz. Bilgilerinizin çoğunu Uygulamada **Profil** bölümünden kendiniz görüntüleyip düzeltebilirsiniz. Diğer talepleriniz için {{company.email}} adresine yazabilirsiniz; en geç **30 gün** içinde ücretsiz yanıt veririz. Başvuru yolları [KVKK Aydınlatma Metni](/kvkk-aydinlatma-metni/)'nde anlatılmıştır.

## 13. Hesabınızı ve verilerinizi silme

- **Uygulamada:** **Profil → Hesap → Hesabımı sil** adımlarını izleyip onaylayın. Hesabınız ve verileriniz hemen silinir.
- **E-postayla:** Uygulamaya erişemiyorsanız, hesabınıza kayıtlı e-posta adresinden {{company.email}} adresine "Hesap silme talebi" konulu bir e-posta gönderin. Talebinizi en geç 30 gün içinde sonuçlandırırız.

Hangi verilerin silindiği ve hangilerinin ne kadar saklandığı [Hesap Silme](/hesap-silme/) sayfasında ayrıntılı olarak anlatılmıştır.

## 14. Web sitesi ve çerezler

Bu web sitesi çerez kullanmaz, ziyaretçi analitiği veya reklam izleyicisi içermez ve yazı tiplerini kendi sunucusundan yükler. Barındırma sağlayıcımız Cloudflare, güvenlik ve hizmetin işletilmesi için sunucu kayıtları (IP adresi, tarayıcı bilgisi, istek zamanı) tutar. Ayrıntılar: [Çerez Politikası](/cerez-politikasi/).

## 15. Değişiklikler

Bu politikayı güncelleyebiliriz. Güncel metin her zaman {{siteUrl}}/gizlilik-politikasi/ adresinde ve Uygulamada yayımlanır; sürüm numarası ve "Son güncelleme" tarihi değişir. Önemli değişiklikleri Uygulama içinde veya e-posta ile önceden duyururuz.

## 16. İletişim

Gizlilikle ilgili her türlü soru için: **{{company.email}}** · {{company.phone}} · {{company.address}}
$md$, '1.0', 10)
on conflict (slug) do update set body_md = excluded.body_md;

insert into public.legal_documents (slug, title, body_md, version, sort) values
  ('kvkk-aydinlatma-metni', 'KVKK Aydınlatma Metni', $md$Bu metin, 6698 sayılı Kişisel Verilerin Korunması Kanunu'nun ("Kanun") 10. maddesi ve Aydınlatma Yükümlülüğünün Yerine Getirilmesinde Uyulacak Usul ve Esaslar Hakkında Tebliğ uyarınca; {{app.name}} mobil uygulamasının ("Uygulama") ve {{siteUrl}} web sitesinin kullanıcılarını, kişisel verilerinin işlenmesi hakkında bilgilendirmek amacıyla hazırlanmıştır.

## 1. Veri sorumlusu

- **Veri sorumlusu:** {{company.legalName}} ("Serenity Cafe")
- **Adres:** {{company.address}}
- **Vergi dairesi / numarası:** {{company.taxOffice}} / {{company.taxNumber}}
- **E-posta:** {{company.email}}
- **Telefon:** {{company.phone}}

## 2. İşlenen kişisel veri kategorileri

- **Kimlik:** ad, soyad; isteğe bağlı olarak doğum tarihi.
- **İletişim:** e-posta adresi; isteğe bağlı olarak telefon numarası.
- **Müşteri işlem:** 6 haneli üye kodu, davet kodu ve davet ilişkisi, üyelik tarihi ve seviyesi, yaprak ve ücretsiz kahve hareketleri, kasadaki QR kodun okutulma zamanları ve işlem kayıtları, Günün Çarkı kuponları ve kullanım durumları, oyun skorları, gönderilen ve alınan hediye kahveler ile hediye notları, favori ürünler.
- **Talep / şikâyet yönetimi:** Uygulamadaki "Görüş & öneri" bölümünden veya e-postayla iletilen mesajlar ve yanıtları.
- **İşlem güvenliği:** şifre özeti (şifrenin kendisi saklanmaz), Apple veya Google hesap kimliği, oturum bilgileri, push bildirim jetonu, cihaz platformu, Uygulama sürümü, sunucu güvenlik kayıtları (IP adresi, istek zamanı).
- **Pazarlama:** ticari elektronik ileti onayı, onay ve ret zamanları, bildirim tercihleri ve (açık rızanız varsa) kampanya kişiselleştirmesinde kullanılan tercihler.

Konum, rehber, fotoğraf, biyometrik veri ve Kanun'un 6. maddesindeki özel nitelikli kişisel veriler işlenmez. Kamera yalnızca QR kod okutmak için kullanılır; görüntü kaydedilmez ve aktarılmaz.

## 3. İşleme amaçları ve hukuki sebepler

Kişisel verileriniz aşağıdaki amaçlarla ve karşılarında belirtilen Kanun'un 5. maddesindeki hukuki sebeplere dayanılarak işlenir:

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

Bu aktarımlar, 7499 sayılı Kanun ile değişik Kanun'un 9. maddesi uyarınca; aktarılan ülke hakkında Kurul'un yeterlilik kararı bulunmaması nedeniyle, **Kurul'ca ilan edilen standart sözleşmelerin** imzalanması ve imzadan itibaren beş iş günü içinde Kurum'a bildirilmesi suretiyle, Kanun'un 5. maddesindeki işleme şartlarından birine dayanılarak ve Kanun'un 9. maddesinde öngörülen uygun güvenceler sağlanarak yapılır.

## 6. Saklama süreleri

Verileriniz, işlenme amacının gerektirdiği süre ve ilgili mevzuattaki süreler boyunca saklanır: hesap ve sadakat verileri hesabınız açık olduğu sürece; hareketsiz hesaplar 3 yıl sonunda, 30 gün önceden bildirim yapılarak; talep ve şikâyet kayıtları sonuçlandırılmalarından itibaren en fazla 2 yıl; ticari elektronik ileti onay kayıtları onayın geçerliliğinin sona ermesinden itibaren 3 yıl; güvenlik kayıtları en fazla 1 yıl. Süre sonunda veriler, Kişisel Verilerin Silinmesi, Yok Edilmesi veya Anonim Hale Getirilmesi Hakkında Yönetmelik'e uygun olarak silinir, yok edilir veya anonim hale getirilir. Ayrıntılar: [Gizlilik Politikası](/gizlilik-politikasi/) ve [Hesap Silme](/hesap-silme/).

## 7. Kanun'un 11. maddesi kapsamındaki haklarınız

Veri sorumlusuna başvurarak:

- a) kişisel verilerinizin işlenip işlenmediğini öğrenme,
- b) işlenmişse buna ilişkin bilgi talep etme,
- c) işlenme amacını ve amacına uygun kullanılıp kullanılmadığını öğrenme,
- ç) yurt içinde veya yurt dışında aktarıldığı üçüncü kişileri bilme,
- d) eksik veya yanlış işlenmişse düzeltilmesini isteme,
- e) Kanun'un 7. maddesindeki şartlar çerçevesinde silinmesini veya yok edilmesini isteme,
- f) (d) ve (e) bentleri uyarınca yapılan işlemlerin, verilerin aktarıldığı üçüncü kişilere bildirilmesini isteme,
- g) işlenen verilerin münhasıran otomatik sistemler vasıtasıyla analiz edilmesi suretiyle aleyhinize bir sonucun ortaya çıkmasına itiraz etme,
- ğ) kanuna aykırı işleme sebebiyle zarara uğramanız halinde zararın giderilmesini talep etme

haklarına sahipsiniz.

## 8. Başvuru yolu

Veri Sorumlusuna Başvuru Usul ve Esasları Hakkında Tebliğ uyarınca başvurunuzu Türkçe olarak:

- ıslak imzalı bir dilekçeyle şahsen veya noter aracılığıyla **{{company.address}}** adresine,
- daha önce bize bildirdiğiniz ve sistemimizde kayıtlı olan (Uygulama hesabınıza ait) e-posta adresinizden **{{company.email}}** adresine

iletebilirsiniz.

Başvurunuzda; adınız, soyadınız, yazılı başvurularda imzanız, Türkiye Cumhuriyeti vatandaşları için T.C. kimlik numaranız (yabancılar için uyruk ile pasaport veya kimlik numaranız), tebligata esas yerleşim yeri veya iş yeri adresiniz, varsa bildirime esas e-posta adresiniz, telefon numaranız ve talep konunuz bulunmalıdır. Kimliğinizi doğrulamak için hesabınıza kayıtlı e-posta adresine doğrulama iletisi gönderebiliriz.

Başvurunuz, talebin niteliğine göre **en kısa sürede ve en geç 30 gün içinde ücretsiz** olarak sonuçlandırılır. İşlemin ayrıca bir maliyet gerektirmesi halinde, Kurul'ca belirlenen tarifedeki ücret alınabilir. Başvurunuzun reddedilmesi, verilen cevabı yetersiz bulmanız veya süresinde cevap verilmemesi hallerinde; cevabı öğrendiğiniz tarihten itibaren 30 gün ve her halde başvuru tarihinden itibaren 60 gün içinde **Kişisel Verileri Koruma Kurulu'na** şikâyette bulunabilirsiniz (Kanun md. 14).
$md$, '1.0', 20)
on conflict (slug) do update set body_md = excluded.body_md;

insert into public.legal_documents (slug, title, body_md, version, sort) values
  ('acik-riza-metni', 'Açık Rıza ve Ticari Elektronik İleti Metni', $md$Bu metin; {{app.name}} uygulamasında **isteğe bağlı** olarak verebileceğiniz pazarlama iznini açıklar. İzin vermeseniz de üye olabilir, yaprak toplayabilir, ücretsiz kahve kazanabilir ve Uygulamanın tüm özelliklerini kullanabilirsiniz. İzin kutusu önceden işaretli gelmez; yalnızca siz işaretlerseniz izin vermiş olursunuz.

İzin; 6563 sayılı Elektronik Ticaretin Düzenlenmesi Hakkında Kanun ile Ticari İletişim ve Ticari Elektronik İletiler Hakkında Yönetmelik kapsamındaki **ticari elektronik ileti onayını** ve 6698 sayılı Kişisel Verilerin Korunması Kanunu ("KVKK") kapsamındaki **açık rızanızı** birlikte içerir. Kişisel verilerinizin işlenmesine ilişkin genel bilgilendirme [KVKK Aydınlatma Metni](/kvkk-aydinlatma-metni/)'nde yer alır.

## 1. İletiyi gönderen

- **Hizmet sağlayıcı:** {{company.legalName}} ("Serenity Cafe")
- **Vergi dairesi / numarası:** {{company.taxOffice}} / {{company.taxNumber}}
- **Adres:** {{company.address}}
- **E-posta:** {{company.email}}
- **Telefon:** {{company.phone}}

## 2. Onay verdiğinizde ne gönderiyoruz

Onay vermeniz halinde Serenity Cafe'nin; yeni ürünler, kampanyalar, indirimler, etkinlikler (ör. Kitap & Kahve akşamları), Serenity Journal yazıları, doğum günü ve üyelik seviyesi sürprizleri gibi **tanıtım ve kampanya içerikli** iletileri size gönderilir.

**Kanallar:** e-posta ve Uygulama anlık bildirimi (push). SMS veya sesli arama ile ticari ileti gönderilmez; bu kanallar ileride kullanılmak istenirse sizden ayrıca onay alınır.

İletilerde gönderenin kimliği ve iletişim bilgileri ile **ücretsiz ret yolu** her zaman yer alır. İletileri makul sıklıkta göndeririz.

## 3. Açık rızanızla işlenen veriler ve amaç

Onay vermeniz halinde aşağıdaki verileriniz, size yukarıdaki iletileri göndermek ve **ilginizi çekebilecek kampanyaları seçmek** (ör. sık tercih ettiğiniz içecek türüne veya favori ürünlerinize uygun bir kampanyayı öne çıkarmak) amacıyla işlenir:

- ad, soyad, e-posta adresi, push bildirim jetonu;
- sadakat hareketleriniz (yaprak ve ücretsiz kahve geçmişi, ziyaret zamanları), favori ürünleriniz, üyelik seviyeniz, doğum tarihiniz (paylaştıysanız);
- onay, ret ve tercih değişikliklerinizin zamanları.

Bu işlem KVKK'nın 5/1. maddesi uyarınca açık rızanıza dayanır. Veriler, hizmet sağlayıcılarımız Supabase Inc. (veritabanı) ve 650 Industries, Inc. (Expo), Apple Inc. ve Google LLC (bildirim iletimi) sunucularında, [KVKK Aydınlatma Metni](/kvkk-aydinlatma-metni/)'nde açıklanan güvencelerle yurt dışında işlenir. Pazarlama verileriniz reklam ağlarıyla paylaşılmaz ve satılmaz.

## 4. İleti Yönetim Sistemi (İYS)

Mevzuat gereği, verdiğiniz e-posta onayı ve ret talepleriniz **İleti Yönetim Sistemi'ne (İYS)** kaydedilir. İYS'ye kayıtlı olmayan onaylarla e-posta yoluyla ticari ileti gönderilmez. Onaylarınızı İYS üzerinden de ([iys.org.tr](https://iys.org.tr), e-Devlet veya İYS mobil uygulaması) görebilir ve yönetebilirsiniz.

## 5. Onayı geri alma (ret)

Onayınızı **dilediğiniz zaman, hiçbir gerekçe göstermeden ve ücretsiz** geri alabilirsiniz:

- Uygulamada **Profil → Bildirimler** bölümündeki kampanya ve pazarlama seçeneklerini kapatarak,
- e-postalarımızdaki **"abonelikten çık"** bağlantısıyla,
- İYS üzerinden,
- {{company.email}} adresine yazarak.

Ret talebiniz en geç **3 iş günü** içinde işleme alınır. Onayın geri alınması, geri alma tarihine kadar yapılan işlemlerin hukuka uygunluğunu etkilemez. Ret sonrasında yalnızca hizmetin işleyişi için gerekli **işlemsel bildirimleri** (ör. yaprak kazandınız, hediye aldınız, kuponunuzun süresi doluyor, hesap güvenliği) almaya devam edersiniz; bunlar ticari elektronik ileti değildir. Push bildirimlerinin tamamını cihaz ayarlarından kapatabilirsiniz.

## 6. Kayıtların saklanması

Onay ve ret kayıtlarınız, mevzuat gereği onayın geçerliliğinin sona erdiği tarihten itibaren **3 yıl** saklanır. Bu süre dolduktan sonra veya hesabınızı sildiğinizde, kanuni saklama süresi dışındaki pazarlama verileri silinir.

## 7. 18 yaşından küçükler

18 yaşından küçükseniz pazarlama iznini yalnızca anne, baba veya vasinizin onayıyla verebilirsiniz.

## 8. Onay beyanı

Uygulamadaki izin kutusunu işaretleyerek: bu metni okuduğumu ve anladığımı; {{company.legalName}} tarafından yukarıda belirtilen kanallardan tarafıma ticari elektronik ileti gönderilmesine onay verdiğimi ve kişisel verilerimin bu metinde açıklanan pazarlama ve kampanya kişiselleştirme amaçlarıyla işlenmesine ve bu amaçla yurt dışındaki hizmet sağlayıcılarına aktarılmasına özgür irademle açık rıza gösterdiğimi; onayımı her zaman geri alabileceğimi kabul ve beyan ederim.
$md$, '1.0', 30)
on conflict (slug) do update set body_md = excluded.body_md;

insert into public.legal_documents (slug, title, body_md, version, sort) values
  ('cerez-politikasi', 'Çerez Politikası', $md$Bu politika; {{siteUrl}} web sitesinin ("Site") ve {{app.name}} mobil uygulamasının ("Uygulama") çerez ve benzeri teknolojileri nasıl kullandığını açıklar. Site ve Uygulama {{company.legalName}} tarafından işletilir.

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

Sorularınız için: {{company.email}}. Kişisel verilerinizle ilgili ayrıntılar: [Gizlilik Politikası](/gizlilik-politikasi/) ve [KVKK Aydınlatma Metni](/kvkk-aydinlatma-metni/).
$md$, '1.0', 40)
on conflict (slug) do update set body_md = excluded.body_md;

insert into public.legal_documents (slug, title, body_md, version, sort) values
  ('topluluk-kurallari', 'Topluluk Kuralları', $md$Serenity Cafe'nin sakin, saygılı ve adil bir yer olmasını istiyoruz. Bu kurallar {{app.name}} uygulamasındaki herkes için geçerlidir ve [Kullanım Koşulları](/kullanim-kosullari/)'nın parçasıdır.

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

- Hesabınızda gerçek adınızı kullanın. Başka bir kişiyi, bir ünlüyü, Serenity Cafe'yi veya çalışanlarını taklit etmek yasaktır.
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

Suç teşkil edebilecek durumları yetkili makamlara bildirebiliriz. Kararlarımızı mümkün olduğunda gerekçesiyle size iletiriz; itirazınızı {{company.email}} adresine yazabilirsiniz, itirazlar bir çalışanımız tarafından incelenir.

## 7. Nasıl bildirirsiniz

Kurallara aykırı bir ad, not, davranış veya hile fark ederseniz:

- Uygulamada **Profil → Görüş & öneri** bölümünden bize yazın, ya da
- **{{company.email}}** adresine e-posta gönderin.

Lütfen ilgili kişinin liderlik tablosunda görünen adını, oyunu veya tarihi ve kısa bir açıklama ekleyin. Bildirimleri gizli tutarız ve makul sürede, genellikle 7 gün içinde inceleriz. Acil bir güvenlik durumu varsa lütfen önce yetkili makamlara başvurun.

## 8. Değişiklikler

Bu kuralları gerektiğinde güncelleriz. Güncel metin her zaman {{siteUrl}}/topluluk-kurallari/ adresinde ve Uygulamada yer alır.
$md$, '1.0', 50)
on conflict (slug) do update set body_md = excluded.body_md;

insert into public.legal_documents (slug, title, body_md, version, sort) values
  ('hesap-silme', 'Hesap Silme', $md$Bu sayfa, **{{app.name}}** mobil uygulamasındaki (iOS ve Android) hesabınızı ve hesabınıza bağlı kişisel verilerinizi nasıl silebileceğinizi açıklar. Uygulamanın geliştiricisi ve veri sorumlusu **{{company.legalName}}**'dır.

Hesabınızı iki yoldan silebilirsiniz: **Uygulama içinden hemen** veya **e-postayla talep ederek.** Uygulamayı yeniden indirmeniz gerekmez.

## 1. Uygulama içinden silme (hemen)

1. {{app.name}} uygulamasını açın ve hesabınıza giriş yapın.
2. Alt menüden **Profil** sekmesine dokunun.
3. **Hesap** bölümüne girin.
4. **Hesabımı sil** seçeneğine dokunun.
5. Ekranda silinecek veriler ve kaybedeceğiniz ödüller gösterilir. Okuyup **onaylayın**. Güvenliğiniz için şifrenizi veya Apple/Google girişinizi yeniden doğrulamanız istenebilir.

Onayladığınız anda hesabınız kapatılır, oturumunuz sonlanır ve aşağıda "Silinen veriler" başlığında sayılan veriler silinir.

Apple ile giriş yaptıysanız, hesabınızı sildiğimizde Apple ile Giriş Yap bağlantınız da iptal edilir. Dilerseniz iPhone'da **Ayarlar → [adınız] → Apple ile Giriş Yap** bölümünden de kontrol edebilirsiniz. Google ile giriş yaptıysanız bağlantıyı Google Hesabınızın **Güvenlik → Üçüncü taraf uygulamalar** bölümünden kaldırabilirsiniz.

## 2. E-postayla silme talebi

Uygulamaya erişemiyorsanız (ör. telefonunuzu değiştirdiyseniz veya Uygulamayı kaldırdıysanız):

1. Hesabınıza **kayıtlı e-posta adresinizden** [{{company.email}}](mailto:{{company.email}}?subject=Hesap%20silme%20talebi) adresine **"Hesap silme talebi"** konulu bir e-posta gönderin.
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

Hesabınızı korumak ama bazı verileri silmek isterseniz: telefon numaranızı ve doğum tarihinizi **Profil** bölümünden kaldırabilir, pazarlama iznini ve bildirimleri **Profil → Bildirimler** bölümünden kapatabilirsiniz. Diğer verilerin silinmesi için {{company.email}} adresine yazabilirsiniz.

## 7. İletişim

- **Uygulama:** {{app.name}} (iOS ve Android)
- **Geliştirici / veri sorumlusu:** {{company.legalName}}
- **Adres:** {{company.address}}
- **E-posta:** {{company.email}}
- **Telefon:** {{company.phone}}

Kişisel verilerinize ilişkin diğer haklarınız için [KVKK Aydınlatma Metni](/kvkk-aydinlatma-metni/) ve [Gizlilik Politikası](/gizlilik-politikasi/) sayfalarına bakabilirsiniz.
$md$, '1.0', 60)
on conflict (slug) do update set body_md = excluded.body_md;
