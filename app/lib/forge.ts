import type { Entry } from './model';
import { isBeing } from './album';
import { pruneMoments } from './moments';

/** La Forja: relationships between characters and the world's timeline (stored inside the story entry). */
export const relationKinds = ['aliado', 'mentor', 'enemigo', 'rival', 'familia', 'amor'] as const;
export type RelationKind = typeof relationKinds[number];
// Validated together (validate_palette.js, dark mode, surface #0d0b10) in this order: every check passes.
export const relationStyle: Record<RelationKind, { label: string; plural: string; color: string; dash: string }> = {
  aliado: { label: 'Aliado', plural: 'Aliados', color: '#2a9a6c', dash: '' },
  mentor: { label: 'Mentor', plural: 'Mentores', color: '#5280d4', dash: '' },
  enemigo: { label: 'Enemigo', plural: 'Enemigos', color: '#e8364d', dash: '7 5' },
  rival: { label: 'Rival', plural: 'Rivales', color: '#8a6ee0', dash: '3 4' },
  familia: { label: 'Familia', plural: 'Familia', color: '#a08a24', dash: '' },
  amor: { label: 'Amor', plural: 'Amor', color: '#c0569f', dash: '' },
};
type Character = Entry['characters'][number];
export type Relation = NonNullable<Entry['relations']>[number];
export type WorldEvent = NonNullable<Entry['timeline']>[number];

export const newId = () => (globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12);

/** Characters need a stable id before anything can point at them. Existing ids are kept. */
export function ensureIds(characters: Character[]): Character[] {
  const seen = new Set<string>();
  return characters.map(c => {
    let id = c.id && !seen.has(c.id) ? c.id : newId();
    while (seen.has(id)) id = newId();
    seen.add(id);
    return c.id === id ? c : { ...c, id };
  });
}

/** Drops relations, timeline links and moment cast members that point at characters that no longer exist. */
export function pruneWorld(entry: Entry): Entry {
  const ids = new Set(entry.characters.map(c => c.id).filter(Boolean) as string[]);
  const relations = (entry.relations || []).filter(r => r.a !== r.b && ids.has(r.a) && ids.has(r.b));
  const timeline = (entry.timeline || []).map(e => ({ ...e, characters: e.characters.filter(id => ids.has(id)) }));
  return { ...entry, relations, timeline, ...(entry.moments ? { moments: pruneMoments(entry.moments, ids) } : {}) };
}

export type Node = { id: string; name: string; image: string; antagonist: boolean; x: number; y: number; degree: number };
export type Edge = Relation & { from: Node; to: Node; label: string; path: string; mid: { x: number; y: number } };
/**
 * A calm, deterministic layout: the most connected character in the centre, the rest on one or two rings
 * ordered so that linked characters sit near each other. Parallel relations between the same pair bend apart.
 */
export function relationGraph(characters: Character[], relations: Relation[], w = 800, h = 560) {
  // Solo seres: los objetos, lugares y variantes del álbum no tienen lazos.
  const named = characters.filter(c => c.id && isBeing(c));
  const valid = relations.filter(r => r.a !== r.b && named.some(c => c.id === r.a) && named.some(c => c.id === r.b));
  const degree = new Map(named.map(c => [c.id!, 0]));
  for (const r of valid) { degree.set(r.a, degree.get(r.a)! + 1); degree.set(r.b, degree.get(r.b)! + 1); }
  const linked = named.filter(c => degree.get(c.id!)! > 0);
  const ordered = [...linked].sort((a, b) => degree.get(b.id!)! - degree.get(a.id!)! || a.name.localeCompare(b.name, 'es'));
  const nodes: Node[] = [];
  let cx = w / 2, cy = h / 2;
  const place = (c: Character, x: number, y: number) => nodes.push({ id: c.id!, name: c.name, image: c.image, antagonist: c.role === 'antagonist' || c.role === 'demon', x, y, degree: degree.get(c.id!)! });
  if (ordered.length) {
    const [hub, ...rest] = ordered;
    if (ordered.length <= 2) ordered.forEach((c, i) => place(c, cx + (i ? 160 : -160) * (ordered.length - 1), cy));
    else {
      // Greedy ring order: each next character is the one most linked to the previous one.
      const ring: Character[] = [];
      const left = [...rest];
      while (left.length) {
        const prev = ring.at(-1);
        let pick = 0;
        if (prev) {
          let best = -1;
          left.forEach((c, i) => { const n = valid.filter(r => (r.a === prev.id && r.b === c.id) || (r.b === prev.id && r.a === c.id)).length; if (n > best) { best = n; pick = i; } });
        }
        ring.push(left.splice(pick, 1)[0]);
      }
      if (ring.length > 20) {
        // Reparto grande: anillos hacia fuera, cada uno con los que caben (unos 150 px por personaje), y el lienzo crece con ellos.
        const unit = 170, rings: Character[][] = [];
        for (let j = 0, left2 = [...ring]; left2.length; j++) {
          const rad = unit * (1 + j * 0.85), perimeter = 2 * Math.PI * Math.sqrt(((rad * 1.25) ** 2 + (rad * 0.82) ** 2) / 2);
          rings.push(left2.splice(0, Math.max(6, Math.floor(perimeter / 150))));
        }
        // Un último anillo con dos o tres sueltos queda raro: se unen al anterior.
        if (rings.length > 1 && rings.at(-1)!.length < 4) rings.at(-2)!.push(...rings.pop()!);
        const outerRad = unit * (1 + (rings.length - 1) * 0.85);
        w = Math.round(outerRad * 2.5 + 260); h = Math.round(outerRad * 1.64 + 220); cx = w / 2; cy = h / 2;
        place(hub, cx, cy);
        rings.forEach((list, j) => { const rad = unit * (1 + j * 0.85); list.forEach((c, i) => { const a = -Math.PI / 2 + (i + (j % 2) * 0.5) / list.length * Math.PI * 2; place(c, cx + Math.cos(a) * rad * 1.25, cy + Math.sin(a) * rad * 0.82); }); });
      } else {
      place(hub, cx, cy);
      const inner = ring.length > 10 ? ring.slice(0, Math.ceil(ring.length / 2)) : ring, outer = ring.length > 10 ? ring.slice(inner.length) : [];
      const rx = Math.min(w, h) * (outer.length ? 0.27 : 0.36), ry = rx * 0.82;
      inner.forEach((c, i) => { const a = -Math.PI / 2 + i / inner.length * Math.PI * 2; place(c, cx + Math.cos(a) * rx * 1.25, cy + Math.sin(a) * ry); });
      outer.forEach((c, i) => { const a = -Math.PI / 2 + (i + 0.5) / outer.length * Math.PI * 2; place(c, cx + Math.cos(a) * rx * 2.05, cy + Math.sin(a) * ry * 1.6); });
      }
    }
  }
  const byId = new Map(nodes.map(n => [n.id, n]));
  const pairCount = new Map<string, number>();
  const edges: Edge[] = valid.map(r => {
    const from = byId.get(r.a)!, to = byId.get(r.b)!;
    const key = [r.a, r.b].sort().join('|');
    const k = pairCount.get(key) || 0; pairCount.set(key, k + 1);
    const dx = to.x - from.x, dy = to.y - from.y, len = Math.hypot(dx, dy) || 1;
    const bend = (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 34;
    const mx = (from.x + to.x) / 2 - dy / len * bend, my = (from.y + to.y) / 2 + dx / len * bend;
    // One label per pair of characters, listing every kind ("Familia · Rival"), so labels never overlap.
    const label = k ? '' : valid.filter(x => [x.a, x.b].sort().join('|') === key).map(x => relationStyle[x.kind].label).join(' · ');
    return { ...r, from, to, label, path: 'M' + from.x.toFixed(1) + ',' + from.y.toFixed(1) + ' Q' + mx.toFixed(1) + ',' + my.toFixed(1) + ' ' + to.x.toFixed(1) + ',' + to.y.toFixed(1), mid: { x: (from.x + 2 * mx + to.x) / 4, y: (from.y + 2 * my + to.y) / 4 } };
  });
  const loners = named.filter(c => !degree.get(c.id!));
  return { nodes, edges, loners, width: w, height: h, counts: relationKinds.map(k => ({ kind: k, count: valid.filter(r => r.kind === k).length })) };
}

/** A character's relations, phrased from their side ("Enemigo de Noct", "Familia de Élan"). */
export function relationsOf(id: string, characters: Character[], relations: Relation[]) {
  const name = (x: string) => characters.find(c => c.id === x)?.name || 'Personaje';
  return relations.filter(r => r.a === id || r.b === id).map(r => ({ kind: r.kind, other: r.a === id ? r.b : r.a, name: name(r.a === id ? r.b : r.a), note: r.note }));
}

/** Timeline events with their characters resolved, in the order the writer arranged them. */
export function timelineView(entry: Entry) {
  const byId = new Map(entry.characters.filter(c => c.id).map(c => [c.id!, c]));
  return (entry.timeline || []).map((e, i) => ({ ...e, n: i + 1, cast: e.characters.map(id => byId.get(id)).filter(Boolean) as Character[] }));
}

export const move = <T,>(list: T[], index: number, by: number) => {
  const to = index + by;
  if (to < 0 || to >= list.length) return list;
  const copy = [...list];
  [copy[index], copy[to]] = [copy[to], copy[index]];
  return copy;
};
