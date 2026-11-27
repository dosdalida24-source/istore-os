// Сборка: компилирует Tailwind и встраивает CSS в один HTML-файл.
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
execSync('npx tailwindcss -c tailwind.config.js -i input.css -o out.css --minify', { cwd: __dirname, stdio: 'inherit' });
const css = fs.readFileSync(path.join(__dirname, 'out.css'), 'utf8');
let html = fs.readFileSync(path.join(root, 'src/index.src.html'), 'utf8');
html = html.replace('<!--TAILWIND-->', `<style>${css}</style>`);
// Настройки облака (URL и публичный anon-ключ Supabase) берутся из cloud.config.json, если он есть
const cfgFile = path.join(__dirname, 'cloud.config.json');
if (fs.existsSync(cfgFile)) {
  const cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
  html = html.replace(/\/\*CLOUD_CONFIG\*\/[\s\S]*?\/\*END_CLOUD_CONFIG\*\//, JSON.stringify({ url: cfg.url || '', anonKey: cfg.anonKey || '' }));
  console.log('Облако:', cfg.url || '(не задано)');
}
const outFile = path.join(root, 'index.html');
fs.writeFileSync(outFile, html);
console.log('OK →', outFile, (html.length / 1024).toFixed(0) + ' KB');
