import assert from 'node:assert/strict';
import test from 'node:test';
import { compileScene } from '../src/compile-scene.mts';

const payload = {
  version: 2,
  positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
  indices: [0, 1, 2],
  colors: [0x123456, 0xabcdef, 0x112233],
  alphas: [0, 0, 0],
};

test('partitions distant scene objects while preserving geometry and face colours', () => {
  const [compiled] = compileScene({ regionId: 1, placements: [
    { assetId: 'object', x: 1, y: 2, plane: 0 },
    { assetId: 'object', x: 41, y: 42, plane: 0 },
  ] }, [{ id: 'object', payload }]);
  assert.equal(compiled.payload.chunks.length, 2);
  assert.deepEqual(compiled.payload.chunks.map(c => [c.x, c.y]), [[0, 0], [10, 10]]);
  for (const chunk of compiled.payload.chunks) {
    assert.equal(chunk.indices.length, 3);
    assert.deepEqual(chunk.colors, payload.colors);
  }
  assert.deepEqual(compiled.payload.chunks[1].positions, [41, 0, 42, 42, 0, 42, 41, 1, 42]);
});

test('keeps transparent faces in their own spatial mesh', () => {
  const compiled = compileScene({ regionId: 1, placements: [
    { assetId: 'opaque', x: 1, y: 1, plane: 0 },
    { assetId: 'alpha', x: 1, y: 1, plane: 0 },
  ] }, [{ id: 'opaque', payload }, { id: 'alpha', payload: { ...payload, alphas: [128, 128, 128] } }]);
  assert.deepEqual(compiled.map(c => c.id), ['scene-1-compiled-opaque', 'scene-1-compiled-transparent']);
  assert.deepEqual(compiled[1].payload.chunks[0].alphas, [128, 128, 128]);
});
