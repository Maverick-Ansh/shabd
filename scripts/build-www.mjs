// Copy the web app (plain files, no bundler) into www/ for the Android build.
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const out = path.join(root, 'www');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out);
for (const item of ['index.html', 'privacy.html', 'manifest.webmanifest', 'css', 'js', 'icons', 'data', 'fonts']) {
  const src = path.join(root, item);
  if (fs.existsSync(src)) fs.cpSync(src, path.join(out, item), { recursive: true });
}
console.log('www/ ready:', fs.readdirSync(out).join(', '));
