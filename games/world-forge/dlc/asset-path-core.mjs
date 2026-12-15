// Resolve registry file paths without duplicating repository-root "packs/" prefixes.
// Older records store paths relative to pack_dir; newer records may already be
// repository-root-relative. Preserve the latter exactly.
export function resolveHubAssetPath(it) {
  let file = String(it?.file ?? '');
  while (file.startsWith('/')) file = file.slice(1);
  if (!file) throw new TypeError('素材记录缺少 file 路径');
  if (file.startsWith('packs/')) return file;
  let packDir = String(it?.pack_dir ?? '');
  while (packDir.startsWith('/')) packDir = packDir.slice(1);
  while (packDir.endsWith('/')) packDir = packDir.slice(0, -1);
  return packDir ? 'packs/' + packDir + '/' + file : file;
}
