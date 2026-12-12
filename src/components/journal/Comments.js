// Journal yazısının sonundaki soru + yorumlar + yanıtlar (Koordinat components/blog/CommentsSection.js
// uyarlaması, Serenity tasarım diliyle).
// • Herkes yorum yazabilir; yorum anında listede (en yeni üstte) görünür.
// • Yanıtlar tek seviye: her yorumun altında "Yanıtla"; yanıta yanıt aynı başlığa "@Ad S." ile eklenir.
//   Yanıtlar eskiden yeniye, girintili; 3'ten fazlaysa "N yanıtı gör" ile açılır.
// • Kişi kendi yorumunu yerinde düzenler ("düzenlendi" etiketi) ve onaylı siler.
// • İsim "Ad S." biçiminde gelir (sunucu maskeler). Hız sınırı sunucuda; mesajı aynen gösterilir.
// • Başkasının yorumu: "Şikayet et" (sebep seçilir; yorum şikayet edene bir daha gösterilmez, panele düşer)
//   ve "Engelle" (yazarın tüm yorumları gizlenir; Profil → Engellenen kişiler'den geri alınır).
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, fonts, radius, space } from '../../theme';
import { toast } from '../../lib/toast';
import { track } from '../../lib/analytics';
import { COMMENT_MAX, EVT, REPORT_REASONS, addComment, blockCommentAuthor, deleteComment, fetchComments, reportComment, timeAgo, updateComment } from '../../lib/journal';
import { Avatar, Icon, Skeleton, T, haptic } from '../ui';
import { choose, confirm } from '../../lib/confirm';
import { t, tp } from '../../i18n';

const PAGE = 30;
const REPLIES_PREVIEW = 3;
const AVATAR = 32;
const REPLY_AVATAR = 24;
const GAP = space.sm;

const mapById = (list, id, fn) =>
  (list || []).map((c) =>
    c.id === id ? fn(c) : c.replies?.some((r) => r.id === id) ? { ...c, replies: c.replies.map((r) => (r.id === id ? fn(r) : r)) } : c,
  );

function TextAction({ label, onPress, strong, disabled }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={10} accessibilityRole="button" style={{ marginRight: space.md, opacity: disabled ? 0.5 : 1 }}>
      <Text maxFontSizeMultiplier={1.3} style={[styles.action, strong && { color: colors.primary }]}>{label}</Text>
    </Pressable>
  );
}

/** Yazma kutusu — tek satırdan başlayıp uzayan alan, sağında gönder ikonu. */
function Composer({ placeholder, initial = '', autoFocus, small, onSend }) {
  const [text, setText] = useState(initial);
  const [sending, setSending] = useState(false);
  const busy = useRef(false);
  const canSend = text.trim().length > 0 && !sending;
  const h = small ? 40 : 44;

  const send = async () => {
    const body = text.trim();
    if (!body || busy.current) return;
    busy.current = true;
    setSending(true);
    const ok = await onSend(body);
    busy.current = false;
    setSending(false);
    if (ok) setText('');
  };

  return (
    <View>
      <View style={[styles.composer, { minHeight: h }]}>
        <TextInput
          value={text}
          onChangeText={(v) => setText(v.slice(0, COMMENT_MAX))}
          placeholder={placeholder}
          placeholderTextColor={colors.textTertiary}
          multiline
          autoFocus={autoFocus}
          maxLength={COMMENT_MAX}
          accessibilityLabel={placeholder}
          maxFontSizeMultiplier={1.4}
          style={[styles.input, { minHeight: h, fontSize: small ? 15 : 16, paddingVertical: small ? 10 : 11 }]}
        />
        <Pressable onPress={send} disabled={!canSend} accessibilityRole="button" accessibilityLabel={t('Gönder')} hitSlop={8} style={[styles.send, { height: h }]}>
          {sending ? (
            <ActivityIndicator color={colors.primary} size="small" />
          ) : (
            <View style={[styles.sendDot, { backgroundColor: canSend ? colors.primary : colors.hairlineStrong }]}>
              <Icon name="send" size={15} color={colors.textOnPrimary} strokeWidth={2} />
            </View>
          )}
        </Pressable>
      </View>
      {text.length > COMMENT_MAX - 150 ? <T v="caption" style={{ marginTop: 4, textAlign: 'right' }}>{text.length}/{COMMENT_MAX}</T> : null}
    </View>
  );
}

function InlineEdit({ c, onCancel, onSave }) {
  const [draft, setDraft] = useState(c.body);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    const body = draft.trim();
    if (!body || saving) return;
    if (body === c.body) return onCancel();
    setSaving(true);
    await onSave(c, body);
    setSaving(false);
  };
  return (
    <View style={{ marginTop: 4 }}>
      <TextInput
        value={draft}
        onChangeText={(v) => setDraft(v.slice(0, COMMENT_MAX))}
        multiline
        autoFocus
        maxLength={COMMENT_MAX}
        accessibilityLabel={t('Yorumu düzenle')}
        maxFontSizeMultiplier={1.4}
        style={[styles.input, styles.editInput]}
      />
      <View style={styles.actions}>
        <TextAction label={t('Vazgeç')} onPress={onCancel} disabled={saving} />
        {saving ? <ActivityIndicator size="small" color={colors.primary} /> : <TextAction label={t('Kaydet')} onPress={save} strong disabled={!draft.trim()} />}
      </View>
    </View>
  );
}

const CommentBody = memo(function CommentBody({ c, reply, editing, actions }) {
  return (
    <View style={{ flexDirection: 'row', paddingTop: reply ? space.xs : space.md }}>
      <Avatar name={c.author} size={reply ? REPLY_AVATAR : AVATAR} />
      <View style={{ flex: 1, marginLeft: GAP }}>
        <Text maxFontSizeMultiplier={1.3} numberOfLines={1}>
          <Text style={styles.author}>{c.author}</Text>
          <Text style={styles.time}>
            {'  '}
            {timeAgo(c.created_at)}
            {c.edited ? ` · ${t('düzenlendi')}` : ''}
          </Text>
        </Text>
        {editing ? (
          <InlineEdit c={c} onCancel={actions.onCancelEdit} onSave={actions.onSaveEdit} />
        ) : (
          <>
            <Text maxFontSizeMultiplier={1.4} selectable style={styles.body}>{c.body}</Text>
            <View style={styles.actions}>
              <TextAction label={t('Yanıtla')} onPress={() => actions.onReply(c)} />
              {c.mine ? <TextAction label={t('Düzenle')} onPress={() => actions.onEdit(c.id)} /> : null}
              {c.mine ? <TextAction label={t('Sil')} onPress={() => actions.onDelete(c)} /> : null}
              {!c.mine ? <TextAction label={t('Şikayet et')} onPress={() => actions.onReport(c)} /> : null}
              {!c.mine ? <TextAction label={t('Engelle')} onPress={() => actions.onBlock(c)} /> : null}
            </View>
          </>
        )}
      </View>
    </View>
  );
});

const CommentThread = memo(function CommentThread({ c, editingId, replyTo, actions }) {
  const replies = c.replies || [];
  const [expanded, setExpanded] = useState(false);
  const hidden = !expanded && replies.length > REPLIES_PREVIEW ? replies.length - REPLIES_PREVIEW : 0;
  const shown = hidden ? replies.slice(-REPLIES_PREVIEW) : replies;
  const replying = replyTo?.threadId === c.id;
  return (
    <View>
      <CommentBody c={c} editing={editingId === c.id} actions={actions} />
      {replies.length > 0 || replying ? (
        <View style={{ marginLeft: AVATAR + GAP }}>
          {hidden > 0 ? (
            <Pressable onPress={() => setExpanded(true)} hitSlop={6} accessibilityRole="button" style={styles.more}>
              <View style={styles.moreLine} />
              <Text style={styles.action}>{tp(hidden, '{n} yanıtı gör', 'View {n} reply', 'View {n} replies')}</Text>
            </Pressable>
          ) : null}
          {shown.map((r) => (
            <CommentBody key={r.id} c={r} reply editing={editingId === r.id} actions={actions} />
          ))}
          {replying ? (
            <View style={{ paddingTop: space.xs }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
                <T v="caption" numberOfLines={1} style={{ flex: 1 }}>{t('{name} kişisine yanıt veriyorsun', { name: replyTo.mention || c.author })}</T>
                <TextAction label={t('Vazgeç')} onPress={actions.onCancelReply} />
              </View>
              <Composer key={replyTo.key} small autoFocus initial={replyTo.mention ? `@${replyTo.mention} ` : ''} placeholder={t('Yanıtını yaz…')} onSend={(body) => actions.onSendReply(c.id, body)} />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
});

export default function Comments({ postId, question }) {
  const [comments, setComments] = useState(null); // null = yükleniyor
  const [count, setCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [replyTo, setReplyTo] = useState(null); // { threadId, mention, key }

  const load = useCallback(async () => {
    setFailed(false);
    const res = await fetchComments(postId);
    if (!res) {
      setFailed(true);
      setComments((c) => c ?? []);
      return;
    }
    setComments(res.items);
    setCount(Number(res.total) || 0);
    setHasMore(res.items.length >= PAGE);
  }, [postId]);

  useEffect(() => {
    setComments(null);
    setEditingId(null);
    setReplyTo(null);
    load();
  }, [load]);

  const loadMore = async () => {
    if (loadingMore || !comments?.length) return;
    setLoadingMore(true);
    const res = await fetchComments(postId, comments[comments.length - 1].created_at);
    setLoadingMore(false);
    if (!res) return;
    setComments((c) => [...c, ...res.items.filter((m) => !c.some((x) => x.id === m.id))]);
    setHasMore(res.items.length >= PAGE);
  };

  const sendComment = async (body) => {
    const res = await addComment(postId, body);
    if (res.error) {
      toast.error(res.error);
      return false;
    }
    haptic('success');
    setComments((c) => [{ ...res.comment, replies: [] }, ...(c || [])]);
    setCount((n) => n + 1);
    track(EVT.COMMENTED, { post_id: postId, length: body.length, reply: false });
    return true;
  };

  const actions = useRef({}).current;
  actions.onEdit = (id) => {
    setReplyTo(null);
    setEditingId(id);
  };
  actions.onCancelEdit = () => setEditingId(null);
  actions.onSaveEdit = async (c, body) => {
    const res = await updateComment(c.id, body);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    setComments((list) => mapById(list, c.id, (x) => ({ ...x, body: res.comment.body, edited: !!res.comment.edited })));
    setEditingId(null);
    haptic('select');
  };
  actions.onReply = (c) => {
    setEditingId(null);
    setReplyTo({ threadId: c.parent_id || c.id, mention: c.parent_id ? c.author : null, key: `${c.id}:${Date.now()}` });
    haptic('select');
  };
  actions.onCancelReply = () => setReplyTo(null);
  actions.onSendReply = async (threadId, body) => {
    const res = await addComment(postId, body, threadId);
    if (res.error) {
      toast.error(res.error);
      return false;
    }
    haptic('success');
    setComments((list) => (list || []).map((c) => (c.id === threadId ? { ...c, replies: [...(c.replies || []), res.comment] } : c)));
    setCount((n) => n + 1);
    setReplyTo(null);
    track(EVT.COMMENTED, { post_id: postId, length: body.length, reply: true });
    return true;
  };
  actions.onDelete = async (c) => {
    const replyCount = c.replies?.length || 0;
    const ok = await confirm({
      title: c.parent_id ? t('Yanıt silinsin mi?') : t('Yorum silinsin mi?'),
      message: !c.parent_id && replyCount ? tp(replyCount, 'Yorumun ve altındaki {n} yanıt kalıcı olarak silinecek.', 'Your comment and its {n} reply will be permanently deleted.', 'Your comment and its {n} replies will be permanently deleted.') : t('Kalıcı olarak silinecek.'),
      confirmText: t('Sil'),
      destructive: true,
      icon: 'trash-2',
    });
    if (!ok) return;
    if (!(await deleteComment(c.id))) return toast.error(t('Silinemedi'), t('İnternet bağlantını kontrol edip tekrar dene.'));
    toast.success(c.parent_id ? t('Yanıt silindi') : t('Yorum silindi'));
    setComments((list) =>
      c.parent_id
        ? (list || []).map((x) => (x.id === c.parent_id ? { ...x, replies: x.replies.filter((r) => r.id !== c.id) } : x))
        : (list || []).filter((x) => x.id !== c.id),
    );
    setCount((n) => Math.max(0, n - 1 - (c.parent_id ? 0 : replyCount)));
  };

  // Listeden bir yorumu (ve ana yorumsa yanıtlarını) çıkarır; sayacı düşürür.
  const dropComment = (c) => {
    const gone = 1 + (c.parent_id ? 0 : c.replies?.length || 0);
    setComments((list) =>
      c.parent_id
        ? (list || []).map((x) => (x.id === c.parent_id ? { ...x, replies: x.replies.filter((r) => r.id !== c.id) } : x))
        : (list || []).filter((x) => x.id !== c.id),
    );
    setCount((n) => Math.max(0, n - gone));
  };
  actions.onReport = async (c) => {
    const reason = await choose({
      title: t('Bu yorumu neden şikayet ediyorsun?'),
      message: t('Şikayetin ekibimize iletilir; bu yorumu bir daha görmezsin.'),
      icon: 'shield',
      options: REPORT_REASONS,
    });
    if (!reason) return;
    const res = await reportComment(c.id, reason);
    if (res.error) return toast.error(res.error);
    haptic('success');
    dropComment(c);
    toast.success(t('Şikayetin alındı'), t('Teşekkürler, ekibimiz inceleyecek.'));
  };
  actions.onBlock = async (c) => {
    const ok = await confirm({
      title: t('{name} engellensin mi?', { name: c.author }),
      message: t('Bu kişinin yorumlarını ve yanıtlarını artık görmezsin. Profil → Engellenen kişiler bölümünden geri alabilirsin.'),
      confirmText: t('Engelle'),
      destructive: true,
      icon: 'user-x',
    });
    if (!ok) return;
    const res = await blockCommentAuthor(c.id);
    if (res.error) return toast.error(res.error);
    haptic('success');
    toast.success(t('{name} engellendi', { name: c.author }));
    setEditingId(null);
    setReplyTo(null);
    load();
  };

  return (
    <View>
      <T v="title" accessibilityRole="header">{question}</T>
      <T v="footnote" style={{ marginTop: space.xxs }}>{t('Düşünceni yaz — yorumlar herkese açık.')}</T>
      <View style={{ marginTop: space.md }}>
        <Composer placeholder={t('Yorumunu yaz…')} onSend={sendComment} />
      </View>
      {/* App Store 1.2: kurallar görünür; uygunsuz içeriğe ve tacize sıfır tolerans */}
      <T v="footnote" style={styles.rules}>
        {t('Yorum yazarak Topluluk Kuralları\'nı kabul edersin. Hakaret, taciz ve uygunsuz içeriğe izin verilmez; şikâyet edilen yorumlar 24 saat içinde incelenir.')}{' '}
        <Text style={styles.rulesLink} onPress={() => router.push('/legal/topluluk-kurallari')} accessibilityRole="link">
          {t('Kuralları oku')}
        </Text>
      </T>

      <T v="overline" style={{ marginTop: space.xl }}>{count > 0 ? t('Yorumlar ({n})', { n: count }) : t('Yorumlar')}</T>
      {comments === null ? (
        <View accessibilityLabel={t('Yorumlar yükleniyor')}>
          {[0, 1].map((i) => (
            <View key={i} style={{ flexDirection: 'row', paddingTop: space.md, gap: GAP }}>
              <Skeleton width={AVATAR} height={AVATAR} radius={AVATAR / 2} />
              <View style={{ flex: 1, gap: 6 }}>
                <Skeleton width="38%" height={12} />
                <Skeleton width={i ? '60%' : '88%'} height={13} />
              </View>
            </View>
          ))}
        </View>
      ) : !comments.length ? (
        <T v="callout" style={{ marginTop: space.xs, color: colors.textSecondary }}>
          {failed ? t('Yorumlar yüklenemedi.') : t('Henüz yorum yok — ilk yorumu sen yaz.')}
        </T>
      ) : (
        comments.map((c) => <CommentThread key={c.id} c={c} editingId={editingId} replyTo={replyTo} actions={actions} />)
      )}
      {failed ? (
        <Pressable onPress={load} accessibilityRole="button" hitSlop={8} style={{ marginTop: space.xs }}>
          <Text style={styles.link}>{t('Tekrar dene')}</Text>
        </Pressable>
      ) : null}
      {hasMore ? (
        <Pressable onPress={loadMore} accessibilityRole="button" hitSlop={8} style={{ marginTop: space.sm, alignSelf: 'center' }}>
          <Text style={styles.link}>{loadingMore ? t('Yükleniyor…') : t('Daha fazla yorum')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  rules: { marginTop: space.xs, color: colors.textTertiary },
  rulesLink: { color: colors.primary, fontFamily: fonts.bold, textDecorationLine: 'underline' },
  composer: { flexDirection: 'row', alignItems: 'flex-end', backgroundColor: colors.surfaceMuted, borderRadius: radius.lg, paddingLeft: space.md, paddingRight: 4 },
  input: { flex: 1, maxHeight: 140, color: colors.text, fontFamily: fonts.medium, includeFontPadding: false, textAlignVertical: 'center' },
  editInput: { flex: 0, maxHeight: 160, backgroundColor: colors.surfaceMuted, borderRadius: radius.md, paddingHorizontal: space.sm, paddingVertical: 10, minHeight: 40, fontSize: 15 },
  send: { width: 40, alignItems: 'center', justifyContent: 'center' },
  sendDot: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  author: { fontFamily: fonts.bold, fontSize: 13.5, color: colors.textStrong },
  time: { fontFamily: fonts.medium, fontSize: 12, color: colors.textTertiary },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: colors.textEspresso, marginTop: 2 },
  actions: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  action: { fontFamily: fonts.bold, fontSize: 12.5, color: colors.textSecondary },
  more: { flexDirection: 'row', alignItems: 'center', paddingTop: space.xs },
  moreLine: { width: 24, height: 1, backgroundColor: colors.textTertiary, marginRight: 10, opacity: 0.6 },
  link: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
});
