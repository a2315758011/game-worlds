// Resolve registry file paths without duplicating repository-root "packs/" prefixes.
// Older records store paths relative to pack_dir; newer records may already be
// repository-root-relative. Preserve the latter exactly.
export function resolveHubAssetPath(it) {
  const file = String(it?.file ?? '').replace(/^\\/+/, '');
  if (!file) throw new TypeError('素材记录缺少 file 路径');
  if (/^packs\\//i.test(file)) return file;
  const packDir = String(it?.pack_dir ?? '').replace(/^\\/+|\\/+$/g, '');
  return packDir ? 'packs/' + packDir + '/' + file : file;
}
