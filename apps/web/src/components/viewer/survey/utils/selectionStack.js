// Source: annotationFamilyRules.js, the shared mark permutation.
export function reorderSelectionInStack(objects, selectedIndices, direction) {
  const list = Array.isArray(objects) ? objects : [];
  const selected = new Set();
  for (const index of selectedIndices || []) {
    if (Number.isInteger(index) && index >= 0 && index < list.length) selected.add(index);
  }
  let entries = list.map((object, index) => ({ object, index, selected: selected.has(index) }));
  if (selected.size > 0) {
    if (direction === 'front' || direction === 'back') {
      const picked = entries.filter((entry) => entry.selected);
      const rest = entries.filter((entry) => !entry.selected);
      entries = direction === 'front' ? [...rest, ...picked] : [...picked, ...rest];
    } else if (direction === 'forward') {
      for (let index = entries.length - 2; index >= 0; index -= 1) {
        if (entries[index].selected && !entries[index + 1].selected) {
          [entries[index], entries[index + 1]] = [entries[index + 1], entries[index]];
        }
      }
    } else if (direction === 'backward') {
      for (let index = 1; index < entries.length; index += 1) {
        if (entries[index].selected && !entries[index - 1].selected) {
          [entries[index], entries[index - 1]] = [entries[index - 1], entries[index]];
        }
      }
    }
  }
  const order = entries.map((entry) => entry.index);
  const changed = order.some((oldIndex, newIndex) => oldIndex !== newIndex);
  return {
    objects: entries.map((entry) => entry.object),
    selectedIndices: entries.reduce((acc, entry, index) => {
      if (entry.selected) acc.push(index);
      return acc;
    }, []),
    changed,
    order,
  };
}

