#!/usr/bin/env node
// =============================================================================
// upload-embedded-sourcemap.js — mağaza binary'sine gömülü JS paketinin haritası
// =============================================================================
// Uygulama Sağlığı > sorun detayı > "Kaynak haritasıyla çöz" (edge function
// app-health-symbolicate) Hermes yığınını bu haritayla dosya/satıra çevirir.
// Her mağaza (release) derlemesinden SONRA çalıştırın:
//
//   node scripts/upload-embedded-sourcemap.js android [--build 12] [harita-yolu]
//     → varsayılan harita: android/app/build/generated/sourcemaps/react/release/index.android.bundle.map
//       (yerel `npx expo run:android --variant release` ya da prebuild + gradle sonrası)
//   node scripts/upload-embedded-sourcemap.js ios --build 12 <harita-yolu>
//     → iOS: Xcode "Bundle React Native code and images" adımına
//       SOURCEMAP_FILE="$DERIVED_FILE_DIR/main.jsbundle.map" ekleyip arşivden sonra o dosyanın yolunu verin.
//
// Build numarası: eas.json appVersionSource = "remote" olduğundan EAS yönetir —
// `--build` ile verin (EAS build sayfasındaki versionCode / buildNumber). Verilmezse
// android/app/build.gradle versionCode ya da ios/*/Info.plist CFBundleVersion okunur.
//
// Anahtar: sourcemaps/<platform>/embedded-<sürüm>-<build>.map
//   sürüm = app.json expo.version (uygulamanın gönderdiği nativeApplicationVersion)
//   build = nativeBuildVersion (Android versionCode / iOS CFBundleVersion)
// Harita sourcesContent'siz yüklenir (kaynak kod depolanmaz). Kova özeldir
// (yalnız service_role); yükleme Supabase CLI ile bağlı projeye yapılır.
// -----------------------------------------------------------------------------
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const platform = args[0];
if (!['android', 'ios'].includes(platform)) {
  console.error('Kullanım: node scripts/upload-embedded-sourcemap.js <android|ios> [--build N] [harita-yolu]');
  process.exit(1);
}
let build = null;
let mapPath = null;
for (let i = 1; i < args.length; i++) {
  if (args[i] === '--build') build = args[++i];
  else mapPath = args[i];
}

const version = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8')).expo.version;
if (platform === 'android') {
  if (!build) {
    try {
      build = fs.readFileSync(path.join(root, 'android/app/build.gradle'), 'utf8').match(/versionCode\s+(\d+)/)?.[1];
    } catch {
      build = null;
    }
  }
  mapPath ||= path.join(root, 'android/app/build/generated/sourcemaps/react/release/index.android.bundle.map');
} else if (!build) {
  try {
    const dir = fs.readdirSync(path.join(root, 'ios')).find((d) => fs.existsSync(path.join(root, 'ios', d, 'Info.plist')));
    const plist = dir ? fs.readFileSync(path.join(root, 'ios', dir, 'Info.plist'), 'utf8') : '';
    build = plist.match(/<key>CFBundleVersion<\/key>\s*<string>([^<]+)<\/string>/)?.[1] ?? null;
  } catch {
    build = null;
  }
}
if (!build || !/^[0-9A-Za-z.]+$/.test(build) || !mapPath || !fs.existsSync(mapPath)) {
  console.error(`Harita ya da build numarası bulunamadı (build=${build}, harita=${mapPath})`);
  process.exit(1);
}

const map = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
delete map.sourcesContent;
const tmp = path.join(os.tmpdir(), `embedded-${platform}-${version}-${build}.map`);
fs.writeFileSync(tmp, JSON.stringify(map));
const dest = `ss:///sourcemaps/${platform}/embedded-${version}-${build}.map`;
console.log(`› ${dest} (${(fs.statSync(tmp).size / 1048576).toFixed(1)} MB)`);
execFileSync('npx', ['supabase', 'storage', 'cp', tmp, dest, '--experimental', '--linked'], { cwd: root, stdio: 'inherit' });
fs.rmSync(tmp, { force: true });
console.log('✓ Yüklendi');
