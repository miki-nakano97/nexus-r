import type { Entry } from './model';

/**
 * El álbum de una historia: cada ficha de `characters` pertenece a una sección por su `role`.
 * Sin `role` es un personaje principal (así eran todas las fichas antes de las secciones).
 * «Transformaciones y variantes» junta las formas de todas las fichas con las fichas sueltas de tipo `variant`.
 */
export type Character = Entry['characters'][number];
export type Form = NonNullable<Character['transformations']>[number];
export type AlbumRole = NonNullable<Character['role']>;

export const albumRoles = ['character', 'ally', 'antagonist', 'demon', 'tournament', 'variant', 'creature', 'object', 'place'] as const satisfies readonly AlbumRole[];

export type AlbumSection = {
  role: AlbumRole;
  /** Título de la sección en el álbum. */
  label: string;
  /** Una ficha de esta sección («Antagonista en …»). */
  one: string;
  /** Nombre de una ficha nueva. */
  fresh: string;
  /** Texto del botón para añadir. */
  add: string;
  /** Las que cuentan como personajes (nivel, insignia Creador, cifras). */
  being: boolean;
  /** Color de la carta de personaje (PNG) y del borde de su sección. */
  accent: string;
};

export const ALBUM: readonly AlbumSection[] = [
  { role: 'character', label: 'Personajes principales', one: 'Personaje principal', fresh: 'Nuevo personaje', add: 'Personaje principal', being: true, accent: '#d9a441' },
  { role: 'ally', label: 'Aliados y personajes secundarios', one: 'Aliado o secundario', fresh: 'Nuevo aliado', add: 'Aliado o secundario', being: true, accent: '#3fae8a' },
  { role: 'antagonist', label: 'Antagonistas', one: 'Antagonista', fresh: 'Nuevo antagonista', add: 'Antagonista', being: true, accent: '#e8364d' },
  { role: 'demon', label: 'Demonios y posesiones', one: 'Demonio o posesión', fresh: 'Nuevo demonio', add: 'Demonio o posesión', being: true, accent: '#b04ae0' },
  { role: 'tournament', label: 'Participantes del torneo regional', one: 'Participante del torneo', fresh: 'Nuevo participante', add: 'Participante del torneo', being: true, accent: '#e08a2c' },
  { role: 'variant', label: 'Transformaciones y variantes', one: 'Variante', fresh: 'Nueva variante', add: 'Variante suelta', being: false, accent: '#e3c26a' },
  { role: 'creature', label: 'Criaturas e invocaciones', one: 'Criatura o invocación', fresh: 'Nueva criatura', add: 'Criatura o invocación', being: true, accent: '#6fb53a' },
  { role: 'object', label: 'Objetos, símbolos y reliquias', one: 'Objeto, símbolo o reliquia', fresh: 'Nuevo objeto', add: 'Objeto o reliquia', being: false, accent: '#4fb3d9' },
  { role: 'place', label: 'Escenarios y localizaciones', one: 'Escenario', fresh: 'Nuevo escenario', add: 'Escenario o lugar', being: false, accent: '#7f97e8' },
];

const byRole = new Map(ALBUM.map(s => [s.role, s]));
export const roleOf = (c: Pick<Character, 'role'>): AlbumRole => c.role || 'character';
export const sectionOf = (c: Pick<Character, 'role'>): AlbumSection => byRole.get(roleOf(c))!;
export const sectionFor = (role: string | null | undefined): AlbumSection | undefined => role ? byRole.get(role as AlbumRole) : undefined;
/** Personajes de verdad: no cuentan objetos, lugares ni variantes sueltas (ya cuentan como formas). */
export const isBeing = (c: Pick<Character, 'role'>) => sectionOf(c).being;
export const beingsOf = (entry: Pick<Entry, 'characters'>) => entry.characters.filter(isBeing);
export const countBeings = (entries: Pick<Entry, 'characters'>[]) => entries.reduce((n, e) => n + beingsOf(e).length, 0);
/** Objetos, lugares y variantes sueltas: el resto del mundo de la historia. */
export const countLore = (entries: Pick<Entry, 'characters'>[]) => entries.reduce((n, e) => n + e.characters.filter(c => !isBeing(c)).length, 0);
export const countForms = (entries: Pick<Entry, 'characters'>[]) => entries.reduce((n, e) => n + e.characters.reduce((m, c) => m + (c.transformations?.length || 0), 0), 0);

/** Una carta del álbum: una ficha, o una transformación de una ficha (sección de variantes). */
export type AlbumCard = { key: string; index: number; form: number; name: string; image: string; owner?: string; detail: string };

export function albumCards(characters: Character[], role: AlbumRole): AlbumCard[] {
  const own = characters.flatMap((c, index) => roleOf(c) === role ? [{ key: 'c' + index, index, form: -1, name: c.name, image: c.image, detail: detailOf(c) }] : []);
  if (role !== 'variant') return own;
  // Las formas de cada ficha, en el orden del álbum (primero las de los principales).
  const forms = ALBUM.flatMap(s => characters.flatMap((c, index) => roleOf(c) !== s.role ? [] :
    (c.transformations || []).map((t, form) => ({ key: 'f' + index + ':' + form, index, form, name: t.name, image: t.image || c.image, owner: c.name, detail: 'Forma de ' + c.name }))));
  return [...forms, ...own];
}
function detailOf(c: Character) {
  const n = c.transformations?.length || 0;
  return n ? (n === 1 ? '1 transformación' : n + ' transformaciones') : sectionOf(c).one;
}

/** Las secciones con sus cartas, filtradas por una búsqueda (nombre, descripción o formas). */
export function album(characters: Character[], query = '') {
  const q = fold(query.trim());
  return ALBUM.map(section => {
    const cards = albumCards(characters, section.role).filter(card => {
      if (!q) return true;
      const c = characters[card.index];
      const text = card.form >= 0 ? [card.name, card.owner, c.transformations?.[card.form]?.description, c.transformations?.[card.form]?.abilities] : [c.name, c.description, ...(c.transformations || []).map(t => t.name)];
      return fold(text.filter(Boolean).join(' ')).includes(q);
    });
    return { section, cards };
  });
}
const fold = (s: string) => s.toLocaleLowerCase('es').normalize('NFD').replace(/[̀-ͯ]/g, '');
