/**
 * Doğum günü pastası ikramı (Koordinat birthday + birthday_antifraud + uygunluk düzeltmesi).
 *
 * Kural sunucudadır (panel: Ayarlar → Sadakat & Kampanya → Doğum Günü):
 *  - Özellik açıkken, bugün doğum günü olan ve şartları (hesap yaşı, toplam kahve) sağlayan üyeye
 *    yılda bir pasta hakkı tanınır; hak yalnız doğum gününde, kasadaki QR ile kullanılır.
 *  - Şartı sağlamayana sunucu is_birthday = false döner → uygulamada kutlama/kart çıkmaz.
 * RPC: get_my_birthday_reward() · claim_birthday_qr(p_token)
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';

import { rpc } from './api';
import { useSession } from './session';
import { t } from '../i18n';

const EMPTY = { is_birthday: false, has_reward: false, redeemed: false, first_name: '', age: null };

export const useBirthdayStore = create(() => ({ ...EMPTY, loaded: false, loadedAt: 0 }));

let inflight = null;
export async function refreshBirthday({ force = false } = {}) {
  if (useSession.getState().status !== 'signedIn') {
    useBirthdayStore.setState({ ...EMPTY, loaded: true, loadedAt: 0 });
    return null;
  }
  const s = useBirthdayStore.getState();
  if (!force && s.loaded && Date.now() - s.loadedAt < 10 * 60 * 1000) return s;
  if (inflight) return inflight;
  inflight = rpc('get_my_birthday_reward')
    .then((r) => {
      const next = { ...EMPTY, ...(r && typeof r === 'object' ? r : {}), loaded: true, loadedAt: Date.now() };
      useBirthdayStore.setState(next);
      return next;
    })
    .catch(() => {
      useBirthdayStore.setState({ loaded: true });
      return null;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** Doğum günü durumu; oturum açılınca ve uygulama öne gelince tazelenir. */
export function useBirthdayReward() {
  const status = useSession((s) => s.status);
  const state = useBirthdayStore();
  useEffect(() => {
    if (status !== 'signedIn') return undefined;
    refreshBirthday();
    const sub = AppState.addEventListener('change', (st) => st === 'active' && refreshBirthday());
    return () => sub.remove();
  }, [status]);
  return state;
}

/** Kasadaki QR'ı "Doğum günü ikramı" olarak okut. */
export async function claimBirthdayQr(token) {
  const r = await rpc('claim_birthday_qr', { p_token: token });
  refreshBirthday({ force: true });
  return r;
}

export const BIRTHDAY_ERRORS = {
  birthday_disabled: { title: t('Doğum günü ikramı kapalı'), text: t('Doğum günü ikramı şu anda kullanımda değil.') },
  no_birthday_reward: { title: t('Doğum günü hakkın yok'), text: t('Bu yıl için doğum günü ikramı hakkın bulunmuyor.') },
  birthday_used: { title: t('İkramını aldın'), text: t('Doğum günü ikramını bugün zaten kullandın. Afiyet olsun!') },
  birthday_not_today: { title: t('Yalnız doğum gününde'), text: t('Doğum günü ikramı yalnızca doğum gününde geçerlidir.') },
};
