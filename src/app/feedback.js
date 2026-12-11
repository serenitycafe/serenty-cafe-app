import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { colors, fonts, layout, radius, space } from '../theme';
import { errorMessage, rpc } from '../lib/api';
import { onRealtime, syncUser } from '../lib/session';
import { useChatPresence } from '../lib/chatPresence';
import { toast } from '../lib/toast';
import { relTime, useApp, useAppStore } from '../state/AppState';
import { Button, Chip, EmptyState, Icon, ListGroup, ListRow, Screen, ScreenHeader, SegmentedControl, Skeleton, SkeletonGroup, Switch, T, Tag, TextField, haptic } from '../components/ui';
import { t, tp } from '../i18n';

const TOPICS = ['Kahve lezzeti', 'Tatlı & yemek', 'Hizmet', 'Ortam & müzik', 'Temizlik', 'Fiyat', 'Uygulama'];
const MOOD = [t('Hiç memnun değilim'), t('Beklentimin altında'), t('Fena değil'), t('Çok memnunum'), t('Bayıldım')];
const MAX = 1000;
const STATUS = { open: { label: t('İletildi'), tone: 'neutral' }, answered: { label: t('Yanıtlandı'), tone: 'accent' }, closed: { label: t('Kapandı'), tone: 'neutral' } };
const ND = Platform.OS !== 'web';

/* ------------------------------------------------- yaprakla puanlama
   Ekran okuyucu için tek bir "adjustable" öğe: yukarı/aşağı kaydırma puanı değiştirir. */
function LeafRating({ value, onChange, error }) {
  const scales = useRef([0, 1, 2, 3, 4].map(() => new Animated.Value(1))).current;

  useEffect(() => {
    if (!value) return;
    // yalnızca seçilen yaprak kısa bir "dolma" hareketi yapar
    const s = scales[value - 1];
    s.setValue(0.8);
    Animated.spring(s, { toValue: 1, useNativeDriver: ND, speed: 20, bounciness: 12 }).start();
  }, [value, scales]);

  const set = (n) => {
    haptic('select');
    onChange(Math.max(1, Math.min(5, n)));
  };

  return (
    <View
      style={[styles.rating, !!error && styles.ratingError]}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={t('Puan')}
      accessibilityValue={{ min: 0, max: 5, now: value, text: value ? `${value} / 5, ${MOOD[value - 1]}` : t('Puan seçilmedi') }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => set(value + (e.nativeEvent.actionName === 'increment' ? 1 : -1))}
    >
      <View style={styles.leaves}>
        {[1, 2, 3, 4, 5].map((n) => {
          const on = n <= value;
          return (
            <Pressable key={n} onPress={() => set(n)} style={styles.leafBtn} accessibilityLabel={tp(n, '{n} yaprak', '{n} leaf', '{n} leaves')} accessibilityRole="radio" accessibilityState={{ checked: n === value }}>
              <Animated.View style={{ transform: [{ scale: scales[n - 1] }] }}>
                <Icon name="leaf" size={32} color={on ? colors.accentText : colors.textTertiary} fill={on ? colors.accent : 'none'} strokeWidth={1.5} />
              </Animated.View>
            </Pressable>
          );
        })}
      </View>
      <T v="subhead" style={[styles.mood, !value && styles.moodEmpty]}>{value ? MOOD[value - 1] : t('Yaprağa dokunarak puanla')}</T>
    </View>
  );
}

/* ------------------------------------------------- geçmiş görüşler
   kind 'admin': Serenity ekibinin panelden başlattığı konuşma (puan yok).
   Açık sohbette anlık durum (lib/chatPresence): panelde ekip bu sohbeti açtıysa
   "Serenity ekibi çevrimiçi", yazıyorsa "Serenity ekibi yazıyor…". */
function Thread({ th, open, onToggle, onReplied }) {
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const isAdmin = th.kind === 'admin';
  const st = isAdmin ? { label: th.status === 'closed' ? t('Kapandı') : t('Mesaj'), tone: th.status === 'closed' ? 'neutral' : 'accent' } : STATUS[th.status] || STATUS.open;
  const first = th.messages.find((m) => m.sender === 'user');
  const live = useChatPresence(open ? th.id : null, 'user');

  const send = async () => {
    const body = reply.trim();
    if (!body || busy) return;
    live.stopTyping();
    setBusy(true);
    try {
      const r = await rpc('feedback_user_reply', { p_thread: th.id, p_body: body });
      if (r?.ok) {
        haptic('success');
        setReply('');
        onReplied();
      } else {
        haptic('error');
        toast.error(t('Gönderilemedi'), r?.code === 'rate_limited' ? t('Kısa sürede çok fazla mesaj gönderdin. Biraz sonra tekrar dene.') : t('Bu görüşme kapatılmış olabilir.'));
      }
    } catch (e) {
      toast.error(t('Gönderilemedi'), errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.thread}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${isAdmin ? t('Serenity ekibinden mesaj') : tp(th.rating, '{n} yapraklık görüş', '{n}-leaf feedback', '{n}-leaf feedback')}, ${st.label}${th.unread ? t(', yeni yanıt var') : ''}. ${relTime(th.last_message_at)}`}
        style={styles.threadHead}
      >
        <View style={styles.threadLeaves}>
          {isAdmin ? (
            <Icon name="mail" size={16} color={colors.primary} />
          ) : (
            <>
              <Icon name="leaf" size={16} color={colors.accentText} fill={colors.accent} />
              <T v="subhead" style={{ color: colors.textStrong }}>{th.rating}/5</T>
            </>
          )}
        </View>
        <View style={{ flex: 1 }}>
          <T v="callout" numberOfLines={open ? undefined : 1} style={styles.threadTitle}>
            {isAdmin ? t('Serenity ekibinden mesaj') : first?.body || (th.topics?.length ? th.topics.map((x) => t(x)).join(', ') : t('Puan'))}
          </T>
          <T v="caption">{relTime(th.last_message_at)}</T>
        </View>
        {th.unread ? <View style={styles.unreadDot} /> : null}
        <Tag label={st.label} tone={st.tone} />
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textSecondary} />
      </Pressable>
      {open ? (
        <View style={styles.threadBody}>
          {live.peerHere ? (
            <View style={styles.live} accessibilityLiveRegion="polite">
              <View style={styles.liveDot} />
              <T v="caption" style={styles.liveText}>{t('Serenity ekibi çevrimiçi')}</T>
            </View>
          ) : null}
          {!isAdmin && th.topics?.length ? <T v="caption" style={{ marginBottom: space.xs }}>{t('Konu: {topics}', { topics: th.topics.map((x) => t(x)).join(', ') })}</T> : null}
          {th.messages.map((m, i) => (
            <View key={m.id ?? i} style={[styles.msg, m.sender === 'staff' ? styles.msgStaff : styles.msgUser]}>
              <T v="caption" style={m.sender === 'staff' ? styles.msgWhoStaff : null}>{m.sender === 'staff' ? t('Serenity ekibi') : t('Sen')} · {relTime(m.at)}</T>
              <T v="callout" style={m.sender === 'staff' ? { color: colors.textOnInverse } : null}>{m.body}</T>
            </View>
          ))}
          {live.peerTyping ? (
            <T v="caption" style={styles.typing} accessibilityLiveRegion="polite">{t('Serenity ekibi yazıyor…')}</T>
          ) : null}
          {th.status !== 'closed' ? (
            <View style={{ marginTop: space.sm }}>
              <TextField
                value={reply}
                onChangeText={(x) => {
                  setReply(x.slice(0, MAX));
                  live.onDraftChange(x);
                }} placeholder={t('Yanıt yaz…')} multiline maxLength={MAX} inputStyle={styles.replyInput} accessibilityLabel={t('Yanıtın')} />
              <Button title={t('Yanıtla')} icon="send" small variant="secondary" onPress={send} loading={busy} disabled={!reply.trim()} style={{ marginTop: space.xs, alignSelf: 'flex-end' }} />
            </View>
          ) : (
            <T v="footnote" style={{ marginTop: space.sm }}>{t('Bu görüşme kapatıldı. Yeni bir konu için yeni görüş gönderebilirsin.')}</T>
          )}
        </View>
      ) : null}
    </View>
  );
}

function MyFeedback({ threads, loading, error, reload, onNew }) {
  const [openId, setOpenId] = useState(null);
  const toggle = (th) => {
    const next = openId === th.id ? null : th.id;
    setOpenId(next);
    if (next && th.unread) {
      rpc('feedback_mark_read', { p_thread: th.id })
        .then(() => {
          reload();
          syncUser({ force: true, quiet: true });
        })
        .catch(() => {});
    }
  };
  if (loading && !threads) {
    return (
      <SkeletonGroup style={{ marginTop: space.lg, gap: space.sm }}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={{ padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surface, gap: 10 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Skeleton width={96} height={14} />
              <Skeleton width={64} height={22} radius={11} />
            </View>
            <Skeleton width="92%" height={13} />
            <Skeleton width="58%" height={13} />
          </View>
        ))}
      </SkeletonGroup>
    );
  }
  if (error && !threads?.length) {
    return <EmptyState icon="wifi-off" title={t('Mesajlar yüklenemedi')} body={t('İnternet bağlantını kontrol edip tekrar dene.')} action={t('Tekrar dene')} onAction={reload} style={styles.success} />;
  }
  if (!threads?.length) {
    return <EmptyState icon="message-square-text" title={t('Henüz görüş göndermedin')} body={t('Önerini, isteğini ya da teşekkürünü bize yaz; her mesajı okuyoruz.')} action={t('Görüş yaz')} onAction={onNew} style={styles.success} />;
  }
  return (
    <View style={{ marginTop: space.lg, gap: space.sm }}>
      {threads.map((th) => (
        <Thread key={th.id} th={th} open={openId === th.id} onToggle={() => toggle(th)} onReplied={reload} />
      ))}
      <T v="footnote" style={styles.retention}>{t('Mesajlar 30 gün saklanır, sonra otomatik silinir.')}</T>
    </View>
  );
}

// inTab: alt menüdeki "Değerlendir" sekmesi olarak (geri düğmesi yok, büyük başlık, gönder düğmesi içerikte)
export default function Feedback({ inTab = false } = {}) {
  const { user } = useApp();
  const unreadFeedback = useAppStore((x) => x.unreadFeedback);
  const [tab, setTab] = useState('new');
  const [rating, setRating] = useState(0);
  const [ratingError, setRatingError] = useState('');
  // ?topic=… ile açılırsa konu önceden seçili gelir (ör. Öğrenci Doğrulama ekranından "İşletmeyle iletişime geç").
  const { topic } = useLocalSearchParams();
  const [topics, setTopics] = useState(() => (typeof topic === 'string' && topic.trim() ? [topic.trim().slice(0, 30)] : []));
  const [text, setText] = useState('');
  const [callMe, setCallMe] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [threads, setThreads] = useState(null);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const toggle = (tp_) => setTopics((p) => (p.includes(tp_) ? p.filter((x) => x !== tp_) : [...p, tp_]));
  const hasPhone = !!user.phone;

  const load = useCallback(async () => {
    setListLoading(true);
    try {
      const rows = await rpc('my_feedback');
      setThreads(Array.isArray(rows) ? rows : []);
      setListError(false);
    } catch {
      setListError(true);
    } finally {
      setListLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    // Ekip yanıt verince (realtime) liste tazelenir.
    return onRealtime((table) => {
      if (table === 'feedback_threads') load();
    });
  }, [load]);

  // Yeni yanıt varsa doğrudan mesajlarla aç
  useEffect(() => {
    if (unreadFeedback > 0) setTab('mine');
    // yalnız ilk açılışta
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async () => {
    if (!rating) {
      haptic('error');
      setRatingError(t('Göndermeden önce bir puan seç.'));
      return;
    }
    setLoading(true);
    try {
      const r = await rpc('feedback_create', { p_rating: rating, p_topics: topics, p_body: text.trim() || null, p_callback: callMe && hasPhone });
      if (!r?.ok) {
        haptic('error');
        toast.error(t('Gönderilemedi'), r?.code === 'rate_limited' ? t('Kısa sürede çok fazla görüş gönderdin. Biraz sonra tekrar dene.') : t('Lütfen bilgileri kontrol et.'));
        return;
      }
      haptic('success');
      setSent(true);
      load();
      syncUser({ force: true, quiet: true });
    } catch (e) {
      haptic('error');
      toast.error(t('Gönderilemedi'), errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  const reset = () => {
    setSent(false);
    setRating(0);
    setTopics([]);
    setText('');
    setCallMe(false);
  };

  const shell = inTab
    ? { tabBar: true, title: t('Değerlendir'), kicker: t('Serenity Cafe'), lead: t('Deneyimini puanla, bize yaz; her mesajı okuyoruz.') }
    : { header: <ScreenHeader title={t('Görüş & öneri')} /> };
  const sendBtn = <Button title={t('Gönder')} icon="send" onPress={submit} loading={loading} accessibilityHint={rating ? undefined : t('Önce puan seçmelisin')} />;

  const seg = (
    <SegmentedControl
      value={tab}
      onChange={setTab}
      style={{ marginTop: space.xs }}
      options={[
        { value: 'new', label: t('Yeni görüş') },
        { value: 'mine', label: unreadFeedback > 0 ? `${t('Mesajlarım')} (${unreadFeedback})` : t('Mesajlarım') },
      ]}
    />
  );

  if (tab === 'mine') {
    return (
      <Screen
        {...shell}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={colors.primary}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
      >
        {seg}
        <MyFeedback threads={threads} loading={listLoading} error={listError} reload={load} onNew={() => setTab('new')} />
      </Screen>
    );
  }

  if (sent) {
    return (
      <Screen {...shell}>
        {seg}
        <EmptyState
          icon="circle-check"
          title={user.firstName ? t('Teşekkürler, {name}', { name: user.firstName }) : t('Teşekkürler')}
          body={callMe && hasPhone ? t('Görüşün Serenity ekibine ulaştı. En kısa sürede seni arayacağız.') : t('Görüşün Serenity ekibine ulaştı. Yanıtımızı Mesajlarım bölümünde görebilirsin.')}
          action={t('Mesajlarımı gör')}
          onAction={() => {
            reset();
            setTab('mine');
          }}
          style={styles.success}
        />
      </Screen>
    );
  }

  const near = text.length >= MAX - 50;

  return (
    <Screen
      keyboard
      {...shell}
      footer={inTab ? undefined : sendBtn}
    >
      {seg}
      <T v="title" accessibilityRole="header" style={styles.title}>{t('Son ziyaretin nasıldı?')}</T>
      <T v="callout" style={styles.lead}>{t("Fikirlerin Serenity'yi daha huzurlu bir yer yapıyor.")}</T>

      <LeafRating
        value={rating}
        error={ratingError}
        onChange={(n) => {
          setRating(n);
          if (ratingError) setRatingError('');
        }}
      />
      {ratingError ? (
        <View style={styles.err} accessibilityLiveRegion="polite">
          <Icon name="triangle-alert" size={14} color={colors.danger} />
          <T v="footnote" style={styles.errText}>{ratingError}</T>
        </View>
      ) : null}

      <View style={styles.block}>
        <T v="subhead" style={styles.label}>{t('Konu')}</T>
        <T v="footnote" style={styles.labelHint}>{t('Birden fazla seçebilirsin')}</T>
        <View style={styles.chips}>
          {[...TOPICS, ...topics.filter((x) => !TOPICS.includes(x))].map((x) => (
            <Chip key={x} label={t(x)} active={topics.includes(x)} onPress={() => toggle(x)} />
          ))}
        </View>
      </View>

      <View style={styles.block}>
        <TextField
          label={t('Mesajın')}
          value={text}
          onChangeText={(x) => setText(x.slice(0, MAX))}
          multiline
          maxLength={MAX}
          placeholder={t('Bir tatlı önerisi, müzik isteği ya da teşekkür…')}
          inputStyle={styles.textarea}
          accessibilityHint={t('En fazla {n} karakter', { n: MAX })}
        />
        <T v="caption" style={[styles.counter, near && { color: colors.danger }]} accessibilityLabel={t('{n} / {max} karakter', { n: text.length, max: MAX })}>
          {text.length}/{MAX}
        </T>
      </View>

      <ListGroup style={styles.block} footer={hasPhone ? t('Numaran yalnızca bu görüş için kullanılır.') : t('Aranmak istersen önce profiline telefon numaranı ekle.')}>
        {hasPhone ? (
          <ListRow icon="phone" title={t('Beni arayın')} subtitle={t('{phone} numarasından dönüş yapalım', { phone: user.phone })} right={<Switch value={callMe} onValueChange={setCallMe} label={t('Beni arayın')} />} />
        ) : (
          <ListRow icon="phone" title={t('Telefon numarası ekle')} subtitle={t('Dönüş yapabilmemiz için')} onPress={() => router.push('/edit-profile')} />
        )}
      </ListGroup>
      {inTab ? <View style={styles.block}>{sendBtn}</View> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { marginTop: space.xs },
  lead: { color: colors.textSecondary, marginTop: space.xxs },
  rating: { marginTop: space.xl, paddingVertical: space.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.hairline, alignItems: 'center' },
  ratingError: { borderColor: colors.danger },
  leaves: { flexDirection: 'row', gap: space.xs },
  leafBtn: { width: 52, height: 52, minWidth: layout.hit, alignItems: 'center', justifyContent: 'center' },
  mood: { marginTop: space.xxs, color: colors.textStrong },
  moodEmpty: { color: colors.textSecondary, fontFamily: fonts.medium },
  err: { flexDirection: 'row', alignItems: 'center', gap: space.xxs, marginTop: space.xs },
  errText: { color: colors.danger, flex: 1 },
  block: { marginTop: space.xl },
  label: { color: colors.text },
  labelHint: { marginBottom: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  textarea: { minHeight: 120, paddingTop: space.sm, paddingBottom: space.sm, textAlignVertical: 'top' },
  counter: { textAlign: 'right', marginTop: space.xxs },
  success: { marginTop: space.huge },
  thread: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, overflow: 'hidden' },
  threadHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, minHeight: layout.hit },
  threadLeaves: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  threadTitle: { color: colors.text, fontFamily: fonts.semibold },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary },
  threadBody: { paddingHorizontal: space.md, paddingBottom: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline, paddingTop: space.sm },
  msg: { borderRadius: radius.md, padding: space.sm, marginTop: space.xs, gap: 2, maxWidth: '92%' },
  msgUser: { backgroundColor: colors.surfaceMuted, alignSelf: 'flex-end' },
  msgStaff: { backgroundColor: colors.surfaceInverse, alignSelf: 'flex-start' },
  msgWhoStaff: { color: colors.accentOnInverse },
  replyInput: { minHeight: 72, paddingTop: space.sm, textAlignVertical: 'top' },
  live: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: space.xs },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success ?? colors.primary },
  liveText: { color: colors.primary, fontFamily: fonts.semibold },
  typing: { marginTop: space.xs, fontStyle: 'italic' },
  retention: { textAlign: 'center', marginTop: space.xs },
});
