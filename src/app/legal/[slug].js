import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Platform, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import Markdown from '../../components/Markdown';
import ScreenStatusBar from '../../components/ScreenStatusBar';
import { Button, EmptyState, Screen, ScreenHeader, T } from '../../components/ui';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { colors, space } from '../../theme';

const LEGAL_TITLES = {
  'kullanim-kosullari': 'Kullanım Koşulları',
  'gizlilik-politikasi': 'Gizlilik Politikası',
  'kvkk-aydinlatma-metni': 'KVKK Aydınlatma Metni',
  'acik-riza-metni': 'Açık Rıza Metni',
  'cerez-politikasi': 'Çerez Politikası',
  'topluluk-kurallari': 'Topluluk Kuralları',
  'hesap-silme': 'Hesap Silme',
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
  const title = state.doc?.title || LEGAL_TITLES[key] || 'Yasal metin';

  return (
    <Screen header={<ScreenHeader title={title} close sheet />}>
      {/* iOS sayfa kartı: kartın üstündeki koyu arka planda saat okunsun */}
      {Platform.OS === 'ios' ? <ScreenStatusBar style="light" /> : null}
      {state.loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : state.doc ? (
        <View style={styles.body}>
          <T v="caption" style={styles.meta}>
            Sürüm {state.doc.version} · {new Date(state.doc.published_at).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })}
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
          title="Metin şu an yüklenemedi"
          body="İnternet bağlantını kontrol et ya da metnin güncel hâlini web sitemizde oku."
          action="Web sitesinde aç"
          onAction={() => Linking.openURL(webUrl).catch(() => {})}
        />
      )}
      {state.doc ? <Button title="Web sitesinde aç" variant="tertiary" icon="external-link" onPress={() => Linking.openURL(webUrl).catch(() => {})} style={{ marginTop: space.lg }} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { paddingVertical: space.huge, alignItems: 'center' },
  body: { paddingTop: space.sm },
  meta: { marginBottom: space.md },
});
