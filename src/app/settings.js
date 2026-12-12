import { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, Platform, StyleSheet, View } from 'react-native';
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
import { confirm } from '../lib/confirm';
import { aiConsentText, getAiConsent, setAiConsent } from '../lib/fal';
import PrefPickers from '../components/PrefPickers';
import { isEN, t } from '../i18n';

const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';

const LEGAL = [
  ['kullanim-kosullari', t('Kullanım Koşulları'), 'file-text'],
  ['gizlilik-politikasi', t('Gizlilik Politikası'), 'shield-check'],
  ['kvkk-aydinlatma-metni', t('KVKK Aydınlatma Metni'), 'shield'],
  ['acik-riza-metni', t('Açık Rıza ve Ticari İleti Metni'), 'scroll-text'],
  ['cerez-politikasi', t('Çerez Politikası'), 'cookie'],
  ['topluluk-kurallari', t('Topluluk Kuralları'), 'users'],
  ['hesap-silme', t('Hesap Silme Bilgilendirmesi'), 'user-x'],
];

const PREFS = [
  ['loyalty', t('Yaprak ve ödüller'), t('Kartına işlenen yapraklar, ücretsiz {urun}, hediyeler'), 'leaf'],
  ['game', t('Oyunlar'), t('Liderlik tablosu ve aylık ödül duyuruları'), 'trophy'],
  ['campaign', t('Kampanyalar'), t('Yeni ürünler, fırsatlar ve etkinlikler'), 'ticket-percent'],
];

const External = <Icon name="arrow-up-right" size={18} color={colors.textTertiary} />;

const ask = (title, message, confirmText, icon, destructive = true) => confirm({ title, message, confirmText, destructive, icon });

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

  // Fal için yapay zekâ izni (App Store 5.1.2(i)) — null: yükleniyor
  const [aiConsent, setAiConsentState] = useState(null);
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      getAiConsent().then((v) => alive && setAiConsentState(v));
      return () => {
        alive = false;
      };
    }, [])
  );
  const toggleAiConsent = async (v) => {
    if (saving) return;
    if (v) {
      const ok = await confirm({ title: t('Falın yapay zekâ ile yorumlanır'), message: aiConsentText(), confirmText: t('Kabul ediyorum'), icon: 'shield' });
      if (!ok) return;
    }
    setSaving('ai');
    const done = await setAiConsent(v);
    setSaving(null);
    if (!done) {
      toast.error(t('Kaydedilemedi'), t('Bağlantını kontrol edip tekrar dener misin?'));
      return;
    }
    setAiConsentState(v);
    if (!v) toast.info(t('Yapay zekâ izni geri alındı'), t('Fal baktırmak istediğinde izin yeniden sorulur.'));
  };

  const save = async (key, fn) => {
    if (saving) return;
    setSaving(key);
    try {
      await fn();
    } catch (e) {
      toast.error(t('Kaydedilemedi'), errorMessage(e));
    } finally {
      setSaving(null);
    }
  };

  const setPref = (k, v) => save(`pref:${k}`, () => updateProfile({ notification_prefs: { ...user.notificationPrefs, [k]: v } }));

  const setMarketing = async (v) => {
    if (!v) {
      const ok = await ask(t('Kampanya izni kapatılsın mı?'), t('Kampanya ve fırsat bildirimleri artık gönderilmez. Yaprak, ödül ve hesap bildirimlerin devam eder.'), (isEN ? 'Turn off' : 'Kapat'), 'bell-off', false);
      if (!ok) return;
    }
    save('marketing', async () => {
      await setMarketingConsent(v);
      if (v) toast.success(t('Teşekkürler'), t('Kampanyalardan ilk sen haberdar olacaksın.'));
      else toast.info(t('Kampanya izni kapatıldı'), t('Yaprak, ödül ve hesap bildirimlerin gelmeye devam eder.'));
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
      toast.success(t('Bildirimler açık'), t('Yaprak ve ödül haberleri telefonuna gelecek.'));
      return;
    }
    // İzin verilmedi mi, yoksa izin var ama cihaz kaydı mı olmadı?
    const granted = await Notifications.getPermissionsAsync().then((p) => p.granted).catch(() => false);
    if (granted) toast.error(t('Bildirimler açılamadı'), t('Birazdan tekrar dener misin?'));
    else toast.info(t('Bildirimler kapalı'), t('İstediğin zaman telefonunun Ayarlar bölümünden açabilirsin.'));
  };

  const logout = async () => {
    const ok = await ask(t('Çıkış yapılsın mı?'), t('Yaprakların ve ödüllerin hesabında kayıtlı kalır; tekrar giriş yaptığında hepsi seni bekliyor olacak.'), t('Çıkış yap'), 'log-out', false);
    if (!ok) return;
    await signOut();
    toast.info(t('Çıkış yapıldı'), t('Görüşmek üzere!'));
  };

  const removeAccount = async () => {
    const step1 = await ask(
      t('Hesabını silmek istiyor musun?'),
      fillItem(t('Huzur Kartın, yaprakların, ücretsiz {urun} hakların, kuponların, oyun skorların ve görüşlerin kalıcı olarak silinir. Bu işlem geri alınamaz.')),
      t('Devam et'),
      'user-x',
    );
    if (!step1) return;
    const step2 = await ask(t('Son onay'), t('Hesabın ve tüm verilerin şimdi kalıcı olarak silinecek. Emin misin?'), t('Hesabımı kalıcı olarak sil'), 'trash-2');
    if (!step2) return;
    setDeleting(true);
    try {
      await deleteAccount();
      toast.success(t('Hesabın silindi'), t('Serenity’de seni yine görmek isteriz.'));
    } catch (e) {
      toast.error(t('Hesap silinemedi'), e?.message || t('Birazdan tekrar dener misin?'));
    } finally {
      setDeleting(false);
    }
  };

  const spin = (key) => (saving === key ? <ActivityIndicator color={colors.primary} /> : null);

  return (
    <Screen title={t('Ayarlar')} kicker={t('Hesabın ve tercihlerin')} header={<ScreenHeader title={t('Ayarlar')} />}>
      <ListGroup tint="green" title={t('Profil')} style={styles.first}>
        <ListRow icon="user" title={user.fullName || t('Ad soyad')} subtitle={user.email || undefined} onPress={() => router.push('/edit-profile')} accessibilityHint={t('Profil bilgilerini düzenle')} />
      </ListGroup>

      <T v="overline" style={styles.groupTitle}>{t('Görünüm ve dil')}</T>
      <PrefPickers />

      <ListGroup
        tint="gold"
        title={t('Bildirimler')}
        style={styles.group}
        footer={
          Platform.OS === 'web'
            ? undefined
            : perm === 'granted'
              ? t('Telefon bildirimleri açık. Hangi konularda bildirim alacağını aşağıdan seçebilirsin.')
              : t('Telefon bildirimleri kapalı. Seçtiklerin yalnızca uygulamadaki Bildirimler kutusunda görünür.')
        }
      >
        {Platform.OS !== 'web' && perm !== 'granted' ? (
          <ListRow
            icon="bell-off"
            title={t('Telefon bildirimlerini aç')}
            subtitle={perm === 'denied' ? t('Telefon ayarlarından izin ver') : t('Ödül ve yaprak haberlerini kaçırma')}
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
        tint="sage"
        title={t('İzinler ve gizlilik')}
        style={styles.group}
        footer={t('Kampanya izni 6563 sayılı Kanun kapsamında ticari elektronik ileti onayıdır; isteğe bağlıdır ve istediğin an geri alabilirsin. Kapalıyken kampanya bildirimi gönderilmez.')}
      >
        <ListRow
          icon="megaphone"
          title={t('Kampanya ve fırsat izni')}
          subtitle={isEN ? (user.marketing ? 'On' : 'Off') : user.marketing ? 'Açık' : 'Kapalı'}
          right={spin('marketing') || <Switch value={user.marketing} onValueChange={setMarketing} label={t('Kampanya ve fırsat izni')} />}
        />
        <ListRow icon="scroll-text" title={t('Açık Rıza Metni')} onPress={() => router.push('/legal/acik-riza-metni')} />
        <ListRow
          icon="trophy"
          title={t('Liderlik tablosunda adım görünsün')}
          subtitle={user.showOnLeaderboard ? t('Adın kısaltılarak görünür (ör. Elif Y.)') : t('“Serenity üyesi” olarak görünürsün')}
          right={spin('leaderboard') || <Switch value={user.showOnLeaderboard} onValueChange={(v) => save('leaderboard', () => updateProfile({ show_on_leaderboard: v }))} label={t('Liderlik tablosunda adım görünsün')} />}
        />
        <ListRow
          icon="shield"
          title={t('Fal için yapay zekâ izni')}
          subtitle={t('Fal yorumu için adın, burcun ve tercihlerin OpenAI\'ye gönderilir')}
          right={spin('ai') || (aiConsent === null ? <ActivityIndicator color={colors.textTertiary} /> : <Switch value={aiConsent} onValueChange={toggleAiConsent} label={t('Fal için yapay zekâ izni')} />)}
        />
        <ListRow icon="user-x" title={t('Engellenen kişiler')} subtitle={t('Yorumlarda engellediklerin')} onPress={() => router.push('/blocked')} />
      </ListGroup>

      <ListGroup tint="sage" title={t('Cihaz')} style={styles.group}>
        <ListRow
          icon={muted ? 'volume-x' : 'volume-2'}
          title={t('Ses')}
          subtitle={t('Oyun ve ödül sesleri')}
          right={<Switch value={!muted} onValueChange={(v) => useAppStore.getState().setPrefs({ muted: !v })} label={t('Ses')} />}
        />
        <ListRow
          icon="vibrate"
          title={t('Titreşim')}
          subtitle={t('Dokunsal geri bildirim')}
          right={<Switch value={!!haptics} onValueChange={(v) => useAppStore.getState().setPrefs({ haptics: v })} label={t('Titreşim')} />}
        />
      </ListGroup>

      <ListGroup tint="coffee" title={t('Yasal')} style={styles.group}>
        {LEGAL.map(([slug, title, icon]) => (
          <ListRow key={slug} icon={icon} title={title} onPress={() => router.push(`/legal/${slug}`)} />
        ))}
      </ListGroup>

      {business.instagramUrl ? (
        <ListGroup tint="gold" title={t('Bize ulaş')} style={styles.group}>
          <ListRow
            icon="instagram"
            title="Instagram"
            subtitle={business.instagram ? `@${business.instagram}` : undefined}
            chevron={false}
            right={External}
            onPress={() => Linking.openURL(business.instagramUrl).catch(() => {})}
            accessibilityHint={t("Instagram'da açılır")}
          />
        </ListGroup>
      ) : null}

      <ListGroup tint="green" title={t('Hesap')} style={styles.group}>
        <ListRow icon="log-out" title={t('Çıkış yap')} chevron={false} onPress={logout} accessibilityHint={t('Onay istenir')} />
        <ListRow
          icon="trash-2"
          title={t('Hesabımı sil')}
          subtitle={t('Tüm verilerin kalıcı olarak silinir')}
          destructive
          chevron={false}
          right={deleting ? <ActivityIndicator color={colors.danger} /> : null}
          onPress={deleting ? undefined : removeAccount}
          accessibilityHint={t('İki adımlı onay istenir')}
        />
      </ListGroup>

      <View style={styles.footer}>
        <T v="caption" style={{ textAlign: 'center' }}>
          {business.name || 'Serenity Cafe'} · {t('Sürüm {v}', { v: APP_VERSION })}
          {user.memberCode ? ` · ${t('Üye No {code}', { code: user.memberCode })}` : ''}
        </T>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  first: { marginTop: space.sm },
  group: { marginTop: space.xl },
  groupTitle: { marginTop: space.xl, marginBottom: space.xs, marginLeft: space.xxs },
  footer: { marginTop: space.xxl, alignItems: 'center' },
});
