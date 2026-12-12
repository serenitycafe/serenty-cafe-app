/**
 * Serenity Journal: yorumlar, okuma oturumu ölçümü ve ilgili yazılar (Koordinat config/blog.js +
 * hooks/useBlogReadSession.js uyarlaması).
 *
 * Sunucu: supabase/migrations/20261212100700_content_analytics_parity.sql
 *   post_comments_list / post_comment_add / post_comment_update / post_comment_delete
 * Şikayet ve engelleme: supabase/migrations/20261213120000_comment_reports_blocks.sql
 * Olaylar app_events'e gider (src/lib/analytics.js) ve panelde Analiz → Journal'ı besler:
 *   blog_list_viewed, blog_post_viewed, blog_scroll_depth, blog_post_read, blog_post_exit, blog_commented
 */
import { useCallback, useRef } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';

import { errorMessage, rpc } from './api';
import { flushAnalytics, track } from './analytics';
import { isEN, t } from '../i18n';

export const COMMENT_MAX = 1000;
export const DEFAULT_QUESTION = t('Sen ne düşünüyorsun?');

export const EVT = {
  LIST_VIEWED: 'blog_list_viewed',
  POST_VIEWED: 'blog_post_viewed',
  SCROLL_DEPTH: 'blog_scroll_depth',
  POST_READ: 'blog_post_read',
  POST_EXIT: 'blog_post_exit',
  COMMENTED: 'blog_commented',
};

/* ----------------------------------------------------------------- yorumlar */

/** Yorumlar (en yeni önce, 30'ar) + toplam. before: önceki sayfanın son created_at'i. Hata → null. */
export async function fetchComments(postId, before = null) {
  try {
    const res = await rpc('post_comments_list', { p_post: postId, p_before: before });
    return res && Array.isArray(res.items) ? res : null;
  } catch {
    return null;
  }
}

/** Yorum ya da yanıt yaz. Dönüş: { comment } ya da { error: 'gösterilecek metin' }. */
/** Sunucu filtresi (App Store 1.2) uygunsuz ifade bulduğunda gösterilen metin. */
const OFFENSIVE = () => t('Yorumun Topluluk Kuralları\'na uymayan ifadeler içeriyor. Lütfen düzenleyip tekrar dene.');

export async function addComment(postId, body, parentId = null) {
  try {
    const res = await rpc('post_comment_add', { p_post: postId, p_body: body, p_parent: parentId });
    if (!res?.ok) return { error: res?.code === 'offensive' ? OFFENSIVE() : res?.message || t('Yorum gönderilemedi.') };
    return { comment: res.comment };
  } catch (e) {
    return { error: errorMessage(e, t('Yorum gönderilemedi. Bağlantını kontrol et.')) };
  }
}

/** Kendi yorumunu düzenle. Dönüş: { comment: { id, body, edited } } ya da { error }. */
export async function updateComment(id, body) {
  try {
    const res = await rpc('post_comment_update', { p_id: id, p_body: body });
    if (!res?.ok) return { error: res?.code === 'offensive' ? OFFENSIVE() : res?.message || t('Yorum kaydedilemedi.') };
    return { comment: res.comment };
  } catch (e) {
    return { error: errorMessage(e, t('Yorum kaydedilemedi. Bağlantını kontrol et.')) };
  }
}

/** Kendi yorumunu sil. Başarılıysa true. */
export async function deleteComment(id) {
  try {
    const res = await rpc('post_comment_delete', { p_id: id });
    return !!res?.deleted;
  } catch {
    return false;
  }
}

/** Şikayet sebepleri (sunucu anahtarları). */
export const REPORT_REASONS = [
  { key: 'harassment', label: t('Hakaret veya taciz') },
  { key: 'hate', label: t('Nefret söylemi') },
  { key: 'sexual', label: t('Cinsel veya uygunsuz içerik') },
  { key: 'spam', label: t('Spam veya reklam') },
  { key: 'other', label: t('Başka bir sebep') },
];

/** Yorumu şikayet et. Dönüş: { ok:true } ya da { error }. */
export async function reportComment(id, reason) {
  try {
    const res = await rpc('post_comment_report', { p_comment: id, p_reason: reason });
    if (!res?.ok) return { error: res?.message || t('Şikayet gönderilemedi.') };
    return { ok: true };
  } catch (e) {
    return { error: errorMessage(e, t('Şikayet gönderilemedi. Bağlantını kontrol et.')) };
  }
}

/** Yorumun yazarını engelle. Dönüş: { ok:true } ya da { error }. */
export async function blockCommentAuthor(id) {
  try {
    const res = await rpc('user_block_by_comment', { p_comment: id });
    if (!res?.ok) return { error: res?.message || t('Engellenemedi.') };
    return { ok: true };
  } catch (e) {
    return { error: errorMessage(e, t('Engellenemedi. Bağlantını kontrol et.')) };
  }
}

/** Engellediğin kişiler: [{ id, name, created_at }]. Hata → null. */
export async function fetchBlockedUsers() {
  try {
    const res = await rpc('my_blocked_users');
    return Array.isArray(res) ? res : [];
  } catch {
    return null;
  }
}

/** Engeli kaldır. Başarılıysa true. */
export async function unblockUser(userId) {
  try {
    const res = await rpc('user_unblock', { p_user: userId });
    return !!res?.ok;
  } catch {
    return false;
  }
}

const MONTHS = isEN
  ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  : ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

/** "3 dk önce" / "dün" / "12 Eki" — yorum zamanı. */
export function timeAgo(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const s = Math.max(0, (Date.now() - d.getTime()) / 1000);
  if (s < 60) return t('şimdi');
  if (s < 3600) return t('{n} dk önce', { n: Math.floor(s / 60) });
  if (s < 86400) return t('{n} sa önce', { n: Math.floor(s / 3600) });
  if (s < 172800) return t('dün');
  if (s < 604800) return t('{n} gün önce', { n: Math.floor(s / 86400) });
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/* ------------------------------------------------------------ ilgili yazılar */

/** Aynı kategori + ortak etiket puanıyla ilgili yazılar (kendisi hariç). */
export function relatedPosts(posts, post, limit = 2) {
  if (!post || !Array.isArray(posts)) return [];
  const tags = new Set(post.tags || []);
  return posts
    .filter((p) => p.id !== post.id)
    .map((p) => ({ p, score: (p.category === post.category ? 2 : 0) + (p.tags || []).filter((tg) => tags.has(tg)).length }))
    .sort((a, b) => b.score - a.score || new Date(b.p.publishedAt || 0) - new Date(a.p.publishedAt || 0))
    .slice(0, limit)
    .map((x) => x.p);
}

/** Satır içi **kalın** → [{ text, bold }]. */
export function parseInline(text) {
  const out = [];
  const re = /\*\*([^*]+)\*\*/g;
  let last = 0;
  let m;
  const s = String(text ?? '');
  while ((m = re.exec(s))) {
    if (m.index > last) out.push({ text: s.slice(last, m.index) });
    out.push({ text: m[1], bold: true });
    last = re.lastIndex;
  }
  if (last < s.length) out.push({ text: s.slice(last) });
  return out;
}

/* ------------------------------------------------------------ okuma oturumu */

const MILESTONES = [25, 50, 75, 100];
const MIN_SESSION_MS = 1000; // yanlışlıkla açıp hemen kapatma
const MAX_SESSION_MS = 3 * 60 * 60 * 1000; // saat değişimi vb. saçma değerler

/**
 * Bir yazının OKUMA OTURUMU: ekran odaktayken açılır; AKTİF süre (arka plan hariç), EN DERİN nokta
 * (gövdenin yüzde kaçı ekranın altından geçti), %25/50/75/100 eşikleri ve çıkış (back | background).
 * Kullanım: const report = useJournalReadSession(post); kaydırmada report(depth).
 */
export function useJournalReadSession(post) {
  const postId = post?.id;
  const s = useRef({ maxDepth: 0, sent: new Set(), readSent: false, viewStartedAt: 0 });
  const startedAtRef = useRef(null);

  useFocusEffect(
    useCallback(() => {
      if (!postId) return undefined;
      startedAtRef.current = Date.now();
      if (!s.current.viewStartedAt) s.current.viewStartedAt = Date.now();

      const end = (exit) => {
        const startedAt = startedAtRef.current;
        if (startedAt == null) return;
        startedAtRef.current = null;
        const ms = Date.now() - startedAt;
        if (ms < MIN_SESSION_MS || ms > MAX_SESSION_MS) return;
        track(EVT.POST_EXIT, {
          post_id: postId,
          seconds: Math.round(ms / 1000),
          max_depth: Math.round(s.current.maxDepth),
          completed: s.current.maxDepth >= 100,
          exit,
        });
        // Arka plandaki uygulama öldürülebilir — olay kuyrukta kalmasın.
        if (exit === 'background') flushAnalytics();
      };

      const sub = AppState.addEventListener('change', (st) => {
        if (st === 'background') end('background');
        else if (st === 'active' && startedAtRef.current == null) startedAtRef.current = Date.now();
      });

      return () => {
        sub.remove();
        end('back');
      };
    }, [postId]),
  );

  return useCallback(
    (depth) => {
      if (!postId || !(depth > s.current.maxDepth)) return;
      const d = Math.min(100, depth);
      s.current.maxDepth = d;
      const seconds = Math.round((Date.now() - (s.current.viewStartedAt || Date.now())) / 1000);
      for (const m of MILESTONES) {
        if (d >= m && !s.current.sent.has(m)) {
          s.current.sent.add(m);
          track(EVT.SCROLL_DEPTH, { post_id: postId, depth: m, seconds });
        }
      }
      if (d >= 100 && !s.current.readSent) {
        s.current.readSent = true;
        track(EVT.POST_READ, { post_id: postId, seconds });
      }
    },
    [postId],
  );
}
