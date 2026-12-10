#!/usr/bin/env node
// =============================================================================
// ota.js — OTA yayını + kaynak haritası yükleme (Uygulama Sağlığı)
// =============================================================================
// Kullanım:  node scripts/ota.js "mesaj" [--branch production]
//
// `eas update` yerine bunu kullanın: aynı paketi yayınlar, ek olarak her
// platformun kaynak haritasını (sourcesContent atılmış — kaynak kod
// yüklenmez) özel "sourcemaps" kovasına update id'siyle koyar. Paneldeki
// (Uygulama Sağlığı > sorun) "Kaynak haritasıyla çöz" düğmesi ve 10 dk'lık
// otomatik çözücü (app-health-symbolicate) Hermes yığınını bu haritayla
// dosya/satıra çevirir.
//
// Mağaza binary'si (gömülü paket) için: scripts/upload-embedded-sourcemap.js
//
// Gereken: eas-cli girişi, supabase CLI girişi + link (Serenity projesi).
// ⚠️ ÇALIŞMA KOPYASI paketlenir (commit değil) — yayından önce `git status`.
// -----------------------------------------------------------------------------
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const args = process.argv.slice(2);
const message = args.find((a) => !a.startsWith("--"));
const branch = args.includes("--branch") ? args[args.indexOf("--branch") + 1] : "production";
if (!message) {
  console.error('Kullanım: node scripts/ota.js "mesaj" [--branch production]');
  process.exit(1);
}

const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "dist-ota");
const run = (cmd, argv, opts = {}) =>
  execFileSync(cmd, argv, { cwd: root, stdio: opts.capture ? ["ignore", "pipe", "inherit"] : "inherit", encoding: "utf8" });

fs.rmSync(outDir, { recursive: true, force: true });
console.log("› Paket + kaynak haritaları çıkarılıyor…");
run("npx", ["expo", "export", "--platform", "all", "--source-maps", "--output-dir", outDir]);

console.log(`› Yayınlanıyor (${branch})…`);
const out = run(
  "npx",
  ["eas-cli@latest", "update", "--branch", branch, "--message", message, "--skip-bundler", "--input-dir", outDir, "--json", "--non-interactive"],
  { capture: true },
);
const updates = JSON.parse(out.slice(out.indexOf("[")));

for (const u of updates) {
  const dir = path.join(outDir, "_expo", "static", "js", u.platform);
  const mapFile = fs.existsSync(dir) && fs.readdirSync(dir).find((f) => f.endsWith(".map"));
  if (!mapFile) {
    console.warn(`! ${u.platform}: kaynak haritası bulunamadı, atlandı`);
    continue;
  }
  const map = JSON.parse(fs.readFileSync(path.join(dir, mapFile), "utf8"));
  delete map.sourcesContent;
  const tmp = path.join(os.tmpdir(), `${u.platform}-${u.id}.map`);
  fs.writeFileSync(tmp, JSON.stringify(map));
  const dest = `ss:///sourcemaps/${u.platform}/${u.id}.map`;
  console.log(`› ${u.platform} haritası → ${dest} (${(fs.statSync(tmp).size / 1048576).toFixed(1)} MB)`);
  try {
    run("npx", ["supabase", "storage", "cp", tmp, dest, "--experimental", "--linked"]);
  } catch (e) {
    console.warn(`! ${u.platform} haritası yüklenemedi (yayın etkilenmedi): ${e.message}`);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}
fs.rmSync(outDir, { recursive: true, force: true });
console.log("✓ Tamamlandı:", updates.map((u) => `${u.platform}=${u.id}`).join(" "));
