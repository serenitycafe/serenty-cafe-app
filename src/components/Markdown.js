/**
 * Yasal metinler için küçük Markdown görüntüleyici: başlık (#, ##, ###), paragraf, madde (-, *, 1.),
 * **kalın**, [bağlantı](href), tablo (| a | b |, basit satırlar), alıntı (>), yatay çizgi.
 */
import { StyleSheet, View } from 'react-native';

import { colors, fonts, space } from '../theme';
import { T } from './ui';

function inline(text, onLink, keyBase) {
  const out = [];
  const re = /(\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)]+)\))/g;
  let last = 0;
  let m;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[2]) {
      out.push(
        <T key={`${keyBase}-b${i++}`} v="body" style={styles.bold}>
          {m[2]}
        </T>,
      );
    } else {
      const href = m[4];
      out.push(
        <T key={`${keyBase}-l${i++}`} v="body" style={styles.link} accessibilityRole="link" onPress={() => onLink?.(href)}>
          {m[3]}
        </T>,
      );
    }
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export default function Markdown({ source, onLink }) {
  const lines = String(source || '').replace(/\r/g, '').split('\n');
  const blocks = [];
  let para = [];
  const flush = () => {
    if (para.length) blocks.push({ t: 'p', text: para.join(' ') });
    para = [];
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      flush();
      continue;
    }
    let m;
    if ((m = /^(#{1,4})\s+(.*)$/.exec(line))) {
      flush();
      blocks.push({ t: 'h', level: m[1].length, text: m[2] });
    } else if ((m = /^\s*[-*]\s+(.*)$/.exec(line))) {
      flush();
      blocks.push({ t: 'li', text: m[1], indent: /^\s{2,}/.test(line) });
    } else if ((m = /^\s*(\d+)[.)]\s+(.*)$/.exec(line))) {
      flush();
      blocks.push({ t: 'oli', n: m[1], text: m[2] });
    } else if ((m = /^>\s?(.*)$/.exec(line))) {
      flush();
      blocks.push({ t: 'q', text: m[1] });
    } else if (/^\|/.test(line)) {
      flush();
      if (/^\|[\s:|-]+\|$/.test(line)) continue; // ayraç satırı
      blocks.push({ t: 'tr', cells: line.replace(/^\||\|$/g, '').split('|').map((c) => c.trim()) });
    } else if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
      flush();
      blocks.push({ t: 'hr' });
    } else {
      para.push(line.trim());
    }
  }
  flush();

  return (
    <View>
      {blocks.map((b, i) => {
        const k = `b${i}`;
        if (b.t === 'h') {
          return (
            <T key={k} v={b.level <= 2 ? 'headline' : 'callout'} accessibilityRole="header" style={[styles.h, b.level <= 2 && styles.h2]}>
              {inline(b.text, onLink, k)}
            </T>
          );
        }
        if (b.t === 'li' || b.t === 'oli') {
          return (
            <View key={k} style={[styles.li, b.indent && { paddingLeft: space.lg }]}>
              <T v="body" style={styles.bullet}>{b.t === 'oli' ? `${b.n}.` : '•'}</T>
              <T v="body" style={styles.p}>{inline(b.text, onLink, k)}</T>
            </View>
          );
        }
        if (b.t === 'q') {
          return (
            <View key={k} style={styles.quote}>
              <T v="body" style={styles.p}>{inline(b.text, onLink, k)}</T>
            </View>
          );
        }
        if (b.t === 'tr') {
          return (
            <View key={k} style={styles.tr}>
              {b.cells.map((c, j) => (
                <T key={j} v="footnote" style={[styles.td, j === 0 && styles.bold]}>{inline(c, onLink, `${k}-${j}`)}</T>
              ))}
            </View>
          );
        }
        if (b.t === 'hr') return <View key={k} style={styles.hr} />;
        return (
          <T key={k} v="body" style={[styles.p, styles.pBlock]}>
            {inline(b.text, onLink, k)}
          </T>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  h: { marginTop: space.lg, marginBottom: space.xs, color: colors.textStrong },
  h2: { fontFamily: fonts.serif },
  p: { color: colors.text, flex: 1 },
  pBlock: { marginBottom: space.sm },
  bold: { fontFamily: fonts.bold, color: colors.textStrong },
  link: { color: colors.primary, textDecorationLine: 'underline', fontFamily: fonts.semibold },
  li: { flexDirection: 'row', gap: space.xs, marginBottom: space.xxs, paddingLeft: space.xxs },
  bullet: { color: colors.textSecondary, minWidth: 16 },
  quote: { borderLeftWidth: 3, borderLeftColor: colors.accent, paddingLeft: space.sm, marginVertical: space.xs },
  tr: { flexDirection: 'row', gap: space.sm, paddingVertical: space.xs, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.hairline },
  td: { flex: 1, color: colors.text },
  hr: { height: 1, backgroundColor: colors.hairline, marginVertical: space.md },
});
