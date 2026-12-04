import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const folder = new URL('./', import.meta.url);
const code = execFileSync('npm', [
  'exec', '--yes', '--package=esbuild@0.28.2', '--', 'esbuild', 'water-preview.js',
  '--bundle', '--minify', '--format=iife', '--global-name=ScenicWaterPreview', '--charset=utf8',
], { cwd: fileURLToPath(folder), encoding: 'utf8' });
const license = readFileSync(new URL('../../WestLake/Web/vendor/Three-LICENSE.txt', folder), 'utf8');
writeFileSync(new URL('water-preview.bundle.js', folder), '/*\n' + license + '\n*/\n' + code);
