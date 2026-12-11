/**
 * Tarot destesi: kart görselleri + "Günün Kartı" içerikleri.
 *
 * Görseller: Rider–Waite–Smith destesi (1909, çizer Pamela Colman Smith; telif süresi dolmuş, kamu malı).
 * Kaynak: Wikimedia Commons "RWS Tarot NN <Ad>.jpg". 420 px WebP olarak assets/tarot/ altında; uygulamayla
 * birlikte gelir (ağ gerekmez, ilk açılışta da anında görünür).
 *
 * Günlük içerik: her kart için kısa aşk / iş / öneri satırı ve günün olumlaması. Yapay zekâ çağırmaz,
 * hak harcamaz: "Günün Kartı" her gün ücretsiz ve anında açılır. İngilizce metinler DAILY_TEXT_EN'de (etkin dile göre).
 */
import { isEN } from '../i18n';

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
const DAILY_TEXT_TR = {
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

const DAILY_TEXT_EN = {
  fool: {
    love: 'Your heart feels light today; an unplanned chat could open a door you never expected.',
    work: 'Don’t wait for perfect to try a new idea; one small first step is enough.',
    advice: 'Today, ask “what if it works?” instead of “what if it doesn’t?”',
    affirmation: 'I am open to new beginnings; the path appears as I walk it.',
  },
  magician: {
    love: 'When you say clearly what you want, the other person hears you better.',
    work: 'Everything you have is enough; gather your scattered tasks around a single goal.',
    advice: 'Write your intention in one sentence and come back to it once during the day.',
    affirmation: 'I already have everything I need to build the life I want.',
  },
  'high-priestess': {
    love: 'You sense what’s left unsaid; don’t rush, your intuition is in the right place.',
    work: 'Gather information today; the decision can wait another day.',
    advice: 'Give yourself ten minutes of silence; the answer will come from there.',
    affirmation: 'I trust my inner voice; it has never led me astray.',
  },
  empress: {
    love: 'Let yourself receive as much tenderness as you give.',
    work: 'Something you’ve nurtured is starting to bear fruit; your patience is paying off.',
    advice: 'Treat yourself: a favourite coffee, a lovely song, a little sunshine.',
    affirmation: 'Abundance and beauty flow easily into my life.',
  },
  emperor: {
    love: 'Draw your boundaries gently but clearly; love grows where there is trust.',
    work: 'Today is for creating order: make a list and own your calendar.',
    advice: 'Make the one decision you keep putting off, today.',
    affirmation: 'I am in charge of my life; I trust my decisions.',
  },
  hierophant: {
    love: 'Your bond with someone who shares your values is deepening.',
    work: 'Advice from someone experienced will shorten your path today.',
    advice: 'Restart a small ritual that does you good, today.',
    affirmation: 'I am open to learning; I grow a little wiser every day.',
  },
  lovers: {
    love: 'Your heart and mind are saying the same thing; savour the harmony.',
    work: 'Torn between two options? Choose the one that excites you more.',
    advice: 'Tell someone today how much they mean to you.',
    affirmation: 'I am ready to give love and to receive it.',
  },
  chariot: {
    love: 'You know what you want; stay decisive, indecision only wears you down.',
    work: 'The wind is at your back; lock onto your goal and keep moving.',
    advice: 'Switch off one distraction today and focus.',
    affirmation: 'I move towards my goal with confident steps.',
  },
  strength: {
    love: 'Softness isn’t weakness; your calm softens those around you too.',
    work: 'You have the strength to handle a tough conversation with a smile.',
    advice: 'Be kind to yourself today; let your inner voice speak gently too.',
    affirmation: 'My strength comes from my calm and my compassion.',
  },
  hermit: {
    love: 'Turning inwards for a while doesn’t weaken your bond; it refreshes it.',
    work: 'Step away from the noise; your best idea will come in the quiet.',
    advice: 'Take a phone-free walk or a solo coffee break today.',
    affirmation: 'Time alone with myself does me good.',
  },
  'wheel-of-fortune': {
    love: 'An unexpected message or encounter may come your way.',
    work: 'Luck is knocking; be ready and don’t let the chance slip by.',
    advice: 'Don’t resist change; the wheel is turning in your favour.',
    affirmation: 'I trust the flow of life; good things are on their way.',
  },
  justice: {
    love: 'A balanced relationship needs both voices heard; don’t forget your own.',
    work: 'A good day to stand up for what you’re owed; the facts and figures are on your side.',
    advice: 'Keep every promise you make today, however small.',
    affirmation: 'Everything I deserve comes to me fairly.',
  },
  'hanged-man': {
    love: 'Looking at things from another angle will soften your frustration.',
    work: 'Waiting isn’t losing; this time, timing is your friend.',
    advice: 'Let go of something you’ve been trying to control and go with the flow.',
    affirmation: 'When I surrender, the right path reveals itself.',
  },
  death: {
    love: 'As one chapter closes, room opens for a new one; don’t cling to the past.',
    work: 'Time to let go of a habit that no longer serves you.',
    advice: 'Clear out something today: your wardrobe, your phone or your mind.',
    affirmation: 'Endings bring me new beginnings.',
  },
  temperance: {
    love: 'When you find the middle ground, peace settles into your relationship.',
    work: 'Don’t rush; work that moves at a steady pace lasts.',
    advice: 'Drink plenty of water today, slow your breath and find your rhythm.',
    affirmation: 'I find balance in every area of my life.',
  },
  devil: {
    love: 'Notice any attachment that drains you; awareness is the first freedom.',
    work: 'Watch out for needless spending and “just one more”s.',
    advice: 'Say “no” today to a small habit that holds you captive.',
    affirmation: 'I free myself from everything that holds me back.',
  },
  tower: {
    love: 'A sudden honest moment may shake things up, but it will bring relief.',
    work: 'Plans may change; stay flexible, the new ones will be sturdier.',
    advice: 'Smile at the unexpected today; what falls away makes room.',
    affirmation: 'I don’t fear change; every shake-up makes me stronger.',
  },
  star: {
    love: 'There’s a hopeful energy around you; open your heart to healing.',
    work: 'Inspiration is coming for your dream project; jot it down.',
    advice: 'Look up at the sky this evening and make a wish.',
    affirmation: 'The universe supports me; my hope grows every day.',
  },
  moon: {
    love: 'Not everything is as it seems; ask before you assume.',
    work: 'Trust your instincts in uncertain times, but double-check the paperwork.',
    advice: 'Pay attention to your dreams; write down what you remember when you wake.',
    affirmation: 'Even in uncertainty, my intuition shows me the way.',
  },
  sun: {
    love: 'A warm, joyful, radiant day; show your love without holding back.',
    work: 'Your success is being noticed; own your hard work.',
    advice: 'Find a small reason to celebrate yourself today.',
    affirmation: 'My light is shining; my joy spreads to everyone around me.',
  },
  judgement: {
    love: 'An old matter is coming to a close; you’re ready to forgive yourself.',
    work: 'Listen to your inner calling; return to the goal you keep postponing.',
    advice: 'Ask yourself today: “What do I truly want?”',
    affirmation: 'I embrace my past and awaken to my new self.',
  },
  world: {
    love: 'A cycle is completing; there’s a peaceful sense of wholeness within.',
    work: 'You’re reaping the rewards of your efforts; congratulations, you’ve earned it.',
    advice: 'List what you’ve completed today and be proud of yourself.',
    affirmation: 'I am whole, I am enough, and life is smiling at me.',
  },
};

export const DAILY_TEXT = isEN ? DAILY_TEXT_EN : DAILY_TEXT_TR;
