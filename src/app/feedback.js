import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Platform, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { colors, fonts, layout, radius, space } from '../theme';
import { errorMessage, rpc } from '../lib/api';
import { onRealtime, syncUser } from '../lib/session';
import { useChatPresence } from '../lib/chatPresence';
import { toast } from '../lib/toast';
import { relTime, useApp, useAppStore } from '../state/AppState';
import { Button, Chip, EmptyState, Icon, ListGroup, ListRow, Screen, ScreenHeader, SegmentedControl, Switch, T, Tag, TextField, haptic } from '../components/ui';

const TOPICS = ['Kahve lezzeti', 'Tatlı & yemek', 'Hizmet', 'Ortam & müzik', 'Temizlik', 'Fiyat', 'Uygulama'];
const MOOD = ['Hiç memnun değilim', 'Beklentimin altında', 'Fena değil', 'Çok memnunum', 'Bayıldım'];
const MAX = 1000;
const STATUS = { open: { label: 'İletildi', tone: 'neutral' }, answered: { label: 'Yanıtlandı', tone: 'accent' }, closed: { label: 'Kapandı', tone: 'neutral' } };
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
      accessibilityLabel="Puan"
      accessibilityValue={{ min: 0, max: 5, now: value, text: value ? `${value} / 5, ${MOOD[value - 1]}` : 'Puan seçilmedi' }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => set(value + (e.nativeEvent.actionName === 'increment' ? 1 : -1))}
    >
      <View style={styles.leaves}>
        {[1, 2, 3, 4, 5].map((n) => {
          const on = n <= value;
          return (
            <Pressable key={n} onPress={() => set(n)} style={styles.leafBtn} accessibilityLabel={`${n} yaprak`} accessibilityRole="radio" accessibilityState={{ checked: n === value }}>
              <Animated.View style={{ transform: [{ scale: scales[n - 1] }] }}>
                <Icon name="leaf" size={32} color={on ? colors.accentText : colors.textTertiary} fill={on ? colors.accent : 'none'} strokeWidth={1.5} />
              </Animated.View>
            </Pressable>
          );
        })}
      </View>
      <T v="subhead" style={[styles.mood, !value && styles.moodEmpty]}>{value ? MOOD[value - 1] : 'Yaprağa dokunarak puanla'}</T>
    </View>
  );
}

/* ------------------------------------------------- geçmiş görüşler
   kind 'admin': Serenity ekibinin panelden başlattığı konuşma (puan yok).
   Açık sohbette anlık durum (lib/chatPresence): panelde ekip bu sohbeti açtıysa
   "Serenity ekibi çevrimiçi", yazıyorsa "Serenity ekibi yazıyor…". */
function Thread({ t, open, onToggle, onReplied }) {
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const isAdmin = t.kind === 'admin';
  const st = isAdmin ? { label: t.status === 'closed' ? 'Kapandı' : 'Mesaj', tone: t.status === 'closed' ? 'neutral' : 'accent' } : STATUS[t.status] || STATUS.open;
  const first = t.messages.find((m) => m.sender === 'user');
  const live = useChatPresence(open ? t.id : null, 'user');

  const send = async () => {
    const body = reply.trim();
    if (!body || busy) return;
    live.stopTyping();
    setBusy(true);
    try {
      const r = await rpc('feedback_user_reply', { p_thread: t.id, p_body: body });
      if (r?.ok) {
        haptic('success');
        setReply('');
        onReplied();
      } else {
        haptic('error');
        toast.error('Gönderilemedi', r?.code === 'rate_limited' ? 'Kısa sürede çok fazla mesaj gönderdin. Biraz sonra tekrar dene.' : 'Bu görüşme kapatılmış olabilir.');
      }
    } catch (e) {
      toast.error('Gönderilemedi', errorMessage(e));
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
        accessibilityLabel={`${isAdmin ? 'Serenity ekibinden mesaj' : `${t.rating} yapraklık görüş`}, ${st.label}${t.unread ? ', yeni yanıt var' : ''}. ${relTime(t.last_message_at)}`}
        style={styles.threadHead}
      >
        <View style={styles.threadLeaves}>
          {isAdmin ? (
            <Icon name="mail" size={16} color={colors.primary} />
          ) : (
            <>
              <Icon name="leaf" size={16} color={colors.accentText} fill={colors.accent} />
              <T v="subhead" style={{ color: colors.textStrong }}>{t.rating}/5</T>
            </>
          )}
        </View>
        <View style={{ flex: 1 }}>
          <T v="callout" numberOfLines={open ? undefined : 1} style={styles.threadTitle}>
            {isAdmin ? 'Serenity ekibinden mesaj' : first?.body || (t.topics?.length ? t.topics.join(', ') : 'Puan')}
          </T>
          <T v="caption">{relTime(t.last_message_at)}</T>
        </View>
        {t.unread ? <View style={styles.unreadDot} /> : null}
        <Tag label={st.label} tone={st.tone} />
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textSecondary} />
      </Pressable>
      {open ? (
        <View style={styles.threadBody}>
          {live.peerHere ? (
            <View style={styles.live} accessibilityLiveRegion="polite">
              <View style={styles.liveDot} />
              <T v="caption" style={styles.liveText}>Serenity ekibi çevrimiçi</T>
            </View>
          ) : null}
          {!isAdmin && t.topics?.length ? <T v="caption" style={{ marginBottom: space.xs }}>Konu: {t.topics.join(', ')}</T> : null}
          {t.messages.map((m, i) => (
            <View key={m.id ?? i} style={[styles.msg, m.sender === 'staff' ? styles.msgStaff : styles.msgUser]}>
              <T v="caption" style={m.sender === 'staff' ? styles.msgWhoStaff : null}>{m.sender === 'staff' ? 'Serenity ekibi' : 'Sen'} · {relTime(m.at)}</T>
              <T v="callout" style={m.sender === 'staff' ? { color: colors.textOnInverse } : null}>{m.body}</T>
            </View>
          ))}
          {live.peerTyping ? (
            <T v="caption" style={styles.typing} accessibilityLiveRegion="polite">Serenity ekibi yazıyor…</T>
          ) : null}
          {t.status !== 'closed' ? (
            <View style={{ marginTop: space.sm }}>
              <TextField
                value={reply}
                onChangeText={(x) => {
                  setReply(x.slice(0, MAX));
                  live.onDraftChange(x);
                }} placeholder="Yanıt yaz…" multiline maxLength={MAX} inputStyle={styles.replyInput} accessibilityLabel="Yanıtın" />
              <Button title="Yanıtla" icon="send" small variant="secondary" onPress={send} loading={busy} disabled={!reply.trim()} style={{ marginTop: space.xs, alignSelf: 'flex-end' }} />
            </View>
          ) : (
            <T v="footnote" style={{ marginTop: space.sm }}>Bu görüşme kapatıldı. Yeni bir konu için yeni görüş gönderebilirsin.</T>
          )}
        </View>
      ) : null}
    </View>
  );
}

function MyFeedback({ threads, loading, error, reload, onNew }) {
  const [openId, setOpenId] = useState(null);
  const toggle = (t) => {
    const next = openId === t.id ? null : t.id;
    setOpenId(next);
    if (next && t.unread) {
      rpc('feedback_mark_read', { p_thread: t.id })
        .then(() => {
          reload();
          syncUser({ force: true, quiet: true });
        })
        .catch(() => {});
    }
  };
  if (loading && !threads) {
    return (
      <View style={{ paddingVertical: space.huge, alignItems: 'center' }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }
  if (error && !threads?.length) {
    return <EmptyState icon="wifi-off" title="Mesajlar yüklenemedi" body="İnternet bağlantını kontrol edip tekrar dene." action="Tekrar dene" onAction={reload} style={styles.success} />;
  }
  if (!threads?.length) {
    return <EmptyState icon="message-square-text" title="Henüz görüş göndermedin" body="Önerini, isteğini ya da teşekkürünü bize yaz; her mesajı okuyoruz." action="Görüş yaz" onAction={onNew} style={styles.success} />;
  }
  return (
    <View style={{ marginTop: space.lg, gap: space.sm }}>
      {threads.map((t) => (
        <Thread key={t.id} t={t} open={openId === t.id} onToggle={() => toggle(t)} onReplied={reload} />
      ))}
      <T v="footnote" style={styles.retention}>Mesajlar 30 gün saklanır, sonra otomatik silinir.</T>
    </View>
  );
}

export default function Feedback() {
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
  const toggle = (t) => setTopics((p) => (p.includes(t) ? p.filter((x) => x !== t) : [...p, t]));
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
      setRatingError('Göndermeden önce bir puan seç.');
      return;
    }
    setLoading(true);
    try {
      const r = await rpc('feedback_create', { p_rating: rating, p_topics: topics, p_body: text.trim() || null, p_callback: callMe && hasPhone });
      if (!r?.ok) {
        haptic('error');
        toast.error('Gönderilemedi', r?.code === 'rate_limited' ? 'Kısa sürede çok fazla görüş gönderdin. Biraz sonra tekrar dene.' : 'Lütfen bilgileri kontrol et.');
        return;
      }
      haptic('success');
      setSent(true);
      load();
      syncUser({ force: true, quiet: true });
    } catch (e) {
      haptic('error');
      toast.error('Gönderilemedi', errorMessage(e));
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

  const seg = (
    <SegmentedControl
      value={tab}
      onChange={setTab}
      style={{ marginTop: space.xs }}
      options={[
        { value: 'new', label: 'Yeni görüş' },
        { value: 'mine', label: unreadFeedback > 0 ? `Mesajlarım (${unreadFeedback})` : 'Mesajlarım' },
      ]}
    />
  );

  if (tab === 'mine') {
    return (
      <Screen
        header={<ScreenHeader title="Görüş & öneri" />}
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
      <Screen header={<ScreenHeader title="Görüş & öneri" />}>
        {seg}
        <EmptyState
          icon="circle-check"
          title={user.firstName ? `Teşekkürler, ${user.firstName}` : 'Teşekkürler'}
          body={callMe && hasPhone ? 'Görüşün Serenity ekibine ulaştı. En kısa sürede seni arayacağız.' : 'Görüşün Serenity ekibine ulaştı. Yanıtımızı Mesajlarım bölümünde görebilirsin.'}
          action="Mesajlarımı gör"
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
      header={<ScreenHeader title="Görüş & öneri" />}
      footer={<Button title="Gönder" icon="send" onPress={submit} loading={loading} accessibilityHint={rating ? undefined : 'Önce puan seçmelisin'} />}
    >
      {seg}
      <T v="title" accessibilityRole="header" style={styles.title}>Son ziyaretin nasıldı?</T>
      <T v="callout" style={styles.lead}>Fikirlerin Serenity'yi daha huzurlu bir yer yapıyor.</T>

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
        <T v="subhead" style={styles.label}>Konu</T>
        <T v="footnote" style={styles.labelHint}>Birden fazla seçebilirsin</T>
        <View style={styles.chips}>
          {[...TOPICS, ...topics.filter((t) => !TOPICS.includes(t))].map((t) => (
            <Chip key={t} label={t} active={topics.includes(t)} onPress={() => toggle(t)} />
          ))}
        </View>
      </View>

      <View style={styles.block}>
        <TextField
          label="Mesajın"
          value={text}
          onChangeText={(t) => setText(t.slice(0, MAX))}
          multiline
          maxLength={MAX}
          placeholder="Bir tatlı önerisi, müzik isteği ya da teşekkür…"
          inputStyle={styles.textarea}
          accessibilityHint={`En fazla ${MAX} karakter`}
        />
        <T v="caption" style={[styles.counter, near && { color: colors.danger }]} accessibilityLabel={`${text.length} / ${MAX} karakter`}>
          {text.length}/{MAX}
        </T>
      </View>

      <ListGroup style={styles.block} footer={hasPhone ? 'Numaran yalnızca bu görüş için kullanılır.' : 'Aranmak istersen önce profiline telefon numaranı ekle.'}>
        {hasPhone ? (
          <ListRow icon="phone" title="Beni arayın" subtitle={`${user.phone} numarasından dönüş yapalım`} right={<Switch value={callMe} onValueChange={setCallMe} label="Beni arayın" />} />
        ) : (
          <ListRow icon="phone" title="Telefon numarası ekle" subtitle="Dönüş yapabilmemiz için" onPress={() => router.push('/edit-profile')} />
        )}
      </ListGroup>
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
