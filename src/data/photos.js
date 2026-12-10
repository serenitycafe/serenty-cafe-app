// Ürün fotoğrafları (CC0) — kaynaklar: assets/products/CREDITS.md
export const PRODUCT_PHOTOS = {
  p1: require('../../assets/products/p1.jpg'),
  p2: require('../../assets/products/p2.jpg'),
  p3: require('../../assets/products/p3.jpg'),
  p4: require('../../assets/products/p4.jpg'),
  p5: require('../../assets/products/p5.jpg'),
  p6: require('../../assets/products/p6.jpg'),
  p7: require('../../assets/products/p7.jpg'),
  p8: require('../../assets/products/p8.jpg'),
  p9: require('../../assets/products/p9.jpg'),
  p10: require('../../assets/products/p10.jpg'),
  p11: require('../../assets/products/p11.jpg'),
  p12: require('../../assets/products/p12.jpg'),
  p13: require('../../assets/products/p13.jpg'),
  p14: require('../../assets/products/p14.jpg'),
  p15: require('../../assets/products/p15.jpg'),
  p16: require('../../assets/products/p16.jpg'),
  p17: require('../../assets/products/p17.jpg'),
  p18: require('../../assets/products/p18.jpg'),
  p19: require('../../assets/products/p19.jpg'),
  p20: require('../../assets/products/p20.jpg'),
};

// Ana sayfa, kampanya ve blog fotoğrafları (CC0 / kamu malı) — kaynaklar: assets/home/CREDITS.md
// o*: fırsat bannerları (960×600) · s*: hikâye kartları (600×800, dikey) · b*: blog (960×720)
export const HOME_PHOTOS = {
  o1: require('../../assets/home/o1.jpg'),
  o2: require('../../assets/home/o2.jpg'),
  o3: require('../../assets/home/o3.jpg'),
  o4: require('../../assets/home/o4.jpg'),
  s1: require('../../assets/home/s1.jpg'),
  s2: require('../../assets/home/s2.jpg'),
  s3: require('../../assets/home/s3.jpg'),
  s4: require('../../assets/home/s4.jpg'),
  s5: require('../../assets/home/s5.jpg'),
  b1: require('../../assets/home/b1.jpg'),
  b2: require('../../assets/home/b2.jpg'),
  b3: require('../../assets/home/b3.jpg'),
  b4: require('../../assets/home/b4.jpg'),
};

// Verideki görsel anahtarını (o1, s3, b2, p14 …) kaynağa çevirir
export function photo(key) {
  return HOME_PHOTOS[key] || PRODUCT_PHOTOS[key] || null;
}
