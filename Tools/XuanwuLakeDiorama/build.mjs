import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const directory = new URL('./', import.meta.url);
const source = new URL('./source/', directory);

const code = execFileSync('npm', [
  'exec', '--yes', '--package=esbuild@0.28.2', '--', 'esbuild', 'app.js',
  '--bundle', '--minify', '--format=iife', '--platform=browser', '--charset=utf8',
  '--loader:.webp=dataurl', '--legal-comments=inline',
], { cwd: fileURLToPath(source), encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });

const css = readFileSync(new URL('./style.css', source), 'utf8');
const vendor = new URL('../../WestLake/Web/vendor/', directory);
const licenses = ['Three-LICENSE.txt', 'Earcut-LICENSE.txt']
  .map(name => readFileSync(new URL(name, vendor), 'utf8')).join('\n\n');
const page = readFileSync(new URL('./page.html', source), 'utf8')
  .replace('<!-- INLINE_STYLES -->', () => '<style>\n' + css + '\n</style>')
  .replace('<!-- INLINE_SCRIPT -->', () => '<script>\n' + code.replace(/<\/script/gi, '<\\/script') + '\n</script>')
  .replace('</html>', () => '<!-- Rendering engine licenses\n' + licenses + '\n-->\n</html>');
writeFileSync(new URL('./index.html', directory), page);
