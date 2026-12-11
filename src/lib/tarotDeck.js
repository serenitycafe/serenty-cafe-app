/**
 * Tarot destesi: kart görselleri + "Günün Kartı" içerikleri.
 *
 * Görseller: Rider–Waite–Smith destesi (1909, çizer Pamela Colman Smith; telif süresi dolmuş, kamu malı).
 * Kaynak: Wikimedia Commons "RWS Tarot NN <Ad>.jpg". 420 px WebP olarak assets/tarot/ altında; uygulamayla
 * birlikte gelir (ağ gerekmez, ilk açılışta da anında görünür).
 *
 * Günlük içerik: her kart için kısa aşk / iş / öneri satırı ve günün olumlaması. Yapay zekâ çağırmaz,
 * hak harcamaz: "Günün Kartı" her gün ücretsiz ve anında açılır.
 */

export const TAROT_IMAGES = {
  fool: require('../../assets/tarot/fool.webp'),
  magician: require('../../assets/tarot/magician.webp'),
  'high-priestess': require('../../assets/tarot/high-priestess.webp'),
  empress: require('../../assets/tarot/empress.webp'),
  emperor: require('../../assets/tarot/emperor.webp'),
  hierophant: require('../../assets/tarot/hierophant.webp'),
  lovers: require('../../assets/tarot/lovers.webp'),
  chariot: require('../../assets/tarot/chariot.webp'),
  strength: require('../../assets/tarot/strength.webp'),
  hermit: require('../../assets/tarot/hermit.webp'),
  'wheel-of-fortune': require('../../assets/tarot/wheel-of-fortune.webp'),
  justice: require('../../assets/tarot/justice.webp'),
  'hanged-man': require('../../assets/tarot/hanged-man.webp'),
  death: require('../../assets/tarot/death.webp'),
  temperance: require('../../assets/tarot/temperance.webp'),
  devil: require('../../assets/tarot/devil.webp'),
  tower: require('../../assets/tarot/tower.webp'),
  star: require('../../assets/tarot/star.webp'),
  moon: require('../../assets/tarot/moon.webp'),
  sun: require('../../assets/tarot/sun.webp'),
  judgement: require('../../assets/tarot/judgement.webp'),
  world: require('../../assets/tarot/world.webp'),
};

/** Kart görsel oranı (RWS taramaları ≈ 0.58) */
export const TAROT_RATIO = 1.72;

export const tarotImage = (key) => TAROT_IMAGES[key] || null;

// Günün Kartı içerikleri: love (aşk), work (iş & para), advice (günün tavsiyesi), affirmation (olumlama)
export const DAILY_TEXT = {
  fool: {
    love: 'Kalbin bugün hafif; plansız bir sohbet, beklemediğin bir kapıyı aralayabilir.',
    work: 'Yeni bir fikri denemek için mükemmeli bekleme; küçük bir ilk adım yeter.',
    advice: 'Bugün “ya olmazsa” yerine “ya olursa” diye sor.',
    affirmation: 'Yeni başlangıçlara açığım; yol yürüdükçe belirir.',
  },
  magician: {
    love: 'Ne istediğini net söylediğinde karşındaki seni daha iyi duyar.',
    work: 'Elindeki her şey yeterli; dağınık işleri tek bir hedefte topla.',
    advice: 'Niyetini bir cümleyle yaz, gün içinde ona bir kez dön.',
    affirmation: 'İstediğim hayatı kurmak için gereken her şey bende.',
  },
  'high-priestess': {
    love: 'Söylenmeyenleri hissediyorsun; acele etme, sezgin doğru yerde.',
    work: 'Bugün bilgi topla, karar vermek için bir gün daha bekleyebilirsin.',
    advice: 'Kendine on dakikalık sessizlik ayır; cevap oradan gelecek.',
    affirmation: 'İç sesime güveniyorum; o beni hiç yanıltmadı.',
  },
  empress: {
    love: 'Şefkat gösterdiğin kadar şefkat görmeye de izin ver.',
    work: 'Emek verdiğin bir iş meyve vermeye başlıyor; sabrın karşılığını alıyorsun.',
    advice: 'Kendini şımart: sevdiğin bir kahve, güzel bir müzik, biraz güneş.',
    affirmation: 'Bolluk ve güzellik hayatıma kolayca akıyor.',
  },
  emperor: {
    love: 'Sınırlarını nazikçe ama net çiz; sevgi güvenle büyür.',
    work: 'Bugün düzen kurma günü: liste yap, takvimini sahiplen.',
    advice: 'Erteleyip durduğun tek bir kararı bugün ver.',
    affirmation: 'Hayatımın yönetimi bende; kararlarıma güveniyorum.',
  },
  hierophant: {
    love: 'Değerleri ortak olan biriyle bağın derinleşiyor.',
    work: 'Deneyimli birinden fikir almak bugün yolunu kısaltır.',
    advice: 'Sana iyi gelen küçük bir ritüeli bugün yeniden başlat.',
    affirmation: 'Öğrenmeye açığım; her gün biraz daha bilgeleşiyorum.',
  },
  lovers: {
    love: 'Kalbinle aklın aynı şeyi söylüyor; uyumun tadını çıkar.',
    work: 'İki seçenek arasındaysan, seni daha çok heyecanlandıranı seç.',
    advice: 'Bugün birine onu ne kadar değerli bulduğunu söyle.',
    affirmation: 'Sevgiyi vermeye de almaya da hazırım.',
  },
  chariot: {
    love: 'Ne istediğini biliyorsun; kararlı ol, kararsızlar seni yorar.',
    work: 'Rüzgâr arkanda; hedefe kilitlen ve ilerle.',
    advice: 'Dikkatini dağıtan bir şeyi bugün kapat ve odaklan.',
    affirmation: 'Hedefime emin adımlarla ilerliyorum.',
  },
  strength: {
    love: 'Yumuşaklık zayıflık değil; sakinliğin karşındakini de yumuşatır.',
    work: 'Zor bir konuşmayı gülümseyerek yönetecek güç sende.',
    advice: 'Kendine bugün nazik davran; iç sesin de sana yumuşak konuşsun.',
    affirmation: 'Gücüm sakinliğimden ve şefkatimden geliyor.',
  },
  hermit: {
    love: 'Biraz kendine dönmek bağını zayıflatmaz, tazeler.',
    work: 'Gürültüden uzaklaş; en iyi fikrin sessizlikte gelecek.',
    advice: 'Bugün telefonsuz bir yürüyüş ya da yalnız bir kahve molası ver.',
    affirmation: 'Kendimle baş başa kalmak bana iyi geliyor.',
  },
  'wheel-of-fortune': {
    love: 'Beklenmedik bir mesaj ya da karşılaşma gündemine girebilir.',
    work: 'Şans kapını çalıyor; hazırlıklı ol ve fırsatı kaçırma.',
    advice: 'Değişime direnme; çark senin lehine dönüyor.',
    affirmation: 'Hayatın akışına güveniyorum; iyi şeyler yolda.',
  },
  justice: {
    love: 'Dengeli bir ilişki için iki tarafın da sesi duyulmalı; kendi sesini de unutma.',
    work: 'Hakkını aramak için doğru gün; rakamlar ve gerçekler senden yana.',
    advice: 'Bugün verdiğin her sözü küçük de olsa tut.',
    affirmation: 'Hak ettiğim her şey bana adil şekilde geliyor.',
  },
  'hanged-man': {
    love: 'Bir duruma başka açıdan bakınca kızgınlığın yumuşayacak.',
    work: 'Beklemek kaybetmek değil; zamanlama bu kez senin dostun.',
    advice: 'Bugün kontrol etmeye çalıştığın bir şeyi akışa bırak.',
    affirmation: 'Teslim olduğumda en doğru yol kendini gösteriyor.',
  },
  death: {
    love: 'Bir sayfa kapanırken yenisi için yer açılıyor; eskiye takılma.',
    work: 'Sana artık hizmet etmeyen bir alışkanlığı bırakma zamanı.',
    advice: 'Dolabından, telefonundan ya da zihninden bir şeyi bugün temizle.',
    affirmation: 'Bitişler bana yeni başlangıçlar getiriyor.',
  },
  temperance: {
    love: 'Orta yolu bulduğunda ilişkine huzur geliyor.',
    work: 'Acele etme; dengeli ilerleyen iş kalıcı olur.',
    advice: 'Bugün bol su iç, nefesini yavaşlat, ritmini bul.',
    affirmation: 'Hayatımın her alanında dengeyi buluyorum.',
  },
  devil: {
    love: 'Seni yoran bir bağımlılık varsa fark et; farkındalık ilk özgürlük.',
    work: 'Gereksiz harcamalara ve “bir tane daha”lara dikkat.',
    advice: 'Bugün seni tutsak eden küçük bir alışkanlığa “hayır” de.',
    affirmation: 'Beni kısıtlayan her şeyden özgürleşiyorum.',
  },
  tower: {
    love: 'Ani bir açıklık sarsabilir ama içini rahatlatacak.',
    work: 'Planlar değişebilir; esnek kal, yenisi daha sağlam olacak.',
    advice: 'Bugün beklenmedik olana gülümse; yıkılan, yer açıyor.',
    affirmation: 'Değişimden korkmuyorum; her sarsıntı beni güçlendiriyor.',
  },
  star: {
    love: 'Umut dolu bir enerji var; kalbini iyileşmeye aç.',
    work: 'Hayalindeki projeye ilham geliyor; bir not al.',
    advice: 'Bu akşam gökyüzüne bak ve bir dilek tut.',
    affirmation: 'Evren beni destekliyor; umudum her gün büyüyor.',
  },
  moon: {
    love: 'Her şey göründüğü gibi olmayabilir; yorum yapmadan önce sor.',
    work: 'Belirsizlikte sezgilerine güven ama belgeleri iki kez kontrol et.',
    advice: 'Rüyalarına dikkat et; uyanınca hatırladığını yaz.',
    affirmation: 'Belirsizlikte bile yolumu sezgimle buluyorum.',
  },
  sun: {
    love: 'Sıcak, neşeli ve görünür bir gün; sevgini çekinmeden göster.',
    work: 'Başarın fark ediliyor; emeğini sahiplen.',
    advice: 'Bugün kendini kutlamak için küçük bir sebep bul.',
    affirmation: 'Işığım parlıyor; neşem çevreme de yayılıyor.',
  },
  judgement: {
    love: 'Geçmişten gelen bir konu kapanıyor; kendini affetmeye hazırsın.',
    work: 'İçindeki çağrıyı duy; erteleyip durduğun hedefe dön.',
    advice: 'Bugün kendine “ben neyi gerçekten istiyorum?” diye sor.',
    affirmation: 'Geçmişimi kucaklıyor, yeni benliğime uyanıyorum.',
  },
  world: {
    love: 'Bir döngü tamamlanıyor; içinde huzurlu bir bütünlük var.',
    work: 'Emeklerinin sonucunu topluyorsun; tebrikler, hak ettin.',
    advice: 'Bugün tamamladığın şeyleri listele ve kendinle gurur duy.',
    affirmation: 'Tamamım, yeterliyim ve hayat bana gülümsüyor.',
  },
};
