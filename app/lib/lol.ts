/**
 * Ruleta de League of Legends: campeón, build (objetos, runas, hechizos y orden de habilidades) y
 * equipos para partidas con amigos. Lógica pura sobre el catálogo de app/lol/catalog.ts; el azar
 * entra como función (`rng`), así las pruebas usan una semilla.
 *
 * Modo «coherente»: objetos de la clase del campeón (AP con objetos de poder, tiradores con crítico…),
 * botas que le pegan, Aplastar en la jungla y hechizos típicos de cada posición. Modo «caos»: cualquier
 * objeto, cualquier hechizo. Las runas siempre son válidas (rama principal, rama secundaria distinta,
 * una runa por fila y tres fragmentos).
 *
 * Mapa: en la Grieta hay posiciones; en ARAM (el formato normal de 4 vs 4 y 3 vs 3 entre amigos) no hay
 * posiciones ni jungla, los objetos y hechizos son los del Abismo de los Lamentos (Marca en vez de
 * Aplastar o Teleportar) y cada uno lleva un segundo hechizo según pegue de cerca o de lejos.
 */
import { POSITIONS, positionLabel, mapLabel, type GameMap, type Catalog, type ChampClass, type Champion, type Item, type Position, type Rune, type RuneTree, type Spell } from '../lol/catalog';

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
  champion: string; position: Position | null; map: GameMap; mode: Mode;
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
export function itemPool(cat: Catalog, champ: Champion, mode: Mode, map: GameMap = 'sr') {
  const all = cat.items.filter(i => i.maps.includes(map));
  if (mode === 'caos') return all;
  const wanted = new Set(champ.tags.flatMap(t => CLASS_ITEMS[t]));
  if (champ.damage === 'AP') wanted.add('MAGE');
  const tanky = champ.tags.includes('Tank') || champ.tags.includes('Support');
  let list = all.filter(i => i.classes.some(c => wanted.has(c)));
  list = champ.damage === 'AP'
    ? list.filter(i => has(i, 'SpellDamage') || ((tanky || champ.tags.includes('Fighter')) && defensive(i)) || (champ.tags.includes('Support') && i.classes.includes('SUPPORT') && !has(i, 'Damage')))
    : list.filter(i => !has(i, 'SpellDamage'));
  if (champ.tags.includes('Marksman') && champ.damage === 'AD') list = list.filter(i => !defensive(i) || i.classes.includes('MARKSMAN'));
  return list.length >= 5 ? list : all.filter(i => champ.damage === 'AP' ? has(i, 'SpellDamage') || defensive(i) : !has(i, 'SpellDamage'));
}

/** Botas por clase: velocidad de ataque para tiradores y luchadores, penetración mágica solo con poder, robo de vida para quien pega. */
export function bootsPool(cat: Catalog, champ: Champion, mode: Mode, map: GameMap = 'sr') {
  if (NO_BOOTS.has(champ.id)) return [];
  const all = cat.boots.filter(b => b.maps.includes(map));
  if (mode === 'caos') return all;
  const t = new Set(champ.tags);
  const list = all.filter(b => {
    if (has(b, 'AttackSpeed')) return champ.damage === 'AD' && (t.has('Marksman') || t.has('Fighter'));
    if (has(b, 'MagicPenetration')) return champ.damage === 'AP';
    if (has(b, 'LifeSteal') || has(b, 'SpellVamp')) return !t.has('Tank') && !t.has('Support') && (t.has('Fighter') || t.has('Assassin') || t.has('Marksman'));
    return true;
  });
  return list.length ? list : all;
}

/** Rama principal según el tipo de campeón (modo coherente); la secundaria, cualquier otra. */
const TREES: Record<ChampClass, string[]> = {
  Marksman: ['Precision', 'Domination', 'Sorcery'], Mage: ['Sorcery', 'Domination', 'Inspiration'], Assassin: ['Domination', 'Precision'],
  Fighter: ['Precision', 'Resolve', 'Domination'], Tank: ['Resolve', 'Inspiration'], Support: ['Resolve', 'Sorcery', 'Inspiration'],
};

/** ARAM: quien pelea de cerca quiere Marca para entrar; quien pega de lejos, algo para sobrevivir. */
const ARAM_MELEE = ['SummonerSnowball', 'SummonerSnowball', 'SummonerHaste', 'SummonerDot', 'SummonerExhaust'];
const ARAM_RANGED = ['SummonerHeal', 'SummonerBarrier', 'SummonerExhaust', 'SummonerHaste', 'SummonerSnowball'];
const isMelee = (c: Champion) => ['Fighter', 'Tank', 'Assassin'].includes(c.tags[0]);

function spellsFor(cat: Catalog, champ: Champion, position: Position | null, mode: Mode, map: GameMap, rng: Rng): Spell[] {
  const here = cat.spells.filter(s => s.maps.includes(map));
  const byId = new Map(here.map(s => [s.id, s]));
  if (mode === 'caos') return shuffle(here, rng).slice(0, 2);
  const flash = byId.get('SummonerFlash');
  const wanted = map === 'aram' ? (isMelee(champ) ? ARAM_MELEE : ARAM_RANGED) : position ? SPELLS_BY_POSITION[position] : [];
  const options = wanted.map(id => byId.get(id)).filter((s): s is Spell => !!s);
  const second = map === 'sr' && position === 'JUNGLE' ? byId.get('SummonerSmite') : options.length ? pick(options, rng) : undefined;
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

export function randomBuild(cat: Catalog, champ: Champion, opts: { mode: Mode; position?: Position | null; map?: GameMap }, rng: Rng): Build {
  const map: GameMap = opts.map === 'aram' ? 'aram' : 'sr';
  const position = map === 'aram' ? null : opts.position || pick(champ.positions, rng);
  const boots = bootsPool(cat, champ, opts.mode, map);
  const chosenBoots = boots.length ? pick(boots, rng) : null;
  const items = shuffle(itemPool(cat, champ, opts.mode, map), rng).slice(0, chosenBoots ? 5 : 6);
  return {
    champion: champ.id, position, map, mode: opts.mode, boots: chosenBoots, items,
    ...randomRunes(cat, rng, opts.mode === 'coherente' ? champ : null),
    spells: spellsFor(cat, champ, position, opts.mode, map, rng),
    skills: shuffle(['Q', 'W', 'E'] as const, rng),
  };
}

/** Para pegarla en el chat de la partida. */
export function buildText(b: Build, champ: Champion) {
  return [
    `${champ.name} (${b.position ? positionLabel[b.position] : mapLabel[b.map]}) · ${b.mode === 'caos' ? 'build caos' : 'build coherente'}`,
    'Objetos: ' + [b.boots, ...b.items].filter(Boolean).map(i => i!.name).join(', '),
    `Runas: ${b.primary.tree.name} (${[b.primary.keystone, ...b.primary.runes].map(r => r.name).join(', ')}) + ${b.secondary.tree.name} (${b.secondary.runes.map(r => r.name).join(', ')})`,
    'Fragmentos: ' + b.shards.map(s => s.name).join(', '),
    'Hechizos: ' + b.spells.map(s => s.name).join(' + '),
    'Habilidades: R cuando se pueda, después ' + b.skills.join(' > '),
  ].join('\n');
}

// ---- equipos
/** `seen`: los campeones que ya le han salido a este jugador en este reparto (el actual, el último). */
export type TeamSlot = { player: string; position: Position | null; champion: Champion; build: Build | null; seen: string[]; wished?: boolean };
/** Posición que cada jugador quiere, por su nombre en minúsculas. */
export type Wishes = Record<string, Position>;
export const wishKey = (player: string) => player.trim().toLowerCase();
export type TeamSide = 'blue' | 'red';
/** `mode`, `builds` y `pool` son los ajustes con los que se repartió: un rerol usa los mismos. */
export type Teams = { blue: TeamSlot[]; red: TeamSlot[]; bench: string[]; size: TeamSize; map: GameMap; mode: Mode; builds: boolean; pool: string[] | null; denied: { player: string; position: Position }[] };
/** Lo habitual: 5 vs 5 en la Grieta; 4 vs 4 y 3 vs 3, ARAM. */
export const defaultMap = (size: TeamSize): GameMap => size === 5 ? 'sr' : 'aram';
export const TEAM_SIZES = [5, 4, 3] as const;
export type TeamSize = typeof TEAM_SIZES[number];
/** Con menos de cinco por equipo, fuera primero el support y después el ADC. */
export const TEAM_POSITIONS: Record<TeamSize, readonly Position[]> = {
  5: POSITIONS, 4: ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM'], 3: ['TOP', 'JUNGLE', 'MIDDLE'],
};
export const teamLabel = (teams: 1 | 2, size: TeamSize, map?: GameMap) => (teams === 2 ? size + ' vs ' + size : 'un equipo de ' + size) + (map === 'aram' ? ' ARAM' : '');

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
 * Cada jugador puede pedir su posición (`wishes`): se respeta, una por equipo, y dos que piden la misma
 * van a equipos distintos.
 * En ARAM nadie tiene posición (un solo carril): solo campeón y, si se pide, build de ARAM.
 */
export function randomTeams(cat: Catalog, players: string[], opts: SplitOptions & { mode: Mode; builds: boolean; pool?: string[] | null }, rng: Rng): Teams {
  return assignChampions(cat, randomSplit(players, opts, rng), opts, rng);
}

/** Un sitio en un equipo, todavía sin campeón. */
export type Seat = { player: string; position: Position | null; wished: boolean };
/** Solo quién va con quién (y en qué posición, en la Grieta): el sorteo de equipos sin campeones. */
export type Split = { blue: Seat[]; red: Seat[]; bench: string[]; size: TeamSize; map: GameMap; denied: Teams['denied'] };
export type SplitOptions = { teams: 1 | 2; size?: TeamSize; map?: GameMap; wishes?: Wishes | null };

/** Sortea los equipos sin campeones: quién juega, en qué equipo, quién se queda fuera y las posiciones. */
export function randomSplit(players: string[], opts: SplitOptions, rng: Rng): Split {
  if (!players.length) throw new Error('Escribe al menos un jugador.');
  const size: TeamSize = opts.size && (TEAM_SIZES as readonly number[]).includes(opts.size) ? opts.size : 5;
  const map: GameMap = opts.map === 'aram' ? 'aram' : opts.map === 'sr' ? 'sr' : defaultMap(size);
  const order = shuffle(players, rng), playing = order.slice(0, size * opts.teams), bench = order.slice(size * opts.teams);

  // Posiciones pedidas: una por equipo. Como `playing` ya va barajado, si la piden más de los que
  // caben, quién se queda sin ella sale al azar (`denied`). En ARAM no hay posiciones que pedir.
  const allowed: readonly Position[] = map === 'aram' ? [] : TEAM_POSITIONS[size];
  const granted = new Map<string, Position>(), byPosition = new Map<Position, string[]>();
  const denied: Teams['denied'] = [];
  for (const player of playing) {
    const wish = opts.wishes?.[wishKey(player)];
    if (!wish || !allowed.includes(wish)) continue;
    const list = byPosition.get(wish) || [];
    if (list.length >= opts.teams) { denied.push({ player, position: wish }); continue; }
    list.push(player); byPosition.set(wish, list); granted.set(player, wish);
  }

  // Equipos: los dos que comparten posición, uno a cada lado; el resto rellena hasta igualar.
  let blue = playing, red: string[] = [];
  if (opts.teams === 2) {
    const capBlue = Math.ceil(playing.length / 2), capRed = playing.length - capBlue;
    const placed = new Set<string>();
    blue = [];
    const put = (team: string[], player: string) => { team.push(player); placed.add(player); };
    const roomier = () => { const b = capBlue - blue.length, r = capRed - red.length; return b > r || (b === r && rng() < 0.5) ? blue : red; };
    for (const list of byPosition.values()) if (list.length === 2) { const swap = rng() < 0.5; put(blue, list[swap ? 1 : 0]); put(red, list[swap ? 0 : 1]); }
    for (const list of byPosition.values()) if (list.length === 1) put(roomier(), list[0]);
    for (const player of playing) if (!placed.has(player)) put(capBlue - blue.length >= capRed - red.length && blue.length < capBlue ? blue : red, player);
    blue = shuffle(blue, rng); red = shuffle(red, rng);
  }

  const seats = (team: string[]): Seat[] => {
    const taken = new Set(team.map(p => granted.get(p)));
    const rest = shuffle(allowed.filter(p => !taken.has(p)), rng);
    let next = 0;
    return team.map(player => {
      const wish = granted.get(player) ?? null;
      return { player, position: wish ?? (next < rest.length ? rest[next++] : null), wished: !!wish };
    });
  };
  return { blue: seats(blue), red: seats(red), bench, size, map, denied };
}

/** Reparte campeones (y builds) sobre unos equipos ya sorteados, sin mover a nadie de sitio. */
export function assignChampions(cat: Catalog, split: Split, opts: { mode: Mode; builds: boolean; pool?: string[] | null }, rng: Rng): Teams {
  const used = new Set<string>();
  const assign = (team: Seat[]): TeamSlot[] => team.map(({ player, position, wished }) => {
    const champion = chooseChampion(cat, position, opts.mode, opts.pool, used, null, rng);
    used.add(champion.id);
    return { player, position, champion, build: opts.builds ? randomBuild(cat, champion, { mode: opts.mode, position, map: split.map }, rng) : null, seen: [champion.id], wished };
  });
  return { blue: assign(split.blue), red: assign(split.red), bench: split.bench, size: split.size, map: split.map, mode: opts.mode, builds: opts.builds, pool: opts.pool?.length ? [...opts.pool] : null, denied: split.denied };
}

/** En qué orden saca la ruleta a los jugadores: uno para cada equipo, alternando. */
export function revealOrder(split: Split): { side: TeamSide; index: number }[] {
  const out: { side: TeamSide; index: number }[] = [];
  for (let i = 0; i < Math.max(split.blue.length, split.red.length); i++) {
    if (i < split.blue.length) out.push({ side: 'blue', index: i });
    if (i < split.red.length) out.push({ side: 'red', index: i });
  }
  return out;
}

/** Para pegar los equipos en el chat. */
export function splitText(split: Split) {
  const line = (s: Seat) => s.player + (s.position ? ' (' + positionLabel[s.position] + ')' : '');
  return [...(split.red.length ? [teamLabel(2, split.size, split.map).toUpperCase(), '', 'AZUL', ...split.blue.map(line), '', 'ROJO', ...split.red.map(line)] : split.blue.map(line)),
    ...(split.bench.length ? ['', 'FUERA: ' + split.bench.join(', ')] : [])].join('\n');
}

/** Avisos antes de repartir: posiciones que piden más jugadores de los que caben (una por equipo). */
export function wishWarnings(players: string[], wishes: Wishes | null | undefined, teams: 1 | 2, size: TeamSize, map: GameMap): string[] {
  if (map === 'aram' || !wishes) return [];
  return TEAM_POSITIONS[size].flatMap(position => {
    const n = players.filter(p => wishes[wishKey(p)] === position).length;
    return n > teams ? [`${n} quieren ${positionLabel[position]} y solo ${teams === 2 ? 'caben 2, uno por equipo' : 'cabe 1'}: ${n - teams === 1 ? 'uno se quedará' : (n - teams) + ' se quedarán'} sin ella, al azar.`] : [];
  });
}

/**
 * Un campeón para un sitio del equipo: de «mi lista» si la hay, que juegue esa posición en el modo
 * coherente y que nadie tenga ya (`used`). `avoid` son los que ese jugador ya ha rechazado: no vuelven
 * mientras queden otros.
 */
function chooseChampion(cat: Catalog, position: Position | null, mode: Mode, pool: string[] | null | undefined, used: Set<string>, avoid: Set<string> | null, rng: Rng): Champion {
  const base = championPool(cat, { pool }).filter(c => !used.has(c.id));
  const fit = mode === 'coherente' && position ? base.filter(c => c.positions.includes(position)) : base;
  const free = cat.champions.filter(c => !used.has(c.id));
  const list = fit.length ? fit : base.length ? base : free.length ? free : cat.champions;
  const fresh = avoid ? list.filter(c => !avoid.has(c.id)) : list;
  return pick(fresh.length ? fresh : list, rng);
}

/**
 * Rerol de un solo jugador: a quien no le gusta su campeón le sale otro (y otra build, si el reparto
 * las lleva). El resto del equipo, su posición y el mapa no cambian; el campeón nuevo no lo tiene nadie
 * en la partida y no repite ninguno de los que ese jugador ya ha descartado mientras queden otros.
 */
export function rerollPlayer(cat: Catalog, teams: Teams, side: TeamSide, index: number, rng: Rng): Teams {
  const slot = teams[side][index];
  if (!slot) return teams;
  const used = new Set([...teams.blue, ...teams.red].map(s => s.champion.id));
  const champion = chooseChampion(cat, slot.position, teams.mode, teams.pool, used, new Set(slot.seen), rng);
  const next: TeamSlot = {
    ...slot, champion, seen: [...slot.seen.filter(id => id !== champion.id), champion.id],
    build: teams.builds ? randomBuild(cat, champion, { mode: teams.mode, position: slot.position, map: teams.map }, rng) : null,
  };
  return { ...teams, [side]: teams[side].map((s, i) => i === index ? next : s) };
}
