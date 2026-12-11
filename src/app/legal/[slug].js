import { useEffect, useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import Markdown from '../../components/Markdown';
import ScreenStatusBar from '../../components/ScreenStatusBar';
import { EmptyState, Screen, ScreenHeader, Skeleton, SkeletonGroup, SkeletonText, T } from '../../components/ui';
import { cachedLegalDoc, loadLegalDoc } from '../../lib/legal';
import { space } from '../../theme';
import { LOCALE, t } from '../../i18n';

const LEGAL_TITLES = {
  'kullanim-kosullari': t('Kullanım Koşulları'),
  'gizlilik-politikasi': t('Gizlilik Politikası'),
  'kvkk-aydinlatma-metni': t('KVKK Aydınlatma Metni'),
  'acik-riza-metni': t('Açık Rıza Metni'),
  'cerez-politikasi': t('Çerez Politikası'),
  'topluluk-kurallari': t('Topluluk Kuralları'),
  'hesap-silme': t('Hesap Silme'),
};

/** Yasal metin: Supabase'deki güncel sürüm (legal_documents), uygulama içinde gösterilir.
 *  Önbellekte varsa anında çizilir, arkada tazelenir. Web sitesine yönlendirme yoktur. */
export default function LegalDoc() {
  const { slug } = useLocalSearchParams();
  const key = typeof slug === 'string' ? slug : '';
  const [state, setState] = useState({ loading: true, doc: null, error: false });

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    if (!LEGAL_TITLES[key]) {
      setState({ loading: false, doc: null, error: true });
      return undefined;
    }
    setState((s) => ({ ...s, loading: !s.doc, error: false }));
    cachedLegalDoc(key).then((doc) => {
      if (alive && doc) setState((s) => (s.doc ? s : { loading: false, doc, error: false }));
    });
    loadLegalDoc(key)
      .then((doc) => alive && setState({ loading: false, doc, error: false }))
      .catch(() => alive && setState((s) => (s.doc ? { ...s, loading: false } : { loading: false, doc: null, error: true })));
    return () => {
      alive = false;
    };
  }, [key, attempt]);

  const title = state.doc?.title || LEGAL_TITLES[key] || t('Yasal metin');

  return (
    <Screen header={<ScreenHeader title={title} close sheet />}>
      {/* iOS sayfa kartı: kartın üstündeki koyu arka planda saat okunsun */}
      {Platform.OS === 'ios' ? <ScreenStatusBar style="light" /> : null}
      {state.loading ? (
        <SkeletonGroup style={styles.body}>
          <Skeleton width={140} height={12} />
          <Skeleton width="70%" height={22} style={{ marginTop: space.lg }} />
          <SkeletonText lines={5} style={{ marginTop: space.md }} />
          <Skeleton width="55%" height={20} style={{ marginTop: space.xl }} />
          <SkeletonText lines={4} style={{ marginTop: space.md }} />
          <SkeletonText lines={3} lastWidth="40%" style={{ marginTop: space.lg }} />
        </SkeletonGroup>
      ) : state.doc ? (
        <View style={styles.body}>
          <T v="caption" style={styles.meta}>
            {t('Sürüm {v}', { v: state.doc.version })} · {new Date(state.doc.published_at).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', year: 'numeric' })}
          </T>
          <Markdown
            source={state.doc.body_md}
            onLink={(href) => {
              const m = /^\/([a-z0-9-]+)\/?$/.exec(href);
              if (m && LEGAL_TITLES[m[1]]) router.push(`/legal/${m[1]}`);
              else if (/^(https:|mailto:|tel:)/.test(href)) Linking.openURL(href).catch(() => {});
            }}
          />
        </View>
      ) : (
        <EmptyState
          icon="file-text"
          title={t('Metin şu an yüklenemedi')}
          body={t('İnternet bağlantını kontrol edip tekrar dene.')}
          action={t('Tekrar dene')}
          onAction={() => {
            setState({ loading: true, doc: null, error: false });
            setAttempt((n) => n + 1);
          }}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { paddingVertical: space.huge, alignItems: 'center' },
  body: { paddingTop: space.sm },
  meta: { marginBottom: space.md },
});
