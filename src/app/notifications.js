import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Image, Linking, Platform, RefreshControl, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { colors, fonts, layout, motion, radius, space } from '../theme';
import { rpc } from '../lib/api';
import { toast } from '../lib/toast';
import { fillItem } from '../lib/loyaltyItem';
import { relTime, serverNow, useAppStore } from '../state/AppState';
import { Button, EmptyState, Icon, IconButton, PressableScale, Screen, ScreenHeader, Skeleton, Sticky, T } from '../components/ui';
import { t } from '../i18n';

const ND = Platform.OS !== 'web';

// Bildirim türüne göre varsayılan hedef ekran (href yoksa) ve ikon
const TARGET = { loyalty: '/history', game: '/leaderboard' };
const KIND_ICON = { loyalty: 'leaf', game: 'trophy', campaign: 'ticket-percent', system: 'info' };
// Uygulama içi yol mu? (dış bağlantılar açılmaz)
const safeHref = (h) => (typeof h === 'string' && /^\/[A-Za-z0-9/_\-?=&.[\]]*$/.test(h) ? h : null);

// Panelden "Web sayfası" hedefiyle gönderilen bağlantı (yalnız https) — bildirim
// detayından açılır (Koordinat'taki gibi; push'a dokununca değil).
const safeLink = (u) => (typeof u === 'string' && /^https:\/\/[^\s<>]+$/i.test(u) ? u : null);
const safeImage = (u) => (typeof u === 'string' && /^https:\/\//.test(u) ? u : null);

// Kaynak veride kalmış emoji vb. sembolleri ayıkla (tasarım kuralı: emoji yok)
const clean = (s = '') => s.replace(/[\p{Extended_Pictographic}️‍]/gu, '').trim();

const startOfToday = () => {
  const d = new Date(serverNow());
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

// Sunucu satırı → liste öğesi (panel metnindeki {urun…} yer tutucuları ödül ürünüyle doldurulur)
const toItem = (n) => ({
  id: n.id,
  kind: n.type,
  icon: n.icon,
  title: fillItem(n.title || ''),
  subtitle: fillItem(n.subtitle || ''),
  text: fillItem(n.body || ''),
  image: safeImage(n.image_url),
  link: safeLink(n.link_url),
  href: safeHref(n.href),
  sentAt: n.sent_at,
  time: relTime(n.sent_at),
  unread: !n.read,
});

// Detay: hedef ekranı olmayan bildirime dokununca satır açılır — tam metin,
// büyük görsel ve (varsa) web bağlantısı.
function NotificationRow({ n, onOpen, onRemove, last, expanded }) {
  const v = useRef(new Animated.Value(1)).current;
  const remove = () => {
    // kaldırma: satır sağa kayarak söner, sonra listeden çıkar
    Animated.timing(v, { toValue: 0, duration: motion.base, useNativeDriver: ND }).start(() => onRemove(n.id));
  };
  const title = clean(n.title);
  return (
    <Animated.View style={{ opacity: v, transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [space.xxxl, 0] }) }] }}>
      <View style={styles.row}>
        <PressableScale
          onPress={() => onOpen(n)}
          scaleTo={1}
          hapticKind="select"
          containerStyle={styles.rowMain}
          style={styles.rowInner}
          accessibilityLabel={`${n.unread ? `${t('Okunmamış.')} ` : ''}${title}. ${n.text} ${n.time}`}
          accessibilityHint={n.href || TARGET[n.kind] ? t('Okundu sayar ve ilgili ekranı açar') : t('Okundu sayar ve ayrıntıyı gösterir')}
          accessibilityState={{ expanded: !!expanded }}
        >
          <View style={[styles.icon, !n.unread && styles.iconRead]}>
            <Icon name={n.icon || KIND_ICON[n.kind] || 'bell'} size={20} color={n.unread ? colors.primary : colors.textSecondary} />
            {n.unread ? <View style={styles.dot} /> : null}
          </View>
          <View style={styles.body}>
            <T v="callout" numberOfLines={expanded ? undefined : 2} style={[styles.title, n.unread && styles.titleUnread]}>{title}</T>
            {n.subtitle ? <T v="footnote" numberOfLines={expanded ? undefined : 1} style={styles.subtitle}>{clean(n.subtitle)}</T> : null}
            <T v="footnote" numberOfLines={expanded ? undefined : 3} style={styles.text}>{n.text}</T>
            {expanded && n.image ? <Image source={{ uri: n.image }} style={styles.image} resizeMode="cover" accessibilityIgnoresInvertColors /> : null}
            <T v="caption" style={styles.time}>{n.time}</T>
          </View>
        </PressableScale>
        <IconButton name="x" label={t('{title} bildirimini kaldır', { title })} iconSize={18} color={colors.textTertiary} onPress={remove} style={styles.remove} />
      </View>
      {expanded && n.link ? (
        <View style={styles.linkRow}>
          <Button title={t('Bağlantıyı aç')} icon="external-link" small variant="secondary" onPress={() => Linking.openURL(n.link).catch(() => {})} accessibilityHint={t('Tarayıcıda açılır')} />
        </View>
      ) : null}
      {!last ? <View style={styles.sep} /> : null}
    </Animated.View>
  );
}

// Grup = yapışkan başlık + liste. Screen'in doğrudan çocukları olsun diye dizi döner (Fragment Sticky'yi gizler).
function groupNodes({ key, title, items, onOpen, onRemove, expandedId }) {
  if (!items.length) return [];
  return [
    <Sticky key={`${key}-h`} style={styles.groupHead}>
      <T v="overline" accessibilityRole="header">{title}</T>
    </Sticky>,
    <View key={`${key}-l`} style={styles.list}>
      {items.map((n, i) => (
        <NotificationRow key={n.id} n={n} last={i === items.length - 1} onOpen={onOpen} onRemove={onRemove} expanded={expandedId === n.id} />
      ))}
    </View>,
  ];
}

function LoadingList() {
  return (
    <View style={[styles.list, styles.group]}>
      {[0, 1, 2, 3].map((i) => (
        <View key={i} style={[styles.rowInner, styles.skelRow]}>
          <Skeleton width={40} height={40} radius={radius.sm} />
          <View style={{ flex: 1, gap: space.xs }}>
            <Skeleton width="60%" height={14} />
            <Skeleton width="90%" height={12} />
          </View>
        </View>
      ))}
    </View>
  );
}

const syncUnread = (list) => {
  const n = list.filter((x) => x.unread).length;
  if (useAppStore.getState().unreadNotifications !== n) useAppStore.getState().patch({ unreadNotifications: n });
};

export default function Notifications() {
  const [items, setItems] = useState(null); // null = ilk yükleme
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [expandedId, setExpandedId] = useState(null);
  const unread = items ? items.filter((n) => n.unread).length : useAppStore.getState().unreadNotifications;


  const load = useCallback(async () => {
    try {
      const rows = await rpc('my_notifications', { p_limit: 100 });
      const list = (Array.isArray(rows) ? rows : []).map(toItem);
      setItems(list);
      setError(false);
    } catch {
      setError(true);
      setItems((p) => p || []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Okunmamış sayacı (sekme rozeti, kart) liste değişince eşitlenir. setItems güncelleyicisinin İÇİNDE
  // yapılmaz: React güncelleyiciyi çizim sırasında çalıştırır, oradan başka bir store'u güncellemek
  // diğer bileşenleri çizim anında günceller ("Cannot update a component while rendering…").
  useEffect(() => {
    if (items) syncUnread(items);
  }, [items]);

  const update = (fn) => setItems((p) => fn(p || []));

  const open = (n) => {
    if (n.unread) {
      update((list) => list.map((x) => (x.id === n.id ? { ...x, unread: false } : x)));
      rpc('mark_notifications_read', { p_ids: [n.id] }).catch(() => {});
    }
    // Hedef ekranı olmayan (ya da yalnız web bağlantılı) bildirim: ayrıntı satırda açılır.
    const own = n.href && n.href !== '/notifications' ? n.href : null;
    const fallback = !n.href && !n.link && !n.image ? TARGET[n.kind] : null;
    const href = own || fallback;
    if (href) router.push(href);
    else setExpandedId((cur) => (cur === n.id ? null : n.id));
  };

  const markAllRead = async () => {
    const prev = items;
    update((list) => list.map((x) => ({ ...x, unread: false })));
    try {
      await rpc('mark_all_notifications_read');
    } catch {
      if (prev) update(() => prev);
      toast.error(t('Kaydedilemedi'), t('İnternet bağlantını kontrol et.'));
    }
  };

  const remove = async (id) => {
    update((list) => list.filter((x) => x.id !== id));
    try {
      await rpc('hide_notification', { p_id: id });
    } catch {
      toast.error(t('Silinemedi'), t('İnternet bağlantını kontrol et.'));
      load();
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const today0 = startOfToday();
  const list = items || [];
  const today = list.filter((n) => Date.parse(n.sentAt) >= today0);
  const earlier = list.filter((n) => !(Date.parse(n.sentAt) >= today0));

  return (
    <Screen
      title={t('Bildirimler')}
      kicker={unread > 0 ? t('{n} okunmamış', { n: unread }) : t('Haberler ve hatırlatmalar')}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      header={
        <ScreenHeader
          title={t('Bildirimler')}
          subtitle={unread > 0 ? t('{n} okunmamış', { n: unread }) : undefined}
          right={unread > 0 && items ? <IconButton name="check-check" label={t('Tümünü okundu say')} onPress={markAllRead} color={colors.primary} variant="chip" size={40} iconSize={20} /> : null}
        />
      }
    >
      {items === null ? (
        <LoadingList />
      ) : error && list.length === 0 ? (
        <EmptyState icon="wifi-off" title={t('Bildirimler yüklenemedi')} body={t('İnternet bağlantını kontrol edip tekrar dene.')} action={t('Tekrar dene')} onAction={load} style={styles.empty} />
      ) : list.length === 0 ? (
        <EmptyState
          icon="bell-off"
          title={t('Bildirimin yok')}
          body={t('Yeni yaprak, kampanya ve ödül haberleri burada görünecek.')}
          action={t('Ana sayfaya dön')}
          onAction={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
          style={styles.empty}
        />
      ) : (
        [
          ...groupNodes({ key: 'today', title: t('Bugün'), items: today, onOpen: open, onRemove: remove, expandedId }),
          ...groupNodes({ key: 'earlier', title: t('Daha önce'), items: earlier, onOpen: open, onRemove: remove, expandedId }),
          unread === 0 ? (
            <View key="all-read" style={styles.allRead} accessibilityLiveRegion="polite">
              <Icon name="circle-check" size={16} color={colors.primary} />
              <T v="footnote">{t('Hepsini okudun')}</T>
            </View>
          ) : null,
        ]
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { marginTop: space.md },
  groupTitle: { marginBottom: space.xs, marginLeft: space.xxs },
  groupHead: { paddingTop: space.md, paddingBottom: space.xs, paddingLeft: layout.gutter + space.xxs },
  list: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  rowMain: { flex: 1 },
  rowInner: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, paddingLeft: space.md, paddingVertical: space.md, minHeight: 56 },
  skelRow: { paddingRight: space.md, alignItems: 'center' },
  icon: { width: 40, height: 40, borderRadius: radius.sm, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  iconRead: { backgroundColor: colors.surfaceMuted },
  dot: { position: 'absolute', top: 0, right: 0, width: 10, height: 10, borderRadius: radius.pill, backgroundColor: colors.primary, borderWidth: 2, borderColor: colors.surface },
  body: { flex: 1 },
  title: { fontFamily: fonts.semibold, color: colors.text },
  titleUnread: { fontFamily: fonts.bold, color: colors.textStrong },
  text: { marginTop: 0 },
  subtitle: { color: colors.textStrong, fontFamily: fonts.medium },
  image: { width: '100%', aspectRatio: 16 / 9, borderRadius: radius.md, marginTop: space.sm, backgroundColor: colors.surfaceMuted },
  linkRow: { paddingLeft: space.md + 40 + space.sm, paddingBottom: space.md, alignItems: 'flex-start' },
  time: { marginTop: space.xs },
  remove: { marginTop: space.xs, marginRight: space.xxs },
  sep: { height: StyleSheet.hairlineWidth * 2, backgroundColor: colors.hairline, marginLeft: space.md + 40 + space.sm },
  empty: { marginTop: space.huge },
  allRead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs, marginTop: space.xl },
});
