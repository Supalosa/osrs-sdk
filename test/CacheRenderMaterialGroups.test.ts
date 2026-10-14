import { materialGroups } from "../src/sdk/rendering/utils/materialGroups";

test("batches adjacent faces while preserving separate transparent material runs", () => {
  const textures = [-1, -1, -1, -1, -1, -1, 7, 7, 7, -1, -1, -1];
  expect(materialGroups(textures, new Map([[7, 1]]), textures.map((_, index) => index))).toEqual([
    { start: 0, count: 6, materialIndex: 0 },
    { start: 6, count: 3, materialIndex: 1 },
    { start: 9, count: 3, materialIndex: 0 },
  ]);
});

test("looks up materials through the index buffer, including degenerate hidden faces", () => {
  expect(materialGroups([-1, -1, -1, 7, 7, 7], new Map([[7, 1]]), [3, 4, 5, 0, 0, 0])).toEqual([
    { start: 0, count: 3, materialIndex: 1 },
    { start: 3, count: 3, materialIndex: 0 },
  ]);
});
