import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveHubAssetPath } from '../dlc/asset-path-core.mjs';

test('legacy pack-relative path receives pack prefix', () => {
  assert.equal(resolveHubAssetPath({ pack_dir: 'blender-heroes', file: 'models/warrior.glb' }), 'packs/blender-heroes/models/warrior.glb');
});

test('repository-root path already beginning with packs/ is not prefixed twice', () => {
  assert.equal(resolveHubAssetPath({ pack_dir: 'gobkit-insect002-pack', file: 'packs/gobkit-insect002-pack/models/GolofaBeetle.glb' }), 'packs/gobkit-insect002-pack/models/GolofaBeetle.glb');
  assert.equal(resolveHubAssetPath({ pack_dir: 'vinish-animated-dragons-2026', file: 'packs/vinish-animated-dragons-2026/models/wyvern.glb' }), 'packs/vinish-animated-dragons-2026/models/wyvern.glb');
});

test('root-relative file without pack_dir remains unchanged', () => {
  assert.equal(resolveHubAssetPath({ file: 'textures/PDAlpha_118.png' }), 'textures/PDAlpha_118.png');
});

test('root-relative packs path remains unchanged even if pack_dir is absent', () => {
  assert.equal(resolveHubAssetPath({ file: 'packs/kenney-nature-kit/models/rock.glb' }), 'packs/kenney-nature-kit/models/rock.glb');
});

test('leading slash is normalized and empty paths fail clearly', () => {
  assert.equal(resolveHubAssetPath({ pack_dir: 'sample', file: '/models/a.glb' }), 'packs/sample/models/a.glb');
  assert.throws(() => resolveHubAssetPath({ pack_dir: 'sample', file: '' }), /缺少 file/);
});
