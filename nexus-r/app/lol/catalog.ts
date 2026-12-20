/**
 * Ruleta de League of Legends: catálogo compacto a partir de Data Dragon (Riot, público, en español)
 * y, si responde, Meraki Analytics (comunidad: posiciones de cada campeón y clase de cada objeto).
 * Lógica pura: provider.ts trae los datos; aquí solo se filtran y se juntan.
 * Sin Meraki, o para campeones que todavía no tiene, la posición se estima por la clase (`estimated`).
 * Objetos y hechizos llevan en `maps` dónde existen: en ARAM no hay Aplastar ni Teleportar, sí Marca y
 * Claridad, y unos pocos objetos cambian.
 */

export const POSITIONS = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'SUPPORT'] as const;
export type Position = typeof POSITIONS[number];
export const positionLabel: Record<Position, string> = { TOP: 'Top', JUNGLE: 'Jungla', MIDDLE: 'Mid', BOTTOM: 'ADC', SUPPORT: 'Support' };
export const CLASSES = ['Fighter', 'Tank', 'Mage', 'Assassin', 'Marksman', 'Support'] as const;
export type ChampClass = typeof CLASSES[number];
export const classLabel: Record<ChampClass, string> = { Fighter: 'Luchador', Tank: 'Tanque', Mage: 'Mago', Assassin: 'Asesino', Marksman: 'Tirador', Support: 'Apoyo' };

export type Champion = { id: string; key: string; name: string; title: string; tags: ChampClass[]; positions: Position[]; estimated: boolean; damage: 'AP' | 'AD' };
/** Dónde se juega: la Grieta del Invocador (mapa 11 de Data Dragon) o ARAM, el Abismo de los Lamentos (mapa 12). */
export const MAPS = ['sr', 'aram'] as const;
export type GameMap = typeof MAPS[number];
export const mapLabel: Record<GameMap, string> = { sr: 'Grieta', aram: 'ARAM' };
/** Versión de la forma del catálogo: sube cuando cambian los campos (la caché vieja se rehace). */
export const CATALOG_FORMAT = 2;
export type Item = { id: string; name: string; classes: string[]; tags: string[]; gold: number; maps: GameMap[] };
export type Rune = { id: number; name: string; icon: string };
export type RuneTree = { id: number; key: string; name: string; icon: string; slots: Rune[][] };
export type Spell = { id: string; key: string; name: string; maps: GameMap[] };
export type Catalog = {
  format: number; version: string; built: string; meraki: boolean;
  champions: Champion[]; items: Item[]; boots: Item[]; trees: RuneTree[]; shards: Rune[][]; spells: Spell[];
};

// ---- formas mínimas de lo que se lee de fuera
export type DdChampion = { id: string; key: string; name: string; title: string; tags: string[]; info?: { attack: number; magic: number } };
export type DdItem = { name: string; from?: string[]; into?: string[]; tags?: string[]; maps: Record<string, boolean>; gold: { total: number; purchasable: boolean }; requiredChampion?: string; requiredAlly?: string; inStore?: boolean; consumed?: boolean };
export type DdRuneTree = { id: number; key: string; name: string; icon: string; slots: { runes: { id: number; name: string; icon: string }[] }[] };
export type DdSpell = { id: string; key: string; name: string; modes: string[] };
export type MerakiChampion = { key: string; positions?: string[]; adaptiveType?: string };
export type MerakiItem = { id: number; rank?: string[]; removed?: boolean; shop?: { purchasable?: boolean; tags?: string[] } };
export type Sources = {
  version: string; champions: Record<string, DdChampion>; items: Record<string, DdItem>; trees: DdRuneTree[]; spells: Record<string, DdSpell>;
  meraki?: { champions?: Record<string, MerakiChampion> | null; items?: Record<string, MerakiItem> | null } | null;
};

/** Fragmentos de estadística (no vienen en runesReforged.json): tres filas, una elección por fila. */
export const SHARDS: Rune[][] = [
  [{ id: 5008, name: 'Fuerza adaptable', icon: 'perk-images/StatMods/StatModsAdaptiveForceIcon.png' },
   { id: 5005, name: 'Velocidad de ataque', icon: 'perk-images/StatMods/StatModsAttackSpeedIcon.png' },
   { id: 5007, name: 'Velocidad de habilidades', icon: 'perk-images/StatMods/StatModsCDRScalingIcon.png' }],
  [{ id: 5008, name: 'Fuerza adaptable', icon: 'perk-images/StatMods/StatModsAdaptiveForceIcon.png' },
   { id: 5010, name: 'Velocidad de movimiento', icon: 'perk-images/StatMods/StatModsMovementSpeedIcon.png' },
   { id: 5001, name: 'Vida según el nivel', icon: 'perk-images/StatMods/StatModsHealthScalingIcon.png' }],
  [{ id: 5011, name: 'Vida', icon: 'perk-images/StatMods/StatModsHealthPlusIcon.png' },
   { id: 5013, name: 'Tenacidad y resistencia a ralentizaciones', icon: 'perk-images/StatMods/StatModsTenacityIcon.png' },
   { id: 5001, name: 'Vida según el nivel', icon: 'perk-images/StatMods/StatModsHealthScalingIcon.png' }],
];

const byClass: Record<ChampClass, Position[]> = { Marksman: ['BOTTOM'], Support: ['SUPPORT'], Mage: ['MIDDLE'], Assassin: ['MIDDLE'], Tank: ['TOP'], Fighter: ['TOP'] };
const isPosition = (p: string): p is Position => (POSITIONS as readonly string[]).includes(p);
const isClass = (c: string): c is ChampClass => (CLASSES as readonly string[]).includes(c);

/** Clase de objeto sin Meraki, por las estadísticas de Data Dragon. */
export function itemClasses(tags: string[]) {
  const t = new Set(tags), out = new Set<string>();
  if (t.has('SpellDamage')) out.add('MAGE');
  if (t.has('CriticalStrike') || (t.has('AttackSpeed') && t.has('Damage'))) out.add('MARKSMAN');
  if (t.has('Damage') && (t.has('ArmorPenetration') || t.has('NonbootsMovement')) && !t.has('CriticalStrike')) out.add('ASSASSIN');
  if (t.has('Damage') && t.has('Health')) out.add('FIGHTER');
  if ((t.has('Health') || t.has('Armor') || t.has('SpellBlock')) && !t.has('Damage') && !t.has('SpellDamage')) out.add('TANK');
  if (t.has('ManaRegen') || t.has('Aura')) out.add('SUPPORT');
  return [...out];
}

export function buildCatalog(src: Sources, built = new Date()): Catalog {
  const mChamps = src.meraki?.champions || null, mItems = src.meraki?.items || null;
  const champions: Champion[] = Object.values(src.champions).map((c): Champion => {
    const tags = c.tags.filter(isClass);
    const m = mChamps?.[c.id];
    const known = (m?.positions || []).filter(isPosition);
    const positions: Position[] = known.length ? known : [...new Set(tags.flatMap(t => byClass[t]))].slice(0, 2);
    const damage: 'AP' | 'AD' = m?.adaptiveType ? (m.adaptiveType === 'MAGIC_DAMAGE' ? 'AP' : 'AD') : (c.info && c.info.magic > c.info.attack ? 'AP' : 'AD');
    return { id: c.id, key: c.key, name: c.name, title: c.title, tags, positions: positions.length ? positions : ['MIDDLE'], estimated: !known.length, damage };
  }).sort((a, b) => a.name.localeCompare(b.name, 'es'));

  const legendary = mItems ? new Set(Object.values(mItems).filter(i => (i.rank || []).includes('LEGENDARY') && !i.removed && i.shop?.purchasable !== false).map(i => String(i.id))) : null;
  const items: Item[] = [], boots: Item[] = [];
  for (const [id, x] of Object.entries(src.items)) {
    const maps: GameMap[] = [...(x.maps?.['11'] ? ['sr' as const] : []), ...(x.maps?.['12'] ? ['aram' as const] : [])];
    if (!maps.length || !x.gold?.purchasable || x.requiredChampion || x.requiredAlly || x.inStore === false || Number(id) >= 10000) continue;
    const tags = x.tags || [];
    if (tags.includes('Consumable') || tags.includes('Trinket')) continue;
    if (tags.includes('Boots')) {
      if (x.from?.includes('1001') && !boots.some(b => b.name === x.name)) boots.push({ id, name: x.name, classes: [], tags, gold: x.gold.total, maps });
      continue;
    }
    if (x.into?.length || x.gold.total < 2200) continue;
    if (legendary && !legendary.has(id)) continue;
    const mTags = mItems?.[id]?.shop?.tags?.filter(t => /^[A-Z]+$/.test(t));
    items.push({ id, name: x.name, classes: mTags?.length ? mTags : itemClasses(tags), tags, gold: x.gold.total, maps });
  }
  items.sort((a, b) => a.name.localeCompare(b.name, 'es'));
  boots.sort((a, b) => a.name.localeCompare(b.name, 'es'));

  const trees: RuneTree[] = src.trees.map(t => ({ id: t.id, key: t.key, name: t.name, icon: t.icon, slots: t.slots.map(s => s.runes.map(r => ({ id: r.id, name: r.name, icon: r.icon }))) }));
  const spells: Spell[] = Object.values(src.spells).filter(s => s.modes.includes('CLASSIC') || s.modes.includes('ARAM'))
    .map(s => ({ id: s.id, key: s.key, name: s.name, maps: [...(s.modes.includes('CLASSIC') ? ['sr' as const] : []), ...(s.modes.includes('ARAM') ? ['aram' as const] : [])] })).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  return { format: CATALOG_FORMAT, version: src.version, built: built.toISOString(), meraki: !!mChamps, champions, items, boots, trees, shards: SHARDS, spells };
}

// ---- imágenes (CDN público de Data Dragon)
const DD = 'https://ddragon.leagueoflegends.com/cdn';
export const champIcon = (v: string, id: string) => `${DD}/${v}/img/champion/${id}.png`;
export const champSplash = (id: string, skin=0) => `${DD}/img/champion/splash/${id}_${skin}.jpg`;
export const champLoading = (id: string) => `${DD}/img/champion/loading/${id}_0.jpg`;
export const itemIcon = (v: string, id: string) => `${DD}/${v}/img/item/${id}.png`;
export const runeIcon = (path: string) => `${DD}/img/${path}`;
export const spellIcon = (v: string, id: string) => `${DD}/${v}/img/spell/${id}.png`;
