export function treeAncestors<T>(id: T, parents: ReadonlyMap<T, T | null | undefined>): T[] {
  const ancestors: T[] = [];
  const seen = new Set([id]);
  let parent = parents.get(id);
  while (parent != null && parents.has(parent) && !seen.has(parent)) {
    ancestors.push(parent);
    seen.add(parent);
    parent = parents.get(parent);
  }

  // A malformed cycle should not make the entire branch inaccessible.
  return parent != null && seen.has(parent) ? [] : ancestors;
}
