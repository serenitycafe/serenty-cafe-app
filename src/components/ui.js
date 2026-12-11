// Serenity UI kiti — tüm ekranlar yalnızca bu bileşenleri ve theme tokenlarını kullanır.
import { Children, cloneElement, createContext, isValidElement, useContext, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Switch as RNSwitch,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, elevation, fonts, gradients, isDark, layout, motion, radius, space, statusBarFor, type } from '../theme';
import ScreenStatusBar from './ScreenStatusBar';
import { LUCIDE } from './icons.generated';
import { LOCALE, t } from '../i18n';

const ND = Platform.OS !== 'web';
// Dynamic Type desteklenir; aşırı büyütmede yerleşim kırılmasın diye üst sınır
export const MAX_FONT_SCALE = 1.6;

/* ------------------------------------------------------------------ ikon */

// Marka logoları Lucide'da yok → MaterialCommunityIcons
const BRAND_ICONS = { instagram: 'instagram', apple: 'apple', google: 'google' };
// Eski (MaterialCommunityIcons) adlarından Lucide karşılıklarına
const LEGACY = {
  'trophy-outline': 'trophy', qrcode: 'qr-code', 'qrcode-scan': 'scan-line', 'gift-outline': 'gift', 'hand-heart-outline': 'hand-heart',
  close: 'x', 'account-multiple-plus-outline': 'user-plus', 'account-heart-outline': 'heart', 'weather-sunny': 'sun',
  'message-reply-text-outline': 'message-square-text', 'medal-outline': 'medal', 'map-marker-outline': 'map-pin',
  'food-croissant': 'croissant', 'cake-variant-outline': 'cake-slice', 'bell-outline': 'bell', 'weather-sunset-up': 'sunset',
  'weather-night': 'moon', 'volume-high': 'volume-2', 'view-grid-outline': 'layout-grid', 'vector-polyline': 'route',
  tree: 'tree-deciduous', 'pine-tree': 'trees', 'silverware-spoon': 'utensils', 'silverware-fork-knife': 'utensils',
  'share-variant': 'share-2', 'school-outline': 'award', refresh: 'refresh-cw', 'phone-outline': 'phone', 'party-popper': 'party-popper',
  'message-text-outline': 'message-square-text', magnify: 'search', logout: 'log-out', login: 'log-out', 'layers-triple-outline': 'layers',
  'information-outline': 'info', 'heart-outline': 'heart', 'ghost-outline': 'ghost', 'gesture-tap': 'pointer', fire: 'flame',
  'crown-outline': 'crown', 'coffee-outline': 'coffee', 'coffee-off-outline': 'coffee', 'close-circle': 'circle-x',
  'clock-outline': 'clock', 'card-account-details-outline': 'id-card', card: 'credit-card', 'bell-sleep-outline': 'bell-off',
  'arrow-top-right': 'arrow-up-right', 'account-circle': 'circle-user', 'gamepad-variant': 'gamepad-2', 'gamepad-variant-outline': 'gamepad-2',
  'rocket-launch-outline': 'rocket', 'home-variant-outline': 'house', 'home-variant': 'house', 'account-circle-outline': 'circle-user',
  'check-all': 'check-check', scan: 'scan-line', 'hand-heart': 'hand-heart', 'flashlight-off': 'flashlight-off',
};

// Lucide'da olmayan, Lucide çizgi diliyle (24px ızgara, yuvarlak uç) çizilmiş özel ikonlar
const CUSTOM = {
  // nargile: lüle + köz tablası + gövde + şişe + hortum
  hookah: [
    'M9.5 2.5h5l-.8 3h-3.4z',
    'M7.5 7.5h9',
    'M12 7.5v5',
    'M10.5 10h3',
    'M9.5 13.5c-2.6 1.3-3.4 3.6-2.7 6a2 2 0 0 0 1.9 1.5h6.6a2 2 0 0 0 1.9-1.5c.7-2.4-.1-4.7-2.7-6z',
    'M16.6 16c2.3.2 4.4-1.1 4.4-3.8V10',
    'M20 10h2',
  ],
};

export function Icon({ name, size = 22, color = colors.text, strokeWidth = 1.75, fill = 'none', style }) {
  if (CUSTOM[name]) {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" style={style}>
        {CUSTOM[name].map((d, i) => (
          <Path key={i} d={d} fill={i === 0 && fill !== 'none' ? fill : 'none'} />
        ))}
      </Svg>
    );
  }
  if (BRAND_ICONS[name]) return <MaterialCommunityIcons name={BRAND_ICONS[name]} size={size} color={color} style={style} />;
  const C = LUCIDE[name] || LUCIDE[LEGACY[name]];
  if (!C) {
    if (__DEV__) console.warn(`[Icon] bilinmeyen ikon: ${name} — scripts/gen-icons.js listesine ekleyin`);
    return <View style={[{ width: size, height: size }, style]} />;
  }
  // stroke kalınlığı ikon boyutundan bağımsız sabit kalsın
  return <C size={size} color={color} strokeWidth={strokeWidth} fill={fill} style={style} />;
}

/* --------------------------------------------------------------- haptik */

let hapticsEnabled = true;
/** Ayarlar → Titreşim tercihi (state/AppState çağırır). */
export function setHapticsEnabled(on) {
  hapticsEnabled = on !== false;
}

export function haptic(kind = 'light') {
  if (Platform.OS === 'web' || !hapticsEnabled) return;
  try {
    if (kind === 'success') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    else if (kind === 'error') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    else if (kind === 'select') Haptics.selectionAsync();
    else if (kind === 'warning') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    else Haptics.impactAsync({ heavy: Haptics.ImpactFeedbackStyle.Heavy, medium: Haptics.ImpactFeedbackStyle.Medium, rigid: Haptics.ImpactFeedbackStyle.Rigid, soft: Haptics.ImpactFeedbackStyle.Soft }[kind] || Haptics.ImpactFeedbackStyle.Light);
  } catch {
    // cihaz desteklemiyor
  }
}

/* ------------------------------------------------------------ tipografi */

const LEGACY_T = {
  display: type.largeTitle,
  h1: type.largeTitle,
  h2: type.title,
  h3: type.headline,
  small: type.footnote,
  label: type.overline,
  price: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 20, color: colors.primary },
};

// Türkçe büyük harf: CSS/RN textTransform "i" → "I" yapar; overline için "İ" doğru üretilir
const trUpper = (c) => (typeof c === 'string' ? c.toLocaleUpperCase(LOCALE) : Array.isArray(c) ? c.map(trUpper) : c);

export function T({ v = 'body', style, children, ...rest }) {
  if (v === 'overline' || v === 'label') children = trUpper(children);
  return (
    <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[type[v] || LEGACY_T[v], style]} {...rest}>
      {children}
    </Text>
  );
}

/* --------------------------------------------------------- etkileşim */

// Basma geri bildirimi: hafif ölçek + opaklık. Erişilebilirlik rolü varsayılan "button".
export function PressableScale({
  onPress,
  style,
  containerStyle,
  children,
  scaleTo = 0.97,
  hapticKind = 'light',
  disabled,
  accessibilityRole = 'button',
  accessibilityLabel,
  accessibilityHint,
  accessibilityState,
  hitSlop,
  ...rest
}) {
  const v = useRef(new Animated.Value(0)).current;
  const to = (x) => Animated.timing(v, { toValue: x, duration: x ? 90 : motion.fast, useNativeDriver: ND }).start();
  return (
    <Pressable
      style={containerStyle}
      disabled={disabled}
      hitSlop={hitSlop}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!disabled, ...accessibilityState }}
      onPressIn={() => to(1)}
      onPressOut={() => to(0)}
      onPress={(e) => {
        if (hapticKind) haptic(hapticKind);
        onPress && onPress(e);
      }}
      {...rest}
    >
      <Animated.View
        style={[
          style,
          {
            opacity: v.interpolate({ inputRange: [0, 1], outputRange: [1, 0.86] }),
            transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, scaleTo] }) }],
          },
        ]}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
}

const BTN = {
  primary: { bg: colors.primary, fg: colors.textOnPrimary, border: colors.primary },
  secondary: { bg: colors.surface, fg: colors.primary, border: colors.hairlineStrong },
  tertiary: { bg: 'transparent', fg: colors.primary, border: 'transparent' },
  soft: { bg: colors.primarySoft, fg: colors.primary, border: colors.primarySoft },
  inverse: { bg: colors.cream, fg: colors.forest, border: colors.cream },
  accent: { bg: colors.accent, fg: colors.forest, border: colors.accent },
  danger: { bg: colors.surface, fg: colors.danger, border: colors.hairlineStrong },
  destructive: { bg: colors.danger, fg: colors.forest, border: colors.danger }, // onay penceresindeki geri alınamaz eylem
};
const BTN_ALIAS = { dark: 'primary', ghost: 'secondary', light: 'inverse', white: 'inverse', gold: 'accent' };

export function Button({ title, onPress, variant = 'primary', icon, iconRight, style, disabled, loading, small, accessibilityLabel, accessibilityHint }) {
  const v = BTN[BTN_ALIAS[variant] || variant] || BTN.primary;
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled || loading}
      containerStyle={[style, disabled && { opacity: 0.4 }]}
      accessibilityLabel={accessibilityLabel || title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ busy: !!loading }}
      style={[styles.btn, small && styles.btnSmall, { backgroundColor: v.bg, borderColor: v.border }]}
    >
      {loading ? (
        <ActivityIndicator color={v.fg} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={small ? 18 : 20} color={v.fg} /> : null}
          <Text maxFontSizeMultiplier={1.4} numberOfLines={1} style={[styles.btnText, small && { fontSize: 15 }, { color: v.fg }]}>
            {title}
          </Text>
          {iconRight ? <Icon name={iconRight} size={small ? 18 : 20} color={v.fg} /> : null}
        </>
      )}
    </PressableScale>
  );
}

// 44×44 dokunma alanı garanti; görsel boyut küçük olabilir
export function IconButton({ name, onPress, label, variant = 'plain', size = 44, iconSize = 22, color, style, badge }) {
  const V = {
    plain: { bg: 'transparent', border: 'transparent', fg: colors.text },
    outline: { bg: colors.surface, border: colors.hairline, fg: colors.text },
    soft: { bg: colors.surfaceMuted, border: colors.surfaceMuted, fg: colors.text },
    inverse: { bg: 'rgba(247,243,234,0.12)', border: 'transparent', fg: colors.cream },
    primary: { bg: colors.primary, border: colors.primary, fg: colors.textOnPrimary },
    // fotoğraf üzerinde yüzen düğme: krem zemin + yumuşak gölge, her fotoğrafta okunur
    glass: { bg: 'rgba(15,23,18,0.62)', border: 'rgba(247,243,234,0.14)', fg: colors.cream },
    // başlık çubuğu düğmesi: beyaz yuvarlak çip + sıcak ince kenar + kâğıt gölgesi
    chip: { bg: colors.surface, border: colors.hairline, fg: colors.textStrong },
    chipInverse: { bg: 'rgba(247,243,234,0.10)', border: 'rgba(247,243,234,0.16)', fg: colors.cream },
  }[variant];
  return (
    <PressableScale
      onPress={onPress}
      accessibilityLabel={label}
      hapticKind="select"
      hitSlop={size < 44 ? (44 - size) / 2 : undefined}
      containerStyle={style}
      style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: V.bg, borderWidth: 1, borderColor: V.border, alignItems: 'center', justifyContent: 'center' }, variant === 'glass' && elevation.soft, variant === 'chip' && elevation.card]}
    >
      <Icon name={name} size={iconSize} color={color || V.fg} />
      {badge ? <View style={styles.dotBadge} accessibilityElementsHidden /> : null}
    </PressableScale>
  );
}

/* ----------------------------------------------------------- yüzeyler */

export function Card({ style, children, onPress, accessibilityLabel }) {
  if (onPress)
    return (
      <PressableScale onPress={onPress} accessibilityLabel={accessibilityLabel} style={[styles.card, style]} scaleTo={0.98}>
        {children}
      </PressableScale>
    );
  return <View style={[styles.card, style]}>{children}</View>;
}

// serif: editoryal bölümler (ana sayfa, blog) için Playfair başlık; varsayılan Manrope
export function SectionHeader({ title, eyebrow, action, onAction, style, light, serif }) {
  return (
    <View style={[styles.sectionHeader, style]}>
      <View style={{ flex: 1 }}>
        {eyebrow ? (
          serif ? (
            <Kicker light={light}>{eyebrow}</Kicker>
          ) : (
            <T v="overline" style={[{ marginBottom: 2 }, light && { color: colors.textOnInverseSecondary }]}>{eyebrow}</T>
          )
        ) : null}
        <T v={serif ? 'title' : 'headline'} accessibilityRole="header" style={[serif ? { fontSize: 24, lineHeight: 30 } : { fontSize: 18, lineHeight: 24, color: colors.textStrong }, light && { color: colors.cream }]}>
          {title}
        </T>
      </View>
      {action ? (
        <Pressable onPress={onAction} accessibilityRole="link" accessibilityLabel={`${title}: ${action}`} hitSlop={12} style={styles.sectionAction}>
          <Text maxFontSizeMultiplier={1.4} style={[styles.sectionActionText, light && { color: colors.accentOnInverse }]}>{action}</Text>
          <Icon name="chevron-right" size={16} color={light ? colors.accentOnInverse : colors.primary} strokeWidth={2} />
        </Pressable>
      ) : null}
    </View>
  );
}

// Gruplanmış liste (iOS inset grouped)
// tint: gruptaki satırların ikon çipi tonu (satır kendi tint'ini verirse o geçerli)
export function ListGroup({ children, style, title, footer, tint }) {
  const items = (Array.isArray(children) ? children : [children])
    .flat()
    .filter(Boolean)
    .map((c) => (tint && isValidElement(c) && c.type === ListRow && !c.props.tint ? cloneElement(c, { tint }) : c));
  return (
    <View style={style}>
      {title ? <T v="overline" style={styles.groupTitle} accessibilityRole="header">{title}</T> : null}
      <View style={styles.group}>
        {items.map((c, i) => (
          <View key={i}>
            {c}
            {i < items.length - 1 ? <View style={styles.rowSep} /> : null}
          </View>
        ))}
      </View>
      {footer ? <T v="footnote" style={styles.groupFooter}>{footer}</T> : null}
    </View>
  );
}

// İkon çipi tonları: satırın anlamına göre (yeşil = hesap/eylem, altın = ödül, kahve = geçmiş/iletişim, sage = bilgi)
const ROW_TINT = {
  green: { bg: colors.tintGreenBg, fg: colors.primary },
  gold: { bg: colors.tintGoldBg, fg: colors.accentText },
  coffee: { bg: colors.tintCoffeeBg, fg: colors.mocha },
  sage: { bg: colors.tintSageBg, fg: colors.tintSage },
};

export function ListRow({ icon, iconColor, tint = 'green', title, subtitle, value, onPress, right, chevron = !!onPress, destructive, accessibilityLabel, accessibilityHint }) {
  const tone = ROW_TINT[tint] || ROW_TINT.green;
  const content = (
    <View style={styles.row}>
      {icon ? (
        <View style={[styles.rowIcon, { backgroundColor: tone.bg }, destructive && { backgroundColor: colors.dangerSoft }]}>
          <Icon name={icon} size={19} color={destructive ? colors.danger : iconColor || tone.fg} />
        </View>
      ) : null}
      <View style={{ flex: 1, paddingVertical: 12 }}>
        <T v="callout" style={[{ fontFamily: fonts.semibold }, destructive && { color: colors.danger }]}>{title}</T>
        {subtitle ? <T v="footnote" style={{ marginTop: 2 }}>{subtitle}</T> : null}
      </View>
      {value ? <T v="subhead" style={{ color: colors.textSecondary, fontFamily: fonts.medium }}>{value}</T> : null}
      {right}
      {chevron ? <Icon name="chevron-right" size={18} color={colors.textTertiary} /> : null}
    </View>
  );
  if (!onPress) return content;
  return (
    <PressableScale onPress={onPress} scaleTo={1} hapticKind="select" accessibilityLabel={accessibilityLabel || [title, subtitle, value].filter(Boolean).join(', ')} accessibilityHint={accessibilityHint}>
      {content}
    </PressableScale>
  );
}

export function Switch({ value, onValueChange, label }) {
  return (
    <RNSwitch
      value={value}
      onValueChange={(v) => {
        haptic('select');
        onValueChange(v);
      }}
      accessibilityLabel={label}
      trackColor={{ false: colors.hairlineStrong, true: colors.primary }}
      thumbColor={colors.white}
      ios_backgroundColor={colors.hairlineStrong}
      {...(Platform.OS === 'web' ? { activeThumbColor: colors.white } : null)}
    />
  );
}

/* ------------------------------------------------------- seçim öğeleri */

export function Chip({ label, active, onPress, icon, style, count, multi }) {
  return (
    <PressableScale
      onPress={onPress}
      hapticKind="select"
      hitSlop={4}
      accessibilityRole={multi ? 'checkbox' : 'tab'}
      accessibilityState={multi ? { checked: !!active } : { selected: !!active }}
      accessibilityLabel={label}
      containerStyle={style}
      style={[styles.chip, active && styles.chipActive]}
    >
      {icon ? <Icon name={icon} size={16} color={active ? colors.textOnPrimary : colors.text} /> : null}
      <Text maxFontSizeMultiplier={1.3} style={[styles.chipText, active && { color: colors.textOnPrimary }]}>{label}</Text>
      {count != null ? <Text maxFontSizeMultiplier={1.3} style={[styles.chipCount, active && { color: colors.textOnPrimary, opacity: 0.7 }]}>{count}</Text> : null}
    </PressableScale>
  );
}

export function SegmentedControl({ options, value, onChange, style }) {
  const [w, setW] = useState(0);
  const idx = Math.max(0, options.findIndex((o) => o.value === value));
  const x = useRef(new Animated.Value(idx)).current;
  useEffect(() => {
    Animated.spring(x, { toValue: idx, useNativeDriver: ND, speed: 22, bounciness: 0 }).start();
  }, [idx, x]);
  const segW = w ? (w - 8) / options.length : 0;
  return (
    <View style={[styles.seg, style]} onLayout={(e) => setW(e.nativeEvent.layout.width)} accessibilityRole="tablist">
      {segW ? <Animated.View style={[styles.segThumb, { width: segW, transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [0, segW] }) }] }]} /> : null}
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => {
              haptic('select');
              onChange(o.value);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.label}
            style={styles.segItem}
          >
            {o.icon ? <Icon name={o.icon} size={17} color={on ? colors.textStrong : colors.textSecondary} /> : null}
            <Text maxFontSizeMultiplier={1.3} style={[styles.segText, on && { color: colors.textStrong }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/* ------------------------------------------------------------ form */

export function TextField({ label, error, helper, style, inputStyle, icon, right, ...input }) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={style}>
      {label ? <T v="subhead" style={{ marginBottom: 8 }}>{label}</T> : null}
      <View style={[styles.field, focus && { borderColor: colors.primary }, error && { borderColor: colors.danger }]}>
        {icon ? <Icon name={icon} size={20} color={colors.textSecondary} /> : null}
        <TextInput
          placeholderTextColor={colors.textTertiary}
          maxFontSizeMultiplier={1.4}
          accessibilityLabel={label || input.placeholder}
          {...input}
          onFocus={(e) => {
            setFocus(true);
            input.onFocus && input.onFocus(e);
          }}
          onBlur={(e) => {
            setFocus(false);
            input.onBlur && input.onBlur(e);
          }}
          style={[styles.fieldInput, Platform.OS === 'web' && { outlineStyle: 'none' }, inputStyle]}
        />
        {right}
      </View>
      {error ? (
        <View style={styles.fieldMsg} accessibilityLiveRegion="polite">
          <Icon name="triangle-alert" size={14} color={colors.danger} />
          <T v="footnote" style={{ color: colors.danger, flex: 1 }}>{error}</T>
        </View>
      ) : helper ? (
        <T v="footnote" style={{ marginTop: 6 }}>{helper}</T>
      ) : null}
    </View>
  );
}

/* --------------------------------------------------------- yerleşim */

export function useResponsive() {
  const { width, height } = useWindowDimensions();
  const isTablet = width >= 700;
  const contentWidth = Math.min(width, layout.maxWidth + layout.gutter * 2) - layout.gutter * 2;
  return { width, height, isTablet, contentWidth, gutter: layout.gutter };
}

/* ------------------------------------------------- ekran iskeleti */

// Screen → ScreenHeader: kaydırma konumu ve büyük başlık bilgisi (sabitlenen başlık için)
const ScrollCtx = createContext(null);

/**
 * Yapışkan bölüm: Screen'in doğrudan çocuğu olarak kullanılır; kaydırırken başlığın altına yapışır
 * (menü kategori şeridi, "Bugün / Önceki" gibi bölüm başlıkları). Zemini yarı saydam cream.
 */
export function Sticky({ children, style, line }) {
  return <View style={[styles.sticky, line && styles.stickyLine, style]}>{children}</View>;
}

// Başlık altı imza çizgisi: altın gradyan kısa çizgi + yumuşak uzantı (Soft Geometry: yuvarlak uçlar)
function TitleRule() {
  return (
    <View style={styles.titleRule} aria-hidden>
      <LinearGradient colors={gradients.gold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.titleRuleGold} />
      <View style={styles.titleRuleTail} />
    </View>
  );
}

// Büyük editoryal başlık (pinned mod): kaydırınca ScreenHeader'daki küçük başlığa devreder.
function LargeTitle({ kicker, title, lead, right }) {
  return (
    <View style={styles.largeTitle}>
      <View style={{ flex: 1 }}>
        {kicker ? <Kicker>{kicker}</Kicker> : null}
        {title ? <T v="largeTitle" accessibilityRole="header">{title}</T> : null}
        {title ? <TitleRule /> : null}
        {lead ? <T v="callout" style={{ color: colors.textSecondary, marginTop: space.sm }}>{lead}</T> : null}
      </View>
      {right ? <View style={{ marginTop: 4 }}>{right}</View> : null}
    </View>
  );
}

// Ekran iskeleti: güvenli alan, tablet için ortalanmış içerik genişliği, klavye uyumu.
// title/kicker/lead: içerikte büyük serif başlık (sekme ekranları). Geri düğmeli (header'lı) ekranda
// başlık geri düğmesinin yanında, ScreenHeader'da HEP görünür; kicker alt başlık olur, içerikte yalnız
// lead/titleRight kalır.
// <Sticky> çocukları kaydırırken üste yapışır.
// statusBar: durum çubuğu simgeleri ('light' | 'dark'); verilmezse ekranın zeminine göre otomatik
// (koyu zemin → açık simgeler). Fotoğrafla başlayan ekranlar 'light' verir. Yalnız odaktaki ekran uygular.
export function Screen({ children, header, scroll = true, tabBar, keyboard, contentStyle, bg = colors.bg, refreshControl, scrollRef, footer, topInset = !header, onScroll, title, kicker, lead, titleRight, statusBar }) {
  const insets = useSafeAreaInsets();
  const scrollY = useRef(new Animated.Value(0)).current;
  const bottom = (tabBar ? layout.tabBarHeight + Math.max(insets.bottom, 8) : insets.bottom) + space.xl;
  const inner = [{ width: '100%', maxWidth: layout.maxWidth + layout.gutter * 2, alignSelf: 'center', paddingHorizontal: layout.gutter }, contentStyle];
  const items = Children.toArray(children);
  const hasSticky = items.some((c) => isValidElement(c) && c.type === Sticky);
  const inHeader = !!title && isValidElement(header) && header.type === ScreenHeader;
  if (inHeader) {
    header = cloneElement(header, { title: header.props.title ?? title, subtitle: header.props.subtitle ?? kicker });
  }
  const head = inHeader
    ? lead || titleRight
      ? <LargeTitle key="__title" lead={lead} right={titleRight} />
      : null
    : title
      ? <LargeTitle key="__title" kicker={kicker} title={title} lead={lead} right={titleRight} />
      : null;
  const onScrollEvt = Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: ND, listener: onScroll });

  let content;
  let stickyHeaderIndices;
  if (hasSticky) {
    // Yapışkan bölüm için çocuklar ScrollView'un doğrudan çocukları olmalı: her biri kendi kenar boşluğuyla sarılır.
    const list = head ? [head, ...items] : items;
    stickyHeaderIndices = [];
    content = list.map((c, i) => {
      const sticky = isValidElement(c) && c.type === Sticky;
      if (sticky) stickyHeaderIndices.push(i);
      return (
        <View key={(isValidElement(c) && c.key) || i} style={sticky ? { backgroundColor: 'transparent' } : null}>
          <View style={inner}>{c}</View>
        </View>
      );
    });
  } else {
    content = (
      <View style={inner}>
        {head}
        {children}
      </View>
    );
  }

  const body = scroll ? (
    <Animated.ScrollView
      ref={scrollRef}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      showsVerticalScrollIndicator={false}
      refreshControl={refreshControl}
      onScroll={onScrollEvt}
      scrollEventThrottle={16}
      stickyHeaderIndices={stickyHeaderIndices}
      // Yapışkan bölüm varken kaydırma alanı durum çubuğunun ALTINDAN başlar: yapışan şerit saatin altına kaçmaz.
      style={hasSticky && topInset ? { marginTop: insets.top } : null}
      contentContainerStyle={{ paddingTop: topInset && !hasSticky ? insets.top + space.xs : space.xs, paddingBottom: footer ? space.xl : bottom }}
    >
      {content}
    </Animated.ScrollView>
  ) : (
    <View style={[{ flex: 1, paddingTop: topInset ? insets.top : 0 }, inner]}>
      {head}
      {children}
    </View>
  );
  const main = (
    <ScrollCtx.Provider value={scroll ? { scrollY, largeTitle: !!title && !inHeader } : null}>
      <View style={{ flex: 1, backgroundColor: bg }}>
        <ScreenStatusBar style={statusBar || statusBarFor(bg)} />
        {header}
        {body}
        {footer ? (
          <View style={[styles.footer, { paddingBottom: insets.bottom + space.sm }]}>
            <View style={{ width: '100%', maxWidth: layout.maxWidth, alignSelf: 'center' }}>{footer}</View>
          </View>
        ) : null}
      </View>
    </ScrollCtx.Provider>
  );
  if (!keyboard) return main;
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {main}
    </KeyboardAvoidingView>
  );
}

// Sekme ekranlarının büyük başlığı
export function PageTitle({ overline, kicker, title, subtitle, right, style }) {
  return (
    <View style={[styles.pageTitle, style]}>
      <View style={{ flex: 1 }}>
        {kicker ? <Kicker>{kicker}</Kicker> : null}
        {overline ? <T v="overline" style={{ marginBottom: 4 }}>{overline}</T> : null}
        <T v="largeTitle" accessibilityRole="header">{title}</T>
        <TitleRule />
        {subtitle ? <T v="callout" style={{ color: colors.textSecondary, marginTop: space.sm }}>{subtitle}</T> : null}
      </View>
      {right ? <View style={{ flexDirection: 'row', gap: 4, marginTop: 2 }}>{right}</View> : null}
    </View>
  );
}

// Stack ekranları için kompakt gezinme çubuğu
/**
 * sheet: ekran iOS'ta `presentation: 'modal'` (sayfa kartı) olarak açılıyorsa. Kart zaten durum çubuğunun
 * altından başlar; güvenli alan boşluğu eklenmez, yerine kartın tutamağı gösterilir. Android'de modal tam
 * ekrandır, normal başlık gibi davranır.
 */
export function ScreenHeader({ title, subtitle, right, dark, onBack, transparent, close, sheet }) {
  const insets = useSafeAreaInsets();
  const ctx = useContext(ScrollCtx);
  const back = onBack || (() => (router.canGoBack() ? router.back() : router.replace('/')));
  const iosSheet = sheet && Platform.OS === 'ios';
  // Pinned mod: içerik kayınca alt çizgi ve yumuşak gölge belirir; ekranın büyük başlığı varsa küçük
  // başlık ancak o kayınca görünür (aşağıdan yukarı hafif kayarak).
  const line = ctx ? ctx.scrollY.interpolate({ inputRange: [0, 14], outputRange: [0, 1], extrapolate: 'clamp' }) : 0;
  const titleOpacity = ctx?.largeTitle ? ctx.scrollY.interpolate({ inputRange: [28, 64], outputRange: [0, 1], extrapolate: 'clamp' }) : 1;
  const titleShift = ctx?.largeTitle ? ctx.scrollY.interpolate({ inputRange: [28, 64], outputRange: [6, 0], extrapolate: 'clamp' }) : 0;
  return (
    <View style={[styles.header, { paddingTop: iosSheet ? space.md : insets.top + 6 }, transparent ? null : { backgroundColor: dark ? colors.forest : colors.bg }]}>
      {!transparent ? (
        <Animated.View pointerEvents="none" style={[styles.headerShade, dark && styles.headerShadeDark, { opacity: line }]}>
          <View style={[styles.headerLine, dark && { backgroundColor: colors.hairlineInverse }]} />
        </Animated.View>
      ) : null}
      {iosSheet ? <View style={[styles.grabber, dark && { backgroundColor: colors.textOnInverseSecondary }]} /> : null}
      <IconButton
        name={close ? 'x' : 'chevron-left'}
        label={close ? t('Kapat') : t('Geri')}
        onPress={back}
        variant={transparent ? 'glass' : dark ? 'chipInverse' : 'chip'}
        size={40}
        iconSize={close ? 20 : 22}
        style={styles.headerBtn}
      />
      <Animated.View style={{ flex: 1, alignItems: 'center', paddingHorizontal: space.xxs, opacity: titleOpacity, transform: [{ translateY: titleShift }] }}>
        {title ? (
          <Text maxFontSizeMultiplier={1.3} accessibilityRole="header" numberOfLines={1} style={[styles.headerTitle, dark && { color: colors.cream }]}>
            {title}
          </Text>
        ) : null}
        {subtitle ? (
          <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.headerSub, dark && { color: colors.accentOnInverse }]}>
            {subtitle}
          </Text>
        ) : null}
      </Animated.View>
      <View style={[styles.headerRight, styles.headerBtn]}>{right}</View>
    </View>
  );
}

/* ---------------------------------------------------------- durumlar */

export function EmptyState({ icon = 'inbox', title, body, action, onAction, style }) {
  return (
    <View style={[styles.empty, style]} accessibilityLiveRegion="polite">
      <View style={styles.emptyHalo}>
        <View style={styles.emptyIcon}>
          <Icon name={icon} size={26} color={colors.primary} strokeWidth={1.5} />
        </View>
      </View>
      <T v="title" style={{ textAlign: 'center', marginTop: space.lg, fontSize: 20, lineHeight: 26 }}>{title}</T>
      <Ornament style={{ marginTop: space.sm, width: 120 }} />
      {body ? <T v="footnote" style={{ textAlign: 'center', marginTop: space.sm, maxWidth: 290 }}>{body}</T> : null}
      {action ? <Button title={action} variant="secondary" small onPress={onAction} style={{ marginTop: space.md }} /> : null}
    </View>
  );
}

/* ----------------------------------------------------------- iskelet (yükleme) */

// Tüm iskeletler tek bir ortak animasyonla senkron parıldar (her biri ayrı döngü kurmaz).
// "Hareketi azalt" açıksa parıltı yok, yalnızca sabit ton.
const shimmer = { value: new Animated.Value(0), loop: null, users: 0, reduce: false };
AccessibilityInfo.isReduceMotionEnabled?.()
  .then((r) => {
    shimmer.reduce = !!r;
  })
  .catch(() => {});

function useShimmer() {
  useEffect(() => {
    shimmer.users += 1;
    if (!shimmer.loop && !shimmer.reduce) {
      shimmer.value.setValue(0);
      shimmer.loop = Animated.loop(Animated.timing(shimmer.value, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.ease), useNativeDriver: ND }));
      shimmer.loop.start();
    }
    return () => {
      shimmer.users -= 1;
      if (shimmer.users <= 0 && shimmer.loop) {
        shimmer.loop.stop();
        shimmer.loop = null;
      }
    };
  }, []);
  return shimmer.value;
}

const SHINE = isDark ? ['rgba(255,255,255,0)', 'rgba(255,255,255,0.07)', 'rgba(255,255,255,0)'] : ['rgba(255,255,255,0)', 'rgba(255,255,255,0.65)', 'rgba(255,255,255,0)'];

/** Tek iskelet parçası. `tone="inverse"` koyu (fotoğraf/kart) zemin üstünde kullanılır. */
export function Skeleton({ width = '100%', height = 16, radius: r = radius.sm, style, tone }) {
  const v = useShimmer();
  const [w, setW] = useState(0);
  const bg = tone === 'inverse' ? 'rgba(255,255,255,0.10)' : colors.surfaceMuted;
  const band = Math.max(80, w * 0.6);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={[{ width, height, borderRadius: r, backgroundColor: bg, overflow: 'hidden' }, style]}
    >
      {w > 0 && !shimmer.reduce ? (
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { width: band, transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [-band, w + band] }) }] }]}
        >
          <LinearGradient colors={tone === 'inverse' ? ['rgba(255,255,255,0)', 'rgba(255,255,255,0.12)', 'rgba(255,255,255,0)'] : SHINE} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
        </Animated.View>
      ) : null}
    </View>
  );
}

/** Ekran okuyucuya tek seferde "Yükleniyor" der; içindekiler gizlidir. */
export function SkeletonGroup({ children, style, label }) {
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label || t('Yükleniyor')} accessibilityState={{ busy: true }} style={style}>
      {children}
    </View>
  );
}

/** Paragraf: son satır kısa. */
export function SkeletonText({ lines = 3, lineHeight = 14, gap = 10, lastWidth = '60%', style, tone }) {
  return (
    <View style={[{ gap }, style]}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} tone={tone} height={lineHeight} width={i === lines - 1 && lines > 1 ? lastWidth : '100%'} />
      ))}
    </View>
  );
}

/** Liste satırı: solda görsel/ikon, iki satır metin, sağda kısa değer. */
export function SkeletonRow({ media = 44, round = false, trailing = true, style }) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm }, style]}>
      {media ? <Skeleton width={media} height={media} radius={round ? radius.pill : radius.md} /> : null}
      <View style={{ flex: 1, gap: 8 }}>
        <Skeleton width="58%" height={14} />
        <Skeleton width="36%" height={12} />
      </View>
      {trailing ? <Skeleton width={48} height={14} /> : null}
    </View>
  );
}

/** Detay sayfası (ürün, kampanya): büyük görsel + başlık + paragraf + buton. */
export function SkeletonDetail({ imageHeight = 300 }) {
  return (
    <SkeletonGroup>
      <Skeleton height={imageHeight} radius={radius.xl} />
      <Skeleton width="40%" height={12} style={{ marginTop: space.lg }} />
      <Skeleton width="75%" height={28} style={{ marginTop: space.sm }} />
      <SkeletonText lines={3} style={{ marginTop: space.lg }} />
      <Skeleton height={54} radius={14} style={{ marginTop: space.xl }} />
    </SkeletonGroup>
  );
}

/** Kart: üstte görsel, altta başlık + açıklama. */
export function SkeletonCard({ imageHeight = 140, width = '100%', style, lines = 2 }) {
  return (
    <View style={[{ width, borderRadius: radius.lg, backgroundColor: colors.surface, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border }, style]}>
      <Skeleton height={imageHeight} radius={0} />
      <View style={{ padding: space.md, gap: 8 }}>
        <Skeleton width="70%" height={16} />
        {lines > 1 ? <Skeleton width="45%" height={12} /> : null}
      </View>
    </View>
  );
}

// Demo için kısa yükleme durumu (gerçek API gelince kaldırılır)
export function useFakeLoading(ms = 650) {
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const tm = setTimeout(() => setLoading(false), ms);
    return () => clearTimeout(tm);
  }, [ms]);
  return loading;
}

/* ----------------------------------------------------------- küçükler */

export function Tag({ label, tone = 'neutral', icon, style }) {
  const tc = {
    neutral: { bg: colors.surfaceMuted, fg: colors.textSecondary },
    primary: { bg: colors.primarySoft, fg: colors.primary },
    accent: { bg: colors.accentSoft, fg: colors.accentText },
    inverse: { bg: 'rgba(247,243,234,0.12)', fg: colors.cream },
  }[tone];
  return (
    <View style={[styles.tag, { backgroundColor: tc.bg }, style]}>
      {icon ? <Icon name={icon} size={12} color={tc.fg} strokeWidth={2} /> : null}
      <Text maxFontSizeMultiplier={1.3} style={[styles.tagText, { color: tc.fg }]}>{label}</Text>
    </View>
  );
}

/** Yuvarlak kimlik rozeti. `icon` verilirse baş harfler yerine sabit kullanıcı ikonu gösterilir (profil fotoğrafı yok). */
export function Avatar({ name = '', size = 44, tone = 'soft', icon = false }) {
  const dark = tone === 'dark';
  if (icon) {
    return (
      <View accessibilityElementsHidden style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: dark ? colors.forest : colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="user" size={Math.round(size * 0.5)} color={dark ? colors.cream : colors.primary} strokeWidth={1.8} />
      </View>
    );
  }
  const initials = name
    .split(' ')
    .map((s) => s[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return (
    <View accessibilityElementsHidden style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: dark ? colors.forest : colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
      <Text maxFontSizeMultiplier={1} style={{ fontFamily: fonts.bold, fontSize: size * 0.36, color: dark ? colors.cream : colors.primary }}>{initials}</Text>
    </View>
  );
}

export function IconBadge({ name, size = 44, bg = colors.primarySoft, color = colors.primary, radiusV = radius.md, iconSize }) {
  return (
    <View style={{ width: size, height: size, borderRadius: radiusV, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={name} size={iconSize || Math.round(size * 0.48)} color={color} />
    </View>
  );
}

/** Editoryal giriş satırı: kısa altın çizgi + italik serif (ör. "— Kahve notları"). */
export function Kicker({ children, light, style }) {
  return (
    <View style={[styles.kicker, style]}>
      <View style={[styles.kickerRule, light && { backgroundColor: colors.accentOnInverse }]} />
      <T v="kicker" style={light && { color: colors.accentOnInverse }}>{children}</T>
    </View>
  );
}

/** Süs ayracı: altın ince çizgi — ✦ — altın ince çizgi. Bölüm sonları ve boş durumlar için. */
export function Ornament({ style, light, glyph = '✦' }) {
  const c = light ? colors.accentOnInverse : colors.accent;
  return (
    <View style={[styles.ornament, { width: '100%' }, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.ornamentRule, light && { backgroundColor: colors.hairlineInverse }]} />
      <Text style={{ color: c, fontSize: 10, lineHeight: 12 }}>{glyph}</Text>
      <View style={[styles.ornamentRule, light && { backgroundColor: colors.hairlineInverse }]} />
    </View>
  );
}

export function Divider({ style, inset = 0 }) {
  return <View style={[{ height: StyleSheet.hairlineWidth * 2, backgroundColor: colors.hairline, marginLeft: inset }, style]} />;
}

export function ProgressBar({ value, color = colors.primary, track = colors.surfaceMuted, height = 6, style, label }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: pct }}
      style={[{ height, borderRadius: height, backgroundColor: track, overflow: 'hidden' }, style]}
    >
      <View style={{ width: `${pct}%`, height: '100%', backgroundColor: color, borderRadius: height }} />
    </View>
  );
}

// Defne yaprağı dalı — marka süsü (yalnızca dekor, ekran okuyucudan gizli)
export function LaurelSprig({ size = 60, color = colors.gold, opacity = 1, style, flip }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={[{ width: size, height: size, opacity }, flip && { transform: [{ scaleX: -1 }] }, style]}>
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Path d="M10 56 C 26 44, 40 30, 52 8" stroke={color} strokeWidth={1.5} fill="none" strokeLinecap="round" />
      <Path d="M18 49 C 10 47, 6 41, 6 35 C 13 36, 18 41, 18 49 Z" fill={color} />
      <Path d="M18 49 C 22 42, 28 41, 32 42 C 30 48, 24 51, 18 49 Z" fill={color} />
      <Path d="M28 38 C 20 36, 17 30, 17 24 C 24 25, 28 31, 28 38 Z" fill={color} />
      <Path d="M28 38 C 32 31, 38 30, 42 31 C 40 37, 34 40, 28 38 Z" fill={color} />
      <Path d="M38 26 C 31 23, 29 17, 30 11 C 36 13, 39 19, 38 26 Z" fill={color} />
      <Path d="M38 26 C 42 20, 48 19, 51 21 C 48 26, 43 28, 38 26 Z" fill={color} />
    </Svg>
    </View>
  );
}

export function LeafMark({ size = 22, color = colors.cream, filled }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14z" fill={filled ? color : 'none'} stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
      <Path d="M5 19 13 11" stroke={filled ? colors.forest : color} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

/* ----------------------------------------------------------- marka */

// Defne yaprağı işareti (marka). Dekoratif; Wordmark içinde ekran okuyucudan gizlenir.
export function BrandLeaf({ size = 20, color = colors.primary }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M4 22C8.5 17 12.5 11.5 19.5 3.5" stroke={color} strokeWidth={1.4} strokeLinecap="round" fill="none" />
      <Path d="M19.5 3.5C12.6 3.6 9.6 8.6 11.2 14.2 16.6 13 19.8 8.9 19.5 3.5Z" fill={color} />
      <Path d="M8.6 17C3.9 16.4 1.8 12.6 2.6 8.9 6.6 9.6 9 12.6 8.6 17Z" fill={color} opacity={0.72} />
    </Svg>
  );
}

const WM = {
  xs: { fs: 17, cafe: 8, leaf: 18, line: 10, gap: 4 },
  sm: { fs: 22, cafe: 9, leaf: 24, line: 12, gap: 5 },
  md: { fs: 30, cafe: 10, leaf: 32, line: 16, gap: 6 },
  lg: { fs: 42, cafe: 12, leaf: 44, line: 22, gap: 8 },
};

// "Serenity" (Playfair) + defne yaprağı + aralıklı "CAFE" — logodaki kilit düzenin sade hali.
// tone: dark (açık zemin) | light (koyu zemin / fotoğraf). Ekran okuyucu: "Serenity Cafe".
export function Wordmark({ size = 'md', tone = 'dark', mark = true, align = 'left', style }) {
  const S = WM[size] || WM.md;
  const light = tone === 'light';
  const fg = light ? colors.cream : colors.textStrong;
  const sub = light ? colors.accentOnInverse : colors.accentText; // 7.8:1 / 5.6:1
  const leaf = light ? colors.accent : colors.primary;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="Serenity Cafe"
      style={[{ flexDirection: 'row', alignItems: 'flex-start', gap: S.gap, alignSelf: align === 'center' ? 'center' : 'flex-start' }, style]}
    >
      {mark ? (
        <View style={{ height: Math.round(S.fs * 1.12), justifyContent: 'center', marginTop: -S.fs * 0.08 }}>
          <BrandLeaf size={S.leaf} color={leaf} />
        </View>
      ) : null}
      <View style={{ alignItems: 'center' }}>
        <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: fonts.serif, fontSize: S.fs, lineHeight: Math.round(S.fs * 1.12), letterSpacing: 0.2, color: fg }}>
          Serenity
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: S.cafe * 0.6, marginTop: S.fs * 0.02 }}>
          <View style={{ width: S.line, height: 1, backgroundColor: sub, opacity: 0.7 }} />
          <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: fonts.bold, fontSize: S.cafe, lineHeight: S.cafe + 4, letterSpacing: S.cafe * 0.55, paddingLeft: S.cafe * 0.55, color: sub }}>
            CAFE
          </Text>
          <View style={{ width: S.line, height: 1, backgroundColor: sub, opacity: 0.7 }} />
        </View>
      </View>
    </View>
  );
}

/* ----------------------------------------------------------- görseller */

// Fotoğraf okunurluğu için espresso tonlu scrim (gradient yalnızca burada kullanılır).
// position="bottom": metin alt %45'e yerleşir (opaklık ≥ 0.72). position="top": yüzen düğmeler için.
export function Scrim({ position = 'bottom', style }) {
  const top = position === 'top';
  return (
    <LinearGradient
      pointerEvents="none"
      colors={top ? [colors.scrimTop, 'rgba(28,20,14,0)'] : colors.scrim}
      locations={top ? [0, 1] : [0, 0.3, 0.55, 1]}
      style={[StyleSheet.absoluteFill, top && { bottom: undefined, height: 120 }, style]}
    />
  );
}

// Fotoğraf: yüklenene kadar sıcak yer tutucu (iskelet), sonra yumuşak belirme.
// Kapsayıcı boyutu style / ratio ile verilir; children fotoğrafın üstüne çizilir.
export function Photo({ source, ratio, style, imageStyle, children, rounded, accessibilityLabel }) {
  const o = useRef(new Animated.Value(0)).current;
  const [loaded, setLoaded] = useState(false);
  const shown = useRef(false);
  const reveal = () => {
    if (shown.current) return;
    shown.current = true;
    setLoaded(true);
    Animated.timing(o, { toValue: 1, duration: motion.base, useNativeDriver: ND }).start();
  };
  // onLoad gelmezse (önbellek / platform farkı) görsel yine de görünür olsun
  useEffect(() => {
    const tm = setTimeout(reveal, 1200);
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <View
      accessible={!!accessibilityLabel}
      accessibilityRole={accessibilityLabel ? 'image' : undefined}
      accessibilityLabel={accessibilityLabel}
      accessibilityIgnoresInvertColors
      style={[styles.photo, ratio ? { aspectRatio: ratio } : null, rounded ? { borderRadius: radius[rounded] ?? rounded } : null, style]}
    >
      {!loaded ? <Skeleton height="100%" radius={0} style={StyleSheet.absoluteFill} /> : null}
      <Animated.Image source={source} resizeMode="cover" onLoad={reveal} style={[StyleSheet.absoluteFill, { width: '100%', height: '100%', opacity: o }, imageStyle]} />
      {children}
    </View>
  );
}

// Sayfalama noktaları: kaydırma konumuna bağlı (x: Animated.Value, step: sayfa genişliği)
export function PageDots({ count, x, step, style, light }) {
  const on = light ? colors.cream : colors.primary;
  const off = light ? 'rgba(247,243,234,0.4)' : colors.hairlineStrong;
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 8 }, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: count }).map((_, i) => {
        const range = [(i - 1) * step, i * step, (i + 1) * step];
        const width = x.interpolate({ inputRange: range, outputRange: [6, 22, 6], extrapolate: 'clamp' });
        const backgroundColor = x.interpolate({ inputRange: range, outputRange: [off, on, off], extrapolate: 'clamp' });
        return <Animated.View key={i} style={{ width, height: 6, borderRadius: 3, backgroundColor }} />;
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  btn: { minHeight: 54, borderRadius: 14, borderWidth: 1, paddingHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs },
  btnSmall: { minHeight: 44, paddingHorizontal: space.lg },
  btnText: { fontFamily: fonts.bold, fontSize: 16, letterSpacing: 0.1 },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, padding: space.md, ...elevation.card },
  sectionHeader: { flexDirection: 'row', alignItems: 'flex-end', marginBottom: space.sm },
  sectionAction: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 32 },
  sectionActionText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primary },
  group: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, overflow: 'hidden', ...elevation.card },
  groupTitle: { marginBottom: space.xs, marginLeft: space.xxs },
  groupFooter: { marginTop: space.xs, marginHorizontal: space.xxs },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.md, gap: space.sm },
  rowIcon: { width: 34, height: 34, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  rowSep: { height: StyleSheet.hairlineWidth * 2, backgroundColor: colors.hairline, marginLeft: 62 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.hairline },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  chipCount: { fontFamily: fonts.semibold, fontSize: 12, color: colors.textSecondary },
  seg: { flexDirection: 'row', backgroundColor: colors.surfaceMuted, borderRadius: radius.md, padding: 4, minHeight: 44 },
  segThumb: { position: 'absolute', top: 4, bottom: 4, left: 4, backgroundColor: colors.surface, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.hairline },
  segItem: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', minHeight: 36 },
  segText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.textSecondary },
  field: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.md, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.hairlineStrong },
  fieldInput: { flex: 1, minHeight: 50, fontFamily: fonts.medium, fontSize: 16, color: colors.text },
  fieldMsg: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  footer: { paddingHorizontal: layout.gutter, paddingTop: space.sm, backgroundColor: colors.bg, borderTopWidth: 1, borderTopColor: colors.hairline },
  pageTitle: { flexDirection: 'row', alignItems: 'flex-start', paddingTop: space.xs, paddingBottom: space.lg },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm, paddingBottom: space.xs, gap: space.xs, minHeight: 56, zIndex: 2 },
  headerBtn: { minWidth: 40 },
  headerRight: { alignItems: 'flex-end', flexDirection: 'row', justifyContent: 'flex-end', gap: space.xxs },
  headerShade: { ...StyleSheet.absoluteFill, boxShadow: '0px 12px 22px -16px rgba(0,0,0,0.7)' },
  headerShadeDark: { boxShadow: '0px 10px 18px -14px rgba(0,0,0,0.6)' },
  headerSub: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16, color: colors.accentText, marginTop: 1 },
  titleRule: { flexDirection: 'row', alignItems: 'center', marginTop: space.sm, gap: 6 },
  titleRuleGold: { width: 28, height: 3, borderRadius: 2 },
  titleRuleTail: { width: 6, height: 3, borderRadius: 2, backgroundColor: colors.gilt },
  grabber: { position: 'absolute', top: 6, left: '50%', marginLeft: -18, width: 36, height: 5, borderRadius: 3, backgroundColor: colors.border },
  headerTitle: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 22, color: colors.textStrong },
  empty: { alignItems: 'center', paddingVertical: space.xxxl, paddingHorizontal: space.xl },
  emptyHalo: { width: 84, height: 84, borderRadius: 42, borderWidth: 1, borderColor: colors.gilt, alignItems: 'center', justifyContent: 'center' },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  sticky: { backgroundColor: colors.bg, marginHorizontal: -layout.gutter, paddingHorizontal: layout.gutter },
  stickyLine: { borderBottomWidth: StyleSheet.hairlineWidth * 2, borderBottomColor: colors.hairline },
  largeTitle: { flexDirection: 'row', alignItems: 'flex-start', paddingTop: space.xxs, paddingBottom: space.lg },
  headerLine: { position: 'absolute', left: 0, right: 0, bottom: 0, height: StyleSheet.hairlineWidth * 2, backgroundColor: colors.hairline },
  kicker: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  kickerRule: { width: 18, height: StyleSheet.hairlineWidth * 2, backgroundColor: colors.gilt },
  ornament: { flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'center' },
  ornamentRule: { flex: 1, height: StyleSheet.hairlineWidth * 2, backgroundColor: colors.gilt },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', height: 22, paddingHorizontal: 8, borderRadius: radius.xs },
  tagText: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 0.3 },
  photo: { overflow: 'hidden', backgroundColor: colors.surfaceOat },
  dotBadge: { position: 'absolute', top: 10, right: 11, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.danger, borderWidth: 1.5, borderColor: colors.bg },
});
