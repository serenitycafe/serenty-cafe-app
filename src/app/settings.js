import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Platform, StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { router, useFocusEffect } from 'expo-router';

import { colors, space } from '../theme';
import { errorMessage } from '../lib/api';
import { registerPush } from '../lib/push';
import { signOut } from '../lib/session';
import { toast } from '../lib/toast';
import { fillItem } from '../lib/loyaltyItem';
import { deleteAccount } from '../services/account';
import { setMarketingConsent, updateProfile, useApp, useAppStore } from '../state/AppState';
import { useCatalog } from '../state/catalog';
import { Icon, ListGroup, ListRow, Screen, ScreenHeader, Switch, T } from '../components/ui';

const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';

const LEGAL = [
  ['kullanim-kosullari', 'Kullanım Koşulları', 'file-text'],
  ['gizlilik-politikasi', 'Gizlilik Politikası', 'shield-check'],
  ['kvkk-aydinlatma-metni', 'KVKK Aydınlatma Metni', 'shield'],
  ['acik-riza-metni', 'Açık Rıza ve Ticari İleti Metni', 'scroll-text'],
  ['cerez-politikasi', 'Çerez Politikası', 'cookie'],
  ['topluluk-kurallari', 'Topluluk Kuralları', 'users'],
  ['hesap-silme', 'Hesap Silme Bilgilendirmesi', 'user-x'],
];

const PREFS = [
  ['loyalty', 'Yaprak ve ödüller', 'Kartına işlenen yapraklar, ücretsiz {urun}, hediyeler', 'leaf'],
  ['game', 'Oyunlar', 'Liderlik tablosu ve aylık ödül duyuruları', 'trophy'],
  ['campaign', 'Kampanyalar', 'Yeni ürünler, fırsatlar ve etkinlikler', 'ticket-percent'],
];

const External = <Icon name="arrow-up-right" size={18} color={colors.textTertiary} />;

function confirm(title, message, okText, destructive = true) {
  return new Promise((resolve) => {
    if (Platform.OS === 'web') {
      resolve(!!globalThis.confirm?.(`${title}\n\n${message}`));
      return;
    }
    Alert.alert(title, message, [
      { text: 'Vazgeç', style: 'cancel', onPress: () => resolve(false) },
      { text: okText, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
    ]);
  });
}

/** Ayarlar: bildirim tercihleri, pazarlama izni, liderlik görünürlüğü, cihaz tercihleri, yasal metinler, çıkış, hesap silme. */
export default function Settings() {
  const { user, muted, haptics } = useApp();
  const { business } = useCatalog();
  const [saving, setSaving] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [perm, setPerm] = useState(null); // null | granted | denied | undetermined

  const readPerm = useCallback(() => {
    if (Platform.OS === 'web') return;
    Notifications.getPermissionsAsync()
      .then((p) => setPerm(p.granted ? 'granted' : p.canAskAgain === false ? 'denied' : 'undetermined'))
      .catch(() => {});
  }, []);
  useFocusEffect(readPerm);

  const save = async (key, fn) => {
    if (saving) return;
    setSaving(key);
    try {
      await fn();
    } catch (e) {
      toast.error('Kaydedilemedi', errorMessage(e));
    } finally {
      setSaving(null);
    }
  };

  const setPref = (k, v) => save(`pref:${k}`, () => updateProfile({ notification_prefs: { ...user.notificationPrefs, [k]: v } }));

  const setMarketing = async (v) => {
    if (!v) {
      const ok = await confirm('Kampanya izni kapatılsın mı?', 'Kampanya ve fırsat bildirimleri artık gönderilmez. Yaprak, ödül ve hesap bildirimlerin devam eder.', 'Kapat');
      if (!ok) return;
    }
    save('marketing', async () => {
      await setMarketingConsent(v);
      if (v) toast.success('Teşekkürler', 'Kampanyalardan ilk sen haberdar olacaksın.');
      else toast.info('Kampanya izni kapatıldı', 'Yaprak, ödül ve hesap bildirimlerin gelmeye devam eder.');
    });
  };

  const enablePush = async () => {
    if (perm === 'denied') {
      Linking.openSettings().catch(() => {});
      return;
    }
    const ok = await registerPush({ ask: true });
    readPerm();
    if (ok) {
      toast.success('Bildirimler açık', 'Yaprak ve ödül haberleri telefonuna gelecek.');
      return;
    }
    // İzin verilmedi mi, yoksa izin var ama cihaz kaydı mı olmadı?
    const granted = await Notifications.getPermissionsAsync().then((p) => p.granted).catch(() => false);
    if (granted) toast.error('Bildirimler açılamadı', 'Birazdan tekrar dener misin?');
    else toast.info('Bildirimler kapalı', 'İstediğin zaman telefonunun Ayarlar bölümünden açabilirsin.');
  };

  const logout = async () => {
    const ok = await confirm('Çıkış yap', 'Yaprakların ve ödüllerin hesabında kayıtlı kalır.', 'Çıkış yap');
    if (!ok) return;
    await signOut();
    toast.info('Çıkış yapıldı', 'Görüşmek üzere!');
  };

  const removeAccount = async () => {
    const step1 = await confirm(
      'Hesabını silmek istiyor musun?',
      fillItem('Huzur Kartın, yaprakların, ücretsiz {urun} hakların, kuponların, oyun skorların ve görüşlerin kalıcı olarak silinir. Bu işlem geri alınamaz.'),
      'Devam et',
    );
    if (!step1) return;
    const step2 = await confirm('Son onay', 'Hesabın ve tüm verilerin şimdi kalıcı olarak silinecek. Emin misin?', 'Hesabımı sil');
    if (!step2) return;
    setDeleting(true);
    try {
      await deleteAccount();
      toast.success('Hesabın silindi', 'Serenity’de seni yine görmek isteriz.');
    } catch (e) {
      Alert.alert('Hesap silinemedi', e?.message || 'Birazdan tekrar dener misin?');
    } finally {
      setDeleting(false);
    }
  };

  const spin = (key) => (saving === key ? <ActivityIndicator color={colors.primary} /> : null);

  return (
    <Screen header={<ScreenHeader title="Ayarlar" />}>
      <ListGroup title="Profil" style={styles.first}>
        <ListRow icon="user" title={user.fullName || 'Ad soyad'} subtitle={user.email || undefined} onPress={() => router.push('/edit-profile')} accessibilityHint="Profil bilgilerini düzenle" />
      </ListGroup>

      <ListGroup
        title="Bildirimler"
        style={styles.group}
        footer={
          Platform.OS === 'web'
            ? undefined
            : perm === 'granted'
              ? 'Telefon bildirimleri açık. Hangi konularda bildirim alacağını aşağıdan seçebilirsin.'
              : 'Telefon bildirimleri kapalı. Seçtiklerin yalnızca uygulamadaki Bildirimler kutusunda görünür.'
        }
      >
        {Platform.OS !== 'web' && perm !== 'granted' ? (
          <ListRow
            icon="bell-off"
            title="Telefon bildirimlerini aç"
            subtitle={perm === 'denied' ? 'Telefon ayarlarından izin ver' : 'Ödül ve yaprak haberlerini kaçırma'}
            onPress={enablePush}
          />
        ) : null}
        {PREFS.map(([k, title, subtitle, icon]) => (
          <ListRow
            key={k}
            icon={icon}
            title={title}
            subtitle={fillItem(subtitle)}
            right={spin(`pref:${k}`) || <Switch value={user.notificationPrefs?.[k] !== false} onValueChange={(v) => setPref(k, v)} label={title} />}
          />
        ))}
      </ListGroup>

      <ListGroup
        title="İzinler ve gizlilik"
        style={styles.group}
        footer="Kampanya izni 6563 sayılı Kanun kapsamında ticari elektronik ileti onayıdır; isteğe bağlıdır ve istediğin an geri alabilirsin. Kapalıyken kampanya bildirimi gönderilmez."
      >
        <ListRow
          icon="megaphone"
          title="Kampanya ve fırsat izni"
          subtitle={user.marketing ? 'Açık' : 'Kapalı'}
          right={spin('marketing') || <Switch value={user.marketing} onValueChange={setMarketing} label="Kampanya ve fırsat izni" />}
        />
        <ListRow icon="scroll-text" title="Açık Rıza Metni" onPress={() => router.push('/legal/acik-riza-metni')} />
        <ListRow
          icon="trophy"
          title="Liderlik tablosunda adım görünsün"
          subtitle={user.showOnLeaderboard ? 'Adın kısaltılarak görünür (ör. Elif Y.)' : '“Serenity üyesi” olarak görünürsün'}
          right={spin('leaderboard') || <Switch value={user.showOnLeaderboard} onValueChange={(v) => save('leaderboard', () => updateProfile({ show_on_leaderboard: v }))} label="Liderlik tablosunda adım görünsün" />}
        />
      </ListGroup>

      <ListGroup title="Cihaz" style={styles.group}>
        <ListRow
          icon={muted ? 'volume-x' : 'volume-2'}
          title="Ses"
          subtitle="Oyun ve ödül sesleri"
          right={<Switch value={!muted} onValueChange={(v) => useAppStore.getState().setPrefs({ muted: !v })} label="Ses" />}
        />
        <ListRow
          icon="vibrate"
          title="Titreşim"
          subtitle="Dokunsal geri bildirim"
          right={<Switch value={!!haptics} onValueChange={(v) => useAppStore.getState().setPrefs({ haptics: v })} label="Titreşim" />}
        />
      </ListGroup>

      <ListGroup title="Yasal" style={styles.group}>
        {LEGAL.map(([slug, title, icon]) => (
          <ListRow key={slug} icon={icon} title={title} onPress={() => router.push(`/legal/${slug}`)} />
        ))}
      </ListGroup>

      {business.instagramUrl ? (
        <ListGroup title="Bize ulaş" style={styles.group}>
          <ListRow
            icon="instagram"
            title="Instagram"
            subtitle={business.instagram ? `@${business.instagram}` : undefined}
            chevron={false}
            right={External}
            onPress={() => Linking.openURL(business.instagramUrl).catch(() => {})}
            accessibilityHint="Instagram'da açılır"
          />
        </ListGroup>
      ) : null}

      <ListGroup title="Hesap" style={styles.group}>
        <ListRow icon="log-out" title="Çıkış yap" chevron={false} onPress={logout} accessibilityHint="Onay istenir" />
        <ListRow
          icon="trash-2"
          title="Hesabımı sil"
          subtitle="Tüm verilerin kalıcı olarak silinir"
          destructive
          chevron={false}
          right={deleting ? <ActivityIndicator color={colors.danger} /> : null}
          onPress={deleting ? undefined : removeAccount}
          accessibilityHint="İki adımlı onay istenir"
        />
      </ListGroup>

      <View style={styles.footer}>
        <T v="caption" style={{ textAlign: 'center' }}>
          {business.name || 'Serenity Cafe'} · Sürüm {APP_VERSION}
          {user.memberCode ? ` · Üye No ${user.memberCode}` : ''}
        </T>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  first: { marginTop: space.sm },
  group: { marginTop: space.xl },
  footer: { marginTop: space.xxl, alignItems: 'center' },
});
