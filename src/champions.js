// Champion data. Loaded live from Riot's public Data Dragon CDN (names, roles, icons).
// If the network is unavailable we fall back to a built-in name list (no icons) so the app still works.

const DDRAGON = 'https://ddragon.leagueoflegends.com';

const FALLBACK_NAMES = [
  'Aatrox', 'Ahri', 'Akali', 'Akshan', 'Alistar', 'Ambessa', 'Amumu', 'Anivia', 'Annie', 'Aphelios', 'Ashe',
  'Aurelion Sol', 'Aurora', 'Azir', 'Bard', "Bel'Veth", 'Blitzcrank', 'Brand', 'Braum', 'Briar', 'Caitlyn',
  'Camille', 'Cassiopeia', "Cho'Gath", 'Corki', 'Darius', 'Diana', 'Dr. Mundo', 'Draven', 'Ekko', 'Elise',
  'Evelynn', 'Ezreal', 'Fiddlesticks', 'Fiora', 'Fizz', 'Galio', 'Gangplank', 'Garen', 'Gnar', 'Gragas',
  'Graves', 'Gwen', 'Hecarim', 'Heimerdinger', 'Hwei', 'Illaoi', 'Irelia', 'Ivern', 'Janna', 'Jarvan IV',
  'Jax', 'Jayce', 'Jhin', 'Jinx', "K'Sante", "Kai'Sa", 'Kalista', 'Karma', 'Karthus', 'Kassadin', 'Katarina',
  'Kayle', 'Kayn', 'Kennen', "Kha'Zix", 'Kindred', 'Kled', "Kog'Maw", 'LeBlanc', 'Lee Sin', 'Leona', 'Lillia',
  'Lissandra', 'Lucian', 'Lulu', 'Lux', 'Malphite', 'Malzahar', 'Maokai', 'Master Yi', 'Mel', 'Milio',
  'Miss Fortune', 'Mordekaiser', 'Morgana', 'Naafiri', 'Nami', 'Nasus', 'Nautilus', 'Neeko', 'Nidalee',
  'Nilah', 'Nocturne', 'Nunu & Willump', 'Olaf', 'Orianna', 'Ornn', 'Pantheon', 'Poppy', 'Pyke', 'Qiyana',
  'Quinn', 'Rakan', 'Rammus', "Rek'Sai", 'Rell', 'Renata Glasc', 'Renekton', 'Rengar', 'Riven', 'Rumble',
  'Ryze', 'Samira', 'Sejuani', 'Senna', 'Seraphine', 'Sett', 'Shaco', 'Shen', 'Shyvana', 'Singed', 'Sion',
  'Sivir', 'Skarner', 'Smolder', 'Sona', 'Soraka', 'Swain', 'Sylas', 'Syndra', 'Tahm Kench', 'Taliyah',
  'Talon', 'Taric', 'Teemo', 'Thresh', 'Tristana', 'Trundle', 'Tryndamere', 'Twisted Fate', 'Twitch', 'Udyr',
  'Urgot', 'Varus', 'Vayne', 'Veigar', "Vel'Koz", 'Vex', 'Vi', 'Viego', 'Viktor', 'Vladimir', 'Volibear',
  'Warwick', 'Wukong', 'Xayah', 'Xerath', 'Xin Zhao', 'Yasuo', 'Yone', 'Yorick', 'Yunara', 'Yuumi', 'Zac',
  'Zed', 'Zeri', 'Ziggs', 'Zilean', 'Zoe', 'Zyra',
];

const slug = (name) => name.replace(/[^A-Za-z0-9]/g, '');

export async function loadChampions({ timeoutMs = 6000, fetchImpl = globalThis.fetch } = {}) {
  try {
    const withTimeout = (url) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      return fetchImpl(url, { signal: controller.signal }).finally(() => clearTimeout(timer));
    };
    const versions = await (await withTimeout(`${DDRAGON}/api/versions.json`)).json();
    const version = versions[0];
    const body = await (await withTimeout(`${DDRAGON}/cdn/${version}/data/en_US/champion.json`)).json();
    const list = Object.values(body.data).map((c) => ({
      id: c.id,
      name: c.name,
      roles: c.tags,
      icon: `${DDRAGON}/cdn/${version}/img/champion/${c.image.full}`,
    }));
    list.sort((a, b) => a.name.localeCompare(b.name));
    return { list, version, source: 'live' };
  } catch {
    const list = FALLBACK_NAMES.map((name) => ({ id: slug(name), name, roles: [], icon: null }));
    return { list, version: null, source: 'fallback' };
  }
}

export const ROLE_FILTERS = ['Fighter', 'Tank', 'Mage', 'Assassin', 'Marksman', 'Support'];
