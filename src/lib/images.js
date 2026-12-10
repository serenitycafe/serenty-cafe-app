/**
 * Görsel kaynağı: panelden yüklenen uzak görsel (imageUrl, https) önceliklidir; yoksa uygulamaya gömülü
 * fotoğraf anahtarı (image: o1, s3, b2, p14 …); o da yoksa null (çağıran illüstrasyon gösterir).
 */
import { photo } from '../data/photos';

export function imageSource(item) {
  if (!item) return null;
  if (typeof item.imageUrl === 'string' && /^https:\/\//.test(item.imageUrl)) return { uri: item.imageUrl };
  return (item.image && photo(item.image)) || null;
}
