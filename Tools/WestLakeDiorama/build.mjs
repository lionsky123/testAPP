import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const folder = fileURLToPath(new URL('./', import.meta.url));
const source = resolve(folder, 'source');
const vendor = resolve(folder, '../../WestLake/Web/vendor');

const code = execFileSync('npm', [
  'exec', '--yes', '--package=esbuild@0.28.2', '--', 'esbuild', 'app.js',
  '--bundle', '--minify', '--format=iife', '--platform=browser', '--charset=utf8',
  '--loader:.jpg=dataurl', '--legal-comments=inline',
], { cwd: source, encoding: 'utf8', maxBuffer: 12 * 1024 * 1024 });

const styles = readFileSync(resolve(source, 'style.css'), 'utf8');
const licenses = ['Three-LICENSE.txt', 'Earcut-LICENSE.txt']
  .map(name => readFileSync(resolve(vendor, name), 'utf8'))
  .join('\n\n');
const page = readFileSync(resolve(source, 'page.html'), 'utf8')
  .replace('<!-- INLINE_STYLES -->', () => '<style>\n' + styles + '\n</style>')
  .replace('<!-- INLINE_SCRIPT -->', () => '<script>\n' + code.replace(/<\/script/gi, '<\\/script') + '\n</script>')
  .replace('</html>', () => '<!-- Render engine licenses\n' + licenses + '\n-->\n</html>');

writeFileSync(resolve(folder, 'index.html'), page);
