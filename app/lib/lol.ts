/**
 * Ruleta de League of Legends: campeón, build (objetos, runas, hechizos y orden de habilidades) y
 * equipos para partidas con amigos. Lógica pura sobre el catálogo de app/lol/catalog.ts; el azar
 * entra como función (`rng`), así las pruebas usan una semilla.
 *
 * Modo «coherente»: objetos de la clase del campeón (AP con objetos de poder, tiradores con crítico…),
 * botas que le pegan, Aplastar en la jungla y hechizos típicos de cada posición. Modo «caos»: cualquier
 * objeto, cualquier hechizo. Las runas siempre son válidas (rama principal, rama secundaria distinta,
 * una runa por fila y tres fragmentos).
 */
import { POSITIONS, positionLabel, type Catalog, type ChampClass, type Champion, type Item, type Position, type Rune, type RuneTree, type Spell } from '../lol/catalog';

export type Rng = () => number;
export type Mode = 'coherente' | 'caos';

/** Generador con semilla (mulberry32) para repetir una tirada o probarla. */
export function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const pick = <T,>(list: readonly T[], rng: Rng): T => list[Math.floor(rng() * list.length)];
export function shuffle<T>(list: readonly T[], rng: Rng): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ---- campeón
export type ChampFilter = { position?: Position | null; cls?: ChampClass | null; pool?: string[] | null; avoid?: string[] };

/** Los candidatos. `pool` es «mi lista» (vacía = todos); `avoid` (los últimos que salieron) solo se aplica si quedan otros. */
export function championPool(cat: Catalog, f: ChampFilter = {}) {
  let list = cat.champions;
  if (f.position) list = list.filter(c => c.positions.includes(f.position!));
  if (f.cls) list = list.filter(c => c.tags.includes(f.cls!));
  if (f.pool?.length) { const set = new Set(f.pool); list = list.filter(c => set.has(c.id)); }
  if (f.avoid?.length) { const set = new Set(f.avoid), fresh = list.filter(c => !set.has(c.id)); if (fresh.length) list = fresh; }
  return list;
}
export const pickChampion = (cat: Catalog, f: ChampFilter, rng: Rng): Champion | null => { const p = championPool(cat, f); return p.length ? pick(p, rng) : null; };

// ---- build
export type Build = {
  champion: string; position: Position; mode: Mode;
  boots: Item | null; items: Item[];
  primary: { tree: RuneTree; keystone: Rune; runes: Rune[] };
  secondary: { tree: RuneTree; runes: Rune[] };
  shards: Rune[]; spells: Spell[]; skills: ('Q' | 'W' | 'E')[];
};

const CLASS_ITEMS: Record<ChampClass, string[]> = {
  Fighter: ['FIGHTER', 'TANK'], Tank: ['TANK'], Mage: ['MAGE'], Assassin: ['ASSASSIN'], Marksman: ['MARKSMAN'], Support: ['SUPPORT'],
};
/** Sin botas: su pasiva no le deja comprarlas. */
export const NO_BOOTS = new Set(['Cassiopeia']);
const SPELLS_BY_POSITION: Record<Position, string[]> = {
  TOP: ['SummonerTeleport', 'SummonerDot', 'SummonerHaste'],
  JUNGLE: ['SummonerSmite'],
  MIDDLE: ['SummonerDot', 'SummonerTeleport', 'SummonerBarrier', 'SummonerBoost'],
  BOTTOM: ['SummonerHeal', 'SummonerBarrier', 'SummonerBoost', 'SummonerExhaust', 'SummonerHaste'],
  SUPPORT: ['SummonerDot', 'SummonerExhaust', 'SummonerHeal'],
};

const has = (i: Item, tag: string) => i.tags.includes(tag);
const defensive = (i: Item) => !has(i, 'Damage') && !has(i, 'SpellDamage') && !has(i, 'CriticalStrike') && (has(i, 'Health') || has(i, 'Armor') || has(i, 'SpellBlock'));

/**
 * Objetos que le pegan: los de su clase (según Meraki o, sin Meraki, según las estadísticas), y nunca
 * de otro tipo de daño: un campeón de poder solo lleva poder o defensa; uno de ataque, nunca poder.
 */
export function itemPool(cat: Catalog, champ: Champion, mode: Mode) {
  if (mode === 'caos') return cat.items;
  const wanted = new Set(champ.tags.flatMap(t => CLASS_ITEMS[t]));
  if (champ.damage === 'AP') wanted.add('MAGE');
  const tanky = champ.tags.includes('Tank') || champ.tags.includes('Support');
  let list = cat.items.filter(i => i.classes.some(c => wanted.has(c)));
  list = champ.damage === 'AP'
    ? list.filter(i => has(i, 'SpellDamage') || ((tanky || champ.tags.includes('Fighter')) && defensive(i)) || (champ.tags.includes('Support') && i.classes.includes('SUPPORT') && !has(i, 'Damage')))
    : list.filter(i => !has(i, 'SpellDamage'));
  if (champ.tags.includes('Marksman') && champ.damage === 'AD') list = list.filter(i => !defensive(i) || i.classes.includes('MARKSMAN'));
  return list.length >= 5 ? list : cat.items.filter(i => champ.damage === 'AP' ? has(i, 'SpellDamage') || defensive(i) : !has(i, 'SpellDamage'));
}

/** Botas por clase: velocidad de ataque para tiradores y luchadores, penetración mágica solo con poder, robo de vida para quien pega. */
export function bootsPool(cat: Catalog, champ: Champion, mode: Mode) {
  if (NO_BOOTS.has(champ.id)) return [];
  if (mode === 'caos') return cat.boots;
  const t = new Set(champ.tags);
  const list = cat.boots.filter(b => {
    if (has(b, 'AttackSpeed')) return champ.damage === 'AD' && (t.has('Marksman') || t.has('Fighter'));
    if (has(b, 'MagicPenetration')) return champ.damage === 'AP';
    if (has(b, 'LifeSteal') || has(b, 'SpellVamp')) return !t.has('Tank') && !t.has('Support') && (t.has('Fighter') || t.has('Assassin') || t.has('Marksman'));
    return true;
  });
  return list.length ? list : cat.boots;
}

/** Rama principal según el tipo de campeón (modo coherente); la secundaria, cualquier otra. */
const TREES: Record<ChampClass, string[]> = {
  Marksman: ['Precision', 'Domination', 'Sorcery'], Mage: ['Sorcery', 'Domination', 'Inspiration'], Assassin: ['Domination', 'Precision'],
  Fighter: ['Precision', 'Resolve', 'Domination'], Tank: ['Resolve', 'Inspiration'], Support: ['Resolve', 'Sorcery', 'Inspiration'],
};

function spellsFor(cat: Catalog, position: Position, mode: Mode, rng: Rng): Spell[] {
  const byId = new Map(cat.spells.map(s => [s.id, s]));
  if (mode === 'caos') return shuffle(cat.spells, rng).slice(0, 2);
  const flash = byId.get('SummonerFlash');
  const options = SPELLS_BY_POSITION[position].map(id => byId.get(id)).filter((s): s is Spell => !!s);
  const second = position === 'JUNGLE' ? byId.get('SummonerSmite') : options.length ? pick(options, rng) : undefined;
  return [flash, second].filter((s): s is Spell => !!s);
}

export function randomRunes(cat: Catalog, rng: Rng, champ?: Champion | null) {
  const preferred = champ ? cat.trees.filter(t => (TREES[champ.tags[0]] || []).includes(t.key)) : [];
  const tree = pick(preferred.length ? preferred : cat.trees, rng);
  const keystone = pick(tree.slots[0], rng);
  const runes = tree.slots.slice(1).map(s => pick(s, rng));
  const other = pick(cat.trees.filter(t => t.id !== tree.id), rng);
  const rows = shuffle(other.slots.slice(1).map((_, i) => i + 1), rng).slice(0, 2).sort((a, b) => a - b);
  return {
    primary: { tree, keystone, runes },
    secondary: { tree: other, runes: rows.map(r => pick(other.slots[r], rng)) },
    // Velocidad de ataque en el primer fragmento solo para quien ataca (en el modo coherente).
    shards: cat.shards.map((row, i) => pick(i === 0 && champ && champ.damage === 'AP' && !champ.tags.includes('Marksman') ? row.filter(r => r.id !== 5005) : row, rng)),
  };
}

export function randomBuild(cat: Catalog, champ: Champion, opts: { mode: Mode; position?: Position | null }, rng: Rng): Build {
  const position = opts.position || pick(champ.positions, rng);
  const boots = bootsPool(cat, champ, opts.mode);
  const chosenBoots = boots.length ? pick(boots, rng) : null;
  const items = shuffle(itemPool(cat, champ, opts.mode), rng).slice(0, chosenBoots ? 5 : 6);
  return {
    champion: champ.id, position, mode: opts.mode, boots: chosenBoots, items,
    ...randomRunes(cat, rng, opts.mode === 'coherente' ? champ : null),
    spells: spellsFor(cat, position, opts.mode, rng),
    skills: shuffle(['Q', 'W', 'E'] as const, rng),
  };
}

/** Para pegarla en el chat de la partida. */
export function buildText(b: Build, champ: Champion) {
  return [
    `${champ.name} (${positionLabel[b.position]}) · ${b.mode === 'caos' ? 'build caos' : 'build coherente'}`,
    'Objetos: ' + [b.boots, ...b.items].filter(Boolean).map(i => i!.name).join(', '),
    `Runas: ${b.primary.tree.name} (${[b.primary.keystone, ...b.primary.runes].map(r => r.name).join(', ')}) + ${b.secondary.tree.name} (${b.secondary.runes.map(r => r.name).join(', ')})`,
    'Fragmentos: ' + b.shards.map(s => s.name).join(', '),
    'Hechizos: ' + b.spells.map(s => s.name).join(' + '),
    'Habilidades: R cuando se pueda, después ' + b.skills.join(' > '),
  ].join('\n');
}

// ---- equipos
export type TeamSlot = { player: string; position: Position | null; champion: Champion; build: Build | null };
export type Teams = { blue: TeamSlot[]; red: TeamSlot[]; bench: string[]; size: TeamSize };
export const TEAM_SIZES = [5, 4, 3] as const;
export type TeamSize = typeof TEAM_SIZES[number];
/** Con menos de cinco por equipo, fuera primero el support y después el ADC. */
export const TEAM_POSITIONS: Record<TeamSize, readonly Position[]> = {
  5: POSITIONS, 4: ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM'], 3: ['TOP', 'JUNGLE', 'MIDDLE'],
};
export const teamLabel = (teams: 1 | 2, size: TeamSize) => teams === 2 ? size + ' vs ' + size : 'un equipo de ' + size;

export function cleanPlayers(text: string, max = 10) {
  const seen = new Set<string>(), out: string[] = [];
  for (const raw of text.split(/[\n,;]+/)) {
    const name = raw.trim().replace(/\s+/g, ' ').slice(0, 24);
    if (name && !seen.has(name.toLowerCase())) { seen.add(name.toLowerCase()); out.push(name); }
  }
  return out.slice(0, max);
}

/**
 * Reparte a los jugadores en uno o dos equipos de 5, 4 o 3 (5 vs 5, 4 vs 4, 3 vs 3), con una posición
 * distinta por equipo (las de `TEAM_POSITIONS`) y un campeón distinto para cada uno en toda la partida.
 * Si hay más jugadores que sitios, los que se quedan fuera (`bench`) salen al azar.
 */
export function randomTeams(cat: Catalog, players: string[], opts: { teams: 1 | 2; size?: TeamSize; mode: Mode; builds: boolean; pool?: string[] | null }, rng: Rng): Teams {
  if (!players.length) throw new Error('Escribe al menos un jugador.');
  const size: TeamSize = opts.size && (TEAM_SIZES as readonly number[]).includes(opts.size) ? opts.size : 5;
  const order = shuffle(players, rng), playing = order.slice(0, size * opts.teams), bench = order.slice(size * opts.teams);
  const blue = opts.teams === 2 ? playing.filter((_, i) => i % 2 === 0) : playing;
  const red = opts.teams === 2 ? playing.filter((_, i) => i % 2 === 1) : [];
  const used = new Set<string>();
  const assign = (team: string[]): TeamSlot[] => {
    const positions = shuffle(TEAM_POSITIONS[size], rng);
    return team.map((player, i) => {
      const position = i < positions.length ? positions[i] : null;
      const base = championPool(cat, { pool: opts.pool }).filter(c => !used.has(c.id));
      const fit = opts.mode === 'coherente' && position ? base.filter(c => c.positions.includes(position)) : base;
      const list = fit.length ? fit : base.length ? base : cat.champions.filter(c => !used.has(c.id));
      const champion = pick(list.length ? list : cat.champions, rng);
      used.add(champion.id);
      return { player, position, champion, build: opts.builds ? randomBuild(cat, champion, { mode: opts.mode, position }, rng) : null };
    });
  };
  return { blue: assign(blue), red: assign(red), bench, size };
}
