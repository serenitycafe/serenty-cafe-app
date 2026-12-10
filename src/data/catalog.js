// Serenity Cafe — katalog ve içerik varsayılanları.
// İKİ amaçla kullanılır:
//   1) supabase/scripts/generate-seed.mjs bu dosyadan veritabanı başlangıç verisini (seed.sql) üretir.
//   2) Uygulama, sunucudan katalog gelene kadar (ilk açılış / çevrimdışı) bu verileri gösterir.
// Canlı içerik yönetim panelinden düzenlenir; bu dosyayı değiştirmek yayındaki içeriği değiştirmez.

export const BUSINESS = {
  "name": "Serenity Cafe",
  "slogan": "Keyfin en huzurlu hali.",
  "instagram": "serentycafe",
  "instagramUrl": "https://www.instagram.com/serentycafe/",
  "phone": "0551 706 31 31",
  "phoneTel": "tel:+905517063131",
  "region": "Harbiye, Defne / Hatay",
  "address": "Harbiye, D420 No:31080, 31000 Defne/Hatay",
  "mapsUrl": "https://maps.app.goo.gl/BVhpEwNRpMk43iDV9",
  "hours": [
    {
      "day": "Hafta içi",
      "time": "08:00 – 00:00"
    },
    {
      "day": "Hafta sonu",
      "time": "09:00 – 01:00"
    }
  ]
};

export const TIERS = [
  {
    "id": "filiz",
    "name": "Filiz",
    "min": 0,
    "perk": "Her 8 kahvede 1 kahve hediye",
    "icon": "sprout"
  },
  {
    "id": "defne",
    "name": "Defne",
    "min": 15,
    "perk": "Doğum gününde tatlı + kahve",
    "icon": "leaf"
  },
  {
    "id": "zeytin",
    "name": "Zeytin",
    "min": 40,
    "perk": "Hafta içi %10 üyelik indirimi",
    "icon": "tree"
  },
  {
    "id": "cinar",
    "name": "Çınar",
    "min": 80,
    "perk": "Ayda 1 ücretsiz brunch tabağı",
    "icon": "pine-tree"
  }
];

export const STAMP_GOAL = 8;

export const CATEGORIES = [
  {
    "id": "all",
    "name": "Tümü"
  },
  {
    "id": "hot",
    "name": "Sıcak Kahveler"
  },
  {
    "id": "cold",
    "name": "Soğuk İçecekler"
  },
  {
    "id": "tea",
    "name": "Çay & Bitki"
  },
  {
    "id": "dessert",
    "name": "Tatlılar"
  },
  {
    "id": "food",
    "name": "Kahvaltı & Atıştırmalık"
  }
];

export const PRODUCTS = [
  {
    "id": "p1",
    "cat": "hot",
    "name": "Serenity Latte",
    "price": 135,
    "art": "latte",
    "tint": "#C9A27A",
    "desc": "Çift shot espresso, ipeksi süt köpüğü ve hafif vanilya. Evimizin imzası.",
    "tags": [
      "İmza"
    ],
    "kcal": 190,
    "popular": true
  },
  {
    "id": "p2",
    "cat": "hot",
    "name": "Flat White",
    "price": 125,
    "art": "latte",
    "tint": "#B58B63",
    "desc": "Yoğun ristretto ve ince mikro köpük.",
    "kcal": 120
  },
  {
    "id": "p3",
    "cat": "hot",
    "name": "Türk Kahvesi",
    "price": 85,
    "art": "turkish",
    "tint": "#6B4426",
    "desc": "Közde pişmiş, yanında lokum ve su ile.",
    "tags": [
      "Klasik"
    ],
    "kcal": 10,
    "popular": true
  },
  {
    "id": "p4",
    "cat": "hot",
    "name": "Americano",
    "price": 105,
    "art": "espresso",
    "tint": "#5B3A24",
    "desc": "Espresso ve sıcak su, sade ve dengeli.",
    "kcal": 15
  },
  {
    "id": "p5",
    "cat": "hot",
    "name": "Fıstıklı Latte",
    "price": 150,
    "art": "latte",
    "tint": "#8FA86B",
    "desc": "Antep fıstığı sosu, espresso ve süt. Üzerinde fıstık kırığı.",
    "tags": [
      "Yeni"
    ],
    "kcal": 260,
    "popular": true
  },
  {
    "id": "p6",
    "cat": "hot",
    "name": "Mocha",
    "price": 140,
    "art": "latte",
    "tint": "#7A5235",
    "desc": "Belçika çikolatası, espresso ve süt köpüğü.",
    "kcal": 290
  },
  {
    "id": "p7",
    "cat": "cold",
    "name": "Iced Latte",
    "price": 140,
    "art": "iced",
    "tint": "#D2B48C",
    "desc": "Buz, espresso ve soğuk süt. Yaz klasiği.",
    "kcal": 150,
    "popular": true
  },
  {
    "id": "p8",
    "cat": "cold",
    "name": "Cold Brew",
    "price": 145,
    "art": "iced",
    "tint": "#5B3A24",
    "desc": "18 saat soğuk demleme, düşük asidite.",
    "tags": [
      "Yeni"
    ],
    "kcal": 5
  },
  {
    "id": "p9",
    "cat": "cold",
    "name": "Matcha Iced Latte",
    "price": 155,
    "art": "iced",
    "tint": "#8DB36B",
    "desc": "Seremoni matcha, buz ve süt.",
    "kcal": 170
  },
  {
    "id": "p10",
    "cat": "cold",
    "name": "Ev Yapımı Limonata",
    "price": 110,
    "art": "lemonade",
    "tint": "#F2D36B",
    "desc": "Taze sıkım limon ve nane, Harbiye esintisi.",
    "kcal": 120
  },
  {
    "id": "p11",
    "cat": "cold",
    "name": "Nar Ekşili Soda",
    "price": 95,
    "art": "lemonade",
    "tint": "#C8553D",
    "desc": "Hatay narı ve maden suyu.",
    "tags": [
      "Yöresel"
    ],
    "kcal": 60
  },
  {
    "id": "p12",
    "cat": "tea",
    "name": "İnce Belli Çay",
    "price": 35,
    "art": "tea",
    "tint": "#B5502B",
    "desc": "Taze demlenmiş Rize çayı.",
    "kcal": 2
  },
  {
    "id": "p13",
    "cat": "tea",
    "name": "Defne & Ihlamur",
    "price": 75,
    "art": "herbal",
    "tint": "#A3B86C",
    "desc": "Defne yaprağı ve ıhlamur ile sakinleştirici bitki çayı.",
    "tags": [
      "Huzur"
    ],
    "kcal": 4
  },
  {
    "id": "p14",
    "cat": "dessert",
    "name": "Künefe",
    "price": 180,
    "art": "kunefe",
    "tint": "#E39B3B",
    "desc": "Hatay usulü, taze peynir ve kadayıf; yanında kaymak.",
    "tags": [
      "Yöresel"
    ],
    "kcal": 520,
    "popular": true
  },
  {
    "id": "p15",
    "cat": "dessert",
    "name": "San Sebastian",
    "price": 165,
    "art": "cake",
    "tint": "#D9A36B",
    "desc": "Yanık cheesecake, akışkan iç.",
    "kcal": 430,
    "popular": true
  },
  {
    "id": "p16",
    "cat": "dessert",
    "name": "Tiramisu",
    "price": 155,
    "art": "cake",
    "tint": "#8B5E3C",
    "desc": "Mascarpone kreması ve espresso emdirilmiş kedi dili.",
    "kcal": 410
  },
  {
    "id": "p17",
    "cat": "dessert",
    "name": "Brownie & Dondurma",
    "price": 145,
    "art": "cake",
    "tint": "#5B3A24",
    "desc": "Sıcak brownie, vanilyalı dondurma.",
    "kcal": 480
  },
  {
    "id": "p18",
    "cat": "food",
    "name": "Tereyağlı Kruvasan",
    "price": 95,
    "art": "croissant",
    "tint": "#E1B66B",
    "desc": "Fransız tereyağıyla günlük pişen kruvasan.",
    "kcal": 330
  },
  {
    "id": "p19",
    "cat": "food",
    "name": "Serenity Kahvaltı Tabağı",
    "price": 420,
    "art": "plate",
    "tint": "#78936A",
    "desc": "Hatay peynirleri, zeytin, cevizli biber, bal-kaymak, sıcaklar.",
    "tags": [
      "Hafta sonu"
    ],
    "kcal": 780
  },
  {
    "id": "p20",
    "cat": "food",
    "name": "Avokadolu Tost",
    "price": 175,
    "art": "plate",
    "tint": "#8DB36B",
    "desc": "Ekşi maya ekmek, avokado ezmesi, poşe yumurta.",
    "kcal": 450
  }
];

export const CAMPAIGNS = [
  {
    "id": "c1",
    "eyebrow": "HER GÜN 14:00 – 17:00",
    "title": "Huzur Saati",
    "text": "Tüm soğuk içeceklerde %20 indirim.",
    "detail": "Öğleden sonra molası için birebir: Huzur Saati boyunca menüdeki tüm soğuk içecekler %20 indirimli. Kasadaki QR'ı uygulamadan okutman yeterli.",
    "colors": [
      "#2D5925",
      "#193B24"
    ],
    "icon": "weather-sunny",
    "badge": "%20",
    "image": "o3"
  },
  {
    "id": "c2",
    "eyebrow": "CUMARTESİ & PAZAR",
    "title": "Harbiye Brunch",
    "text": "Kahvaltı tabağına sınırsız çay bizden.",
    "detail": "Hafta sonu 09:00–13:00 arası Serenity Kahvaltı Tabağı siparişlerinde sınırsız ince belli çay ikramımızdır. Rezervasyon için bizi arayabilirsin.",
    "colors": [
      "#C5A46D",
      "#9C7B45"
    ],
    "icon": "food-croissant",
    "badge": "ÇAY",
    "image": "o2"
  },
  {
    "id": "c3",
    "eyebrow": "ÖĞRENCİLERE ÖZEL",
    "title": "Kampüs Kartı",
    "text": "Öğrenci kimliğine tüm kahvelerde %15.",
    "detail": "Hatay'daki tüm üniversite öğrencilerine hafta içi her gün tüm kahvelerde %15 indirim. Kimliğini kasada göstermen yeterli.",
    "colors": [
      "#78936A",
      "#4F6B45"
    ],
    "icon": "school-outline",
    "badge": "%15"
  },
  {
    "id": "c4",
    "eyebrow": "DOĞUM GÜNÜN KUTLU OLSUN",
    "title": "Pastan Bizden",
    "text": "Doğum gününde bir dilim pasta hediye.",
    "detail": "Doğum gününde Serenity'ye uğra, dilediğin pastadan bir dilim bizden. Uygulamada doğum tarihinin kayıtlı olması yeterli.",
    "colors": [
      "#233026",
      "#3C4C3F"
    ],
    "icon": "cake-variant-outline",
    "badge": "Hediye"
  },
  {
    "id": "c5",
    "eyebrow": "SANA ÖZEL · 08:00 – 11:00",
    "title": "Sabah Kahven %15",
    "text": "Saat 11:00'e kadar tüm sıcak kahvelerde %15 indirim.",
    "detail": "Sabahları Serenity Latte'ni aksatmadığını biliyoruz. Bu hafta 08:00 ile 11:00 arasında aldığın tüm sıcak kahveler senin için %15 indirimli. Kasadaki QR'ı okutman yeterli; indirim otomatik uygulanır.",
    "colors": [
      "#2D5925",
      "#193B24"
    ],
    "icon": "sun",
    "badge": "%15",
    "image": "o1",
    "personal": true
  },
  {
    "id": "c6",
    "eyebrow": "SANA ÖZEL · PAZAR AKŞAMINA KADAR",
    "title": "Tatlı Molası",
    "text": "Kahvenin yanında tüm tatlılarda %25 indirim.",
    "detail": "Geçen hafta San Sebastian'ı çok sevdin. Bu hafta kahvenin yanında aldığın tüm tatlılar senin için %25 indirimli: künefe, tiramisu, brownie ya da yine San Sebastian.",
    "colors": [
      "#7A5235",
      "#3D2A1C"
    ],
    "icon": "cake-slice",
    "badge": "%25",
    "image": "o4",
    "personal": true
  }
];

// title içindeki {ad} uygulamada kullanıcının adıyla değiştirilir.
export const OFFERS = [
  {
    "id": "of1",
    "campaignId": "c5",
    "image": "o1",
    "personal": true,
    "eyebrow": "Sabah ritüelin",
    "title": "{ad}, sabah kahven %15 indirimli",
    "text": "11:00'e kadar tüm sıcak kahvelerde",
    "expires": "3 gün kaldı"
  },
  {
    "id": "of2",
    "campaignId": "c6",
    "image": "o4",
    "personal": true,
    "eyebrow": "San Sebastian'ı sevdin",
    "title": "Kahvenin yanına tatlı, %25 indirimle",
    "text": "Tüm tatlılarda, kahve siparişinle birlikte",
    "expires": "Pazar akşamına kadar"
  },
  {
    "id": "of3",
    "campaignId": "c1",
    "image": "o3",
    "eyebrow": "Her gün 14:00 – 17:00",
    "title": "Huzur Saati: soğuk içecekler %20",
    "text": "Öğleden sonra molası için birebir",
    "expires": "Her gün"
  },
  {
    "id": "of4",
    "campaignId": "c2",
    "image": "o2",
    "eyebrow": "Cumartesi & pazar",
    "title": "Harbiye Brunch'ta çay bizden",
    "text": "Kahvaltı tabağına sınırsız ince belli çay",
    "expires": "Bu hafta sonu"
  }
];

export const TRY_NEXT = [
  {
    "productId": "p19",
    "reason": "Hatay'ın imzası",
    "note": "Hatay peynirleri, cevizli biber ve bal-kaymakla hafta sonu sofrası."
  },
  {
    "productId": "p5",
    "reason": "Yeni · Antep fıstığıyla",
    "note": "Fıstık sosu, çift shot espresso ve ipeksi süt."
  },
  {
    "productId": "p13",
    "reason": "Harbiye defnesiyle",
    "note": "Defne yaprağı ve ıhlamurla akşamüstü sakinliği."
  },
  {
    "productId": "p11",
    "reason": "Hatay'dan serinlik",
    "note": "Nar ekşisi, taze nane ve maden suyu; hafif ekşi, çok ferah."
  },
  {
    "productId": "p9",
    "reason": "Barista önerisi",
    "note": "Seremonik matcha, buz ve süt; kahveye yeşil bir ara."
  }
];

export const STORIES = [
  {
    "id": "st1",
    "image": "s1",
    "eyebrow": "Barista'dan",
    "title": "Sabahın ilk yaprağı",
    "postId": "j2"
  },
  {
    "id": "st2",
    "image": "s2",
    "eyebrow": "Yeni kavrum",
    "title": "Etiyopya Guji geldi",
    "postId": "j3"
  },
  {
    "id": "st3",
    "image": "s3",
    "eyebrow": "Köşemiz",
    "title": "Harbiye'de bir akşam",
    "postId": "j5"
  },
  {
    "id": "st4",
    "image": "s4",
    "eyebrow": "Etkinlik",
    "title": "Kitap & Kahve perşembeleri",
    "postId": "j4"
  },
  {
    "id": "st5",
    "image": "s5",
    "eyebrow": "Bar arkası",
    "title": "Yirmi beş saniye",
    "postId": "j7"
  }
];

export const POSTS = [
  {
    "id": "j1",
    "image": "b1",
    "category": "Demleme",
    "title": "Evde V60: dört adımda berrak bir fincan",
    "excerpt": "Filtre kahvenin sırrı pahalı ekipman değil; doğru öğütüm, doğru su ve biraz sabır.",
    "author": "Deniz Aksoy",
    "role": "Baş barista",
    "minutes": 4,
    "paragraphs": [
      "Serenity'de her sabah bar açılmadan önce ilk demlemeyi V60 ile yaparız. Hem günün kahvesini tadarız hem de makinelerin uğultusu başlamadan birkaç dakikalık sessizliğin keyfini çıkarırız. Bu ritüeli evinize taşımak sandığınızdan kolay.",
      {
        "h": "Önce oranı belirleyin"
      },
      "Başlangıç için 15 gram kahveye 250 gram su iyi bir dengedir. Kahveyi demlemeden hemen önce, iri deniz tuzu kalınlığında öğütün. Fazla ince öğütüm acı, fazla kalın öğütüm ise sulu ve ekşi bir fincan demektir.",
      {
        "h": "Suyun sıcaklığı"
      },
      "Kaynayan suyu ocaktan alıp otuz saniye bekletin; aradığınız sıcaklık 92–94 derece civarıdır. Filtre kâğıdını sıcak suyla ıslatmayı unutmayın: Hem kâğıt tadını giderir hem de demliği ısıtır.",
      "İlk 40 gram suyu kahvenin tamamını ıslatacak şekilde dökün ve 30 saniye bekleyin. Taze kavrulmuş kahve bu sırada kabarır ve içindeki karbondioksiti bırakır. Biz buna kahvenin nefes alması diyoruz.",
      {
        "quote": "İyi bir filtre kahve acele etmez; siz de etmeyin."
      },
      "Kalan suyu ortadan dışa doğru, küçük dairelerle ve üç seferde dökün. Toplam demleme süresi iki buçuk ile üç dakika arasında olmalı. Fincanınız ılıdıkça yeniden tadın; iyi bir kahvenin asıl karakteri sıcaklık biraz düştüğünde ortaya çıkar.",
      "Hangi çekirdekle başlayacağınızdan emin değilseniz kasada sormanız yeterli. Haftanın filtre kahvesini 250 gramlık paketler halinde, sizin demleme yönteminize göre öğütüp veriyoruz."
    ],
    "publishedAt": "2026-11-28"
  },
  {
    "id": "j2",
    "image": "b2",
    "category": "Barista notları",
    "title": "Latte art bir süs değil, bir ölçü",
    "excerpt": "Fincandaki yaprak deseni, sütün doğru sıcaklıkta ve doğru dokuda olduğunu söyler.",
    "author": "Deniz Aksoy",
    "role": "Baş barista",
    "minutes": 3,
    "paragraphs": [
      "Bir latte'nin üzerindeki yaprak ya da kalp deseni çoğu zaman fotoğraf için yapılmış bir süs gibi görünür. Oysa barista için bu desen, işin doğru yapıldığının en hızlı kanıtıdır.",
      {
        "h": "Sütün dokusu"
      },
      "Desen ancak mikro köpükle çizilebilir: Göz görmeyecek kadar küçük kabarcıklardan oluşan, boya kıvamında parlak bir süt. Sütü fazla havalandırırsanız köpük kalınlaşır ve fincanda dağılır; az havalandırırsanız desen yüzeye hiç çıkmaz.",
      {
        "h": "Doğru sıcaklık"
      },
      "Sütü 60–65 derecede bırakırız. Bu sıcaklıkta süt en tatlı halindedir ve kahvenin aromasını bastırmaz. Daha sıcak bir süt hem tadı düzleştirir hem de deseni bozar.",
      {
        "quote": "Güzel bir desen, iyi bir yudumun habercisidir."
      },
      "Serenity Latte'de çift shot espresso ve hafif vanilya kullanıyoruz; desen ise her baristanın kendi imzası. Bir sonraki ziyaretinizde bar önünde birkaç dakika durup izleyin: Sabahları Deniz'in yaprakları, akşamları Ece'nin kuğuları meşhurdur."
    ],
    "publishedAt": "2026-11-24"
  },
  {
    "id": "j3",
    "image": "b3",
    "category": "Yeni kavrum",
    "title": "Bu ayın filtre kahvesi: Etiyopya Guji",
    "excerpt": "Şeftali, yasemin ve bergamot notalarıyla, sade içildiğinde parlayan bir kahve.",
    "author": "Serenity Mutfağı",
    "role": "Kavurma ekibi",
    "minutes": 3,
    "paragraphs": [
      "Bu ay filtre kahve demliğimizde Etiyopya'nın güneyindeki Guji bölgesinden gelen yıkanmış bir kahve var. Deniz seviyesinden yaklaşık 2000 metre yükseklikte yetişen bu çekirdekler, yavaş olgunlaşmanın verdiği tatlılıkla tanınır.",
      {
        "h": "Fincanda neler var?"
      },
      "Açık kavurduk; amacımız çekirdeğin doğal meyvemsiliğini korumaktı. İlk yudumda şeftali ve olgun kayısı, kahve ılıdıkça yasemin ve hafif bir bergamot hissedeceksiniz. Gövdesi hafif, bitişi temiz ve çay gibi.",
      "Sütlü içeceklerde değil, sade içildiğinde en iyi halini gösteren bir kahve. Bu yüzden onu V60 ile servis ediyoruz. Soğuk demleme sevenler için hafta sonları sınırlı sayıda Guji cold brew de hazırlıyoruz.",
      {
        "quote": "Açık kavrum, çekirdeğin geldiği yeri anlatmasına izin verir."
      },
      "Guji, ay sonuna kadar ya da çuvallar bitene kadar menüde. Kasada çekirdek olarak da satın alabilirsiniz; Huzur Kartınızı okutursanız her paket kartınıza bir yaprak ekler."
    ],
    "publishedAt": "2026-11-20"
  },
  {
    "id": "j4",
    "image": "b4",
    "category": "Etkinlik",
    "title": "Kitap & Kahve akşamları başlıyor",
    "excerpt": "Her perşembe 19:00'da, pencere kenarındaki uzun masada bir kitap ve bir fincan kahve.",
    "author": "Serenity Mutfağı",
    "role": "Etkinlik ekibi",
    "minutes": 2,
    "paragraphs": [
      "Harbiye'nin akşamları sakindir; biz de bu sakinliği paylaşmak istedik. Aralık ayından itibaren her perşembe saat 19:00'da Serenity'nin uzun masası okurlara ayrılıyor.",
      {
        "h": "Nasıl işliyor?"
      },
      "Her ay bir kitap seçiyor ve dört perşembe boyunca bölüm bölüm konuşuyoruz. Aralık kitabı, Hatay'ın bereketli topraklarını ve mutfağını anlatan bir anı kitabı. Kitabı bitirmemiş olsanız da gelebilirsiniz; dinlemek de bir katılımdır.",
      "Katılım ücretsiz. Akşam boyunca filtre kahve ve defne-ıhlamur demlemesi bizden, tatlılarda ise kitap kulübü üyelerine %15 indirim var. Yer sınırlı olduğu için telefonla yerinizi ayırtmanızı öneririz.",
      {
        "quote": "Bazı kitaplar yalnız okunur, bazıları bir masada paylaşılınca güzelleşir."
      },
      "Bir kitap önermek isterseniz kasadaki deftere yazabilir ya da Instagram'da @serentycafe hesabımıza mesaj gönderebilirsiniz."
    ],
    "publishedAt": "2026-11-18"
  },
  {
    "id": "j5",
    "image": "s3",
    "category": "Hikâyemiz",
    "title": "Harbiye'de, acele etmeyenler için bir köşe",
    "excerpt": "Şelalelerin ve defne ağaçlarının gölgesinde Serenity nasıl doğdu?",
    "author": "Serenity Mutfağı",
    "role": "Serenity Cafe",
    "minutes": 4,
    "paragraphs": [
      "Harbiye, Antakya'nın birkaç kilometre güneyinde, şelaleleri ve defne ağaçlarıyla bilinen yeşil bir yamaçtır. Antik çağda Daphne adıyla anılan bu yer, yüzyıllardır şehirden kaçıp nefes almak isteyenlerin durağı olmuş.",
      "Serenity'yi kurarken tam da bu duyguyu hedefledik: Kapıdan girdiğinizde telaşın dışarıda kalması. Ahşap masalar, bol yeşil, akşamları yanan sıcak ışıklar ve aceleye getirilmemiş bir fincan kahve.",
      {
        "h": "Adımızın hikâyesi"
      },
      "Serenity, İngilizcede dinginlik demek. Logomuzdaki defne yaprağı ise Harbiye'ye bir selam: Bu topraklarda defne, hem bereketin hem de huzurun simgesi. Menümüzdeki defne-ıhlamur çayı da bu yüzden var.",
      {
        "quote": "Keyfin en huzurlu hali, biraz da yavaşlamaktır."
      },
      "Bugün Serenity; sabah işe gitmeden kahvesini alanların, öğleden sonra ders çalışan öğrencilerin ve akşamları kitabını getirenlerin ortak köşesi. Sizi de bekliyoruz; masanız hazır."
    ],
    "publishedAt": "2026-11-10"
  },
  {
    "id": "j6",
    "image": "p14",
    "category": "Hatay mutfağı",
    "title": "Künefenin yanına neden sade kahve?",
    "excerpt": "Hatay'ın en sevilen tatlısı ile Türk kahvesinin yüzyıllık dostluğu.",
    "author": "Serenity Mutfağı",
    "role": "Mutfak ekibi",
    "minutes": 3,
    "paragraphs": [
      "Hatay'da bir sofradan künefe kalkmadan önce mutlaka kahve gelir. Bu bir alışkanlıktan çok bir denge meselesidir: Şerbetin tatlılığı ve peynirin hafif tuzu, sade bir kahvenin acılığıyla yerine oturur.",
      {
        "h": "Doğru künefe"
      },
      "Künefemizi Hatay usulü, taze künefe peyniri ve tel kadayıfla hazırlıyoruz. Sipariş geldiğinde bakır tepside pişer, yanında kaymakla servis edilir. Birkaç dakika beklemek gerekir; çünkü künefe ancak sıcakken künefedir.",
      "Yanına şekerli kahve yerine sade ya da az şekerli Türk kahvesi öneririz. Kahve tercih etmeyenler için ince belli bardakta taze demlenmiş çay da aynı dengeyi kurar.",
      {
        "quote": "Tatlıyı tatlı yapan, yanındaki acıdır."
      },
      "Künefe ve Türk kahvesi ikilisi her gün menüde. Kasadaki QR'ı okutmayı unutma; kahven kartına bir yaprak olarak işlenir."
    ],
    "publishedAt": "2026-11-06"
  },
  {
    "id": "j7",
    "image": "s5",
    "category": "Barista notları",
    "title": "Espresso: yirmi beş saniyenin hikâyesi",
    "excerpt": "Her latte'nin, her americano'nun temelinde aynı kısa ve hassas an var.",
    "author": "Ece Karaman",
    "role": "Barista",
    "minutes": 3,
    "paragraphs": [
      "Menümüzdeki kahvelerin çoğu aynı yerden başlar: Portafiltreden süzülen koyu ve yoğun bir espresso. Bu birkaç yudumluk kahve, 18 gram çekirdekle yaklaşık 25 saniyede hazırlanır.",
      {
        "h": "Neye dikkat ediyoruz?"
      },
      "Her sabah ilk iş öğütücü ayarını yaparız. Havadaki nem bile çekirdeğin davranışını değiştirir; bu yüzden gün içinde birkaç kez tadıp ayarı yeniden kontrol ederiz. Akış çok hızlıysa kahve ekşi, çok yavaşsa acı olur.",
      "İyi bir espressonun üzerinde fındık renginde, ince ve kalıcı bir krema bulunur. Kremanın rengi ve dokusu, çekimin dengeli olup olmadığını gösteren ilk ipucudur.",
      {
        "quote": "Yirmi beş saniye kısa görünür; ama kahvenin bütün karakteri o sürede belirlenir."
      },
      "Sade espressoyu denemek isterseniz yanında bir bardak maden suyu isteyin. Önce bir yudum su, sonra espresso: Damağınız temizlenir ve kahvenin tatlılığını çok daha net hissedersiniz."
    ],
    "publishedAt": "2026-11-02"
  }
];

export const JOURNAL = {
  "featured": "j1",
  "list": [
    "j6",
    "j3",
    "j4"
  ]
};

// metric: sunucuda hesaplanan ölçüt (get_my_state → metrics), target: hedef değer
export const ACHIEVEMENTS = [
  {
    "id": "a1",
    "name": "İlk Yudum",
    "desc": "İlk kahveni al",
    "icon": "coffee-outline",
    "metric": "total_coffee",
    "target": 1
  },
  {
    "id": "a2",
    "name": "Müdavim",
    "desc": "10 kahve",
    "icon": "coffee",
    "metric": "total_coffee",
    "target": 10
  },
  {
    "id": "a3",
    "name": "Defne Dostu",
    "desc": "25 kahve",
    "icon": "leaf",
    "metric": "total_coffee",
    "target": 25
  },
  {
    "id": "a4",
    "name": "Harbiye Efsanesi",
    "desc": "50 kahve",
    "icon": "crown-outline",
    "metric": "total_coffee",
    "target": 50
  },
  {
    "id": "a5",
    "name": "Hediye Avcısı",
    "desc": "İlk ücretsiz kahven",
    "icon": "gift-outline",
    "metric": "rewards_redeemed",
    "target": 1
  },
  {
    "id": "a6",
    "name": "Cömert Kalp",
    "desc": "Bir arkadaşına kahve gönder",
    "icon": "hand-heart-outline",
    "metric": "gifts_sent",
    "target": 1
  },
  {
    "id": "a7",
    "name": "Davetkâr",
    "desc": "3 arkadaş davet et",
    "icon": "account-multiple-plus-outline",
    "metric": "invites",
    "target": 3
  },
  {
    "id": "a8",
    "name": "Sabah Kuşu",
    "desc": "09:00'dan önce 5 kahve",
    "icon": "weather-sunset-up",
    "metric": "morning_coffee",
    "target": 5
  },
  {
    "id": "a9",
    "name": "Gece Kuşu",
    "desc": "23:00'dan sonra 5 kahve",
    "icon": "weather-night",
    "metric": "night_coffee",
    "target": 5
  },
  {
    "id": "a10",
    "name": "Oyun Ustası",
    "desc": "Bir oyunda ilk 3'e gir",
    "icon": "trophy-outline",
    "metric": "game_top3",
    "target": 1
  },
  {
    "id": "a11",
    "name": "Seri Katılımcı",
    "desc": "7 farklı gün oyna",
    "icon": "fire",
    "metric": "game_days",
    "target": 7
  },
  {
    "id": "a12",
    "name": "Şanslı Gün",
    "desc": "İlk çark kuponunu kullan",
    "icon": "ticket-percent",
    "metric": "coupons_used",
    "target": 1
  }
];

// maxScore: sunucunun kabul ettiği en yüksek skor (hile koruması)
export const GAMES = [
  {
    "id": "spoon-hit",
    "name": "Kaşık Hit",
    "tagline": "Dönen hedefe kaşıkları sapla",
    "genre": "Refleks",
    "colors": [
      "#3D2A1C",
      "#193B24"
    ],
    "icon": "silverware-spoon",
    "badge": "Popüler",
    "prize": true,
    "maxScore": 2000
  },
  {
    "id": "parrot",
    "name": "Papağan Uçuşu",
    "tagline": "Harbiye'nin üstünde süzül",
    "genre": "Arcade",
    "colors": [
      "#4E8A3F",
      "#193B24"
    ],
    "icon": "bird",
    "badge": "Ödüllü",
    "prize": true,
    "maxScore": 5000
  },
  {
    "id": "stack",
    "name": "Latte Kulesi",
    "tagline": "Katmanları tam üst üste bırak",
    "genre": "Zamanlama",
    "colors": [
      "#C5A46D",
      "#7A5235"
    ],
    "icon": "layers-triple-outline",
    "badge": "Yeni",
    "prize": true,
    "maxScore": 2000
  },
  {
    "id": "jet-barista",
    "name": "Jet Barista",
    "tagline": "Espresso jetiyle kafede uç",
    "genre": "Koşu",
    "colors": [
      "#2D5925",
      "#0F2617"
    ],
    "icon": "rocket-launch-outline",
    "badge": "Yeni",
    "prize": true,
    "maxScore": 200000
  },
  {
    "id": "blocks",
    "name": "Serenity Blok",
    "tagline": "Blokları diz, satırları temizle",
    "genre": "Bulmaca",
    "colors": [
      "#78936A",
      "#2D5925"
    ],
    "icon": "view-grid-outline",
    "badge": null,
    "prize": true,
    "maxScore": 2000000
  },
  {
    "id": "bean-chase",
    "name": "Çekirdek Avı",
    "tagline": "Labirentte çekirdekleri topla",
    "genre": "Labirent",
    "colors": [
      "#233026",
      "#0F2617"
    ],
    "icon": "ghost-outline",
    "badge": "Yeni",
    "prize": true,
    "maxScore": 1000000
  }
];

export const PRIZE = {
  "title": "Her ay oyunlarda 1. olana ücretsiz kahve",
  "sub": "Her oyunun ay sonu birincisine ücretsiz kahve"
};

// Günün Çarkı dilimleri. Alkol ve tütün ürünü (bira, nargile) indirimleri bilerek yoktur:
// 4207 sayılı Kanun ve alkollü içki tanıtım/promosyon yasakları ile App Store 1.4.3 / Google Play
// politikaları gereği uygulamada bu ürünler için indirim ya da promosyon yapılamaz.
export const WHEEL_PRIZES = [
  { id: 'dessert20', icon: 'cake-slice', value: '%20', label: 'Tatlı', title: 'Tatlılarda %20 indirim', detail: 'Tüm tatlılarda, tek porsiyon için', weight: 16, tone: 'cream' },
  { id: 'cold15', icon: 'cup-soda', value: '%15', label: 'Soğuk', title: 'Soğuk içeceklerde %15 indirim', detail: 'Tüm soğuk içeceklerde geçerli', weight: 15, tone: 'green' },
  { id: 'pizza25', icon: 'pizza', value: '%25', label: 'Pizza', title: 'Pizzalarda %25 indirim', detail: 'Tüm pizza çeşitlerinde, tek pizza için', weight: 12, tone: 'gold' },
  { id: 'park1h', icon: 'ferris-wheel', value: '1 saat', label: 'Oyun parkı', title: 'Çocuk oyun parkı 1 saat ücretsiz', detail: 'Bir çocuk için, 1 saatlik giriş', weight: 8, tone: 'forest' },
  { id: 'burger20', icon: 'hamburger', value: '%20', label: 'Burger', title: 'Hamburgerlerde %20 indirim', detail: 'Tüm hamburger çeşitlerinde geçerli', weight: 15, tone: 'cream' },
  { id: 'coffee50', icon: 'coffee', value: '%50', label: '2. kahve', title: 'İkinci kahven %50 indirimli', detail: 'Aynı siparişteki ikinci kahvede', weight: 10, tone: 'green' },
  { id: 'brunch15', icon: 'croissant', value: '%15', label: 'Kahvaltı', title: 'Kahvaltı tabağında %15 indirim', detail: 'Serenity Kahvaltı Tabağı, tek tabak için', weight: 6, tone: 'gold' },
  { id: 'park50', icon: 'ferris-wheel', value: '%50', label: 'Oyun parkı', title: 'Çocuk oyun parkında %50 indirim', detail: 'Bir çocuk için, tüm gün geçerli', weight: 18, tone: 'forest' },
];

export const WHEEL = { cooldownHours: 24, couponDays: 7 };
export const GIFT_NOTE_MAX = 80;

// Sunucu ayarları (app_settings). public: uygulama okuyabilir.
export const SETTINGS = [
  { key: 'business.info', public: true, description: 'İşletme bilgileri (ana sayfa, profil, iletişim)', value: BUSINESS },
  { key: 'company.info', public: true, description: 'Şirket bilgileri (web sitesi, yasal metinler)', value: { legalName: '', tradeName: 'Serenity Cafe', address: BUSINESS.address, taxOffice: '', taxNumber: '', email: 'serenitycafeoriginal@gmail.com', phone: BUSINESS.phone } },
  { key: 'loyalty.stamp_goal', public: true, description: 'Kaç yaprakta 1 ücretsiz kahve', value: STAMP_GOAL },
  { key: 'loyalty.welcome_stamps', public: true, description: 'Yeni üyeye hoş geldin yaprağı', value: 0 },
  { key: 'loyalty.qr_ttl_seconds', public: false, description: 'Kasa QR kodunun geçerlilik süresi (sn, 30–900)', value: 120 },
  { key: 'loyalty.max_qr_per_day', public: false, description: 'Bir müşterinin günde en fazla yaprak okutması', value: 10 },
  { key: 'loyalty.max_stamps_per_qr', public: false, description: 'Tek QR ile verilebilecek en fazla yaprak', value: 10 },
  { key: 'loyalty.birthday_notification', public: false, description: 'Doğum gününde kutlama bildirimi gönder', value: true },
  { key: 'referral.reward_stamps', public: true, description: 'Davet ödülü (iki tarafa) yaprak', value: 1 },
  { key: 'referral.window_days', public: true, description: 'Kayıttan sonra davet kodu girme süresi (gün)', value: 14 },
  { key: 'gift.enabled', public: true, description: 'Ücretsiz kahveyi arkadaşa hediye etme', value: true },
  { key: 'wheel.enabled', public: true, description: 'Günün Çarkı açık', value: true },
  { key: 'wheel.cooldown_hours', public: true, description: 'İki çevirme arası süre (saat)', value: WHEEL.cooldownHours },
  { key: 'wheel.coupon_days', public: true, description: 'Çark kuponu geçerlilik süresi (gün)', value: WHEEL.couponDays },
  { key: 'games.prize', public: true, description: 'Oyun ödülü metni', value: PRIZE },
  { key: 'games.prize_rewards', public: true, description: 'Ay birincisine verilen ücretsiz kahve', value: 1 },
  { key: 'legal.terms_version', public: true, description: 'Geçerli sözleşme sürümü (değişince kullanıcıdan yeniden onay alınır)', value: '1.0' },
  { key: 'app.min_version', public: true, description: 'Zorunlu güncelleme için en düşük sürüm', value: { ios: '1.0.0', android: '1.0.0' } },
  { key: 'app.store_urls', public: true, description: 'Mağaza bağlantıları', value: { ios: null, android: null } },
];
