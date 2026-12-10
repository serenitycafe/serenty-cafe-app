import { useSession } from './session';
import { useAppStore } from '../state/AppState';
import { useCatalogStore } from '../state/catalog';

/** "1.2.10" < "1.10.0" karşılaştırması: -1 | 0 | 1 */
export function compareVersions(a, b) {
  const pa = String(a || '0').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

/** Profil eksik mi ya da sözleşme sürümü değişti mi? */
export const profileNeedsCompletion = (profile, termsVersion) =>
  !profile?.first_name || !profile?.terms_accepted_at || (!!termsVersion && profile?.terms_version !== termsVersion);

/** Açılış yönlendirmesi: oturum ve profil durumuna göre. */
export function useEntryHref() {
  const onboarded = useAppStore((s) => s.onboarded);
  const status = useSession((s) => s.status);
  const recovering = useSession((s) => s.recovering);
  const profile = useAppStore((s) => s.profile);
  const termsVersion = useCatalogStore((s) => s.termsVersion);
  if (status === 'signedIn' && !recovering) return profileNeedsCompletion(profile, termsVersion) ? '/complete-profile' : '/(tabs)';
  return onboarded ? '/login' : '/onboarding';
}
