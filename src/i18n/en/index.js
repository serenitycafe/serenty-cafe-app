// İngilizce sözlükler: alan başına bir dosya (anahtar = Türkçe kaynak metin).
// Yeni bir alan dosyası eklenince burada birleştirilir.
import core from './core';
import home from './home';
import fal from './fal';
import auth from './auth';
import account from './account';
import misc from './misc';

export default { ...home, ...fal, ...auth, ...account, ...misc, ...core };
