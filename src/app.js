import {
  DRAFT_ORDER, createSeries, act, undo, resetGame, setWinner, startNextGame, canStartNextGame, updateSettings,
  nextStep, checkAction, lockedFor, isGameComplete, lastGameIndex, seriesScore, seriesWinner, teamOnSide, poolReport,
} from './engine.js';
import { encodeSeries, decodeSeries } from './share.js';
import { loadChampions, ROLE_FILTERS } from './champions.js';
import { loadScout } from './scout/client.js';
import { teamInsights } from './scout/insights.js';

const STORE_KEY = 'fearless-board:v1';
const SCOUT_KEY = 'fearless-board:scout';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const initials = (name) => name.replace(/[^A-Za-z ]/g, '').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

const state = {
  series: null, viewIndex: 0, champs: [], champsLoaded: false, byId: new Map(), search: '', role: null, source: 'live',
  scout: { source: 'demo', profiles: [], sel: { A: null, B: null } },
};

// ---------- persistence ----------
function save() {
  try { localStorage.setItem(STORE_KEY, encodeSeries(state.series)); } catch { /* private mode etc. */ }
}

function restore() {
  const hash = location.hash.startsWith('#s=') ? location.hash.slice(3) : null;
  if (hash) {
    try { return { series: decodeSeries(hash), fromLink: true }; } catch (e) { toast(e.message); }
  }
  try {
    const stored = localStorage.getItem(STORE_KEY);
    if (stored) return { series: decodeSeries(stored), fromLink: false };
  } catch { /* corrupt storage: start fresh */ }
  return { series: createSeries(), fromLink: false };
}

// ---------- helpers ----------
let toastTimer;
function toast(message) {
  const el = $('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

const REASONS = {
  banned: 'Already banned in this game.',
  picked: 'Already picked in this game.',
  locked: 'Locked by Fearless: picked in an earlier game.',
  complete: 'This draft is finished.',
  'pick-required': 'Picks cannot be skipped.',
};

function apply(fn, { jump = true } = {}) {
  try {
    state.series = fn(state.series);
  } catch (e) {
    toast(REASONS[e.code] || e.message);
    return;
  }
  if (jump) state.viewIndex = lastGameIndex(state.series);
  save();
  render();
}

const champ = (id) => state.byId.get(id) || { id, name: id, icon: null, roles: [] };
const teamName = (team) => state.series.teams[team].name;

function thumb(id, cls = '') {
  const c = champ(id);
  return c.icon
    ? `<img class="${cls}" src="${esc(c.icon)}" alt="${esc(c.name)}" loading="lazy" data-initials="${esc(initials(c.name))}">`
    : `<span class="initials">${esc(initials(c.name))}</span>`;
}

// ---------- render ----------
function renderTop() {
  const s = state.series;
  const score = seriesScore(s);
  const fearlessLabel = { both: 'Fearless · both teams', own: 'Fearless · own picks', off: 'Standard draft' }[s.fearless];
  $('scoreboard').innerHTML = `
    <span class="team">${esc(teamName('A'))}</span>
    <span class="score">${score.A}</span><span class="dash">–</span><span class="score">${score.B}</span>
    <span class="team">${esc(teamName('B'))}</span>
    <span class="meta">Bo${s.bestOf} · ${fearlessLabel}</span>`;
}

function renderGameBar() {
  const s = state.series;
  const tabs = [];
  for (let i = 0; i < s.bestOf; i += 1) {
    const g = s.games[i];
    if (!g) { tabs.push(`<span class="gtab pending">Game ${i + 1}</span>`); continue; }
    const res = g.winner ? `<span class="res">${esc(teamName(g.winner))} won</span>` : '';
    tabs.push(`<button type="button" class="gtab" data-game="${i}" ${i === state.viewIndex ? 'aria-current="true"' : ''}>Game ${i + 1}${res}</button>`);
  }
  $('gamebar').innerHTML = tabs.join('');
}

function renderBanner() {
  const s = state.series;
  const gi = state.viewIndex;
  const game = s.games[gi];
  const el = $('banner');
  const last = lastGameIndex(s);
  const winnerOfSeries = seriesWinner(s);

  if (gi !== last) {
    el.className = 'banner';
    el.innerHTML = `<span class="who">Game ${gi + 1}</span><span class="what">Read-only view of an earlier game.</span><span class="spacer"></span><button class="btn" data-action="goto-current" type="button">Back to current game</button>`;
    return;
  }
  const step = nextStep(s, gi);
  if (step) {
    const sideName = step.side === 'blue' ? 'Blue side' : 'Red side';
    el.className = `banner ${step.side}`;
    el.innerHTML = `<span class="who">${esc(teamName(step.team))}</span><span class="what">${sideName} · ${step.type === 'ban' ? 'Ban' : 'Pick'} ${step.ordinal} of 5 · step ${step.index + 1}/${DRAFT_ORDER.length}</span>`;
    return;
  }
  el.className = 'banner done';
  if (winnerOfSeries) {
    el.innerHTML = `<span class="who">${esc(teamName(winnerOfSeries))} win the series</span><span class="what">${seriesScore(s).A}–${seriesScore(s).B}</span><span class="spacer"></span><button class="btn" data-action="undo" type="button">Undo result</button>`;
    return;
  }
  if (!game.winner) {
    el.innerHTML = `<span class="who">Draft complete</span><span class="what">Record the result to continue the series.</span><span class="spacer"></span>
      <span class="winpick"><button class="btn" data-win="A" type="button">${esc(teamName('A'))} won</button><button class="btn" data-win="B" type="button">${esc(teamName('B'))} won</button></span>`;
    return;
  }
  const more = canStartNextGame(s);
  el.innerHTML = `<span class="who">${esc(teamName(game.winner))} won game ${gi + 1}</span><span class="spacer"></span>
    <span class="winpick">${more ? `<button class="btn primary" data-next="swap" type="button">Start game ${gi + 2} · swap sides</button><button class="btn" data-next="keep" type="button">Same sides</button>` : ''}<button class="btn ghost" data-action="undo" type="button">Undo result</button></span>`;
}

function renderSides() {
  const s = state.series;
  const gi = state.viewIndex;
  const game = s.games[gi];
  const step = gi === lastGameIndex(s) ? nextStep(s, gi) : null;

  for (const side of ['blue', 'red']) {
    const team = teamOnSide(game, side);
    const slots = DRAFT_ORDER.filter((d) => d.side === side);
    const build = (type) => slots.filter((d) => d.type === type).map((d) => {
      const action = game.actions[d.index];
      const active = step && step.index === d.index;
      const classes = ['slot', type, side, action ? 'filled' : '', active ? 'active' : ''].filter(Boolean).join(' ');
      if (!action) return `<div class="${classes}" aria-label="${type} slot, empty"></div>`;
      if (!action.championId) return `<div class="${classes}"><span class="skipped">skipped</span></div>`;
      const c = champ(action.championId);
      return type === 'ban'
        ? `<div class="${classes}" title="${esc(c.name)}">${thumb(c.id)}</div>`
        : `<div class="${classes}">${thumb(c.id)}<span class="nm">${esc(c.name)}</span></div>`;
    }).join('');

    $(`side-${side}`).innerHTML = `
      <h3>${esc(teamName(team))}<small>${side === 'blue' ? 'Blue side' : 'Red side'}</small></h3>
      <div class="label">Bans</div><div class="bans">${build('ban')}</div>
      <div class="label">Picks</div><div class="picks">${build('pick')}</div>`;
  }
}

function renderRoles() {
  $('roles').innerHTML = ROLE_FILTERS.map((r) => `<button type="button" class="chip" data-role="${r}" aria-pressed="${state.role === r}">${r}</button>`).join('');
}

function renderGrid() {
  const s = state.series;
  const gi = state.viewIndex;
  const live = gi === lastGameIndex(s);
  const game = s.games[gi];
  const q = state.search.trim().toLowerCase();
  const locksA = lockedFor(s, gi, 'A');
  const locksB = lockedFor(s, gi, 'B');
  const actingStep = live ? nextStep(s) : null;
  const actingProfile = actingStep ? profileFor(actingStep.team) : null;

  const items = state.champs.filter((c) => (!q || c.name.toLowerCase().includes(q)) && (!state.role || c.roles.includes(state.role)));
  const grid = $('grid');
  const scrollTop = grid.scrollTop; // re-rendering must not throw the coach back to the top of the list
  if (items.length === 0) {
    grid.innerHTML = state.champsLoaded ? '<div class="empty">No champions match.</div>' : '<div class="empty">Loading champions…</div>';
    return;
  }

  grid.innerHTML = items.map((c) => {
    const used = game.actions.find((a) => a.championId === c.id);
    const lock = locksA.get(c.id) || locksB.get(c.id);
    const verdict = live ? checkAction(s, c.id) : { ok: false };
    let tag = '';
    if (used) tag = `<span class="tag gone">${used.type}</span>`;
    else if (lock) tag = `<span class="tag" title="Picked in game ${lock.game}">G${lock.game} lock</span>`;
    const media = c.icon ? `<img src="${esc(c.icon)}" alt="" loading="lazy" data-initials="${esc(initials(c.name))}">` : `<span class="ph">${esc(initials(c.name))}</span>`;
    const title = used ? `${c.name} · ${used.type === 'ban' ? 'banned' : 'picked'} this game` : lock ? `${c.name} · picked in game ${lock.game}` : c.name;
    const times = actingProfile && !used && !lock ? actingProfile.picks[c.id] : 0;
    const cnt = times ? `<span class="cnt" title="${esc(actingProfile.name)} picked this ${times} times in ${actingProfile.games} games">×${times}</span>` : '';
    return `<button type="button" class="champ" data-id="${esc(c.id)}" title="${esc(title)}" ${verdict.ok ? '' : 'disabled'}>${media}<span class="cn">${esc(c.name)}</span>${tag}${cnt}</button>`;
  }).join('');
  grid.scrollTop = scrollTop;
}

function renderActions() {
  const s = state.series;
  const live = state.viewIndex === lastGameIndex(s);
  const step = live ? nextStep(s) : null;
  $('btn-skip').disabled = !(step && step.type === 'ban');
  $('btn-undo').disabled = !(s.games.length > 1 || s.games[0].actions.length > 0);
  $('btn-reset').disabled = !live || s.games[lastGameIndex(s)].actions.length === 0;
}

function renderPool() {
  const s = state.series;
  const report = poolReport(s);
  const mini = (item) => `<span class="mini" title="${esc(champ(item.championId).name)} · game ${item.game}">${thumb(item.championId)}<b>G${item.game}</b></span>`;
  $('pool').innerHTML = ['A', 'B'].map((team) => `
    <div class="card"><h4>${esc(teamName(team))} · used this series</h4>
      <div class="label">Picks${s.fearless === 'off' ? '' : s.fearless === 'own' ? ' (locked for this team)' : ' (locked for both teams)'}</div>
      <div class="row">${report[team].picks.map(mini).join('') || '<span class="none">No picks yet.</span>'}</div>
      <div class="label">Bans</div>
      <div class="row">${report[team].bans.map(mini).join('') || '<span class="none">No bans yet.</span>'}</div>
    </div>`).join('');
}

// ---------- scouting ----------
function profileFor(team) {
  const id = state.scout.sel[team];
  return state.scout.profiles.find((p) => p.id === id) || null;
}

function saveScoutSelection() {
  try { localStorage.setItem(SCOUT_KEY, JSON.stringify(state.scout.sel)); } catch { /* ignore */ }
}

function renderScout() {
  const el = $('scout');
  const sc = state.scout;
  if (sc.profiles.length === 0) { el.hidden = true; return; }
  el.hidden = false;

  const s = state.series;
  const live = state.viewIndex === lastGameIndex(s);
  const step = live ? nextStep(s) : null;
  const badge = sc.source === 'demo'
    ? '<span class="badge demo">Demo data · randomly generated, not real matches</span>'
    : `<span class="badge local">Local GRID data · ${sc.profiles.length} teams · stays on this computer</span>`;

  const card = (team) => {
    const profile = profileFor(team);
    const options = ['<option value="">Choose a team profile…</option>']
      .concat(sc.profiles.map((p) => `<option value="${esc(p.id)}" ${profile && profile.id === p.id ? 'selected' : ''}>${esc(p.name)}</option>`)).join('');
    const head = `<div class="scout-head"><h4>${esc(teamName(team))}</h4><select data-scout-team="${team}" aria-label="Scouting profile for ${esc(teamName(team))}">${options}</select></div>`;
    const acting = step && step.team === team ? ' acting' : '';
    if (!profile) return `<div class="card${acting}">${head}<p class="none">Pick a profile to see which of this team's usual champions are still available.</p></div>`;

    const ins = teamInsights(profile, s, team);
    const pct = Math.round(ins.burnedShare * 100);
    const mini = (r, cls = '') => `<span class="mini ${cls}" title="${esc(champ(r.championId).name)} · picked in ${r.count} of ${profile.games} games${r.game ? ` · burned in game ${r.game}` : ''}">${thumb(r.championId)}<b>×${r.count}</b></span>`;
    const fearlessLine = s.fearless === 'off'
      ? 'Fearless is off: nothing is burned.'
      : `<b>${pct}%</b> of their usual picks are burned by Fearless`;

    return `<div class="card${acting}">${head}
      <div class="stat">${fearlessLine}</div>
      <div class="meter" role="img" aria-label="${pct} percent of usual picks burned"><span style="width:${pct}%"></span></div>
      <div class="label">Comfort picks still available (${ins.availableTotal})</div>
      <div class="row">${ins.available.map((r) => mini(r)).join('') || '<span class="none">None of their usual picks are available.</span>'}</div>
      <div class="label">Burned for this team (${ins.burnedTotal})</div>
      <div class="row">${ins.burned.map((r) => mini(r, 'burnt')).join('') || '<span class="none">Nothing burned yet.</span>'}</div>
      ${ins.topBansTotal ? `<div class="label">Usually bans (${ins.topBansTotal} different)</div>
      <div class="row">${ins.topBans.map((r) => `<span class="mini ${r.taken ? 'burnt' : ''}" title="${esc(champ(r.championId).name)} · banned in ${r.count} of ${profile.games} games${r.taken ? ' · already picked or banned this game' : ''}">${thumb(r.championId)}<b>×${r.count}</b></span>`).join('')}</div>` : ''}
      ${profile.games < 10 ? `<div class="warn">Small sample: only ${profile.games} games. Treat these counts with care.</div>` : `<div class="none" style="margin-top:8px">Based on ${profile.games} games.</div>`}
    </div>`;
  };

  el.innerHTML = `<div class="scout-note"><strong>Scout</strong>${badge}<span>Counts show how often a team picked a champion across the sample.</span></div>${card('A')}${card('B')}`;
}

function render() {
  renderTop();
  renderGameBar();
  renderBanner();
  renderSides();
  renderGrid();
  renderActions();
  renderScout();
  renderPool();
}

// ---------- events ----------
$('grid').addEventListener('click', (e) => {
  const btn = e.target.closest('button.champ');
  if (btn && !btn.disabled) apply((s) => act(s, btn.dataset.id));
});

$('gamebar').addEventListener('click', (e) => {
  const tab = e.target.closest('[data-game]');
  if (tab) { state.viewIndex = Number(tab.dataset.game); render(); }
});

$('banner').addEventListener('click', (e) => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.dataset.win) apply((s) => setWinner(s, t.dataset.win));
  else if (t.dataset.next) apply((s) => startNextGame(s, { swapSides: t.dataset.next === 'swap' }));
  else if (t.dataset.action === 'undo') apply(undo);
  else if (t.dataset.action === 'goto-current') { state.viewIndex = lastGameIndex(state.series); render(); }
});

$('roles').addEventListener('click', (e) => {
  const chip = e.target.closest('[data-role]');
  if (!chip) return;
  state.role = state.role === chip.dataset.role ? null : chip.dataset.role;
  renderRoles();
  renderGrid();
});

$('scout').addEventListener('change', (e) => {
  const select = e.target.closest('select[data-scout-team]');
  if (!select) return;
  state.scout.sel[select.dataset.scoutTeam] = select.value || null;
  saveScoutSelection();
  render();
});

$('search').addEventListener('input', (e) => { state.search = e.target.value; renderGrid(); });
$('btn-skip').addEventListener('click', () => apply((s) => act(s, null)));
$('btn-undo').addEventListener('click', () => apply(undo));
$('btn-reset').addEventListener('click', () => { if (confirm('Clear every pick and ban in this game?')) apply(resetGame); });

$('btn-new').addEventListener('click', () => {
  if (!confirm('Start a new series? The current one will be cleared (copy the share link first if you want to keep it).')) return;
  history.replaceState(null, '', location.pathname);
  apply(() => createSeries());
});

$('btn-share').addEventListener('click', async () => {
  const url = `${location.origin}${location.pathname}#s=${encodeSeries(state.series)}`;
  try { await navigator.clipboard.writeText(url); toast('Share link copied'); } catch { prompt('Copy this link:', url); }
});

const dlg = $('dlg-settings');
$('btn-settings').addEventListener('click', () => {
  const f = $('form-settings');
  f.teamA.value = state.series.teams.A.name;
  f.teamB.value = state.series.teams.B.name;
  f.bestOf.value = String(state.series.bestOf);
  f.fearless.value = state.series.fearless;
  dlg.showModal();
});
$('form-settings').addEventListener('submit', (e) => {
  if (e.submitter?.value !== 'save') return;
  const f = e.target;
  apply((s) => updateSettings(s, { teamA: f.teamA.value.trim(), teamB: f.teamB.value.trim(), bestOf: Number(f.bestOf.value), fearless: f.fearless.value }), { jump: false });
});

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !(e.target instanceof HTMLInputElement)) {
    e.preventDefault();
    apply(undo);
  }
});

// Broken champion icons fall back to initials instead of a broken-image glyph.
document.addEventListener('error', (e) => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement) || !img.dataset.initials) return;
  const span = document.createElement('span');
  span.className = img.closest('.champ') ? 'ph' : 'initials';
  span.textContent = img.dataset.initials;
  img.replaceWith(span);
}, true);

window.addEventListener('hashchange', () => {
  if (!location.hash.startsWith('#s=')) return;
  try { state.series = decodeSeries(location.hash.slice(3)); state.viewIndex = lastGameIndex(state.series); save(); render(); }
  catch (err) { toast(err.message); }
});

// ---------- boot ----------
async function boot() {
  const { series, fromLink } = restore();
  state.series = series;
  state.viewIndex = lastGameIndex(series);
  renderRoles();
  render();
  if (fromLink) toast('Loaded series from share link');

  const data = await loadChampions();
  state.champs = data.list;
  state.byId = new Map(data.list.map((c) => [c.id, c]));
  state.source = data.source;
  state.champsLoaded = true;
  renderGrid();
  if (data.source === 'fallback') toast('Offline: using the built-in champion list (no icons)');

  const scout = await loadScout({ champions: data.list });
  state.scout.source = scout.source;
  state.scout.profiles = scout.teams;
  let remembered = {};
  try { remembered = JSON.parse(localStorage.getItem(SCOUT_KEY) || '{}'); } catch { /* ignore */ }
  const known = new Set(scout.teams.map((t) => t.id));
  state.scout.sel = {
    A: known.has(remembered.A) ? remembered.A : scout.teams[0]?.id ?? null,
    B: known.has(remembered.B) ? remembered.B : scout.teams[1]?.id ?? null,
  };
  if (scout.source === 'grid-local') toast(scout.unmatched ? `Scout: local data loaded (${scout.unmatched} picks had unrecognised champion names)` : 'Scout: using local GRID data');
  render();
}

boot();
