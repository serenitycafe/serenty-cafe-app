// Günlük görev kartı (Koordinat config/quests.js + ana sayfa görev kartı).
// Bugün: 1 fal çek + 1 ödül ürünü (kahve) al (yaprak) + 1 oyun oyna → panelde belirlenen kadar fal kredisi.
// Üç koşul da sunucuda doğrulanır (get_quest_status / claim_daily_quest); ödül günde bir kez.
// Panelde görev kapalıysa (quests.settings.enabled = false) ya da oturum yoksa çizilmez.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { colors, fonts, radius, space } from '../theme';
import { claimQuest, useQuestStatus } from '../lib/fal';
import { errorMessage } from '../lib/api';
import { toast } from '../lib/toast';
import { useApp } from '../state/AppState';
import { useLoyaltyItem } from '../lib/loyaltyItem';
import { Button, Icon, PressableScale, ProgressBar, T, haptic } from './ui';
import { t, tp } from '../i18n';

export default function DailyQuests({ style }) {
  const { user } = useApp();
  const { data, reload } = useQuestStatus();
  const [busy, setBusy] = useState(false);
  const item = useLoyaltyItem();
  if (!user?.id || !data || data.enabled === false) return null;

  const falOn = data.fal_enabled !== false;
  const tasks = [
    falOn && { key: 'fal', title: t('Bugün 1 fal çek'), icon: 'sparkles', done: data.fal_today > 0, href: '/fal' },
    { key: 'stamp', title: t('1 {name} al, yaprak kazan', { name: item.name }), icon: 'coffee', done: data.stamp_today > 0, href: '/qr' },
    { key: 'game', title: t('1 oyun oyna'), icon: 'gamepad-2', done: data.game_today > 0, href: '/games' },
  ].filter(Boolean);
  const doneCount = tasks.filter((q) => q.done).length;
  const allDone = doneCount === tasks.length;
  const reward = Number(data.reward_credits) || 0;

  async function claim() {
    setBusy(true);
    try {
      const r = await claimQuest();
      haptic('success');
      toast.success(r?.already ? t('Bugünün ödülü zaten alınmış') : tp(r?.reward ?? reward, '+{n} fal hakkı kazandın', 'You earned +{n} fortune credit', 'You earned +{n} fortune credits'), tp(r?.credits ?? 0, 'Toplam {n} fal kredin var.', 'You have {n} fortune credit in total.', 'You have {n} fortune credits in total.'));
      reload();
    } catch (e) {
      toast.error(t('Ödül alınamadı'), errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[styles.card, style]}>
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <T v="overline">{t('Günlük görev')}</T>
          <T v="headline" style={{ color: colors.textStrong, marginTop: 2 }}>
            {data.claimed_today ? t('Bugünü tamamladın') : reward > 0 ? tp(reward, 'Üçünü yap, +{n} fal hakkı kazan', 'Complete them all, earn +{n} fortune credit', 'Complete them all, earn +{n} fortune credits') : t('Bugünün görevleri')}
          </T>
        </View>
        <T v="subhead" style={{ color: colors.primary, fontFamily: fonts.bold }}>{`${doneCount}/${tasks.length}`}</T>
      </View>
      <ProgressBar value={doneCount / tasks.length} color={colors.accent} style={{ marginTop: space.sm }} label={t('Görev ilerlemesi')} />

      <View style={{ marginTop: space.sm }}>
        {tasks.map((q) => (
          <PressableScale
            key={q.key}
            onPress={() => !q.done && router.push(q.href)}
            scaleTo={q.done ? 1 : 0.98}
            hapticKind="select"
            accessibilityLabel={`${q.title}${q.done ? `, ${t('tamamlandı')}` : ''}`}
            accessibilityHint={q.done ? undefined : t('İlgili ekranı açar')}
            style={styles.task}
          >
            <View style={[styles.check, q.done && styles.checkDone]}>
              <Icon name={q.done ? 'check' : q.icon} size={16} color={q.done ? colors.textOnPrimary : colors.primary} strokeWidth={2.2} />
            </View>
            <T v="callout" style={[{ flex: 1, fontFamily: fonts.semibold }, q.done && { color: colors.textSecondary, textDecorationLine: 'line-through' }]}>
              {q.title}
            </T>
            {!q.done ? <Icon name="chevron-right" size={18} color={colors.textTertiary} /> : null}
          </PressableScale>
        ))}
      </View>

      {data.claimed_today ? (
        <View style={styles.claimed}>
          <Icon name="circle-check" size={18} color={colors.primary} />
          <T v="footnote" style={{ flex: 1, color: colors.primary }}>{t('Ödülün alındı. Yarın yeni görevler seni bekliyor.')}</T>
        </View>
      ) : allDone && reward > 0 ? (
        <Button title={tp(reward, 'Ödülü al · +{n} fal hakkı', 'Claim reward · +{n} fortune credit', 'Claim reward · +{n} fortune credits')} icon="gift" variant="accent" loading={busy} onPress={claim} style={{ marginTop: space.sm }} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, padding: space.md },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  task: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44, paddingVertical: 4 },
  check: { width: 30, height: 30, borderRadius: radius.pill, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  checkDone: { backgroundColor: colors.primary },
  claimed: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.sm, backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: space.sm },
});
