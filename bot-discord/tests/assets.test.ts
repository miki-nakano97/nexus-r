// Imágenes de los mensajes: direcciones del arte de LoL, color y emblema por rango, y dónde
// lleva imagen cada mensaje. Todo es adorno: sin imagen, el mensaje sale igual.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { avatarById, avatarOf, botAvatar, guildIcon } from '../src/discord/avatars.ts';
import { bestRank, COLORS, TIER_COLORS, tierColor } from '../src/discord/ui.ts';
import { linkedView } from '../src/discord/views/link-views.ts';
import { matchArt } from '../src/discord/views/match-views.ts';
import { helpView, inviteView, profileView } from '../src/discord/views/profile-views.ts';
import { guildStatsView, historyView, rankingView, versusView } from '../src/discord/views/stats-views.ts';
import { championIconUrl, championSplashUrl, mapIconUrl, RANK_TIERS, rankEmblemUrl, STATIC_ART_VERSION } from '../src/riot/assets.ts';
import type { RankEntry } from '../src/riot/client.ts';
import { DataDragon, type ChampionInfo } from '../src/riot/ddragon.ts';
import { lobby, played, run, setup } from './discord-helpers.ts';
import type { FakeRiotAccount } from './helpers.ts';

const rank = (queue: string, tier: string, division = 'II', lp = 40): RankEntry => ({ queue, tier, division, lp, wins: 30, losses: 20 });
const MIKI: FakeRiotAccount = { puuid: 'puuid-miki', gameName: 'Miki', tagLine: 'EUW', platform: 'euw1', iconId: 5, level: 312, ranks: [rank('RANKED_SOLO_5x5', 'GOLD')], masteries: [{ championId: 223, level: 13, points: 345678 }, { championId: 62, level: 7, points: 80500 }] };
const CHAMPIONS = new Map<number, ChampionInfo>([[223, { id: 'TahmKench', name: 'Tahm Kench' }], [62, { id: 'MonkeyKing', name: 'Wukong' }]]);
const AVATAR = 'https://cdn.discordapp.com/avatars/1/a.png';

async function linked(account: FakeRiotAccount = MIKI) {
  const app = setup({ accounts: [{ ...account }] });
  const started = await app.ctx.linking.startLink({ discordId: '1', displayName: 'Jugador 1', riotId: `${account.gameName}#${account.tagLine}` });
  assert.ok(started.ok);
  app.riot.accounts[0]!.iconId = started.challenge.requiredIconId;
  const done = await app.ctx.linking.confirmLink('1');
  assert.ok(done.ok);
  return { app, account: done.account };
}

test('direcciones del arte: solo de los CDN de LoL y nunca con un identificador raro', () => {
  assert.equal(championSplashUrl('TahmKench'), 'https://ddragon.leagueoflegends.com/cdn/img/champion/splash/TahmKench_0.jpg');
  assert.equal(championIconUrl('MonkeyKing', '17.1.1'), 'https://ddragon.leagueoflegends.com/cdn/17.1.1/img/champion/MonkeyKing.png');
  for (const bad of ['', '../x', 'Tahm Kench', 'a/b', 'x?y=1', 'A'.repeat(41)]) {
    assert.equal(championSplashUrl(bad), null, bad);
    assert.equal(championIconUrl(bad), null, bad);
  }
  assert.equal(mapIconUrl('rift'), `https://ddragon.leagueoflegends.com/cdn/${STATIC_ART_VERSION}/img/map/map11.png`);
  assert.equal(mapIconUrl('abyss'), `https://ddragon.leagueoflegends.com/cdn/${STATIC_ART_VERSION}/img/map/map12.png`);

  for (const tier of RANK_TIERS) assert.equal(rankEmblemUrl(tier), `https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-shared-components/global/default/${tier.toLowerCase()}.png`);
  assert.match(rankEmblemUrl(null)!, /\/unranked\.png$/);
  assert.equal(rankEmblemUrl('WOOD'), null, 'un rango que no existe no tiene emblema');
  assert.equal(rankEmblemUrl('../gold'), null);
});

test('mejor rango y su color: manda el más alto de las dos colas', () => {
  assert.equal(bestRank([]), null);
  assert.equal(bestRank([rank('RANKED_SOLO_5x5', 'GOLD'), rank('RANKED_FLEX_SR', 'EMERALD', 'IV', 0)])!.tier, 'EMERALD');
  assert.equal(bestRank([rank('RANKED_SOLO_5x5', 'GOLD', 'I'), rank('RANKED_FLEX_SR', 'GOLD', 'III', 99)])!.queue, 'RANKED_SOLO_5x5');
  assert.equal(bestRank([rank('RANKED_FLEX_SR', 'GOLD', 'II', 40), rank('RANKED_SOLO_5x5', 'GOLD', 'II', 40)])!.queue, 'RANKED_SOLO_5x5', 'a igualdad, Solo/Dúo');
  assert.equal(bestRank([rank('RANKED_TFT', 'CHALLENGER'), rank('RANKED_SOLO_5x5', 'WOOD')]), null, 'ni otras colas ni rangos desconocidos');

  assert.equal(tierColor(null), COLORS.brand);
  assert.equal(tierColor(rank('RANKED_SOLO_5x5', 'GOLD')), TIER_COLORS.GOLD);
  assert.deepEqual(Object.keys(TIER_COLORS), [...RANK_TIERS]);
  assert.equal(new Set(Object.values(TIER_COLORS)).size, RANK_TIERS.length, 'un color distinto por rango');
});

test('/perfil: emblema y color del rango, ilustración del campeón principal y avatar al pie', async () => {
  const { account } = await linked();
  const sent = profileView({ displayName: 'Miki', avatarUrl: AVATAR, account, profile: null, isSelf: true, champions: CHAMPIONS, riotIconUrl: 'https://ddragon.leagueoflegends.com/cdn/17.1.1/img/profileicon/5.png' }).embeds[0]!.toJSON();
  assert.equal(sent.color, TIER_COLORS.GOLD);
  assert.match(sent.thumbnail!.url, /\/gold\.png$/);
  assert.equal(sent.image!.url, 'https://ddragon.leagueoflegends.com/cdn/img/champion/splash/TahmKench_0.jpg');
  assert.equal(sent.footer!.icon_url, AVATAR);
  assert.match(sent.author!.icon_url!, /profileicon\/5\.png$/);

  // Sin los datos de Data Dragon no hay ilustración, pero el perfil sale.
  const plain = profileView({ displayName: 'Miki', avatarUrl: AVATAR, account, profile: null, isSelf: true }).embeds[0]!.toJSON();
  assert.equal(plain.image, undefined);
  assert.match(plain.thumbnail!.url, /\/gold\.png$/);
});

test('/perfil sin clasificar o sin cuenta: el avatar de Discord ocupa el sitio del emblema', async () => {
  const { account } = await linked({ ...MIKI, ranks: [] });
  const unranked = profileView({ displayName: 'Miki', avatarUrl: AVATAR, account, profile: null, isSelf: true, champions: CHAMPIONS }).embeds[0]!.toJSON();
  assert.equal(unranked.color, COLORS.brand);
  assert.equal(unranked.thumbnail!.url, AVATAR);
  assert.equal(unranked.footer!.icon_url, undefined);
  assert.match(unranked.image!.url, /TahmKench_0\.jpg$/);

  const nobody = profileView({ displayName: 'Nadie', avatarUrl: AVATAR, account: null, profile: null, isSelf: false }).embeds[0]!.toJSON();
  assert.equal(nobody.color, COLORS.brand);
  assert.equal(nobody.thumbnail!.url, AVATAR);
  assert.equal(nobody.image, undefined);
  assert.equal(profileView({ displayName: 'Nadie', avatarUrl: null, account: null, profile: null, isSelf: false }).embeds[0]!.toJSON().thumbnail, undefined);
});

test('cuenta vinculada: icono de invocador y campeón principal, o el emblema si no hay icono', async () => {
  const { account } = await linked();
  const art = linkedView(account, { iconUrl: 'https://ddragon.leagueoflegends.com/cdn/17.1.1/img/profileicon/5.png', splashUrl: championSplashUrl('TahmKench') }).embeds[0]!.toJSON();
  assert.match(art.thumbnail!.url, /profileicon\/5\.png$/);
  assert.match(art.image!.url, /TahmKench_0\.jpg$/);
  assert.match(art.description!, /Nivel 312/);

  const bare = linkedView(account).embeds[0]!.toJSON();
  assert.match(bare.thumbnail!.url, /\/gold\.png$/);
  assert.equal(bare.image, undefined);
});

test('partidas: minimapa de la Grieta en 5 vs 5 y del Abismo en los formatos pequeños', async () => {
  assert.equal(matchArt(5), mapIconUrl('rift'));
  for (const size of [1, 2, 3, 4]) assert.equal(matchArt(size), mapIconUrl('abyss'));

  const app = setup();
  const { created } = await lobby(app, 2, 1);
  assert.equal(created.last().embeds[0]!.thumbnail!.url, mapIconUrl('abyss'));
});

test('ranking, historial, cara a cara y estadísticas llevan su imagen, y sin ella salen igual', async () => {
  const app = setup();
  await played(app, 2, 'blue');
  const page = app.ctx.stats.ranking('g1', 'wins');
  assert.equal(rankingView(page, 'wins', null, AVATAR).embeds[0]!.toJSON().thumbnail!.url, AVATAR);
  assert.equal(rankingView(page, 'wins').embeds[0]!.toJSON().thumbnail, undefined);
  assert.equal(rankingView({ ...page, page: 2 }, 'wins', null, AVATAR).embeds[0]!.toJSON().thumbnail, undefined, 'solo en la primera página');

  const history = app.ctx.stats.history('g1');
  assert.equal(historyView(history, null, AVATAR).embeds[0]!.toJSON().thumbnail!.url, AVATAR);
  assert.equal(historyView(history, null).embeds[0]!.toJSON().thumbnail, undefined);

  const result = app.ctx.stats.versus('g1', '1', '2');
  const duel = versusView({ id: '1', name: 'Uno', avatar: AVATAR }, { id: '2', name: 'Dos', avatar: `${AVATAR}?2` }, result).embeds[0]!.toJSON();
  assert.equal(duel.author!.name, 'Uno');
  assert.equal(duel.author!.icon_url, AVATAR);
  assert.equal(duel.thumbnail!.url, `${AVATAR}?2`);
  const faceless = versusView({ id: '1', name: 'Uno' }, { id: '2', name: 'Dos' }, result).embeds[0]!.toJSON();
  assert.equal(faceless.author, undefined);
  assert.equal(faceless.thumbnail, undefined);

  const stats = app.ctx.stats.guild('g1');
  assert.equal(guildStatsView('Mi servidor', stats, AVATAR).embeds[0]!.toJSON().thumbnail!.url, AVATAR);
  assert.equal(guildStatsView('Mi servidor', stats).embeds[0]!.toJSON().thumbnail, undefined);
});

test('ayuda e invitación llevan el avatar del bot', () => {
  assert.equal(helpView('Nexus-R', [{ name: 'ayuda', description: 'Ayuda' }], undefined, AVATAR).embeds[0]!.toJSON().thumbnail!.url, AVATAR);
  assert.equal(helpView('Nexus-R', [{ name: 'ayuda', description: 'Ayuda' }]).embeds[0]!.toJSON().thumbnail, undefined);
  assert.equal(inviteView('Nexus-R', 'https://discord.com/oauth2/authorize?client_id=1', AVATAR).embeds[0]!.toJSON().thumbnail!.url, AVATAR);
});

test('avatares: si Discord falla o falta algo, no hay imagen y nada se rompe', async () => {
  const boom = () => {
    throw new Error('sin red');
  };
  assert.equal(avatarOf(null), null);
  assert.equal(avatarOf({}), null);
  assert.equal(avatarOf({ displayAvatarURL: boom }), null);
  assert.equal(avatarOf({ displayAvatarURL: () => AVATAR }), AVATAR);

  assert.equal(await avatarById({}, '1'), null);
  assert.equal(await avatarById({ client: { users: { fetch: async () => boom() } } }, '1'), null);
  assert.equal(await avatarById({ client: { users: { fetch: async () => ({ displayAvatarURL: () => AVATAR }) } } }, '1'), AVATAR);

  assert.equal(guildIcon({}), null);
  assert.equal(guildIcon({ guild: { iconURL: () => null } }), null);
  assert.equal(guildIcon({ guild: { iconURL: boom } }), null);
  assert.equal(guildIcon({ guild: { iconURL: () => AVATAR } }), AVATAR);
  assert.equal(botAvatar({ client: { user: { displayAvatarURL: () => AVATAR } } }), AVATAR);
  assert.equal(botAvatar({}), null);
});

test('en Discord: los comandos responden aunque no haya ni avatares ni icono del servidor', async () => {
  const app = setup();
  await played(app, 2, 'blue');
  // La interacción de prueba no tiene `client` ni icono de servidor: es el peor caso.
  for (const [name, options] of [['ranking', {}], ['historial', {}], ['estadisticas', {}], ['ayuda', {}], ['invitar', {}]] as const) {
    const sent = await run(app, 'command', name, options);
    assert.ok(sent.last().embeds[0]!.title, name);
    assert.equal(sent.last().embeds[0]!.thumbnail, undefined, name);
  }
  const user = { id: '2', displayName: 'Jugador 2', displayAvatarURL: () => AVATAR };
  const duel = await run(app, 'command', 'versus', { usuario: user });
  assert.equal(duel.last().embeds[0]!.thumbnail!.url, AVATAR, 'la cara del rival');
  const theirs = await run(app, 'command', 'historial', { usuario: user });
  assert.equal(theirs.last().embeds[0]!.thumbnail!.url, AVATAR);
});

test('Data Dragon: de cada campeón, el identificador para sus imágenes y el nombre', async () => {
  const ddragon = new DataDragon(async (url) => (url.endsWith('versions.json') ? ['17.1.1'] : { data: { TahmKench: { id: 'TahmKench', key: '223', name: 'Tahm Kench' }, MonkeyKing: { key: '62', name: 'Wukong' } } }));
  const champions = await ddragon.champions();
  assert.deepEqual(champions.get(223), { id: 'TahmKench', name: 'Tahm Kench' });
  assert.deepEqual(champions.get(62), { id: 'MonkeyKing', name: 'Wukong' }, 'sin `id`, vale la clave de la lista');
  assert.equal((await ddragon.championNames()).get(223), 'Tahm Kench');
});
