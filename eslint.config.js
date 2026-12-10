// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'games-src/**', 'src/games/html/**', 'scripts/**'],
  },
  {
    rules: {
      // Türkçe metinlerde kesme işareti (') yoğun kullanılıyor
      'react/no-unescaped-entities': 'off',
      // React Compiler bu projede kapalı; Animated.Value için useRef(...).current kalıbı bilinçli
      'react-hooks/refs': 'off',
      'react-hooks/purity': 'off',
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/immutability': 'off',
    },
  },
]);
