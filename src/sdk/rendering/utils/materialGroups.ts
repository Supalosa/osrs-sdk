/** Coalesce adjacent faces without changing the order of alpha-blended faces. */
export function materialGroups(
  textureIds: ArrayLike<number>,
  textureMaterials: Map<number, number>,
  indices: ArrayLike<number>,
): Array<{ start: number; count: number; materialIndex: number }> {
  const groups: Array<{ start: number; count: number; materialIndex: number }> = [];
  for (let offset = 0; offset < indices.length; offset += 3) {
    const materialIndex = textureMaterials.get(textureIds[indices[offset]]) ?? 0;
    const previous = groups[groups.length - 1];
    if (previous?.materialIndex === materialIndex) previous.count += 3;
    else groups.push({ start: offset, count: 3, materialIndex });
  }
  return groups;
}
