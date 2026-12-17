import { imageFor, letterOf } from './icons.js';
import { bubbleProcesses, knownPath } from './store.js';

const cache = new Map();

export function sceneItems(bubbleList) {
  const items = [];
  const seen = new Set();
  const take = (key, path, name, dim) => {
    if (seen.has(key)) return;
    seen.add(key);
    let item = cache.get(key);
    if (!item) {
      item = { key, img: null, loading: false };
      cache.set(key, item);
    }
    Object.assign(item, { path, name, letter: letterOf(name), dim });
    items.push(item);
  };
  for (const b of bubbleList) {
    const running = bubbleProcesses(b.id);
    for (const p of running) take((p.path || p.name).toLowerCase(), p.path, p.name, !b.enabled);
    if (!running.length) {
      for (const a of b.apps) take(`app:${a.path.toLowerCase()}`, knownPath(a.path), a.name, true);
    }
  }
  return items;
}

export function feed(stage, bubbleList) {
  const items = sceneItems(bubbleList);
  for (const it of items) {
    if (it.path && !it.img && !it.loading) {
      it.loading = true;
      imageFor(it.path).then((img) => {
        it.loading = false;
        if (img) {
          it.img = img;
          stage.dirty = true;
        }
      });
    }
  }
  stage.set({ icons: items });
  return items;
}

export function pruneSceneCache(limit = 200) {
  if (cache.size <= limit) return;
  for (const key of [...cache.keys()].slice(0, cache.size - limit)) cache.delete(key);
}
