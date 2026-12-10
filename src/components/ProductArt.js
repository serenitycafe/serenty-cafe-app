import { View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { colors } from '../theme';

// Ürün illüstrasyonları (görsel yerine vektör çizim; tüm menü tutarlı ve şık görünür)
export default function ProductArt({ type = 'latte', tint = '#C9A27A', size = 96, bg = colors.cream, round = true }) {
  return (
    <View style={{ width: size, height: size, borderRadius: round ? size / 2 : size * 0.22, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      <Svg width={size * 0.86} height={size * 0.86} viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id="cup" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#FFFFFF" />
            <Stop offset="1" stopColor="#E9E4D8" />
          </LinearGradient>
          <LinearGradient id="glass" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.85" />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0.35" />
          </LinearGradient>
          <LinearGradient id="liq" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={tint} stopOpacity="0.95" />
            <Stop offset="1" stopColor={tint} stopOpacity="1" />
          </LinearGradient>
        </Defs>
        <Ellipse cx="50" cy="90" rx="34" ry="5" fill="#193B24" opacity="0.10" />
        {ART[type] ? ART[type](tint) : ART.latte(tint)}
      </Svg>
    </View>
  );
}

const ART = {
  latte: (t) => (
    <G>
      <Ellipse cx="50" cy="84" rx="36" ry="7" fill="#FFFFFF" stroke="#E2DCCD" strokeWidth="1.2" />
      <Path d="M22 44 h56 l-6 32 a10 10 0 0 1 -10 8 h-24 a10 10 0 0 1 -10 -8 z" fill="url(#cup)" stroke="#E2DCCD" strokeWidth="1.2" />
      <Path d="M77 50 a10 10 0 0 1 0 20 h-3" fill="none" stroke="#E2DCCD" strokeWidth="4" strokeLinecap="round" />
      <Ellipse cx="50" cy="44" rx="28" ry="8" fill={t} />
      <Ellipse cx="50" cy="44" rx="28" ry="8" fill="none" stroke="#FFFFFF" strokeWidth="2" />
      <Path d="M50 49 C 43 45, 43 40, 50 37 C 57 40, 57 45, 50 49 Z" fill="#F7F3EA" opacity="0.95" />
      <Path d="M50 49 L50 38" stroke={t} strokeWidth="0.8" />
      <Path d="M40 30 c -3 -5 3 -7 0 -12 M50 28 c -3 -5 3 -7 0 -12 M60 30 c -3 -5 3 -7 0 -12" stroke="#78936A" strokeWidth="1.6" fill="none" strokeLinecap="round" opacity="0.5" />
    </G>
  ),
  espresso: (t) => (
    <G>
      <Ellipse cx="50" cy="84" rx="30" ry="6" fill="#FFFFFF" stroke="#E2DCCD" strokeWidth="1.2" />
      <Path d="M28 52 h44 l-4 22 a9 9 0 0 1 -9 8 h-18 a9 9 0 0 1 -9 -8 z" fill="url(#cup)" stroke="#E2DCCD" strokeWidth="1.2" />
      <Path d="M71 56 a8 8 0 0 1 0 16 h-3" fill="none" stroke="#E2DCCD" strokeWidth="3.5" strokeLinecap="round" />
      <Ellipse cx="50" cy="52" rx="22" ry="6" fill={t} />
      <Ellipse cx="46" cy="51" rx="9" ry="2.4" fill="#C79A6B" opacity="0.6" />
      <Path d="M44 40 c -3 -5 3 -7 0 -12 M56 40 c -3 -5 3 -7 0 -12" stroke="#78936A" strokeWidth="1.6" fill="none" strokeLinecap="round" opacity="0.5" />
    </G>
  ),
  turkish: (t) => (
    <G>
      <Ellipse cx="50" cy="84" rx="30" ry="6" fill="#2D5925" />
      <Ellipse cx="50" cy="82.5" rx="30" ry="6" fill="#3A6E31" />
      <Path d="M32 52 h36 l-3 22 a8 8 0 0 1 -8 7 h-14 a8 8 0 0 1 -8 -7 z" fill="#FFFFFF" stroke="#E2DCCD" strokeWidth="1.2" />
      <Path d="M33 58 h34" stroke="#C5A46D" strokeWidth="2" />
      <Path d="M35 72 h30" stroke="#C5A46D" strokeWidth="1.2" />
      <Ellipse cx="50" cy="52" rx="18" ry="5" fill={t} />
      <Ellipse cx="50" cy="52" rx="13" ry="3" fill="#8A6040" />
      <Rect x="72" y="66" width="10" height="10" rx="2" fill="#F2C6D0" />
      <Rect x="73" y="62" width="8" height="5" rx="2" fill="#FFFFFF" opacity="0.8" />
    </G>
  ),
  iced: (t) => (
    <G>
      <Path d="M30 24 h40 l-5 58 a6 6 0 0 1 -6 5 h-18 a6 6 0 0 1 -6 -5 z" fill="url(#glass)" stroke="#D6DED2" strokeWidth="1.4" />
      <Path d="M32.5 40 h35 l-3.8 42 a5 5 0 0 1 -5 4 h-17.4 a5 5 0 0 1 -5 -4 z" fill="url(#liq)" />
      <Path d="M32.5 40 h35 l-0.6 7 h-33.8 z" fill="#F7F3EA" opacity="0.8" />
      <Rect x="38" y="46" width="11" height="11" rx="2" fill="#FFFFFF" opacity="0.55" transform="rotate(12 43 51)" />
      <Rect x="51" y="54" width="10" height="10" rx="2" fill="#FFFFFF" opacity="0.5" transform="rotate(-10 56 59)" />
      <Path d="M56 10 L 50 70" stroke="#2D5925" strokeWidth="4" strokeLinecap="round" />
      <Path d="M56 10 L 64 8" stroke="#2D5925" strokeWidth="4" strokeLinecap="round" />
    </G>
  ),
  lemonade: (t) => (
    <G>
      <Path d="M30 28 h40 l-4 56 a5 5 0 0 1 -5 4 h-22 a5 5 0 0 1 -5 -4 z" fill="url(#glass)" stroke="#D6DED2" strokeWidth="1.4" />
      <Path d="M32 38 h36 l-3.3 45 a4 4 0 0 1 -4 3.5 h-21.4 a4 4 0 0 1 -4 -3.5 z" fill={t} opacity="0.85" />
      <Circle cx="44" cy="58" r="2" fill="#FFFFFF" opacity="0.7" />
      <Circle cx="55" cy="70" r="1.6" fill="#FFFFFF" opacity="0.7" />
      <Circle cx="50" cy="48" r="1.4" fill="#FFFFFF" opacity="0.7" />
      <Circle cx="68" cy="30" r="11" fill="#F2D36B" stroke="#FFFFFF" strokeWidth="2" />
      <Path d="M68 19 v22 M57 30 h22 M60 22 l16 16 M76 22 l-16 16" stroke="#FFFFFF" strokeWidth="1.2" opacity="0.8" />
      <Path d="M36 30 c -6 -8 0 -14 6 -12 c 0 6 -2 10 -6 12 z" fill="#4E8A3F" />
    </G>
  ),
  tea: (t) => (
    <G>
      <Ellipse cx="50" cy="86" rx="24" ry="5" fill="#C5A46D" />
      <Ellipse cx="50" cy="84.5" rx="24" ry="5" fill="#E3CB9A" />
      <Path d="M36 30 h28 c 0 10 -7 16 -7 26 c 0 8 6 12 6 22 a4 4 0 0 1 -4 4 h-18 a4 4 0 0 1 -4 -4 c 0 -10 6 -14 6 -22 c 0 -10 -7 -16 -7 -26 z" fill="url(#glass)" stroke="#D6DED2" strokeWidth="1.4" />
      <Path d="M38 38 h24 c -1.5 7 -6 11 -6 18 c 0 8 6 12 6 21 a3 3 0 0 1 -3 3 h-18 a3 3 0 0 1 -3 -3 c 0 -9 6 -13 6 -21 c 0 -7 -4.5 -11 -6 -18 z" fill={t} />
      <Path d="M44 22 c -3 -5 3 -7 0 -12 M56 22 c -3 -5 3 -7 0 -12" stroke="#78936A" strokeWidth="1.6" fill="none" strokeLinecap="round" opacity="0.5" />
    </G>
  ),
  herbal: (t) => (
    <G>
      <Path d="M26 46 h48 l-5 30 a10 10 0 0 1 -10 8 h-18 a10 10 0 0 1 -10 -8 z" fill="url(#glass)" stroke="#D6DED2" strokeWidth="1.4" />
      <Path d="M28 52 h44 l-4 23 a8 8 0 0 1 -8 7 h-20 a8 8 0 0 1 -8 -7 z" fill={t} opacity="0.75" />
      <Path d="M44 68 c -8 -6 -6 -14 2 -16 c 4 6 2 12 -2 16 z" fill="#2D5925" />
      <Path d="M54 72 c 2 -8 9 -10 14 -6 c -4 6 -9 8 -14 6 z" fill="#4E8A3F" />
      <Path d="M58 14 v32" stroke="#C5A46D" strokeWidth="1.2" />
      <Rect x="53" y="10" width="10" height="8" rx="1.5" fill="#C5A46D" />
    </G>
  ),
  kunefe: () => (
    <G>
      <Ellipse cx="50" cy="72" rx="40" ry="14" fill="#9C7B45" />
      <Ellipse cx="50" cy="68" rx="40" ry="14" fill="#C5A46D" />
      <Ellipse cx="50" cy="64" rx="31" ry="10" fill="#E39B3B" />
      <Ellipse cx="50" cy="62" rx="31" ry="10" fill="#F0B04F" />
      <Path d="M26 60 q6 -4 10 0 t10 0 t10 0 t10 0 t10 0" stroke="#D2862C" strokeWidth="1.5" fill="none" />
      <Path d="M28 66 q6 -4 10 0 t10 0 t10 0 t10 0 t8 0" stroke="#D2862C" strokeWidth="1.5" fill="none" />
      <Circle cx="44" cy="58" r="1.6" fill="#4E8A3F" />
      <Circle cx="52" cy="60" r="1.6" fill="#4E8A3F" />
      <Circle cx="58" cy="56" r="1.6" fill="#4E8A3F" />
      <Circle cx="48" cy="54" r="1.6" fill="#4E8A3F" />
      <Ellipse cx="72" cy="38" rx="10" ry="6" fill="#FFFFFF" />
      <Ellipse cx="72" cy="36" rx="7" ry="4" fill="#F7F3EA" />
    </G>
  ),
  cake: (t) => (
    <G>
      <Ellipse cx="50" cy="82" rx="38" ry="8" fill="#FFFFFF" stroke="#E2DCCD" strokeWidth="1.2" />
      <Path d="M20 58 L 64 40 L 82 58 Z" fill={t} />
      <Path d="M20 58 v18 h62 v-18 z" fill={t} />
      <Path d="M20 64 h62" stroke="#F7F3EA" strokeWidth="3" />
      <Path d="M20 70 h62" stroke="#000" strokeOpacity="0.08" strokeWidth="2" />
      <Path d="M20 58 L 64 40 L 82 58 Z" fill="#FFFFFF" opacity="0.18" />
      <Circle cx="64" cy="38" r="5" fill="#C8553D" />
      <Path d="M64 33 c 1 -4 4 -5 6 -5" stroke="#2D5925" strokeWidth="1.5" fill="none" />
    </G>
  ),
  croissant: () => (
    <G>
      <Ellipse cx="50" cy="80" rx="38" ry="7" fill="#FFFFFF" stroke="#E2DCCD" strokeWidth="1.2" />
      <Path d="M14 66 C 18 46, 34 34, 50 34 C 66 34, 82 46, 86 66 C 80 70, 72 64, 68 58 C 62 64, 38 64, 32 58 C 28 64, 20 70, 14 66 Z" fill="#E1B66B" />
      <Path d="M32 58 C 36 46, 44 40, 50 40 C 56 40, 64 46, 68 58" fill="none" stroke="#B9873F" strokeWidth="2" />
      <Path d="M40 60 C 42 50, 46 44, 50 43 M60 60 C 58 50, 54 44, 50 43" fill="none" stroke="#B9873F" strokeWidth="1.6" />
      <Path d="M22 62 C 24 54, 28 50, 32 48 M78 62 C 76 54, 72 50, 68 48" fill="none" stroke="#B9873F" strokeWidth="1.6" />
      <Path d="M44 38 C 48 36, 52 36, 56 38" stroke="#F6D79A" strokeWidth="2" fill="none" />
    </G>
  ),
  plate: (t) => (
    <G>
      <Ellipse cx="50" cy="66" rx="42" ry="20" fill="#FFFFFF" stroke="#E2DCCD" strokeWidth="1.4" />
      <Ellipse cx="50" cy="64" rx="32" ry="14" fill="#F7F3EA" />
      <Circle cx="38" cy="60" r="7" fill="#FFFFFF" stroke="#E2DCCD" />
      <Circle cx="38" cy="60" r="3.4" fill="#F2B83A" />
      <Path d="M48 56 h16 l-2 10 h-12 z" fill={t} />
      <Circle cx="66" cy="66" r="3" fill="#233026" />
      <Circle cx="61" cy="70" r="3" fill="#4E8A3F" />
      <Circle cx="70" cy="60" r="2.6" fill="#233026" />
      <Path d="M34 70 q 8 6 16 0" fill="#C8553D" />
      <Path d="M30 40 c -3 -5 3 -7 0 -12" stroke="#78936A" strokeWidth="1.6" fill="none" strokeLinecap="round" opacity="0.5" />
    </G>
  ),
};
