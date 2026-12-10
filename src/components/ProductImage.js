import { imageSource } from '../lib/images';
import { Photo } from './ui';
import ProductArt from './ProductArt';

// Ürün görseli: panelden yüklenen ya da gömülü fotoğraf varsa onu (kapsayıcıyı doldurur, iskelet → yumuşak belirme),
// yoksa illüstrasyonu gösterir. Kapsayıcı boyut, radius ve overflow:'hidden' vermelidir.
export default function ProductImage({ product, size = 64 }) {
  const source = imageSource({ image: product.image ?? product.id, imageUrl: product.imageUrl });
  if (source) return <Photo source={source} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />;
  return <ProductArt type={product.art} tint={product.tint} size={size} bg="transparent" round={false} />;
}
