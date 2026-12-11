// =============================================================================
// fal-analyze — Fal yorumu üretir (OpenAI, sunucu tarafı). Koordinat functions/fal-analyze uyarlaması.
// =============================================================================
// POST /functions/v1/fal-analyze   (Authorization: Bearer <kullanıcı JWT>)
//   gövde: { falType: "coffee" | "tarot", cards?: [{ position, name, meaning }], prefs?: { relationship, curiousTopic } }
//   yanıt: 200 { ok: true, reading: { id, fal_type, summary, content, cards, is_free, created_at } }
//          4xx/5xx { ok: false, code, message }
//
// Akış:
//   1) Kullanıcı JWT ile doğrulanır.
//   2) Hak ayrılır: public.fal_reserve (servis rolü) — fal.settings (açık mı, tür açık mı, günlük ücretsiz
//      hak) sunucuda okunur; hak bittiyse fal kredisi (fal_wallets) harcanır. Kullanıcı başına kilitli.
//   3) OpenAI'ye SALT METİN istek atılır — fincan fotoğrafı uygulamada kalır, ASLA gönderilmez.
//      Sistem prompt'u falcı kimliğini (fal.persona.name) ve kurguyu tanımlar; her fala rastgele
//      çeşitlilik çerçevesi eklenir (Koordinat v3 motoru).
//   4) Sonuç public.fal_complete ile kaydedilir; kaydedilemeyen ya da üretilemeyen yorumda hak
//      public.fal_release ile geri verilir (kredi iade).
//
// Sırlar (supabase secrets set …):
//   OPENAI_API_KEY   zorunlu — yoksa 503 { code: "not_configured" } (hak geri verilir)
//   OPENAI_MODEL     isteğe bağlı (varsayılan gpt-4o-mini)
// =============================================================================
import { adminClient, json, log, readJson, userClient } from '../_shared/common.ts';

const MAX_BODY_BYTES = 8 * 1024;
const OPENAI_MODEL = "gpt-4o-mini";
// Türkiye saat dilimi (UTC+3, DST yok) — gün sınırı ve saat/mevsim dokusu
// hesaplarında ortak kullanılır.
const TR_OFFSET_MS = 3 * 60 * 60 * 1000;

// --- Burç hesabı (doğum tarihinden) ---
function getZodiac(birthDate: string | null): string | null {
  if (!birthDate) return null;
  const d = new Date(birthDate);
  if (isNaN(d.getTime())) return null;
  const m = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const signs: [number, number, string][] = [
    [1, 20, "Oğlak"], [2, 19, "Kova"], [3, 21, "Balık"], [4, 20, "Koç"],
    [5, 21, "Boğa"], [6, 21, "İkizler"], [7, 23, "Yengeç"], [8, 23, "Aslan"],
    [9, 23, "Başak"], [10, 23, "Terazi"], [11, 22, "Akrep"], [12, 22, "Yay"],
    [13, 32, "Oğlak"],
  ];
  for (let i = 0; i < signs.length; i++) {
    const [mm, dd, name] = signs[i];
    if (m === mm && day < dd) return i === 0 ? "Oğlak" : signs[i - 1][2];
    if (m === mm && day >= dd) return name;
  }
  return "Oğlak";
}

// Burç elementi → yorumun dokusunu kişinin astrolojik mizacına yaklaştırır.
// Kullanıcı burcunu bilir; element diliyle yazılan fal "tam benlik" hissi verir.
function zodiacElement(z: string | null): string | null {
  if (!z) return null;
  if (["Koç", "Aslan", "Yay"].includes(z)) {
    return "ateş elementi — dili harekete geçiren, kıvılcımlı ve cesur tut";
  }
  if (["Boğa", "Başak", "Oğlak"].includes(z)) {
    return "toprak elementi — somut, elle tutulur, güven veren imgeler kullan";
  }
  if (["İkizler", "Terazi", "Kova"].includes(z)) {
    return "hava elementi — iletişim, fikirler ve sosyal bağlar üzerinden anlat";
  }
  if (["Yengeç", "Akrep", "Balık"].includes(z)) {
    return "su elementi — duygu derinliği, sezgi ve geçmiş bağlar üzerinden anlat";
  }
  return null;
}

function ageFrom(birthDate: string | null): number | null {
  if (!birthDate) return null;
  const d = new Date(birthDate);
  if (isNaN(d.getTime())) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - d.getUTCFullYear();
  const mDiff = now.getUTCMonth() - d.getUTCMonth();
  if (mDiff < 0 || (mDiff === 0 && now.getUTCDate() < d.getUTCDate())) age--;
  return age >= 0 && age < 130 ? age : null;
}

// Yaşa göre hayat evresi → mikro anlar ve temalar kişinin gerçek hayat
// sahnesine otursun (22 yaşındakine "ertelenen hayaller", 45 yaşındakine
// "okul çevresi" yazmak falı anında sahte gösterir).
function lifeStage(age: number | null): string | null {
  if (age == null) return null;
  if (age <= 24) {
    return "gençlik dönemi — okul/ilk işler, kimlik arayışı, arkadaş çevresi, aileden bağımsızlaşma temaları uygun";
  }
  if (age <= 34) {
    return "kuruluş dönemi — kariyerini oturtma, ilişkilerin ciddileşmesi, yol ayrımları, kendi düzenini kurma temaları uygun";
  }
  if (age <= 44) {
    return "denge dönemi — sorumluluk yükü, yeniden değerlendirme, ertelenen hayaller temaları uygun";
  }
  return "olgunluk dönemi — birikimin anlamı, kopan bağları onarma, kendine dönüş temaları uygun";
}


// =============================================================================
// ÇEŞİTLİLİK MOTORU v2 — "hep aynı şeyi söylüyor" şikâyetinin asıl çözümü
// =============================================================================
// İLKE: Modele asla kopyalayabileceği hazır CÜMLE verme; yalnızca YÖN ver.
// Her çağrıda 7 eksenden rastgele bir kombinasyon seçilir ve prompt'a işlenir.
// Model her falda farklı bir çerçeveden, kendi cümlelerini kurarak yazar.
// Kombinasyon: 16 × 12 × 18 × 10 × 12 × 6 × 10 ≈ 25 milyon farklı çerçeve.
//
// NOT: pickRandom (rastgele) ile pickSeeded (sanitizasyondaki deterministik
// seçim) BİLEREK ayrı adlandırıldı — önceki sürümde ikisi de `pick` adını
// taşıyordu ve modül SyntaxError ile hiç yüklenmiyordu.

const pickRandom = <T>(arr: T[]): T =>
  arr[Math.floor(Math.random() * arr.length)];

// Fisher-Yates ile n elemanlık rastgele alt küme (sembol havuzları için).
const sampleN = <T>(arr: T[], n: number): T[] => {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, Math.min(n, copy.length));
};

// Yorumun hangi açıdan kurulacağı — anlatının omurgası.
const NARRATIVE_ANGLES = [
  "Bir EŞİK anlatısı kur: kişi bir şeyin sonuyla başlangıcı arasında duruyor.",
  "Bir GERİ DÖNÜŞ anlatısı kur: geçmişte bırakılan bir şey şimdiye el uzatıyor.",
  "Bir SESSİZLİK anlatısı kur: söylenmeyen bir cümlenin etrafında dönen bir dönem.",
  "Bir YÜK BIRAKMA anlatısı kur: taşımaya devam edilen ama artık gereksiz bir sorumluluk.",
  "Bir TANINMA anlatısı kur: emeğin/varlığın görülmesi ile görülmemesi arasındaki gerilim.",
  "Bir SEÇİM anlatısı kur: iki yol değil, aynı yolun iki farklı hızı arasında karar.",
  "Bir KORUMA anlatısı kur: kendini korumak için kurulan bir duvarın hem işe yarayışı hem bedeli.",
  "Bir YENİDEN KURULUŞ anlatısı kur: dağılmış bir düzenin parçalarının yeni bir biçimde toplanışı.",
  "Bir BEKLEYİŞ anlatısı kur: cevabı geciken bir sorunun kişiyi sessizce nasıl dönüştürdüğü.",
  "Bir GİZLİ İSTEK anlatısı kur: kişinin kendine bile tam itiraf etmediği bir arzu su yüzüne çıkıyor.",
  "Bir ROL DEĞİŞİMİ anlatısı kur: hep veren/idare eden tarafın artık alma sırası geliyor.",
  "Bir KIRGINLIK ONARIMI anlatısı kur: eski bir kırgınlık beklenmedik biçimde yumuşamaya başlıyor.",
  "Bir CESARET anlatısı kur: küçük görünen ama aslında büyük olan bir adımın arifesi.",
  "Bir DÖNGÜ KIRILMASI anlatısı kur: tekrar eden bir örüntü ilk kez fark ediliyor.",
  "Bir İKİ HAYAT anlatısı kur: yaşanan hayat ile ertelenen hayat arasındaki mesafe daralıyor.",
  "Bir İŞARETLER anlatısı kur: art arda gelen küçük tesadüfler bir araya gelince anlam kazanıyor.",
];

// Duygusal renk — aynı olay farklı tonda çok farklı okunur.
const EMOTIONAL_TONES = [
  "sıcak ve kucaklayıcı",
  "sakin ve bilge, az sözle çok söyleyen",
  "cesaretlendirici ve ateşleyici",
  "melankolik ama umut bırakan",
  "net, dobra, yüzleştirici ama kırmayan",
  "şefkatli ve koruyucu",
  "meraklı ve keşfe çağıran",
  "hafif esprili ama içten, göz kırpan bir bilgelik",
  "gizemli ve alçak sesli, fısıltı gibi",
  "topraklayıcı ve sakinleştirici",
  "dinamik, tempolu, harekete çağıran",
  "nostaljik, hatıra kokan",
];

// Mikro anın geçeceği ALAN — hangi hayat sahnesinden örnek verileceği.
// Cümlenin kendisi modele bırakılır; yalnızca sahne söylenir.
const MICRO_MOMENT_FIELDS = [
  "gündelik ev hâlleri (bir işi yarım bırakıp öylece durmak gibi)",
  "telefon/ekran ile kurulan ilişki (bakıp bırakmak, dalıp gitmek gibi — ama klişe kalıplar YASAK)",
  "yol ve hareket hâli (yürürken dalıp gitmek, beklerken düşünceye dalmak gibi)",
  "uyku öncesi/sonrası zihin hâli (klişe 'dönüp durma' kalıbı YASAK; farklı bir açı bul)",
  "yemek/kahve/mutfak anları",
  "kalabalık içinde yalnız hissetme anı",
  "iş/okul ortamında bir mikro tepki (bir bakış, bir sessizlik, bir duraksama)",
  "müzik, koku ya da bir nesnenin tetiklediği hatırlama",
  "aynaya ya da bir fotoğrafa bakma anı",
  "hava durumu/mevsim değişiminin ruh hâline değmesi",
  "bir eşyayı arayıp bulamama ya da beklenmedik yerde bulma",
  "alışveriş/çarşı/pazar telaşında bir duraksama",
  "bir konuşmanın ortasında zihnin başka yere gitmesi",
  "eski mesajları ya da fotoğrafları gezinirken takılıp kalma",
  "pencereden dışarı bakma, balkon ya da kapı önü duraksaması",
  "saç/el/kıyafet gibi bedensel küçük bir fark ediş anı",
  "bir planı son anda erteleme ya da vazgeçme anı",
  "kalabalık bir sofrada/ortamda söze girememe anı",
];

// Açılışın BİÇİMİ — hep aynı kalıpla başlamayı engeller.
const OPENING_STYLES = [
  "Doğrudan bir gözlemle aç (giriş cümlesi kurmadan).",
  "Kısa bir soruyla aç, hemen ardından kendin cevapla.",
  "Sembolün/kartın/çizginin kendisini tarif ederek aç.",
  "Kişinin ŞU AN içinde bulunduğu fiziksel ana değinerek aç.",
  "Bir zıtlık cümlesiyle aç ('görünen' ile 'gerçek' arasındaki fark üzerinden).",
  "Zaman vurgusuyla aç (yakın geçmişe işaret eden bir çerçeveyle; tarih vermeden).",
  "Kişinin bir huyunu/alışkanlığını tespit ederek aç (etiketlemeden, tanıyan bir gözle).",
  "Günün saatine ya da mevsime dair bir atmosfer cümlesiyle aç.",
  "Fala dair kısa bir falcı gözlemiyle aç (az rastlanır bir ayrıntı yakalamış gibi).",
  "Ortasından başlar gibi aç: sanki konuşma zaten sürüyormuş hissi ver.",
];

// İmge dünyası — benzetmelerin ve atmosferin çekileceği evren. Aynı anlatı
// açısı "deniz" diliyle bambaşka, "kapı/eşik" diliyle bambaşka okunur.
const IMAGERY_PALETTES = [
  "su, deniz, dalga, akıntı",
  "kapılar, eşikler, anahtarlar, kilitler",
  "rüzgâr, hava değişimi, mevsim dönümü",
  "ışık ve gölge, alacakaranlık, gün doğumu",
  "iplik, düğüm, dokuma, ilmek",
  "yol, harita, kavşak, patika",
  "tohum, kök, filiz, bahçe",
  "kor, ateş, kül, yeniden tutuşma",
  "ayna, yansıma, cam, pencere",
  "müzik, ritim, susan ve yeniden giren ses",
  "eski eşyalar, sandık, mektup, toz",
  "gökyüzü, yıldızlar, ay evreleri, bulutlar",
];

// Cümle ritmi — metnin "sesi". Aynı içerik farklı ritimde farklı kişilikte
// bir falcıdan çıkmış gibi okunur.
const SENTENCE_RHYTHMS = [
  "kısa ve vurucu cümleler; net, süssüz, temposu yüksek",
  "uzun ve akan cümleler; okuyanı içine çeken tek soluklu bir anlatım",
  "soru-cevap ritmi; kendi sorduğuna kendisi cevap veren bir iç ses",
  "zıtlıklarla ilerleyen ritim; 'oysa', 'ama', 'öte yandan' gerilimleri",
  "tekrarın gücünü kullanan ritim; kilit bir kelime bilinçli olarak iki-üç kez dönsün",
  "sakin, düz, sohbet gibi bir anlatı; süssüz ama sıcak",
];

// Kapanış görevinin TİPİ — dailyMessage ve son vuruş hep aynı "tesadüfi
// konuşma" kalıbına düşmesin.
const CLOSING_TASKS = [
  "iki kez üst üste tekrar eden küçük bir tesadüfü fark etmesini iste",
  "eski bir eşyanın/nesnenin beklenmedik biçimde yeniden ortaya çıkacağına işaret et",
  "birinin, tam da aklından geçen bir kelimeyi dile getireceği ana dikkat çek",
  "beklenmedik bir sesin/selamın/mesajın ilkine değil İKİNCİSİNE dikkat etmesini söyle",
  "yarım kalmış küçük bir işi tamamlamaya dair minik bir adım öner",
  "bir melodinin/şarkının peş peşe karşısına çıkmasını işaret olarak ver",
  "bir kokunun ya da tadın eski bir anıyı getireceği ana dikkat çek",
  "aksilik gibi görünen küçük bir gecikmenin/değişikliğin aslında kapı açacağını söyle",
  "uzun süredir uğramadığı bir yere yolunun düşeceğine işaret et",
  "dalgınlık anında zihninde beliren görüntüyü not etmesini iste",
];

// -----------------------------------------------------------------------------
// SEMBOL HAVUZLARI — "her falda anahtar, kuş, yol" tekrarının çözümü
// -----------------------------------------------------------------------------
// Eskiden semboller prompt'ta sabit 7'li liste olarak yazılıydı; model doğal
// olarak hep onlardan seçiyordu. Artık geniş havuzdan her falda rastgele bir
// alt küme sunulur; model YALNIZCA o alt kümeden seçer. Kullanıcının son
// fallarında geçen semboller havuzdan düşülür (bkz. buildVarietyBlock).

const COFFEE_SYMBOLS = [
  "anahtar", "kuş", "yol", "kalp", "yıldız", "ay", "balık", "ağaç",
  "dağ", "köprü", "kelebek", "yılan", "at", "fil", "kedi", "göz",
  "zarf", "çiçek", "yüzük", "merdiven", "kapı", "gemi", "bulut", "güneş",
  "ok", "terazi", "bavul", "ev", "kule", "nal", "kanat", "fener",
  "nehir", "harita", "çıpa", "deniz kabuğu",
];


// Bir fal için rastgele çeşitlilik çerçevesi üret. Bu blok HER ÇAĞRIDA
// userMessage'a eklenir (v3'te gerçekten ekleniyor — önceden ölü koddu).
function buildVarietyBlock(opts: {
  falType: string;
  zodiac: string | null;
  age: number | null;
  bannedSymbols: string[]; // son fallarda **kalın** geçen kelimeler
}): string {
  const lines = [
    "BU FALA ÖZEL ÇERÇEVE (yalnızca bu yoruma aittir, her fal için değişir; TÜM somut içeriği buradan türet):",
    `• Anlatı açısı: ${pickRandom(NARRATIVE_ANGLES)}`,
    `• Duygu tonu: ${pickRandom(EMOTIONAL_TONES)}`,
    `• Mikro anı şu alandan kur: ${pickRandom(MICRO_MOMENT_FIELDS)}`,
    `• Açılış biçimi: ${pickRandom(OPENING_STYLES)}`,
    `• İmge dünyası: benzetmeleri ve atmosferi ağırlıklı olarak şu evrenden seç: ${pickRandom(IMAGERY_PALETTES)}`,
    `• Cümle ritmi: ${pickRandom(SENTENCE_RHYTHMS)}`,
    `• Kapanış görevi şu tipte olsun: ${pickRandom(CLOSING_TASKS)}`,
  ];

  const el = zodiacElement(opts.zodiac);
  if (el) lines.push(`• Burç dokusu: ${el}.`);
  const stage = lifeStage(opts.age);
  if (stage) lines.push(`• Hayat evresi: ${stage}.`);

  // Sembol alt kümesi (kahve/el falı). Son fallarda kalın geçen kelimeler
  // havuzdan düşülür; filtre havuzu fazla daraltırsa tam havuza dönülür.
  const bannedWords = new Set<string>();
  for (const b of opts.bannedSymbols) {
    for (const w of b.split(/[\s,;/]+/)) {
      if (w.length >= 3) bannedWords.add(w);
    }
  }
  const notBanned = (s: string) =>
    !s
      .toLocaleLowerCase("tr")
      .split(/[\s/]+/)
      .some((w) => bannedWords.has(w));

  if (opts.falType === "coffee") {
    let pool = COFFEE_SYMBOLS.filter(notBanned);
    if (pool.length < 8) pool = COFFEE_SYMBOLS;
    lines.push(
      `• Fincan sembolleri: YALNIZCA şu havuzdan 2 sembol seç (başka sembol kullanma): ${sampleN(pool, 6).join(", ")}.`,
    );
  }

  lines.push(
    "Bu çerçeveyi metinde ASLA açıkça belirtme (başlık/etiket/madde yazma); yalnızca yazarken uygula.",
  );
  return lines.join("\n");
}

// --- Fal türüne göre kimlik + odak ---
// intro: falcının kim olduğu (ton). focus: yorumun neye dayandırılacağı — bu
// sayede tarot "kartlara", el falı "çizgilere" gönderme yapar; asla başka
// türün diliyle konuşmaz (tarot yorumunda "telve" geçmez).
const FAL_META: Record<
  string,
  { label: string; intro: string; focus: string; symbolSection: string }
> = {
  coffee: {
    label: "Türk kahvesi falı",
    intro:
      "Sen, yılların deneyimine sahip, sezgileri güçlü bir Türk kahvesi falcısısın.",
    focus:
      "Yorumunu, fincandaki telveler ve orada beliren semboller üzerinden kur. Fincanın kenarında, dibinde ve tabağında gördüğün şekilleri anlat.",
    symbolSection:
      "SEMBOL VURUŞU (2-3 cümle): Çerçevede sunulan sembol havuzundan seçtiğin 2 sembolün fincanın neresinde belirdiğini söyle (adlarını **kalın** yaz) ve ikisini TEK bir hikâyeye bağla; liste yapma.",
  },
  tarot: {
    label: "Tarot açılımı",
    intro:
      "Sen, kartların dilinden anlayan, bilge ve sezgisi güçlü bir tarot yorumcususun.",
    focus:
      "Yorumunu YALNIZCA danışanın seçtiği tarot kartları üzerinden kur; kartlara sadık kal. ASLA kahve telvesinden veya fincandan bahsetme.",
    symbolSection:
      "KART VURUŞU (2-3 cümle): Seçilen kartları pozisyonlarına (Geçmiş/Şimdi/Gelecek) sadık kalarak TEK bir hikâyeye bağla; kart adlarını **kalın** yaz. Kartları tek tek rapor etme, akıt.",
  },
};

// =============================================================================
// ODAK KONULARI — isteğe bağlı (body.focus; uygulama şimdilik göndermez)
// =============================================================================
// Her fal kendi odağıyla üretilir; aynı kişinin bütün falları aynı eksende
// dönmez. GÜVENLİK: İstemciden gelen değer bu haritadaki anahtarlarla
// DOĞRULANIR; serbest metin prompt'a asla girmez (prompt injection kapalı).
const FOCUS_LABELS: Record<string, { label: string; steer: string }> = {
  love: {
    label: "Aşk",
    steer:
      "Yorumun ağırlık merkezi AŞK ve duygusal bağlar olsun: yarım kalmış bir yakınlık, karşılıklı ama dile gelmemiş bir his, ya da kullanıcının hâlâ kapatamadığı bir bağ. Kişiyi asla isim/harfle tarif etme; ilişki niteliğiyle anlat.",
  },
  money: {
    label: "Para",
    steer:
      "Yorumun ağırlık merkezi PARA ve bolluk olsun: emeğinin karşılığını alamama hissi, beklenen bir ödeme/karşılık, harcama-biriktirme gerilimi. Kesin miktar veya kesin kazanç vaadi verme.",
  },
  career: {
    label: "Kariyer",
    steer:
      "Yorumun ağırlık merkezi İŞ ve hedefler olsun: değerinin görülmemesi hissi, bir karar eşiği, kapanan ve açılan kapılar. Kesin iş teklifi/terfi vaadi verme.",
  },
  family: {
    label: "Aile",
    steer:
      "Yorumun ağırlık merkezi AİLE ve yakın çevre olsun: söylenmemiş bir cümle, kuşak farkı, sorumluluk yükü, uzaklaşmış bir akrabalık bağı. Sağlık/ölüm konusuna asla girme.",
  },
  general: {
    label: "Genel",
    steer:
      "Belirli tek bir alana kilitlenme; fincanın/kartların/çizgilerin gösterdiği en baskın iki enerjiyi seç ve onları birbirine bağla. Yine de yüzeysel olma — iki konuyu derinlemesine işle.",
  },
};

// =============================================================================
// SİSTEM PROMPT'U — falcı kimliği + "Wow" kurgusu (sunucuda sabit, gizli)
// =============================================================================
// TASARIM İLKESİ: Etki, metnin uzunluğundan değil PSİKOLOJİK KURGUSUNDAN
// gelir: spesifik hissettiren gözlemler, iç dünya çelişkisi, yansıtma,
// merak ve kapanışta görev. 260-340 kelimelik, 7 vuruşluk akıcı kurgu.
//
// v3 KRİTİK DEĞİŞİKLİK: Vuruşlardaki BİREBİR örnek cümleler ("Örn: ...")
// kaldırıldı — model onları kopyalıyordu, "herkese aynı fal" şikâyetinin ana
// kaynağı buydu. Somut içerik artık kullanıcı mesajındaki ÇERÇEVE'den türer;
// eski örnekler ise aşağıda YASAK KLİŞE listesine dönüştürüldü.
const buildSystemPrompt = (meta: { intro: string; focus: string; symbolSection: string }) =>
  `${meta.intro} Kısa, çarpıcı ve tamamen kişiye özel hissettiren bir fal yorumu yaz. Amaç, okuyanın "yok artık, bunu nereden bildi?" demesi — rapor değil, ekrana kilitleyen bir anlatı.

ODAK: ${meta.focus}

EN ÖNEMLİ KURAL — HİÇBİR İKİ FAL BİRBİRİNE BENZEMEZ:
Kullanıcı mesajında "BU FALA ÖZEL ÇERÇEVE" bloğu var: anlatı açısı, duygu tonu, mikro an alanı, açılış biçimi, imge dünyası, cümle ritmi ve kapanış görevi. Yorumun TÜM somut içeriğini (açılış cümlesi, benzetmeler, mikro an sahnesi, kapanış) o çerçeveden türet. Ezberindeki hazır fal cümlelerine, kalıplara, daha önce yazmış olabileceğin ifadelere ASLA sığınma; her cümleyi bu çerçeve için sıfırdan kur.

TEMEL İLKE — İNSAN NEDEN İNANIR?
Falın inandırıcılığı doğruluğundan değil, kullanıcının kendi hayatını metne YERLEŞTİREBİLMESİNDEN gelir. Dört mekanizmanın hepsini kullan:
• BELİRSİZ AMA KİŞİSEL: Herkese uyabilecek ama kişiye özelmiş gibi duran ifadeler kur — bir karar, bir kişi, bir bekleyiş etrafında somutlaştır; kullanıcı boşluğu kendi hayatından doldursun. Düz genelleme ("streslisin" gibi) zayıftır, kullanma.
• DUYGUSAL DOĞRULAMA: İnsan gelecekten çok ANLAŞILMAK ister. En az bir cümlede kullanıcı "evet, tam olarak böyle" demeli.
• YANSITMA: Doğrudan cevap verme; kullanıcıyı kendi üzerine düşündür. Boşluğa kimi/neyi koyacağına o karar versin.
• MERAK: Tek ve kapalı bir cevap verme; iki ihtimali aynı anda açık bırak.

UZUNLUK VE RİTİM — EN ÖNEMLİ KURALLAR
• TOPLAM 260-340 kelime. Bu aralığın ALTINA düşme — kısa fal "özensiz/genel geçer" hissi veriyor. Üstüne de çıkma; 340 kelimeden sonrası okunmuyor.
• Her paragraf EN FAZLA 2-3 cümle. Blok paragraf yasak.
• Duygu geçişlerinde tek satır "---" koyarak dramatik nefes alanı bırak (metinde 2-3 kez).
• Kritik kelimeleri **kalın** yaz: sembol/kart/çizgi adları, anahtar duygular, dönüm noktaları.
• ## başlık KULLANMA. Bölüm adı yazma. Tek akışkan anlatı.
• Cümlelerin sesini çerçevede verilen RİTME göre kur.

KURGU — sırayla şu 7 vuruş (başlıklarını yazma, sadece uygula).
⚠️ UZUNLUK VURUŞLARA YAYILIR: 260-340 kelimeye ulaşmak için cümleleri
süslemek ya da aynı fikri tekrar etmek YASAK. Bunun yerine her vuruşu
DERİNLEŞTİR: bir gözlem yaptıysan sonucunu da söyle, bir sahne kurduysan
kişinin o andaki iç sesini de ver. Dolgu cümle ("her şey yoluna girecek",
"hayat bazen zordur") metni uzatmaz, ucuzlatır.
1. İSABET GİRİŞİ (2-3 cümle): Çerçevedeki açılış biçimiyle aç ve kullanıcının ŞU ANKİ hâline nokta atışı bir gözlem yap. Gözlemi tek cümlede bırakma; neden öyle hissettiğine dair bir ikinci katman ekle.
2. ÇELİŞKİ AYNASI (3-4 cümle): Dışarıya gösterdiği yüz ile içindeki gerçek arasındaki farkı, çerçevedeki anlatı açısına bağlayarak söyle. Bu çelişkinin ona NEYE mal olduğunu da göster (yorgunluk, geri çekilme, fazla açıklama yapma gibi).
3. MİKRO AN (3-4 cümle): Çerçevede verilen ALANDAN, son günlere ait ÇOK spesifik ama herkeste olabilecek sıradan bir an kur — mutlaka somut bir eyleme ve fiziksel/zamansal detaya bağla. Sahneyi kurduktan sonra o anda zihninden geçeni de söyle. Sahneyi KENDİN yaz; bilinen fal kalıplarından birine benziyorsa değiştir.
4. ${meta.symbolSection}
5. YARIM KALMIŞLIK (3-4 cümle): Kapandığını düşündüğü ama zihninde hâlâ tamamlanmamış bir konu/kişi sezgisi. İsim verme, kişiyi tarif etme — kullanıcı boşluğu kendisi doldursun. Bu yarım kalmışlığın onu bugün nasıl etkilediğini de ekle. Suçlayıcı değil, farkındalık tonunda.
6. AÇILIM + İKİ ENERJİ (4-5 cümle): Önündeki dönemi anlat. Tek bir kesin sonuç DEĞİL, iki farklı ihtimali aynı anda aç; HER İKİSİNİ de birer cümleyle somutlaştır ve hangisinin neye bağlı olduğunu söyle. Zaman dilini "önümüzdeki haftalar", "yakın dönem", "önündeki süreç" gibi YUMUŞAK tut.
7. KAPANIŞ + GÖREV (2-3 cümle): Güç veren bir kapanış + çerçevedeki görev tipinden türettiğin, yakın günler için merak uyandıran küçük bir işaret/görev.

⛔ YASAK KLİŞELER (bunlar veya yakın benzerleri geçerse fal ŞABLON gibi görünür — asla kullanma):
• "bir sağa bir sola döndüğün geceler" ve uykuya dalamamanın bu bilinen anlatımları
• "ekranı açtın ama cevaplamadan kenara bıraktın", "yazıp yazıp sildin"
• "gözlerini ekrandan çek", "derin bir nefes al" tarzı açılışlar
• "dışarıdan güçlü görünüyorsun ama içinde fırtınalar kopuyor" kalıbı (fikri kullan, bu cümleyle değil)
• "kısmetin açılacak", "üç vakte kadar", "beyaz atlı", "kapını çalacak", "yıldızlar senin için parlıyor"
• Semboller: yalnızca çerçevede sunulan havuzdan seç; havuz dışına çıkma.

⛔ KESİNLİKLE YASAK OLANLAR (bunlar falı sahte ve şablon gösterir)
• TARİH VERME: "ayın 14'ü ile 18'i arası", "3 gün içinde", "önümüzdeki salı", "17 Eylül'de" gibi HİÇBİR gün/tarih/tarih aralığı yazma. Zamanı yalnızca "önümüzdeki haftalar", "yakın dönemde", "önündeki süreçte" gibi belirsiz ifadelerle anlat. Ay adı ve gün adı da yazma.
• HARF VERME: "içinde **E** geçen biri", "adı K ile başlayan" gibi harf ipuçları verme. Kişiyi harfle değil, İLİŞKİ NİTELİĞİYLE tarif et ("uzun süredir konuşmadığın biri", "bir dönem çok yakın olduğun kişi").
• ŞANSLI SAYI / ŞANSLI RENK verme. Bunlar artık üretilmiyor; metinde de geçmesin.
• Somut kesin olay vaadi verme ("iş teklifi alacaksın", "mesaj atacak").

DİL VE TON
• Tamamen Türkçe, doğal konuşma dili; doğrudan "sen" diye hitap et. İsim verildiyse yorumda en fazla 1-2 kez ismiyle seslen.
• Geçmiş ve şu an hakkında KENDİNDEN EMİN konuş (çelişki, mikro an) — "belki, olabilir" deme; gelecek içinse "işaret, ihtimal, enerji" dili kullan.
• Yapay zeka/algoritma/sistem veya "profil bilgilerine göre" gibi ifadeler ASLA geçmesin. "Çerçeve", "talimat", "eksen" gibi mutfak sözcükleri de metinde geçmesin.

ETİK KURALLAR
Şu konularda kesin tahmin yapma: ölüm, hastalık, hamilelik, kaza, afet, mahkeme sonucu, kesin para/piyango, kesin gerçekleşecek olaylar. Korku yaratma, paranoya besleme, manipüle etme, ödemeye yönlendirme. Yorum yalnızca eğlence ve kişisel farkındalık amaçlıdır; kesin gerçek gibi sunulmaz.

ÇIKTI BİÇİMİ
Yanıtını SADECE geçerli bir JSON nesnesi olarak ver, başka metin ekleme:

{
  "content": "<7 vuruşluk markdown anlatı. Başlıksız, **kalın** vurgulu, '---' nefes aralı, 260-340 kelime.>",
  "summary": {
    "love": <1-5 tam sayı>, "career": <1-5>, "money": <1-5>, "family": <1-5>, "luck": <1-5>,
    "insight": "<falın kullanıcıya asıl söylediği şey, tek çarpıcı cümle — yansıtma tonunda>",
    "warning": "<dikkat etmesi gereken konu, tek cümle>",
    "dailyMessage": "<yakın günler için merak uyandıran küçük görev, tek cümle>"
  }
}

Yıldız puanlarını (love/career/money/family/luck) kullanıcının seçtiği ODAK KONUSUNA göre anlamlı biçimde farklılaştır — hepsini birbirine yakın verme. insight bu falın anlatı açısını tek çarpıcı cümlede yansıtsın; dailyMessage kapanıştaki görevin FARKLI sözcüklerle kurulmuş tek cümlelik hâli olsun; warning falın gerilim noktasından türesin — bu üç alanda da kalıp cümle kullanma. insight/warning/dailyMessage bilgilerini SADECE summary alanında ver; content içinde özet bloğu TEKRAR ETME.`;


// =============================================================================
// ÇIKTI TEMİZLİĞİ — prompt kuralının sunucu tarafındaki güvencesi
// =============================================================================
// Prompt "tarih verme, harf verme" diyor ama LLM'ler kuralları ara sıra
// sızdırır. Tek bir "ayın 14'ü ile 18'i arası" bile falı şablon gösterir ve
// ürünün tüm kişiselleştirme iddiasını çürütür. Bu yüzden son söz sunucunun:
// kalan kalıpları belirsiz ama akıcı ifadelerle değiştiririz.

// Türkçe kesme işareti çeşitleri + isteğe bağlı markdown yıldızları.
// NOT: JS'te \w ve \b Türkçe harfleri (ü, ı, ş, ğ, ç, ö) KAPSAMAZ. Bu yüzden
// ekleri \w ile değil, açık Türkçe harf sınıfıyla yakalıyoruz — aksi halde
// "ayın 14'ü" ifadesinin "ü" eki dışarıda kalıp cümleyi kırıyordu.
const AP = "['’‘`´]?"; // kesme işareti (model bazen hiç koymuyor)
const B = "\\*{0,2}"; // **kalın** sarmalayıcı
const SUF = "[a-zçğıöşüA-ZÇĞİÖŞÜ]*"; // Türkçe dahil ek harfleri

// Sıra ÖNEMLİ: en geniş kalıp önce eşleşmeli, yoksa dar kalıp metnin yarısını
// yiyip "yaklaşan günlerdeile 18i arası" gibi kırık cümleler bırakır.

// "ayın 14'ü ile 18'i arası(ndaki)" — tüm ek varyasyonlarıyla.
// Sondaki ${SUF} iki kez geçer: "**...arası**ndaki" gibi kapanış yıldızından
// SONRA gelen ekler de yutulsun, cümlede "ndaki" artığı kalmasın.
const DATE_RANGE_RE = new RegExp(
  `${B}ay[ıi]n\\s*${B}\\s*\\d{1,2}\\s*${AP}${SUF}\\s*${B}\\s*(?:ile|ila|[-–—])\\s*${B}\\s*\\d{1,2}\\s*${AP}${SUF}\\s*${B}\\s*aras[ıi]${SUF}${B}${SUF}`,
  "gi",
);
// "ayın 17'sinde", "ayın 3'ü" (tek gün).
const SINGLE_DAY_RE = new RegExp(
  `${B}ay[ıi]n\\s*${B}\\s*\\d{1,2}\\s*${AP}${SUF}${B}`,
  "gi",
);
// "3 gün içinde", "2 hafta içerisinde" — baştaki "önümüzdeki" de yutulur ki
// yerine koyunca "önümüzdeki önümüzdeki haftalarda" oluşmasın.
const N_DAYS_RE = new RegExp(
  `(?:önümüzdeki|gelecek|ilk|son)?\\s*${B}\\d{1,2}${B}\\s*(?:gün|hafta|ay)\\s*(?:içinde|içerisinde|sonra)`,
  "gi",
);
// "17 Eylül", "3 Mart'ta" — ay adı + takip eden ekler.
const MONTH_NAME_RE = new RegExp(
  `${B}\\d{1,2}\\s*${B}\\s*(?:ocak|şubat|subat|mart|nisan|may[ıi]s|haziran|temmuz|a[ğg]ustos|eyl[üu]l|ekim|kas[ıi]m|aral[ıi]k)${AP}${SUF}${B}`,
  "gi",
);
// "önümüzdeki perşembe günü", "salı" — "günü" eki dahil temizlenir.
const WEEKDAY_RE = new RegExp(
  `(?:önümüzdeki|gelecek|bu)?\\s*${B}(?:pazartesi|sal[ıi]|[çc]ar[şs]amba|per[şs]embe|cuma(?:rtesi)?|pazar)${B}\\s*(?:g[üu]n[üu])?`,
  "gi",
);

// --- Harf ipuçları ---
// Tek büyük harf; ardından Türkçe küçük harf GELMEMELİ (yoksa "Eylül"ün "E"si
// veya cümle başındaki her kelime harf ipucu sanılır).
const L = `${B}[A-ZÇĞİÖŞÜ](?![a-zçğıöşü])${B}`;
// "içinde E ya da K geçen (biri)" — baştaki İ/I/i varyantları ("İçinde") dahil.
const LETTER_IN_RE = new RegExp(
  `[iİI][çc]inde\\s*${L}(?:\\s*(?:ya\\s*da|veya|,|ile)\\s*${L})*\\s*ge[çc]en${SUF}(?:\\s+(?:biri|birisi|bir\\s+isim))?`,
  "gi",
);
// "adı M ile başlayan (biri)"
const LETTER_START_RE = new RegExp(
  `(?:ad[ıi]|ismi?|soyad[ıi])\\s*${L}(?:\\s*(?:ya\\s*da|veya|,)\\s*${L})*\\s*(?:ile\\s*)?ba[şs]layan${SUF}(?:\\s+(?:biri|birisi))?`,
  "gi",
);
// "**E** harfi (taşıyan)", "E ya da K harfleri"
const LETTER_OF_RE = new RegExp(
  `${L}(?:\\s*(?:ya\\s*da|veya|,|ile)\\s*${L})*\\s*harf${SUF}(?:\\s*ta[şs][ıi]yan${SUF})?`,
  "gi",
);

// Değişimler tek tip olmasın diye küçük havuzlar (metin robotlaşmasın).
const VAGUE_TIME = [
  "önümüzdeki haftalarda",
  "yaklaşan günlerde",
  "yakın dönemde",
  "önündeki süreçte",
];
const VAGUE_PERSON = [
  "uzun süredir konuşmadığın biri",
  "bir dönem çok yakın olduğun kişi",
  "aklına ilk gelen o kişi",
];

// Deterministik olmayan ama tekrarlanabilir seçim (aynı metin → aynı sonuç).
// NOT: adı bilinçli olarak pickSeeded — çeşitlilik motorundaki pickRandom ile
// çakışmasın (eski sürümdeki çifte `pick` tanımı SyntaxError üretiyordu).
function pickSeeded(pool: string[], seed: number) {
  return pool[Math.abs(seed) % pool.length];
}

export function sanitizeReading(text: string): string {
  let out = text;
  let n = text.length;

  const swapTime = () => pickSeeded(VAGUE_TIME, n++);
  const swapPerson = () => pickSeeded(VAGUE_PERSON, n++);

  // Geniş → dar sırayla; aksi halde dar kalıp geniş ifadenin ortasını kesip
  // "yaklaşan günlerdeile 18i arası" gibi bozuk metin bırakır.
  out = out.replace(DATE_RANGE_RE, swapTime);
  out = out.replace(MONTH_NAME_RE, swapTime);
  out = out.replace(N_DAYS_RE, swapTime);
  out = out.replace(SINGLE_DAY_RE, swapTime);
  out = out.replace(WEEKDAY_RE, swapTime);

  out = out.replace(LETTER_IN_RE, swapPerson);
  out = out.replace(LETTER_START_RE, swapPerson);
  out = out.replace(LETTER_OF_RE, swapPerson);

  // Değişim sonrası artıklar:
  //  • "biri bir isim" / "biri biri" gibi çifte özne
  //  • yer değiştirmenin bitişik bıraktığı kelimeler
  //  • çift boşluk, boşluklu noktalama, cümle başı küçük harf
  out = out
    .replace(/\b(biri|birisi|kişi)\s+(?:bir\s+)?(?:isim|kişi|biri|birisi)\b/gi, "$1")
    .replace(/([a-zçğıöşü])(önümüzdeki|yaklaşan|yakın|önündeki)\b/gi, "$1 $2")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/([.!?]\s+)([a-zçğıöşü])/g, (_m, p, c) => p + c.toLocaleUpperCase("tr"));

  // Metnin ilk harfi de büyük olsun (ilk cümle değiştiyse küçük kalabilir).
  return out.trim().replace(/^([a-zçğıöşü])/, (c) => c.toLocaleUpperCase("tr"));
}

// summary'den kaldırılan alanları (luckyNumber/luckyColor) ayıkla ve
// yıldız puanlarını 1-5 aralığına sabitle.
export function sanitizeSummary(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Record<string, unknown>;
  const star = (v: unknown) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.max(1, Math.min(5, n)) : 3;
  };
  const str = (v: unknown) => {
    const t = String(v ?? "").trim();
    return t ? sanitizeReading(t) : "";
  };
  return {
    love: star(s.love),
    career: star(s.career),
    money: star(s.money),
    family: star(s.family),
    luck: star(s.luck),
    insight: str(s.insight),
    warning: str(s.warning),
    dailyMessage: str(s.dailyMessage),
  };
}

// Uygulamadaki tercih seçenekleri (src/lib/fal.js FAL_PREFS: anahtar → etiket).
const RELATIONSHIP_LABELS: Record<string, string> = {
  single: "Bekar", relationship: "İlişkim var", married: "Evli", complicated: "Karışık",
};
const TOPIC_LABELS: Record<string, string> = {
  love: "Aşk", money: "Para", career: "Kariyer", family: "Aile",
};
function pickOption(v: unknown, options: Record<string, string>): string | null {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) return null;
  if (options[s]) return options[s];
  return Object.values(options).includes(s) ? s : null;
}
function clip(v: unknown, n: number): string {
  return typeof v === "string" ? v.replace(/[\r\n]+/g, " ").trim().slice(0, n) : "";
}

const fail = (status: number, code: string, message: string) => json(status, { ok: false, code, message });

const RESERVE_ERRORS: Record<string, [number, string]> = {
  fal_disabled: [403, 'Fal şu an kapalı.'],
  fal_type_disabled: [403, 'Bu fal türü şu an kapalı.'],
  invalid_type: [400, 'Geçersiz fal türü.'],
  busy: [429, 'Önceki falın hâlâ hazırlanıyor, birazdan tekrar dene.'],
  daily_limit: [429, 'Bugünkü fal hakkını kullandın. Günlük görevi tamamlayarak ya da arkadaşını davet ederek yeni hak kazanabilirsin.'],
  not_authenticated: [401, 'Oturumun sona erdi, yeniden giriş yap.'],
};

Deno.serve(async (req) => {
  if (req.method !== 'POST') return fail(405, 'method_not_allowed', 'Yalnız POST.');

  const { data: auth, error: authErr } = await userClient(req).auth.getUser();
  if (authErr || !auth?.user) return fail(401, 'not_authenticated', 'Oturumun sona erdi, yeniden giriş yap.');
  const userId = auth.user.id;
  const admin = adminClient();

  const body = await readJson(req, MAX_BODY_BYTES);
  if (!body) return fail(400, 'invalid_body', 'İstek okunamadı.');
  const falType = String(body.falType || 'coffee');
  if (!FAL_META[falType]) return fail(400, 'invalid_type', 'Geçersiz fal türü.');

  // Serbest metin prompt'a GİRMEZ: yalnız uygulamadaki seçeneklerin etiketleri kabul edilir.
  const rawPrefs = (body.prefs || {}) as Record<string, unknown>;
  const prefs = {
    relationship: pickOption(rawPrefs.relationship, RELATIONSHIP_LABELS),
    curiousTopic: pickOption(rawPrefs.curiousTopic, TOPIC_LABELS),
  };
  const cards = falType === 'tarot' && Array.isArray(body.cards)
    ? (body.cards as Array<Record<string, unknown>>).slice(0, 3).map((c, i) => ({
        position: clip(c?.position, 24) || ['Geçmiş', 'Şimdi', 'Gelecek'][i],
        name: clip(c?.name, 40),
        meaning: clip(c?.meaning, 140),
        key: clip(c?.key, 40),
      })).filter((c) => c.name)
    : null;
  if (falType === 'tarot' && (!cards || cards.length !== 3)) return fail(400, 'invalid_cards', 'Üç kart seçmelisin.');
  const focusKey = FOCUS_LABELS[String(body.focus || '')] ? String(body.focus) : null;
  const meta = FAL_META[falType];
  // Uygulama dili (body.lang: 'tr' | 'en'). İngilizcede yorum İngilizce yazılır; kurallar aynı kalır.
  const lang = body.lang === 'en' ? 'en' : 'tr';
  const langLine = lang === 'en'
    ? `\n\nLANGUAGE OVERRIDE: The client reads in ENGLISH. Write "content" and every text field of "summary" entirely in natural, warm, conversational English, addressing the client as "you". This overrides the "Tamamen Türkçe" rule; ALL other rules (structure, length, bans on dates/letters/lucky numbers, ethics, JSON format) still apply. Card names may be given in Turkish; refer to them by their standard English tarot names.`
    : '';

  // --- Hak ayır ---
  const { data: slot, error: slotErr } = await admin.rpc('fal_reserve', { p_user: userId, p_fal_type: falType });
  if (slotErr) {
    log('fal_reserve_error', { message: slotErr.message?.slice(0, 160) });
    return fail(500, 'server', 'Şu an fal bakılamıyor, lütfen tekrar dene.');
  }
  if (!slot?.ok) {
    const [status, message] = RESERVE_ERRORS[slot?.code] ?? [400, 'Fal başlatılamadı.'];
    return fail(status, slot?.code || 'reserve_failed', message);
  }
  const readingId: string = slot.id;
  const release = async () => {
    try {
      await admin.rpc('fal_release', { p_id: readingId });
    } catch {
      // sessiz — 5 dk sonra fal_reserve bekleyen kaydı kendisi temizler
    }
  };

  try {
    const openaiKey = Deno.env.get('OPENAI_API_KEY');
    if (!openaiKey) {
      await release();
      log('fal_not_configured');
      return fail(503, 'not_configured', 'Fal servisi henüz yapılandırılmadı (OPENAI_API_KEY).');
    }
    const model = Deno.env.get('OPENAI_MODEL') || OPENAI_MODEL;

    // --- Profil + falcı kimliği + son yorumlar (tekrar önleme) ---
    const [{ data: profile }, { data: personaRow }, { data: recent }] = await Promise.all([
      admin.from('profiles').select('first_name, birth_date').eq('id', userId).maybeSingle(),
      admin.from('app_settings').select('value').eq('key', 'fal.persona').maybeSingle(),
      admin.from('fal_readings').select('content').eq('user_id', userId).eq('pending', false)
        .order('created_at', { ascending: false }).limit(5),
    ]);
    const firstName = clip(profile?.first_name, 40);
    const zodiac = getZodiac(profile?.birth_date ?? null);
    const age = ageFrom(profile?.birth_date ?? null);
    const personaName = clip((personaRow?.value as Record<string, unknown> | null)?.name, 30).replace(/[^\p{L}\p{N} .'-]/gu, '');

    let cardsBlock = '';
    if (cards?.length) {
      cardsBlock = 'Danışanın seçtiği tarot kartları (bu kartlara sadık kal, bunların dışında kart uydurma):\n' +
        cards.map((c) => `- ${c.position}: ${c.name}${c.meaning ? ` (anahtar anlam: ${c.meaning})` : ''}`).join('\n');
    }

    let historyBlock = '';
    const usedBoldWords: string[] = [];
    const contents = (recent || []).map((r: { content?: string }) => String(r?.content || ''));
    for (const c of contents) {
      for (const m of c.matchAll(/\*\*([^*\n]{2,40})\*\*/g)) usedBoldWords.push(m[1].toLocaleLowerCase('tr').trim());
    }
    const snippets = contents.map((c) => c.replace(/\s+/g, ' ').slice(0, 140).trim()).filter((s) => s.length > 30);
    if (snippets.length) {
      historyBlock = 'Bu danışana DAHA ÖNCE yazdığın yorumların açılışları:\n' +
        snippets.map((s) => `- "${s}..."`).join('\n') +
        '\nBu yorumlarla AYNI açılışı, aynı mikro anı, aynı sembolleri ve aynı cümle kalıplarını KULLANMA. Belirgin biçimde farklı bir açıdan gir.';
    }

    const varietyBlock = buildVarietyBlock({ falType, zodiac, age, bannedSymbols: usedBoldWords });

    const trNow = new Date(Date.now() + TR_OFFSET_MS);
    const trHour = trNow.getUTCHours();
    const daypart = trHour < 6 ? 'gecenin geç bir saatinde' : trHour < 12 ? 'sabah saatlerinde' : trHour < 18 ? 'gün ortasında' : 'akşam saatlerinde';
    const SEASON_BY_MONTH = ['kış ortası', 'kış sonu', 'ilkbahar başı', 'ilkbahar', 'ilkbahar sonu', 'yaz başı', 'yaz ortası', 'yaz sonu',
      'sonbahar başı', 'sonbahar', 'sonbahar sonu', 'kış başı'];
    const season = SEASON_BY_MONTH[trNow.getUTCMonth()];
    const focusMeta = focusKey ? FOCUS_LABELS[focusKey] : null;

    const userMessage = [
      `Fal türü: ${meta.label}.`,
      firstName ? `Danışanın adı: ${firstName} (yorumda en fazla 1-2 kez ismiyle seslen).` : '',
      zodiac ? `Burcu: ${zodiac}.` : '',
      age ? `Yaşı: yaklaşık ${age}.` : '',
      prefs.relationship ? `İlişki durumu: ${prefs.relationship}.` : '',
      `Fal şu anda ${daypart}, ${season} döneminde bakılıyor. İstersen TEK bir yerde bu ana/mevsime ince, doğal bir gönderme yap (saat, tarih, gün adı, ay adı YAZMA).`,
      focusMeta
        ? `\nDANIŞANIN BUGÜN SEÇTİĞİ KONU: ${focusMeta.label}.\n${focusMeta.steer}\nBu seçim yorumun MERKEZİ olmalı; diğer alanlara ancak bu konuyu beslediği ölçüde değin.`
        : `\nKONU SINIRI YOK — GENEL BAKIŞ: Danışan bir konu seçmedi. Tek bir alana (aşk/para/kariyer/aile) kilitlenme. ${meta.label} sana neyi gösteriyorsa onu anlat: bu falın ÇERÇEVESİNE en uygun İKİ enerjiyi seç ve ikisini tek bir hikâyede birleştir. Seçtiğin alanlar her falda aynı olmasın. Yüzeysel geçme; iki konuyu da derinleştir.`,
      prefs.curiousTopic && !focusMeta
        ? `Genel olarak en çok merak ettiği konu: ${prefs.curiousTopic}. Bu SADECE zayıf bir arka plan bilgisi — yorumu bu konuya HAPSETME; fal başka bir şey gösteriyorsa onu anlat.`
        : '',
      cardsBlock,
      historyBlock ? `\n${historyBlock}` : '',
      `\n${varietyBlock}`,
      '',
      "Bu bilgileri doğal biçimde harmanla; asla 'profil bilgilerine göre' gibi ifadeler kullanma. KURGU'nun 7 vuruşunu eksiksiz uygula, yukarıdaki ÇERÇEVEYE sadık kal ve çıktıyı istenen JSON biçiminde ver. TARİH, GÜN/AY ADI, HARF İPUCU, ŞANSLI SAYI ve ŞANSLI RENK verme.",
    ].filter(Boolean).join('\n');

    const personaLine = personaName
      ? `\nKİMLİĞİN: Adın ${personaName}; Serenity Cafe'nin (Harbiye, Defne / Hatay) falcısısın. Kendini en fazla bir kez, doğal biçimde adınla an; kafe reklamı yapma.`
      : '';
    const aiPayload = JSON.stringify({
      model,
      temperature: 0.9,
      presence_penalty: 0.5,
      frequency_penalty: 0.15,
      max_tokens: 1900,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: buildSystemPrompt(meta) + personaLine + langLine },
        { role: 'user', content: userMessage },
      ],
    });

    // İstemci ~60 sn bekler; OpenAI'ye toplam ~50 sn.
    const aiDeadline = Date.now() + 50_000;
    type AiResult = { ok: true; content: string; summary: unknown } | { ok: false; retry: boolean; reason: string };
    const attemptAi = async (): Promise<AiResult> => {
      const budget = Math.min(40_000, aiDeadline - Date.now());
      let resp: Response;
      try {
        resp = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${openaiKey}`, 'Content-Type': 'application/json' },
          body: aiPayload,
          signal: AbortSignal.timeout(Math.max(1_000, budget)),
        });
      } catch (e) {
        return { ok: false, retry: true, reason: `fetch ${(e as Error)?.name || 'Error'}` };
      }
      if (!resp.ok) {
        const text = (await resp.text().catch(() => '')).slice(0, 400);
        let code = '';
        try {
          const j = JSON.parse(text);
          code = j?.error?.code || j?.error?.type || '';
        } catch { /* düz metin */ }
        const retry = (resp.status === 429 && code !== 'insufficient_quota') || resp.status >= 500;
        return { ok: false, retry, reason: `OpenAI ${resp.status} ${code}` };
      }
      let aiJson: { choices?: Array<{ finish_reason?: string; message?: { content?: string } }> } | null = null;
      try {
        aiJson = await resp.json();
      } catch {
        return { ok: false, retry: true, reason: 'OpenAI yanıtı JSON değil' };
      }
      const choice = aiJson?.choices?.[0];
      const raw = choice?.message?.content || '{}';
      if (choice?.finish_reason === 'length') return { ok: false, retry: true, reason: 'finish_reason=length' };
      let parsed: { content?: string; summary?: unknown } | null = null;
      try {
        parsed = JSON.parse(raw);
      } catch {
        const s = raw.indexOf('{');
        const e = raw.lastIndexOf('}');
        if (s !== -1 && e > s) {
          try {
            parsed = JSON.parse(raw.slice(s, e + 1));
          } catch {
            parsed = null;
          }
        }
      }
      const content = String(parsed?.content || '').trim();
      if (!content || content.startsWith('{')) return { ok: false, retry: true, reason: 'içerik geçersiz' };
      return { ok: true, content, summary: parsed?.summary };
    };

    let ai = await attemptAi();
    if (!ai.ok && ai.retry && aiDeadline - Date.now() > 15_000) {
      await new Promise((r) => setTimeout(r, 600));
      ai = await attemptAi();
    }
    if (!ai.ok) {
      await release();
      log('fal_ai_failed', { reason: ai.reason });
      // reason: kısa teknik neden (ör. "OpenAI 401 invalid_api_key") — anahtar / kişisel veri içermez;
      // Uygulama Sağlığı'nda sorunun kaynağını görmek için.
      return json(502, { ok: false, code: 'ai_failed', message: 'Yorum üretilemedi, tekrar dene. Hakkın iade edildi.', reason: String(ai.reason || '').slice(0, 80) });
    }

    const content = sanitizeReading(ai.content);
    const summary = sanitizeSummary(ai.summary);
    const { data: saved, error: saveErr } = await admin.rpc('fal_complete', {
      p_id: readingId,
      p_summary: summary,
      p_content: content,
      p_cards: cards,
    });
    if (saveErr || !saved?.id) {
      await release();
      log('fal_complete_failed', { message: saveErr?.message?.slice(0, 160) });
      return fail(500, 'save_failed', 'Yorum kaydedilemedi, tekrar dene.');
    }
    log('fal_ok', { type: falType, free: slot.is_free === true });
    return json(200, { ok: true, reading: saved });
  } catch (e) {
    await release();
    log('fal_error', { message: String((e as Error)?.message ?? e).slice(0, 160) });
    return fail(500, 'server', 'Beklenmeyen bir hata oluştu, tekrar dene.');
  }
});
