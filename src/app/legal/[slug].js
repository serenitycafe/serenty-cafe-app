import { useEffect, useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import Markdown from '../../components/Markdown';
import ScreenStatusBar from '../../components/ScreenStatusBar';
import { Button, EmptyState, Screen, ScreenHeader, Skeleton, SkeletonGroup, SkeletonText, T } from '../../components/ui';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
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

const SITE = (process.env.EXPO_PUBLIC_SITE_URL || 'https://serenitycafetr.com').replace(/\/$/, '');

/** Yasal metin: sunucudaki güncel sürüm (legal_documents); erişilemezse web sitesindeki sayfa. */
export default function LegalDoc() {
  const { slug } = useLocalSearchParams();
  const key = typeof slug === 'string' ? slug : '';
  const [state, setState] = useState({ loading: true, doc: null, error: false });

  useEffect(() => {
    let alive = true;
    if (!isSupabaseConfigured || !LEGAL_TITLES[key]) {
      setState({ loading: false, doc: null, error: true });
      return undefined;
    }
    // RPC: şirket bilgileri (unvan, adres, e-posta…) panelden gelir ve metne yerleştirilmiş döner.
    supabase
      .rpc('legal_documents_public', { p_slug: key })
      .then(({ data, error }) => {
        const doc = Array.isArray(data) ? data[0] || null : null;
        if (alive) setState({ loading: false, doc, error: !!error || !doc });
      })
      .catch(() => alive && setState({ loading: false, doc: null, error: true }));
    return () => {
      alive = false;
    };
  }, [key]);

  const webUrl = `${SITE}/${key}/`;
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
              else if (/^(https?:|mailto:|tel:)/.test(href)) Linking.openURL(href).catch(() => {});
              else if (href.startsWith('/')) Linking.openURL(`${SITE}${href}`).catch(() => {});
            }}
          />
        </View>
      ) : (
        <EmptyState
          icon="file-text"
          title={t('Metin şu an yüklenemedi')}
          body={t('İnternet bağlantını kontrol et ya da metnin güncel hâlini web sitemizde oku.')}
          action={t('Web sitesinde aç')}
          onAction={() => Linking.openURL(webUrl).catch(() => {})}
        />
      )}
      {state.doc ? <Button title={t('Web sitesinde aç')} variant="tertiary" icon="external-link" onPress={() => Linking.openURL(webUrl).catch(() => {})} style={{ marginTop: space.lg }} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { paddingVertical: space.huge, alignItems: 'center' },
  body: { paddingTop: space.sm },
  meta: { marginBottom: space.md },
});
