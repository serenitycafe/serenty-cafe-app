import { useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { colors, fonts, radius, space } from '../theme';
import { GIFT_NOTE_MAX } from '../data/catalog';
import { giftFreeCoffee, lookupMember, useApp } from '../state/AppState';
import { useCatalogStore } from '../state/catalog';
import { errorMessage } from '../lib/api';
import { capTr, fillItem, useLoyaltyItem } from '../lib/loyaltyItem';
import { formatMemberCode } from '../components/LoyaltyCard';
import { Avatar, Button, Icon, IconBadge, PressableScale, Screen, ScreenHeader, T, TextField, haptic } from '../components/ui';
import Celebrate from '../components/Celebrate';

const ERR = {
  invalid: 'Üye numarası 6 haneli olmalı.',
  not_found: 'Bu numarayla kayıtlı bir üye bulunamadı. Numarayı kontrol et.',
  own: 'Kendi üye numarana hediye gönderemezsin.',
  no_reward: 'Gönderebileceğin ücretsiz {urun.poss2} kalmadı.',
  rate_limited: 'Çok fazla deneme yaptın. Biraz sonra tekrar dene.',
  disabled: '{Urun} hediye etme şu an kapalı.',
};

// Ücretsiz ödül ürününü (kahve) bir arkadaşa, 6 haneli üye numarasıyla hediye etme.
// 1) numara → lookup_member (alıcının kısa adı) 2) onay → gift_free_coffee
export default function Gift() {
  const { freeCoffees, giftRecipients, user } = useApp();
  const giftEnabled = useCatalogStore((c) => c.giftEnabled);
  const goal = useCatalogStore((c) => c.stampGoal);
  const item = useLoyaltyItem();
  const [code, setCode] = useState('');
  const [error, setError] = useState(null);
  const [recipient, setRecipient] = useState(null); // { name, member_code }
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(null);

  const none = freeCoffees <= 0 && !sent;
  const closed = !giftEnabled;

  const fail = (msg) => {
    haptic('error');
    setError(msg);
    AccessibilityInfo.announceForAccessibility?.(msg);
  };

  const lookup = async (raw = code) => {
    const c = raw.replace(/\D/g, '');
    if (c.length !== 6) return fail(fillItem(ERR.invalid, item));
    if (c === user.memberCode) return fail(fillItem(ERR.own, item));
    setError(null);
    setBusy(true);
    try {
      const r = await lookupMember(c);
      if (!r?.ok) return fail(fillItem(ERR[r?.code], item) || 'Üye bulunamadı.');
      setRecipient({ name: r.name, member_code: r.member_code });
      haptic('select');
    } catch (e) {
      fail(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const send = async () => {
    if (!recipient) return;
    setBusy(true);
    try {
      const r = await giftFreeCoffee(recipient.member_code, note.trim());
      if (!r?.ok) {
        fail(fillItem(ERR[r?.code], item) || 'Hediye gönderilemedi.');
        if (r?.code === 'not_found' || r?.code === 'own') setRecipient(null);
        return;
      }
      haptic('success');
      setSent({ name: r.receiver || recipient.name });
    } catch (e) {
      fail(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const pickRecent = (m) => {
    setCode(m.member_code);
    setRecipient({ name: m.name, member_code: m.member_code });
    setError(null);
    haptic('select');
  };

  const first = recipient?.name?.split(' ')[0];
  const disabledAll = none || closed;

  return (
    <View style={{ flex: 1 }}>
      <Screen
        keyboard
        header={<ScreenHeader title={`Arkadaşına ${item.name} gönder`} close />}
        footer={
          disabledAll ? null : recipient ? (
            <Button title={`${capTr(item.acc)} gönder · ${first}`} icon="send" onPress={send} loading={busy} accessibilityHint={`Ücretsiz ${item.poss2} hediye olarak gönderilir`} />
          ) : (
            <Button title="Üyeyi bul" icon="search" onPress={() => lookup()} loading={busy} disabled={code.replace(/\D/g, '').length !== 6} />
          )
        }
      >
        <View style={styles.intro}>
          <IconBadge name="hand-heart" size={56} bg={colors.accentSoft} color={colors.accentText} radiusV={radius.lg} />
          <T v="title" accessibilityRole="header" style={styles.title}>{`Bir ${item.name} de senden olsun`}</T>
          <T v="callout" style={styles.lead}>
            Ücretsiz {item.poss2_acc} bir arkadaşına hediye et. {capTr(item.name)} arkadaşının Huzur Kartına tanımlanır; Serenity&apos;ye geldiğinde kasadaki QR&apos;ı okutarak kullanır.
          </T>
          {disabledAll ? null : (
            <View style={styles.balance} accessible accessibilityLabel={`${freeCoffees} ücretsiz ${item.poss2} var`}>
              <Icon name="gift" size={15} color={colors.accentText} strokeWidth={2} />
              <T v="subhead" style={{ color: colors.accentText }}>{freeCoffees} ücretsiz {item.poss2} var</T>
            </View>
          )}
        </View>

        {closed ? (
          <View style={styles.notice} accessible accessibilityLiveRegion="polite">
            <Icon name="info" size={20} color={colors.textSecondary} />
            <T v="footnote" style={{ flex: 1, color: colors.text }}>{capTr(item.name)} hediye etme şu an kapalı. Ücretsiz {item.poss2_acc} kasada kendin kullanabilirsin.</T>
          </View>
        ) : none ? (
          <View style={styles.notice} accessible accessibilityLiveRegion="polite">
            <Icon name="info" size={20} color={colors.textSecondary} />
            <T v="footnote" style={{ flex: 1, color: colors.text }}>
              Şu an gönderebileceğin ücretsiz {item.poss2} yok. {goal} yaprak topladığında kartına bir {item.name} tanımlanır; onu buradan hediye edebilirsin.
            </T>
          </View>
        ) : null}

        {!disabledAll && recipient ? (
          <View style={styles.confirm} accessibilityLiveRegion="polite">
            <View style={styles.recipient}>
              <Avatar name={recipient.name} size={48} />
              <View style={{ flex: 1 }}>
                <T v="headline">{recipient.name}</T>
                <T v="footnote">Üye no · {formatMemberCode(recipient.member_code)}</T>
              </View>
              <Icon name="badge-check" size={22} color={colors.primary} />
            </View>
            <View style={styles.lines}>
              <View style={styles.line}>
                <T v="callout">Gönderilecek</T>
                <T v="callout" style={styles.strong}>1 ücretsiz {item.name}</T>
              </View>
              <View style={styles.line}>
                <T v="callout">Kalan hakkın</T>
                <T v="callout" style={styles.strong}>{Math.max(0, freeCoffees - 1)} {item.name}</T>
              </View>
            </View>
            <TextField
              label="Kısa bir not (isteğe bağlı)"
              placeholder={`Bugünkü ${item.name} benden!`}
              value={note}
              onChangeText={setNote}
              maxLength={GIFT_NOTE_MAX}
              helper={`${note.length}/${GIFT_NOTE_MAX} · Not arkadaşının bildiriminde görünür`}
            />
            {error ? <T v="footnote" style={styles.err}>{error}</T> : null}
            <Button title="Başka birine gönder" variant="tertiary" onPress={() => setRecipient(null)} disabled={busy} style={{ marginTop: space.xs }} />
          </View>
        ) : !disabledAll ? (
          <>
            <TextField
              label="Arkadaşının üye numarası"
              icon="id-card"
              placeholder="6 haneli numara"
              value={code}
              onChangeText={(v) => {
                setCode(v.replace(/\D/g, '').slice(0, 6));
                setError(null);
              }}
              onSubmitEditing={() => lookup()}
              keyboardType="number-pad"
              maxLength={6}
              autoCorrect={false}
              editable={!busy}
              error={error}
              helper="Arkadaşın üye numarasını uygulamada Kartım → Üye no bölümünde görebilir."
              inputStyle={styles.codeInput}
              style={styles.field}
            />
            {giftRecipients.length ? (
              <>
                <T v="overline" accessibilityRole="header" style={styles.groupTitle}>Son gönderdiklerin</T>
                <View style={styles.group}>
                  {giftRecipients.slice(0, 5).map((m, i) => (
                    <View key={m.member_code}>
                      {i > 0 ? <View style={styles.sep} /> : null}
                      <PressableScale onPress={() => pickRecent(m)} scaleTo={1} hapticKind="select" accessibilityLabel={`${m.name}, üye numarası ${m.member_code}`} style={styles.choice}>
                        <Avatar name={m.name} size={40} />
                        <View style={{ flex: 1 }}>
                          <T v="callout" style={styles.name}>{m.name}</T>
                          <T v="caption">Üye no · {formatMemberCode(m.member_code)}</T>
                        </View>
                        <Icon name="chevron-right" size={18} color={colors.textTertiary} />
                      </PressableScale>
                    </View>
                  ))}
                </View>
              </>
            ) : null}
          </>
        ) : null}
      </Screen>

      <Celebrate
        visible={!!sent}
        kind="gift"
        text={sent ? `${sent.name} ücretsiz ${item.name} hediyesini bir sonraki ziyaretinde kullanabilir.` : undefined}
        onClose={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  intro: { alignItems: 'flex-start', marginTop: space.xs },
  title: { marginTop: space.md },
  lead: { color: colors.textSecondary, marginTop: space.xs },
  balance: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: space.md, paddingHorizontal: space.sm, minHeight: 32, borderRadius: radius.pill, backgroundColor: colors.accentSoft },
  notice: { flexDirection: 'row', gap: space.sm, marginTop: space.lg, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surfaceMuted },
  groupTitle: { marginTop: space.xl, marginBottom: space.xs, marginLeft: space.xxs },
  group: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, overflow: 'hidden' },
  sep: { height: StyleSheet.hairlineWidth * 2, backgroundColor: colors.hairline, marginLeft: 68 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 64, paddingHorizontal: space.md, paddingVertical: space.sm },
  name: { fontFamily: fonts.semibold, color: colors.textStrong },
  field: { marginTop: space.lg },
  codeInput: { fontFamily: fonts.semibold, letterSpacing: 2 },
  confirm: { marginTop: space.lg, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, padding: space.md },
  recipient: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  lines: { marginVertical: space.md, paddingVertical: space.sm, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.hairline, gap: space.xs },
  line: { flexDirection: 'row', justifyContent: 'space-between' },
  strong: { fontFamily: fonts.bold, color: colors.textStrong },
  err: { color: colors.danger, marginTop: space.sm },
});
