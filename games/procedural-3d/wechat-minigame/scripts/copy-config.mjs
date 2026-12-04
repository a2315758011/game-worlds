import { copyFile, mkdir } from 'node:fs/promises';

await mkdir(new URL('../dist/', import.meta.url), { recursive: true });
for (const name of ['game.json', 'project.config.json']) {
  await copyFile(new URL('../' + name, import.meta.url), new URL('../dist/' + name, import.meta.url));
}
console.log('WeChat DevTools config copied into dist/');
