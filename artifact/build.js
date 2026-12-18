// Claude sayfası (artifact) sürümünü üretir: node artifact/build.js
// Çıktı: artifact/dist/ — server.js ve public/ dosyaları değiştirilmeden kullanılır.
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const root = path.join(__dirname, "..");
const pub = path.join(root, "public");
const dist = path.join(__dirname, "dist");
fs.mkdirSync(path.join(dist, "assets"), { recursive: true });

const assetRefs = (text) => text
  .replace(/\/assets\//g, "assets/")
  .replace(/assets\/((?:stage|fighter)-(?:\$\{[^}]*\}|[^"'`\s$)])*?)\.png/g, "assets/$1.webp");

// 1) Oyun motoru: server.js olduğu gibi, bir fonksiyonun içine sarılır.
const server = fs.readFileSync(path.join(root, "server.js"), "utf8");
fs.writeFileSync(path.join(dist, "engine.js"),
  "// server.js'den otomatik üretildi; elle düzenlemeyin.\n" +
  "window.__HB_ENGINE_SOURCE__=function(require,module,process,Buffer,__dirname){\n" + server + "\n};\n");

// 2) Ağ katmanı
fs.copyFileSync(path.join(__dirname, "net.js"), path.join(dist, "net.js"));

// 3) İstemci dosyaları
for (const file of ["client.js", "styles.css", "upgrade.css", "mobile.css"]) {
  fs.writeFileSync(path.join(dist, file), assetRefs(fs.readFileSync(path.join(pub, file), "utf8")));
}
let mobile = assetRefs(fs.readFileSync(path.join(pub, "mobile.js"), "utf8"));
mobile = mobile.replace(/if\('serviceWorker'in navigator\)[^\n]*\n/, "");
fs.writeFileSync(path.join(dist, "mobile.js"), mobile);

// 4) Sayfa
let html = assetRefs(fs.readFileSync(path.join(pub, "index.html"), "utf8"));
html = html
  .replace(/\s*<link rel="manifest"[^>]*>/, "")
  .replace(/\s*<link rel="apple-touch-icon"[^>]*>/, "")
  .replace(/href="\/(styles|upgrade|mobile)\.css"/g, 'href="$1.css"')
  .replace(/<script src="\/runtime-config\.js"><\/script><script src="\/socket\.io\/socket\.io\.js"><\/script><script src="\/client\.js"><\/script><script src="\/mobile\.js"><\/script>/,
    '<script src="engine.js"></script><script src="net.js"></script><script src="client.js"></script><script src="mobile.js"></script>')
  .replace(/(<\/title>)/, '$1\n  <meta name="claude:search" content="Kampüs kafa topu: on yedi karakterle 1\'e 1 veya 2\'ye 2 oynanan, kafa vuruşları ve özel güçlerle dolu bir futbol oyunu. Bilgisayara karşı hızlı maç, lig ve kupa oynanır; aynı sayfayı açan arkadaşlarla oda kodu veya hızlı eşleşmeyle online maç yapılır. Gündüz, gün batımı ve gece ışığında kampüs sahaları vardır.">');
if (!html.includes('src="engine.js"')) throw new Error("index.html script satırı bulunamadı");
fs.writeFileSync(path.join(dist, "index.html"), html);

// 5) Görseller: yalnızca kullanılanlar, WebP'ye çevrilerek
const used = new Set(["stage-1.png"]);
for (let i = 1; i <= 18; i++) for (const p of ["day", "sunset", "night"]) used.add(`stage-${i}-${p}.png`);
for (let i = 1; i <= 17; i++) used.add(`fighter-${i}.png`);
const todo = [...used].filter((name) => {
  const out = path.join(dist, "assets", name.replace(/\.png$/, ".webp"));
  return !fs.existsSync(out) || fs.statSync(out).mtimeMs < fs.statSync(path.join(pub, "assets", name)).mtimeMs;
});
if (todo.length) {
  execFileSync("python3", ["-I", "-c", `
import sys
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
for name in sys.argv[3:]:
    im = Image.open(f"{src}/{name}")
    if name.startswith("stage") and im.width > 1920:
        im = im.resize((1920, round(im.height * 1920 / im.width)), Image.LANCZOS)
    if name.startswith("fighter") and im.height > 1000:
        im = im.resize((round(im.width * 1000 / im.height), 1000), Image.LANCZOS)
    im.save(f"{out}/{name[:-4]}.webp", "WEBP", quality=82 if name.startswith("stage") else 88, method=5)
`, path.join(pub, "assets"), path.join(dist, "assets"), ...todo], { stdio: "inherit" });
}
fs.copyFileSync(path.join(pub, "assets", "stadium-theme.mp3"), path.join(dist, "assets", "stadium-theme.mp3"));
console.log("Hazır:", dist);
