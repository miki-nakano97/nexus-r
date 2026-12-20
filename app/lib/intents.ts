export const questions = {
  close: '¿Qué juegos tengo cerca del 100 %?',
  games: '¿Cuáles son mis juegos más jugados?',
  week: '¿Cuánto he jugado en los últimos 7 días?',
  anime: '¿Qué anime puedo terminar pronto?',
  films: '¿Qué películas tengo pendientes?',
  writing: '¿Cuánto he escrito este mes?',
  summary: '¿Cómo va mi archivo?',
  unknown: 'Otra consulta',
} as const;
export type Intent = keyof typeof questions;
export function isIntent(value: unknown): value is Intent {
  return typeof value === 'string' && Object.hasOwn(questions, value);
}
