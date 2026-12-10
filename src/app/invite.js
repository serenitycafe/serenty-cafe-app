import { useEffect, useRef, useState } from 'react';
import { Pressable, Share, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { colors, fonts, layout, radius, space } from '../theme';
import { applyInviteCode, useApp } from '../state/AppState';
import { useCatalogStore } from '../state/catalog';
import { errorMessage } from '../lib/api';
import { toast } from '../lib/toast';
import { fillItem, useLoyaltyItem } from '../lib/loyaltyItem';
import { Avatar, Button, Icon, Screen, ScreenHeader, SectionHeader, T, TextField, haptic } from '../components/ui';

const SITE = (process.env.EXPO_PUBLIC_SITE_URL || 'https://serenitycafetr.com').replace(/\/$/, '');

const APPLY_ERR = {
  invalid: 'Bu davet kodu bulunamadı. Kodu kontrol et.',
  own: 'Kendi davet kodunu giremezsin.',
  already: 'Hesabında zaten bir davet kodu var.',
  too_late: 'Davet kodu yalnızca üyeliğin ilk günlerinde ve ilk {urun.abl} önce girilebilir.',
  rate_limited: 'Çok fazla deneme yaptın. Biraz sonra tekrar dene.',
};

export default function Invite() {
  const { user, invitees } = useApp();
  const referral = useCatalogStore((c) => c.referral);
  const reward = referral?.rewardStamps ?? 1;
  const item = useLoyaltyItem();
  const [copied, setCopied] = useState(false);
  const [friendCode, setFriendCode] = useState('');
  const [applyErr, setApplyErr] = useState(null);
  const [applying, setApplying] = useState(false);
  const timer = useRef(null);
  const code = user.inviteCode;
  const message = `Serenity Cafe uygulamasına katıl; üye olurken davet kodumu gir, ilk ${item.loc} ikimizin kartına da ${reward} yaprak eklensin. Davet kodum: ${code}\n${SITE}/uygulama/`;
  const rewarded = invitees.filter((i) => i.rewarded).length;
  const pending = invitees.length - rewarded;

  const STEPS = [
    { title: 'Kodunu paylaş', body: 'WhatsApp, Instagram ya da SMS ile arkadaşına gönder.' },
    { title: 'Arkadaşın üye olsun', body: `Kayıt olurken (ya da üyeliğinin ilk ${referral?.windowDays ?? 14} gününde) davet kodunu girmesi yeterli.` },
    { title: 'İkiniz de kazanın', body: `İlk ${item.loc} ikinizin kartına da ${reward} yaprak eklenir.` },
  ];

  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    if (!code) return;
    try {
      await Clipboard.setStringAsync(code);
      haptic('success');
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Kopyalanamadı', 'Kodu elle seçip kopyalayabilirsin.');
    }
  };

  const share = async () => {
    try {
      await Share.share({ message });
    } catch {
      copy();
    }
  };

  const apply = async () => {
    const c = friendCode.trim().toUpperCase();
    if (!/^SRN-[A-Z0-9]{6}$/.test(c)) {
      haptic('error');
      setApplyErr('Davet kodu SRN-XXXXXX biçiminde olmalı.');
      return;
    }
    setApplying(true);
    setApplyErr(null);
    try {
      const r = await applyInviteCode(c);
      if (!r?.ok) {
        haptic('error');
        setApplyErr(fillItem(APPLY_ERR[r?.code], item) || 'Kod uygulanamadı.');
        return;
      }
      haptic('success');
      setFriendCode('');
      toast.success('Davet kodu eklendi', `İlk ${item.loc} ikinizin kartına da ${reward} yaprak eklenecek.`);
    } catch (e) {
      setApplyErr(errorMessage(e));
    } finally {
      setApplying(false);
    }
  };

  return (
    <Screen header={<ScreenHeader title="Arkadaşını davet et" />}>
      <T v="title" accessibilityRole="header" style={styles.title}>Huzuru paylaş</T>
      <T v="callout" style={styles.lead}>Davet ettiğin her arkadaşın ilk {item.loc} ikinizin kartına da {reward} yaprak eklenir.</T>

      {/* Davet kodu */}
      <View style={styles.codeBox}>
        <View style={{ flex: 1 }}>
          <T v="overline">Davet kodun</T>
          <T v="title" selectable style={styles.code} accessibilityLabel={`Davet kodun: ${(code || '').split('').join(' ')}`}>{code || '—'}</T>
        </View>
        <Pressable
          onPress={copy}
          accessibilityRole="button"
          accessibilityLabel={copied ? 'Kopyalandı' : 'Davet kodunu kopyala'}
          accessibilityLiveRegion="polite"
          hitSlop={space.xxs}
          style={[styles.copyBtn, copied && styles.copyBtnDone]}
        >
          <Icon name={copied ? 'check' : 'copy'} size={16} color={copied ? colors.textOnPrimary : colors.primary} strokeWidth={2} />
          <T v="subhead" style={{ color: copied ? colors.textOnPrimary : colors.primary }}>{copied ? 'Kopyalandı' : 'Kopyala'}</T>
        </Pressable>
      </View>

      <Button title="Davet kodunu paylaş" icon="share-2" onPress={share} style={styles.share} accessibilityHint="Paylaşım menüsünü açar" />

      {/* Katılan arkadaşlar */}
      {invitees.length ? (
        <View style={styles.friends} accessible accessibilityLabel={`${invitees.length} arkadaşın katıldı. ${rewarded} davetten toplam ${rewarded * reward} yaprak kazandın.`}>
          <View style={styles.avatars}>
            {invitees.slice(0, 4).map((f, i) => (
              <View key={f.member_code || i} style={[styles.avatarRing, i > 0 && styles.avatarOverlap]}>
                <Avatar name={f.name} size={36} />
              </View>
            ))}
          </View>
          <View style={{ flex: 1 }}>
            <T v="callout" style={styles.strong}>{invitees.length} arkadaşın katıldı</T>
            <T v="footnote">{pending > 0 ? `${pending} kişinin ilk ${item.poss3} bekleniyor` : `Toplam ${rewarded * reward} yaprak kazandın`}</T>
          </View>
          <View style={styles.leafPill}>
            <Icon name="leaf" size={14} color={colors.accentText} strokeWidth={2} />
            <T v="subhead" style={{ color: colors.accentText }}>+{rewarded * reward}</T>
          </View>
        </View>
      ) : (
        <View style={styles.friends}>
          <Icon name="users" size={20} color={colors.textSecondary} />
          <T v="footnote" style={{ flex: 1 }}>Henüz davetinle katılan olmadı. Kodunu paylaş, ilk {item.loc} yaprakları kapın.</T>
        </View>
      )}

      {invitees.length ? (
        <View style={styles.list}>
          {invitees.slice(0, 20).map((f, i) => (
            <View key={f.member_code || i} style={styles.row}>
              <Avatar name={f.name} size={32} />
              <T v="callout" style={[styles.strong, { flex: 1 }]}>{f.name}</T>
              <T v="caption" style={{ color: f.rewarded ? colors.accentText : colors.textSecondary }}>{f.rewarded ? `+${reward} yaprak` : `İlk ${item.name} bekleniyor`}</T>
            </View>
          ))}
        </View>
      ) : null}

      {user.canApplyInvite ? (
        <>
          <SectionHeader title="Seni davet eden var mı?" style={styles.section} />
          <TextField
            label="Arkadaşının davet kodu"
            icon="user-plus"
            value={friendCode}
            onChangeText={(t) => {
              setFriendCode(t.toUpperCase());
              setApplyErr(null);
            }}
            placeholder="SRN-XXXXXX"
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={10}
            error={applyErr}
            helper={`İlk ${item.abl} önce girersen ikinize de yaprak.`}
            onSubmitEditing={apply}
          />
          <Button title="Kodu ekle" variant="secondary" onPress={apply} loading={applying} disabled={!friendCode.trim()} style={{ marginTop: space.sm }} />
        </>
      ) : null}

      {/* Nasıl çalışır: numaralı liste */}
      <SectionHeader title="Nasıl çalışır?" style={styles.section} />
      <View accessibilityRole="list">
        {STEPS.map((s, i) => (
          <View key={s.title} style={styles.step} accessible accessibilityLabel={`Adım ${i + 1}: ${s.title}. ${s.body}`}>
            <View style={styles.rail}>
              <View style={styles.num}>
                <T v="subhead" style={{ color: colors.primary }}>{i + 1}</T>
              </View>
              {i < STEPS.length - 1 ? <View style={styles.connector} /> : null}
            </View>
            <View style={[styles.stepBody, i < STEPS.length - 1 && { paddingBottom: space.lg }]}>
              <T v="callout" style={styles.strong}>{s.title}</T>
              <T v="footnote">{s.body}</T>
            </View>
          </View>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { marginTop: space.xs },
  lead: { color: colors.textSecondary, marginTop: space.xs },
  codeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginTop: space.xl,
    padding: space.md,
    paddingLeft: space.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.hairlineStrong,
    backgroundColor: colors.surface,
  },
  code: { letterSpacing: 1.5, marginTop: space.xxs },
  copyBtn: { flexDirection: 'row', alignItems: 'center', gap: space.xxs, minHeight: layout.hit, paddingHorizontal: space.sm, borderRadius: radius.md, backgroundColor: colors.primarySoft },
  copyBtnDone: { backgroundColor: colors.primary },
  share: { marginTop: space.md },
  friends: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.xl, paddingVertical: space.md, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.hairline },
  avatars: { flexDirection: 'row' },
  avatarRing: { borderRadius: radius.pill, borderWidth: 2, borderColor: colors.bg },
  avatarOverlap: { marginLeft: -space.sm },
  strong: { fontFamily: fonts.semibold, color: colors.textStrong },
  leafPill: { flexDirection: 'row', alignItems: 'center', gap: space.xxs, paddingHorizontal: space.sm, minHeight: 32, borderRadius: radius.pill, backgroundColor: colors.accentSoft },
  section: { marginTop: space.xxl },
  step: { flexDirection: 'row', gap: space.sm },
  rail: { alignItems: 'center', width: 32 },
  num: { width: 32, height: 32, borderRadius: radius.pill, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  connector: { flex: 1, width: 1, backgroundColor: colors.hairlineStrong, marginVertical: space.xxs },
  stepBody: { flex: 1, paddingTop: space.xxs },
  list: { marginTop: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.xs },
});
