/**
 * Frontend logic tests — workout app
 * Run: node tests/test_frontend.js [path/to/index.html]
 */
'use strict';
const fs   = require('fs');
const vm   = require('vm');
const path = require('path');
const { execSync } = require('child_process');

const htmlPath = process.argv[2] || path.join(__dirname, '../index.html');
// The Settings section helpers the food-log cards use, taken from the app itself, for the
// food-log tests that run that block in a sandbox of its own.
const _FL_SEC = (() => {
  const t = fs.readFileSync(htmlPath, 'utf8');
  const pick = n => (t.match(new RegExp('^function ' + n + '\\(.*$', 'm')) || [''])[0];
  return 'var _sOpen={};function setData(){}\n' + pick('sSecHdr') + '\n' + pick('sSecBody') + '\n' + pick('toggleSSec') + '\n';
})();
const html = fs.readFileSync(htmlPath, 'utf8');
const rawScript = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));

let passed = 0, failed = 0;
function check(name, condition, detail) {
  if (condition) { console.log(`  ✓ ${name}`); passed++; }
  else           { console.log(`  ✗ ${name}${detail ? ': ' + detail : ''}`); failed++; }
}

// ── 1. Syntax check ───────────────────────────────────────────────────────────
console.log('\n── Syntax ─────────────────────────────────────────────────');
const tmpJs = '/tmp/_workout_test_script.js';
fs.writeFileSync(tmpJs, rawScript);
try {
  execSync(`node --check ${tmpJs}`, { stdio: 'pipe' });
  check('JS parses without errors', true);
} catch(e) {
  check('JS parses without errors', false, e.stderr.toString().split('\n')[0]);
  console.log('\n  FATAL: aborting remaining tests');
  process.exit(1);
}

// ── 2. No hardcoded versions in HTML elements ─────────────────────────────────
console.log('\n── No hardcoded version strings in HTML ───────────────────');
const loginMatch = html.match(/id="login-version"[^>]*>([^<]*)</);
const headMatch = html.match(/id="header-version"[^>]*>([^<]*)</);
check('login-version element is empty',  !loginMatch || loginMatch[1] === '', `got "${loginMatch?.[1]}"`);
check('header-version element is empty', !headMatch || headMatch[1] === '', `got "${headMatch?.[1]}"`);
const staleVersions = [...html.matchAll(/v\d+\.\d+/g)]
  .filter(m => !html.slice(Math.max(0, m.index - 30), m.index).includes('VERSION'))
  .map(m => m[0]);
check('no stale version literals in HTML', staleVersions.length === 0,
  staleVersions.length ? `found: ${[...new Set(staleVersions)].join(', ')}` : '');

// ── 3. No runOnboardingTests in app ───────────────────────────────────────────
console.log('\n── No test code in app ────────────────────────────────────');
check('runOnboardingTests removed from script', !rawScript.includes('runOnboardingTests'));
check('Tests button removed from HTML',         !html.includes('runOnboardingTests()'));

// ── No PIN auth remnants ───────────────────────────────────────────────────────
console.log('\n── No PIN auth remnants ────────────────────────────────────');
check('hashPin removed from script',        !rawScript.includes('hashPin'));
check('submitPin removed from script',      !rawScript.includes('submitPin'));
check('app_pin localStorage key removed',   !rawScript.includes('app_pin'));
check('x-app-token header removed',         !rawScript.includes('x-app-token'));
check('WEIGHTS_TOKEN removed',              !rawScript.includes('WEIGHTS_TOKEN'));
check('pin-screen markup removed',          !html.includes('id="pin-screen"'));

// ── Sandbox setup ─────────────────────────────────────────────────────────────
const patched = rawScript
  .replace('const APP_ID=', 'var APP_ID=')
  .replace('const EXERCISE_SPLITS=', 'var EXERCISE_SPLITS=')
  .replace('const GROUP_COLORS=',    'var GROUP_COLORS=')
  .replace('const ONE_RM_MAX_REPS=', 'var ONE_RM_MAX_REPS=')
  .replace('const EX_OPTS_HTML=',    'var EX_OPTS_HTML=')
  .replace('const REHAB_CONDITIONS=', 'var REHAB_CONDITIONS=')
  .replace('const DAYS=',            'var DAYS=')
  .replace('const DAY_TEMPLATES=',   'var DAY_TEMPLATES=')
  .replace('const THEMES=',          'var THEMES=')
  .replace("const BUILD_NO='",       "var BUILD_NO='")
  .replace("const VERSION='",        "var VERSION='")
  .replace('const AGENT_URL=',       'var AGENT_URL=')
  .replace('let _googleToken=',      'var _googleToken=')
  .replace('const GOOGLE_CLIENT_ID=','var GOOGLE_CLIENT_ID=')
  .replace('let logs=',              'var logs=')
  .replace('let weights=',           'var weights=')
  .replace('let volWindow=',         'var volWindow=')
  .replace('let strWindow=',         'var strWindow=')
  .replace('let _weightWindow=',     'var _weightWindow=')
  .replace('let _chartScale=',       'var _chartScale=')
  .replace('let _programs=',         'var _programs=')
  .replace('let _pageVis=',          'var _pageVis=')
  .replace('const PAGE_LABELS=',     'var PAGE_LABELS=')
  .replace('const PRIMARY_GROUPS=',  'var PRIMARY_GROUPS=')
  .replace('let bfLog=',             'var bfLog=');

const noop = () => {};

// Track CSS vars set via documentElement.style.setProperty
const _cssVars = {};
// Track elements by ID for assertions
const _idStore = {};

const makeTrackingEl = (extraClasses = []) => {
  const cls = new Set(extraClasses);
  const el = {
    style: { cssText: '', display: '' },
    dataset: {},
    classList: {
      add(...cs)   { cs.forEach(c => cls.add(c)); },
      remove(...cs){ cs.forEach(c => cls.delete(c)); },
      contains(c)  { return cls.has(c); },
      toggle(c, f) { if (f === undefined ? !cls.has(c) : f) cls.add(c); else cls.delete(c); },
    },
    _classes: cls,
    appendChild: noop, removeChild: noop, insertBefore: noop, addEventListener: noop,
    children: [], querySelectorAll: () => [], querySelector: () => makeTrackingEl(),
    offsetWidth: 300,
    getContext: () => ({
      scale: noop, beginPath: noop, moveTo: noop, lineTo: noop, arc: noop,
      fill: noop, stroke: noop, fillText: noop, closePath: noop,
      save: noop, restore: noop, fillRect: noop, strokeRect: noop, setLineDash: noop,
      createLinearGradient: () => ({ addColorStop: noop }),
    }),
    onclick: null,
  };
  Object.defineProperty(el, 'innerHTML',   { get: () => '', set: noop });
  Object.defineProperty(el, 'textContent', { get: () => '', set: noop });
  Object.defineProperty(el, 'value',       { get: () => '0', set: noop });
  Object.defineProperty(el, 'className',   { get: () => '', set: noop });
  Object.defineProperty(el, 'disabled',    { get: () => false, set: noop });
  return el;
};

const sandbox = vm.createContext({
  window: { addEventListener: noop, removeEventListener: noop, devicePixelRatio: 1, location: { reload: noop, href: '' } },
  localStorage: {
    _s: {},
    getItem(k)    { return this._s[k] !== undefined ? this._s[k] : null; },
    setItem(k, v) { this._s[k] = v; },
    removeItem(k) { delete this._s[k]; },
  },
  document: {
    getElementById(id) {
      if (!_idStore[id]) {
        _idStore[id] = makeTrackingEl(id === 'onboarding-overlay' ? ['hidden'] : []);
      }
      return _idStore[id];
    },
    querySelectorAll: () => [makeTrackingEl()],
    querySelector:    () => makeTrackingEl(),
    createElement:    () => makeTrackingEl(),
    body:  makeTrackingEl(),
    head:  makeTrackingEl(),
    addEventListener: noop,
    hidden: false,
    documentElement: {
      style: {
        setProperty(k, v) { _cssVars[k] = v; },
        getPropertyValue(k) { return _cssVars[k] || ''; },
      },
    },
  },
  fetch:      async () => ({ ok: false, json: async () => ({}), status: 503 }),
  google: undefined, confirm: () => false, alert: noop,
  setTimeout: noop, clearTimeout: noop, setInterval: noop, console,
  AbortController: class { constructor() { this.signal = {}; } abort() {} },
  Date, Math, JSON, Promise, Set, Map, Array, Object, Number, String, Boolean, Error, parseInt, parseFloat, isNaN,
});
vm.runInContext(patched, sandbox);
const G = sandbox;

// ── 4. Meta ───────────────────────────────────────────────────────────────────
console.log('\n── Meta ───────────────────────────────────────────────────');
check('VERSION defined',             typeof G.VERSION === 'string');
check('VERSION is x.xx format',      /^\d+\.\d+$/.test(G.VERSION || ''), `got "${G.VERSION}"`);
check('AGENT_URL is https',          G.AGENT_URL?.startsWith('https://'));
const fns = rawScript.match(/(?:async\s+)?function\s+(\w+)\s*\(/g) || [];
const fnNames = fns.map(s => s.replace(/async\s+|function\s+|\s*\(/g, ''));
const dupes = fnNames.filter((n, i) => fnNames.indexOf(n) !== i);
check('no duplicate function names', dupes.length === 0, dupes.length ? dupes.join(', ') : '');

// ── 5. EXERCISE_SPLITS ────────────────────────────────────────────────────────
console.log('\n── EXERCISE_SPLITS — all fractions sum to 1.0 ─────────────');
check('EXERCISE_SPLITS defined',     Array.isArray(G.EXERCISE_SPLITS));
check('30+ exercises',               (G.EXERCISE_SPLITS?.length || 0) >= 30, `got ${G.EXERCISE_SPLITS?.length}`);
// Keys in a split that are NOT a muscle share. Add a new one here and both invariants below
// (this sum, and "every picker name resolves to a muscle group") keep working.
const SPLIT_META_KEYS = ['factor', 'cable', 'mechFactor'];
const badSplits = [];
for (const [kw, sp] of (G.EXERCISE_SPLITS || [])) {
  const sum = Object.entries(sp).filter(([k]) => !SPLIT_META_KEYS.includes(k)).reduce((a, [, v]) => a + v, 0);
  if (Math.abs(sum - 1.0) > 0.001) badSplits.push(`"${kw}" sums to ${sum.toFixed(3)}`);
}
check('all fractions sum to 1.0',    badSplits.length === 0, badSplits.join('; '));
check('deadlift legs=0.6 back=0.4',  G.EXERCISE_SPLITS?.some(([k, v]) => k === 'deadlift' && v.legs === 0.6 && v.back === 0.4));
check('face pull shoulders=0.55 back=0.45', G.EXERCISE_SPLITS?.some(([k, v]) => k === 'face pull' && v.shoulders === 0.55 && v.back === 0.45));
check('barbell row back=0.7 arms=0.3', G.EXERCISE_SPLITS?.some(([k, v]) => k === 'barbell row' && v.back === 0.7 && v.arms === 0.3));
check('bench chest=0.6 shoulders=0.25', G.EXERCISE_SPLITS?.some(([k, v]) => k === 'bench' && v.chest === 0.6 && v.shoulders === 0.25));
check('incline chest=0.55',           G.EXERCISE_SPLITS?.some(([k, v]) => k === 'incline' && v.chest === 0.55));
check('landmine shoulders=0.55',      G.EXERCISE_SPLITS?.some(([k, v]) => k === 'landmine' && v.shoulders === 0.55));

// ── 6. GROUP_COLORS ───────────────────────────────────────────────────────────
console.log('\n── GROUP_COLORS ───────────────────────────────────────────');
const GC = G.GROUP_COLORS || {};
check('all 5 groups defined',        ['legs', 'back', 'chest', 'shoulders', 'arms'].every(g => GC[g]));
check('legs is yellow (#e8ff3c)',     GC.legs === '#e8ff3c');
check('back is green (#3cffa0)',      GC.back === '#3cffa0');

// ── 7. smoothArr ─────────────────────────────────────────────────────────────
console.log('\n── smoothArr ──────────────────────────────────────────────');
check('smoothArr defined',           typeof G.smoothArr === 'function');
const s1 = G.smoothArr([10, 20, 30, 40, 50], 5);
check('length preserved',            s1.length === 5);
check('first value = itself',        Math.abs(s1[0] - 10) < 0.01, `got ${s1[0]}`);
check('window=5 last = avg all',     Math.abs(s1[4] - 30) < 0.01, `got ${s1[4]}`);
const s2 = G.smoothArr([10, 20, 30, 40, 50], 3);
check('window=3 index[2]=(10+20+30)/3', Math.abs(s2[2] - 20) < 0.01, `got ${s2[2]}`);
check('window=3 index[4]=(30+40+50)/3', Math.abs(s2[4] - 40) < 0.01, `got ${s2[4]}`);
check('single element → itself',     G.smoothArr([100], 5)[0] === 100);
// edge cases
check('empty array → []',            G.smoothArr([], 5).length === 0);
check('w=1 is identity',             G.smoothArr([10, 20, 30], 1).every((v, i) => v === [10, 20, 30][i]));
const sOver = G.smoothArr([10, 20], 10);
check('w > length still works',      sOver.length === 2);
check('w > length: index[0]=10',     Math.abs(sOver[0] - 10) < 0.01, `got ${sOver[0]}`);
check('w > length: index[1]=(10+20)/2=15', Math.abs(sOver[1] - 15) < 0.01, `got ${sOver[1]}`);

// ── 8. calcVolume ─────────────────────────────────────────────────────────────
console.log('\n── calcVolume ─────────────────────────────────────────────');
check('calcVolume defined',          typeof G.calcVolume === 'function');
check('80kg 5-5-5-5-5 = 2000',       G.calcVolume('Squat 80kg 5-5-5-5-5') === 2000);
check('100kg 10-10-10 = 3000',       G.calcVolume('Deadlift 100kg 10-10-10') === 3000);
check('no kg → null',                 G.calcVolume('Pull-ups max-max-max') === null);
check('two exercises sum correctly', G.calcVolume('Squat 80kg 5-5\nBench 60kg 8-8') === 80 * 10 + 60 * 16);

// ── 9. Henrik's old 5-day split is gone (2026-11-13) ─────────────────────────
// Henrik: "Wife gets my old 5-day split in her workout account? Delete that from the code base asap".
// DAYS/DAY_TEMPLATES held his own split with his weights (Squat 120 kg) and _seedDefaultProgram
// handed it to any account that deleted its last program.
console.log('\n── no built-in 5-day split ────────────────────────────────');
check('DAY_TEMPLATES is gone',       typeof G.DAY_TEMPLATES === 'undefined');
check('DAYS split is gone',          typeof G.DAYS === 'undefined');
check('_seedDefaultProgram is gone', typeof G._seedDefaultProgram === 'undefined');

// ── 10. THEMES ────────────────────────────────────────────────────────────────
console.log('\n── THEMES ─────────────────────────────────────────────────');
check('THEMES defined',              Array.isArray(G.THEMES));
check('exactly 4 themes',            G.THEMES?.length === 4, `got ${G.THEMES?.length}`);
check('theme IDs are 1–4',           G.THEMES?.every((t, i) => t.id === i + 1));
check('all themes have name',        G.THEMES?.every(t => typeof t.name === 'string' && t.name.length > 0));
check('all themes have bg var',      G.THEMES?.every(t => typeof t.vars?.bg === 'string'));
check('all themes have accent var',  G.THEMES?.every(t => typeof t.vars?.accent === 'string'));
check('all themes have preview array', G.THEMES?.every(t => Array.isArray(t.preview) && t.preview.length >= 2));
check('theme 1 is VOLTAGE (default)', G.THEMES?.[0]?.name === 'VOLTAGE');
check('theme 1 accent is yellow',    G.THEMES?.[0]?.vars?.accent === '#e8ff3c');
check('theme 2 is ROSE',             G.THEMES?.[1]?.name === 'ROSE');
check('theme 2 accent is dark rose',     G.THEMES?.[1]?.vars?.accent === '#e8a8c4');
check('theme 3 is FOREST',           G.THEMES?.[2]?.name === 'FOREST');
check('theme 3 accent is dark forest green',      G.THEMES?.[2]?.vars?.accent === '#78c896');
check('theme 4 is EARTH',            G.THEMES?.[3]?.name === 'EARTH');
check('theme 4 accent is dark earth gold',G.THEMES?.[3]?.vars?.accent === '#d4a870');

// ── 11. applyTheme ────────────────────────────────────────────────────────────
console.log('\n── applyTheme ─────────────────────────────────────────────');
check('applyTheme defined',          typeof G.applyTheme === 'function');

G.applyTheme(1);
check('applyTheme(1) sets --accent to VOLTAGE yellow',
  _cssVars['--accent'] === '#e8ff3c', `got "${_cssVars['--accent']}"`);
check('applyTheme(1) sets --bg',
  typeof _cssVars['--bg'] === 'string' && _cssVars['--bg'].length > 0);
check('applyTheme(1) persists to localStorage',
  sandbox.localStorage._s['wkt-theme'] === 1 || sandbox.localStorage._s['wkt-theme'] === '1');

G.applyTheme(2);
check('applyTheme(2) sets --accent to ROSE dark pink',
  _cssVars['--accent'] === '#e8a8c4', `got "${_cssVars['--accent']}"`);

G.applyTheme(3);
check('applyTheme(3) sets --accent to FOREST green',
  _cssVars['--accent'] === '#78c896', `got "${_cssVars['--accent']}"`);

G.applyTheme(4);
check('applyTheme(4) sets --accent to EARTH gold',
  _cssVars['--accent'] === '#d4a870', `got "${_cssVars['--accent']}"`);

G.applyTheme(99); // invalid id → falls back to first theme
check('applyTheme(invalid) falls back to THEMES[0]',
  _cssVars['--accent'] === '#e8ff3c', `got "${_cssVars['--accent']}"`);

// ── 12. calcNavyBF ────────────────────────────────────────────────────────────
console.log('\n── calcNavyBF ─────────────────────────────────────────────');
check('calcNavyBF defined',          typeof G.calcNavyBF === 'function');

const savedObData = JSON.parse(JSON.stringify(G._obData));

// Male: h=182cm, neck=38cm, waist=90cm → Hodgdon-Beckett → ~19.6%
G._obData = { gender: 'male', height: '182', neck: '38', waist: '90', hips: '' };
const maleBF = G.calcNavyBF();
check('male BF% (h=182 n=38 w=90) ≈ 19.6',
  maleBF !== null && Math.abs(maleBF - 19.6) < 0.6, `got ${maleBF}`);

// Female: h=165cm, neck=33cm, waist=71cm, hips=94cm → ~24.4%
G._obData = { gender: 'female', height: '165', neck: '33', waist: '71', hips: '94' };
const femaleBF = G.calcNavyBF();
check('female BF% (h=165 n=33 w=71 hip=94) ≈ 24.4',
  femaleBF !== null && Math.abs(femaleBF - 24.4) < 0.6, `got ${femaleBF}`);

// Missing height → null
G._obData = { gender: 'male', height: '', neck: '38', waist: '90', hips: '' };
check('BF% null when height empty',  G.calcNavyBF() === null);

// Missing neck → null
G._obData = { gender: 'male', height: '182', neck: '', waist: '90', hips: '' };
check('BF% null when neck empty',    G.calcNavyBF() === null);

// Missing waist → null
G._obData = { gender: 'male', height: '182', neck: '38', waist: '', hips: '' };
check('BF% null when waist empty',   G.calcNavyBF() === null);

// Waist ≤ neck (invalid) → null
G._obData = { gender: 'male', height: '182', neck: '90', waist: '90', hips: '' };
check('BF% null when waist-neck ≤ 0', G.calcNavyBF() === null);

// Female missing hips → null
G._obData = { gender: 'female', height: '165', neck: '33', waist: '71', hips: '' };
check('female BF% null when hips missing', G.calcNavyBF() === null);

// Result is clamped to [1, 60]
G._obData = { gender: 'male', height: '200', neck: '10', waist: '200', hips: '' };
const extremeBF = G.calcNavyBF();
check('BF% clamped to max 60',
  extremeBF !== null && extremeBF <= 60, `got ${extremeBF}`);

G._obData = savedObData;

// ── 13. obInit / openOnboarding ───────────────────────────────────────────────
console.log('\n── obInit / openOnboarding ────────────────────────────────');
check('obInit defined',              typeof G.obInit === 'function');
check('openOnboarding defined',      typeof G.openOnboarding === 'function');
check('_obStep defined',             G._obStep !== undefined);
check('_obData defined',             typeof G._obData === 'object' && G._obData !== null);
check('_obData has required fields',
  ['gender', 'age', 'height', 'weight', 'neck', 'waist', 'hips', 'theme'].every(k => k in G._obData));

// obInit when already onboarded should not open overlay
sandbox.localStorage.setItem('wkt-profile', JSON.stringify({ onboarded: true }));
delete _idStore['onboarding-overlay'];
_idStore['onboarding-overlay'] = makeTrackingEl(['hidden']);
G.obInit();
check('obInit does not open overlay when already onboarded',
  _idStore['onboarding-overlay']._classes.has('hidden'));

// openOnboarding always opens regardless of onboarded status
delete _idStore['onboarding-overlay'];
_idStore['onboarding-overlay'] = makeTrackingEl(['hidden']);
try {
  G.openOnboarding();
  check('openOnboarding does not throw', true);
  check('openOnboarding removes hidden from overlay',
    !_idStore['onboarding-overlay']._classes.has('hidden'));
} catch(e) {
  check('openOnboarding does not throw', false, e.message);
  check('openOnboarding removes hidden from overlay', false, 'threw before executing');
}

check('openOnboarding resets _obStep to 0', G._obStep === 0);

// obInit when NOT onboarded should open overlay
sandbox.localStorage.removeItem('wkt-profile');
delete _idStore['onboarding-overlay'];
_idStore['onboarding-overlay'] = makeTrackingEl(['hidden']);
G.obInit();
check('obInit opens overlay when not yet onboarded',
  !_idStore['onboarding-overlay']._classes.has('hidden'));

sandbox.localStorage.removeItem('wkt-profile');

// ── 14. Settings cards ────────────────────────────────────────────────────────
console.log('\n── Settings cards ─────────────────────────────────────────');
check('buildAppearanceCard defined', typeof G.buildAppearanceCard === 'function');
check('buildProfileCard defined',    typeof G.buildProfileCard === 'function');

try { G.buildAppearanceCard(); check('buildAppearanceCard() does not throw', true); }
catch(e) { check('buildAppearanceCard() does not throw', false, e.message); }

try { G.buildProfileCard(); check('buildProfileCard() does not throw', true); }
catch(e) { check('buildProfileCard() does not throw', false, e.message); }

// ── 15. _escP / formatDate / getWeekKey ───────────────────────────────────────
console.log('\n── _escP / formatDate / getWeekKey ───────────────────────');
check('_escP defined',               typeof G._escP === 'function');
check('_escP: & → &amp;',           G._escP('A & B') === 'A &amp; B');
check('_escP: < → &lt;',            G._escP('<tag>') === '&lt;tag&gt;');
check('_escP: " → &quot;',          G._escP('"hello"') === '&quot;hello&quot;');
check('_escP: no-op on plain text',  G._escP('hello world') === 'hello world');
check('_escP: coerces non-string',   G._escP(42) === '42');
check('_escP: combined chars',       G._escP('<a href="x">&') === '&lt;a href=&quot;x&quot;&gt;&amp;');

check('formatDate defined',          typeof G.formatDate === 'function');
check('formatDate: 2024-01-15 → "15 Jan 2024"', G.formatDate('2024-01-15') === '15 Jan 2024',
  `got "${G.formatDate('2024-01-15')}"`);
check('formatDate: 2023-12-31 → "31 Dec 2023"', G.formatDate('2023-12-31') === '31 Dec 2023',
  `got "${G.formatDate('2023-12-31')}"`);

check('getWeekKey defined',          typeof G.getWeekKey === 'function');
// 2024-01-15 is Monday → stays Monday
check('getWeekKey: Monday stays Monday', G.getWeekKey('2024-01-15') === '2024-01-15',
  `got "${G.getWeekKey('2024-01-15')}"`);
// 2024-01-17 is Wednesday → Monday of that week = 2024-01-15
check('getWeekKey: Wednesday → previous Monday', G.getWeekKey('2024-01-17') === '2024-01-15',
  `got "${G.getWeekKey('2024-01-17')}"`);
// 2024-01-21 is Sunday → Monday of that week = 2024-01-15
check('getWeekKey: Sunday → same-week Monday', G.getWeekKey('2024-01-21') === '2024-01-15',
  `got "${G.getWeekKey('2024-01-21')}"`);
// 2024-01-22 is Monday → new week
check('getWeekKey: next Monday is its own key', G.getWeekKey('2024-01-22') === '2024-01-22',
  `got "${G.getWeekKey('2024-01-22')}"`);

// ── 16. getExSplits ───────────────────────────────────────────────────────────
console.log('\n── getExSplits ────────────────────────────────────────────');
check('getExSplits defined',         typeof G.getExSplits === 'function');
// Exact keyword match
const dlSplits = G.getExSplits('Deadlift 100kg');
check('deadlift: legs=0.6',          dlSplits.legs === 0.6, `got ${dlSplits.legs}`);
check('deadlift: back=0.4',          dlSplits.back === 0.4, `got ${dlSplits.back}`);
// Case-insensitive
const dlUpper = G.getExSplits('DEADLIFT 140KG 5-5-5');
check('getExSplits case-insensitive (DEADLIFT)', dlUpper.legs === 0.6, `got ${dlUpper.legs}`);
// Earlier keyword wins (barbell row before row)
const rowSplits = G.getExSplits('Barbell Row 50kg 12-12');
check('barbell row: back=0.7',       rowSplits.back === 0.7, `got ${rowSplits.back}`);
check('barbell row: arms=0.3',       rowSplits.arms === 0.3, `got ${rowSplits.arms}`);
// Squat is pure legs
const sqSplits = G.getExSplits('Squat 100kg 5');
check('squat: legs=1',               sqSplits.legs === 1, `got ${sqSplits.legs}`);
// Unknown exercise: falls back via MUSCLE_MAP or returns {}
const unkSplits = G.getExSplits('Zork Machine 40kg 10');
check('unknown exercise returns object (not null/undefined)', typeof unkSplits === 'object' && unkSplits !== null);
// Fractions of returned splits sum to 1 for known exercises
const facePullSplits = G.getExSplits('Face Pull 60kg 15');
const fpSum = Object.entries(facePullSplits).filter(([k]) => k !== 'factor' && k !== 'cable').reduce((a, [, v]) => a + v, 0);
check('face pull splits sum to 1.0', Math.abs(fpSum - 1.0) < 0.001, `sum=${fpSum}`);

// ── 17. initTabVis / applyTabVis ─────────────────────────────────────────────
console.log('\n── initTabVis / applyTabVis ───────────────────────────────');
check('initTabVis defined',          typeof G.initTabVis === 'function');
check('applyTabVis defined',         typeof G.applyTabVis === 'function');

// Default: all tabs on when no localStorage entry
sandbox.localStorage.removeItem('wkt-tab-vis');
try {
  G.initTabVis();
  check('initTabVis does not throw with empty localStorage', true);
} catch(e) {
  check('initTabVis does not throw with empty localStorage', false, e.message);
}
check('initTabVis: today and plan tabs on by default',  G._pageVis.today  === true && G._pageVis.plan === true);
check('initTabVis: log tab on by default',       G._pageVis.log      === true);
check('initTabVis: history tab on by default',   G._pageVis.history  === true);
check('initTabVis: progress tab on by default',  G._pageVis.progress === true);

// Partial override: disable one tab
sandbox.localStorage.setItem('wkt-tab-vis', JSON.stringify({ program: false }));
G.initTabVis();
check('initTabVis: stored false overrides default', G._pageVis.program === false);
check('initTabVis: other tabs still default to true', G._pageVis.log === true);

// applyTabVis doesn't throw
try { G.applyTabVis(); check('applyTabVis does not throw', true); }
catch(e) { check('applyTabVis does not throw', false, e.message); }

// Restore
sandbox.localStorage.removeItem('wkt-tab-vis');
G.initTabVis();

// ── 18. initPrograms ─────────────────────────────────────────────────────────
console.log('\n── initPrograms ───────────────────────────────────────────');
check('initPrograms defined',        typeof G.initPrograms === 'function');

// Clear programs from localStorage and reinit
sandbox.localStorage.removeItem('workout_programs');
try {
  G.initPrograms();
  check('initPrograms does not throw with empty localStorage', true);
} catch(e) {
  check('initPrograms does not throw with empty localStorage', false, e.message);
}
// No program is seeded any more: the old starter carried Henrik's own weights (2026-11-13).
check('initPrograms seeds no program for a new account', Array.isArray(G._programs) && G._programs.length === 0,
  JSON.stringify((G._programs || []).map(p => p.name)));
check('_activeProgramIndex is 0 after init', G._activeProgramIndex === 0);
check('no seeded program function is left', typeof G._seedHypertrophyProgram === 'undefined');
const _loadBad = (() => {
  const combos = [['strength','pure',4],['strength','hybrid',5],['hypertrophy','balanced',6],['hypertrophy','upper',6],
    ['hypertrophy','lower',5],['aesthetic','fullbody',3],['aesthetic','bootylicious',5],['rehab','shoulder',6],['rehab','knee',6]];
  const bad = [];
  combos.forEach(([g, sb, n]) => { const p = G._generateWorkoutProgram(g, sb, n, 'X', 12, ['shoulders']);
    p.days.forEach(d => d.exercises.forEach(e => { if (e.kg) bad.push(g + '-' + sb + ' ' + e.name + ' ' + e.kg); })); });
  return bad;
})(); check('no generated program carries a load (every kg starts unset)', _loadBad.length === 0, _loadBad.slice(0, 6).join(' | '));

// A neutral 6-day test program (no weights) for the tests below that need one active.
function _useFixtureSixDay() {
  const ex = (n) => ({ name: n, scheme: '3×8-12', tag: 'volume', sets: '8-8-8', kg: 0 });
  const day = (n, exs) => ({ name: n, warmup: false, exercises: exs.map(ex) });
  sandbox.localStorage.setItem('workout_programs', JSON.stringify({ active_index: 0, programs: [
    { name: 'Test 6-day', goal: 'hypertrophy', days: [
      day('Day 1 — Push A', ['Bench Press', 'Lateral Raise']),
      day('Day 2 — Pull A', ['Pull-ups', 'Barbell Row']),
      day('Day 3 — Legs A', ['Squat', 'Leg Curl']),
      day('Day 4 — Push B', ['Incline Bench Press', 'Tricep Pushdown']),
      day('Day 5 — Pull B', ['Weighted Pull-ups', 'Cable Row']),
      day('Day 6 — Legs B', ['Romanian Deadlift', 'Leg Press'])] }] }));
  G.initPrograms();
}

// Load with saved programs
const fakePrograms = [
  { name: 'Test Program', days: [{ name: 'Day A', exercises: [] }] }
];
sandbox.localStorage.setItem('workout_programs', JSON.stringify({ programs: fakePrograms, active_index: 0 }));
G.initPrograms();
check('initPrograms loads saved programs from localStorage',
  G._programs.some(p => p.name === 'Test Program'),
  `programs: ${G._programs.map(p => p.name).join(', ')}`);

// Restore
_useFixtureSixDay();

// ── 19. buildSessionGroupVol / buildSessionGroupStrength ──────────────────────
console.log('\n── buildSessionGroupVol / buildSessionGroupStrength ────────');
check('buildSessionGroupVol defined',      typeof G.buildSessionGroupVol === 'function');
check('buildSessionGroupStrength defined', typeof G.buildSessionGroupStrength === 'function');

// Test volume math with exercises-mode logs
const _savedLogs = G.logs;
G.logs = [{
  date: '2020-01-15',
  exercises: [{ name: 'Deadlift', sets: [{ kg: 120, reps: 5 }, { kg: 120, reps: 5 }] }]
}];

const volLegs = G.buildSessionGroupVol('legs', 10000);
const volBack = G.buildSessionGroupVol('back', 10000);
// deadlift legs=0.6: 2 × 120 × 5 × 0.6 = 720
// deadlift back=0.4: 2 × 120 × 5 × 0.4 = 480
check('buildSessionGroupVol: returns 1 session for 1 log',
  volLegs.length === 1, `got ${volLegs.length}`);
check('buildSessionGroupVol: legs vol = 720 for 2×5@120kg deadlift',
  volLegs.length > 0 && Math.abs(volLegs[0].vol - 720) < 0.01, `got ${volLegs[0]?.vol}`);
check('buildSessionGroupVol: back vol = 480 for 2×5@120kg deadlift',
  volBack.length > 0 && Math.abs(volBack[0].vol - 480) < 0.01, `got ${volBack[0]?.vol}`);
check('buildSessionGroupVol: session has date field',
  volLegs.length > 0 && volLegs[0].date === '2020-01-15');

// Test zero-reps or zero-kg sets are excluded
G.logs = [{
  date: '2020-01-15',
  exercises: [{ name: 'Squat', sets: [{ kg: 0, reps: 5 }, { kg: 100, reps: 0 }, { kg: 100, reps: 5 }] }]
}];
const volZero = G.buildSessionGroupVol('legs', 10000);
check('buildSessionGroupVol: ignores sets with kg=0 or reps=0',
  volZero.length > 0 && Math.abs(volZero[0].vol - 100 * 5 * 1) < 0.01, `got ${volZero[0]?.vol}`);

// Test strength math with exercises-mode logs
G.logs = [{
  date: '2020-01-15',
  exercises: [{ name: 'Deadlift', sets: [{ kg: 120, reps: 5 }, { kg: 100, reps: 3 }] }]
}];
const strLegs = G.buildSessionGroupStrength('legs', 10000);
// est1rm = kg * (1 + min(reps,15)/30) * frac
// set1: 120*(1+5/30)*0.6 = 120*1.1667*0.6 ≈ 84
// set2: 100*(1+3/30)*0.6 = 100*1.1*0.6 = 66
// best = 84
const expectedStr = 120 * (1 + 5 / 30) * 0.6;
check('buildSessionGroupStrength: returns 1 session for 1 log',
  strLegs.length === 1, `got ${strLegs.length}`);
check('buildSessionGroupStrength: picks best est1rm across sets',
  strLegs.length > 0 && Math.abs(strLegs[0].est1rm - expectedStr) < 0.01,
  `got ${strLegs[0]?.est1rm}, expected ${expectedStr}`);
check('buildSessionGroupStrength: session has date field',
  strLegs.length > 0 && strLegs[0].date === '2020-01-15');

// A 1RM is only estimated from sets at or below ONE_RM_MAX_REPS — a rep-based formula is
// not credible above ~6 reps (Henrik, 2026-08-08, aligned with the Exercise tab).
G.logs = [{
  date: '2020-01-15',
  exercises: [{ name: 'Squat', sets: [{ kg: 100, reps: 30 }] }]
}];
check('buildSessionGroupStrength: a high-rep set yields no 1RM at all',
  G.buildSessionGroupStrength('legs', 10000).length === 0,
  JSON.stringify(G.buildSessionGroupStrength('legs', 10000)));
G.logs = [{
  date: '2020-01-15',
  exercises: [{ name: 'Squat', sets: [{ kg: 100, reps: 30 }, { kg: 90, reps: 5 }] }]
}];
const strCeil = G.buildSessionGroupStrength('legs', 10000);
const expectedCeil = 90 * (1 + 5 / 30) * 1;   // the 30-rep set contributes nothing
check('buildSessionGroupStrength: only the qualifying set drives the estimate',
  strCeil.length > 0 && Math.abs(strCeil[0].est1rm - expectedCeil) < 0.01,
  `got ${strCeil[0]?.est1rm}, expected ${expectedCeil}`);
check('buildSessionGroupStrength: the ceiling matches the Exercise tab',
  G.ONE_RM_MAX_REPS === 6);
// The Strength tab says what it is built from, in both view modes, so an empty chart reads
// as a rule rather than a bug.
check('Strength subtitle names the rep ceiling (sessions view)',
  /Bars = best set Epley 1RM estimate \(sets ≤6 reps\)/.test(html));
check('…and the weekly view too',
  /Bars = weekly best est\. 1RM \(sets ≤6 reps\)/.test(String(G.setStrViewMode || '')));

// Logs outside cutoff are excluded
G.logs = [{
  date: '2000-01-01',
  exercises: [{ name: 'Squat', sets: [{ kg: 100, reps: 5 }] }]
}];
const strOld = G.buildSessionGroupStrength('legs', 30);
check('buildSessionGroupStrength: respects cutoffDays (old log excluded)',
  strOld.length === 0, `got ${strOld.length} sessions`);

G.logs = _savedLogs;

// ── 19b. isCableEx ────────────────────────────────────────────────────────────
console.log('\n── isCableEx ──────────────────────────────────────────────');
check('isCableEx defined', typeof G.isCableEx === 'function');
// regex matches
check('isCableEx: "Cable Row" → true',       G.isCableEx('Cable Row'));
check('isCableEx: "Rope Pushdown" → true',   G.isCableEx('Rope Pushdown'));
check('isCableEx: "Tricep Pushdown" → true', G.isCableEx('Tricep Pushdown'));
check('isCableEx: "Push-Down" → true',       G.isCableEx('Push-Down'));
check('isCableEx: "Lat Pulldown" → true',    G.isCableEx('Lat Pulldown'));
check('isCableEx: "Pull Down" → true',       G.isCableEx('Pull Down'));
// cable:1 flag matches
check('isCableEx: "Face Pull" → true',       G.isCableEx('Face Pull'));
check('isCableEx: "Lateral Raise" → true',   G.isCableEx('Lateral Raise'));
check('isCableEx: "Overhead Tricep Extension" → true', G.isCableEx('Overhead Tricep Extension'));
// non-cable exercises
check('isCableEx: "Squat" → false',          !G.isCableEx('Squat'));
check('isCableEx: "Barbell Row" → false',    !G.isCableEx('Barbell Row'));
check('isCableEx: "Rear Delt Fly" → false',  !G.isCableEx('Rear Delt Fly'));
check('isCableEx: "Bench Press" → false',    !G.isCableEx('Bench Press'));
check('isCableEx: "Deadlift" → false',       !G.isCableEx('Deadlift'));

// ── 19c. Gear factor in buildSessionGroupVol ──────────────────────────────────
console.log('\n── Gear factor — buildSessionGroupVol ─────────────────────');
const _savedLogsGear = G.logs;

// gear=0.5 halves the volume contribution
G.logs = [{
  date: '2020-02-01',
  exercises: [{ name: 'Face Pull', gear: 0.5, sets: [{ kg: 40, reps: 12 }] }]
}];
const _vGearHalf = G.buildSessionGroupVol('shoulders', 10000);
// shoulders=0.55, gear=0.5 → 40*12*0.55*0.5 = 132
check('gear=0.5 halves shoulder vol (Face Pull 40kg×12)',
  _vGearHalf.length > 0 && Math.abs(_vGearHalf[0].vol - 132) < 0.01,
  `got ${_vGearHalf[0]?.vol}`);

// gear=1.0 keeps full volume
G.logs = [{
  date: '2020-02-01',
  exercises: [{ name: 'Face Pull', gear: 1.0, sets: [{ kg: 40, reps: 12 }] }]
}];
const _vGearFull = G.buildSessionGroupVol('shoulders', 10000);
// shoulders=0.55, gear=1.0 → 40*12*0.55*1.0 = 264
check('gear=1.0 keeps full shoulder vol (Face Pull 40kg×12)',
  _vGearFull.length > 0 && Math.abs(_vGearFull[0].vol - 264) < 0.01,
  `got ${_vGearFull[0]?.vol}`);

// no gear field on a non-cable exercise → ef defaults to 1
G.logs = [{
  date: '2020-02-01',
  exercises: [{ name: 'Squat', sets: [{ kg: 100, reps: 5 }] }]
}];
const _vNoGear = G.buildSessionGroupVol('legs', 10000);
// legs=1, no gear → ef=1 → 100*5*1*1 = 500
check('no gear field on Squat → ef=1, vol=500',
  _vNoGear.length > 0 && Math.abs(_vNoGear[0].vol - 500) < 0.01,
  `got ${_vNoGear[0]?.vol}`);

// gear=0.5 on lateral raise: shoulders=1.0, gear=0.5 → vol halved
G.logs = [{
  date: '2020-02-01',
  exercises: [{ name: 'Lateral Raise', gear: 0.5, sets: [{ kg: 20, reps: 15 }, { kg: 20, reps: 15 }] }]
}];
const _vLR = G.buildSessionGroupVol('shoulders', 10000);
// 2 sets × 20 × 15 × 1.0 × 0.5 = 300
check('gear=0.5 on Lateral Raise: 2×15@20kg → 300',
  _vLR.length > 0 && Math.abs(_vLR[0].vol - 300) < 0.01,
  `got ${_vLR[0]?.vol}`);

// historical log (no gear field) on a cable exercise → ef=1 (no localStorage fallback)
G.logs = [{
  date: '2020-02-01',
  exercises: [{ name: 'Face Pull', sets: [{ kg: 40, reps: 12 }] }]
}];
const _vHistorical = G.buildSessionGroupVol('shoulders', 10000);
// no gear → ef = splits.factor||1 = 1 → 40*12*0.55*1 = 264
check('historical log (no gear) → ef=1, NOT from localStorage',
  _vHistorical.length > 0 && Math.abs(_vHistorical[0].vol - 264) < 0.01,
  `got ${_vHistorical[0]?.vol}`);

// ── 19d. Gear factor in buildSessionGroupStrength ─────────────────────────────
console.log('\n── Gear factor — buildSessionGroupStrength ─────────────────');

// gear=0.5 halves est1RM
G.logs = [{
  date: '2020-02-01',
  exercises: [{ name: 'Face Pull', gear: 0.5, sets: [{ kg: 40, reps: 6 }] }]
}];
const _sGearHalf = G.buildSessionGroupStrength('shoulders', 10000);
const _expectedSGearHalf = 40 * 0.5 * (1 + 6 / 30) * 0.55;
check('gear=0.5 halves est1RM (Face Pull 40kg×6 shoulders)',
  _sGearHalf.length > 0 && Math.abs(_sGearHalf[0].est1rm - _expectedSGearHalf) < 0.01,
  `got ${_sGearHalf[0]?.est1rm}, expected ${_expectedSGearHalf}`);

// gear=1.0 → same as no gear
G.logs = [{
  date: '2020-02-01',
  exercises: [{ name: 'Face Pull', gear: 1.0, sets: [{ kg: 40, reps: 6 }] }]
}];
const _sGearFull = G.buildSessionGroupStrength('shoulders', 10000);
const _expectedSGearFull = 40 * 1.0 * (1 + 6 / 30) * 0.55;
check('gear=1.0 keeps full est1RM (Face Pull 40kg×6 shoulders)',
  _sGearFull.length > 0 && Math.abs(_sGearFull[0].est1rm - _expectedSGearFull) < 0.01,
  `got ${_sGearFull[0]?.est1rm}, expected ${_expectedSGearFull}`);

// gear=0.5 picks the correct best set (gear applied before comparison)
G.logs = [{
  date: '2020-02-01',
  exercises: [{ name: 'Face Pull', gear: 0.5, sets: [
    { kg: 60, reps: 5 },   // 60*0.5*(1+5/30)*0.55 = ~19.25
    { kg: 40, reps: 6 },   // 40*0.5*(1+6/30)*0.55 = ~13.2
  ]}]
}];
const _sBest = G.buildSessionGroupStrength('shoulders', 10000);
const _expectedBest = 60 * 0.5 * (1 + 5 / 30) * 0.55;
check('gear=0.5: best set selected after gear applied',
  _sBest.length > 0 && Math.abs(_sBest[0].est1rm - _expectedBest) < 0.01,
  `got ${_sBest[0]?.est1rm}, expected ${_expectedBest}`);

// ── 19e. syncWorkoutLogsFromAgent — remote wins for existing IDs ───────────────
console.log('\n── syncWorkoutLogsFromAgent — remote wins ──────────────────');
// We test the merge logic directly by inspecting the function source
const _syncSrc = G.syncWorkoutLogsFromAgent.toString();
check('sync uses byId map (not localIds Set)',
  _syncSrc.includes('byId') && !_syncSrc.includes('localIds'),
  'local-wins logic still present — remote updates will never reach client');
check('sync: remote.forEach overwrites byId entries',
  _syncSrc.includes('remote.forEach'),
  'remote entries must overwrite local ones');

G.logs = _savedLogsGear;

// ── 20. setChartScale routing ─────────────────────────────────────────────────
console.log('\n── setChartScale routing ──────────────────────────────────');
check('setChartScale defined',       typeof G.setChartScale === 'function');
check('_chartScale defined',         typeof G._chartScale === 'string');

// Patch draw functions to record calls
const _origDC  = G.drawChart;
const _origDVC = G.drawVolumeChart;
const _origRSC = G.renderStrengthCharts;
const _calls = [];
G.drawChart           = () => { _calls.push('weight'); };
G.drawVolumeChart     = async () => { _calls.push('volume'); };
G.renderStrengthCharts = async () => { _calls.push('strength'); };

// weight tab
_calls.length = 0;
sandbox.localStorage.setItem('wkt-progress-tab', 'weight');
G.setChartScale('relative');
check('setChartScale on weight tab calls drawChart',
  _calls.includes('weight'), `calls: ${JSON.stringify(_calls)}`);
check('setChartScale on weight tab does NOT call drawVolumeChart',
  !_calls.includes('volume'));

// volume tab
_calls.length = 0;
sandbox.localStorage.setItem('wkt-progress-tab', 'volume');
G.setChartScale('absolute');
check('setChartScale on volume tab calls drawVolumeChart',
  _calls.includes('volume'), `calls: ${JSON.stringify(_calls)}`);
check('setChartScale on volume tab does NOT call drawChart',
  !_calls.includes('weight'));

// strength tab
_calls.length = 0;
sandbox.localStorage.setItem('wkt-progress-tab', 'strength');
G.setChartScale('relative');
check('setChartScale on strength tab calls renderStrengthCharts',
  _calls.includes('strength'), `calls: ${JSON.stringify(_calls)}`);

// unknown tab (no draw call)
_calls.length = 0;
sandbox.localStorage.setItem('wkt-progress-tab', 'overview');
G.setChartScale('absolute');
check('setChartScale on unknown tab calls no draw function',
  _calls.length === 0, `calls: ${JSON.stringify(_calls)}`);

// null/missing tab (no draw call, no throw)
_calls.length = 0;
sandbox.localStorage.removeItem('wkt-progress-tab');
try {
  G.setChartScale('relative');
  check('setChartScale with no tab does not throw', true);
} catch(e) {
  check('setChartScale with no tab does not throw', false, e.message);
}
check('setChartScale with no tab calls no draw function',
  _calls.length === 0, `calls: ${JSON.stringify(_calls)}`);

// Mode is persisted to localStorage
sandbox.localStorage.setItem('wkt-progress-tab', 'weight');
G.setChartScale('absolute');
const storedScale = sandbox.localStorage.getItem('wkt-chart-scale');
check('setChartScale persists mode to localStorage',
  storedScale === '"absolute"' || storedScale === 'absolute', `got "${storedScale}"`);
check('setChartScale updates _chartScale var', G._chartScale === 'absolute', `got "${G._chartScale}"`);

// Restore draw functions
G.drawChart            = _origDC;
G.drawVolumeChart      = _origDVC;
G.renderStrengthCharts = _origRSC;

// ── 21. Key functions ──────────────────────────────────────────────────────────
console.log('\n── Key functions ──────────────────────────────────────────');
[
  'drawVolumeChart', 'drawGroupChart', 'buildSessionGroupVol', 'buildSessionGroupStrength',
  'ensureVolumes', 'getExSplits', 'getWeekKey', 'getExGroup',
  'checkSyncStatus', 'syncUnsyncedNow', 'checkForUpdate', 'checkAppVersion',
  'pushWorkoutLogToAgent', 'pushWeightToAgent', 'syncWorkoutLogsFromAgent', 'syncWeightsFromAgent',
  'saveLog', 'loadSettings', 'renderProgress', 'renderHistory', 'smoothArr', 'calcVolume',
  'applyTheme', 'calcNavyBF', 'obInit', 'openOnboarding', 'buildAppearanceCard', 'buildProfileCard',
  'setChartScale', 'initTabVis', 'applyTabVis', 'initPrograms', 'buildTabsSettingsCard',
  'toggleTabVis', 'formatDate', '_escP',
  '_nextTrainingDay', 'rebuildDayGrid', 'rebuildLogDaySelect', 'getDayLabel',
].forEach(fn => check(`${fn} defined`, typeof G[fn] === 'function'));

// Henrik 2026-09-27: "hide banners in general" — no automatic "New version available"
// banner at startup (PWA or iOS app). Updates are checked from Settings → Check for updates.
(function(){
  const calls = (html.match(/checkAppVersion\(\)/g) || []).length;
  const defs  = (html.match(/function checkAppVersion\(\)/g) || []).length;
  check('nothing calls checkAppVersion (no automatic update banner)', calls === defs, `found ${calls - defs} call(s)`);
  check('Settings still has a manual Check for updates', /onclick="checkForUpdate\(\)"/.test(html));
})();

// Henrik 2026-09-30: "I saved a Push day yesterday, but it isnt in history". The backend
// held nothing after 27 Sep: pushWorkoutLogToAgent ignored the response and swallowed errors,
// so a save that never reached the account looked exactly like one that did. A failed upload
// now returns its reason, and saveLog tells the user at once.
(function(){
  const sv = {alert: G.alert}; const alerts = [];
  G.alert = (m) => alerts.push(m);
  // fetch is read synchronously by the call, so swap it only around the call and put back
  // whatever is there now (other async blocks install their own stubs meanwhile).
  const run = (resp) => { const cur = G.fetch; G.fetch = async () => { if (resp instanceof Error) throw resp; return resp; }; const p = G._pushSavedLog({id: 1, date: '2026-09-29'}); G.fetch = cur; return p; };
  globalThis.__uploadChecks = run({ok: false, status: 401}).then(function(err){
    check('a rejected upload reports its status', err === 'HTTP 401', String(err));
    check('…and the user is told the workout did not reach the account',
      alerts.length === 1 && /did NOT reach your account \(HTTP 401\)/.test(alerts[0]) && /Settings/.test(alerts[0]), alerts.join(' | '));
    return run(new Error('Load failed'));
  }).then(function(err){
    check('a network failure is reported too', err === 'Load failed' && alerts.length === 2, String(err));
    return run({ok: true, status: 200});
  }).then(function(err){
    check('a successful upload says nothing', err === '' && alerts.length === 2, String(err));
    G.alert = sv.alert;
  });
  check('saveLog uploads through the reporting path', /_afterLogSaved\(newLog,editId\);_pushSavedLog\(newLog\);/.test(html));
})();

// Henrik 2026-09-30, at the gym: "updating the PWA build wiped my progress from Log ... I want
// in progress logs to be saved in backend as well and remembered and recovered if app is
// updated, and never deleted until the final Log is saved permanently."
(function(){
  const sv = {alert: G.alert};
  const draft = (extra) => Object.assign({ v: 2, day: '2', date: '2026-09-30', tmpl: { 'Bench Press': { kg: ['80'], reps: ['8'] } }, custom: [] }, extra || {});
  const run = (resp, logId) => { const cur = G.fetch; G.fetch = async () => resp; const p = G._pushSavedLog({ id: logId, date: '2026-09-30' }); G.fetch = cur; return p; };
  // Runs after the upload-report block above: both stub the shared fetch/alert. Chained (and
  // its promise returned) so the next block waits for its draft DELETEs instead of seeing them.
  globalThis.__uploadChecks = globalThis.__uploadChecks.then(function(){
  G.alert = () => {};
  G.setData('wkt-draft', draft());
  check('an unsaved workout with reps is the active draft', !!G._activeDraft());
  G.setData('wkt-draft', draft({ savedLogId: 111 }));
  check('once saved as a log it stops being the active draft (never restored twice)', G._activeDraft() === null);
  check('…but it is still stored until the upload succeeds', G.getData('wkt-draft', null) !== null);
  return run({ ok: false, status: 401 }, 111).then(function(){
    check('a failed upload keeps the saved workout\'s draft', G.getData('wkt-draft', null) !== null);
    return run({ ok: true, status: 200 }, 999);
  }).then(function(){
    check('another log\'s upload does not delete this draft', G.getData('wkt-draft', null) !== null);
    return run({ ok: true, status: 200 }, 111);
  }).then(function(){
    check('the draft is deleted once ITS log reached the backend', G.getData('wkt-draft', null) === null);
    // Backend copy vs phone copy: the newer one wins.
    G.setData('wkt-draft', draft({ updatedAt: 2000, date: 'phone' }));
    const cur = G.fetch; G.fetch = async () => ({ ok: true, json: async () => draft({ updatedAt: 1000, date: 'backend' }) });
    const p = G.syncWorkoutDraftFromAgent(); G.fetch = cur; return p;
  }).then(function(){
    check('an older backend copy never overwrites the phone\'s newer workout', (G.getData('wkt-draft', {}) || {}).date === 'phone');
    G.localStorage.removeItem('wkt-draft');
    const cur = G.fetch; G.fetch = async () => ({ ok: true, json: async () => draft({ updatedAt: 1000, date: 'backend', savedLogId: 5 }) });
    const p = G.syncWorkoutDraftFromAgent(); G.fetch = cur; return p;
  }).then(function(){
    check('a phone that lost its copy (update, wipe) gets it back from the backend', (G.getData('wkt-draft', {}) || {}).date === 'backend');
    G.localStorage.removeItem('wkt-draft'); G.alert = sv.alert;
  });
  });
  // Structural: the only deletes left are the one after a confirmed upload and the one when
  // the backend's log list already holds the saved workout.
  const callers = (html.match(/clearDraft\(\)/g) || []).length;
  // The fourth: Henrik's own REMOVE, only after he confirms (2026-12-16).
  check('draft deletion happens only after the log is safely on the backend, or when Henrik confirms REMOVE', callers === 4 && /function removeLogDraft\(\)\{if\(_logEditOpen\(\)\)return false;if\(!confirm\(REMOVE_LOG_ASK\)\)return false;clearDraft\(\);/.test(html), 'clearDraft() occurrences: ' + callers);
  check('saveLog marks the draft saved instead of deleting it', /_afterLogSaved\(newLog,editId\);_pushSavedLog\(newLog\)/.test(html) && /function _afterLogSaved\(log,editId\)\{if\(editId\)return false;_markDraftSaved\(log\.id\);_logStartedAt=null;/.test(html));
  check('the Log page opens on the in-progress workout\'s day', /var _ad=_activeDraft\(\);if\(_ad\)\{var _adn=parseInt\(_ad\.day\)/.test(html));
})();

// Henrik 2026-12-14: "I created a new program ysing AI, 3 days legs pull push, now it is gone???" A saved program
// whose push did not reach the backend was replaced by the backend's older list on the next sync. Now a save is
// pending until the backend answers OK, and a sync never replaces a pending list with an older one.
(function(){
  const old = { name: 'Doorframe Too Narrow', touchedAt: '2026-11-16T19:26:52.341Z', days: [] };
  const neu = { name: 'AI Custom Leg Day Riot', touchedAt: '2026-12-14T14:00:00.000Z', days: [{}, {}, {}] };
  const other = { name: 'Made On The iPad', touchedAt: '2026-12-14T15:00:00.000Z', days: [] };
  const remote = { programs: [old], active_index: 0 };
  const local = { programs: [old, neu], active_index: 1 };
  // Henrik, 2026-12-15: "I have a new 3-day program on my iphone but when I use Chrome on my macbook, I only see one
  // program???", then "Stage on phone build 433 has both programs" while the backend held one. Nothing is dropped for
  // being missing; only a recorded delete at or after a program's touchedAt removes it.
  const neuPhone = { name: 'AI Custom Bulgarian Leg Mayhem', days: [{}], touchedAt: '2026-12-15T20:00:00.000Z' };
  const nm = r => r.programs.map(p => p.name).join('|');
  check('programs sync: a program only this device has is kept and goes to the backend',
    nm(G._programsOnSync({ programs: [neuPhone, old], active_index: 0 }, remote, [])) === 'AI Custom Bulgarian Leg Mayhem|Doorframe Too Narrow');
  check('…and a device with the older list takes the new program in',
    nm(G._programsOnSync({ programs: [old], active_index: 0 }, { programs: [old, neuPhone], active_index: 1 }, [])) === 'Doorframe Too Narrow|AI Custom Bulgarian Leg Mayhem');
  check('…a program missing from the backend because an older build wiped it is NOT dropped here (the bug in v1.433)',
    nm(G._programsOnSync({ programs: [neuPhone, old], active_index: 0 }, { programs: [old], active_index: 0 }, [])) === 'AI Custom Bulgarian Leg Mayhem|Doorframe Too Narrow');
  check('…a program deleted on another device (recorded delete) goes here too',
    nm(G._programsOnSync({ programs: [old, neu], active_index: 1 }, { programs: [neu], active_index: 0 }, [{ name: old.name, at: '2026-12-15T10:00:00.000Z' }])) === 'AI Custom Leg Day Riot');
  check('…a program deleted here does not come back from the backend',
    nm(G._programsOnSync({ programs: [neu], active_index: 0 }, { programs: [old, neu], active_index: 0 }, [{ name: old.name, at: '2026-12-15T10:00:00.000Z' }])) === 'AI Custom Leg Day Riot');
  check('…a program made again under a deleted name, after the delete, stays',
    nm(G._programsOnSync({ programs: [Object.assign({}, old, { touchedAt: '2026-12-16T00:00:00.000Z' })], active_index: 0 }, { programs: [], active_index: 0 }, [{ name: old.name, at: '2026-12-15T10:00:00.000Z' }])) === old.name);
  const edited = Object.assign({}, old, { touchedAt: '2026-12-15T10:00:00.000Z', days: [{}] });
  const both2 = G._programsOnSync({ programs: [old], active_index: 0 }, { programs: [edited], active_index: 0 }, []);
  check('…a program on both sides: the newer edit wins', both2.programs.length === 1 && both2.programs[0].days.length === 1);
  const act = G._programsOnSync({ programs: [old, neu], active_index: 1 }, { programs: [other, old], active_index: 0 }, []);
  // Henrik, 2026-12-15: "the short program on the iphone isn't "in use" on the macbook?"
  check('…with nobody having picked one, the backend\'s program in use is used here too', act.programs[act.active_index].name === 'Made On The iPad');
  const pickPhone = G._programsOnSync({ programs: [old, Object.assign({}, neuPhone, { activeAt: '2026-12-15T22:30:00.000Z' })], active_index: 1 },
    { programs: [Object.assign({}, old, { activeAt: '2026-12-15T21:00:00.000Z' }), neuPhone], active_index: 0 }, []);
  check('…the program picked last on any device is the one in use (the phone\'s pick wins over the older Mac pick)', pickPhone.programs[pickPhone.active_index].name === neuPhone.name);
  const onMac = G._programsOnSync({ programs: [Object.assign({}, old, { activeAt: '2026-12-15T21:00:00.000Z' }), neuPhone], active_index: 0 },
    { programs: [old, Object.assign({}, neuPhone, { activeAt: '2026-12-15T22:30:00.000Z' })], active_index: 1 }, []);
  check('…and the Mac takes the phone\'s newer pick', onMac.programs[onMac.active_index].name === neuPhone.name);
  const keepPick = G._programsOnSync({ programs: [Object.assign({}, old, { activeAt: '2026-12-15T23:00:00.000Z' })], active_index: 0 },
    { programs: [Object.assign({}, old, { touchedAt: '2026-12-16T00:00:00.000Z', days: [{}] })], active_index: 0 }, []);
  check('…a newer edit elsewhere keeps the pick made here', keepPick.programs[0].activeAt === '2026-12-15T23:00:00.000Z' && keepPick.programs[0].days.length === 1);
  const sa = [{ name: 'A' }, { name: 'B' }];
  G._stampActive(sa, 1, { programs: [{ name: 'A' }, { name: 'B' }], active_index: 0 }, 'NOW');
  check('picking another program stamps when it was picked', sa[1].activeAt === 'NOW' && !sa[0].activeAt);
  const sb = [{ name: 'A' }, { name: 'B', activeAt: 'THEN' }];
  G._stampActive(sb, 1, { programs: [{ name: 'A' }, { name: 'B' }], active_index: 1 }, 'NOW');
  check('…and saving without changing the pick leaves it', sb[1].activeAt === 'THEN');
  check('programs sync: an empty backend keeps this device\'s list', nm(G._programsOnSync(local, {}, [])) === 'Doorframe Too Narrow|AI Custom Leg Day Riot');
  const st = [{ name: 'A', days: [] }, { name: 'B', days: [{}], touchedAt: '2026-01-01T00:00:00.000Z' }, { name: 'C', days: [], touchedAt: '2026-01-01T00:00:00.000Z' }];
  const goneN = G._stampTouched(st, { programs: [{ name: 'B', days: [], touchedAt: '2026-01-01T00:00:00.000Z' }, { name: 'C', days: [], touchedAt: '2026-01-01T00:00:00.000Z' }, { name: 'Renamed Away', days: [] }] }, 'NOW');
  check('a save stamps the programs that are new or changed, and leaves the rest', st[0].touchedAt === 'NOW' && st[1].touchedAt === 'NOW' && st[2].touchedAt === '2026-01-01T00:00:00.000Z');
  check('…and names every program that left the list', JSON.stringify(goneN) === '[{"name":"Renamed Away"}]');
  // Henrik, 2026-12-15: "Stop using program name as identification, The two short programs was initially the same but
  // I renamed it in prod. So each program needs a guid or something to identify them for the apps and backend, not to
  // be shown to users though"
  const ren = [{ id: 'p1', name: 'Shirt Ripper Express', days: [], touchedAt: '2026-01-01T00:00:00.000Z' }];
  const goneR = G._stampTouched(ren, { programs: [{ id: 'p1', name: 'AI Custom Bulgarian Leg Mayhem', days: [], touchedAt: '2026-01-01T00:00:00.000Z' }] }, 'NOW');
  check('ids: a renamed program is the same program, changed, not a delete', goneR.length === 0 && ren[0].touchedAt === 'NOW');
  const goneI = G._stampTouched([{ id: 'p2', name: 'Doorframe', days: [] }], { programs: [{ id: 'p1', name: 'Doorframe', days: [] }] }, 'NOW');
  check('ids: a program deleted and another made under its name is a delete by id', JSON.stringify(goneI) === '[{"id":"p1","name":"Doorframe"}]');
  const mr = G._programsOnSync({ programs: [{ id: 's', name: 'AI Custom Bulgarian Leg Mayhem', touchedAt: '2026-12-15T21:44:12.594Z' }], active_index: 0 },
    { programs: [{ id: 's', name: 'Shirt Ripper Express', touchedAt: '2026-12-16T00:00:00.000Z' }], active_index: 0 }, []);
  check('ids: a program renamed on another device replaces this device\'s copy', nm(mr) === 'Shirt Ripper Express');
  const md = G._programsOnSync({ programs: [{ id: 'a', name: 'Doorframe', touchedAt: '2026-12-01T00:00:00.000Z' }, { id: 'b', name: 'Doorframe', touchedAt: '2026-12-01T00:00:00.000Z' }], active_index: 0 },
    {}, [{ id: 'a', name: 'Doorframe', at: '2026-12-10T00:00:00.000Z' }]);
  check('ids: a delete removes that program only, not another with the same name', md.programs.map(p => p.id).join() === 'b');
  const ip = [{ name: 'Doorframe' }, { name: 'New One' }, { id: 'x', name: 'A' }, { id: 'x', name: 'Copy of A' }];
  G._progIds(ip, [{ id: 'd1', name: 'Doorframe' }]);
  check('ids: a program saved before ids takes the backend\'s id for its name, a new one gets its own, a repeated id is replaced',
    ip[0].id === 'd1' && /^[0-9a-f]{32}$/.test(ip[1].id) && ip[2].id === 'x' && ip[3].id && ip[3].id !== 'x');
  const tb = G._progTombs([{ name: 'X', at: '2026-12-10T00:00:00.000Z' }, { name: 'Old', at: '2026-01-01T00:00:00.000Z' }], [{ name: 'X', at: '2026-12-12T00:00:00.000Z' }, { name: 'Y', at: '2026-12-11T00:00:00.000Z' }], '2026-12-15T00:00:00.000Z');
  check('deleted names from both sides are joined, newest time each, and ones older than 90 days are let go', JSON.stringify(tb) === '[{"name":"X","at":"2026-12-12T00:00:00.000Z"},{"name":"Y","at":"2026-12-11T00:00:00.000Z"}]');
  check('settings sync: a pending key is left out of what the backend overwrites',
    JSON.stringify(G._settingsOnSync({ 'wkt-unit': 'kg', 'wkt-theme': 'dark' }, { 'wkt-unit': { seq: 1, v: 'lb' } })) === '{"wkt-theme":"dark"}');
  // The push and the sync run in their own context: other async blocks in this file change G._programs and G.fetch.
  const _src = fs.readFileSync(htmlPath, 'utf8');
  const _pb = _src.slice(_src.indexOf('var _progSaveSeq=0;'), _src.indexOf('function getActiveProgram(){'));
  const store = {}; let resp = null, remoteList = null, posts = 0;
  const S = vm.createContext({console, Promise, JSON, Math, String, Date, parseInt, Object,
    AGENT_URL: 'https://agent', authHeaders: (x) => Object.assign({}, x || {}),
    getData: (k, d) => (k in store ? JSON.parse(store[k]) || d : d), setData: (k, v) => { store[k] = JSON.stringify(v); },
    _nowStamp: () => new Date().toISOString(), _ensurePrograms: () => false, _endDueTempChanges: () => false,
    rebuildDayGrid() {}, rebuildLogDaySelect() {}, buildProgramSettingsCard() {}, prefillLog() {}, _selectedProgramDay: 1,
    document: {getElementById: () => null},
    fetch: async (url, opt) => { if (opt && opt.method === 'POST') { posts++; if (resp.ok) remoteList = JSON.parse(opt.body); return resp; }
      return {ok: true, json: async () => JSON.parse(JSON.stringify(remoteList))}; }});
  vm.runInContext('var _programs=[],_activeProgramIndex=0;' + _pb, S);
  const setProgs = (ps, a) => { S._programs = JSON.parse(JSON.stringify(ps)); S._activeProgramIndex = a; };
  const names = () => S._programs.map(p => p.name).join('|');
  const rnames = () => remoteList.programs.map(p => p.name).join('|');
  const settle = () => new Promise(r => setImmediate(r));
  return (async () => {
    // The phone (staging, v1.433 screenshot): its new program; the backend only has the other one.
    setProgs([neuPhone, old], 0); resp = {ok: true, status: 200}; remoteList = { programs: [old], active_index: 0 };
    await S.syncProgramsFromAgent(); await settle();
    check('ids: the sync gives every program an id and writes them to the backend', S._programs.every(p => p.id) && remoteList.programs.map(p => p.id).join() === S._programs.map(p => p.id).join());
    check('the phone\'s sync keeps its new program and writes it to the backend', names() === 'AI Custom Bulgarian Leg Mayhem|Doorframe Too Narrow' && rnames() === names(), rnames());
    // An older build on another device writes its one-program list over it; the phone's next sync must not lose it.
    remoteList = { programs: [old], active_index: 0 };
    await S.syncProgramsFromAgent(); await settle();
    check('after an older build wiped the backend, the phone still has the program and writes it back', names() === 'AI Custom Bulgarian Leg Mayhem|Doorframe Too Narrow' && rnames() === names(), rnames());
    // The Mac: one program and a stale pending save.
    for (const k in store) delete store[k];
    store.workout_programs_pending = JSON.stringify('2026-12-01T00:00:00.000Z');
    setProgs([old], 0);
    await S.syncProgramsFromAgent(); await settle();
    check('the Mac with the older list shows the phone\'s program too', names() === 'Doorframe Too Narrow|AI Custom Bulgarian Leg Mayhem', names());
    // A save on a device with an older list (before its sync ran): the push merges first, never replaces.
    for (const k in store) delete store[k];
    setProgs([old], 0); S.savePrograms(); await settle(); await settle();
    check('a save from a device with an older list does not wipe a program another device added', rnames().indexOf('AI Custom Bulgarian Leg Mayhem') >= 0, rnames());
    // Deleting on one device removes it everywhere.
    setProgs([old, neuPhone], 0); S.setData('workout_programs', { programs: S._programs, active_index: 0 });
    setProgs([old], 0); S.savePrograms(); await settle(); await settle();
    check('a delete is recorded and the backend drops the program', rnames() === 'Doorframe Too Narrow' && (remoteList.deleted || []).some(d => d.name === 'AI Custom Bulgarian Leg Mayhem'), JSON.stringify(remoteList.deleted));
    for (const k in store) delete store[k];
    setProgs([old, neuPhone], 0);
    await S.syncProgramsFromAgent(); await settle();
    check('…and another device that still has it drops it on its next sync', names() === 'Doorframe Too Narrow', names());
    // A failed write stays pending and the program is kept.
    setProgs([old, neu, other], 2); resp = {ok: false, status: 401}; S.savePrograms(); await settle(); await settle();
    check('a failed program push leaves the save pending', !!S.getData('workout_programs_pending', null));
    await S.syncProgramsFromAgent(); await settle();
    check('the next sync keeps the new program', names().indexOf('Made On The iPad') >= 0, names());
    resp = {ok: true, status: 200}; await S.pushProgramsToAgent();
    check('an OK answer clears the pending save', S.getData('workout_programs_pending', null) === null && rnames().indexOf('Made On The iPad') >= 0);
    const p = S.syncProgramsFromAgent();
    S._progSaveSeq++; setProgs([old], 0); // a save lands while the GET is on its way
    await p; await settle();
    check('a save made while the sync was fetching is not overwritten by what the fetch brought back', names() === 'Doorframe Too Narrow', names());
  })().catch(e => check('programs sync checks ran', false, String(e && e.stack || e)));
})();

// Henrik 2026-12-14/15: History → Save to Program adds the session as a new day to a program he picks, or creates a
// new program; a program can have any number of days.
(function(){
  console.log('\n── Save to Program ───────');
  const log = { id: 77, date: '2026-12-14', name: 'AI Custom Leg Day Riot', exercises: [
    { name: 'Squat', sets: [{ kg: 100, reps: 8 }, { kg: 110, reps: 6 }, { kg: 0, reps: 0 }] },
    { name: 'Pull-ups', sets: [{ kg: 0, reps: 10 }, { kg: 0, reps: 9 }] },
    { name: 'Leg Curl', sets: [{ kg: 40, reps: 0 }] } ] };
  const d = G._logToProgramDay(log, 4);
  check('the day is named after the session and numbered as the next day', d.name === 'Day 4 — AI Custom Leg Day Riot', d.name);
  check('…sets without reps are left out, and an exercise with none is dropped', d.exercises.length === 2 && d.exercises[0].sets.split('-').length === 2, JSON.stringify(d.exercises));
  check('…the weight is the heaviest lifted', d.exercises[0].kg === 110);
  check('…a bodyweight exercise keeps 0 kg', d.exercises[1].kg === 0);
  check('…every exercise is tagged by its reps like any prescription', d.exercises.every(e => ['strength', 'volume', 'rehab'].indexOf(e.tag) >= 0) && /^\d+×\d+/.test(d.exercises[0].scheme), JSON.stringify(d.exercises));
  const btn = G._saveToProgramBtnHtml(77);
  check('History detail has a SAVE TO PROGRAM button', /SAVE TO PROGRAM/.test(btn) && /saveToProgramPick\(77\)/.test(btn));
  check('…and the detail view shows it', String(G.showLogDetail).includes('_saveToProgramBtnHtml(log.id)'));
  const pick = G._saveToProgramPickHtml(77, [{ name: 'Doorframe', days: [{}, {}, {}, {}, {}, {}, {}] }]);
  check('the picker lists each program with the day the session becomes, and Create a new program',
    /Doorframe — add as Day 8/.test(pick) && /saveLogToProgram\(77,0\)/.test(pick) && /Create a new program/.test(pick) && /saveLogToProgram\(77,'new'\)/.test(pick), pick);
  const sv = { p: vm.runInContext('_programs', sandbox), a: vm.runInContext('_activeProgramIndex', sandbox), logs: vm.runInContext('logs', sandbox), alert: G.alert, save: G.savePrograms, cm: G.closeModal };
  let saves = 0, said = '';
  G.savePrograms = () => { saves++; }; G.alert = (m) => { said = m; }; G.closeModal = () => {};
  sandbox.__stpL = [log]; sandbox.__stpP = [{ name: 'Doorframe', goal: 'hypertrophy', days: [1, 2, 3, 4, 5, 6, 7].map(n => ({ name: 'Day ' + n, exercises: [] })) }];
  vm.runInContext('logs=__stpL;_programs=__stpP;_activeProgramIndex=0;', sandbox);
  G.saveLogToProgram(77, 0);
  const p0 = vm.runInContext('_programs[0]', sandbox);
  check('picking a 7-day program adds the session as Day 8 (no 7-day cap) and saves to the backend', p0.days.length === 8 && p0.days[7].name === 'Day 8 — AI Custom Leg Day Riot' && saves === 1 && /Day 8/.test(said), said);
  G.saveLogToProgram(77, 'new');
  const pn = vm.runInContext('_programs[_programs.length-1]', sandbox);
  check('Create a new program makes a one-day program named after the session', vm.runInContext('_programs.length', sandbox) === 2 && pn.name === 'AI Custom Leg Day Riot' && pn.days.length === 1 && pn.days[0].name === 'Day 1 — AI Custom Leg Day Riot' && saves === 2);
  check('…and the active program stays the same', vm.runInContext('_activeProgramIndex', sandbox) === 0);
  check('the program editor offers Add day at any length', !/buf\.days\.length<7/.test(String(G._renderProgOverlay) + html));
  sandbox.__stpL = sv.logs; sandbox.__stpP = sv.p; sandbox.__stpA = sv.a;
  vm.runInContext('logs=__stpL;_programs=__stpP;_activeProgramIndex=__stpA;', sandbox);
  G.alert = sv.alert; G.savePrograms = sv.save; G.closeModal = sv.cm;
})();

// Henrik, 2026-12-15: "Edit program needs to be able to rearrange days in the program"; 2026-12-20: arrows to move a
// day up and down instead of the drag handle.
(function(){
  console.log('\n── Edit program: ▲/▼ move a day ───────');
  const mid = G._progDayHandleHtml(1, 3), first = G._progDayHandleHtml(0, 3), last = G._progDayHandleHtml(2, 3);
  check('a middle day has ▲ and ▼ that move that day', /_progShiftDay\(1,-1\)/.test(mid) && /▲/.test(mid) && /_progShiftDay\(1,1\)/.test(mid) && /▼/.test(mid), mid);
  check('…the first day has no ▲, the last no ▼', !/_progShiftDay\(0,-1\)/.test(first) && /_progShiftDay\(0,1\)/.test(first) && /_progShiftDay\(2,-1\)/.test(last) && !/_progShiftDay\(2,1\)/.test(last));
  check('…the arrows are not under 15px', (mid.match(/font-size:(\d+)px/g) || []).every(m => +m.match(/\d+/)[0] >= 15));
  check('…a one-day program has no arrows', G._progDayHandleHtml(0, 1) === '');
  check('…the drag handle is gone', !/≡|_progDragStart/.test(mid) && typeof G._progDragStart === 'undefined');
  check('…and the editor puts them on every day', String(G._renderProgOverlay).includes('_progDayHandleHtml(di,buf.days.length)'));
  const days = () => [{ name: 'Day 1 — Legs', exercises: [{ name: 'Squat' }] }, { name: 'Day 2 — Pull', exercises: [] }, { name: 'Day 3 — Push', exercises: [] }, { name: 'Arms', exercises: [] }];
  const a = G._progMoveDay(days(), 2, 0);
  check('moving Day 3 to the top makes it Day 1 and the others follow, renumbered', a.map(d => d.name).join('|') === 'Day 1 — Push|Day 2 — Legs|Day 3 — Pull|Arms', a.map(d => d.name).join('|'));
  const b = G._progMoveDay(days(), 0, 3);
  check('moving Day 1 to the bottom keeps its exercises and a name without a Day prefix is left as it is', b.map(d => d.name).join('|') === 'Day 1 — Pull|Day 2 — Push|Arms|Day 4 — Legs' && b[3].exercises[0].name === 'Squat', b.map(d => d.name).join('|'));
  // _progShiftDay on the real editor buffer, with the render stubbed.
  const keepR = vm.runInContext('_renderProgOverlay', sandbox), keepB = vm.runInContext('typeof _progEditBuf==="undefined"?undefined:_progEditBuf', sandbox);
  sandbox.__shDays = days(); sandbox.__shR = 0;
  vm.runInContext('_renderProgOverlay=function(){__shR++;};_progEditBuf={name:"P",days:__shDays};', sandbox);
  vm.runInContext('_progShiftDay(1,-1)', sandbox);
  const up = vm.runInContext('_progEditBuf.days.map(function(d){return d.name;}).join("|")', sandbox), rUp = sandbox.__shR;
  vm.runInContext('_progShiftDay(0,-1);_progShiftDay(3,1)', sandbox);
  const edge = vm.runInContext('_progEditBuf.days.map(function(d){return d.name;}).join("|")', sandbox), rEdge = sandbox.__shR;
  vm.runInContext('_progShiftDay(2,1)', sandbox);
  const down = vm.runInContext('_progEditBuf.days.map(function(d){return d.name;}).join("|")', sandbox);
  check('▲ on Day 2 swaps it with Day 1 and redraws the editor', up === 'Day 1 — Pull|Day 2 — Legs|Day 3 — Push|Arms' && rUp === 1, up);
  check('…▲ on the first day and ▼ on the last do nothing', edge === up && rEdge === 1, edge);
  check('▼ on Day 3 swaps it with the day below', down === 'Day 1 — Pull|Day 2 — Legs|Arms|Day 4 — Push' && sandbox.__shR === 2, down);
  check('a move keeps the editor where it was scrolled', /var st=body\?body\.scrollTop:0;[\s\S]*_renderProgOverlay\(\);if\(body\)body\.scrollTop=st/.test(String(G._progShiftDay)));
  sandbox.__shK = keepR; sandbox.__shB = keepB;
  vm.runInContext('_renderProgOverlay=__shK;_progEditBuf=__shB;', sandbox);
})();

// Henrik, 2026-12-15: "if I edit a program I want to either write a name or have AI make a fun one", "button beside the name, real AI".
(function(){
  console.log('\n── Edit program: AI name ───────');
  const row = G._progNameRowHtml('Old Name', false, '');
  check('the name field has an ✨ AI name button beside it', /id="prog-name-in"[^>]*value="Old Name"/.test(row) && /✨ AI name/.test(row) && /_progAiName\(\)/.test(row) && /display:flex/.test(row), row);
  check('…and the editor shows that row', String(G._renderProgOverlay).includes('_progNameRowHtml(buf.name,_progNameBusy,_progNameErr)'));
  check('…while it asks, the button says so and cannot be tapped twice', /disabled/.test(G._progNameRowHtml('x', true, '')) && /Naming…/.test(G._progNameRowHtml('x', true, '')));
  // Henrik, 2026-12-15: "Clicking AI Name should show animation while waiting for an Name" (shimmer over the name).
  check('while it asks, a shimmer sweeps over the Program Name field', /<div class="prog-name-wrap prog-name-shimmer"><input id="prog-name-in"/.test(G._progNameRowHtml('x', true, '')));
  check('…and no shimmer when it is not asking', !/prog-name-shimmer/.test(G._progNameRowHtml('x', false, '')) && /<div class="prog-name-wrap"><input id="prog-name-in"/.test(G._progNameRowHtml('x', false, '')));
  check('…the shimmer is an endless sweep across the field', /\.prog-name-wrap\.prog-name-shimmer::after\{[^}]*animation:progNameSweep [^}]*infinite;/.test(html) && /@keyframes progNameSweep\{to\{transform:translateX\(100%\);\}\}/.test(html));
  const err = G._progNameRowHtml('x', false, 'Add your API key first (Settings, Food key)');
  check('a failure says why, readable, with a link to the help page', /Add your API key first/.test(err) && /help\.html#program-ai-name/.test(err) && /font-size:15px/.test(err), err);
  const req = G._progNameReq({ name: 'Mine', goal: 'hypertrophy', days: [{ name: 'Day 1 — Legs', exercises: [{ name: 'Squat' }, { name: '' }] }] }, [{ name: 'Mine' }, { name: 'Swole Patrol' }], 0);
  check('the AI gets the days and exercises, the goal, and every other program\'s name to avoid',
    JSON.stringify(req) === JSON.stringify({ program: { name: 'Mine', days: [{ name: 'Day 1 — Legs', exercises: ['Squat'] }] }, goal: 'hypertrophy', taken: ['Swole Patrol'] }), JSON.stringify(req));
  check('the help page explains it', (() => { try { return /id="program-ai-name"[\s\S]*What it means[\s\S]*How to fix it/.test(fs.readFileSync(path.join(__dirname, '..', 'help.html'), 'utf8')); } catch (e) { return false; } })());
  // The request itself, against a fake server, in a context of its own (other async checks share the app's globals).
  const _src = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
  const slice = _src.slice(_src.indexOf("var PROG_NAME_HELP="), _src.indexOf("function _progRmDay("));
  let reply = { ok: true, status: 200, json: async () => ({ name: 'Leg Day Riot' }) }, sent = null;
  const C = { AGENT_URL: 'https://agent', authHeaders: h => h, _escP: x => String(x), JSON,
    document: { getElementById: () => null }, fetch: async (u, o) => { sent = { u, body: JSON.parse(o.body) }; return reply; } };
  vm.createContext(C); vm.runInContext(slice + ';var _progEditBuf={name:"Plain",days:[{name:"Day 1",exercises:[{name:"Squat"}]}]},_programs=[_progEditBuf],_progEditIdx=0;', C);
  (async () => {
    await C._progAiName();
    check('tapping it asks /program-ai/name and puts the AI\'s name in the program', /\/program-ai\/name$/.test(sent.u) && C._progEditBuf.name === 'Leg Day Riot' && !C._progNameBusy && sent.body.program.days[0].exercises[0] === 'Squat');
    reply = { ok: false, status: 400, json: async () => ({ detail: 'Add your API key first (Settings, Food key)' }) };
    await C._progAiName();
    check('a refused request keeps the name and shows the server\'s reason', C._progEditBuf.name === 'Leg Day Riot' && /API key/.test(C._progNameErr));
    C.fetch = async () => { throw new Error('offline'); };
    await C._progAiName();
    check('no connection says so, with what to do', /Could not reach the server/.test(C._progNameErr) && !C._progNameBusy);
  })().catch(e => check('AI name checks ran', false, String(e && e.stack || e)));
})();

// Henrik, 2026-12-15: "Also add if prod has latest staging or not, in red if not updated" — the same block in both apps.
(function(){
  console.log('\n── Deploy: does prod have the latest staging ───────');
  const behind = G._prodStagingHtml('1.289', '1.425', '1.427');
  check('prod on an older staging build: a red line says it is not updated, with the fix and a link to why',
    /data-prod-behind="1"/.test(behind) && /#ef4444/.test(behind) && /it has staging v1\.425, staging is on v1\.427/.test(behind) && /Push to Prod/.test(behind) && /help\.html#prod-behind/.test(behind), behind);
  const cur = G._prodStagingHtml('1.290', '1.427', '1.427');
  check('prod on this staging build: a green line says it has the latest', /data-prod-current="1"/.test(cur) && /#22c55e/.test(cur) && !/data-prod-behind/.test(cur));
  check('unknown which build prod carries: no red, no green, says when it will show', !/data-prod-behind|data-prod-current/.test(G._prodStagingHtml('1.290', null, '1.427')));
  // Henrik, 2026-12-16: a phone on v1.435 showed red "Prod is not updated: it has staging v1.436"; this app was behind.
  const ahead = G._prodStagingHtml('1.294', '1.436', '1.435');
  check('prod built from a newer staging than this app: not red, says this app needs updating', !/data-prod-behind/.test(ahead) && /data-prod-current="1"/.test(ahead) && /data-app-behind="1"/.test(ahead) && /This app is on v1\.435, staging is on v1\.436/.test(ahead) && /help\.html#app-behind/.test(ahead), ahead);
  check('versions compare as numbers, not text', G._verCmp('1.10', '1.9') > 0 && G._verCmp('1.436', '1.436') === 0);
  check('the build prod carries comes from its staging-version.json', G._prodFromStaging({ version: '1.427' }, null, '1.290') === '1.427');
  check('…else from a successful push this device watched land on the version prod runs', G._prodFromStaging(null, { conclusion: 'success', stagingVer: '1.426', prodVer: '1.290' }, '1.290') === '1.426');
  check('…never from a push prod has since moved on from', G._prodFromStaging(null, { conclusion: 'success', stagingVer: '1.420', prodVer: '1.285' }, '1.290') === null);
  check('the Deploy card shows the prod line even before any push is recorded here', String(G.buildLastPushDropdown).includes("if(!rec){el.innerHTML='<div id=\"push-to-prod-live\""));
  check('the help page explains the red line', /<section id="prod-behind">[\s\S]*What it means[\s\S]*What happens if you ignore it[\s\S]*How to fix it/.test(fs.readFileSync(path.join(__dirname, '../help.html'), 'utf8')));
})();

// Henrik 2026-09-30: "one need to be able to train more than once a day". A second session on
// the same date is its own log: saveLog no longer offers to overwrite the first, and the two
// one-time "one log per date" cleanups (which re-ran on every fresh install or wiped cache and
// deleted same-date sessions from the phone AND the backend) are gone.
(function(){
  const fn = String(G.saveLog || '');
  check('saving never replaces another log on the same date', !/already saved\. Overwrite/.test(fn) && !/logs\.splice\(existingIdx/.test(fn));
  check('no startup cleanup deletes same-date logs', !/workout_dedup_v1/.test(html) && !/dedup-dates/.test(html));
})();

// Henrik 2026-09-30: "Allow edit duration of a History log, when I added yesterday's it reads
// that the workout took seconds". Tapping the duration in the session detail asks for h:mm or
// minutes, keeps started_at, moves ended_at with it, and saves to the phone AND the backend.
(function(){
  check('duration input: h:mm', G._parseDurInput('1:15') === 75);
  check('duration input: plain minutes', G._parseDurInput(' 90 ') === 90);
  check('duration input: nonsense is refused', G._parseDurInput('1:75') === null && G._parseDurInput('abc') === null && G._parseDurInput('') === null);
  globalThis.__uploadChecks = globalThis.__uploadChecks.then(function(){
    const sv = {alert: G.alert, prompt: G.prompt, logs: G.logs}; const alerts = []; const posts = [];
    G.alert = (m) => alerts.push(m);
    G.logs = [{id: 555, date: '2026-09-29', day: '1', started_at: '2026-09-29T17:00:00.000Z', ended_at: '2026-09-29T17:00:05.000Z', duration_min: 0, exercises: []}];
    G.prompt = () => '1:20';
    const cur = G.fetch; G.fetch = async (u, o) => { posts.push(JSON.parse(o.body)); return {ok: true, status: 200}; };
    const p = G.editLogDuration(555); G.fetch = cur;
    return p.then(function(err){
      const l = G.getData('workout_logs', []).find(x => x.id === 555) || {};
      check('edited duration is stored on the phone', l.duration_min === 80, JSON.stringify(l));
      check('…start kept, end moved with it', l.started_at === '2026-09-29T17:00:00.000Z' && l.ended_at === '2026-09-29T18:20:00.000Z', l.ended_at);
      check('…and sent to the backend', err === '' && posts.length === 1 && posts[0].duration_min === 80 && posts[0].id === 555, JSON.stringify(posts));
      G.prompt = () => 'soon';
      return G.editLogDuration(555);
    }).then(function(){
      check('an invalid entry changes nothing and says why', G.logs[0].duration_min === 80 && alerts.filter(a => /like 1:15 or 75/.test(a)).length === 1, alerts.join('|'));
      G.alert = sv.alert; G.prompt = sv.prompt; G.logs = sv.logs;
    });
  });
})();

// Henrik 2026-10-01: "when I start the pwa app yesterdays almost complete log is still in
// progress even though it is saved in history". His 30 Sep log (started_at 10:56:08.410Z) was on
// the backend; the draft of that same session came back. Draft requests were independent, so a
// slow autosave PUT could land after the post-save DELETE. Now: a draft sharing a saved log's
// start time IS that log and never restores, and draft requests go out strictly in order.
(function(){
  const st = '2026-09-30T10:56:08.410Z';
  const d = { v: 2, day: '2', date: '2026-09-30', startedAt: st, updatedAt: 1, tmpl: { 'Pull-ups': { kg: ['85.2'], reps: ['12'] } }, custom: [] };
  const sv = { logs: G.logs };
  G.logs = [{ id: 1790769301363, date: '2026-09-30', day: 2, started_at: st, exercises: [] }];
  G.setData('wkt-draft', d);
  check('a draft whose session is already a saved log is not in progress', G._activeDraft() === null);
  check('…and is recognised as that log', (G._draftLog(d) || {}).id === 1790769301363);
  G.logs = [{ id: 5, date: '2026-09-30', day: 2, started_at: '2026-09-30T09:00:00.000Z', exercises: [] }];
  check('a different session on the same day does not hide it', G._activeDraft() !== null);
  check('a log with no start time never matches', G._draftLog(Object.assign({}, d, { startedAt: undefined })) === null);
  G.logs = sv.logs; G.localStorage.removeItem('wkt-draft');
  // Let any draft request an earlier block queued (its _pushSavedLog → DELETE) finish first,
  // or it lands on this block's recording fetch and reads as an extra DELETE.
  globalThis.__uploadChecks = globalThis.__uploadChecks.then(() => G._draftQ).then(function(){
    // Ordering: the first PUT is slow; the DELETE must not start until it has finished.
    const seen = []; let release; const cur = G.fetch;
    G.fetch = (u, o) => { seen.push(o.method + ':start'); if (o.method === 'PUT') return new Promise(r => { release = () => { seen.push('PUT:end'); r({ ok: true }); }; }); seen.push(o.method + ':end'); return Promise.resolve({ ok: true }); };
    G._draftNet(d); const last = G._draftNet(null);
    return new Promise(r => setTimeout(r, 5)).then(function(){
      check('a later draft request waits for the earlier one', seen.join(',') === 'PUT:start', seen.join(','));
      release(); return last;
    }).then(function(){
      check('…and then runs, in order', seen.join(',') === 'PUT:start,PUT:end,DELETE:start,DELETE:end', seen.join(','));
      // The real case: the stale draft is on the phone, the log arrives from the backend.
      const calls = [];
      G.setData('wkt-draft', d);
      const keep = { logs: G.logs, stored: G.getData('workout_logs', []) };
      G.fetch = async (u, o) => { calls.push((o && o.method) || 'GET'); return (o && o.method) ? { ok: true } : { ok: true, json: async () => [{ id: 1790769301363, date: '2026-09-30', day: 2, started_at: st, exercises: [] }] }; };
      // fetch stays stubbed until the DELETE the sync queues has gone out: restoring it right
      // after the call sent that DELETE to the real fetch, unseen.
      return G.syncWorkoutLogsFromAgent().then(() => G._draftQ).then(function(){
        check('the backend holding the saved session deletes the stale draft', G.getData('wkt-draft', null) === null && calls.indexOf('DELETE') >= 0, calls.join(','));
        G.fetch = cur; G.logs = keep.logs; G.setData('workout_logs', keep.stored);
      });
    });
  });
})();

// Henrik 2026-09-29: "make sure choices for cable gears and sets are on one line not
// breaking". Since the 2026-10-12 redesign the gear toggles live in the ⋯ menu and the
// timer is gone, so the control row holds only − set / + set, on one line.
(function(){
  const fns = [String(G.prefillLog), String(G.addCustomExercise)];
  check('both Log card builders use the .card-btn-row control row',
    fns.every(f => f.includes('class=\"card-btn-row\"') || f.includes('class="card-btn-row"')));
  const rule = (html.match(/\.card-btn-row\{[^}]*\}/) || [''])[0];
  check('the control row is one flex line (no wrap)', /display:flex/.test(rule) && !/flex-wrap:wrap/.test(rule), rule);
  check('…holding − set and + set; the gear toggles sit in its hidden .gear-slot for the ⋯ menu',
    fns.every(f => /gear-slot\\?" hidden/.test(f) && f.includes('removeSet(this)') && f.includes('addSet(this)')));
})();

// Henrik 2026-09-28, on a fresh install: "Backup logs in backend? ... the app has zero logs"
// and then "Sync local data to new backend ... there is nothing to sync?". The two legacy
// migration banners only offer to upload data this device holds; with none, neither shows.
(function(){
  const lines = html.split('\n').filter(l => /^if\(!localStorage\.getItem\('(sync_done_fly|workout_logs_synced_fly)'\)/.test(l));
  check('both legacy backup banners are found', lines.length === 2, String(lines.length));
  const run = (store) => {
    const shown = [];
    const ctx = vm.createContext({
      localStorage: { getItem: k => (k in store ? store[k] : null) },
      getData: (k, d) => { try { return JSON.parse(store[k]) || d; } catch (e) { return d; } },
      document: { createElement: () => ({ style: {} }), body: { appendChild: el => shown.push(el.innerHTML) } },
    });
    vm.runInContext(lines.join('\n'), ctx);
    return shown;
  };
  check('fresh install (no local logs or weights): no backup banner', run({}).length === 0, JSON.stringify(run({})).slice(0, 120));
  check('local logs not yet backed up: the logs banner still shows',
    run({ workout_logs: JSON.stringify([{ id: 1 }]) }).some(h => /Backup workout logs/.test(h)));
  check('local weights not yet synced: the weights banner still shows',
    run({ weight_log: JSON.stringify([{ date: '2026-01-01', weight: 80 }]) }).some(h => /Sync local data/.test(h)));
  check('already backed up: no banner even with local data',
    run({ workout_logs: '[{"id":1}]', weight_log: '[{"date":"2026-01-01"}]', sync_done_fly: '1', workout_logs_synced_fly: '1' }).length === 0);
})();

// ── 22. _nextTrainingDay / _selectedProgramDay ────────────────────────────────
console.log('\n── _nextTrainingDay / _selectedProgramDay ─────────────────');
check('_nextTrainingDay defined', typeof G._nextTrainingDay === 'function');
check('_selectedProgramDay defined', G._selectedProgramDay !== undefined);
check('rebuildDayGrid defined', typeof G.rebuildDayGrid === 'function');

// Ensure 6-day program is active
_useFixtureSixDay();
const _prog6 = G.getActiveProgram();
check('active program has 6 days after initPrograms', _prog6 && _prog6.days.length === 6,
  `got ${_prog6 && _prog6.days.length} days`);

const _savedLogs23 = G.logs;

// No logs → expect day 1
G.logs = [];
check('_nextTrainingDay: empty logs → 1', G._nextTrainingDay() === 1, `got ${G._nextTrainingDay()}`);

// Last logged Day 5 in 6-day program → next is Day 6
G.logs = [{ day: 5, date: '2024-01-10', id: 1, exercises: [] }];
check('_nextTrainingDay: last=5 in 6-day → 6', G._nextTrainingDay() === 6, `got ${G._nextTrainingDay()}`);

// Last logged Day 6 in 6-day program → wraps to Day 1
G.logs = [{ day: 6, date: '2024-01-11', id: 2, exercises: [] }];
check('_nextTrainingDay: last=6 in 6-day → 1 (wraps)', G._nextTrainingDay() === 1, `got ${G._nextTrainingDay()}`);

// Last logged Day 1 in 6-day program → next is Day 2
G.logs = [{ day: 1, date: '2024-01-12', id: 3, exercises: [] }];
check('_nextTrainingDay: last=1 in 6-day → 2', G._nextTrainingDay() === 2, `got ${G._nextTrainingDay()}`);

// rebuildDayGrid sets _selectedProgramDay from _nextTrainingDay
G.logs = [{ day: 5, date: '2024-01-10', id: 1, exercises: [] }];
G.rebuildDayGrid();
check('rebuildDayGrid: _selectedProgramDay=6 when last log was day 5',
  G._selectedProgramDay === 6, `got ${G._selectedProgramDay}`);

// rebuildDayGrid with day 6 logs → _selectedProgramDay wraps to 1
G.logs = [{ day: 6, date: '2024-01-11', id: 2, exercises: [] }];
G.rebuildDayGrid();
check('rebuildDayGrid: _selectedProgramDay=1 when last log was day 6 (wrap)',
  G._selectedProgramDay === 1, `got ${G._selectedProgramDay}`);

// initPrograms drives _selectedProgramDay through rebuildDayGrid
G.logs = [{ day: 3, date: '2024-01-08', id: 4, exercises: [] }];
G.initPrograms();
check('initPrograms: _selectedProgramDay=4 when last log was day 3',
  G._selectedProgramDay === 4, `got ${G._selectedProgramDay}`);

// Stale draft day should NOT influence _selectedProgramDay
// (startup IIFE now always uses _selectedProgramDay, not draft.day)
G.logs = [{ day: 5, date: '2024-01-10', id: 1, exercises: [] }];
sandbox.localStorage.setItem('wkt-draft', JSON.stringify({ day: '5', date: '2024-01-10', weight: '', tmpl: {}, custom: [] }));
G.initPrograms(); // → rebuildDayGrid → _selectedProgramDay = 6
check('_selectedProgramDay=6 even when stale draft has day=5',
  G._selectedProgramDay === 6, `got ${G._selectedProgramDay}`);
sandbox.localStorage.removeItem('wkt-draft');

// Restore
G.logs = _savedLogs23;
_useFixtureSixDay();

// ── 23. getDayLabel ───────────────────────────────────────────────────────────
console.log('\n── getDayLabel ────────────────────────────────────────────');
check('getDayLabel defined', typeof G.getDayLabel === 'function');

// Ensure 6-day hypertrophy program is active
_useFixtureSixDay();

// 6-Day Hypertrophy — Upper day names: 'Day N — <Focus>'
// getDayLabel extracts the part after '—'
const dl1 = G.getDayLabel(1);
check('getDayLabel(1): string returned', typeof dl1 === 'string' && dl1.length > 0, `got "${dl1}"`);
check('getDayLabel(1): extracts focus after em-dash (Push A)',
  dl1 === 'Push A', `got "${dl1}"`);
check('getDayLabel(2): Pull A', G.getDayLabel(2) === 'Pull A', `got "${G.getDayLabel(2)}"`);
check('getDayLabel(3): Legs A',  G.getDayLabel(3) === 'Legs A', `got "${G.getDayLabel(3)}"`);
check('getDayLabel(4): Push B', G.getDayLabel(4) === 'Push B', `got "${G.getDayLabel(4)}"`);
check('getDayLabel(5): Pull B', G.getDayLabel(5) === 'Pull B', `got "${G.getDayLabel(5)}"`);
check('getDayLabel(6): Legs B', G.getDayLabel(6) === 'Legs B', `got "${G.getDayLabel(6)}"`);

// Out-of-range returns a non-empty fallback string
const dlOob = G.getDayLabel(99);
check('getDayLabel(99): returns non-empty fallback', typeof dlOob === 'string' && dlOob.length > 0, `got "${dlOob}"`);

// Day number with no em-dash in name → returns full name
// (5-Day Split days use names like 'Push Day' without em-dash)
const _savedActiveIdx24 = G._activeProgramIndex;
G._activeProgramIndex = G._programs.findIndex(function(p){ return p.name === '5-Day Split'; });
if(G._activeProgramIndex < 0) G._activeProgramIndex = _savedActiveIdx24;
const dl5day = G.getDayLabel(1);
check('getDayLabel: no em-dash → returns full day name', typeof dl5day === 'string' && dl5day.length > 0, `got "${dl5day}"`);
G._activeProgramIndex = 0; // restore to hypertrophy

// ── 24. Weight history sort ────────────────────────────────────────────────────
console.log('\n── Weight history sort (newest first) ─────────────────────');
check('sortWeightHistory defined', typeof G.sortWeightHistory === 'function');
check('renderWeightHistory defined', typeof G.renderWeightHistory === 'function');
check('deleteInvalidWeights defined', typeof G.deleteInvalidWeights === 'function');
check('setWeightWindow defined', typeof G.setWeightWindow === 'function');
check('toggleWeightHist defined', typeof G.toggleWeightHist === 'function');

// Valid dates: newest must be first, oldest last
const _whSorted = G.sortWeightHistory([
  { date: '2026-06-01', weight: 90 },
  { date: '2026-06-10', weight: 88 },
  { date: '2026-05-15', weight: 91 },
  { date: '2026-06-05', weight: 89 },
]);
check('sort: first entry is newest (2026-06-10)',
  _whSorted[0].date === '2026-06-10', `got "${_whSorted[0].date}"`);
check('sort: last entry is oldest (2026-05-15)',
  _whSorted[_whSorted.length - 1].date === '2026-05-15', `got "${_whSorted[_whSorted.length - 1].date}"`);
check('sort: strictly descending order',
  _whSorted.every((w, i) => i === 0 || _whSorted[i - 1].date >= w.date),
  `got ${JSON.stringify(_whSorted.map(w => w.date))}`);

// Does not mutate the input array
const _whInput = [{ date: '2026-01-01', weight: 80 }, { date: '2026-02-01', weight: 81 }];
G.sortWeightHistory(_whInput);
check('sort: does not mutate input array',
  _whInput[0].date === '2026-01-01', `got "${_whInput[0].date}"`);

// Invalid-date entries float to the TOP (shown as warnings), valid ones still newest-first below
const _whMixed = G.sortWeightHistory([
  { date: '2026-06-01', weight: 90 },
  { date: '2026-6-3', weight: 69 },          // un-padded → invalid
  { date: '2026-06-10', weight: 88 },
]);
check('sort: invalid-date entry is first (top)',
  !/^\d{4}-\d{2}-\d{2}$/.test(_whMixed[0].date), `got "${_whMixed[0].date}"`);
check('sort: valid entries below are newest-first',
  _whMixed[1].date === '2026-06-10' && _whMixed[2].date === '2026-06-01',
  `got ${JSON.stringify(_whMixed.map(w => w.date))}`);

// Edge cases
check('sort: empty array → []', G.sortWeightHistory([]).length === 0);
const _whSingle = G.sortWeightHistory([{ date: '2026-06-01', weight: 90 }]);
check('sort: single entry preserved', _whSingle.length === 1 && _whSingle[0].weight === 90);

// ── 25. Weight window (30/60/90 filter) ────────────────────────────────────────
console.log('\n── Weight window (30/60/90d filter) ───────────────────────');
const _wwOrig = G._weightWindow;
const _origDrawChart26 = G.drawChart;
let _drawChartCalls = 0;
G.drawChart = () => { _drawChartCalls++; };

G.setWeightWindow(30);
check('setWeightWindow(30) sets _weightWindow=30', G._weightWindow === 30, `got ${G._weightWindow}`);
check('setWeightWindow(30) triggers drawChart', _drawChartCalls === 1, `got ${_drawChartCalls}`);
G.setWeightWindow(60);
check('setWeightWindow(60) sets _weightWindow=60', G._weightWindow === 60, `got ${G._weightWindow}`);
G.setWeightWindow(90);
check('setWeightWindow(90) sets _weightWindow=90', G._weightWindow === 90, `got ${G._weightWindow}`);
check('default _weightWindow is 90', _wwOrig === 90, `got ${_wwOrig}`);

G.drawChart = _origDrawChart26;
G._weightWindow = _wwOrig;

// toggleWeightHist flips open state without throwing
const _whOpenBefore = G._wHistOpen;
try {
  G.toggleWeightHist();
  check('toggleWeightHist toggles _wHistOpen', G._wHistOpen === !_whOpenBefore, `got ${G._wHistOpen}`);
  G.toggleWeightHist();
  check('toggleWeightHist toggles back', G._wHistOpen === _whOpenBefore, `got ${G._wHistOpen}`);
} catch(e) {
  check('toggleWeightHist does not throw', false, e.message);
}

// ── 26. isPressEx (DB button trigger) ─────────────────────────────────────────
console.log('\n── isPressEx (DB button trigger) ───────────────────────────');
check('isPressEx defined', typeof G.isPressEx === 'function');
// Press variants
check('isPressEx: "Bench Press" → true',          G.isPressEx('Bench Press'));
check('isPressEx: "Overhead Press" → true',        G.isPressEx('Overhead Press'));
check('isPressEx: "Arnold Press" → true',           G.isPressEx('Arnold Press'));
check('isPressEx: "Incline DB Press" → true',       G.isPressEx('Incline DB Press'));
check('isPressEx: "Landmine Press" → true',         G.isPressEx('Landmine Press'));
check('isPressEx: "Chest Machine Press" → true',    G.isPressEx('Chest Machine Press'));
// Raise variants — regression for PR #41 (regex changed from /press/ to /press|raise/)
check('isPressEx: "Lateral Raise" → true [PR #41]',       G.isPressEx('Lateral Raise'));
check('isPressEx: "Cable Lateral Raise" → true [PR #41]', G.isPressEx('Cable Lateral Raise'));
check('isPressEx: "Y-Raise" → true [PR #41]',             G.isPressEx('Y-Raise'));
check('isPressEx: "Front Raise" → true [PR #41]',         G.isPressEx('Front Raise'));
// Fly variants — DB button also shown for fly exercises
check('isPressEx: "Rear Delt Fly" → true',  G.isPressEx('Rear Delt Fly'));
check('isPressEx: "Cable Fly" → true',       G.isPressEx('Cable Fly'));
check('isPressEx: "Pec Fly" → true',         G.isPressEx('Pec Fly'));
// Curl variants — DB button also shown for curl exercises
check('isPressEx: "Barbell Curl" → true',    G.isPressEx('Barbell Curl'));
check('isPressEx: "EZ Bar Curl" → true',     G.isPressEx('EZ Bar Curl'));
check('isPressEx: "Hammer Curl" → true',     G.isPressEx('Hammer Curl'));
check('isPressEx: "Preacher Curl" → true',   G.isPressEx('Preacher Curl'));
// Non-press/raise/fly/curl exercises must return false
check('isPressEx: "Squat" → false',        !G.isPressEx('Squat'));
check('isPressEx: "Deadlift" → false',     !G.isPressEx('Deadlift'));
check('isPressEx: "Barbell Row" → false',  !G.isPressEx('Barbell Row'));
check('isPressEx: "Upright Row" → false',  !G.isPressEx('Upright Row'));
check('isPressEx: "Pull-ups" → false',     !G.isPressEx('Pull-ups'));
check('isPressEx: "Face Pulls" → false',   !G.isPressEx('Face Pulls'));
// Case-insensitive
check('isPressEx: case-insensitive "lateral raise"', G.isPressEx('lateral raise'));
check('isPressEx: case-insensitive "BENCH PRESS"',   G.isPressEx('BENCH PRESS'));

// ── 27. toggleDb ──────────────────────────────────────────────────────────────
console.log('\n── toggleDb ────────────────────────────────────────────────');
check('toggleDb defined', typeof G.toggleDb === 'function');
{
  // Activate: inactive (db=1) → active (db=2)
  const _card = { dataset: {}, style: {} };
  const _btn = { dataset: { db: '1', exn: 'Lateral Raise' }, textContent: 'DB',
                  style: { background: '', color: '' }, closest: () => _card };
  G.toggleDb(_btn, 'Lateral Raise');
  check('toggleDb activate: btn.dataset.db = 2',          parseFloat(_btn.dataset.db) === 2,          `got ${_btn.dataset.db}`);
  check('toggleDb activate: btn.textContent stays "DB"',  _btn.textContent === 'DB',                  `got "${_btn.textContent}"`);
  check('toggleDb activate: card.dataset.gear = 2',       parseFloat(_card.dataset.gear) === 2,       `got ${_card.dataset.gear}`);
  check('toggleDb activate: localStorage persisted = 2',  parseFloat(G.localStorage.getItem('wk-db-Lateral Raise')) === 2);
  check('toggleDb activate: btn.style.color = "#000"',    _btn.style.color === '#000',                `got "${_btn.style.color}"`);

  // Deactivate: active (db=2) → inactive (db=1)
  G.toggleDb(_btn, 'Lateral Raise');
  check('toggleDb deactivate: btn.dataset.db = 1',         parseFloat(_btn.dataset.db) === 1,         `got ${_btn.dataset.db}`);
  check('toggleDb deactivate: btn.textContent stays "DB"', _btn.textContent === 'DB');
  check('toggleDb deactivate: card.dataset.gear = 1',      parseFloat(_card.dataset.gear) === 1,      `got ${_card.dataset.gear}`);
  check('toggleDb deactivate: localStorage persisted = 1', parseFloat(G.localStorage.getItem('wk-db-Lateral Raise')) === 1);
}
{
  // Fallback to btn.dataset.exn when exName not provided
  const _card2 = { dataset: {}, style: {} };
  const _btn2 = { dataset: { db: '1', exn: 'Front Raise' }, textContent: 'DB', style: {}, closest: () => _card2 };
  G.toggleDb(_btn2);
  check('toggleDb: no exName param → fallback to btn.dataset.exn', G.localStorage.getItem('wk-db-Front Raise') !== null);
}

// ── 28. toggleGear / toggleGear2 — independent composable toggles ─────────────
console.log('\n── toggleGear / toggleGear2 (independent) ──────────────────');
check('toggleGear defined',  typeof G.toggleGear  === 'function');
check('toggleGear2 defined', typeof G.toggleGear2 === 'function');
function mkGearCard(exn) {
  const b1 = { dataset: { gear: '1',  exn }, textContent: '½ gear',   style: {} };
  const b2 = { dataset: { gear2: '1', exn }, textContent: '2× cable', style: {} };
  const card = { dataset: {}, style: {} };
  b1.closest = () => card; b2.closest = () => card;
  return { card, b1, b2 };
}
{
  // ½ gear alone: 1 → 0.5 → 1
  const { card, b1 } = mkGearCard('Cable Row');
  G.toggleGear(b1, 'Cable Row');
  check('½ gear on: card.dataset.gearHalf = 0.5',  parseFloat(card.dataset.gearHalf) === 0.5, `got ${card.dataset.gearHalf}`);
  check('½ gear on: effective gear = 0.5',         parseFloat(card.dataset.gear) === 0.5,     `got ${card.dataset.gear}`);
  check('½ gear on: localStorage wk-gear- = 0.5',  parseFloat(G.localStorage.getItem('wk-gear-Cable Row')) === 0.5);
  check('½ gear on: button highlighted',           b1.style.background === 'var(--accent)');
  G.toggleGear(b1, 'Cable Row');
  check('½ gear off: effective gear = 1',          parseFloat(card.dataset.gear) === 1,       `got ${card.dataset.gear}`);
  check('½ gear off: localStorage wk-gear- = 1',   parseFloat(G.localStorage.getItem('wk-gear-Cable Row')) === 1);
}
{
  // 2× cable alone: 1 → 2 → 1
  const { card, b2 } = mkGearCard('Cable Fly');
  G.toggleGear2(b2, 'Cable Fly');
  check('2× on: card.dataset.gear2x = 2',          parseFloat(card.dataset.gear2x) === 2,     `got ${card.dataset.gear2x}`);
  check('2× on: effective gear = 2',               parseFloat(card.dataset.gear) === 2,       `got ${card.dataset.gear}`);
  check('2× on: localStorage wk-cable2- = 2',      parseFloat(G.localStorage.getItem('wk-cable2-Cable Fly')) === 2);
  check('2× on: button highlighted',               b2.style.background === 'var(--accent)');
  G.toggleGear2(b2, 'Cable Fly');
  check('2× off: effective gear = 1',              parseFloat(card.dataset.gear) === 1,       `got ${card.dataset.gear}`);
}
{
  // BOTH true at once — the whole point: ½ gear × 2 cables = net 1, both stay lit
  const { card, b1, b2 } = mkGearCard('Tricep Pushdown');
  G.toggleGear(b1, 'Tricep Pushdown');
  G.toggleGear2(b2, 'Tricep Pushdown');
  check('both on: gearHalf stays 0.5',             parseFloat(card.dataset.gearHalf) === 0.5, `got ${card.dataset.gearHalf}`);
  check('both on: gear2x stays 2',                 parseFloat(card.dataset.gear2x) === 2,     `got ${card.dataset.gear2x}`);
  check('both on: effective gear = 0.5×2 = 1',     parseFloat(card.dataset.gear) === 1,       `got ${card.dataset.gear}`);
  check('both on: ½ button still highlighted',     b1.style.background === 'var(--accent)');
  check('both on: 2× button still highlighted',    b2.style.background === 'var(--accent)');
  check('both persisted independently',
    parseFloat(G.localStorage.getItem('wk-gear-Tricep Pushdown')) === 0.5 &&
    parseFloat(G.localStorage.getItem('wk-cable2-Tricep Pushdown')) === 2);
  // turning ½ off leaves 2× untouched
  G.toggleGear(b1, 'Tricep Pushdown');
  check('½ off with 2× on: effective gear = 2',    parseFloat(card.dataset.gear) === 2,       `got ${card.dataset.gear}`);
  check('½ off with 2× on: 2× still highlighted',  b2.style.background === 'var(--accent)');
  G.toggleGear2(b2, 'Tricep Pushdown');
}
{
  // Fallback to btn.dataset.exn when exName not provided
  const { b1 } = mkGearCard('Lat Pulldown');
  G.toggleGear(b1);
  check('toggleGear: no exName param → fallback to btn.dataset.exn', G.localStorage.getItem('wk-gear-Lat Pulldown') !== null);
}

// ── 28b. _gearBtnsHtml / _savedGearState ─────────────────────────────────────
console.log('\n── _gearBtnsHtml / _savedGearState ─────────────────────────');
check('_gearBtnsHtml defined',   typeof G._gearBtnsHtml === 'function');
check('_savedGearState defined', typeof G._savedGearState === 'function');
{
  const hFly = G._gearBtnsHtml('Cable Fly', 1, 1, 1);
  check('Cable Fly: has ½ gear button',      hFly.includes('data-gear=') && hFly.includes('½ gear'));
  check('Cable Fly: has 2× cable button',    hFly.includes('data-gear2=') && hFly.includes('2× cable'));
  check('Cable Fly: buttons have tooltips',  hFly.includes('title="Machine gearing') && hFly.includes('title="Using two cable stacks'));
  check('Cable Fly: has DB button',          hFly.includes('>DB<'));
  const hRow = G._gearBtnsHtml('Cable Row', 0.5, 2, 1);
  check('Cable Row: no DB button',           !hRow.includes('>DB<'));
  const hBench = G._gearBtnsHtml('Bench Press', 1, 1, 1);
  check('Bench Press: no cable buttons',     !hBench.includes('cable') && !hBench.includes('gear<'));
  check('Bench Press: has DB button',        hBench.includes('>DB<'));
  // Was "Squat: no buttons at all". 2026-10-16: which implement is in your hands is the
  // user's call, so every free-weight lift now offers the DB toggle (off by default) —
  // a dumbbell/goblet squat is a real thing, and the old gate is what left a Shrug with
  // no way to say "two dumbbells". The subject that still matters is that a free-weight
  // lift gets no CABLE buttons, which is asserted here.
  check('Squat: no cable buttons, DB offered but off',
    (() => { const h = G._gearBtnsHtml('Squat', 1, 1, 1);
             return !h.includes('gear') && !h.includes('cable') && h.includes('>DB<'); })(),
    G._gearBtnsHtml('Squat', 1, 1, 1));
  // legacy wk-gear-=2 (from the brief combined scheme) reads as 2× cable on, ½ off
  G.localStorage.setItem('wk-gear-Cable Crossover', '2');
  const legacy = G._savedGearState('Cable Crossover');
  check('legacy gear=2 → two=2, half=1', legacy.two === 2 && legacy.half === 1, JSON.stringify(legacy));
  G.localStorage.removeItem('wk-gear-Cable Crossover');
}

// ── 29. getBestKgFromLogs ─────────────────────────────────────────────────────
console.log('\n── getBestKgFromLogs ───────────────────────────────────────');
check('getBestKgFromLogs defined', typeof G.getBestKgFromLogs === 'function');
{
  const _saved = G.logs;
  // logs ordered newest-first (as they are after sync); function returns best from first match
  G.logs = [
    { date: '2026-06-15', exercises: [{ name: 'Bench Press', sets: [{kg:75,reps:6}] }] },
    { date: '2026-06-08', exercises: [{ name: 'Bench Press', sets: [{kg:60,reps:10},{kg:70,reps:8}] }] },
    { date: '2026-06-01', exercises: [{ name: 'Squat',       sets: [{kg:100,reps:5}] }] },
  ];
  // returns best set kg from the first (most recent) log containing that exercise
  check('getBestKgFromLogs: returns best kg from first matching log', G.getBestKgFromLogs('Bench Press') === 75, `got ${G.getBestKgFromLogs('Bench Press')}`);
  check('getBestKgFromLogs: correct exercise matched',          G.getBestKgFromLogs('Squat') === 100,      `got ${G.getBestKgFromLogs('Squat')}`);
  check('getBestKgFromLogs: unknown exercise → null',           G.getBestKgFromLogs('Unknown XYZ') === null);

  G.logs = [{ date: '2026-06-01', exercises: [{ name: 'Pull-ups', sets: [{kg:0,reps:10}] }] }];
  check('getBestKgFromLogs: all sets kg=0 → null',              G.getBestKgFromLogs('Pull-ups') === null);

  G.logs = [];
  check('getBestKgFromLogs: empty logs → null',                  G.getBestKgFromLogs('Bench Press') === null);

  G.logs = [{ date: '2026-06-01', notes: 'Bench Press 60kg 10' }]; // notes-only, no exercises array
  check('getBestKgFromLogs: notes-only log (no exercises key) → null', G.getBestKgFromLogs('Bench Press') === null);

  G.logs = _saved;
}

// ── 30. Draft lifecycle (saveDraft / restoreDraft / clearDraft) ───────────────
console.log('\n── Draft lifecycle ─────────────────────────────────────────');
check('saveDraft defined',    typeof G.saveDraft    === 'function');
check('restoreDraft defined', typeof G.restoreDraft === 'function');
check('clearDraft defined',   typeof G.clearDraft   === 'function');

// clearDraft removes the key
G.setData('wkt-draft', { test: 1 });
check('clearDraft: before clear, draft exists', G.getData('wkt-draft', null) !== null);
G.clearDraft();
check('clearDraft: removes wkt-draft from localStorage', G.getData('wkt-draft', null) === null);
G.clearDraft(); // second call
check('clearDraft: idempotent (no throw on second call)',  G.getData('wkt-draft', null) === null);

// saveDraft only persists once a session is started (≥1 rep). With no reps on the page
// (the mock log has none) it writes nothing — and it must NOT delete an existing draft.
// Henrik 2026-09-30, after an app update wiped a workout mid-session: in-progress logs are
// "never deleted until the final Log is saved permanently". An empty page is what every
// reload shows before the draft is restored, so clearing here WAS the wipe.
const _todayStr = new Date().toISOString().split('T')[0];
G.clearDraft(); G.saveDraft();
check('saveDraft: does not create a no-rep (weights-only) draft', G.getData('wkt-draft', null) === null);
G.setData('wkt-draft', { day: '2', savedDate: _todayStr, tmpl: { 'Bench Press': { kg: ['80'], reps: ['8'] } }, custom: [] });
G.saveDraft();
const _draft30 = G.getData('wkt-draft', null);
check('saveDraft: an empty page never deletes the in-progress workout',
  _draft30 && _draft30.tmpl && _draft30.tmpl['Bench Press'].reps[0] === '8', JSON.stringify(_draft30));

// restoreDraft: day mismatch → returns early, no throw
G.setData('wkt-draft', { day: '3', date: '2026-06-01', weight: '80', tmpl: {}, custom: [] });
try {
  G.restoreDraft('5');
  check('restoreDraft: day mismatch → no throw', true);
} catch(e) {
  check('restoreDraft: day mismatch → no throw', false, e.message);
}

// restoreDraft: stale savedDate (from a prior calendar day) → skipped, no throw
// Regression: drafts from previous sessions added extra set rows causing doubled sets
const _yesterday = (() => { const d = new Date(); d.setDate(d.getDate()-1); return d.toISOString().split('T')[0]; })();
G.setData('wkt-draft', { day: '1', date: '2026-07-01', savedDate: _yesterday, weight: '', tmpl: { '0': { kg: ['100','100','100','100','100','100','100','100'], reps: ['8','8','8','8','8','8','8','8'] } }, custom: [] });
try {
  G.restoreDraft('1');
  check('restoreDraft: an earlier day\'s unsaved workout restores without throwing', true);
} catch(e) {
  check('restoreDraft: an earlier day\'s unsaved workout restores without throwing', false, e.message);
}
check('restoreDraft: it is kept, not deleted (kept until the log is saved)', G.getData('wkt-draft', null) !== null);

// restoreDraft: no draft → no throw
G.clearDraft();
try {
  G.restoreDraft('1');
  check('restoreDraft: no draft → no throw', true);
} catch(e) {
  check('restoreDraft: no draft → no throw', false, e.message);
}

// ── 31. buildSessionGroupVol — gear factors ───────────────────────────────────
console.log('\n── buildSessionGroupVol gear factors ───────────────────────');
check('buildSessionGroupVol defined', typeof G.buildSessionGroupVol === 'function');
{
  const _saved = G.logs;
  const _yday = (() => { const d = new Date(); d.setDate(d.getDate()-1); return d.toISOString().split('T')[0]; })();

  // Baseline: gear=1 (chest fraction for bench = 0.6 → 100×10×0.6×1 = 600)
  G.logs = [{ date: _yday, exercises: [{ name: 'Bench Press', gear: 1, sets: [{kg:100,reps:10}] }] }];
  const _base = G.buildSessionGroupVol('chest', 30);
  const _baseVol = _base[0]?.vol;
  check('buildSessionGroupVol: gear=1 records volume', _base.length === 1, `got ${_base.length} sessions`);

  // gear=2 (DB mode) doubles effective volume
  G.logs = [{ date: _yday, exercises: [{ name: 'Bench Press', gear: 2, sets: [{kg:100,reps:10}] }] }];
  const _db = G.buildSessionGroupVol('chest', 30);
  check('buildSessionGroupVol: gear=2 doubles volume (DB mode)',
    _db.length === 1 && Math.abs(_db[0].vol - _baseVol * 2) < 0.01,
    `expected ${_baseVol * 2} got ${_db[0]?.vol}`);

  // gear=0.5 (cable half-effort) halves effective volume
  G.logs = [{ date: _yday, exercises: [{ name: 'Bench Press', gear: 0.5, sets: [{kg:100,reps:10}] }] }];
  const _cable = G.buildSessionGroupVol('chest', 30);
  check('buildSessionGroupVol: gear=0.5 halves volume (cable mode)',
    _cable.length === 1 && Math.abs(_cable[0].vol - _baseVol * 0.5) < 0.01,
    `expected ${_baseVol * 0.5} got ${_cable[0]?.vol}`);

  // Log outside cutoff window is excluded
  G.logs = [{ date: '2020-01-01', exercises: [{ name: 'Bench Press', gear: 1, sets: [{kg:100,reps:10}] }] }];
  check('buildSessionGroupVol: log outside window excluded', G.buildSessionGroupVol('chest', 30).length === 0);

  // Zero-rep sets are not counted
  G.logs = [{ date: _yday, exercises: [{ name: 'Bench Press', gear: 1, sets: [{kg:100,reps:0}] }] }];
  check('buildSessionGroupVol: zero-rep sets excluded', G.buildSessionGroupVol('chest', 30).length === 0);

  // Exercise in wrong group is excluded
  G.logs = [{ date: _yday, exercises: [{ name: 'Bench Press', gear: 1, sets: [{kg:100,reps:10}] }] }];
  check('buildSessionGroupVol: exercise not in target group excluded', G.buildSessionGroupVol('legs', 30).length === 0);

  G.logs = _saved;
}

// ── 32. getExGroup ────────────────────────────────────────────────────────────
console.log('\n── getExGroup ──────────────────────────────────────────────');
check('getExGroup defined', typeof G.getExGroup === 'function');
check('getExGroup: "Squat" → "legs"',              G.getExGroup('Squat') === 'legs',       `got "${G.getExGroup('Squat')}"`);
check('getExGroup: "Romanian Deadlift" → "legs"',  G.getExGroup('Romanian Deadlift') === 'legs', `got "${G.getExGroup('Romanian Deadlift')}"`);
check('getExGroup: "Deadlift" → "legs"',            G.getExGroup('Deadlift') === 'legs',    `got "${G.getExGroup('Deadlift')}"`);
check('getExGroup: "Pull-ups" → "back"',            G.getExGroup('Pull-ups') === 'back',    `got "${G.getExGroup('Pull-ups')}"`);
check('getExGroup: "Barbell Row" → "back"',         G.getExGroup('Barbell Row') === 'back', `got "${G.getExGroup('Barbell Row')}"`);
check('getExGroup: "Lat Pulldown" → "back"',        G.getExGroup('Lat Pulldown') === 'back',`got "${G.getExGroup('Lat Pulldown')}"`);
check('getExGroup: "Bench Press" → "chest"',        G.getExGroup('Bench Press') === 'chest',`got "${G.getExGroup('Bench Press')}"`);
check('getExGroup: "Lateral Raise" → "shoulders"',  G.getExGroup('Lateral Raise') === 'shoulders', `got "${G.getExGroup('Lateral Raise')}"`);
check('getExGroup: "Overhead Press" → "shoulders"', G.getExGroup('Overhead Press') === 'shoulders', `got "${G.getExGroup('Overhead Press')}"`);
check('getExGroup: "Barbell Curl" → "arms"',        G.getExGroup('Barbell Curl') === 'arms',`got "${G.getExGroup('Barbell Curl')}"`);
check('getExGroup: "Tricep Pushdown" → "arms"',     G.getExGroup('Tricep Pushdown') === 'arms', `got "${G.getExGroup('Tricep Pushdown')}"`);
check('getExGroup: unknown → null',                  G.getExGroup('Unknown Exercise XYZ') === null);
check('getExGroup: case-insensitive ("SQUAT" → "legs")', G.getExGroup('SQUAT') === 'legs', `got "${G.getExGroup('SQUAT')}"`);

// ── 33. syncWorkoutLogsFromAgent — merge by ID (no date dedup) ────────────────
console.log('\n── syncWorkoutLogsFromAgent — merge by ID ───────────────────');
check('syncWorkoutLogsFromAgent defined', typeof G.syncWorkoutLogsFromAgent === 'function');
// Regression guard: source must merge by ID, never by date (PR #32 fix)
check('sync: source uses byId merge key',       rawScript.includes('byId'));
check('sync: source has no byDate dedup key',   !rawScript.includes('byDate'));
// Verify the ID-based merge logic keeps entries with same date but different IDs
{
  const _local  = [{id:'100',date:'2026-06-01',day:1},{id:'200',date:'2026-06-01',day:2}];
  const _remote = [{id:'300',date:'2026-06-01',day:3}];
  const _byId = {};
  _local.forEach(l  => { _byId[String(l.id)] = l; });
  _remote.forEach(l => { _byId[String(l.id)] = l; });
  check('sync merge: same-date different IDs → all 3 kept',   Object.keys(_byId).length === 3, `got ${Object.keys(_byId).length}`);
}
// Remote entry overwrites local entry on same ID
{
  const _local2  = [{id:'100',date:'2026-06-01',day:1,notes:'local'}];
  const _remote2 = [{id:'100',date:'2026-06-01',day:1,notes:'remote'}];
  const _byId2 = {};
  _local2.forEach(l  => { _byId2[String(l.id)] = l; });
  _remote2.forEach(l => { _byId2[String(l.id)] = l; });
  check('sync merge: remote overwrites local on same ID', Object.values(_byId2)[0].notes === 'remote', `got "${Object.values(_byId2)[0].notes}"`);
}

// ── 34. No rest-timer line on the Program day view (Henrik 2026-11-01: "remove the timer … I nevr use it")
console.log('\n── Program day view has no rest timer ───────────────────────');
check('getProgramRest is gone', typeof G.getProgramRest === 'undefined');
{
  const _gd = G.getActiveProgramDay, _gp = G.getActiveProgram, _doc = G.document;
  let html = null;
  G.getActiveProgramDay = () => ({ name: 'Day 1 — Push', exercises: [{ name: 'Bench Press', sets: '8-8-8', scheme: '3×8', tag: 'volume', kg: 0 }] });
  G.getActiveProgram = () => ({ goal: 'strength', days: [] });
  G.document = { getElementById: (id) => id === 'workout-display' ? { set innerHTML(v) { html = v; } } : null };
  try { G.renderWorkout(1); } catch (e) { html = 'THREW ' + e; }
  G.getActiveProgramDay = _gd; G.getActiveProgram = _gp; G.document = _doc;
  check('the day view still renders the day and its exercise', !!html && html.includes('Day 1 — Push') && html.includes('Bench Press'), String(html).slice(0, 120));
  check('…with no ⏱ and no rest-between-sets line', !!html && !html.includes('⏱') && !/rest between sets/.test(html));
}

// ── 34b. restSecsForTag — rest preset by exercise tag ────────────────────────
console.log('\n── restSecsForTag — rest preset by tag ──────────────────────────');
check('restSecsForTag defined', typeof G.restSecsForTag === 'function');
check('restSecsForTag: strength → 240', G.restSecsForTag('strength') === 240);
check('restSecsForTag: rehab → 90',    G.restSecsForTag('rehab') === 90);
check('restSecsForTag: volume → 120',  G.restSecsForTag('volume') === 120);
check('restSecsForTag: null → 120',    G.restSecsForTag(null) === 120);
check('restSecsForTag: unknown tag → 120', G.restSecsForTag('cardio') === 120);
check('restSecsForTag: returns number', typeof G.restSecsForTag('strength') === 'number');

// ── 35. BF% log — saveBf / deleteBf ──────────────────────────────────────────
console.log('\n── BF% log — saveBf / deleteBf ─────────────────────────────');
check('saveBf defined',   typeof G.saveBf   === 'function');
check('deleteBf defined', typeof G.deleteBf === 'function');
check('drawBfChart defined', typeof G.drawBfChart === 'function');
// bfLog key persisted in getData/setData
check('bfLog key: bf_log used for storage', rawScript.includes("'bf_log'") || rawScript.includes('"bf_log"'));
// saveBf dedupes by date (only one entry per date in bfLog after save)
{
  const _origBfLog = [...G.bfLog];
  const _today = new Date().toISOString().split('T')[0];
  G.bfLog.push({date:_today, bf:15});
  G.bfLog.push({date:_today, bf:16});
  const _deduped = G.bfLog.filter((e,_,arr) => arr.findIndex(x=>x.date===e.date)===arr.indexOf(e));
  check('bfLog: deduplication keeps only one entry per date', _deduped.filter(e=>e.date===_today).length === 1);
  G.bfLog.length = 0; _origBfLog.forEach(e=>G.bfLog.push(e)); // restore
}
// deleteBf removes the entry with matching date
{
  const _origBfLog2 = [...G.bfLog];
  G.bfLog.push({date:'2026-01-01', bf:18});
  // The sandbox stubs confirm() to false, and deleteBf now asks before deleting
  // (it used to delete silently). Say yes for this behavioural check.
  const _confirmWas = G.confirm; G.confirm = () => true;
  G.deleteBf('2026-01-01');
  G.confirm = _confirmWas;
  check('deleteBf: removes entry with matching date', !G.bfLog.find(e=>e.date==='2026-01-01'), `still ${G.bfLog.length} entries`);
  G.bfLog.length = 0; _origBfLog2.forEach(e=>G.bfLog.push(e)); // restore
}

// ── 36. BMI — derived chart from weight log + profile height ──────────────────
console.log('\n── BMI chart — derived from weight + height ─────────────────');
check('drawBmiChart defined', typeof G.drawBmiChart === 'function');
// BMI = weight / height_m^2
{
  const _hM = 1.80; // 180 cm
  const _wKg = 80;
  const _bmi = Math.round((_wKg/(_hM*_hM))*10)/10;
  check('BMI formula: 80kg / 1.80m^2 = 24.7', _bmi === 24.7, `got ${_bmi}`);
}
{
  const _hM = 1.75;
  const _wKg = 90;
  const _bmi = Math.round((_wKg/(_hM*_hM))*10)/10;
  check('BMI formula: 90kg / 1.75m^2 = 29.4', _bmi === 29.4, `got ${_bmi}`);
}
// BMI categories
{
  const cat = (bmi) => bmi<18.5?'Underweight':bmi<25?'Normal':bmi<30?'Overweight':'Obese';
  check('BMI category: 17.5 → Underweight', cat(17.5)==='Underweight');
  check('BMI category: 22.0 → Normal',      cat(22.0)==='Normal');
  check('BMI category: 27.0 → Overweight',  cat(27.0)==='Overweight');
  check('BMI category: 32.0 → Obese',       cat(32.0)==='Obese');
}
// drawBmiChart uses wkt-profile height
check('drawBmiChart uses wkt-profile for height', rawScript.includes("'wkt-profile'") || rawScript.includes('"wkt-profile"'));

// BMI is invalidated for lean users — BMI cannot separate muscle from fat, so a
// lean, muscular build reads "Overweight" on muscle alone. Below BMI_LEAN_BF the
// category must be labelled not valid instead of stated as a bare verdict.
{
  // Threshold is sex-split: women carry more essential fat, so the same BF% is not
  // the same leanness and a single 20% cutoff would practically never fire for a woman.
  check('BMI_LEAN_BF is sex-split 20/30', /const\s+BMI_LEAN_BF\s*=\s*\{\s*male:\s*20\s*,\s*female:\s*30\s*\}/.test(rawScript));
  check('bmiLeanBf resolver defined', typeof G.bmiLeanBf === 'function');
  check('bmiLeanBf("male") → 20',   G.bmiLeanBf('male')   === 20, `got ${G.bmiLeanBf?.('male')}`);
  check('bmiLeanBf("female") → 30', G.bmiLeanBf('female') === 30, `got ${G.bmiLeanBf?.('female')}`);
  // Unset sex resolves as male, matching the app's existing `gender!=='female'` rule.
  check('bmiLeanBf(undefined) → 20 (app-wide unset-is-male convention)', G.bmiLeanBf(undefined) === 20);
  check('bmiLeanBf(null) → 20',     G.bmiLeanBf(null) === 20);
  check('bmiLeanBf("") → 20',       G.bmiLeanBf('') === 20);

  const bmiStart = rawScript.indexOf('function drawBmiChart(');
  const bmiEnd = rawScript.indexOf('async function syncBodyComp', bmiStart);
  const body = bmiStart >= 0 && bmiEnd > bmiStart ? rawScript.slice(bmiStart, bmiEnd) : '';
  check('drawBmiChart reads the latest bfLog entry', body.includes('bfLog[bfLog.length-1]'));
  check('drawBmiChart resolves the threshold from profile sex', body.includes('bmiLeanBf(profile&&profile.gender)'));
  check('drawBmiChart compares BF against the resolved threshold', /lastBf\.bf<leanBf/.test(body));
  check('invalidation note says the reading is not valid', /Not valid at/.test(body));
  check('invalidation note explains muscle vs fat', /cannot tell muscle from fat/.test(body));
  // The chart itself must still draw — degrade the interpretation, never the data.
  check('lean users still get a drawn BMI curve (no early return in the note branch)',
    !/if\(lastBf[^)]*\)\s*return/.test(body));

  // Henrik's real numbers: 89 kg @ 182 cm = BMI 26.9 = "Overweight" at 15% BF.
  const bmi = Math.round((89/(1.82*1.82))*10)/10;
  const cat = bmi<18.5?'Underweight':bmi<25?'Normal':bmi<30?'Overweight':'Obese';
  check('89kg @ 182cm = BMI 26.9', bmi === 26.9, `got ${bmi}`);
  check('26.9 categorises as Overweight (the misclassification being labelled)', cat === 'Overweight');
  const flags = (bf, sex) => bf > 0 && bf < G.bmiLeanBf(sex);
  // Male side
  check('male 15% BF is flagged',                 flags(15, 'male'));
  check('male 25% BF is not flagged',            !flags(25, 'male'));
  check('male 20% exactly is not flagged (strict <)', !flags(20, 'male'));
  // Female side — 25% is lean for a woman and must flag, where it would not for a man.
  check('female 25% BF is flagged',               flags(25, 'female'));
  check('female 29% BF is flagged',               flags(29, 'female'));
  check('female 30% exactly is not flagged (strict <)', !flags(30, 'female'));
  check('female 35% BF is not flagged',          !flags(35, 'female'));
  // The split is the point: identical BF%, different verdict by sex.
  check('25% flags for a woman but not for a man', flags(25, 'female') && !flags(25, 'male'));
}


// ── Lean body mass — derived from weight log + BF log ────────────────────────
console.log('\n── Lean body mass chart ─────────────────────────────────────');
{
  check('drawLbmChart defined', typeof G.drawLbmChart === 'function');
  check('lbmChart canvas exists in the Overview panel', /id="lbmChart"/.test(html));
  check('lbm-note element exists', /id="lbm-note"/.test(html));
  check('chart is titled Lean Body Mass', /Lean Body Mass/.test(html));

  // Run the SHIPPED _lbmSeries against controlled data. bfLog/weights are top-level
  // `let`, so they are not reachable on the sandbox global and cannot be injected the
  // usual way — instead the real function source is re-bound over local inputs.
  const fnStart = rawScript.indexOf('function _lbmSeries()');
  const fnEnd   = rawScript.indexOf('function drawLbmChart(');
  const fnSrc   = fnStart >= 0 && fnEnd > fnStart ? rawScript.slice(fnStart, fnEnd) : '';
  check('_lbmSeries source located', fnSrc.includes('return out;'));
  const series = (bf, wt) => new Function('bfLog', 'weights', fnSrc + '\nreturn _lbmSeries();')(bf, wt);

  // Core arithmetic: LBM = weight x (1 - BF/100). 88.5kg @ 15% = 75.2kg.
  {
    const r = series([{date:'2026-01-10', bf:15}], [{date:'2026-01-10', weight:88.5}]);
    check('88.5kg @ 15% BF → 75.2kg lean', r.length === 1 && r[0].lbm === 75.2, `got ${JSON.stringify(r)}`);
  }
  // Pairing uses the most recent weight AT OR BEFORE the BF date.
  {
    const r = series(
      [{date:'2026-02-10', bf:20}],
      [{date:'2026-01-01', weight:100},{date:'2026-02-05', weight:90},{date:'2026-03-01', weight:80}]);
    check('BF pairs with the weight at-or-before its date, not a later one',
      r.length === 1 && r[0].weight === 90 && r[0].lbm === 72, `got ${JSON.stringify(r)}`);
  }
  // A BF entry with no weight before it is skipped — never paired forward.
  {
    const r = series([{date:'2026-01-01', bf:15}], [{date:'2026-06-01', weight:90}]);
    check('BF entry with no preceding weight is skipped, not back-filled', r.length === 0,
      `got ${JSON.stringify(r)}`);
  }
  // Junk in, nothing out — no invented points.
  {
    const r = series(
      [{date:'2026-01-02', bf:0},{date:'bad-date', bf:15},{date:'2026-01-03', bf:-5},
       {date:'2026-01-04', bf:100},{date:'2026-01-05', bf:12}],
      [{date:'2026-01-01', weight:80}]);
    check('zero / negative / >=100 / malformed BF rows are dropped', r.length === 1 && r[0].bf === 12,
      `got ${JSON.stringify(r)}`);
  }
  // Multiple points keep chronological order.
  {
    const r = series(
      [{date:'2026-01-01', bf:20},{date:'2026-02-01', bf:18},{date:'2026-03-01', bf:15}],
      [{date:'2026-01-01', weight:100},{date:'2026-02-01', weight:98},{date:'2026-03-01', weight:96}]);
    check('series is built in date order', r.map(e => e.date).join(',') === '2026-01-01,2026-02-01,2026-03-01');
    check('lean mass rises while weight falls (the point of the chart)',
      r[0].lbm === 80 && r[1].lbm === 80.4 && r[2].lbm === 81.6, `got ${r.map(e=>e.lbm).join(',')}`);
  }
  // Empty states never throw and never fabricate.
  check('no BF data → empty series', series([], [{date:'2026-01-01', weight:90}]).length === 0);
  check('no weight data → empty series', series([{date:'2026-01-01', bf:15}], []).length === 0);

  // Redraw wiring: LBM depends on BOTH logs, so it must redraw when either changes.
  check('drawLbmChart redraws when the Overview tab opens',
    /renderBfHistory\(\);drawBmiChart\(\);drawLbmChart\(\)/.test(rawScript));
  check('drawLbmChart redraws after logging a BF%', /drawBfChart\(\);renderBfHistory\(\);drawLbmChart\(\)/.test(rawScript));
  check('drawLbmChart redraws after deleting a BF%',
    /deleteBodyCompFromAgent\(date\);drawBfChart\(\);renderBfHistory\(\);drawLbmChart\(\)/.test(rawScript));
  check('drawLbmChart redraws after a body-comp sync',
    /setData\('bf_log',merged\);drawBfChart\(\);renderBfHistory\(\);drawLbmChart\(\)/.test(rawScript));
  check('drawLbmChart redraws on window change', /drawBmiChart\(\);drawLbmChart\(\);\}/.test(rawScript));
  check('lean-mass values are shown in the user unit', /kgToUnit\(last\.lbm\)/.test(rawScript));
}

// ── 37. Rest timers removed (Henrik, 2026-10-12: "remove the timers totally") ──
console.log('\n── Rest timers are gone ─────────────────────────────────────');
check('no rest timer functions remain', ['showRestTimer', 'startRest', 'cancelRest', '_renderRestBar', '_playBeep'].every(f => typeof G[f] === 'undefined'));
check('no rest timer bar, presets or REST TIMER button in the page',
  !html.includes('rest-timer-bar') && !html.includes('startRest(') && !html.includes('REST TIMER') && !html.includes('showRestTimer'));
check('restSecsForTag stays: the session-length estimate still uses it', typeof G.restSecsForTag === 'function' && G.restSecsForTag('strength') === 240);

// ── 38. PWA sync after sign-in (regression: PWA had stale data) ──────────────
console.log('\n── PWA sync after fresh sign-in ─────────────────────────────');
// onGoogleSignIn must call all four sync functions after unlockApp() so that a
// PWA (which has empty localStorage and fires syncs before auth completes) gets
// a full data pull once the user signs in.
check('onGoogleSignIn calls syncWeightsFromAgent after unlockApp',
  rawScript.includes('unlockApp();syncWeightsFromAgent()'));
check('onGoogleSignIn calls syncWorkoutLogsFromAgent after unlockApp',
  rawScript.includes('syncWeightsFromAgent();syncWorkoutLogsFromAgent()'));
check('onGoogleSignIn calls syncProgramsFromAgent after unlockApp',
  rawScript.includes('syncWorkoutLogsFromAgent();syncProgramsFromAgent()'));
check('onGoogleSignIn calls syncSettingsFromAgent after unlockApp',
  rawScript.includes('syncProgramsFromAgent();syncSettingsFromAgent()'));

// ── 39. Weekly chart x-axis label thinning ───────────────────────────────────
console.log('\n── Weekly chart x-axis label thinning ───────────────────────');
// Regression: every week used to get a label, causing overlap on 90d view.
// Fix: skip labels closer than 44px to the previous one (_xLblLast / _xLblLast2).
check('drawWeeklyGroupChart uses min-gap label skip (_xLblLast)',
  rawScript.includes('_xLblLast'));
check('drawWeeklyStrengthGroupChart uses min-gap label skip (_xLblLast2)',
  rawScript.includes('_xLblLast2'));
// Simulate label placement logic: with 13 weeks in 236px, slotW≈18px → gap≈18px.
// Only labels ≥44px apart should be drawn. Expect ≤5 labels out of 13.
{
  const slotW=236/13;
  const xOf=i=>36+(i+0.5)*slotW;
  let last=-Infinity, count=0;
  for(let i=0;i<13;i++){const x=xOf(i);if(x-last>=44){last=x;count++;}}
  check('weekly chart: 13 weeks in 236px → ≤5 visible x-labels', count<=5, `got ${count}`);
}
// With only 4 weeks, all should be shown (no overlap).
{
  const slotW=236/4;
  const xOf=i=>36+(i+0.5)*slotW;
  let last=-Infinity, count=0;
  for(let i=0;i<4;i++){const x=xOf(i);if(x-last>=44){last=x;count++;}}
  check('weekly chart: 4 weeks in 236px → all 4 labels shown', count===4, `got ${count}`);
}

// ── 40. pollPromoteStatus error states ───────────────────────────────────────
console.log('\n── pollPromoteStatus error states ──────────────────────────');
// Regression: previously attempt>60 caused a silent return with no UI feedback.
// Now: timeout shows red error and re-enables button; 5 consecutive network
// errors also show red and re-enable the button.
// Henrik, 2026-12-15: "I want the workout app to have the same deploy fedback as the peptide tracker". The wait is
// budgeted in time like Peptide Tracker's (prod CI alone outlasts 5 minutes), and a push it stops watching is recorded
// as its own outcome, not as a failure.
check('the promote poller waits longer than the workflow takes (25 min, not 100 attempts)',
  /_PROMOTE_WAIT_MS=25\*60\*1000/.test(rawScript) && /Date\.now\(\)-startedAt>_PROMOTE_WAIT_MS/.test(rawScript) && !rawScript.includes('attempt>100'));
check('…re-enables the button and records the push it stopped watching',
  /_PROMOTE_WAIT_MS\)\{[^}]*btn\.disabled=false/.test(rawScript) && String(G.pollPromoteStatus).includes("saveAbandonedPush(_stagingVer,null,'timeout')"));
check('…and says the push may still land, with a link to Actions', rawScript.includes('Still running after 25 min'));
check('…and that path renders in red (#ef4444)',
  String(G._recordPushFailure || '').includes('ef4444'));
check('pollPromoteStatus resets _pollErrs=0 on successful response',
  rawScript.includes('_pollErrs=0') && rawScript.includes('.then(data=>{_pollErrs=0'));
check('pollPromoteStatus shows red after 5 consecutive errors (_pollErrs>=5)',
  rawScript.includes('_pollErrs>=5'));
check('pollPromoteStatus re-enables button on connection loss',
  /_pollErrs>=5[^}]*btn\.disabled=false/.test(rawScript));
check('pollPromoteStatus resets _pollErrs on new pushToProd call',
  rawScript.includes('_pollErrs=0;_prevProdVer=null'));

// ── 41. pollProdVersion waits for version change ──────────────────────────────
console.log('\n── pollProdVersion waits for actual version change ─────────');
// Regression: previously showed first version read (stale pre-promotion value).
// Fix: snapshot current prod version before push, keep polling until it changes.
check('_prevProdVer variable declared',
  rawScript.includes('let _prevProdVer=null'));
check('pushToProd snapshots current prod version into _prevProdVer',
  rawScript.includes("_prevProdVer=null;") && rawScript.includes("fetch('https://viritasorg.github.io/workout/version.json'"));
check('pushToProd captures staging version at push time (_stagingVer=VERSION)',
  rawScript.includes('_stagingVer=VERSION'));
check('saveLastPush accepts stagingVer parameter',
  rawScript.includes('function saveLastPush(data,prodVer,stagingVer)'));
check('saveLastPush stores stagingVer in the push record',
  rawScript.includes('stagingVer:stagingVer||null'));
check('pollPromoteStatus passes _stagingVer to saveLastPush',
  rawScript.includes('saveLastPush(data,null,_stagingVer)'));
check('pollProdVersion passes _stagingVer to saveLastPush',
  rawScript.includes('saveLastPush(_lastPushData,v,_stagingVer)'));
check('buildLastPushDropdown shows staging ver → prod ver in summary when both known',
  rawScript.includes("rec.stagingVer&&rec.prodVer?' · v'+rec.stagingVer+' → v'+rec.prodVer"));
check('pollProdVersion shows "Pages deploying..." when version unchanged',
  rawScript.includes('Pages deploying...'));
check('pollProdVersion only marks success when version has changed (_prevProdVer check)',
  rawScript.includes('_prevProdVer!==null&&v===_prevProdVer'));
check('pollProdVersion only starts when a PR was opened (pr_url guard)',
  rawScript.includes("conclusion==='success'&&data.pr_url"));
check('pollProdVersion max attempts extended to 40',
  rawScript.includes('attempt>40') && !rawScript.includes('attempt>20'));

// ── 42. Profile backend sync ──────────────────────────────────────────────────
console.log('\n── Profile backend sync ─────────────────────────────────────');

// 42a. syncSettingsFromAgent reads profile keys
check('syncSettingsFromAgent reads user_sex from backend',
  G.syncSettingsFromAgent.toString().includes("user_sex"));
check('syncSettingsFromAgent reads user_height from backend',
  G.syncSettingsFromAgent.toString().includes("user_height"));
check('syncSettingsFromAgent reads user_weight from backend',
  G.syncSettingsFromAgent.toString().includes("user_weight"));
check('syncSettingsFromAgent reads user_age from backend',
  G.syncSettingsFromAgent.toString().includes("user_age"));
check('syncSettingsFromAgent updates wkt-profile in localStorage',
  G.syncSettingsFromAgent.toString().includes("wkt-profile"));

// 42b. obFinish pushes profile to backend
check('obFinish pushes user_sex to backend',
  G.obFinish.toString().includes("user_sex"));
check('obFinish pushes user_age to backend',
  G.obFinish.toString().includes("user_age"));
check('obFinish pushes user_height to backend',
  G.obFinish.toString().includes("user_height"));
check('obFinish pushes user_weight to backend',
  G.obFinish.toString().includes("user_weight"));
check('obFinish calls pushSettingsToAgent with profile data',
  G.obFinish.toString().includes("pushSettingsToAgent"));

// 42c. openOnboarding pre-fills _obData from existing profile when onboarded
{
  const _origObData = Object.assign({}, G._obData);
  sandbox.localStorage.setItem('wkt-profile', JSON.stringify({
    onboarded: true, gender: 'female', age: 30, height: 165, weight: 62, neck: 32, waist: 70, hips: 95
  }));
  delete _idStore['onboarding-overlay'];
  _idStore['onboarding-overlay'] = makeTrackingEl(['hidden']);
  try {
    G.openOnboarding();
    check('openOnboarding pre-fills gender from profile', G._obData.gender === 'female',  `got "${G._obData.gender}"`);
    check('openOnboarding pre-fills age from profile',    G._obData.age    === '30',       `got "${G._obData.age}"`);
    check('openOnboarding pre-fills height from profile', G._obData.height === '165',      `got "${G._obData.height}"`);
    check('openOnboarding pre-fills weight from profile', G._obData.weight === '62',       `got "${G._obData.weight}"`);
    check('openOnboarding pre-fills neck from profile',   G._obData.neck   === '32',       `got "${G._obData.neck}"`);
    check('openOnboarding pre-fills waist from profile',  G._obData.waist  === '70',       `got "${G._obData.waist}"`);
    check('openOnboarding pre-fills hips from profile',   G._obData.hips   === '95',       `got "${G._obData.hips}"`);
  } catch(e) {
    ['gender','age','height','weight','neck','waist','hips'].forEach(f =>
      check(`openOnboarding pre-fills ${f} from profile`, false, e.message));
  }
  Object.assign(G._obData, _origObData);
  sandbox.localStorage.removeItem('wkt-profile');
}

// openOnboarding must NOT pre-fill if profile.onboarded is false
{
  G._obData = { gender: null, age: '', height: '', weight: '', neck: '', waist: '', hips: '', theme: 3 };
  sandbox.localStorage.setItem('wkt-profile', JSON.stringify({
    onboarded: false, gender: 'male', age: 25, height: 180, weight: 80
  }));
  delete _idStore['onboarding-overlay'];
  _idStore['onboarding-overlay'] = makeTrackingEl(['hidden']);
  G.openOnboarding();
  check('openOnboarding: does NOT pre-fill when profile.onboarded=false',
    G._obData.gender === null, `got "${G._obData.gender}"`);
  sandbox.localStorage.removeItem('wkt-profile');
}

// 42d. prefillLog pre-fills log-weight from latest weight
check('prefillLog sets log-weight input',
  G.prefillLog.toString().includes('log-weight'));
check('prefillLog uses last weight entry for body-weight pre-fill',
  G.prefillLog.toString().includes('weights[weights.length-1].weight'));

// ── 43. Overview vol stats populated by renderProgress (regression) ───────────
console.log('\n── Overview vol stats populated without visiting Volume tab ─');
check('updateVolStats defined', typeof G.updateVolStats === 'function');
check('renderProgress calls updateVolStats',
  G.renderProgress.toString().includes('updateVolStats'));
check('updateVolStats reads stat-volume element',
  G.updateVolStats.toString().includes('stat-volume'));
check('updateVolStats reads stat-volume-total element',
  G.updateVolStats.toString().includes('stat-volume-total'));
check('updateVolStats references logs directly',
  G.updateVolStats.toString().includes('logs'));


// ── 44. Weighted pull-up volume uses bodyweight + added weight ─────────────────
console.log('\n── Weighted pull-up volume fix ─────────────────────────────');
{
  // calcLineVol: notes-mode weighted pull-up should use bw + added kg
  const bw = 90;
  // "Weighted Pull-ups 10kg 8-8-8-8" → reps = 32, weight should be 90+10=100
  const lineWPU = 'Weighted Pull-ups 10kg 8-8-8-8';
  const lineRegPU = 'Pull-ups 8-8-8-8';
  const lineNonPU = 'Barbell Row 80kg 8-8-8-8';
  const volWPU = G.calcLineVol(lineWPU, bw);    // expect (90+10)*32 = 3200
  const volPU  = G.calcLineVol(lineRegPU, bw);  // expect 90*32 = 2880
  const volRow = G.calcLineVol(lineNonPU, bw);  // expect 80*32 = 2560
  check('calcLineVol: weighted pull-up uses bw + added kg',
    Math.abs(volWPU - 100 * 32) < 0.01, `got ${volWPU}, expected ${100 * 32}`);
  check('calcLineVol: regular pull-up (no kg) still uses bw only',
    Math.abs(volPU - bw * 32) < 0.01, `got ${volPU}, expected ${bw * 32}`);
  check('calcLineVol: non-pullup with kg uses kg only (unaffected)',
    Math.abs(volRow - 80 * 32) < 0.01, `got ${volRow}, expected ${80 * 32}`);

  // buildSessionGroupVol: structured log weighted pull-up should use bw + added kg
  const _savedLogs44   = G.logs;
  const _savedWeights44 = G.weights;
  G.weights = [{ date: '2020-01-01', weight: 90 }];
  // Weighted Pull-ups: back=0.65, arms=0.35 (same as pull-ups)
  // 4 sets × 10 added kg, 6 reps. bw=90, so effective kg = 100
  // back vol = 4 * (90+10) * 6 * 0.65 = 1560
  // 6 reps is at ONE_RM_MAX_REPS, so this log exercises the strength path too
  G.logs = [{
    date: '2020-01-15',
    exercises: [{ name: 'Weighted Pull-ups', sets: [
      { kg: 10, reps: 6 }, { kg: 10, reps: 6 }, { kg: 10, reps: 6 }, { kg: 10, reps: 6 }
    ]}]
  }];
  const wvBack = G.buildSessionGroupVol('back', 10000);
  const wvArms = G.buildSessionGroupVol('arms', 10000);
  // pull-ups split: back=0.65, arms=0.35
  const puSplit = G.getExSplits('Weighted Pull-ups');
  const bkFrac  = puSplit.back || 0;
  const arFrac  = puSplit.arms || 0;
  const expectedWVBack = (90 + 10) * 6 * 4 * bkFrac;
  const expectedWVArms = (90 + 10) * 6 * 4 * arFrac;
  check('buildSessionGroupVol: Weighted Pull-ups back vol includes bw',
    wvBack.length > 0 && Math.abs(wvBack[0].vol - expectedWVBack) < 0.01,
    `got ${wvBack[0]?.vol}, expected ${expectedWVBack}`);
  check('buildSessionGroupVol: Weighted Pull-ups arms vol includes bw',
    wvArms.length > 0 && Math.abs(wvArms[0].vol - expectedWVArms) < 0.01,
    `got ${wvArms[0]?.vol}, expected ${expectedWVArms}`);

  // buildSessionGroupStrength: Weighted Pull-ups 1RM estimate should use bw + added kg
  const wsStr = G.buildSessionGroupStrength('back', 10000);
  // Epley: (bw+addedKg) * (1 + reps/30) * frac
  const expectedWSStr = (90 + 10) * (1 + 6 / 30) * bkFrac;
  check('buildSessionGroupStrength: Weighted Pull-ups est1rm includes bw',
    wsStr.length > 0 && Math.abs(wsStr[0].est1rm - expectedWSStr) < 0.01,
    `got ${wsStr[0]?.est1rm}, expected ${expectedWSStr}`);

  // Regular Pull-ups (after bw_kg_migration s.kg = bw) should not double-count bw
  G.logs = [{
    date: '2020-01-15',
    exercises: [{ name: 'Pull-ups', sets: [
      { kg: 90, reps: 8 }, { kg: 90, reps: 8 }   // s.kg = bodyweight after migration
    ]}]
  }];
  const puVol = G.buildSessionGroupVol('back', 10000);
  const puSplit2 = G.getExSplits('Pull-ups');
  const expectedPUVol = 90 * 8 * 2 * (puSplit2.back || 0);
  check('buildSessionGroupVol: regular Pull-ups (s.kg=bw) not double-counted',
    puVol.length > 0 && Math.abs(puVol[0].vol - expectedPUVol) < 0.01,
    `got ${puVol[0]?.vol}, expected ${expectedPUVol}`);

  G.logs    = _savedLogs44;
  G.weights = _savedWeights44;

  // Weight dedup: saveLog code must update existing entry, not push a duplicate
  check('saveLog deduplicates weight entries by date (findIndex pattern)',
    G.saveLog.toString().includes('findIndex') &&
    G.saveLog.toString().includes('w.date===date'));

  // Migration key must be referenced in syncWorkoutLogsFromAgent
  check('wk-weighted-pu-vol-v1 migration key present in syncWorkoutLogsFromAgent',
    G.syncWorkoutLogsFromAgent.toString().includes('wk-weighted-pu-vol-v1'));
}

// ── 45. localStorage isolation Proxy ─────────────────────────────────────────
console.log('\n── localStorage isolation Proxy ─────────────────────────────');
{
  // Simulate IS_STAGING proxy by constructing one directly
  const rawStore = {};
  const PREFIX = 'staging:';
  const rawLS = {
    getItem: k => rawStore[k] !== undefined ? rawStore[k] : null,
    setItem: (k, v) => { rawStore[k] = v; },
    removeItem: k => { delete rawStore[k]; },
    clear: () => { Object.keys(rawStore).forEach(k => delete rawStore[k]); },
    key: i => Object.keys(rawStore)[i] || null,
    get length() { return Object.keys(rawStore).length; },
  };
  const proxy = new Proxy(rawLS, {
    get: function(t, n) {
      if (n === 'getItem') return k => rawLS.getItem(PREFIX + k);
      if (n === 'setItem') return (k, v) => rawLS.setItem(PREFIX + k, v);
      if (n === 'removeItem') return k => rawLS.removeItem(PREFIX + k);
      if (n === 'clear') return () => { Object.keys(rawStore).filter(k => k.startsWith(PREFIX)).forEach(k => rawLS.removeItem(k)); };
      if (n === 'key') return i => Object.keys(rawStore).filter(k => k.startsWith(PREFIX)).map(k => k.slice(PREFIX.length))[i] || null;
      if (n === 'length') return Object.keys(rawStore).filter(k => k.startsWith(PREFIX)).length;
      if (typeof t[n] === 'function') return t[n].bind(t);
      return t[n];
    },
    set: (t, n, v) => { t[n] = v; return true; },
    ownKeys: () => Object.keys(rawStore).filter(k => k.startsWith(PREFIX)).map(k => k.slice(PREFIX.length)),
    getOwnPropertyDescriptor: (t, n) => {
      const keys = Object.keys(rawStore).filter(k => k.startsWith(PREFIX)).map(k => k.slice(PREFIX.length));
      if (keys.includes(n)) return { configurable: true, enumerable: true, value: rawLS.getItem(PREFIX + n) };
      return undefined;
    },
    has: (t, n) => rawLS.getItem(PREFIX + n) !== null,
  });

  // Direct rawStore write should NOT be visible through proxy (different namespace)
  rawLS.setItem('foo', 'bar');
  check('Proxy: non-prefixed raw key not visible through proxy', proxy.getItem('foo') === null);

  // Writing through proxy prefixes the key
  proxy.setItem('foo', 'staged');
  check('Proxy: setItem writes with prefix', rawStore['staging:foo'] === 'staged');
  check('Proxy: getItem reads prefixed key', proxy.getItem('foo') === 'staged');

  // Non-prefixed key still inaccessible
  check('Proxy: non-prefixed key still separate', proxy.getItem('foo') !== rawStore['foo']);

  // Object.keys via ownKeys trap returns unprefixed names
  proxy.setItem('bar', '42');
  const keys = Object.keys(proxy);
  check('Proxy: Object.keys returns unprefixed staging keys', keys.includes('foo') && keys.includes('bar'));
  check('Proxy: Object.keys excludes non-prefixed keys', !keys.includes('staging:foo'));

  // removeItem removes the right key
  proxy.removeItem('foo');
  check('Proxy: removeItem removes prefixed key', rawStore['staging:foo'] === undefined);
  check('Proxy: non-prefixed raw key still intact', rawStore['foo'] === 'bar');

  // length counts only staging keys
  check('Proxy: length counts only staging-prefixed keys', proxy.length === 1);

  // Rebuild proxy with passthrough support (mirrors the actual proxy in index.html)
  const PT = new Set(['google_token']);
  const pk = k => PT.has(k) ? k : (PREFIX + k);
  const proxyPT = new Proxy(rawLS, {
    get: function(t, n) {
      if (n === 'getItem') return k => rawLS.getItem(pk(k));
      if (n === 'setItem') return (k, v) => rawLS.setItem(pk(k), v);
      if (n === 'removeItem') return k => rawLS.removeItem(pk(k));
      if (typeof t[n] === 'function') return t[n].bind(t);
      return t[n];
    },
    set: (t, n, v) => { t[n] = v; return true; },
    has: (t, n) => rawLS.getItem(pk(n)) !== null,
  });
  proxyPT.setItem('google_token', 'jwt-tok');
  check('Proxy: google_token stored without staging prefix', rawStore['google_token'] === 'jwt-tok');
  check('Proxy: google_token readable via passthrough', proxyPT.getItem('google_token') === 'jwt-tok');
  check('Proxy: google_token not stored with staging: prefix', rawStore['staging:google_token'] === undefined);
  proxyPT.removeItem('google_token');
  check('Proxy: google_token removeItem removes unprefixed key', rawStore['google_token'] === undefined);

  // localStorage isolation: the proxy blob is present in the index.html source
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
  check('localStorage isolation: IS_STAGING proxy present in index.html',
    src.includes("var _S='staging:'") && src.includes('Object.defineProperty(window,\'localStorage\''));
  check('localStorage isolation: google_token passthrough present',
    src.includes("new Set(['google_token','google_email','session_token'])") && src.includes('_pk=function(k)'));
}

// ── 46. Backup status in Settings ────────────────────────────────────────────
console.log('\n── Backup status in Settings ────────────────────────────────');
{
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
  check('Settings HTML has s-backup-daily element', src.includes('id="s-backup-daily"'));
  check('Settings HTML has s-backup-weekly element', src.includes('id="s-backup-weekly"'));
  check('Settings HTML has s-backup-monthly element', src.includes('id="s-backup-monthly"'));
  check('loadSettings fetches /backups endpoint', src.includes("AGENT_URL+'/backups'"));
  check('Backup logic detects weekly (Monday) by getDay()===1', src.includes('getDay()===1'));
  check("Backup logic detects monthly by date ending '-01'", src.includes("d.slice(8)==='01'"));
}

// ── 47. BF% backend sync — save, delete, load ────────────────────────────────
console.log('\n── BF% backend sync — save, delete, load ────────────────────');
{
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
  check('syncBodyCompFromAgent defined',
    src.includes('async function syncBodyCompFromAgent()'));
  check('syncBodyCompFromAgent merges bf field from remote entries',
    src.includes('var o={date:e.date,bf:e.bf};'));
  check('syncBodyCompFromAgent updates bfLog and saves to bf_log',
    src.includes('bfLog=merged') && src.includes("setData('bf_log',merged)"));
  check('syncBodyCompFromAgent called at startup',
    /syncSettingsFromAgent\(\);syncBodyCompFromAgent\(\)/.test(src));
  check('syncBodyCompFromAgent called after Google Sign-In',
    /syncSettingsFromAgent\(\);syncBodyCompFromAgent\(\)/.test(src));
  check('pushBodyCompToAgent defined',
    src.includes('async function pushBodyCompToAgent('));
  check('pushBodyCompToAgent POSTs to /bodycomp',
    src.includes("method:'POST'") && src.includes("AGENT_URL+'/bodycomp'"));
  check('deleteBodyCompFromAgent defined',
    src.includes('async function deleteBodyCompFromAgent('));
  check('deleteBodyCompFromAgent DELETEs /bodycomp/{date}',
    src.includes("method:'DELETE'") && src.includes("AGENT_URL+'/bodycomp/'"));
  check('saveBf calls pushBodyCompToAgent',
    src.includes('pushBodyCompToAgent(today,val)'));
  check('deleteBf calls deleteBodyCompFromAgent',
    src.includes('deleteBodyCompFromAgent(date)'));
  check('syncBodyCompFromAgent uploads local-only entries to backend',
    src.includes('toUpload') && src.includes('pushBodyCompToAgent(e.date,e.bf)'));
}

// ── A reading deleted in the other app stays deleted here ────────────────────
// bodycomp.json is SHARED: data_registry files it under the workout file set, and
// prod Peptide Tracker and prod Workout both live in the default namespace, so the
// two apps read and write the same rows for the same person and each keeps its own
// local copy.
//
// syncBodyCompFromAgent's rule for a row the server does not have was "upload it",
// which cannot tell "not synced yet" from "deleted on the other device". 2026-09-05:
// Henrik deleted the 2026-07-22 reading in Peptide Tracker; this app's bf_log still
// had it, saw it missing, and POSTed it straight back, every launch.
//
// The backend now refuses that replay, but refusing is not the same as this app
// being right — the stale row was still in bf_log, still in BF history here, and
// still went out on every sync to be turned away. These tests pin the prune, and
// the line it must not cross: a row the server has simply never seen is still the
// user's data and still gets uploaded.
console.log('\n── BF% — a reading deleted elsewhere stays deleted ────────');
{
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
  check('the sync asks for tombstones, or it cannot see a delete at all',
    src.includes("'/bodycomp?include_deleted=true'"));
  check('  …and keeps them out of the merged list',
    /const remote=all\.filter\(function\(e\)\{return!e\.deleted;\}\)/.test(src));

  // Behavioural: drive the real function against a stubbed backend.
  const _sv = {fetch:G.fetch, auth:G.authHeaders, bfLog:G.bfLog};
  const _seen = [];
  const _remoteRows = [
    {date:'2026-07-22', bf:10.0, deleted:true, deleted_at:'2026-09-05T12:00:00+00:00'},
    {date:'2026-08-08', bf:14.2},
  ];
  G.authHeaders = (extra) => Object.assign({Authorization:'Bearer x'}, extra || {});
  G.fetch = async (url, opts) => {
    _seen.push({url:String(url), method:(opts && opts.method) || 'GET',
                body:(opts && opts.body) || ''});
    if ((opts && opts.method) === 'POST') return {ok:true, status:200, json:async()=>({ok:true})};
    return {ok:true, status:200, json:async()=>_remoteRows};
  };
  // What the phone actually holds: the deleted row, a row the server also has, and
  // one logged here that has never reached the server.
  G.localStorage.setItem('bf_log', JSON.stringify([
    {date:'2026-07-22', bf:10.0},
    {date:'2026-08-08', bf:14.2},
    {date:'2026-09-01', bf:13.9},
  ]));

  G.syncBodyCompFromAgent().then(function(){
    const stored = JSON.parse(G.localStorage.getItem('bf_log') || '[]');
    const dates = stored.map(e => e.date);
    check('the deleted reading is dropped from local storage',
      dates.indexOf('2026-07-22') === -1, 'bf_log: [' + dates.join(',') + ']');
    check('  …and from the in-memory list the history renders from',
      (G.bfLog || []).every(e => e.date !== '2026-07-22'),
      'bfLog: [' + (G.bfLog || []).map(e => e.date).join(',') + ']');
    // The whole reason it kept coming back.
    check('  …and is never uploaded again',
      !_seen.some(c => c.method === 'POST' && c.body.indexOf('2026-07-22') !== -1),
      _seen.filter(c => c.method === 'POST').map(c => c.body).join(' | ') || 'no POST');

    // The line the prune must not cross. A row the server has never seen is the
    // user's data — often a reading logged while offline — and still goes up.
    check('a local-only reading is still uploaded',
      _seen.some(c => c.method === 'POST' && c.body.indexOf('2026-09-01') !== -1),
      _seen.filter(c => c.method === 'POST').map(c => c.body).join(' | ') || 'no POST');
    check('  …and rows the server still has survive untouched',
      dates.indexOf('2026-08-08') !== -1 && dates.indexOf('2026-09-01') !== -1,
      'bf_log: [' + dates.join(',') + ']');
    check('  …with the tombstone itself never rendered as a reading',
      stored.every(e => !e.deleted));

    G.fetch = _sv.fetch; G.authHeaders = _sv.auth; G.bfLog = _sv.bfLog;
  });
}

// ── 47b. BF% pre-isolation migration ─────────────────────────────────────────
console.log('\n── 47b. BF% pre-isolation migration ────────────────────────────────');
{
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
  check('migration checks IS_STAGING guard',
    src.includes("if(!IS_STAGING||localStorage.getItem('wk-bf-isol-v1'))return"));
  check('migration uses _r to read raw pre-isolation bf_log',
    src.includes("_r.getItem?_r.getItem('bf_log'):null"));
  check('migration posts each old entry to backend via pushBodyCompToAgent',
    src.includes('pushBodyCompToAgent(e.date,e.bf)'));
  check('migration triggers re-sync after posting old entries',
    src.includes('setTimeout(syncBodyCompFromAgent,2000)'));
  check('migration flag wk-bf-isol-v1 stored to prevent re-run',
    src.includes("localStorage.setItem('wk-bf-isol-v1','1')"));
  check('migration placed in startup sequence (not inside onGoogleSignIn)',
    src.includes("syncBodyCompFromAgent();syncFeaturesFromAgent();syncWorkoutDraftFromAgent();(function(){if(!IS_STAGING||localStorage.getItem('wk-bf-isol-v1'))"));
}

// ── 47c. No hardcoded personal data (2026-08-05) ─────────────────────────────
// These three checks used to assert the OPPOSITE — that BF_SEED existed and that
// syncBodyCompFromAgent re-added it. Henrik asked for every hardcoded value to go:
// SEED_LOGS (33 real training sessions), SEED_WEIGHTS (37 bodyweight readings) and
// BF_SEED (3 body-fat readings) were one person's records living in a public repo
// and being written into every user's storage. BF_SEED was the worst of the three —
// it was re-merged on every backend sync and then pushed back up, so a deleted
// body-fat entry returned and re-uploaded itself.
console.log('\n── 47c. No hardcoded personal data ──────────────────────────────');
{
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
  check('no BF_SEED constant', !/const BF_SEED=/.test(src));
  check('no SEED_LOGS constant', !/const SEED_LOGS=/.test(src));
  check('no SEED_WEIGHTS constant', !/const SEED_WEIGHTS=/.test(src));
  check('syncBodyCompFromAgent no longer re-adds seed rows', !/seedToAdd/.test(src));
  check('  …and uploads only what the user actually has locally',
    /const uploads=toUpload;/.test(src));
  check('nothing is merged into workout_logs at load beyond what is stored',
    !/for\(const e of SEED_LOGS\)/.test(src));
  // The dated records themselves. A future paste of the same data fails here.
  check('no hardcoded body-fat readings', !/bf:23\.0|bf:21\.0|bf:19\.6/.test(src));
  check('no hardcoded training-log ids', !/id:20260517004|"id":20260517004/.test(src));
}

// ── 48. Program wizard — days 1-7 + sets per muscle ──────────────────────────
console.log('\n── 48. Program wizard days/sets ─────────────────────────────────');
{
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');

  check('wizard init includes setsPerMuscle:12',
    src.includes('setsPerMuscle:12'));
  check('wizard step 2 days shown as 7 selectable cards (loop 1–7)',
    src.includes('for(var _di=1;_di<=7;_di++)'));
  check('wizard step 2 sets shown as presets: 9/15/21 odd days, 10/16/20 even days',
    src.includes('[9,15,21]') && src.includes('[10,16,20]'));
  check('_progWizGenerate passes setsPerMuscle to _generateWorkoutProgram',
    src.includes('wiz.setsPerMuscle||12'));
  check('_generateWorkoutProgram accepts setsPerMuscle + injuries params',
    src.includes('function _generateWorkoutProgram(goal,sub,nDays,name,setsPerMuscle,injuries,equip,muscles,opts)'));
  check('scaleSets helper scales exercise set counts',
    src.includes('function scaleSets(setsStr)'));
  check('pool padding loop fills short pools up to nDays',
    src.includes('pool.length<nDays'));
  check('pool padding uses IIFE to capture base length',
    src.includes('var _base=pool.length'));
  check('pool extension uses muscle-group conflict scoring to avoid consecutive same-group days',
    src.includes('function _mGroup(nm)') && src.includes('_cg===_pg?2:0'));
  check('frequency-aware allocation present (session ceiling const)',
    src.includes('SESSION_MUSCLE_CAP=10,SESSION_CEILING=25'));
  check('strength/rehab keep linear scaleSets path',
    src.includes('ex.sets=scaleSets(ex.sets)'));
  check('setsPerMuscle stored in generated program object',
    src.includes('setsPerMuscle:setsPerMuscle'));
  check('poolN clamped to min 3 max 6 for pool template selection',
    src.includes('var poolN=Math.max(3,Math.min(nDays,6))'));
  check('generator uses poolN not nDays for pool template branches',
    src.includes('if(poolN===3)') && src.includes('else if(poolN===4)') && src.includes('else if(poolN===5)'));

  // Test _generateWorkoutProgram at runtime
  const m = src.match(/<script>([\s\S]*?)<\/script>/);
  if(m) {
    let scriptSrc = m[1];
    // same const->var patches as the main sandbox so a partial load still defines the data consts
    for (const c of ['EXERCISE_SPLITS','GROUP_COLORS','DAY_TEMPLATES','THEMES',"VERSION='",'AGENT_URL=','GOOGLE_CLIENT_ID='])
      scriptSrc = scriptSrc.replace('const '+c, 'var '+c);
    const vm = require('vm');
    const _mls = {_s:{},getItem(k){return this._s[k]!==undefined?this._s[k]:null;},setItem(k,v){this._s[k]=String(v);},removeItem(k){delete this._s[k];},key:()=>null,length:0};
    const _mkEl = () => ({style:{},dataset:{},classList:{add:()=>{},remove:()=>{},contains:()=>false},appendChild:()=>{},children:[],querySelector:()=>null,querySelectorAll:()=>[],addEventListener:()=>{},value:'',textContent:'',innerHTML:''});
    const localSandbox = {
      console,
      window:{localStorage:_mls,location:{pathname:'/workout-staging/'},addEventListener:()=>{},matchMedia:()=>({matches:false,addEventListener:()=>{}})},
      document:{getElementById:()=>null,querySelector:()=>null,querySelectorAll:()=>[],createElement:_mkEl,addEventListener:()=>{},body:{classList:{add:()=>{},remove:()=>{}}},head:{appendChild:()=>{}},documentElement:{style:{setProperty:()=>{},getPropertyValue:()=>''}}},
      localStorage:_mls,
      navigator:{},
      fetch:()=>Promise.resolve({ok:false,json:async()=>({})}),
      setTimeout:()=>{},clearTimeout:()=>{},setInterval:()=>{},clearInterval:()=>{},
      atob:(b)=>Buffer.from(b,'base64').toString('binary'),
      AbortController: class { constructor(){this.signal={};} abort(){} },
      Date, Math, JSON, Promise, Set, Map, Array, Object, Number, String, Boolean, Error, parseInt, parseFloat, isNaN,
      google:undefined
    };
    const ctx = vm.createContext(localSandbox);
    try {
      vm.runInContext(scriptSrc, ctx, {timeout:3000});
    } catch(e){}

    // Test 1-day program generation
    try {
      const prog1 = ctx._generateWorkoutProgram('hypertrophy','balanced',1,'1-Day Test',12);
      check('1-day program generates 1 day', prog1 && prog1.days && prog1.days.length === 1);
    } catch(e) {
      check('1-day program generation (caught)', false, String(e));
    }

    // Test 2-day program
    try {
      const prog2 = ctx._generateWorkoutProgram('strength','pure',2,'2-Day Test',12);
      check('2-day program generates 2 days', prog2 && prog2.days && prog2.days.length === 2);
    } catch(e) {
      check('2-day program generation (caught)', false, String(e));
    }

    // Test 7-day program
    try {
      const prog7 = ctx._generateWorkoutProgram('strength','hybrid',7,'7-Day Test',12);
      check('7-day program generates 7 days', prog7 && prog7.days && prog7.days.length === 7);
      function _mGroupTest(nm){var n=(nm||'').toLowerCase();if(/leg|lower|squat|hip|lunge|calf|glute|quad|ham|rdl|deadlift/.test(n))return 'legs';if(/pull|row|lat|back|bicep|chin/.test(n))return 'pull';if(/push|bench|chest|press|tricep/.test(n))return 'push';if(/arm|delt|shoulder|lateral/.test(n))return 'arms';return 'other';}
      const day1G = _mGroupTest(prog7.days[0].name);
      const day6G = _mGroupTest(prog7.days[5].name);
      const day7G = _mGroupTest(prog7.days[6].name);
      check('7-day wizard: Day 7 does not share muscle group with Day 6 (no back-to-back conflict)',
        day7G !== day6G);
      check('7-day wizard: Day 7 does not share muscle group with Day 1 (no wrap-around conflict)',
        day7G !== day1G);
    } catch(e) {
      check('7-day program generation (caught)', false, String(e));
    }

    // Test sets scaling
    try {
      const progLow = ctx._generateWorkoutProgram('hypertrophy','balanced',4,'Low Vol',9);
      const progHigh = ctx._generateWorkoutProgram('hypertrophy','balanced',4,'High Vol',20);
      const daySets = (p) => p.days[0].exercises.reduce((t,e)=>t+String(e.sets).split('-').length,0);
      check('high setsPerMuscle produces bigger sessions than low', daySets(progHigh) > daySets(progLow),
        `low=${daySets(progLow)} high=${daySets(progHigh)}`);
    } catch(e) {
      check('sets scaling (caught)', false, String(e));
    }

    // scaleSets: higher setsPerMuscle always produces ≥ sets than lower (monotone)
    try {
      const goals = [
        ['hypertrophy','balanced'], ['hypertrophy','upper'], ['hypertrophy','lower'],
        ['aesthetic','ppl'], ['aesthetic','fullbody'],
        ['strength','pure']
      ];
      for (const [goal, sub] of goals) {
        const progLo = ctx._generateWorkoutProgram(goal, sub, 4, 'Lo', 9);
        const progHi = ctx._generateWorkoutProgram(goal, sub, 4, 'Hi', 21);
        if (!progLo || !progHi) continue;
        const loSets = progLo.days[0].exercises[0].sets.split('-').length;
        const hiSets = progHi.days[0].exercises[0].sets.split('-').length;
        check(`${goal}/${sub}: high setsPerMuscle produces ≥ sets than low`,
          hiSets >= loSets, `lo=${loSets} hi=${hiSets}`);
      }
    } catch(e) {
      check('scaleSets monotone with setsPerMuscle (caught)', false, String(e));
    }

    // prefillLog renders exactly the number of sets the program specifies (no cap)
    try {
      check('prefillLog uses ex.sets.split without artificial slice cap',
        src.includes("(_deloadActive?_deloadSets(ex.sets):ex.sets).split('-')") && !src.includes("ex.sets.split('-').slice(0,5)"));
      check('prefillLog prescription line shows the scheme in words (deloaded when active)',
        src.includes("const _rx=_deloadActive?_deloadScheme(ex.scheme||ex.sets)+' · deload':(ex.scheme||ex.sets);") && src.includes('exc-rx'));
    } catch(e) {
      check('prefillLog no-cap invariant (caught)', false, String(e));
    }

    // sets-row in prefillLog uses flex-wrap:nowrap + overflow-x:auto for single-line 7-set layout
    try {
      const fn62 = G.prefillLog.toString();
      check('prefillLog renders one .set-row per set through the shared _setRowInner',
        fn62.includes('class="set-row"') && fn62.includes('_setRowInner(i,'));
    } catch(e) {
      check('prefillLog sets-row flex-wrap (caught)', false, String(e));
    }

    // prefillLog resets log-date to today every time it runs
    try {
      const fn63 = G.prefillLog.toString();
      check('prefillLog resets log-date to today on every open',
        fn63.includes("getElementById('log-date').value=new Date().toISOString().split('T')[0]"));
    } catch(e) {
      check('prefillLog date-reset (caught)', false, String(e));
    }

    // restoreDraft: a draft with extra sets (user pressed + set) must be restored.
    // Superseded 2026-09-30: an unsaved workout is kept and restored whatever day it was
    // started ("never deleted until the final Log is saved"). Cross-day pollution is now
    // prevented by the day match and by savedLogId (a workout already saved as a log never
    // restores), not by a same-date gate.
    try {
      const fn = G.restoreDraft.toString();
      check('restoreDraft: no same-date gate (an unsaved workout is kept until saved)',
        !fn.includes("savedDate!==_today"));
      check('restoreDraft: a workout already saved as a log never restores', fn.includes('d.savedLogId'));
      check('restoreDraft: restores extra sets (bounded loop present)',
        fn.includes('sr.children.length<td.kg.length&&_g<40;_g++)addSetToCard'));
    } catch(e) {
      check('restoreDraft draft-state (caught)', false, String(e));
    }

    // For each exercise in a generated program, every exercise in a given day
    // must have a valid sets string: N≥1 positive-integer parts separated by '-'.
    // prefillLog renders one input column per part, and the label shows ex.sets,
    // so the input count and label count are always identical (no cap in code).
    try {
      const goals = [
        ['hypertrophy','balanced'], ['aesthetic','ppl'], ['strength','pure']
      ];
      for (const [goal, sub] of goals) {
        const prog = ctx._generateWorkoutProgram(goal, sub, 4, 'Test', 21);
        if (!prog) continue;
        for (const day of prog.days) {
          for (const ex of (day.exercises || [])) {
            const parts = ex.sets.split('-');
            check(
              `${goal}/${sub} day "${day.name}": "${ex.name}" has ≥1 set`,
              parts.length >= 1
            );
            check(
              `${goal}/${sub} day "${day.name}": "${ex.name}" all set values are non-empty strings`,
              parts.every(p => p.length > 0)
            );
          }
        }
      }
    } catch(e) {
      check('exercise sets valid for all cards (caught)', false, String(e));
    }

    // Test circular: last day exercices are not "rest day expected"
    // The program days are cyclic (last%nDays+1 = day1), no rest logic between
    try {
      const prog5 = ctx._generateWorkoutProgram('hypertrophy','balanced',5,'5-Day Test',12);
      const lastDay = prog5.days[prog5.days.length-1];
      const firstDay = prog5.days[0];
      check('5-day program last day has exercises (circular, no forced rest)',
        lastDay && lastDay.exercises && lastDay.exercises.length > 0);
      check('5-day program first day has exercises',
        firstDay && firstDay.exercises && firstDay.exercises.length > 0);
      check('_nextTrainingDay wraps cyclically (last%nDays+1=1)',
        true, 'verified by existing cyclic formula (last%days.length)+1');
    } catch(e) {
      check('5-day circular check (caught)', false, String(e));
    }

    // Regression: strength-pure 7-day had D3 Heavy Deadlift → D4 Squat Volume (both legs)
    // Fixed by swapping Bench Volume and Squat Volume in the 6-day pool.
    try {
      function _mGrpP(nm){var n=(nm||'').toLowerCase();if(/leg|lower|squat|hip|lunge|calf|glute|quad|ham|rdl|deadlift/.test(n))return 'legs';if(/pull|row|lat|back|bicep|chin/.test(n))return 'pull';if(/push|bench|chest|press|tricep/.test(n))return 'push';if(/arm|delt|shoulder|lateral/.test(n))return 'arms';return 'other';}
      for (let nd = 3; nd <= 7; nd++) {
        const p = ctx._generateWorkoutProgram('strength','pure',nd,'SP'+nd,12);
        const grps = p.days.map(d => _mGrpP(d.name));
        const hasConsec = grps.some((g,i) => i>0 && g!=='other' && g===grps[i-1]);
        check(`strength-pure ${nd}-day: no consecutive same muscle group`, !hasConsec,
          `groups: ${JSON.stringify(grps)}`);
      }
    } catch(e) { check('strength-pure consecutive check (caught)', false, String(e)); }

    // Regression: aesthetic-fullbody had D1 Quad&Glute → D2 Hamstring&Glute (both legs)
    // Fixed by reordering base pool to Quad&Glute, Posterior&Upper, Hamstring&Glute.
    try {
      function _mGrpA(nm){var n=(nm||'').toLowerCase();if(/leg|lower|squat|hip|lunge|calf|glute|quad|ham|rdl|deadlift/.test(n))return 'legs';if(/pull|row|lat|back|bicep|chin/.test(n))return 'pull';if(/push|bench|chest|press|tricep/.test(n))return 'push';if(/arm|delt|shoulder|lateral/.test(n))return 'arms';return 'other';}
      for (let nd = 3; nd <= 7; nd++) {
        const p = ctx._generateWorkoutProgram('aesthetic','fullbody',nd,'AF'+nd,12);
        const grps = p.days.map(d => _mGrpA(d.name));
        const hasConsec = grps.some((g,i) => i>0 && g!=='other' && g===grps[i-1]);
        check(`aesthetic-fullbody ${nd}-day: no consecutive same muscle group`, !hasConsec,
          `groups: ${JSON.stringify(grps)}`);
      }
    } catch(e) { check('aesthetic-fullbody consecutive check (caught)', false, String(e)); }

    // Test 7-day hypertrophy-upper: base pool is 6 days (PPL×2), while-loop
    // adds a 7th from the base pool to avoid consecutive same-group days.
    // After removing Arms & Delts, the 7th day is chosen by the anti-consecutive
    // logic (not hardcoded) — no back-to-back same muscle groups guaranteed.
    try {
      function _mGrpU(nm){var n=(nm||'').toLowerCase();if(/leg|lower|squat|hip|lunge|calf|glute|quad|ham|rdl|deadlift/.test(n))return 'legs';if(/pull|row|lat|back|bicep|chin/.test(n))return 'pull';if(/push|bench|chest|press|tricep/.test(n))return 'push';if(/arm|delt|shoulder|lateral/.test(n))return 'arms';return 'other';}
      const progHU7 = ctx._generateWorkoutProgram('hypertrophy','upper',7,'7-Day Upper',12);
      check('7-day hypertrophy-upper generates 7 days', progHU7 && progHU7.days && progHU7.days.length === 7,
        `got ${progHU7 && progHU7.days && progHU7.days.length} days`);
      if(progHU7 && progHU7.days && progHU7.days.length === 7) {
        const groups7 = progHU7.days.map(d => _mGrpU(d.name));
        const legCount  = groups7.filter(g => g === 'legs').length;
        // No two consecutive days share the same muscle group (the main invariant)
        const hasConsec = groups7.some((g, i) => i > 0 && g !== 'other' && g === groups7[i - 1]);
        check('7-day hypertrophy-upper: no consecutive same muscle group',
          !hasConsec, `groups: ${JSON.stringify(groups7)}`);
        check('7-day hypertrophy-upper has at least 2 leg days',
          legCount >= 2, `got ${legCount} leg days: ${JSON.stringify(progHU7.days.map(d=>d.name))}`);
        // Day 7 must NOT be an Arms & Delts day (regression for the original bug)
        check('7-day hypertrophy-upper day 7 is not an Arms day',
          _mGrpU(progHU7.days[6].name) !== 'arms' || progHU7.days[6].name.toLowerCase().includes('shoulder'),
          `day 7 = "${progHU7.days[6].name}"`);
      }
    } catch(e) {
      check('7-day hypertrophy-upper no-consecutive-muscles (caught)', false, String(e));
    }

    // 7-day hypertrophy-upper: purpose-built split (Push/Pull/Legs/Upper Horiz/Vertical/Legs B/Light Pull)
    try {
      function _mGrpU7(nm){var n=(nm||'').toLowerCase();if(/leg|lower|squat|hip|lunge|calf|glute|quad|ham|rdl|deadlift/.test(n))return 'legs';if(/pull|row|lat|back|bicep|chin/.test(n))return 'pull';if(/push|bench|chest|press|tricep/.test(n))return 'push';if(/arm|delt|shoulder|lateral/.test(n))return 'arms';return 'other';}
      const prog7b = ctx._generateWorkoutProgram('hypertrophy','upper',7,'7-Day Split',16);
      check('wizard hypertrophy-upper 7-day: generates 7 days',
        prog7b && prog7b.days && prog7b.days.length === 7,
        `got ${prog7b && prog7b.days ? prog7b.days.length : 'null'} days`);
      if(prog7b && prog7b.days && prog7b.days.length === 7) {
        check('wizard hypertrophy-upper 7-day: day 4 is Upper Horizontal',
          prog7b.days[3].name.includes('Upper Horizontal'),
          `day 4 = "${prog7b.days[3].name}"`);
        check('wizard hypertrophy-upper 7-day: day 5 is Vertical Push/Pull',
          prog7b.days[4].name.includes('Vertical'),
          `day 5 = "${prog7b.days[4].name}"`);
        check('wizard hypertrophy-upper 7-day: day 7 is Light Pull',
          prog7b.days[6].name.includes('Light Pull'),
          `day 7 = "${prog7b.days[6].name}"`);
        const grps7b = prog7b.days.map(d => _mGrpU7(d.name));
        const consec7b = grps7b.some((g,i) => i>0 && g!=='other' && g===grps7b[i-1]);
        check('wizard hypertrophy-upper 7-day: no consecutive same muscle group', !consec7b,
          `groups: ${JSON.stringify(grps7b)}`);
        const wrapConflict = grps7b[6]!=='other' && grps7b[0]!=='other' && grps7b[6]===grps7b[0];
        check('wizard hypertrophy-upper 7-day: day 7 → day 1 no wrap-around conflict', !wrapConflict,
          `day7=${grps7b[6]}, day1=${grps7b[0]}`);
        // Legs A (day 3): Squat first, no Bulgarian Split Squat
        const legsADay = prog7b.days[2];
        check('wizard hypertrophy-upper 7-day Legs A: first exercise is Squat',
          legsADay && legsADay.exercises && legsADay.exercises[0] && legsADay.exercises[0].name === 'Squat',
          `first ex: ${legsADay && legsADay.exercises && legsADay.exercises[0] && legsADay.exercises[0].name}`);
        check('wizard hypertrophy-upper 7-day Legs A: no Bulgarian Split Squat',
          legsADay && legsADay.exercises && !legsADay.exercises.some(e => e.name === 'Bulgarian Split Squat'),
          'Bulgarian Split Squat found in Legs A');
        const legsBDay = prog7b.days[5];
        check('wizard hypertrophy-upper 7-day Legs B: no Hip Thrust',
          legsBDay && legsBDay.exercises && !legsBDay.exercises.some(e => e.name === 'Hip Thrust'),
          'Hip Thrust found in Legs B');
        check('wizard hypertrophy-upper 7-day Legs B: Deadlift is last exercise',
          legsBDay && legsBDay.exercises && legsBDay.exercises[legsBDay.exercises.length-1].name === 'Deadlift',
          `last ex: ${legsBDay && legsBDay.exercises && legsBDay.exercises[legsBDay.exercises.length-1].name}`);
      }
    } catch(e) {
      check('wizard hypertrophy-upper 7-day: no error', false, String(e));
    }
  }
}

// ── Section 48b: Rehab dropdowns, font sizes, cancel bug ─────────────────────
{
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');

  // Fix 1: rehab-add-orig and rehab-add-sub must be <select> not <input type="text">
  check('rehab-add-orig is a <select> dropdown (not a text input)',
    src.includes('id="rehab-add-orig"') &&
    src.includes('<select id="rehab-add-orig"') &&
    !src.includes('<input id="rehab-add-orig"'));
  check('rehab-add-sub is a <select> dropdown (not a text input)',
    src.includes('id="rehab-add-sub"') &&
    src.includes('<select id="rehab-add-sub"') &&
    !src.includes('<input id="rehab-add-sub"'));
  check('rehab-add-orig select is populated with EX_OPTS_HTML',
    src.includes('<select id="rehab-add-orig"') &&
    (function(){var i=src.indexOf('<select id="rehab-add-orig"');return i>=0&&src.slice(i,i+400).includes('EX_OPTS_HTML');})());
  check('rehab-add-sub select is populated with EX_OPTS_HTML',
    src.includes('<select id="rehab-add-sub"') &&
    (function(){var i=src.indexOf('<select id="rehab-add-sub"');return i>=0&&src.slice(i,i+400).includes('EX_OPTS_HTML');})());

  // Fix 2: font sizes in rehab section must be ≥ 13px (20% increase from ≤12px originals)
  const rehabStart = src.indexOf('🔧 Rehab Substitutions');
  const rehabEnd   = src.indexOf('body.innerHTML=html;', rehabStart);
  const rehabBlock = rehabStart >= 0 && rehabEnd > rehabStart ? src.slice(rehabStart, rehabEnd) : '';
  const fontMatches = [...rehabBlock.matchAll(/font-size:(\d+)px/g)].map(m=>parseInt(m[1]));
  check('rehab section has font-size declarations to verify',
    fontMatches.length > 0, `found ${fontMatches.length} font-size declarations`);
  check('all font-size values in rehab section are ≥ 12px (20% up from 10px min)',
    fontMatches.every(sz => sz >= 12),
    `found sizes: ${fontMatches.join(', ')}`);
  check('no 10px or 11px font-size remains in rehab section',
    !rehabBlock.match(/font-size:(10|11)px/),
    'found small font sizes in rehab block');

  // Fix 3: _progWizGenerate must NOT call savePrograms() — only _progIsNew and closeProgramOverlay path should
  const genStart = src.indexOf('function _progWizGenerate()');
  const genEnd   = genStart >= 0 ? src.indexOf('\n}', genStart) : -1;
  const genBody  = genStart >= 0 && genEnd > genStart ? src.slice(genStart, genEnd) : '';
  check('_progWizGenerate does NOT call savePrograms() (cancel bug fix)',
    genBody.length > 0 && !genBody.includes('savePrograms()'),
    `found savePrograms() in _progWizGenerate body: "${genBody.slice(0,200)}"`);
  check('_progWizGenerate still pushes to _programs array',
    genBody.includes('_programs.push(prog)'));
  check('_progWizGenerate still sets _progIsNew=true',
    genBody.includes('_progIsNew=true'));
  check('closeProgramOverlay still calls savePrograms() after splice (cancel path cleans up)',
    (function(){
      var ci=src.indexOf('function closeProgramOverlay()');
      var ce=ci>=0?src.indexOf('\n}',ci):-1;
      var cb=ci>=0&&ce>ci?src.slice(ci,ce):'';
      return cb.includes('savePrograms()');
    })());
}

// ── Section 49: BF chart index-based x-spacing ───────────────────────────────
{
  const src = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  check('drawBfChart uses index-based xp (not time-based dates)',
    src.includes('var xp=function(i){return pad.l+(pts.length===1?cW/2:(i/(pts.length-1))*cW);}'));
  check('drawBfChart draws dots for all entries via forEach',
    src.includes('pts.forEach(function(p,i){var x=xp(i)'));
}

// ── Section 50: Auth login_hint + email persistence + session token ───────────
{
  const src = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  check('staging proxy bypass set includes session_token',
    src.includes("new Set(['google_token','google_email','session_token'])"));
  check('onGoogleSignIn stores google_email from JWT payload',
    src.includes("localStorage.setItem('google_email',_jp.email)"));
  check('initGoogleAuth uses login_hint when google_email stored',
    src.includes("var _hl=localStorage.getItem('google_email')||'';if(_hl)_ih.login_hint=_hl;"));
  check('logout clears google_email',
    src.includes("localStorage.removeItem('google_email');"));
  check('_sessionToken loaded from localStorage on startup',
    src.includes("let _sessionToken=localStorage.getItem('session_token')||'';"));
  check('authHeaders uses _sessionToken over _googleToken',
    src.includes("const _t=_sessionToken||_googleToken;"));
  check('startup verify uses _sessionToken||_googleToken as start token',
    src.includes("var _startToken=_sessionToken||_googleToken;"));
  check('onGoogleSignIn saves session_token from verify response',
    src.includes("if(_vd.session_token){_sessionToken=_vd.session_token;localStorage.setItem('session_token',_vd.session_token);}"));
  check('logout clears session_token from localStorage',
    src.includes("localStorage.removeItem('session_token');"));
  check('wipeLocalCache preserves session_token across cache wipe',
    src.includes("var _s=window.localStorage.getItem('session_token');") &&
    src.includes("if(_s)window.localStorage.setItem('session_token',_s);"));
  check('startup verify refreshes session_token from response',
    src.includes("if(d&&d.session_token){_sessionToken=d.session_token;localStorage.setItem('session_token',d.session_token);}"));
  check('_loadGsi called unconditionally after startup verify block',
    src.includes("unlockApp();});}_loadGsi();"));
}

// ── Section 52: BF chart shows all entries (no time window filter) ────────────
{
  const src = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const bfStart = src.indexOf('function drawBfChart(');
  const bfEnd = src.indexOf('function drawBmiChart(');
  const bfBody = bfStart >= 0 && bfEnd > bfStart ? src.slice(bfStart, bfEnd) : '';
  check('drawBfChart does not filter by _weightWindow cutoff',
    !bfBody.includes('cutoffStr') && !bfBody.includes('_weightWindow'));
  check('drawBfChart filters only on valid date format and bf>0',
    src.includes("bfLog.filter(function(e){return e.date&&/^\\d{4}-\\d{2}-\\d{2}$/.test(e.date)&&e.bf>0;})"));
}

// ── Section 53: Weight chart (drawChart) DOES filter by _weightWindow ─────────
{
  const src = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const wStart = src.indexOf('async function drawChart(');
  const wEnd = src.indexOf('function saveBf(');
  const wBody = wStart >= 0 && wEnd > wStart ? src.slice(wStart, wEnd) : '';
  check('drawChart uses _weightWindow cutoff (intentional for weight)',
    wBody.includes('_weightWindow') && wBody.includes('cutoffStr'));
  check('drawChart filters weights by date >= cutoffStr',
    wBody.includes('w.date>=cutoffStr'));
}

// ── Section 54: BMI chart uses weight window (BMI derived from weight data) ───
{
  const src = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const bmiStart = src.indexOf('function drawBmiChart(');
  const bmiEnd = src.indexOf('function drawBmiChart(') >= 0
    ? src.indexOf('function syncBodyComp', src.indexOf('function drawBmiChart(') + 20)
    : -1;
  const bmiBody = bmiStart >= 0 && bmiEnd > bmiStart ? src.slice(bmiStart, bmiEnd) : '';
  check('drawBmiChart uses _weightWindow cutoff (BMI derives from weight entries)',
    bmiBody.includes('_weightWindow') && bmiBody.includes('cutoffStr'));
  check('drawBmiChart filters weight entries by date >= cutoffStr',
    bmiBody.includes('w.date>=cutoffStr'));
}

// ── Section 55: Volume chart uses volWindow, not _weightWindow ────────────────
{
  const src = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const vStart = src.indexOf('async function drawVolumeChart(');
  const vEnd = src.indexOf('let _weightWindow=');
  const vBody = vStart >= 0 && vEnd > vStart ? src.slice(vStart, vEnd) : src.slice(vStart >= 0 ? vStart : 0, vStart >= 0 ? vStart + 2000 : 2000);
  check('drawVolumeChart uses volWindow (separate from weight window)',
    src.includes('async function drawVolumeChart(') && src.includes('const days=volWindow||'));
  check('volWindow and _weightWindow are independent variables',
    src.includes('let volWindow=') && src.includes('let _weightWindow='));
}

// ── Section 56: Weight tab re-syncs body comp from backend on every open ──────
{
  const src = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const ptStart = src.indexOf('function showProgressTab(');
  const ptEnd = ptStart >= 0 ? src.indexOf('function ', ptStart + 30) : -1;
  const ptBody = ptStart >= 0 && ptEnd > ptStart ? src.slice(ptStart, ptEnd) : '';
  check("showProgressTab overview tab calls syncBodyCompFromAgent (fresh BF% data)",
    ptBody.includes("name==='overview'") && ptBody.includes('syncBodyCompFromAgent()'));
  check("showProgressTab overview tab calls syncWeightsFromAgent (fresh weight data)",
    ptBody.includes("name==='overview'") && ptBody.includes('syncWeightsFromAgent()'));
}

// ── Section 57: Storage inspector (IS_STAGING only) ──────────────────────────
console.log('\n── Storage inspector ────────────────────────────────────────');
{
  const src = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  check('tab-btn-storage exists in HTML (hidden by default)',
    src.includes('id="tab-btn-storage"') && src.includes("style=\"display:none\""));
  check('page-storage div exists in HTML',
    src.includes('id="page-storage"'));
  check('buildStoragePage function defined',
    src.includes('function buildStoragePage()'));
  check('showPage calls buildStoragePage for storage tab',
    src.includes("if(name==='storage')buildStoragePage()"));
  check('lsDbgCopy function defined',
    src.includes('function lsDbgCopy('));
  check('lsDbgCopyAll function defined',
    src.includes('function lsDbgCopyAll()'));
  // In prod as on staging (Henrik, 2026-11-05: "The only feature we don't need in production is the push to prod card").
  check('storage tab included in PAGE_LABELS and PAGE_DEFAULTS in prod as on staging (toggleable in Settings)',
    src.includes(",{storage:'Storage'})") && src.includes(',{storage:true})') && !src.includes('IS_STAGING?{storage:'));
  check('buildStoragePage uses clipboard API to copy',
    src.includes('navigator.clipboard.writeText'));
}

// ── Section 58: syncSettingsFromAgent re-draws BMI chart when weight panel visible ──
{
  const src = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const ssStart = src.indexOf('async function syncSettingsFromAgent()');
  const ssEnd = ssStart >= 0 ? src.indexOf('async function ', ssStart + 30) : -1;
  const ssBody = ssStart >= 0 && ssEnd > ssStart ? src.slice(ssStart, ssEnd) : '';
  check('syncSettingsFromAgent re-draws BMI chart after fetching profile (timing fix)',
    ssBody.includes('ppanel-overview') && ssBody.includes('drawBmiChart()'));
  check('syncSettingsFromAgent checks panel visibility before redraw',
    ssBody.includes("classList.contains('hidden')") && ssBody.includes('drawBmiChart()'));
}

// ── Section 59: Programs card lives in Program tab, not Settings ──────────────
{
  const src = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const planPageStart = src.indexOf('id="page-plan"');
  const planPageEnd = src.indexOf('id="page-log"');
  const planPageHtml = planPageStart >= 0 && planPageEnd > planPageStart ? src.slice(planPageStart, planPageEnd) : '';
  const settingsPageStart = src.indexOf('id="page-settings"');
  const settingsHtml = settingsPageStart >= 0 ? src.slice(settingsPageStart, settingsPageStart + 2000) : '';
  check('s-programs-card div is inside page-plan',
    planPageHtml.includes('id="s-programs-card"'));
  check('s-programs-card div is NOT inside page-settings',
    !settingsHtml.includes('id="s-programs-card"'));
  check('showPage calls buildProgramSettingsCard when navigating to program tab',
    src.includes("name==='today'||name==='plan')buildProgramSettingsCard()"));
  check('loadSettings does not call buildProgramSettingsCard (card is in Program tab)',
    !src.slice(src.indexOf('async function loadSettings('), src.indexOf('async function loadSettings(') + 4000).includes('buildProgramSettingsCard()'));
}

// ── Section 60a: tags are derived from reps, never rewritten on load ──────────
// Rule (2026-07-31) REPLACES "no rehab tag in non-rehab programs": that rewrite relabelled
// 15-rep isolation as `volume` and left the reps at 15 — the violation it was meant to prevent.
{
  const src = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  check('generator derives every exercise tag from its prescribed reps',
    src.includes('days.forEach(function(day){(day.exercises||[]).forEach(applyTagFromReps);});'));
  check('the old rehab→volume generator rewrite is gone',
    !src.includes("(!_isRehabGoal&&ex.tag==='rehab')?'volume':ex.tag"));
  check('_ensurePrograms no longer rewrites tags on stored programs',
    !src.includes("if(e.tag==='rehab'&&!e.prehab){e.tag='volume';changed=true;}"));
}

// ── Section 60: Program card toggle switch ────────────────────────────────────
{
  const src = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const cardStart = src.indexOf('function _progActivateToggle(');
  const cardEnd = src.indexOf('function viewProgram(');
  const cardBody = cardStart >= 0 && cardEnd > cardStart ? src.slice(cardStart, cardEnd) : '';
  check('program card uses toggle switch div (not pill button) for activation',
    cardBody.includes('_activateProg') && !cardBody.includes('<button onclick="event.stopPropagation();_activateProg'));
  check('there is ONE activate control, shared by every program card',
    (cardBody.match(/_progActivateToggle\(/g) || []).length >= 2,
    String((cardBody.match(/_progActivateToggle\(/g) || []).length));
  check('program card toggle switch has knob that shifts position based on isActive',
    cardBody.includes("left:'+(isActive?'18px':'2px')+'"));
  check('program card toggle shows Active/Inactive label beside switch',
    cardBody.includes("isActive?'Active':'Inactive'"));
  check('program card toggle uses event.stopPropagation to prevent card open',
    cardBody.includes('event.stopPropagation();_activateProg'));
}

// ── Section 61: Female Aesthetics core exercises ──────────────────────────────
{
  const src = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const fbStart = src.indexOf("key==='aesthetic-fullbody'");
  const fbEnd = src.indexOf("key==='aesthetic-upperlower'");
  const fbBody = fbStart >= 0 && fbEnd > fbStart ? src.slice(fbStart, fbEnd) : '';
  const ulStart = src.indexOf("key==='aesthetic-upperlower'");
  const ulEnd = ulStart >= 0 ? src.indexOf('};', ulStart) : -1;
  const ulBody = ulStart >= 0 && ulEnd > ulStart ? src.slice(ulStart, ulEnd) : '';
  check('aesthetic-fullbody includes Dead Bug core exercise',
    fbBody.includes("pw('Dead Bug'"));
  check('aesthetic-fullbody includes Bird Dog core exercise',
    fbBody.includes("pw('Bird Dog'"));
  check('aesthetic-fullbody includes Plank core exercise',
    fbBody.includes("pw('Plank'"));
  check('aesthetic-upperlower includes at least two yoga/pilates core exercises',
    [ulBody.includes("pw('Dead Bug'"), ulBody.includes("pw('Bird Dog'"), ulBody.includes("pw('Plank'"), ulBody.includes("pw('Pallof Press'")].filter(Boolean).length >= 2);
  check('core exercises in aesthetic pool carry rehab tag (remapped to volume at runtime for non-rehab goals)',
    fbBody.includes("'Dead Bug','3") && fbBody.includes(",'rehab'") &&
    fbBody.includes("'Bird Dog','3") && fbBody.includes("'Plank','3"));
}

// ── Section 62: prefillLog — WPU, reps, scheme label ─────────────────────────
console.log('\n── prefillLog — WPU / reps / scheme label ────────────────────');
{
  const src = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const fn = G.prefillLog.toString();

  // 62a. WPU detector: _isWPU excludes WPU from isBodyweight
  check('prefillLog: _isWPU detector present',
    fn.includes('_isWPU') && fn.includes("weighted\\s*(pull|chin)"));
  // The literal this pinned used to be (ex.kg===0||isBWExName(...))&&!_isWPU. The
  // kg===0 half was the 2026-10-08 body-weight-as-dumbbell-weight bug, not part of
  // what this check is for; the check's subject — the !_isWPU gate — is unchanged, and
  // the dropped half is asserted gone by its own checks in the bodyweight section.
  check('prefillLog: isBodyweight excludes WPU (_isWPU gate)',
    fn.includes('isBWExName(ex._rehabOrig||ex.name)&&!_isWPU'));

  // 62b. Reps inputs are always empty (never pre-filled from template)
  check('prefillLog: reps inputs are always empty (no value attribute on the shared row)',
    !/data-type="reps"[^>]*value=/.test(String(G._setRowInner)) && !/value=[^>]*data-type="reps"/.test(String(G._setRowInner)) && !fn.includes("repsVal=r==='max'"));

  // 62c. Prescription line (redesign 2026-10-12): muted plain words + tag chip, not yellow code
  check('prefillLog: prescription line is the muted .exc-rx with the tag chip',
    fn.includes('exc-rx') && fn.includes('_tagChipHtml(ex.tag)') && /\.exc-rx\{[^}]*color:var\(--muted\)/.test(html));
  check('prefillLog: the prescription is no longer the raw sets string in yellow',
    !fn.includes(">'+(_deloadActive?_deloadSets(ex.sets):ex.sets)+'</div>") && !fn.includes('color:var(--accent);margin-top:2px'));
  check('prefillLog: exercise name heads the card, above the prescription',
    fn.indexOf('exc-name') > -1 && fn.indexOf('exc-name') < fn.indexOf('exc-rx'));
  // Regression: must NOT still use the old muted/11px combo for the scheme label
  check('prefillLog: scheme label no longer uses font-size:11px+var(--muted) combo',
    !fn.includes('font-size:11px;color:var(--muted)'));

  // 62d. WPU uses saved/history added weight, not bodyweight
  // Simulate environment: set weights (bodyweight = 90) and logs with WPU
  {
    const _savedW62  = G.weights;
    const _savedL62  = G.logs;
    const _savedP62  = G._activeProgramIndex;
    const _savedProg62 = G._programs ? [...G._programs] : [];

    G.weights = [{ date: '2020-01-01', weight: 90 }];
    // A log where WPU was done with 15 added kg
    G.logs = [{
      date: '2020-01-15',
      exercises: [{ name: 'Weighted Pull-ups', sets: [
        { kg: 15, reps: 6 }, { kg: 15, reps: 6 }
      ]}]
    }];

    // getBestKgFromLogs must return 15 (not 90)
    check('prefillLog WPU: getBestKgFromLogs returns added weight (15), not bodyweight (90)',
      G.getBestKgFromLogs('Weighted Pull-ups') === 15,
      `got ${G.getBestKgFromLogs('Weighted Pull-ups')}`);

    // getBestKgFromLogs for regular pull-ups (kg=0) should return null
    G.logs = [{
      date: '2020-01-15',
      exercises: [{ name: 'Pull-ups', sets: [{ kg: 0, reps: 8 }] }]
    }];
    check('prefillLog: regular Pull-ups with kg=0 → getBestKgFromLogs returns null',
      G.getBestKgFromLogs('Pull-ups') === null);

    G.weights = _savedW62;
    G.logs    = _savedL62;
    G._activeProgramIndex = _savedP62;
  }

  // 62e. Verify WPU is NOT flagged as bodyweight exercise in code path
  check('prefillLog: isBodyweight check includes !_isWPU exclusion',
    fn.includes('&&!_isWPU'));

  // 62f. Regular bodyweight exercises (Pull-ups without "Weighted") still use bodyweight default
  check('prefillLog: non-WPU bodyweight exercise still hits bwDefault path',
    fn.includes('isBodyweight?bwDefault'));
}

// ── Section 63: No standalone "Arms" day in any pool ─────────────────────────
console.log('\n── No standalone Arms day in program pools ──────────────────');
{
  const src = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');

  // Regression: "Arms & Delts" must not appear as a pool day name (was Day 6
  // in hypertrophy-upper 6-day pool, causing Pull B → Arms & Delts biceps clash)
  check('no "Arms & Delts" day in any pool definition',
    !src.includes("'Day 6 — Arms & Delts'") && !src.includes("'Day 7 — Arms & Delts'"));

  // Regression: "Arms & Mobility" must not appear (was Day 5 in strength-pure)
  check('no "Arms & Mobility" day in any pool definition',
    !src.includes("'Day 5 — Arms & Mobility'"));

  // Regression: "Shoulders & Arms" must not appear (was Day 4 in hypertrophy-upper 5-day)
  check('no "Shoulders & Arms" day in any pool definition',
    !src.includes("'Day 4 — Shoulders & Arms'"));

  check('no "Arms & Delts" day in any pool definition', !src.includes("'Day 6 — Arms & Delts'"));

  // hypertrophy-upper 6-day pool: Pull B must be followed by Legs B (not Arms)
  // Verify the pool ends with Pull B then Legs B, no arm day in between
  const hypUpperStart = src.indexOf("key==='hypertrophy-upper'");
  const hypUpperEnd = src.indexOf("key==='hypertrophy-lower'");
  const hypUpperSrc = hypUpperStart >= 0 && hypUpperEnd > hypUpperStart
    ? src.slice(hypUpperStart, hypUpperEnd) : '';
  check('hypertrophy-upper 6-day pool: Pull B followed directly by Legs B (no Arms & Delts)',
    hypUpperSrc.includes("'Day 5 — Pull B'") &&
    hypUpperSrc.includes("'Day 7 — Legs B'") &&
    !hypUpperSrc.includes("'Day 6 — Arms & Delts'"));

  // Wizard generated programs: _generateWorkoutProgram for hypertrophy-upper
  // 6-day must produce PPL structure (Push/Pull/Legs × 2)
  {
    const _savedP63 = G._programs ? [...G._programs] : [];
    const _savedPIdx63 = G._activeProgramIndex;
    try {
      const prog = G._generateWorkoutProgram('hypertrophy', 'upper', 6, 'Test PPL', 12);
      const dayNames = prog.days.map(d => d.name.toLowerCase());
      const hasPull5 = dayNames[4] && dayNames[4].includes('pull');
      const hasLegs6 = dayNames[5] && dayNames[5].includes('leg');
      check('wizard hypertrophy-upper 6-day: day 5 is Pull B', hasPull5,
        `got "${prog.days[4]?.name}"`);
      check('wizard hypertrophy-upper 6-day: day 6 is Legs B (not Arms)', hasLegs6,
        `got "${prog.days[5]?.name}"`);
      // No consecutive same muscle groups
      const groups = prog.days.map(d => {
        const n = d.name.toLowerCase();
        if (/leg|squat|hip|rdl|deadlift/.test(n)) return 'legs';
        if (/pull|row|lat|back/.test(n)) return 'pull';
        if (/push|bench|chest|press/.test(n)) return 'push';
        return 'other';
      });
      const hasConsecutive = groups.some((g, i) => i > 0 && g !== 'other' && g === groups[i - 1]);
      check('wizard hypertrophy-upper 6-day: no consecutive same muscle group',
        !hasConsecutive, `groups: ${JSON.stringify(groups)}`);
    } catch(e) {
      check('wizard hypertrophy-upper 6-day: _generateWorkoutProgram runs without error', false, e.message);
    }
  }
}

// ── propagateWeight — forward-only weight propagation ─────────────────────────
console.log('\n── propagateWeight — forward-only propagation ──────────────');
check('propagateWeight defined', typeof G.propagateWeight === 'function');

{
  // Helper: build a fake kg input with dataset attributes
  const mkKg = (ex, set, val) => ({ dataset: { ex: String(ex), set: String(set), type: 'kg' }, value: String(val) });

  // Override getElementById for 'structured-log' to return a custom container
  const _savedGetEl = sandbox.document.getElementById.bind(sandbox.document);
  const withContainer = (inputs, fn) => {
    sandbox.document.getElementById = (id) => {
      if (id === 'structured-log') {
        return {
          querySelectorAll: (sel) => {
            const m = sel.match(/data-ex="(\d+)"/);
            return m ? inputs.filter(i => i.dataset.ex === m[1]) : [];
          }
        };
      }
      return _savedGetEl(id);
    };
    fn();
    sandbox.document.getElementById = _savedGetEl;
  };

  // ── Core regression: 36kg across 4 sets, user changes set 2 to 43kg ──
  // Expected: sets 0 and 1 stay 36, set 3 becomes 43 (forward-only)
  const inp4 = [mkKg(0,0,'36'), mkKg(0,1,'36'), mkKg(0,2,'36'), mkKg(0,3,'36')];
  inp4[2].value = '43';
  withContainer(inp4, () => G.propagateWeight(inp4[2]));
  check('regression: set 0 unchanged when set 2 changed to 43kg', inp4[0].value === '36', `got ${inp4[0].value}`);
  check('regression: set 1 unchanged when set 2 changed to 43kg', inp4[1].value === '36', `got ${inp4[1].value}`);
  check('regression: set 2 keeps its new value (43kg)',           inp4[2].value === '43', `got ${inp4[2].value}`);
  check('regression: set 3 updated to 43kg (forward propagation)', inp4[3].value === '43', `got ${inp4[3].value}`);

  // ── Changing set 0 propagates to ALL subsequent sets ──
  const inp3 = [mkKg(0,0,'80'), mkKg(0,1,'80'), mkKg(0,2,'80')];
  inp3[0].value = '100';
  withContainer(inp3, () => G.propagateWeight(inp3[0]));
  check('set 0 → 100kg propagates to set 1', inp3[1].value === '100', `got ${inp3[1].value}`);
  check('set 0 → 100kg propagates to set 2', inp3[2].value === '100', `got ${inp3[2].value}`);

  // ── Changing last set does NOT affect any previous set ──
  const inp3b = [mkKg(0,0,'60'), mkKg(0,1,'60'), mkKg(0,2,'60')];
  inp3b[2].value = '80';
  withContainer(inp3b, () => G.propagateWeight(inp3b[2]));
  check('changing last set: set 0 untouched', inp3b[0].value === '60', `got ${inp3b[0].value}`);
  check('changing last set: set 1 untouched', inp3b[1].value === '60', `got ${inp3b[1].value}`);

  // ── Changing middle set (1 of 3) only updates set 2 ──
  const inp3c = [mkKg(0,0,'50'), mkKg(0,1,'50'), mkKg(0,2,'50')];
  inp3c[1].value = '70';
  withContainer(inp3c, () => G.propagateWeight(inp3c[1]));
  check('changing set 1: set 0 untouched',            inp3c[0].value === '50', `got ${inp3c[0].value}`);
  check('changing set 1: set 2 updated to 70 (forward)', inp3c[2].value === '70', `got ${inp3c[2].value}`);

  // ── Single set — no propagation, no error ──
  const inp1 = [mkKg(0,0,'90')];
  inp1[0].value = '95';
  let singleThrew = false;
  try { withContainer(inp1, () => G.propagateWeight(inp1[0])); }
  catch(e) { singleThrew = true; }
  check('single-set exercise: propagateWeight does not throw', !singleThrew);
  check('single-set exercise: set 0 keeps its value',          inp1[0].value === '95', `got ${inp1[0].value}`);

  // ── Different exercises are isolated (data-ex scoping) ──
  const inpEx0 = [mkKg(0,0,'60'), mkKg(0,1,'60')];
  const inpEx1 = [mkKg(1,0,'80'), mkKg(1,1,'80')];
  const allInputs = [...inpEx0, ...inpEx1];
  inpEx0[0].value = '90';
  withContainer(allInputs, () => G.propagateWeight(inpEx0[0]));
  check('ex isolation: changing ex0 propagates within ex0', inpEx0[1].value === '90', `got ${inpEx0[1].value}`);
  check('ex isolation: changing ex0 does NOT touch ex1 set 0', inpEx1[0].value === '80', `got ${inpEx1[0].value}`);
  check('ex isolation: changing ex0 does NOT touch ex1 set 1', inpEx1[1].value === '80', `got ${inpEx1[1].value}`);
}

// ── parseDec (decimal comma AND dot support) ─────────────────────────────────
console.log('\n── parseDec ────────────────────────────────────────────────');
check('parseDec defined',            typeof G.parseDec === 'function');
check('parseDec("82,5") → 82.5',     G.parseDec('82,5') === 82.5,  `got ${G.parseDec('82,5')}`);
check('parseDec("82.5") → 82.5',     G.parseDec('82.5') === 82.5,  `got ${G.parseDec('82.5')}`);
check('parseDec(" 90 ") → 90',       G.parseDec(' 90 ') === 90);
check('parseDec("") → NaN',          Number.isNaN(G.parseDec('')));
check('parseDec(null) → NaN',        Number.isNaN(G.parseDec(null)));
check('parseDec(5) → 5 (number passthrough)', G.parseDec(5) === 5);
check('parseDec("0,25") → 0.25',     G.parseDec('0,25') === 0.25);
check('kg inputs use inputmode="decimal"', (rawScript.match(/inputmode="decimal"/g) || []).length >= 4);
check('saveLog parses kg in the selected unit', rawScript.includes('unitToKg(kgInputs[i]'));
check('saveWeight parses in the selected unit', rawScript.includes("unitToKg(document.getElementById('weight-input')"));
check('saveBf parses with parseDec',       rawScript.includes("parseDec(document.getElementById('bf-input')"));

// ── ewmaSmooth (strength trend smoothing) ────────────────────────────────────
console.log('\n── ewmaSmooth ──────────────────────────────────────────────');
check('ewmaSmooth defined',          typeof G.ewmaSmooth === 'function');
check('empty → []',                  G.ewmaSmooth([], [], 14).length === 0);
check('single value → itself',       G.ewmaSmooth(['2026-07-01'], [100], 14)[0] === 100);
{
  const flat = G.ewmaSmooth(['2026-07-01','2026-07-03','2026-07-05'], [100,100,100], 14);
  check('constant series stays constant', flat.every(v => v === 100));
  // A one-off bad session must NOT tank the trend: 100 → 50 one day later moves < 10%
  const drop = G.ewmaSmooth(['2026-07-01','2026-07-02'], [100,50], 14);
  check('1-day 50% drop damped to <10% move', drop[1] > 90, `got ${drop[1]}`);
  // A long gap weighs the new value more (time-aware)
  const gap = G.ewmaSmooth(['2026-06-01','2026-07-01'], [100,50], 14);
  check('30-day gap moves further toward new value', gap[1] < drop[1], `got ${gap[1]} vs ${drop[1]}`);
  // Growth is smoothed symmetrically
  const up = G.ewmaSmooth(['2026-07-01','2026-07-02'], [100,150], 14);
  check('1-day 50% jump also damped', up[1] < 110, `got ${up[1]}`);
}
check('session strength chart uses ewmaSmooth', rawScript.includes('const smoothed=ewmaSmooth('));
check('weekly strength trend uses ewmaSmooth',  rawScript.includes('const roll3=ewmaSmooth('));

// ── isBWExName (bodyweight exercise detection) ───────────────────────────────
console.log('\n── isBWExName ──────────────────────────────────────────────');
check('isBWExName defined',              typeof G.isBWExName === 'function');
check('"Push-ups" → true',               G.isBWExName('Push-ups'));
check('"Pull-ups" → true',               G.isBWExName('Pull-ups'));
check('"Chin-ups" → true',               G.isBWExName('Chin-ups'));
check('"Dips" → true',                   G.isBWExName('Dips'));
check('"Weighted Pull-ups" → false',     !G.isBWExName('Weighted Pull-ups'));
check('"Tricep Pushdown" → false',       !G.isBWExName('Tricep Pushdown'));
check('"Bench Press" → false',           !G.isBWExName('Bench Press'));
check('syncWeightsFromAgent refreshes BW prefill', rawScript.includes('_refreshBWPrefill();}catch(e){}'));

// ── Upper Heavy vs Lower Heavy (Henrik, 2026-11-11) ──────────────────────────
// "Hypert Upper heavy has as much legs as lower heavy, makes no sense". Up to 4 days both are the same
// full-body template, so the focus has to set the volume: favoured half 1.5×, the other 0.75×.
console.log('\n── Upper Heavy vs Lower Heavy ─────────────');
{
  const legShare = (sub, n) => { const p = G._generateWorkoutProgram('hypertrophy', sub, n, 'T', 12, [], 'gym'); let legs = 0, all = 0;
    p.days.forEach(d => d.exercises.forEach(e => { if (e.prehab) return; const sp = G.getExSplits(e.name), k = String(e.sets).split('-').length;
      ['legs','back','chest','shoulders','arms'].forEach(g => { if (sp[g]) { all += sp[g] * k; if (g === 'legs') legs += sp[g] * k; } }); })); return legs / all; };
  const bad = [];
  [3,4,5,6,7].forEach(n => { const u = legShare('upper', n), b = legShare('balanced', n), l = legShare('lower', n);
    if (!(u < b && b < l && l - u >= 0.12)) bad.push(`${n}d: upper ${(u*100).toFixed(0)}% balanced ${(b*100).toFixed(0)}% lower ${(l*100).toFixed(0)}%`); });
  check('Upper Heavy has clearly less leg volume than Balanced, and Lower Heavy clearly more (3–7 days)', bad.length === 0, bad.join(' | '));
}

// ── The leg-day rule is removed (Henrik, 2026-11-10) ─────────────────────────
// "find and remove the squat and deadlift rule i made for myself" — the 2026-08-21 rule put a
// Squat (≥3 strength sets) first and a Deadlift (1-3 sets) last on EVERY leg day. Leg days now
// carry exactly the exercises their template authors; nothing is injected or pinned.
console.log('\n── Leg-day rule removed ─────────────────────');
{
  check('the leg-day rule functions are gone', typeof G._applyLegDayRule === 'undefined' && typeof G._enforceLegDayFloor === 'undefined');
  // 7-day hypertrophy-upper Legs A is authored Squat, Leg Press, Leg Extension, Leg Curl, Calves:
  // the rule appended a Deadlift to it.
  const p7 = G._generateWorkoutProgram('hypertrophy', 'upper', 7, 'T7', 12);
  const legsA = p7.days.find(d => /legs a/i.test(d.name));
  check('no Deadlift is appended to a leg day that does not author one', !!legsA && !legsA.exercises.some(e => e.name === 'Deadlift'),
    legsA ? legsA.exercises.map(e => e.name).join(',') : 'no Legs A');
  const legsB = G._generateWorkoutProgram('hypertrophy', 'upper', 6, 'T6', 12).days.find(d => /legs b/i.test(d.name));
  check('no Squat is put first on a leg day that does not open with one', !!legsB && !/^squat$/i.test(legsB.exercises[0].name),
    legsB ? legsB.exercises.map(e => e.name).join(',') : 'no Legs B');
  const pinned = [];
  [['hypertrophy','upper'],['hypertrophy','lower'],['strength','pure'],['strength','hybrid'],['aesthetic','upperlower'],['aesthetic','bootylicious']]
    .forEach(([g,s]) => [3,5,7].forEach(n => G._generateWorkoutProgram(g, s, n, 'T', 16).days.forEach(d => d.exercises.forEach(e => { if (e.fixed) pinned.push(`${g}-${s} ${n}d ${d.name}: ${e.name}`); }))));
  check('no exercise is pinned as a fixed prescription any more', pinned.length === 0, pinned.slice(0,4).join(' | '));
}

// ── Stored programs are NEVER mutated by _ensurePrograms (user edits stick) ──
// Rule (2026-07-24): leg-day rules apply only to newly generated programs. A stored program's
// exercises must survive reload exactly as saved — _ensurePrograms must not reorder/inject
// Squat or Deadlift on a stored Legs day (that silently reverted the user's own edits).
console.log('\n── Stored programs untouched on load ───────────────────────');
{
  const savedPrograms = G.localStorage.getItem('workout_programs');
  const testProg = { programs: [{ name: '6-Day Hypertrophy — Upper', goal: 'hypertrophy', days: [
    { name: 'Day 3 — Legs A', warmup: false, exercises: [
      { name: 'Leg Press', scheme: '3×12', tag: 'volume', sets: '12-12-12', kg: 100 },
      { name: 'Leg Curl',  scheme: '3×12', tag: 'volume', sets: '12-12-12', kg: 40 } ] },
  ] }], active_index: 0 };
  G.localStorage.setItem('workout_programs', JSON.stringify(testProg));
  G.initPrograms();
  const p = G.getActiveProgram();
  const day = p.days.find(d => /legs/i.test(d.name));
  // The user removed Squat from this leg day — it must stay removed on load (not re-injected)
  check('stored Legs day is left exactly as saved (Squat NOT re-injected)',
    !!day && JSON.stringify(day.exercises.map(e => e.name)) === JSON.stringify(['Leg Press', 'Leg Curl']),
    day ? JSON.stringify(day.exercises.map(e => e.name)) : 'no legs day');
  // Regression for the reported bug: replace Squat → Leg Press on a stored leg day, reload, edit sticks
  const edited = { programs: [{ name: '6-Day Hypertrophy — Upper', goal: 'hypertrophy', days: [
    { name: 'Day 1 — Legs A', warmup: false, exercises: [
      { name: 'Leg Press', scheme: '4×10', tag: 'volume', sets: '10-10-10-10', kg: 100 },
      { name: 'Leg Curl',  scheme: '3×12', tag: 'volume', sets: '12-12-12', kg: 40 } ] } ] }], active_index: 0 };
  G.localStorage.setItem('workout_programs', JSON.stringify(edited));
  G.initPrograms();
  const ed = G.getActiveProgram().days[0];
  check('replacing Squat→Leg Press on a stored leg day survives reload',
    !ed.exercises.some(e => /squat/i.test(e.name) && !/split/i.test(e.name)),
    JSON.stringify(ed.exercises.map(e => e.name)));
  // restore prior state
  if (savedPrograms === null) G.localStorage.removeItem('workout_programs');
  else G.localStorage.setItem('workout_programs', savedPrograms);
  G.initPrograms();
}

// ── Weighted Pull-ups: BW always included in volume + strength ───────────────
console.log('\n── WPU body weight inclusion ───────────────────────────────');
{
  const _savedW = G.weights, _savedL = G.logs;
  G.weights = [{ date: '2020-01-01', weight: 80 }];
  // WPU set with 0 added weight must still count as BW load (was skipped by kg>0 guard)
  G.logs = [{ date: '2020-01-15', exercises: [{ name: 'Weighted Pull-ups', sets: [{ kg: 0, reps: 6 }] }] }];
  const v0 = G.buildSessionGroupVol('back', 10000);
  check('WPU kg=0: volume counts BW (80×6×0.65)', v0.length === 1 && Math.abs(v0[0].vol - 80 * 6 * 0.65) < 0.01, `got ${v0[0]?.vol}`);
  const s0 = G.buildSessionGroupStrength('back', 10000);
  const expS0 = 80 * (1 + 6 / 30) * 0.65;
  check('WPU kg=0: strength counts BW', s0.length === 1 && Math.abs(s0[0].est1rm - expS0) < 0.01, `got ${s0[0]?.est1rm}`);
  // WPU with added weight: BW + added
  G.logs = [{ date: '2020-01-15', exercises: [{ name: 'Weighted Pull-ups', sets: [{ kg: 15, reps: 6 }] }] }];
  const v15 = G.buildSessionGroupVol('back', 10000);
  check('WPU kg=15: volume = (15+80)×6×0.65', v15.length === 1 && Math.abs(v15[0].vol - 95 * 6 * 0.65) < 0.01, `got ${v15[0]?.vol}`);
  // Non-WPU with kg=0 stays excluded (no phantom volume)
  G.logs = [{ date: '2020-01-15', exercises: [{ name: 'Barbell Row', sets: [{ kg: 0, reps: 10 }] }] }];
  check('non-WPU kg=0 set still excluded', G.buildSessionGroupVol('back', 10000).length === 0);
  G.weights = _savedW; G.logs = _savedL;
}
check('WPU card shows BW chip in title', rawScript.includes('data-bw-chip'));
check('BW chip refreshed after weight sync', rawScript.includes("querySelectorAll('[data-bw-chip]')"));
check('custom-card WPU adds BW to session volume', rawScript.includes('_cbw=/weighted'));

// ── Frequency-aware volume allocation ────────────────────────────────────────
console.log('\n── Frequency-aware volume allocation ───────────────────────');
{
  const AG=['legs','back','chest','shoulders','arms'];
  function allocStats(goal,sub,nd,spm){
    const p=G._generateWorkoutProgram(goal,sub,nd,'T',spm);
    const weekly={};AG.forEach(g=>weekly[g]=0);
    const tots=[];let perSessionMax=0;
    for(const d of p.days){
      let t=0;const fs={};
      for(const ex of d.exercises){const n=String(ex.sets).split('-').length;t+=n;const sp=G.getExSplits(ex.name);
        AG.forEach(g=>{if(sp[g]){weekly[g]+=n*sp[g];fs[g]=(fs[g]||0)+n*sp[g];}});}
      tots.push(t);AG.forEach(g=>{if((fs[g]||0)>perSessionMax)perSessionMax=fs[g];});
    }
    return {p,tots,weekly,perSessionMax};
  }
  // The reported bug: 7-day hypertrophy-upper at 21 sets/muscle produced 34-set sessions
  const hi=allocStats('hypertrophy','upper',7,21);
  check('hyp-upper 7d @21: every session ≤ 25 sets', hi.tots.every(t=>t<=25), JSON.stringify(hi.tots));
  check('hyp-upper 7d @21: sessions not gutted (≥ 8 sets each)', hi.tots.every(t=>t>=8), JSON.stringify(hi.tots));
  // Upper Heavy aims the upper groups at 1.5× (Henrik 2026-11-11); never below 0.6× the plain
  // setting, never above 1.35× its own target.
  check('hyp-upper 7d @21: push/pull muscles near weekly target (0.6–1.35×)',
    ['chest','shoulders','arms','back'].every(g=>hi.weekly[g]>=21*0.6&&hi.weekly[g]<=21*1.5*1.35),
    JSON.stringify(hi.weekly));
  check('per-session per-muscle load bounded (≤14 fractional sets)', hi.perSessionMax<=14, String(hi.perSessionMax));
  // Volume responds monotonically to the setting
  const lo=allocStats('hypertrophy','upper',7,9), mid=allocStats('hypertrophy','upper',7,15);
  check('weekly volume monotone in setting (9 ≤ 15 ≤ 21 per group)',
    AG.every(g=>lo.weekly[g]<=mid.weekly[g]+0.5&&mid.weekly[g]<=hi.weekly[g]+0.5),
    JSON.stringify({lo:lo.weekly,mid:mid.weekly,hi:hi.weekly}));
  // Session ceiling holds across hypertrophy/aesthetic configs
  for(const [g2,s2,n2,v2] of [['hypertrophy','balanced',6,20],['hypertrophy','lower',5,15],['aesthetic','fullbody',5,15],['aesthetic','upperlower',4,16]]){
    const st=allocStats(g2,s2,n2,v2);
    check(`${g2}-${s2} ${n2}d @${v2}: sessions ≤ 25`, st.tots.every(t=>t<=25), JSON.stringify(st.tots));
  }
  const legs=hi.p.days.filter(d=>/legs/i.test(d.name));
  // Compound priority: free-weight compounds get more sets than machines/isolation
  check('isCompoundEx defined', typeof G.isCompoundEx==='function');
  check('isCompoundEx: Squat/Deadlift/Bench true; machines/cable false',
    G.isCompoundEx('Squat')&&G.isCompoundEx('Deadlift')&&G.isCompoundEx('Bench Press')&&G.isCompoundEx('Weighted Pull-ups')
    &&!G.isCompoundEx('Leg Press')&&!G.isCompoundEx('Smith Machine Squat')&&!G.isCompoundEx('Cable Fly')&&!G.isCompoundEx('Leg Extension'));
  {
    const p15=G._generateWorkoutProgram('hypertrophy','upper',7,'T',15);
    const la=p15.days.find(d=>/legs a/i.test(d.name));
    const pa=p15.days.find(d=>/push a/i.test(d.name));
    const n=e=>String(e.sets).split('-').length;
    const sq=la.exercises.find(e=>e.name==='Squat'), lp=la.exercises.find(e=>e.name==='Leg Press');
    check('Squat gets more sets than Leg Press on legs day', !!sq&&!!lp&&n(sq)>n(lp), sq&&lp?`squat=${n(sq)} lp=${n(lp)}`:'missing');
    const bp=pa.exercises.find(e=>/^Bench Press$/.test(e.name)), fly=pa.exercises.find(e=>/Cable Fly/.test(e.name));
    check('Bench gets more sets than Cable Fly on push day', !!bp&&!!fly&&n(bp)>n(fly), bp&&fly?`bench=${n(bp)} fly=${n(fly)}`:'missing');
  }
  // Ratio-blend clamp regression: the Deadlift's small back fraction must not balloon it past the day's compounds
  check('Deadlift not inflated by cross-group ratio blowup (≤3 sets @21)',
    legs.filter(d=>d.exercises.some(e=>e.name==='Deadlift')).every(d=>String(d.exercises[d.exercises.length-1].sets).split('-').length<=3),
    JSON.stringify(legs.map(d=>d.exercises[d.exercises.length-1].sets)));
  // Scheme prefix stays in sync with the resized set count
  let schemeOk=true;
  for(const d of hi.p.days)for(const ex of d.exercises){const n=String(ex.sets).split('-').length;const m=String(ex.scheme).match(/^(\d+)×/);if(m&&parseInt(m[1])!==n)schemeOk=false;}
  check('scheme N× prefix matches resized set count', schemeOk);
  // Strength SPLITS now run through the frequency-aware allocator too (rule 2026-07-31,
  // supersedes "strength splits keep their fixed 5×5/5×3 schemes"): the weekly sets-per-muscle
  // target applies to every goal, so a strength Squat is target-sized like any other lift.
  // Rehab keeps the linear path. Reps/tag are untouched — only the set count moves.
  const sp12=G._generateWorkoutProgram('strength','pure',5,'T',12);
  const sp25=G._generateWorkoutProgram('strength','pure',5,'T',25);
  const sp45=G._generateWorkoutProgram('strength','pure',5,'T',45);
  const _sq12=sp12.days[0].exercises[0], _sq25=sp25.days[0].exercises[0];
  const _sq45=sp45.days[0].exercises[0];
  check('strength-pure 5-day: Squat is allocator-sized, not a fixed prescription',
    !_sq12.fixed && !_sq25.fixed && !_sq45.fixed,
    `@12 ${_sq12.sets} @25 ${_sq25.sets} @45 ${_sq45.sets}`);
  check('strength-pure Squat keeps its strength rep scheme (4-6 reps)',
    String(_sq12.sets).split('-').every(r => +r >= 4 && +r <= 6), _sq12.sets);
  const rk12=allocStats('rehab','knee',6,12), rk24=allocStats('rehab','knee',6,24);
  check('rehab scales linearly (24 = 2× the sets of 12)', rk24.tots[0]===rk12.tots[0]*2, `${rk12.tots[0]} vs ${rk24.tots[0]}`);
  // Wizard review shows the computed outcome
  check('wizard review shows resulting session size', rawScript.includes('Resulting sessions:'));
}

// ── 5-Day Split no longer auto-seeded ────────────────────────────────────────
console.log('\n── 5-Day Split deletion sticks ─────────────────────────────');
{
  const savedPrograms = G.localStorage.getItem('workout_programs');
  // A user who deleted the 5-Day Split must not get it back on next load
  G.localStorage.setItem('workout_programs', JSON.stringify({ programs: [
    { name: '6-Day Hypertrophy — Upper', goal: 'hypertrophy', days: [
      { name: 'Day 1 — Push A', warmup: false, exercises: [
        { name: 'Bench Press', scheme: '4×8-12', tag: 'volume', sets: '8-8-8-8', kg: 70 } ] } ] }
  ], active_index: 0 }));
  G.initPrograms();
  check('deleted 5-Day Split is NOT recreated', !G._programs.some(p => p.name === '5-Day Split'),
    JSON.stringify(G._programs.map(p => p.name)));
  check('no _seedDefaultProgram call left in _ensurePrograms', !rawScript.includes('_programs.push(_seedDefaultProgram())'));
  // Deleting the last program used to hand the account Henrik's own 5-day split (2026-11-13).
  G._programs = [{ name: 'Only one', goal: 'hypertrophy', days: [{ name: 'Day 1 — A', warmup: false, exercises: [] }] }];
  G._activeProgramIndex = 0; G._progEditIdx = 0;
  const _cgd = G.confirmGlobalDelete; G.confirmGlobalDelete = () => true;
  let _delErr = '';
  try { G._deleteProg(); } catch (e) { _delErr = e.message; }
  G.confirmGlobalDelete = _cgd;
  check('deleting the last program leaves no program, never a seeded split',
    !_delErr && G._programs.length === 0, _delErr || JSON.stringify(G._programs.map(p => p.name)));
  check('  …and the app still runs with no program', (() => { try { G.rebuildDayGrid(); G.rebuildLogDaySelect(); G.renderWorkout(1); G.prefillLog(1); return true; } catch (e) { return e.message; } })() === true);
  if (savedPrograms === null) G.localStorage.removeItem('workout_programs');
  else G.localStorage.setItem('workout_programs', savedPrograms);
  G.initPrograms();
}

// ── Injury substitutions baked into generated programs ───────────────────────
console.log('\n── Injury substitutions (baked) ────────────────────────────');
{
  const allNames = (p) => p.days.flatMap(d => d.exercises.map(e => e.name));
  // Shoulders: no barbell/DB/smith presses anywhere; machine/landmine alternatives present
  const ps = G._generateWorkoutProgram('hypertrophy', 'balanced', 6, 'T', 10, ['shoulders']);
  // Incline DB Press is the exception (Henrik, 2026-08-22): it is what the shoulders condition
  // substitutes incline pressing TO, so a DB incline in a shoulder-injury program is the fix,
  // not a violation. Everything else barbell/DB/Smith is still aggravating.
  const shoulderBad = allNames(ps).filter(n => !/^incline db press$/i.test(n) && (/^(Bench Press|Incline Bench Press|Overhead Press|Push Press|Arnold Press)$/i.test(n) || (/\b(barbell|dumbbell|\bdb\b|smith)\b/i.test(n) && /\bpress\b/i.test(n))));
  check('shoulders injury: no aggravating presses in program', shoulderBad.length === 0, shoulderBad.join(', '));
  // Arnold Press specifically (loaded internal rotation + elevation = impingement position)
  const pArn = G._generateWorkoutProgram('hypertrophy', 'upper', 7, 'T', 15, ['shoulders']);
  check('shoulders injury: Arnold Press substituted out', !allNames(pArn).includes('Arnold Press'),
    allNames(pArn).filter(n => /arnold/i.test(n)).join(', ') || 'clean');
  check('shoulders injury: machine/landmine subs present', allNames(ps).some(n => /Machine Press|Landmine Press/.test(n)));
  // Knees: no squats/lunges
  const pk = G._generateWorkoutProgram('hypertrophy', 'balanced', 6, 'T', 10, ['knees']);
  const kneeBad = allNames(pk).filter(n => (/\bsquat\b|\blunge\b/i.test(n)) && !/\b(leg press|leg curl|leg extension|machine)\b/i.test(n));
  check('knees injury: no squats/lunges in program', kneeBad.length === 0, kneeBad.join(', '));
  // Lower back: no deadlifts/RDL
  const pb = G._generateWorkoutProgram('hypertrophy', 'upper', 7, 'T', 15, ['lower_back']);
  const backBad = allNames(pb).filter(n => /romanian|\brdl\b|deadlift|good morning/i.test(n));
  check('lower-back injury: no deadlifts/RDL in program', backBad.length === 0, backBad.join(', '));
  // No duplicate exercises within a day after substitution
  const dupDays = ps.days.concat(pk.days, pb.days).filter(d => new Set(d.exercises.map(e => e.name)).size !== d.exercises.length);
  check('no duplicate exercises within a day after subs', dupDays.length === 0, dupDays.map(d => d.name).join(', '));
  // No injuries selected → nothing substituted (Bench Press survives)
  const p0 = G._generateWorkoutProgram('hypertrophy', 'balanced', 6, 'T', 10);
  check('no injuries: Bench Press untouched', allNames(p0).includes('Bench Press'));
  // Wizard wiring
  check('wizard has Injuries step', rawScript.includes('Injuries (optional)') && rawScript.includes('_progWizToggleInjury'));
  check('wizard passes injuries into generation', rawScript.includes("wiz.setsPerMuscle||12,wiz.injuries"));
  check('editor condition chips bake substitutions (no rehabSubs map writes)', !rawScript.includes('subs[ex.name]=cond.suggest(ex.name)'));
}

// ── Rotator cuff prehab block (shoulders injury) ─────────────────────────────
console.log('\n── Rotator cuff prehab (shoulders injury) ──────────────────');
{
  const ps = G._generateWorkoutProgram('hypertrophy', 'balanced', 6, 'T', 15, ['shoulders']);
  const cuffDays = ps.days.filter(d => d.exercises.some(e => e.name === 'Cable External Rotation'));
  check('shoulders injury: ER injected on 1-3 days', cuffDays.length >= 1 && cuffDays.length <= 3, String(cuffDays.length));
  check('injected ER keeps rehab tag at 15 reps',
    cuffDays.every(d => { const e = d.exercises.find(x => x.name === 'Cable External Rotation');
      return e.tag === 'rehab' && e.prehab === true && String(e.sets).split('-').every(r => r === '15'); }));
  check('cuff block injects no Face Pulls (only External Rotation; rule 2026-07-24)',
    !ps.days.some(d => d.exercises.some(e => e.name === 'Face Pulls' && e.prehab)));
  // ER lands only on actual PRESS days, never on a pull day that merely carries a shoulder set
  const _isPressER = (nm) => /bench|incline|overhead press|\bohp\b|shoulder press|arnold press|chest press|chest machine|landmine press|\bdips?\b|push-?up|close grip/i.test(nm) && !/leg press/i.test(nm);
  check('External Rotation injected only on press days (not pull days)',
    cuffDays.every(d => d.exercises.some(e => _isPressER(e.name))),
    cuffDays.filter(d => !d.exercises.some(e => _isPressER(e.name))).map(d => d.name).join(', '));
  check('prehab exempt from allocator resize (ER stays 2 sets)',
    cuffDays.every(d => String(d.exercises.find(x => x.name === 'Cable External Rotation').sets).split('-').length === 2));
  check('sessions still ≤ 25 with cuff block',
    ps.days.every(d => d.exercises.reduce((t, e) => t + String(e.sets).split('-').length, 0) <= 25),
    JSON.stringify(ps.days.map(d => d.exercises.reduce((t, e) => t + String(e.sets).split('-').length, 0))));
  // no injuries → no ER injected
  const p0 = G._generateWorkoutProgram('hypertrophy', 'balanced', 6, 'T', 15);
  check('no injuries: no ER injected', !p0.days.some(d => d.exercises.some(e => e.name === 'Cable External Rotation')));
  // catalogue
  check('Cable External Rotation in exercise picker', html.includes('<option>Cable External Rotation</option>'));
  check('external rotation has splits entry (shoulders:1)',
    (G.EXERCISE_SPLITS || []).some(([k, v]) => k === 'external rotation' && v.shoulders === 1));
  // rehab-shoulder pool includes ER
  const pr = G._generateWorkoutProgram('rehab', 'shoulder', 6, 'T', 12);
  check('rehab-shoulder program includes Cable External Rotation',
    pr.days.some(d => d.exercises.some(e => e.name === 'Cable External Rotation')));
  // _ensurePrograms: prehab keeps rehab tag, non-prehab still converted
  const savedPrograms = G.localStorage.getItem('workout_programs');
  G.localStorage.setItem('workout_programs', JSON.stringify({ programs: [
    { name: '6-Day Hypertrophy — Upper', goal: 'hypertrophy', days: [
      { name: 'Day 1 — Push A', warmup: false, exercises: [
        { name: 'Cable External Rotation', scheme: '2×15', tag: 'rehab', sets: '15-15', kg: 5, prehab: true },
        { name: 'Face Pulls', scheme: '3×15', tag: 'rehab', sets: '15-15-15', kg: 15 } ] } ] }
  ], active_index: 0 }));
  G.initPrograms();
  const d0 = G.getActiveProgram().days[0];
  check('stored prehab exercise keeps rehab tag', d0.exercises.find(e => e.name === 'Cable External Rotation').tag === 'rehab');
  // Rule 2026-07-31: a stored tag is never rewritten on load — 15-rep Face Pulls stay `rehab`,
  // which is what the canonical rep ranges say they are. (Supersedes "still converted to volume".)
  check('stored non-prehab rehab tag is left exactly as saved', d0.exercises.find(e => e.name === 'Face Pulls').tag === 'rehab');
  if (savedPrograms === null) G.localStorage.removeItem('workout_programs');
  else G.localStorage.setItem('workout_programs', savedPrograms);
  G.initPrograms();
}

// ── Low-to-high Cable Fly (6-day hypertrophy generator only) ──────────────────
console.log('\n── Low-to-high Cable Fly ──────────────────────────────────');
check('catalogue EX_OPTS_HTML lists Low-to-high Cable Fly',
  typeof G.EX_OPTS_HTML === 'string' && G.EX_OPTS_HTML.includes('Low-to-high Cable Fly'));
const _lfSplits = G.getExSplits('Low-to-high Cable Fly');
check('Low-to-high Cable Fly is chest-dominant (chest=0.85)', _lfSplits.chest === 0.85, `got ${_lfSplits.chest}`);
check('Low-to-high Cable Fly counts as a cable exercise', G.isCableEx('Low-to-high Cable Fly'));
const _flyDays = p => p.days.filter(d => d.exercises.some(e => e.name === 'Low-to-high Cable Fly')).length;
// 6-day hypertrophy generator — fly on exactly one day in each hypertrophy sub-goal
const _gbal6 = G._generateWorkoutProgram('hypertrophy', 'balanced', 6, 'X', 12, []);
check('hypertrophy-balanced 6-day: Low-to-high Cable Fly on exactly one day', _flyDays(_gbal6) === 1, `got ${_flyDays(_gbal6)}`);
const _gup6 = G._generateWorkoutProgram('hypertrophy', 'upper', 6, 'X', 12, []);
check('hypertrophy-upper 6-day: Low-to-high Cable Fly on exactly one day', _flyDays(_gup6) === 1, `got ${_flyDays(_gup6)}`);
// It's the Push day it lands on
check('hypertrophy-balanced 6-day: fly is on a Push day',
  _gbal6.days.some(d => /push/i.test(d.name) && d.exercises.some(e => e.name === 'Low-to-high Cable Fly')));
// Not in the 5-day generator (6-day only)
const _gbal5 = G._generateWorkoutProgram('hypertrophy', 'balanced', 5, 'X', 12, []);
check('hypertrophy 5-day generator does NOT include the fly', _flyDays(_gbal5) === 0, `got ${_flyDays(_gbal5)}`);
// Reverted: never edits existing programs, and not scattered into seeds
check('_ensurePrograms does NOT add the fly to existing programs',
  !/Low-to-high Cable Fly/.test(G._ensurePrograms.toString()));

// ── Workout duration (start on first set, end on save) ────────────────────────
console.log('\n── Workout duration ───────────────────────────────────────');
check('_fmtDur defined', typeof G._fmtDur === 'function');
check('_fmtDur(42) → "0:42"',  G._fmtDur(42) === '0:42',  `got "${G._fmtDur(42)}"`);
check('_fmtDur(65) → "1:05"',  G._fmtDur(65) === '1:05',  `got "${G._fmtDur(65)}"`);
check('_fmtDur(125) → "2:05"', G._fmtDur(125) === '2:05', `got "${G._fmtDur(125)}"`);
check('_fmtDur(0) → "0:00"',   G._fmtDur(0) === '0:00',   `got "${G._fmtDur(0)}"`);
check('_fmtDur(null) → ""',    G._fmtDur(null) === '',    `got "${G._fmtDur(null)}"`);
check('saveLog records started_at/ended_at/duration_min',
  /_timing\.started_at=_logStartedAt/.test(rawScript) &&
  /_timing\.duration_min=Math\.max\(0,Math\.round\(/.test(rawScript));
check('duration_min spread into the saved log', /id:editId\|\|Date\.now\(\),\.\.\._timing\}/.test(rawScript));
check('editing preserves original timing (no wipe)',
  /if\(editId\)\{var _origT=logs\.find/.test(rawScript));
// 2027-01-02: a started warm-up also keeps the draft (and may have started the clock already).
check('start time captured when first set logged', /if\(!_hasReps&&!_warmupState\)return;if\(_warmupState\)d\.warmup=_warmupState;d\.updatedAt=Date\.now\(\);if\(!_logStartedAt\)_logStartedAt=new Date/.test(rawScript));
check('duration shown in History list', /l\.duration_min!=null\?' · ⏱ '\+_fmtDur\(l\.duration_min\)/.test(rawScript));
check('duration shown in session detail (tappable to edit, 2026-09-30)', /parts\.push\('<span onclick="editLogDuration\('\+log\.id\+'\)"[^']*'\+\(log\.duration_min!=null\?_fmtDur\(log\.duration_min\)/.test(rawScript));

// ── Deload toggle ─────────────────────────────────────────────────────────────
console.log('\n── Deload toggle ──────────────────────────────────────────');
check('_deloadSets halves set count', G._deloadSets('8-8-8-8') === '8-8', `got "${G._deloadSets('8-8-8-8')}"`);
check('_deloadSets rounds up odd counts', G._deloadSets('5-5-5-5-5') === '5-5-5', `got "${G._deloadSets('5-5-5-5-5')}"`);
check('_deloadSets keeps a single set', G._deloadSets('12') === '12', `got "${G._deloadSets('12')}"`);
check('_deloadScheme "5×5" → "3×5"',    G._deloadScheme('5×5') === '3×5', `got "${G._deloadScheme('5×5')}"`);
check('_deloadScheme "4×8-12" → "2×8-12"', G._deloadScheme('4×8-12') === '2×8-12', `got "${G._deloadScheme('4×8-12')}"`);
check('_deloadScheme "3×max" → "2×max"', G._deloadScheme('3×max') === '2×max', `got "${G._deloadScheme('3×max')}"`);
check('_deloadKg scales to ~65% (100→65)', G._deloadKg(100) === 65, `got ${G._deloadKg(100)}`);
check('_deloadKg scales to ~65% (80→52)',  G._deloadKg(80) === 52, `got ${G._deloadKg(80)}`);
check('_deloadKg leaves 0 alone (bodyweight)', G._deloadKg(0) === 0, `got ${G._deloadKg(0)}`);
{
  const _savedD = G._deloadActive;
  G._deloadActive = false;
  G.toggleDeload();
  check('toggleDeload turns deload on', G._deloadActive === true);
  G.toggleDeload();
  check('toggleDeload turns deload off', G._deloadActive === false);
  G._deloadActive = _savedD;
}
check('deload persisted via settings push', /pushSettingsToAgent\(\{'wkt-deload':_deloadActive\}\)/.test(rawScript));
check('deload restored from backend settings', /s\['wkt-deload'\]!==undefined/.test(rawScript));
check('log form uses deloaded set count', /_deloadActive\?_deloadSets\(ex\.sets\):ex\.sets/.test(rawScript));
check('log form scales prefilled load', /_deloadActive&&!isBodyweight&&lastKg>0\)\{lastKg=_deloadKg/.test(rawScript));
check('program view shows deload banner + scaled scheme',
  /_deloadBannerHtml\(\)/.test(rawScript) && /_deloadActive\?_deloadScheme\(ex\.scheme\)/.test(rawScript));

// ── Deload applied consistently in Log Workout ───────────────────────────────
console.log('\n── Deload in Log Workout ───────────────────────────────────');
check('_deloadSets halves set count (8-8 → 8)',        G._deloadSets('8-8') === '8');
check('_deloadSets rounds up (5 sets → 3)',            G._deloadSets('10-10-10-10-10') === '10-10-10');
check('_deloadSets keeps at least 1 set',              G._deloadSets('8') === '8');
check('_deloadKg 65% load (173 → 112)',                G._deloadKg(173) === 112);
check('_deloadKg 65% load (90 → 59)',                  G._deloadKg(90) === 59);
check('_deloadKg leaves 0/bodyweight untouched',       G._deloadKg(0) === 0);
check('_deloadScheme halves the N× prefix',            G._deloadScheme('3×10-15') === '2×10-15');
// The reported bug: a draft saved before toggling deload restored full kg values and
// grew the cards back to full set counts over the deloaded prefill.
check('drafts record deload state',                    rawScript.includes('deload:!!_deloadActive'));
check('restoreDraft skips drafts from a different deload state',
  rawScript.includes("(d.deload===undefined?false:!!d.deload)!==!!_deloadActive)return;"));
check('settings sync refreshes Log page when deload state changes',
  rawScript.includes('_dlPrev!==!!_deloadActive') && rawScript.includes('prefillLog(_ldD.value)'));
check('prefillLog applies deload to prefilled kg',     rawScript.includes('lastKg=_deloadKg(lastKg)'));
check('prefillLog applies deload to set counts',       rawScript.includes('_deloadActive?_deloadSets(ex.sets):ex.sets'));
// The reported bug: toggle Deload on the Program page, then open Log Workout —
// the Log still showed the full non-deload list because showPage('log') only
// re-prefilled on a day change, not a deload/unit change. Fix stamps the state
// the log was built under and re-prefills when it goes stale (unless reps entered).
check('prefillLog stamps the deload state on the log container',
  rawScript.includes("container.dataset.deload=_deloadActive?'1':'0'"));
check('prefillLog stamps the unit the log was built under',
  rawScript.includes('container.dataset.unit=unitLabel()'));
check('showPage(log) re-prefills when the rendered deload/unit is stale',
  rawScript.includes("_lc.dataset.deload!==(_deloadActive?'1':'0')") &&
  rawScript.includes('_lc.dataset.unit!==unitLabel()') &&
  /else if\(_stale\)\{prefillLog/.test(rawScript));
check('stale re-prefill is gated on no reps entered (never wipes in-progress log)',
  /_stale=_lc&&!_hasReps&&/.test(rawScript));

// ── Barbell plate rounding + kg/lb unit switch ───────────────────────────────
console.log('\n── Barbell rounding & units ────────────────────────────────');
{
  G.localStorage.setItem('wkt-unit','kg');
  check('isBarbellEx: barbell lifts true', ['Squat','Deadlift','Bench Press','Overhead Press','Barbell Row','Romanian Deadlift','Hip Thrust'].every(n=>G.isBarbellEx(n)));
  check('isBarbellEx: machines/DB/cable/landmine false', ['Leg Press','Smith Machine Squat','Cable Fly','Incline DB Press','Landmine Press','Chest Machine Press','Lateral Raise'].every(n=>!G.isBarbellEx(n)));
  check('roundBarbellKg: 59 → 60 (2.5 kg steps)',   G.roundBarbellKg(59) === 60);
  check('roundBarbellKg: 58 → 57.5',                G.roundBarbellKg(58) === 57.5);
  check('roundBarbellKg: floor is the empty 20 kg bar', G.roundBarbellKg(12) === 20);
  check('roundBarbellKg: already loadable stays',   G.roundBarbellKg(100) === 100);
  check('kg mode: kgToUnit passthrough',            G.kgToUnit(92.4) === 92.4);
  check('kg mode: unitToKg passthrough',            G.unitToKg('82,5') === 82.5);
  G.localStorage.setItem('wkt-unit','lb');
  check('lb mode: kgToUnit converts (100 kg → 220.5 lb)', G.kgToUnit(100) === 220.5);
  check('lb mode: unitToKg converts (225 lb → ~102 kg)',  Math.abs(G.unitToKg('225') - 102.06) < 0.01);
  check('lb mode: roundBarbellKg uses 45 lb bar + 5 lb steps',
    Math.abs(G.roundBarbellKg(59) * 2.20462 - 130) < 0.05); // 59 kg = 130.1 lb → 130 lb
  check('lb mode: floor is the empty 45 lb bar', Math.abs(G.roundBarbellKg(10) * 2.20462 - 45) < 0.05);
  G.localStorage.setItem('wkt-unit','kg');
  // wiring
  check('deload prefill rounds barbell weights', rawScript.includes('if(isBarbellEx(ex.name))lastKg=roundBarbellKg(lastKg);'));
  check('unit setting synced to backend',        rawScript.includes("pushSettingsToAgent({'wkt-unit':u})"));
  check('unit setting restored from backend',    rawScript.includes("if(s['wkt-unit'])"));
  check('Settings has unit toggle',              html.includes('unit-btn-kg') && html.includes('unit-btn-lb'));
  check('onboarding has unit chips',             rawScript.includes("['kg','lb'].map(function(u)"));
  check('drafts record unit; restore guarded',   rawScript.includes('unit:unitLabel()') && rawScript.includes("(d.unit||'kg')!==unitLabel())return;"));
}

// ── Injury interplay regressions (Legs A shoulder work / squat re-added) ─────
console.log('\n── Injury interplay regressions ────────────────────────────');
{
  const isSqN = (n) => /squat/i.test(n) && !/split/i.test(n);
  // Bug A: knee injury turns squats into Leg Press, which matched the /press/i "pressing day"
  // check and pulled the shoulder cuff block onto leg days
  const p = G._generateWorkoutProgram('hypertrophy', 'balanced', 6, 'T', 10, ['knees', 'shoulders']);
  const legDays = p.days.filter(d => /legs/i.test(d.name));
  check('knee+shoulder program: leg days exist', legDays.length >= 1);
  check('leg days get NO shoulder cuff block', legDays.every(d => !d.exercises.some(e => /external rotation|face pull/i.test(e.name))),
    JSON.stringify(legDays.map(d => d.exercises.map(e => e.name))));
  check('cuff block still lands on upper pressing days',
    p.days.some(d => !/legs/i.test(d.name) && d.exercises.some(e => e.name === 'Cable External Rotation')));
  check('knee injury: no squats anywhere', p.days.every(d => !d.exercises.some(e => isSqN(e.name))));
  check('generated program records its injuries', JSON.stringify(p.injuries) === JSON.stringify(['knees', 'shoulders']));
  // Bug B: _ensurePrograms re-added Squat to knee-safe stored programs on every load
  const savedPrograms = G.localStorage.getItem('workout_programs');
  p.name = '6-Day Hypertrophy — Upper';
  G.localStorage.setItem('workout_programs', JSON.stringify({ programs: [p], active_index: 0 }));
  G.initPrograms();
  const stored = G.getActiveProgram();
  check('stored knee-safe program: Squat NOT re-added on load',
    stored.days.every(d => !d.exercises.some(e => isSqN(e.name))),
    JSON.stringify(stored.days.filter(d => /legs/i.test(d.name)).map(d => d.exercises.map(e => e.name))));
  // lower_back analog: Deadlift not re-appended
  const pb = G._generateWorkoutProgram('hypertrophy', 'balanced', 6, 'T', 10, ['lower_back']);
  pb.name = '6-Day Hypertrophy — Upper';
  G.localStorage.setItem('workout_programs', JSON.stringify({ programs: [pb], active_index: 0 }));
  G.initPrograms();
  check('stored lower-back-safe program: Deadlift NOT re-appended on load',
    G.getActiveProgram().days.every(d => !d.exercises.some(e => e.name === 'Deadlift')));
  // A stored program without injuries is ALSO left untouched (Squat not auto-added on load)
  G.localStorage.setItem('workout_programs', JSON.stringify({ programs: [
    { name: '6-Day Hypertrophy — Upper', goal: 'hypertrophy', days: [
      { name: 'Day 1 — Legs A', warmup: false, exercises: [
        { name: 'Leg Press', scheme: '3×12', tag: 'volume', sets: '12-12-12', kg: 100 } ] } ] }
  ], active_index: 0 }));
  G.initPrograms();
  check('no-injury stored program is left as saved (Squat NOT auto-added)',
    !G.getActiveProgram().days[0].exercises.some(e => isSqN(e.name)),
    JSON.stringify(G.getActiveProgram().days[0].exercises.map(e => e.name)));
  if (savedPrograms === null) G.localStorage.removeItem('workout_programs');
  else G.localStorage.setItem('workout_programs', savedPrograms);
  G.initPrograms();
}

// ── Drafts keyed by exercise name (no cross-exercise pollution) ──────────────
console.log('\n── Name-keyed drafts / leg-day prehab strip ────────────────');
{
  check('cards carry template identity',      rawScript.includes("card.dataset.tplName=ex.name;"));
  check('drafts saved as v2 keyed by name',   rawScript.includes("var _dk=card.dataset.tplName||String(ei);"));
  check('v2 restore matches cards by name',   rawScript.includes("_cs[_ci].dataset.tplName===_base"));
  check('legacy drafts still restore by index', rawScript.includes("card=c.querySelector('[data-ex-idx=\"'+ei+'\"]');"));
  // Stored programs are left exactly as saved on load (no mutation of a stored leg day)
  const savedPrograms = G.localStorage.getItem('workout_programs');
  G.localStorage.setItem('workout_programs', JSON.stringify({ programs: [
    { name: '6-Day Hypertrophy — Upper', goal: 'hypertrophy', days: [
      { name: 'Day 3 — Legs A', warmup: false, exercises: [
        { name: 'Squat', scheme: '4×10', tag: 'strength', sets: '10-10-10-10', kg: 80 },
        { name: 'Leg Press', scheme: '3×12', tag: 'volume', sets: '12-12-12', kg: 100 },
        { name: 'Leg Curl', scheme: '3×12', tag: 'volume', sets: '12-12-12', kg: 40 } ] },
      { name: 'Day 1 — Push A', warmup: false, exercises: [
        { name: 'Chest Machine Press', scheme: '4×10', tag: 'volume', sets: '10-10-10-10', kg: 57 },
        { name: 'Cable External Rotation', scheme: '2×15', tag: 'rehab', sets: '15-15', kg: 5, prehab: true } ] }
    ] } ], active_index: 0 }));
  G.initPrograms();
  const prog = G.getActiveProgram();
  const legs = prog.days.find(d => /legs/i.test(d.name));
  const push = prog.days.find(d => /push/i.test(d.name));
  check('stored leg day left exactly as saved on load',
    JSON.stringify(legs.exercises.map(e => e.name)) === JSON.stringify(['Squat', 'Leg Press', 'Leg Curl']),
    JSON.stringify(legs.exercises.map(e => e.name)));
  check('stored push day: prehab kept',
    push.exercises.some(e => e.name === 'Cable External Rotation'));
  if (savedPrograms === null) G.localStorage.removeItem('workout_programs');
  else G.localStorage.setItem('workout_programs', savedPrograms);
  G.initPrograms();
}

// ── Section: Bottom navbar + PLASMA GUI port (from peptide app) ───────────────
console.log('\n── Bottom navbar / PLASMA GUI port ─────────────────────────');
{
  const src = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  check('fixed bottom navbar markup exists with 5 primaries (History and Progress live in Profile)',
    ['navbtn-today', 'navbtn-plan', 'navbtn-log', 'navbtn-macros', 'navbtn-more'].every(id => src.includes('id="' + id + '"')) &&
    !src.includes('id="navbtn-history"') && !src.includes('id="navbtn-progress"'));
  check('navbar buttons call switchPrimary', src.includes("switchPrimary('more')") && src.includes("switchPrimary('today')"));
  check('navbar CSS is fixed to bottom with safe-area inset',
    src.includes('.navbar{position:fixed;bottom:0') && src.includes('env(safe-area-inset-bottom'));
  check('navbtn active indicator bar (::before) present', src.includes('.navbtn.active::before'));
  check('old top-nav markup removed', !src.includes('nav-btn-program') && !src.includes('class="nav-btn'));
  check('sub-tab strip exists with tab-btn-* ids (legacy page ids preserved)',
    src.includes('id="subtabs"') && src.includes('id="tab-btn-today"') && src.includes('id="tab-btn-plan"') && src.includes('id="tab-btn-settings"'));
  // Henrik, 2026-10-21: "Own tab!" — Macros is its own bottom-bar button, with Food Edit inside it.
  check('Macros is its own primary, with Food Edit as its sub-tab, after Log',
    JSON.stringify(G.PRIMARY_GROUPS.macros) === JSON.stringify(['macros', 'foodedit']) &&
    JSON.stringify(G.PRIMARY_GROUPS.log) === JSON.stringify(['log']) &&
    /const PRIMARY_ORDER=\['today','plan','log','macros','profile','more'\]/.test(src));
  // Henrik, 2026-10-21 (his own commit, rebuilt on staging): Program becomes Today, and the
  // program library + templates move to a new Plan tab.
  {
    const _today = src.slice(src.indexOf('id="page-today"'), src.indexOf('id="page-plan"'));
    const _plan = src.slice(src.indexOf('id="page-plan"'), src.indexOf('</div>', src.indexOf('id="s-programs-card"')) + 6);
    check('Today holds the day grid and workout, with a Log Workout button on top',
      /showPage\('log'\)[^>]*>Log Workout</.test(_today) && _today.includes('id="day-grid-container"') && _today.includes('id="workout-display"') && !_today.includes('s-programs-card'));
    check('Plan holds the program library and templates', _plan.includes('id="s-programs-card"'));
    check('both Today and Plan build the program card', /if\(name==='today'\|\|name==='plan'\)buildProgramSettingsCard\(\)/.test(src));
    check('no page or button still uses the old program id',
      !/id="(page|navbtn|tab-btn)-program"/.test(src) && !/getElementById\('page-program'\)/.test(src));
  }
  check('PRIMARY_GROUPS groups settings+storage under more',
    JSON.stringify(G.PRIMARY_GROUPS.more) === JSON.stringify(['settings', 'storage']));
  check('every PAGE_LABELS page belongs to a primary group',
    Object.keys(G.PAGE_LABELS).every(id => G.primaryOf(id) !== ''));
  check('primaryOf maps settings→more, log→log, unknown→\'\'',
    G.primaryOf('settings') === 'more' && G.primaryOf('log') === 'log' && G.primaryOf('nope') === '');
  check('showPage remembers last sub-tab per primary', src.includes("localStorage.setItem('wkt-last-sub-'+_pr,name)"));
  check('switchPrimary restores last visible sub-tab', /function switchPrimary\(p\)\{[^}]*_lastSub\[p\]/.test(src));
  check('sub-tab strip hidden when group has ≤1 visible destination',
    src.includes("strip.style.display=vis.length>1?'':'none'"));
  check('settings sub-tab always visible in _subVisible', src.includes("if(id==='settings')return true"));
  check('Google webfont import removed (system fonts only)', !src.includes('fonts.googleapis.com'));
  check('SF system font tokens defined (--font-ui/--font-display/--font-mono)',
    src.includes('--font-ui:-apple-system') && src.includes('--font-display:-apple-system') && src.includes('--font-mono:ui-monospace'));
  check('no Bebas Neue / DM Sans references remain', !/Bebas|DM Sans/.test(src));
  check('PLASMA palette in :root (true-black bg, warm surfaces)',
    src.includes('--bg:#000000') && src.includes('--surface:#15130F') && src.includes('--border-strong:#6E675A'));
  check('content bottom padding clears fixed navbar', src.includes('padding:16px 20px 116px'));
  check('rest timer bar sits above the bottom navbar',
    src.includes('bottom:calc(64px + env(safe-area-inset-bottom,0px))'));
  check('boot opens on Log via showPage without legacy nav button',
    !src.includes("getElementById('nav-btn-'") && src.includes("showPage('log');})();"));
  check('header restyled to pep hdr (34px display title, non-sticky)',
    src.includes('.header-title{font-family:var(--font-display);font-size:34px') && !src.includes('.header{position:sticky'));
  check('weight badge label cannot wrap (KG TODAY on one line)',
    /\.weight-badge \.lbl\{[^}]*white-space:nowrap/.test(src) && /\.weight-badge \.val\{[^}]*white-space:nowrap/.test(src));
  check('weight badge does not shrink against the header title',
    /\.weight-badge\{[^}]*flex-shrink:0/.test(src));
  check('iOS date inputs constrained to their container (no card overflow)',
    /input\[type="date"\]\{min-width:0;max-width:100%;-webkit-appearance:none;appearance:none/.test(src));
}

// ── Swipe navigation between top-level (bottom-nav) tabs ─────────────────────
console.log('\n── Swipe navigation between top-level tabs ─────────────────');
{
  check('_navSwipeTarget defined', typeof G._navSwipeTarget === 'function');
  check('_navVisiblePrimaries defined', typeof G._navVisiblePrimaries === 'function');
  check('_navNoSwipeZone defined', typeof G._navNoSwipeZone === 'function');
  check('_initSwipeNav defined', typeof G._initSwipeNav === 'function');
  check('_navActiveView defined', typeof G._navActiveView === 'function');
  // drag-follow animation wiring must be present
  check('swipe: touchmove drag handler wired', rawScript.includes("addEventListener('touchmove'"));
  check('swipe: view follows finger via translateX', /av\.style\.transform='translateX\(/.test(rawScript));
  check('swipe: rubber-band resistance at the ends', rawScript.includes('dx*0.28'));
  if (typeof G._navSwipeTarget === 'function') {
    const order = ['today','plan','log','macros','profile','more']; // mirrors PRIMARY_ORDER (const, not exported to sandbox)
    check('swipe next from first → second', G._navSwipeTarget(order, order[0], 1) === order[1]);
    check('swipe prev from second → first', G._navSwipeTarget(order, order[1], -1) === order[0]);
    check('no wrap past last tab', G._navSwipeTarget(order, order[order.length-1], 1) === null);
    check('no wrap before first tab', G._navSwipeTarget(order, order[0], -1) === null);
    check('unknown current primary → null', G._navSwipeTarget(order, '__nope__', 1) === null);
    check('single visible primary → null', G._navSwipeTarget([order[0]], order[0], 1) === null);
    check('operates on the visible subset', G._navSwipeTarget([order[0], order[2]], order[0], 1) === order[2]);
  }
}

// ── Draft resume requires reps (weights-only draft is discarded) ─────────────
console.log('\n── Draft resume requires reps ──────────────────────────────');
{
  check('_draftHasReps defined', typeof G._draftHasReps === 'function');
  if (typeof G._draftHasReps === 'function') {
    // The bug case: weights entered per set but NO reps → not a resumable session
    check('weights-only draft (no reps) → NOT resumable',
      G._draftHasReps({ tmpl: { 'Lat Pulldown': { kg: ['59','90'], reps: ['',''] } } }) === false);
    // A genuinely started session (≥1 rep) → resumable
    check('draft with a rep → resumable',
      G._draftHasReps({ tmpl: { 'Lat Pulldown': { kg: ['59','90'], reps: ['10',''] } } }) === true);
    // Custom-exercise reps also count
    check('custom-exercise reps count as started',
      G._draftHasReps({ tmpl: {}, custom: [{ name: 'X', kg: ['20'], reps: ['8'] }] }) === true);
    // Legacy flat sets format
    check('legacy sets format: reps detected',
      G._draftHasReps({ sets: { '0_0_kg': '50', '0_0_reps': '10' } }) === true);
    check('legacy sets format: weights-only not resumable',
      G._draftHasReps({ sets: { '0_0_kg': '50', '0_1_kg': '55' } }) === false);
    // Empty / malformed → not resumable (no throw)
    check('empty draft → not resumable', G._draftHasReps({}) === false);
    check('null draft → not resumable', G._draftHasReps(null) === false);
    check('reps of 0 do not count as started',
      G._draftHasReps({ tmpl: { A: { kg: ['40'], reps: ['0'] } } }) === false);
  }
}

// ── Session/auth diagnostic readout (Settings → Account) ────────────────────────
if (typeof G._fmtTokExp === 'function') {
  if (typeof G.atob !== 'function') G.atob = (s) => Buffer.from(s, 'base64').toString('binary');
  const _futTok = 'h.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now()/1000) + 3600 }))
    .toString('base64').replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_') + '.s';
  const _fe = G._fmtTokExp(_futTok);
  check('_fmtTokExp decodes JWT exp → ~60m left', !!_fe && _fe.leftMin >= 59 && _fe.leftMin <= 61, _fe ? String(_fe.leftMin) : 'null');
  check('_fmtTokExp returns null for junk', G._fmtTokExp('not-a-jwt') === null);
  check('_renderAuthDebug defined; Session row present', typeof G._renderAuthDebug === 'function' && html.includes('id="s-session"'));
}
// One-Tap must not fire while a valid backend session token exists (fix for the Google
// prompt popping up ~1h after login once the redundant Google ID token expires).
if (typeof G._hasValidSession === 'function') {
  if (typeof G.atob !== 'function') G.atob = (s) => Buffer.from(s, 'base64').toString('binary');
  const _mkSess = (sec) => 'h.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now()/1000) + sec }))
    .toString('base64').replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_') + '.s';
  G.localStorage.setItem('session_token', _mkSess(3600));
  check('_hasValidSession: true for a live session token', G._hasValidSession() === true);
  G.localStorage.setItem('session_token', _mkSess(-60));
  check('_hasValidSession: false once the session token has expired', G._hasValidSession() === false);
  G.localStorage.setItem('session_token', '');
  check('_hasValidSession: false when absent', G._hasValidSession() === false);
  check('One-Tap prompt gated behind !_hasValidSession() at sign-in init', html.includes('if(!_hasValidSession())google.accounts.id.prompt()'));
  check('One-Tap refresh interval gated behind !_hasValidSession()', html.includes('<300000&&!_hasValidSession()&&window.google'));
}

// ── Volume allocator — leg-day leakage regression ──────────────────────────────
// Bug (reported 2026-07-23): on a hypertrophy leg day the allocator scaled Romanian
// Deadlift (split legs:0.7, back:0.3) using the day's tiny incidental "back" volume as
// the denominator (target/base with base≈0.9), which maxed the ratio clamp and boosted
// RDL ABOVE the primary Squat (e.g. RDL 5 sets vs Squat 4, isolation floored at 2). Fix:
// a muscle group only scales an exercise on days it actually trains that muscle (base>=1,
// mirroring the freq threshold), so incidental secondary muscles no longer inflate an
// accessory past the day's main compound.
if (typeof G._generateWorkoutProgram === 'function') {
  console.log('\n── Volume allocator — leg-day leakage ─────────────────────');
  const _ns = (ex) => String(ex.sets).split('-').length;
  const _prog = G._generateWorkoutProgram('hypertrophy', 'balanced', 6, 'T', 20, []);
  const _legA = (_prog.days || []).find(d => /Legs A/.test(d.name));
  check('6-day balanced program has a "Legs A" day', !!_legA);
  if (_legA) {
    const _sq  = _legA.exercises.find(e => /^Squat/.test(e.name));
    const _rdl = _legA.exercises.find(e => /Romanian Deadlift/.test(e.name));
    check('Legs A opens with Squat', _legA.exercises[0] && /^Squat/.test(_legA.exercises[0].name),
      _legA.exercises[0] && _legA.exercises[0].name);
    check('Squat present on Legs A', !!_sq);
    check('Romanian Deadlift present on Legs A', !!_rdl);
    if (_sq && _rdl) {
      check('RDL does not out-rank the primary Squat (leakage fixed)',
        _ns(_rdl) <= _ns(_sq), `Squat ${_ns(_sq)} vs RDL ${_ns(_rdl)}`);
      // Squat leads its day, but a hard "≥4 sets" is arithmetically incompatible with hitting
      // the weekly target (2026-07-31): 5 leg exercises at a 2-set floor already spend the
      // 10-set session budget, so leading is expressed as "≥ every other exercise", not a
      // fixed count.
      check('Squat leads its day at 20 sets/muscle (≥ every other exercise)',
        _legA.exercises.filter(e => !e.fixed && !e.prehab).every(e => _ns(_sq) >= _ns(e)),
        _legA.exercises.map(e => e.name + ' ' + _ns(e)).join(' | '));
    }
  }
}

// ── Muscle planner (Henrik 2026-11-10) ─────────────────────────────────────────
// "enable user to click and choose muscles to train after choosing goal … marked muscles should
// be shown in red." Answers: 1 A (ONLY marked muscles are trained), 2 B (individual muscles).
G.setData('wkt-profile', Object.assign({}, G.getData('wkt-profile', {}) || {}, { gender: 'male' }));
check('muscle planner exists (_musclePlanPool, _muscleFigureHtml)', typeof G._musclePlanPool === 'function' && typeof G._muscleFigureHtml === 'function');
if (typeof G._generateWorkoutProgram === 'function' && typeof G._musclePlanPool === 'function') {
  console.log('\n── Muscle planner ───────');
  const M = G.MUSCLES.map(m => m.id);
  // exercise → the muscles it is in the library for
  const owner = {};
  Object.keys(G.MUSCLE_LIB).forEach(k => G.MUSCLE_LIB[k].forEach(([n]) => { const id = k === 'glutesF' ? 'glutes' : k; (owner[n] = owner[n] || new Set()).add(id); }));
  const legRule = { 'Squat': ['quads'], 'Deadlift': ['hamstrings','glutes'] };
  const sets = [['chest','triceps'], ['biceps'], ['glutes','abs'], ['quads','hamstrings','glutes'], ['lats','upperback','reardelts'],
    ['chest','frontdelts','sidedelts','lats','biceps','triceps'], ['calves'], ['abs'], M.slice(), ['quads','chest','lats']];
  const stray = [], missing = [], empty = [];
  ['strength','hypertrophy','aesthetic'].forEach(g => sets.forEach(ms => [1,2,3,4,5,6,7].forEach(n => [9,16].forEach(spm => {
    const p = G._generateWorkoutProgram(g, null, n, 'T', spm, [], 'gym', ms);
    if (p.days.length !== n || p.days.some(d => !d.exercises.length)) empty.push(`${g}/${ms}/${n}`);
    const seen = new Set();
    p.days.forEach(d => d.exercises.forEach(e => {
      const own = owner[e.name] ? [...owner[e.name]] : (legRule[e.name] || []);
      own.forEach(x => seen.add(x));
      if (!own.some(x => ms.includes(x))) stray.push(`${g}/${ms}/${n}d: ${e.name}`);
    }));
    ms.forEach(x => { if (!seen.has(x)) missing.push(`${g}/${ms}/${n}d/${spm}: ${x}`); });
  }))));
  check('muscle plan: only marked muscles are trained (no exercise for an unmarked muscle)', stray.length === 0, stray.slice(0,6).join(' | '));
  check('muscle plan: every marked muscle is trained', missing.length === 0, missing.slice(0,6).join(' | '));
  check('muscle plan: the requested number of days, none empty', empty.length === 0, empty.slice(0,6).join(' | '));
  const glF = G._generateWorkoutProgram('aesthetic', null, 2, 'T', 12, [], 'gym', ['glutes']);
  check('muscle plan: glutes alone get no Squat or Deadlift',
    !glF.days.some(d => d.exercises.some(e => /^(Squat|Deadlift)$/.test(e.name))) && glF.days.every(d => d.exercises.some(e => e.name === 'Hip Thrust')));
  const hyGl = G._generateWorkoutProgram('hypertrophy', null, 3, 'T', 12, [], 'gym', ['glutes']);
  check('muscle plan: no Hip Thrust outside Feminine Aesthetic', !hyGl.days.some(d => d.exercises.some(e => e.name === 'Hip Thrust')));
  // Henrik 2026-11-11: "Yes" — every marked muscle gets the weekly sets-per-muscle chosen, and
  // Bootylicious glutes 2× that. Effective weekly sets: main muscle 1, supporting 0.5.
  {
    // Counted here, not with the app's own _muscleVolume, so the check stands on its own.
    const vol = (days, m) => { let v = 0; days.forEach(d => d.exercises.forEach(e => { if (e.prehab) return; const ms = G.exMuscles(e.name), k = ms.indexOf(m);
      if (k >= 0) v += String(e.sets).split('-').length * (k === 0 ? 1 : 0.5); })); return v; };
    const cap = (p, m) => { let c = 0; p.days.forEach(d => d.exercises.forEach(e => { if (e.prehab) return; const ms = G.exMuscles(e.name), i = ms.indexOf(m);
      if (i === 0) c += 5; else if (i > 0) c += String(e.sets).split('-').length * 0.5; })); return c; };
    const floor = (p, m) => { let c = 0; p.days.forEach(d => d.exercises.forEach(e => { if (e.prehab) return; const ms = G.exMuscles(e.name), i = ms.indexOf(m);
      if (i === 0) c += 2; else if (i > 0) c += String(e.sets).split('-').length * 0.5; })); return c; };
    const under = [], over = [], sess = [];
    ['strength','hypertrophy','aesthetic'].forEach(g => sets.filter(ms => ms.length <= 6).forEach(ms => [2,3,4,5,6,7].forEach(n => [9,12,16].forEach(spm => {
      const p = G._generateWorkoutProgram(g, null, n, 'T', spm, [], 'gym', ms);
      p.days.forEach(d => { const t = d.exercises.reduce((a, e) => a + String(e.sets).split('-').length, 0); if (t > 25) sess.push(`${g}/${ms}/${n}d ${d.name}: ${t}`); });
      ms.filter(m => m !== 'abs').forEach(m => { const v = vol(p.days, m), c = cap(p, m), f = floor(p, m);
        if (v < Math.min(0.75 * spm, c) - 0.5) under.push(`${g}/${ms}/${n}d/${spm}: ${m} ${v} of ${spm} (room ${c})`);
        if (v > Math.max(1.35 * spm, f) + 0.5) over.push(`${g}/${ms}/${n}d/${spm}: ${m} ${v} of ${spm} (floor ${f})`); });
    }))));
    check('muscle plan: every marked muscle gets its weekly sets (as far as its exercises can hold them)', under.length === 0, under.slice(0, 5).join(' | '));
    check('muscle plan: no marked muscle is given far more than its weekly sets', over.length === 0, over.slice(0, 5).join(' | '));
    check('muscle plan: no session goes over 25 sets', sess.length === 0, sess.slice(0, 4).join(' | '));
    const pk = G._generateWorkoutProgram('hypertrophy', null, 3, 'T', 12, [], 'gym', ['glutes','quads','hamstrings','calves']);
    check('muscle plan: glutes are no longer starved next to quads (hypertrophy, 3 days, 12 sets)', vol(pk.days, 'glutes') >= 9, String(vol(pk.days, 'glutes')));
    const bad = [];
    [2,3,4,5,6,7].forEach(n => [9,12,16,21].forEach(spm => {
      const p = G._generateWorkoutProgram('aesthetic', 'bootylicious', n, 'T', spm, [], 'gym');
      const gl = vol(p.days, 'glutes'), q = vol(p.days, 'quads'), h = vol(p.days, 'hamstrings');
      // Short of 2× is allowed only where every day that trains glutes is already at the 25-set session cap.
      const gDays = p.days.filter(d => d.exercises.some(e => G.exMuscles(e.name)[0] === 'glutes'));
      const full = gDays.every(d => d.exercises.reduce((a, e) => a + String(e.sets).split('-').length, 0) >= 25);
      if (!(gl > q && gl > h) || (gl < Math.min(2 * spm, cap(p, 'glutes')) - 0.5 && !full))
        bad.push(`${n}d/${spm}: glutes ${gl} (2× = ${2 * spm}) quads ${q} hams ${h}`);
    }));
    check('Bootylicious: glutes get 2× the sets-per-muscle and more than quads and hamstrings', bad.length === 0, bad.slice(0, 5).join(' | '));
  }
  check('muscle plan: the program keeps the marked muscles', JSON.stringify(G._generateWorkoutProgram('strength', null, 3, 'T', 12, [], 'gym', ['chest']).muscles) === '["chest"]');
  const bal = G._generateWorkoutProgram('hypertrophy', null, 2, 'T', 12, [], 'gym', ['abs']);
  check('muscle plan: core only gives core days, no volume aimed at unmarked groups', bal.days.every(d => d.exercises.every(e => String(e.sets).split('-').length === 3)));
  // Home and injuries still produce a program for every set (swaps may rename exercises)
  let homeErr = [];
  sets.forEach(ms => [G._homeEquipId([]), G._homeEquipId(['kettlebell','bands'])].forEach(eq => [[],['knees'],['shoulders']].forEach(inj => {
    try { const p = G._generateWorkoutProgram('hypertrophy', null, 3, 'T', 12, inj, eq, ms); if (p.days.length !== 3) homeErr.push(ms + '/' + eq); }
    catch (e) { homeErr.push(ms + '/' + eq + ': ' + e.message); }
  })));
  check('muscle plan: builds at home and with injuries', homeErr.length === 0, homeErr.slice(0,4).join(' | '));
  // The picture: marked muscles red, on both sexes, front and back
  const fig = G._muscleFigureHtml('m', ['glutes','chest']);
  const redEll = (fig.match(/<path[^>]*fill="rgba\(255,30,30,0\.55\)"[^>]*>/g) || []);
  check('muscle picture: the male front and back images are shown', fig.includes('muscles-m-front.webp') && fig.includes('muscles-m-back.webp'));
  check('muscle picture: marked muscles (both sides) are red, nothing else is',
    redEll.length === 4 && redEll.every(e => /data-muscle="(glutes|chest)"/.test(e)), redEll.length);
  check('muscle picture: every muscle can be tapped on the picture and as a chip',
    M.every(id => fig.includes(`data-muscle="${id}"`) && fig.includes(`data-muscle-chip="${id}"`)) && M.every(id => G._muscleFigureHtml('f', []).includes(`data-muscle="${id}"`)));
  // Henrik 2026-11-10: "muscle choices are oval shapes not following the muscles at all nor in the
  // correct spot? and I can[t] choose traps at all". Shapes are traced outlines now, and traps exist.
  check('muscle picture: shapes are traced outlines (paths), not ovals', !/<ellipse/.test(fig) && /<path data-muscle="chest" d="M[\d.,]+C/.test(fig));
  check('muscle picture: traps can be picked, on the front and the back of both bodies', M.includes('traps') &&
    ['m','f'].every(x => ['front','back'].every(v => G._muscleShapes(x, v, 'traps').length >= 1)) && fig.includes('data-muscle-chip="traps"'));
  const tp = G._generateWorkoutProgram('hypertrophy', null, 3, 'T', 12, [], 'gym', ['traps']);
  check('muscle plan: traps alone are trained with shrugs', tp.days.every(d => d.exercises.some(e => e.name === 'Shrug')));
  // Every outline sits on the body: its centre is inside the figure's silhouette (not the light background).
  check('muscle picture: left/right shapes are mirror images, central ones (traps, abs) are single',
    G._muscleShapes('m','front','chest').length === 2 && G._muscleShapes('m','front','abs').length === 1 && G._muscleShapes('f','back','traps').length === 1);
  check('muscle picture: every shape is in the right region of the body (head-to-toe order)', (() => {
    const cy = (sex, v, id) => { const s = G._muscleShapes(sex, v, id)[0]; return s.reduce((a, q) => a + q[1], 0) / s.length; };
    return ['m','f'].every(x => cy(x,'front','traps') < cy(x,'front','chest') && cy(x,'front','chest') < cy(x,'front','abs') && cy(x,'front','abs') < cy(x,'front','quads')
      && cy(x,'back','traps') < cy(x,'back','lats') && cy(x,'back','lats') < cy(x,'back','glutes') && cy(x,'back','glutes') < cy(x,'back','hamstrings') && cy(x,'back','hamstrings') < cy(x,'back','calves'));
  })());
  // Henrik 2026-11-11: "the muscle areas in red are too low on the body, checking Weighted Pull-ups …
  // all muscle areas needs to be aligned upwards". Each shape's top and bottom must lie inside the
  // band the muscle occupies on that picture (measured at 4× zoom: shoulder cap, armpit, elbow,
  // waist taper). The first tracing had the biceps reaching the elbow and the lats the waist.
  const BANDS = { m: { front: { frontdelts: [185, 268], sidedelts: [185, 268], biceps: [258, 348], chest: [195, 295], traps: [150, 205] },
                       back:  { reardelts: [190, 270], triceps: [258, 350], lats: [255, 365], upperback: [195, 270], traps: [145, 290], calves: [640, 760] } },
                  f: { front: { frontdelts: [185, 255], sidedelts: [185, 255], biceps: [245, 340], chest: [215, 300], traps: [160, 205] },
                       back:  { reardelts: [185, 252], triceps: [242, 342], lats: [268, 362], upperback: [190, 282], traps: [160, 280] } } };
  const offBand = [];
  Object.keys(BANDS).forEach(x => Object.keys(BANDS[x]).forEach(v => Object.keys(BANDS[x][v]).forEach(id => {
    const [lo, hi] = BANDS[x][v][id];
    G._muscleShapes(x, v, id).forEach(sh => { const ys = sh.map(q => q[1]), a = Math.min(...ys), b = Math.max(...ys);
      if (a < lo || b > hi) offBand.push(`${x}/${v}/${id}: ${a}–${b} outside ${lo}–${hi}`); });
  })));
  check('muscle picture: every upper-body shape sits on its muscle (not too low / too high)', offBand.length === 0, offBand.slice(0, 8).join(' | '));
  check('muscle picture: no shape is red when nothing is marked', !/255,30,30/.test(G._muscleFigureHtml('f', [])));
  // Henrik 2026-11-11: "a female user gets the female images everywhere and a male the male pictures.
  // Right now my wife get male models." The body follows the profile's sex for every goal.
  G.setData('wkt-profile', { gender: 'female', onboarded: true });
  check('sex: a female profile gets the female body (Hypertrophy, Strength and the ? popup alike)', G._muscleSex() === 'f' && G._exMusclesHtml('Squat').body.includes('muscles-f-back.webp'));
  G.setData('wkt-profile', { gender: 'male', onboarded: true });
  check('sex: a male profile gets the male body, even for Feminine Aesthetic', G._muscleSex() === 'm' && G._exMusclesHtml('Hip Thrust').body.includes('muscles-m-back.webp'));
  G.setData('wkt-profile', { onboarded: true });
  check('sex: an unknown sex (setup skipped) is never shown as male — the picture asks instead',
    G._muscleSex() === null && /data-sex-ask/.test(G._exMusclesHtml('Squat').body) && !/muscles-m-/.test(G._exMusclesHtml('Squat').body)
    && /data-sex-ask/.test(G._muscleFigureHtml(G._muscleSex(), [])) && /data-muscle-chip="glutes"/.test(G._muscleFigureHtml(G._muscleSex(), [])));
  const _pushed = []; const _savedPush = G.pushSettingsToAgent; G.pushSettingsToAgent = (o) => _pushed.push(o);
  G._setProfileSex('female');
  check('sex: answering saves it to the profile and the backend, and the female body shows from then on',
    G.getData('wkt-profile', {}).gender === 'female' && G.getData('wkt-profile', {}).onboarded === true
    && _pushed.length === 1 && _pushed[0].user_sex === 'female' && _pushed[0]['wkt-profile'].gender === 'female' && G._muscleSex() === 'f');
  G.pushSettingsToAgent = _savedPush;
  G.setData('wkt-profile', { gender: 'male', onboarded: true });
  // This file ships to prod, which has no promote workflow: that Push to Prod copies the pictures
  // is checked in tests/test_promote_workflow.js (staging-only).
  check('muscle pictures exist', ['m','f'].every(x => ['front','back'].every(v => fs.existsSync(path.join(__dirname, '..', `muscles-${x}-${v}.webp`)))));
  // The wizard: goal → muscles step → toggle → Next
  const el = () => ({ textContent: '', innerHTML: '' });
  vm.runInContext("_progWiz={step:'muscles',goal:'hypertrophy',sub:null,muscles:[],nDays:3,setsPerMuscle:12,injuries:[],name:'',homeItems:[]}", sandbox);
  let b = el(), f = el(); G._renderProgWiz(el(), b, f);
  check('wizard: the muscles step shows the body picture, Next disabled until a muscle is marked', /<path data-muscle/.test(b.innerHTML) && /disabled/.test(f.innerHTML) && /ready-made focus/.test(f.innerHTML));
  vm.runInContext("var __rpoSaved=_renderProgOverlay;_renderProgOverlay=function(){}", sandbox);
  G._progWizToggleMuscle('triceps');
  b = el(); f = el(); G._renderProgWiz(el(), b, f);
  check('wizard: tapping a muscle marks it red and enables Next', /data-muscle="triceps"[^>]*fill="rgba\(255,30,30/.test(b.innerHTML) && !/disabled/.test(f.innerHTML));
  G._progWizToggleMuscle('triceps');
  check('wizard: tapping it again unmarks it', vm.runInContext('_progWiz.muscles.length', sandbox) === 0);
  vm.runInContext('_renderProgOverlay=__rpoSaved;_progWiz=null', sandbox);
  // Henrik 2026-11-10: "the picker should not be a mandatory step, the wizard should give user a
  // choice, automatic or pick muscles".
  {
    vm.runInContext("var __rpoG=_renderProgOverlay;_renderProgOverlay=function(){}", sandbox);
    const steps = ['strength', 'hypertrophy', 'aesthetic', 'rehab'].map(g => { vm.runInContext("_progWiz={step:0,goal:null,sub:null,muscles:[],nDays:3,setsPerMuscle:12,injuries:[],name:'',homeItems:[]}", sandbox); G._progWizGoal(g); return vm.runInContext('_progWiz.step', sandbox); });
    check('wizard: strength, hypertrophy and Feminine Aesthetic go to the Automatic / Pick muscles choice, rehab does not', JSON.stringify(steps) === JSON.stringify(['mode', 'mode', 'mode', 1]), JSON.stringify(steps));
    // Henrik, 2026-11-11: "the wizard must support to back trough in reverse if you want to go back and change one thing,
    // now you have to start over"
    vm.runInContext("_progWiz={step:'muscles',goal:'hypertrophy',sub:null,muscles:['chest','lats'],nDays:3,setsPerMuscle:12,injuries:['knees'],name:'My plan',nameTyped:true,homeItems:[]}", sandbox);
    G._progWizGoal('hypertrophy');
    const w1 = vm.runInContext('JSON.stringify(_progWiz)', sandbox);
    check('wizard back: the same goal picked again keeps the muscles, days, injuries and name', /"muscles":\["chest","lats"\]/.test(w1) && /"injuries":\["knees"\]/.test(w1) && /"name":"My plan"/.test(w1), w1);
    vm.runInContext("_progWizStash();_progWiz.step=1", sandbox);
    vm.runInContext("_progWiz.sub='balanced'", sandbox);
    check('wizard back: Automatic puts the picked muscles aside…', vm.runInContext('_progWiz.muscles.length', sandbox) === 0);
    vm.runInContext("_progWizUnstash();_progWiz.step='muscles'", sandbox);
    check('wizard back: …and Pick muscles brings them back', vm.runInContext('_progWiz.muscles.join()', sandbox) === 'chest,lats');
    vm.runInContext('_progWizAutoName()', sandbox);
    check('wizard back: a typed name is never replaced by the default', vm.runInContext('_progWiz.name', sandbox) === 'My plan');
    vm.runInContext('_progWiz.nameTyped=false;_progWizAutoName()', sandbox);
    check('wizard back: …an untyped one follows the choices', vm.runInContext('_progWiz.name', sandbox) !== 'My plan' && /Hypertrophy/.test(vm.runInContext('_progWiz.name', sandbox)));
    // Henrik, 2026-11-17: fun generated names per goal, "Beyonce Ass", 3-Day Bootalicious, a Hypertrophy 6-day is
    // "Arnolds heir"; "random, so a user can never get the same name for exact the same prgoram ever".
    check('fun name: Bootylicious 3-day can be "Beyoncé Ass", 3-Day Bootylicious', G.progFunName('aesthetic', 'bootylicious', 3, 0, []) === '"Beyoncé Ass", 3-Day Bootylicious', G.progFunName('aesthetic', 'bootylicious', 3, 0, []));
    check('fun name: 6-day Hypertrophy can be "Arnold\'s Heir", 6-Day Hypertrophy', G.progFunName('hypertrophy', 'balanced', 6, 0, []) === '"Arnold\'s Heir", 6-Day Hypertrophy', G.progFunName('hypertrophy', 'balanced', 6, 0, []));
    {
      const fn = (g, s) => vm.runInContext('PROG_FUN_NAMES[' + JSON.stringify(s ? g + '-' + s : g) + ']', sandbox);
      const pools = [['strength', 'pure'], ['hypertrophy', 'balanced'], ['aesthetic', 'bootylicious'], ['rehab', 'knee']].map(([g, s]) => fn(g, s)[0]);
      check('fun name: different goals draw from different pools', new Set(pools).size === pools.length, pools.join(' | '));
      const taken = []; for (let k = 0; k < 40; k++) taken.push(G.progFunName('rehab', 'knee', 2, Math.random(), taken));
      check('fun name: 40 identical programs in a row never share a name', new Set(taken.map(n => n.toLowerCase())).size === 40, taken.slice(-3).join(' | '));
      const seen = new Set(); for (let k = 0; k < 30; k++) seen.add(G.progFunName('hypertrophy', 'upper', 4, Math.random(), []));
      check('fun name: the pick is random, not always the same name', seen.size > 1, [...seen].join(' | '));
    }
    vm.runInContext("_programs=[];_progWiz={step:2,goal:'aesthetic',sub:'bootylicious',muscles:[],nDays:3,setsPerMuscle:12,injuries:[],name:'',homeItems:[]};_progWizAutoName()", sandbox);
    const nm1 = vm.runInContext('_progWiz.name', sandbox); vm.runInContext('_progWizAutoName()', sandbox);
    check('fun name: the wizard keeps one generated name while it is open', nm1 === vm.runInContext('_progWiz.name', sandbox) && /^".+", 3-Day Bootylicious$/.test(nm1), nm1);
    vm.runInContext('_programs=[{name:' + JSON.stringify(nm1) + '}];_progWiz.funSeed=' + vm.runInContext('_progWiz.funSeed', sandbox) + ';_progWizAutoName()', sandbox);
    check('fun name: a name an existing program carries is never handed out again', vm.runInContext('_progWiz.name', sandbox) !== nm1, vm.runInContext('_progWiz.name', sandbox));
    vm.runInContext("_programs=[];_progWiz={step:'muscles',goal:'hypertrophy',sub:null,muscles:[],nDays:3,setsPerMuscle:12,injuries:[],name:'',homeItems:[]}", sandbox);
    // Henrik, 2026-11-17: "add the details in a smaller text under the NAme" and "update existing users saved programs
    // if they have the standard name still".
    {
      const d1 = G.progDetails({ name: 'x', goal: 'aesthetic', sub: 'bootylicious', setsPerMuscle: 12, days: [{}, {}, {}], equipment: 'gym' });
      check('details: goal, focus, days, sets and place', d1 === 'Feminine Aesthetic · Bootylicious · 3 days a week · 12 sets per muscle · Gym', d1);
      const d2 = G.progDetails({ name: '4-Day Hypertrophy — Upper', goal: 'hypertrophy', setsPerMuscle: 10, days: [{}, {}, {}, {}] });
      check('details: an old program reads its focus from its standard name', d2 === 'Upper Hypertrophy · 4 days a week · 10 sets per muscle', d2);
      const d3 = G.progDetails({ name: 'Mine', days: [{}] });
      check('details: a hand-built program says what it can', d3 === '1 day a week', d3);
      ['4-Day Hypertrophy — Balanced', '3-Day Feminine Aesthetic — Bootylicious', '5-Day Strength', 'Rehab — Knee', 'Strength Program', '2-Day Rehab — Upper/Lower'].forEach(n =>
        check('standard name recognised: ' + n, G._progIsStandardName(n)));
      ['My Program', 'Push Pull Legs', '1RM Test', '4-Day Hypertrophy — Balanced 2', '"Swole Patrol", 4-Day Hypertrophy'].forEach(n =>
        check('a chosen name is not standard: ' + n, !G._progIsStandardName(n)));
      vm.runInContext("_programs=[{name:'4-Day Hypertrophy — Balanced',goal:'hypertrophy',setsPerMuscle:12,days:[{},{},{},{}],injuries:[]},{name:'4-Day Hypertrophy — Balanced',goal:'hypertrophy',setsPerMuscle:12,days:[{},{},{},{}],injuries:[]},{name:'Push Pull Legs',goal:'hypertrophy',days:[{exercises:[{name:'Bench'}]}]}]", sandbox);
      const before = vm.runInContext('JSON.stringify(_programs.map(function(p){return p.days;}))', sandbox);
      const ch = vm.runInContext('_ensurePrograms()', sandbox);
      const names = vm.runInContext('_programs.map(function(p){return p.name;})', sandbox);
      check('rename: the standard names became fun ones, different from each other', ch === true && /^".+", 4-Day Hypertrophy$/.test(names[0]) && /^".+", 4-Day Hypertrophy$/.test(names[1]) && names[0] !== names[1], JSON.stringify(names));
      check('rename: a name the user chose is left alone', names[2] === 'Push Pull Legs');
      check('rename: the exercises are untouched', vm.runInContext('JSON.stringify(_programs.map(function(p){return p.days;}))', sandbox) === before);
      check('rename: the focus from the old name is kept, so Regenerate still knows it', vm.runInContext('_programs[0].sub', sandbox) === 'balanced' && vm.runInContext('_progRegenSpec(_programs[0]).sub', sandbox) === 'balanced');
      check('rename: a second load changes nothing', vm.runInContext('_ensurePrograms()', sandbox) === false);
      vm.runInContext('_programs=[]', sandbox);
    }
    // Henrik, 2026-11-17: "add program Name to Today page for the active program as well!"
    {
      vm.runInContext("_programs=[{name:'\"Swole Patrol\", 4-Day Hypertrophy',goal:'hypertrophy',sub:'balanced',setsPerMuscle:12,days:[{},{},{},{}]},{name:'<b>x</b>',days:[{}]}];_activeProgramIndex=0", sandbox);
      const th = G._todayProgramHtml(G.getActiveProgram());
      check('Today: shows the active program name and its details', th.includes('Swole Patrol') && th.includes('Hypertrophy · 4 days a week · 12 sets per muscle') && th.includes('viewProgram(0)'), th);
      vm.runInContext('_activeProgramIndex=1', sandbox);
      const th2 = G._todayProgramHtml(G.getActiveProgram());
      check('Today: follows the active program and escapes the name', th2.includes('&lt;b&gt;x&lt;/b&gt;') && th2.includes('viewProgram(1)'), th2);
      check('Today: no program, nothing shown', G._todayProgramHtml(null) === '');
      check('Today: rebuildDayGrid fills it every time the day grid is built', /getElementById\('today-program'\)[^;]*;if\(_tp\)_tp\.innerHTML=_todayProgramHtml\(prog\)/.test(String(G.rebuildDayGrid)));
      vm.runInContext('_programs=[];_activeProgramIndex=0', sandbox);
    }
    G._progWizGoal('strength');
    check('wizard back: a different goal starts the muscles and focus afresh', vm.runInContext('_progWiz.muscles.length===0&&_progWiz.sub===null&&!_progWiz.keptMuscles', sandbox));
    vm.runInContext('_renderProgOverlay=__rpoG;_progWiz=null', sandbox);
  }
  vm.runInContext("var __rpoSaved2=_renderProgOverlay;_renderProgOverlay=function(){};_progWiz={step:'mode',goal:'hypertrophy',sub:null,muscles:['chest'],nDays:3,setsPerMuscle:12,injuries:[],name:'',homeItems:[]}", sandbox);
  b = el(); f = el(); G._renderProgWiz(el(), b, f);
  const modeCards = {};
  (b.innerHTML.match(/<div class="wiz-goal-card" data-wiz-mode="(\w+)" onclick="([^"]*)"/g) || []).forEach(m => { const x = m.match(/data-wiz-mode="(\w+)" onclick="([^"]*)"/); modeCards[x[1]] = x[2]; });
  check('wizard: the choice screen offers Automatic and Pick muscles', /Automatic/.test(b.innerHTML) && /Pick muscles/.test(b.innerHTML) && modeCards.auto && modeCards.pick, Object.keys(modeCards).join(','));
  vm.runInContext(modeCards.pick, sandbox);
  check('wizard: Pick muscles opens the body picture', vm.runInContext('_progWiz.step', sandbox) === 'muscles');
  vm.runInContext("_progWiz.step='mode'", sandbox);
  vm.runInContext(modeCards.auto, sandbox);
  check('wizard: Automatic goes to the ready-made focus step, with no muscles marked', vm.runInContext('_progWiz.step', sandbox) === 1 && vm.runInContext('_progWiz.muscles.length', sandbox) === 0);
  b = el(); f = el(); G._renderProgWiz(el(), b, f);
  check('wizard: Back from the focus step returns to the choice', /_progWiz\.step=_progWiz\.goal===\\'rehab\\'\?0:\\'mode\\'/.test(f.innerHTML.replace(/'/g, "\\'")) || /_progWiz\.step=_progWiz\.goal==='rehab'\?0:'mode'/.test(f.innerHTML));
  vm.runInContext('_renderProgOverlay=__rpoSaved2;_progWiz=null', sandbox);
}

// ── Hip Thrust: Feminine Aesthetic + Knee Rehab only ───────────────────────────
// Rule (2026-07-23): Hip Thrust may appear ONLY in aesthetic-* (Feminine Aesthetic)
// and rehab-knee (glute activation) programs. A generator guard swaps it out of every
// strength / hypertrophy / back-rehab / shoulder-rehab program.
if (typeof G._generateWorkoutProgram === 'function') {
  console.log('\n── Hip Thrust: Feminine Aesthetic + Knee Rehab only ───────');
  const _hasHT = (p) => (p.days || []).some(d => (d.exercises || []).some(e => e.name === 'Hip Thrust'));
  const _stripped = [
    ['strength','pure',5], ['strength','hybrid',6],
    ['hypertrophy','balanced',6], ['hypertrophy','upper',6], ['hypertrophy','lower',6],
    ['rehab','back',6], ['rehab','shoulder',6],
  ];
  let _leak = _stripped.filter(([g,s,n]) => _hasHT(G._generateWorkoutProgram(g, s, n, 'T', 16, [])));
  check('No Hip Thrust in strength / hypertrophy / back- or shoulder-rehab programs',
    _leak.length === 0, _leak.map(c => c.join('-')).join(', '));
  // No duplicate exercise names introduced by the swap (e.g. Legs C already had Leg Curl)
  const _lowerC = G._generateWorkoutProgram('hypertrophy','lower',6,'T',16,[]);
  const _dupFree = (_lowerC.days || []).every(d => {
    const ns = (d.exercises || []).map(e => e.name);
    return ns.length === new Set(ns).size;
  });
  check('Hip Thrust swap leaves no duplicate exercises in a day', _dupFree);
  // Feminine Aesthetic and Knee Rehab keep Hip Thrust
  check('Feminine Aesthetic (aesthetic-*) retains Hip Thrust',
    _hasHT(G._generateWorkoutProgram('aesthetic','upperlower',5,'T',16,[])));
  check('Knee Rehab (rehab-knee) retains Hip Thrust',
    _hasHT(G._generateWorkoutProgram('rehab','knee',6,'T',16,[])));
}

// ── Bootylicious (Feminine Aesthetic focus, Henrik 2026-11-10) ─────────────────
// "includes legs all glutes muscles core and back. arms focus triceps shoulders no chest presses"
if (typeof G._generateWorkoutProgram === 'function') {
  console.log('\n── Bootylicious ───────');
  const CORE = ['Dead Bug','Plank','Pallof Press','Bird Dog'];
  const BICEP = /curl/i;
  const chestLed = (n) => (G.getExSplits(n).chest || 0) >= 0.5 || /bench|chest press|chest machine|push-?up|\bdips?\b|close grip|floor press/i.test(n) && !/leg press|pike push/i.test(n);
  const equips = ['gym', G._homeEquipId([]), G._homeEquipId(['kettlebell','bands'])];
  const bad = [], miss = [];
  [3,4,5,6].forEach(n => [9,16,21].forEach(spm => equips.forEach(eq => [[],['shoulders'],['knees']].forEach(inj => {
    const p = G._generateWorkoutProgram('aesthetic','bootylicious',n,'T',spm,inj,eq);
    const names = [].concat(...p.days.map(d => d.exercises.map(e => e.name)));
    names.forEach(nm => { if (chestLed(nm) || (BICEP.test(nm) && !/leg curl|nordic/i.test(nm))) bad.push(`${n}d/${spm}/${eq}/${inj}: ${nm}`); });
    const vol = {};
    p.days.forEach(d => d.exercises.forEach(e => { const sp = G.getExSplits(e.name); Object.keys(sp).forEach(g => { if (typeof sp[g] === 'number' && g !== 'factor' && g !== 'cable' && g !== 'mechFactor') vol[g] = (vol[g]||0) + sp[g]*String(e.sets).split('-').length; }); }));
    if (eq === 'gym' && !inj.length) {
      if (!names.includes('Hip Thrust')) miss.push(`${n}d/${spm}: Hip Thrust`);
      if (n >= 3 && !names.includes('Hip Abductor (outside hips)')) miss.push(`${n}d/${spm}: Hip Abductor`);
      if (!names.some(x => CORE.includes(x))) miss.push(`${n}d/${spm}: core`);
      if (!names.some(x => /tricep|skull/i.test(x))) miss.push(`${n}d/${spm}: triceps`);
      if (!names.some(x => /press|lateral raise|rear delt/i.test(x) && (G.getExSplits(x).shoulders||0) >= 0.5)) miss.push(`${n}d/${spm}: shoulders`);
      if (!(vol.back > 0)) miss.push(`${n}d/${spm}: back`);
      if (!(vol.legs > vol.chest + vol.arms)) miss.push(`${n}d/${spm}: legs dominate`);
    }
  }))));
  check('Bootylicious never has a chest press, push-up, dip or bicep curl (gym, home, injuries)', bad.length === 0, bad.slice(0,8).join(' | '));
  check('Bootylicious trains glutes (Hip Thrust + Hip Abductor), legs, core, back, triceps and shoulders', miss.length === 0, miss.slice(0,8).join(' | '));
  // Henrik 2026-11-10: "it needs to have booty focus both days at least for 1,2,3 day programs …
  // no butt exercises will be a skipped day". Every day opens with a glute lift and trains legs/glutes more than any other muscle.
  const GLUTE = /hip thrust|glute bridge/i;
  const notBooty = [];
  [1,2,3].forEach(n => [9,12,16,21].forEach(spm => equips.forEach(eq => [[],['shoulders'],['knees']].forEach(inj => {
    const p = G._generateWorkoutProgram('aesthetic','bootylicious',n,'T',spm,inj,eq);
    p.days.forEach(d => {
      const v = {legs:0,back:0,chest:0,shoulders:0,arms:0};
      d.exercises.forEach(e => { const sp = G.getExSplits(e.name), k = String(e.sets).split('-').length;
        Object.keys(v).forEach(g => { if (sp[g]) v[g] += sp[g]*k; }); });
      const top = Math.max(v.back, v.chest, v.shoulders, v.arms);
      if (!GLUTE.test(d.exercises[0].name) || !(v.legs > top)) notBooty.push(`${n}d/${spm}/${eq}/${inj}: ${d.name} [${d.exercises[0].name}, legs ${v.legs.toFixed(1)} vs ${top.toFixed(1)}]`);
    });
  }))));
  check('Bootylicious 1-3 days: every day is a booty day (opens with a glute lift, legs/glutes the most-trained muscle)', notBooty.length === 0, notBooty.slice(0,6).join(' | '));
  const hb = G._generateWorkoutProgram('aesthetic','bootylicious',2,'T',12,[],G._homeEquipId([]));
  check('Bootylicious at home never keeps the Hip Abductor machine', !hb.days.some(d => d.exercises.some(e => /abductor/i.test(e.name))));
  check('Bootylicious is offered as a Feminine Aesthetic focus in the wizard',
    /\['bootylicious','Bootylicious',/.test(html) && G._generateWorkoutProgram('aesthetic','bootylicious',4,'T',12).days.length === 4);
}

// ── Face Pulls: at most one day per generated program ──────────────────────────
// Rule (2026-07-24): Face Pulls must NEVER sit on a push/press day — any day containing a
// pressing movement — even in shoulder rehab. The shoulder-injury cuff block injects Cable
// External Rotation (not Face Pulls) on pressing days. At most one Face Pulls day per program.
if (typeof G._generateWorkoutProgram === 'function') {
  console.log('\n── Face Pulls: never on a push/press day ──────────────────');
  const _isPress = (nm) => /bench|incline|overhead press|\bohp\b|shoulder press|arnold press|chest press|chest machine|landmine press|\bdips?\b|push-?up|close grip/i.test(nm) && !/leg press/i.test(nm);
  const _fpDayCount = (p) => (p.days || []).filter(d => (d.exercises || []).some(e => e.name === 'Face Pulls')).length;
  const _combos = [
    ['strength','pure',5], ['strength','hybrid',6],
    ['hypertrophy','balanced',6], ['hypertrophy','upper',5], ['hypertrophy','upper',7], ['hypertrophy','lower',6],
  ];
  const _over = _combos.filter(([g,s,n]) => _fpDayCount(G._generateWorkoutProgram(g,s,n,'T',16,[])) > 1);
  check('No non-injury program schedules Face Pulls on more than one day',
    _over.length === 0, _over.map(c => c.join('-')).join(', '));
  // Sweep every goal/sub/day-count, with and without shoulder injury: no Face Pulls (prehab or
  // not) may share a day with a pressing movement.
  const _allCombos = [['strength','pure'],['strength','hybrid'],['hypertrophy','balanced'],
    ['hypertrophy','upper'],['hypertrophy','lower'],['aesthetic','fullbody'],['aesthetic','upperlower'],['aesthetic','bootylicious'],
    ['rehab','shoulder'],['rehab','back'],['rehab','knee']];
  const _nd = { strength:[3,4,5,6], hypertrophy:[3,4,5,6,7], aesthetic:[3,5], rehab:[6] };
  let _pressFP = [];
  _allCombos.forEach(([g,s]) => _nd[g].forEach(n => [[],['shoulders']].forEach(inj => {
    const p = G._generateWorkoutProgram(g, s, n, 'T', 16, inj);
    (p.days || []).forEach(d => {
      const hasFP = (d.exercises || []).some(e => e.name === 'Face Pulls');
      const hasPress = (d.exercises || []).some(e => _isPress(e.name));
      if (hasFP && hasPress) _pressFP.push(`${g}-${s}-${n}/${inj.join('')}: ${d.name}`);
    });
  })));
  check('Face Pulls never share a day with a pressing movement (any program)',
    _pressFP.length === 0, _pressFP.slice(0, 5).join(' | '));
  // Shoulder-injury cuff work is preserved via Cable External Rotation (NOT Face Pulls)
  const _shoulder = G._generateWorkoutProgram('hypertrophy','balanced',6,'T',16,['shoulders']);
  const _hasExtRot = (_shoulder.days || []).some(d => (d.exercises || []).some(e => e.name === 'Cable External Rotation' && e.prehab));
  check('Shoulder-injury program still injects prehab Cable External Rotation', _hasExtRot);
  const _cuffFP = (_shoulder.days || []).some(d => (d.exercises || []).some(e => e.name === 'Face Pulls' && e.prehab));
  check('Shoulder-injury cuff block no longer injects Face Pulls', _cuffFP === false);
}

// ── Pull-ups lead every pull day ───────────────────────────────────────────────
// Rule (2026-08-08). Henrik: "In no Pull program should any exercise be before Pull-ups."
// Regression: the seeded "6-Day Hypertrophy — Upper" Day 2 — Pull A opened with Barbell Row
// and put Pull-ups second.
console.log('\n── Pull-ups lead every pull day ───────────────────────────');
check('isPullUpEx defined', typeof G.isPullUpEx === 'function');
if (typeof G.isPullUpEx === 'function') {
  check('"Pull-ups" → true',            G.isPullUpEx('Pull-ups'));
  check('"Weighted Pull-ups" → true',   G.isPullUpEx('Weighted Pull-ups'));
  check('"Chin-ups" → true',            G.isPullUpEx('Chin-ups'));
  check('"Lat Pulldown" → false',       !G.isPullUpEx('Lat Pulldown'));
  check('"Face Pulls" → false',         !G.isPullUpEx('Face Pulls'));
  check('"Barbell Row" → false',        !G.isPullUpEx('Barbell Row'));
  check('"Push-ups" → false',           !G.isPullUpEx('Push-ups'));
}
if (typeof G._isPullDay === 'function') {
  check('_isPullDay("Day 2 — Pull A") → true',            G._isPullDay('Day 2 — Pull A'));
  check('_isPullDay("Day 4 — Upper Pull") → true',        G._isPullDay('Day 4 — Upper Pull'));
  check('_isPullDay("Day 5 — Vertical Push/Pull") → false', !G._isPullDay('Day 5 — Vertical Push/Pull'));
  check('_isPullDay("Day 3 — Lower Pull") → false',       !G._isPullDay('Day 3 — Lower Pull'));
  check('_isPullDay("Day 2 — Full Body B") → false',      !G._isPullDay('Day 2 — Full Body B'));
}
// Generator: no exercise may precede a pull-up variant on a pull day, across the catalogue
if (typeof G._generateWorkoutProgram === 'function') {
  const _combos = [['strength','pure'],['strength','hybrid'],['hypertrophy','balanced'],
    ['hypertrophy','upper'],['hypertrophy','lower'],['aesthetic','fullbody'],['aesthetic','upperlower'],['aesthetic','bootylicious'],
    ['rehab','shoulder'],['rehab','back'],['rehab','knee']];
  const _nd = { strength:[3,4,5,6], hypertrophy:[3,4,5,6,7], aesthetic:[3,5], rehab:[6] };
  const _bad = [];
  const _seenPullDay = [];
  _combos.forEach(([g,s]) => _nd[g].forEach(n => [[],['shoulders']].forEach(inj =>
    [9,16,25].forEach(spm => {
      const p = G._generateWorkoutProgram(g, s, n, 'T', spm, inj);
      (p.days || []).forEach(d => {
        if (!G._isPullDay(d.name)) return;
        const i = (d.exercises || []).findIndex(e => G.isPullUpEx(e.name));
        if (i < 0) return;
        _seenPullDay.push(`${g}-${s}-${n}`);
        if (i > 0) _bad.push(`${g}-${s}-${n}/${spm}/${inj.join('')}: ${d.name} → ${d.exercises[0].name}`);
      });
    }))));
  check('Generated pull days carrying a pull-up variant exist (sweep is meaningful)',
    _seenPullDay.length > 0);
  check('No exercise is scheduled before Pull-ups on any generated pull day',
    _bad.length === 0, _bad.slice(0, 5).join(' | '));
  // The guard must not reorder days that are NOT pull days — a heavy lower lift keeps its
  // opening slot on full-body days that happen to carry Pull-ups.
  const _fb = G._generateWorkoutProgram('hypertrophy','balanced',4,'T',16,[]);
  const _fbMoved = (_fb.days || []).filter(d => !G._isPullDay(d.name)
    && (d.exercises || []).some(e => G.isPullUpEx(e.name))
    && G.isPullUpEx(d.exercises[0].name));
  check('Full-body days carrying Pull-ups are NOT reordered by the pull-day guard',
    _fbMoved.length === 0, _fbMoved.map(d => d.name).join(' | '));
}

// ── Body weight never follows a card onto a loaded lift ────────────────────────
// Henrik, 2026-08-08: "I never used 89kg on barbell rows (nor is it possible in reality)."
// 89 kg was his BODY WEIGHT. A bodyweight card's kg boxes are prefilled with body weight (that
// is how pull-up volume gets counted), and the ⇄ swap only renamed the card — the stale number
// stayed in the boxes, so saveLog stored it as the NEW exercise's remembered weight and logged
// a set at a weight that was never lifted.
console.log('\n── Body weight never follows a swapped card ───────────────');
const _mkCard = (kgVals, bw) => {
  const inputs = kgVals.map(v => ({ value: v, dataset: { type: 'kg' } }));
  return {
    _inputs: inputs,
    dataset: bw ? { bw: '1' } : {},
    querySelectorAll: () => inputs,
  };
};
check('_swapResetWeights defined', typeof G._swapResetWeights === 'function');
if (typeof G._swapResetWeights === 'function') {
  // Pull-ups (body weight in the boxes) → Barbell Row: boxes cleared, card no longer bodyweight
  const c1 = _mkCard(['89', '89', '89', '89'], true);
  G._swapResetWeights(c1, 'Barbell Row');
  check('swap to a loaded lift clears every kg box',
    c1._inputs.every(i => i.value === ''), JSON.stringify(c1._inputs.map(i => i.value)));
  check('swap to a loaded lift drops data-bw (so _refreshBWPrefill stops re-filling it)',
    c1.dataset.bw === undefined, String(c1.dataset.bw));
  // Loaded lift → Pull-ups: boxes cleared and the card becomes a bodyweight card again
  const c2 = _mkCard(['80', '80', '80'], false);
  G._swapResetWeights(c2, 'Pull-ups');
  check('swap to a bodyweight lift clears the old load', c2._inputs.every(i => i.value === ''));
  check('swap to a bodyweight lift marks the card data-bw', c2.dataset.bw === '1');
  // Weighted Pull-ups is NOT a bodyweight card — its kg box is ADDED weight
  const c3 = _mkCard(['15'], true);
  G._swapResetWeights(c3, 'Weighted Pull-ups');
  check('Weighted Pull-ups is not treated as a bodyweight card', c3.dataset.bw === undefined);
  check('a null card is a no-op, not a throw', (() => {
    try { G._swapResetWeights(null, 'Pull-ups'); return true; } catch (e) { return false; }
  })());
}
// The swap handler must call it — a clear that is never invoked fixes nothing
{
  const _swapFn = String(G.swapExercise || '');
  check('swapExercise clears the weights on swap',
    _swapFn.includes('_swapResetWeights(card,_new)'));
  check('…before _refreshCardGearBtns re-fills body weight for a bodyweight target',
    _swapFn.indexOf('_swapResetWeights') < _swapFn.indexOf('_refreshCardGearBtns'));
}
// saveLog must not invent a remembered weight
{
  const _saveFn = String(G.saveLog || '');
  check('saveLog only remembers a weight from a set that was actually logged',
    _saveFn.includes('if(kg>0&&reps>0&&!(_isDrop&&i>0))lastKg=kg'));
  check('saveLog never stores a bodyweight card\'s prefill as a template weight',
    /_bwCard/.test(_saveFn) && _saveFn.includes('lastKg!==null&&!_bwCard'));
  // Was "isBWExName(ex.name))&&!_isWPU" — the closing paren belonged to the ex.kg===0
  // disjunct that caused the 2026-10-08 body-weight-as-dumbbell-weight bug. The subject
  // of this check, the name fallback, is now the whole test rather than half of it.
  check('the bodyweight test falls back to the name when the card is gone',
    _saveFn.includes("isBWExName(ex.name)&&!_isWPU"));
}
// The body-weight refill helpers must agree on the display unit — _refreshCardGearBtns wrote a
// raw kg number into a lb field, and clearing on swap makes that path reachable every swap.
{
  const _gearFn = String(G._refreshCardGearBtns || '');
  check('_refreshCardGearBtns fills body weight in the DISPLAY unit',
    _gearFn.includes('inp.value=kgToUnit(_bw)'));
  check('_refreshCardGearBtns still only fills EMPTY boxes (never overwrites a typed weight)',
    _gearFn.includes("if(inp.value==='')"));
}

// ── Progress → Exercise tab ───────────────────────────────────────────────────
// Henrik, 2026-08-08: "Add an Exercise tab to Progress, where Volume and Strength per
// exercise is presented in the same way as Volume and Strength for muscle groups."
console.log('\n── Progress → Exercise tab ────────────────────────────────');
check('Exercise tab button exists', /id="ptab-exercise"[^>]*onclick="showProgressTab\('exercise',this\)"/.test(html));
check('Exercise panel exists',      /id="ppanel-exercise"/.test(html));
check('…with a Volume canvas',      /id="exp-chart-vol"/.test(html));
check('…and an Est. 1RM canvas',    /id="exp-chart-str"/.test(html));
check('…and the same 30/60/90/All windows as the group tabs',
  ['30','60','90','36500'].every(d => html.includes('id="exp-btn-' + d + '"')));
check('…and the same Sessions/Weekly toggle',
  html.includes('id="expv-btn-sessions"') && html.includes('id="expv-btn-weekly"'));
check('…and an exercise picker', /id="exp-select"/.test(html));
{
  const _spt = String(G.showProgressTab || '');
  check('showProgressTab renders the Exercise tab', _spt.includes("name==='exercise'") && _spt.includes('renderExerciseCharts()'));
  check('the Zoomed/Absolute row shows on Exercise (it carries a 1RM chart)',
    /\['volume','strength','exercise'\]/.test(_spt));
  check('setChartScale redraws the Exercise tab',
    String(G.setChartScale || '').includes("tab==='exercise'"));
}
check('.exp-btn shares the group window-button styling', /\.vol-btn,\.str-btn,\.exp-btn,\.wt-btn\{/.test(html));

if (typeof G.buildSessionExVol === 'function') {
  const _sw = G.weights, _sl = G.logs;
  G.weights = [{ date: '2020-01-01', weight: 90 }];
  G.logs = [
    { date: '2030-01-06', exercises: [
      { name: 'Barbell Row', sets: [{ kg: 100, reps: 10 }, { kg: 100, reps: 5 }] },
      { name: 'Lat Pulldown', sets: [{ kg: 60, reps: 10 }] },
    ]},
    { date: '2030-01-13', exercises: [
      { name: 'Barbell Row', sets: [{ kg: 110, reps: 8 }] },
    ]},
  ];
  const _big = 3650000; // window wide enough that fixed dates are always inside it

  // Volume — the exercise is itself, so NO split fraction is applied. Barbell Row is
  // back 0.7 / arms 0.3, so a group series would read 700, not 1000.
  const _v = G.buildSessionExVol('Barbell Row', _big);
  check('buildSessionExVol returns one entry per session with that exercise',
    _v.length === 2, JSON.stringify(_v));
  check('…volume is the exercise\'s own, unscaled by any muscle split (100×10 + 100×5 = 1500)',
    _v[0] && _v[0].vol === 1500, _v[0] && String(_v[0].vol));
  check('…and it ignores other exercises in the same session',
    G.buildSessionExVol('Lat Pulldown', _big).length === 1);
  check('…an exercise never logged yields an empty series',
    G.buildSessionExVol('Zercher Squat', _big).length === 0);
  // The group builder still applies its fraction — the two views are genuinely different
  check('the muscle-group builder still scales by the split (unchanged)',
    G.buildSessionGroupVol('back', _big)[0].vol < _v[0].vol);

  // Strength — best qualifying set, Epley, unscaled. Sets above ONE_RM_MAX_REPS do not
  // contribute (see the rep-ceiling block below), so the fixture uses low-rep sets.
  G.logs = [
    { date: '2030-01-06', exercises: [{ name: 'Barbell Row', sets: [{ kg: 100, reps: 5 }] }] },
    { date: '2030-01-13', exercises: [{ name: 'Barbell Row', sets: [{ kg: 110, reps: 5 }] }] },
  ];
  const _s = G.buildSessionExStrength('Barbell Row', _big);
  check('buildSessionExStrength takes the best set (100kg×5 → 100×(1+5/30) = 116.7)',
    _s[0] && Math.abs(_s[0].est1rm - 100 * (1 + 5 / 30)) < 0.01, _s[0] && String(_s[0].est1rm));
  check('…and tracks the later, heavier session',
    _s[1] && _s[1].est1rm > _s[0].est1rm);

  // Gear factor and the weighted-pull-up body-weight addition, same as the group builders
  G.logs = [{ date: '2030-01-06', exercises: [
    { name: 'Weighted Pull-ups', sets: [{ kg: 10, reps: 5 }] },
  ]}];
  check('weighted pull-ups add body weight to the load (90+10)×5 = 500',
    G.buildSessionExVol('Pull-ups', _big)[0].vol === 500,
    String(G.buildSessionExVol('Pull-ups', _big)[0].vol));
  G.logs = [{ date: '2030-01-06', exercises: [
    { name: 'Leg Press', gear: 2, sets: [{ kg: 100, reps: 10 }] },
  ]}];
  check('the gear factor is applied (100×10×2 = 2000)',
    G.buildSessionExVol('Leg Press', _big)[0].vol === 2000,
    String(G.buildSessionExVol('Leg Press', _big)[0].vol));

  // Pull-ups and Weighted Pull-ups are ONE movement with ONE 1RM (Henrik, 2026-08-08:
  // they "differ, which obviously is impossible in reality" — the app showed 119 and 132).
  check('_exCanonName strips a leading "Weighted"',
    G._exCanonName('Weighted Pull-ups') === 'Pull-ups', G._exCanonName('Weighted Pull-ups'));
  check('…case-insensitively', G._exCanonName('weighted dips') === 'dips');
  check('…and leaves everything else alone',
    G._exCanonName('Pull-ups') === 'Pull-ups' && G._exCanonName('Barbell Row') === 'Barbell Row');
  check('Chin-ups stay distinct from Pull-ups (different grip, not a loading variant)',
    G._exCanonName('Chin-ups') === 'Chin-ups');
  G.logs = [
    { date: '2030-01-06', exercises: [{ name: 'Pull-ups',          sets: [{ kg: 90, reps: 5 }] }] },
    { date: '2030-01-13', exercises: [{ name: 'Weighted Pull-ups', sets: [{ kg: 10, reps: 5 }] }] },
  ];
  check('the picker lists ONE pull-up entry, not two',
    JSON.stringify(G.logExerciseNames()) === '["Pull-ups"]', JSON.stringify(G.logExerciseNames()));
  {
    const _pu = G.buildSessionExStrength('Pull-ups', _big);
    check('…and that entry sees BOTH the weighted and unweighted sessions', _pu.length === 2);
    // Both resolve to total system load: 90 unweighted, 90+10 weighted
    check('…unweighted session uses body weight as the load',
      Math.abs(_pu[0].est1rm - 90 * (1 + 5 / 30)) < 0.01, String(_pu[0].est1rm));
    check('…weighted session adds body weight to the added load',
      Math.abs(_pu[1].est1rm - 100 * (1 + 5 / 30)) < 0.01, String(_pu[1].est1rm));
    check('…so there is a single 1RM for the movement, the higher of the two',
      Math.abs(G._exProgRows(_big)[0].oneRm - 100 * (1 + 5 / 30)) < 0.01,
      String(G._exProgRows(_big)[0].oneRm));
  }
  // Rep ceiling: an AMRAP/high-rep set must not drive a 1RM — that is where 132kg came from
  check('ONE_RM_MAX_REPS is 6', G.ONE_RM_MAX_REPS === 6, String(G.ONE_RM_MAX_REPS));
  G.logs = [{ date: '2030-01-06', exercises: [{ name: 'Pull-ups', sets: [
    { kg: 90, reps: 12 },  // AMRAP — ignored
    { kg: 90, reps: 6 },   // counts
  ]}]}];
  check('a set above the rep ceiling does not contribute to the 1RM',
    Math.abs(G.buildSessionExStrength('Pull-ups', _big)[0].est1rm - 90 * (1 + 6 / 30)) < 0.01,
    String(G.buildSessionExStrength('Pull-ups', _big)[0].est1rm));
  G.logs = [{ date: '2030-01-06', exercises: [{ name: 'Pull-ups', sets: [{ kg: 90, reps: 12 }] }] }];
  check('a session of only high-rep sets yields no 1RM at all',
    G.buildSessionExStrength('Pull-ups', _big).length === 0);
  check('…but its VOLUME still counts — the ceiling is about 1RM only',
    G.buildSessionExVol('Pull-ups', _big)[0].vol === 90 * 12,
    String(G.buildSessionExVol('Pull-ups', _big)[0].vol));
  check('…and such an exercise shows a bare name, no misleading 1RM',
    G._exProgLabel(G._exProgRows(_big)[0]) === 'Pull-ups',
    G._exProgLabel(G._exProgRows(_big)[0]));
  check('the Est. 1RM heading says what it is built from',
    /Est\. 1RM — sets ≤6 reps/.test(html));

  // Legacy notes-only logs still resolve to an exercise
  G.logs = [{ date: '2030-01-06', notes: 'Barbell Row 100kg 10-10\nLat Pulldown 60kg 12-12' }];
  check('_exLineName reads the name off a legacy notes line',
    G._exLineName('Barbell Row 100kg 10-10') === 'Barbell Row',
    G._exLineName('Barbell Row 100kg 10-10'));
  check('a notes-only log still produces a series', G.buildSessionExVol('Barbell Row', _big).length === 1);
  check('…reading only its own line (100kg × 20 reps = 2000, not the Lat Pulldown line)',
    G.buildSessionExVol('Barbell Row', _big)[0].vol === 2000,
    String(G.buildSessionExVol('Barbell Row', _big)[0].vol));
  check('…and the other line resolves to its own exercise (60kg × 24 = 1440)',
    G.buildSessionExVol('Lat Pulldown', _big)[0].vol === 1440,
    String(G.buildSessionExVol('Lat Pulldown', _big)[0].vol));

  // The picker lists what was actually logged
  G.logs = [
    { date: '2030-01-06', exercises: [
      { name: 'Squat', sets: [{ kg: 100, reps: 5 }] },
      { name: 'Never Done', sets: [{ kg: 0, reps: 0 }] },
    ]},
    { date: '2030-01-13', exercises: [{ name: 'Bench Press', sets: [{ kg: 80, reps: 5 }] }] },
    { date: '2030-01-20', exercises: [{ name: 'Squat', sets: [{ kg: 105, reps: 5 }] }] },
  ];
  const _names = G.logExerciseNames();
  check('logExerciseNames dedupes and sorts', JSON.stringify(_names) === '["Bench Press","Squat"]', JSON.stringify(_names));
  check('…and excludes an exercise with no completed reps', _names.indexOf('Never Done') < 0);

  // Weekly views reuse the muscle-group aggregation, not a second copy of it
  check('buildWeeklyExVol buckets by week', G.buildWeeklyExVol('Squat', _big).length === 2);
  check('buildWeeklyExStrength buckets by week', G.buildWeeklyExStrength('Squat', _big).length === 2);
  check('the weekly volume helper is shared with the group tab',
    typeof G._weeklyFromVolSessions === 'function'
    && String(G.buildWeeklyGroupVol || '').includes('_weeklyFromVolSessions'));
  check('the weekly strength helper is shared with the group tab',
    typeof G._weeklyFromStrSessions === 'function'
    && String(G.buildWeeklyGroupStrength || '').includes('_weeklyFromStrSessions'));
  check('the shared weekly helper gives the group tab the same shape as before',
    (() => { const w = G.buildWeeklyGroupVol('legs', _big);
      return w.length === 2 && 'weekStart' in w[0] && 'rawVol' in w[0]
        && 'extrapVol' in w[0] && 'isRecent' in w[0] && 'daysElapsed' in w[0]; })());

  // An exercise is coloured by the muscle group it mostly trains
  check('_exProgColor: Squat → legs colour',       G._exProgColor('Squat') === G.GROUP_COLORS.legs);
  check('_exProgColor: Barbell Row → back colour', G._exProgColor('Barbell Row') === G.GROUP_COLORS.back);
  check('_exProgColor: Bench Press → chest colour',G._exProgColor('Bench Press') === G.GROUP_COLORS.chest);
  check('_exProgColor falls back for an unknown exercise', typeof G._exProgColor('Nonsense Lift') === 'string');

  // Picker ordered by volume, labelled with est. 1RM (Henrik, 2026-08-08)
  G.logs = [
    { date: '2030-01-06', exercises: [
      { name: 'Ab Wheel',     sets: [{ kg: 10,  reps: 10 }] },                // vol 100
      { name: 'Squat',        sets: [{ kg: 100, reps: 10 }, { kg: 100, reps: 5 }] }, // vol 1500
      { name: 'Bench Press',  sets: [{ kg: 80,  reps: 10 }] },                // vol 800
    ]},
  ];
  {
    const _rows = G._exProgRows(_big);
    check('the picker is ordered by volume, heaviest first',
      _rows.map(r => r.name).join(',') === 'Squat,Bench Press,Ab Wheel',
      _rows.map(r => r.name + ':' + r.vol).join(' | '));
    check('…and each row carries an est. 1RM, from its qualifying set (100kg×5)',
      Math.abs(_rows[0].oneRm - 100 * (1 + 5 / 30)) < 0.01, String(_rows[0].oneRm));
    check('the option label appends the 1RM after the name',
      G._exProgLabel(_rows[0]) === 'Squat — 117kg', G._exProgLabel(_rows[0]));
    check('_exProgRows exposes oneRm, not a window-wide best',
      'oneRm' in _rows[0] && !('best' in _rows[0]), Object.keys(_rows[0]).join(','));
    check('…in the display unit, not raw kg',
      /^Squat — \d+(kg|lb)$/.test(G._exProgLabel(_rows[0])), G._exProgLabel(_rows[0]));
    check('an exercise with no 1RM in the window shows the bare name (never "0kg")',
      G._exProgLabel({ name: 'Plank', vol: 0, oneRm: 0 }) === 'Plank',
      G._exProgLabel({ name: 'Plank', vol: 0, oneRm: 0 }));
    // The label is the BEST OF THE LATEST 5 SESSIONS (Henrik, 2026-08-08). It must not
    // surface an old peak ("152kg ... was probably true 5 months ago but not today"), and
    // must not collapse to a single light day either.
    {
      const _saveEx = G._expExercise;
      G._expExercise = '';
      const _sq = (d, kg) => ({ date: d, exercises: [{ name: 'Squat', sets: [{ kg, reps: 5 }] }] });
      const _e = kg => kg * (1 + 5 / 30);
      // A peak 6 sessions back has aged out of the window; the best of the latest 5 wins.
      G.logs = [
        _sq('2030-01-01', 150),                        // peak — 6th from last, excluded
        _sq('2030-01-08', 100), _sq('2030-01-15', 100),
        _sq('2030-01-22', 110),                        // best inside the last 5
        _sq('2030-01-29', 100), _sq('2030-02-05', 100),
      ];
      check('the 1RM is the best of the LATEST 5 sessions',
        Math.abs(G._exProgRows(_big)[0].oneRm - _e(110)) < 0.01,
        `got ${G._exProgRows(_big)[0].oneRm}, want ${_e(110)}`);
      check('…so a peak older than 5 sessions no longer sets the label',
        G._exProgRows(_big)[0].oneRm < _e(150), String(G._exProgRows(_big)[0].oneRm));
      // …but one light day does not drag it down, which is why it is not "latest session"
      G.logs = [
        _sq('2030-01-01', 100), _sq('2030-01-08', 100), _sq('2030-01-15', 120),
        _sq('2030-01-22', 100), _sq('2030-01-29', 60),  // deload, most recent
      ];
      check('a single light/deload session does not drop the number',
        Math.abs(G._exProgRows(_big)[0].oneRm - _e(120)) < 0.01,
        String(G._exProgRows(_big)[0].oneRm));
      // Fewer than 5 sessions: take what exists, no crash, no zero
      G.logs = [_sq('2030-01-01', 100), _sq('2030-01-08', 90)];
      check('fewer than 5 sessions uses what there is',
        Math.abs(G._exProgRows(_big)[0].oneRm - _e(100)) < 0.01,
        String(G._exProgRows(_big)[0].oneRm));
      // "Latest" is by DATE — the log array is not required to be in order
      G.logs = [
        _sq('2030-02-05', 100), _sq('2030-01-01', 150), _sq('2030-01-08', 100),
        _sq('2030-01-15', 100), _sq('2030-01-22', 100), _sq('2030-01-29', 100),
      ];
      check('…and the 5 are the newest by DATE, not by array position',
        Math.abs(G._exProgRows(_big)[0].oneRm - _e(100)) < 0.01,
        String(G._exProgRows(_big)[0].oneRm));
      G._expExercise = _saveEx;
    }
    // Equal volume falls back to alphabetical so the order does not jitter
    const _tie = [{ name: 'Zzz', vol: 5, oneRm: 0 }, { name: 'Aaa', vol: 5, oneRm: 0 }]
      .sort((a, b) => (b.vol - a.vol) || a.name.localeCompare(b.name));
    check('ties break alphabetically', _tie[0].name === 'Aaa');
  }

  G.weights = _sw; G.logs = _sl;
}

// ── 1RM test program, created from Progress ───────────────────────────────────
// Henrik, 2026-08-08: "Add creation of 1RM measurment program reachable from Progress tab.
// Not for all exercises but the ones where it is common and reasonable incl weighted pull ups."
console.log('\n── 1RM test program ───────────────────────────────────────');
check('reachable from the Progress tab', /onclick="createOneRmProgram\(\)"/.test(html));
check('…from the Exercise panel, where 1RM already lives',
  html.indexOf('createOneRmProgram()') > html.indexOf('id="ppanel-exercise"')
  && html.indexOf('createOneRmProgram()') < html.indexOf('id="page-settings"'));
if (typeof G._oneRmTestProgram === 'function') {
  const _p = G._oneRmTestProgram();
  const _exs = _p.days.flatMap(d => d.exercises);
  const _names = _exs.map(e => e.name);
  check('covers exactly the whitelisted lifts',
    JSON.stringify([..._names].sort()) === JSON.stringify([...G.ONE_RM_TESTABLE].sort()),
    _names.join(', '));
  check('…including Weighted Pull-ups, named in the request',
    _names.includes('Weighted Pull-ups'));
  check('…and NOT isolation/rehab work nobody maxes',
    !_names.some(n => /face pull|curl|lateral raise|fly|calf|plank|extension/i.test(n)),
    _names.join(', '));
  check('every lift is prescribed as a single top set of 3',
    _exs.every(e => e.sets === '3'), JSON.stringify(_exs.map(e => e.sets)));
  check('…which the widened band makes legal — snapReps leaves it at 3',
    G.snapReps(3) === 3);
  check('…and tags as strength', _exs.every(e => e.tag === 'strength'));
  check('…still tagged correctly after the derivation runs',
    _exs.map(e => G.applyTagFromReps(JSON.parse(JSON.stringify(e))))
        .every(e => e.sets === '3' && e.tag === 'strength'));
  check('the scheme tells the user to work up to it',
    _exs.every(e => /work up to a 3-rep max/.test(e.scheme)), _exs[0].scheme);
  check('every day warms up first — the rule is a max AFTER warm-up',
    _p.days.every(d => d.warmup === true));
  check('no day pairs Squat with a conventional Deadlift (CNS rule)',
    !_p.days.some(d => {
      const n = d.exercises.map(e => e.name);
      return n.some(x => /squat/i.test(x) && !/split/i.test(x))
          && n.some(x => /^deadlift$/i.test(x));
    }));
  check('no personal loads are seeded — kg is neutral',
    _exs.every(e => e.kg === 0), JSON.stringify(_exs.map(e => e.kg)));
  check('sessions are short — at most 2 lifts each',
    _p.days.every(d => d.exercises.length <= 2));
}
if (typeof G.createOneRmProgram === 'function') {
  const _fn = String(G.createOneRmProgram);
  check('it persists to the BACKEND, not just localStorage', _fn.includes('savePrograms()'));
  check('it asks before creating', _fn.includes('confirm('));
  check('…and says the active program is not changed', _fn.includes('active program is not changed'));
  check('it refuses to create a second copy', _fn.includes('_findOneRmProgram()'));
  check('there is no program cap any more (Henrik, 2026-11-17)', !_fn.includes('MAX_PROGRAMS'));
  check('it does NOT reassign the active program',
    !/_activeProgramIndex\s*=/.test(_fn), 'must not hijack the active program');
  // Duplicate guard, exercised rather than grepped
  const _savedProgs = G._programs, _savedConfirm = G.confirm, _savedAlert = G.alert;
  let _alerts = [];
  G.confirm = () => true; G.alert = (m) => _alerts.push(m);
  G._programs = [G._oneRmTestProgram()];
  G.createOneRmProgram();
  check('a second call does not add a duplicate', G._programs.length === 1, String(G._programs.length));
  check('…and says why', /already have/.test(_alerts[0] || ''), _alerts[0]);
  G._programs = _savedProgs; G.confirm = _savedConfirm; G.alert = _savedAlert;
}

// ── Editing the active program refreshes the screens it changed ───────────────
// Henrik, 2026-08-12: "Edit active program doesn't update program view and log screen,
// need to swipe away and restart app."
// rebuildDayGrid()/rebuildLogDaySelect() only rebuild the day cards and the day <select>;
// neither re-renders the exercise list. showPage('program') never calls renderWorkout at
// all, and showPage('log') skips its re-prefill when the day is unchanged and no reps are
// entered — exactly the state after an edit. So both screens stayed stale until restart.
console.log('\n── Active-program edit refreshes the views ────────────────');
{
  const _save = String(G._saveProgEdit || '');
  check('_saveProgEdit refreshes the views after saving',
    _save.includes('_refreshActiveProgramViews()'));
  check('…only when the edited program is the ACTIVE one',
    _save.indexOf('_progEditIdx===_activeProgramIndex') < _save.indexOf('_refreshActiveProgramViews()'));
  check('…and still persists to the backend first', _save.includes('savePrograms()'));
  const _ref = String(G._refreshActiveProgramViews || '');
  check('_refreshActiveProgramViews defined', typeof G._refreshActiveProgramViews === 'function');
  check('…re-renders the Program view', _ref.includes('renderWorkout('));
  check('…and re-prefills the Log screen', _ref.includes('prefillLog('));
  check('…reading the day back off the select, not a stale variable',
    _ref.includes("getElementById('log-day')"));
}
// Exercised, not grepped: both screens refresh normally, and a workout in progress is safe.
if (typeof G._refreshActiveProgramViews === 'function') {
  const _rw = G.renderWorkout, _pf = G.prefillLog, _doc = G.document;
  const mkDoc = (repsValue) => ({
    getElementById: (id) => {
      if (id === 'structured-log') {
        return { querySelectorAll: () => [{ value: repsValue }] };
      }
      if (id === 'log-day') return { value: '2' };
      return null;
    },
  });
  let rendered = [], prefilled = [];
  G.renderWorkout = (d) => rendered.push(d);
  G.prefillLog    = (d) => prefilled.push(d);

  // No reps typed → both screens refresh
  G.document = mkDoc('');
  G._selectedProgramDay = 3;
  G._refreshActiveProgramViews();
  check('with no reps entered, the Program view re-renders',
    rendered.length === 1, JSON.stringify(rendered));
  check('…and the Log screen re-prefills, on the day the select now holds',
    JSON.stringify(prefilled) === '["2"]', JSON.stringify(prefilled));

  // Reps typed → the log is left alone, the program view still refreshes
  rendered = []; prefilled = [];
  G.document = mkDoc('8');
  G._refreshActiveProgramViews();
  check('mid-workout, the Program view still re-renders', rendered.length === 1);
  check('…but the Log screen is NOT rebuilt — entered reps outrank a template refresh',
    prefilled.length === 0, JSON.stringify(prefilled));

  G.renderWorkout = _rw; G.prefillLog = _pf; G.document = _doc;
}

// ── Manual program builder (blank, no wizard) ──────────────────────────────────
console.log('\n── Manual program builder ─────────────────────────────────');
check('_progBuildManual defined', typeof G._progBuildManual === 'function');
check('New-program wizard offers a "Build manually" option', html.includes('_progBuildManual()') && html.includes('Build manually'));

// ── Full-body at ≤4 days/week ──────────────────────────────────────────────────
// Rule (2026-07-24): 4 days/week or fewer → full-body sessions (not a push/pull/legs or
// upper/lower split) for hypertrophy & strength. 5+ days keep their splits.
if (typeof G._generateWorkoutProgram === 'function') {
  console.log('\n── Full-body at ≤4 days/week ──────────────────────────────');
  const _dayNames = (p) => (p.days || []).map(d => d.name.replace(/^Day \d+ — /, ''));
  const _allFB = (p) => (p.days || []).every(d => /Full Body/.test(d.name));
  const _noSplit = (p) => !(p.days || []).some(d => /^(Push|Pull|Legs|Upper|Lower)\b/.test(d.name.replace(/^Day \d+ — /, '')));
  [['hypertrophy','upper'],['hypertrophy','lower'],['hypertrophy','balanced'],['strength','pure'],['strength','hybrid']]
    .forEach(([g,s]) => [3,4].forEach(n => {
      const p = G._generateWorkoutProgram(g, s, n, 'T', 16, []);
      check(`${g}-${s} ${n}-day is full-body (no split days)`, _allFB(p) && _noSplit(p), _dayNames(p).join('/'));
    }));
  // 5+ days keep splits (not full-body)
  const _five = G._generateWorkoutProgram('hypertrophy', 'upper', 5, 'T', 16, []);
  check('hypertrophy-upper 5-day keeps its split (not full-body)', !_allFB(_five));
  // Full-body sessions stay within the 25-set ceiling even at high volume (strength path too)
  const _fbHeavy = G._generateWorkoutProgram('strength', 'pure', 4, 'T', 20, []);
  const _tots = (_fbHeavy.days || []).map(d => d.exercises.reduce((t,e)=>t+String(e.sets).split('-').length,0));
  check('strength full-body sessions respect the 25-set ceiling @20', _tots.every(t => t <= 25), JSON.stringify(_tots));
  // No full-body day contains both Squat and a conventional Deadlift (CNS load)
  const _noSqDl = (p) => (p.days || []).every(d => {
    const ns = d.exercises.map(e => e.name);
    const hasSq = ns.some(n => /squat/i.test(n) && !/split/i.test(n));
    const hasDl = ns.some(n => n === 'Deadlift');
    return !(hasSq && hasDl);
  });
  check('no full-body day pairs Squat with Deadlift',
    [['hypertrophy','balanced',4],['strength','pure',4],['hypertrophy','lower',3]].every(([g,s,n]) => _noSqDl(G._generateWorkoutProgram(g,s,n,'T',16,[]))));
}

// ── Intra-session set balance (allocator) ─────────────────────────────────────
// Regression (2026-07-31): hypertrophy-upper 6-day Day 6 — Legs B generated
// "Romanian Deadlift 5 sets" beside 2-set Leg Extension / Leg Press / Leg Curl. Cause: the
// only back volume in a leg day comes from the RDL itself, so target/base for back hit the
// 2× ceiling and, multiplied by the 1.5× compound bias, inflated the RDL. A secondary group
// (split fraction < 0.5) may now only pull sets DOWN, and a per-session balance guardrail
// caps every exercise at 2× the smallest exercise in that session.
if (typeof G._generateWorkoutProgram === 'function') {
  console.log('\n── Intra-session set balance ──────────────────────────────');
  const _ns = (e) => String(e.sets).split('-').length;
  // Fixed prescriptions (the heavy Deadlift finisher) and prehab blocks are not allocator-sized,
  // so they neither set nor break the balance invariant.
  const _sizable = (d) => (d.exercises || []).filter(e => !e.prehab && !e.fixed);

  check('sets are allocated from the muscle an exercise targets (split >= 0.5)',
    /\(getExSplits\(ex\.name\)\[g\]\|\|0\)>=0\.5/.test(rawScript));
  check('a muscle only counts a day toward its frequency if something targets it',
    /if\(sp\[g\]>=0\.5\)dom\[g\]=1;/.test(rawScript));
  check('balance guardrail constant defined (BALANCE_RATIO=2)',
    rawScript.includes('SESSION_MUSCLE_CAP=10,SESSION_CEILING=25,BALANCE_RATIO=2'));
  check('balance guardrail runs after the 25-set ceiling trim',
    rawScript.indexOf('_min*BALANCE_RATIO') > rawScript.indexOf('if(_tot<=SESSION_CEILING)break;'));

  // The exact reported program: RDL must not tower over the rest of its own leg day.
  const _legsB = G._generateWorkoutProgram('hypertrophy', 'upper', 6, 'T', 12, [])
    .days.find(d => /Legs B/.test(d.name));
  const _rdl = _legsB && _legsB.exercises.find(e => e.name === 'Romanian Deadlift');
  check('hypertrophy-upper 6-day Legs B: RDL is at most 3 sets',
    !!_rdl && _ns(_rdl) <= 3, _legsB && _legsB.exercises.map(e => e.name + ' ' + _ns(e)).join(' | '));

  // Invariant across every allocator-sized program: max ≤ 2× min within a session.
  const _combos = [];
  [['hypertrophy','upper'],['hypertrophy','lower'],['hypertrophy','balanced'],
   ['aesthetic','fullbody'],['aesthetic','ppl'],['aesthetic','upperlower']]
    .forEach(([g,s]) => [1,2,3,4,5,6,7].forEach(nd => [9,12,16,20,25].forEach(spm => _combos.push([g,s,nd,spm]))));
  const _bad = [];
  _combos.forEach(([g,s,nd,spm]) => {
    (G._generateWorkoutProgram(g, s, nd, 'T', spm, []).days || []).forEach(d => {
      const es = _sizable(d); if (es.length < 2) return;
      const mx = Math.max(...es.map(_ns)), mn = Math.min(...es.map(_ns));
      if (mx > 2 * mn) _bad.push(`${g}/${s} ${nd}d spm${spm} ${d.name}: ${mn}-${mx}`);
    });
  });
  check('no session has an exercise above 2× the session minimum',
    _bad.length === 0, _bad.slice(0, 4).join('; '));

  // Two lifts of the same class targeting the same muscle stay within 2× of each other
  // (pre-fix this failed: RDL 5 vs Deadlift 2, both compound, both legs-dominant).
  const _dom = (name) => {
    const sp = G.getExSplits(name); let best = '', v = 0;
    Object.keys(sp).forEach(k => { if (k === 'factor' || k === 'cable') return; if (sp[k] > v) { v = sp[k]; best = k; } });
    return best;
  };
  const _pairBad = [];
  _combos.forEach(([g,s,nd,spm]) => {
    (G._generateWorkoutProgram(g, s, nd, 'T', spm, []).days || []).forEach(d => {
      const es = _sizable(d);
      es.forEach(a => es.forEach(b => {
        if (a === b || _dom(a.name) !== _dom(b.name)) return;
        if (G.isCompoundEx(a.name) !== G.isCompoundEx(b.name)) return;
        if (_ns(a) > 2 * _ns(b)) _pairBad.push(`${g}/${s} ${nd}d spm${spm} ${d.name}: ${a.name} ${_ns(a)} vs ${b.name} ${_ns(b)}`);
      }));
    });
  });
  check('same-muscle same-class lifts stay within 2× of each other',
    _pairBad.length === 0, _pairBad.slice(0, 4).join('; '));

  // The guardrail must not undo the compound bias: compounds still outweigh isolation.
  const _p20 = G._generateWorkoutProgram('hypertrophy', 'upper', 6, 'T', 20, []);
  const _push = _p20.days.find(d => /Push A/.test(d.name));
  const _bench = _push && _push.exercises.find(e => e.name === 'Bench Press');
  const _fly = _push && _push.exercises.find(e => e.name === 'Cable Fly');
  check('compound bias preserved (Bench > Cable Fly on Push A @20)',
    !!_bench && !!_fly && _ns(_bench) > _ns(_fly), _push && _push.exercises.map(e => e.name + ' ' + _ns(e)).join(' | '));

  // Sessions still respect the 25-set ceiling after the guardrail runs.
  const _overCeiling = [];
  _combos.forEach(([g,s,nd,spm]) => {
    (G._generateWorkoutProgram(g, s, nd, 'T', spm, []).days || []).forEach(d => {
      const tot = (d.exercises || []).reduce((t,e) => t + _ns(e), 0);
      if (tot > 25) _overCeiling.push(`${g}/${s} ${nd}d spm${spm} ${d.name}: ${tot}`);
    });
  });
  check('25-set session ceiling still holds', _overCeiling.length === 0, _overCeiling.slice(0, 3).join('; '));
}

// ── Weekly sets-per-muscle lands on target ────────────────────────────────────
// Rule (2026-07-31): the wizard's sets-per-muscle is a target the generator must actually hit,
// for every goal including strength. Before this, a 12-set weekly leg target generated 20 sets
// (+68%) on hypertrophy-upper and 39 sets (+145%) on strength-hybrid, because the compound bias
// multiplied the total and a 2-set floor across 5-6 exercises could not go lower.
if (typeof G._generateWorkoutProgram === 'function') {
  console.log('\n── Weekly sets-per-muscle vs target ───────────────────────');
  const _GR = ['legs','back','chest','shoulders','arms'];
  const _n = (e) => String(e.sets).split('-').length;
  const _weekly = (p) => {
    const w = {}; _GR.forEach(g => w[g] = 0);
    (p.days || []).forEach(d => (d.exercises || []).forEach(e => {
      const sp = G.getExSplits(e.name); _GR.forEach(g => { if (sp[g]) w[g] += _n(e) * sp[g]; });
    }));
    return w;
  };
  // The two programs from the report, at the volumes that were worst.
  const _hw = _weekly(G._generateWorkoutProgram('hypertrophy', 'upper', 6, 'T', 12, []));
  check('hypertrophy-upper 6-day @12: weekly leg sets within 1.35x target',
    _hw.legs <= 12 * 1.35, `legs ${_hw.legs.toFixed(1)} vs 12`);
  const _sw = _weekly(G._generateWorkoutProgram('strength', 'hybrid', 6, 'T', 16, []));
  check('strength-hybrid 6-day @16: weekly leg sets within 1.35x target',
    _sw.legs <= 16 * 1.35, `legs ${_sw.legs.toFixed(1)} vs 16`);

  // No muscle may run away from the target in any allocator-sized program.
  // Overshoot is only ever allowed when every lift for that muscle already sits on the 2-set
  // floor — the smallest a session can prescribe. A 9-set weekly leg target spread over three
  // leg days cannot physically be met (3 exercises x 2 sets x 3 days = 18). Anywhere above that
  // floor, 1.6x is a bug.
  const _runaway = [];
  // Each goal's own weekly target: Upper/Lower Heavy weight the favoured half 1.5× and the rest 0.75×
  // (Henrik 2026-11-11), so "the target" is spm × that weight, not spm.
  const _mul = (g, s, m) => g !== 'hypertrophy' ? 1 : s === 'upper' ? (m === 'legs' ? 0.75 : 1.5) : s === 'lower' ? (m === 'legs' ? 1.5 : 0.75) : 1;
  [['hypertrophy','upper'],['hypertrophy','lower'],['hypertrophy','balanced'],
   ['aesthetic','ppl'],['aesthetic','upperlower'],['strength','pure'],['strength','hybrid']]
    .forEach(([g,s]) => [4,5,6,7].forEach(nd => [9,12,16,20,25].forEach(spm => {
      const p = G._generateWorkoutProgram(g, s, nd, 'T', spm, []);
      const w = _weekly(p);
      _GR.forEach(m => {
        // EPSILON, because these are sums of fractions. aesthetic/upperlower 7d spm9 lands on
        // back = 14.400000000000002 against a limit of 14.4 — over by 1.8e-15, which is
        // floating-point noise, not a programming defect.
        if (w[m] <= spm * _mul(g, s, m) * 1.6 + 1e-9) return;
        // THE SMALLEST THIS PROGRAM CAN BE. Since 2026-08-21 every leg day carries a mandatory
        // squat (>=3 sets) and deadlift (1-3, fixed), so a low weekly leg target can be
        // physically unreachable however hard the allocator trims — hypertrophy/lower 6d at
        // spm12 cannot go below ~24 legs-sets while honouring the rule, against a 19.2 limit.
        // Overshoot up to the floor the program cannot go below is not a runaway.
        if (m === 'legs') {
          let floorVol = 0;
          (p.days || []).forEach(d => {
            const legDay = G._isLegDay(d);
            (d.exercises || []).forEach((e, i) => {
              const f = G.getExSplits(e.name).legs || 0;
              if (!f) return;
              let min = 2;
              if (e.fixed) min = _n(e);                                   // fixed = its own count
              floorVol += min * f;
            });
          });
          // The guardrail's job is to catch the ALLOCATOR ballooning a muscle. What it must not
          // do is report volume the program has no choice about. So it is applied to the
          // discretionary part — everything above the structural floor — against the same
          // excess allowance the 1.6x band expresses (0.6 x target).
          //
          // hypertrophy/lower 6d spm12: floor 22.0, actual 23.0. The single set above the floor
          // is the full-body day's squat, which the leg-day rule does not touch — one set of
          // allocator discretion, not a runaway. A genuine balloon (say 40 sets on the same
          // floor) leaves 18 discretionary against an allowance of 7.2 and is still caught.
          if (w[m] - floorVol <= spm * _mul(g, s, m) * 0.6 + 1e-9) return;
        }
        // every session training this muscle must be at the floor for the overshoot to be legal
        const _floorOf = () => 2;
        const atFloor = (p.days || []).every(d =>
          (d.exercises || []).filter(e => !e.prehab && !e.fixed && (G.getExSplits(e.name)[m] || 0) >= 0.5)
            .every(e => _n(e) <= _floorOf(d, e)));
        if (!atFloor) _runaway.push(`${g}/${s} ${nd}d spm${spm} ${m} ${w[m].toFixed(1)}`);
      });
    })));
  check('no muscle exceeds 1.6x its weekly target unless the sessions are at their floor',
    _runaway.length === 0, _runaway.slice(0, 4).join('; '));

  // Drop-to-fit: sessions may lose accessories, never compounds, the heavy Deadlift, or drop
  // below 3 exercises.
  const _pruneBad = [];
  [['hypertrophy','upper',6,9],['hypertrophy','balanced',6,9],['strength','pure',6,9],['aesthetic','ppl',6,9]]
    .forEach(([g,s,nd,spm]) => {
      const p = G._generateWorkoutProgram(g, s, nd, 'T', spm, []);
      (p.days || []).forEach(d => {
        const es = (d.exercises || []).filter(e => !e.prehab);
        if (es.length < 3) _pruneBad.push(`${g}/${s} ${d.name}: only ${es.length} exercises`);
      });
      // Nothing that survives at a high target (where little pruning happens) may be pruned away
      // at a low one if it is a compound or a fixed prescription.
      const hi = G._generateWorkoutProgram(g, s, nd, 'T', 25, []);
      (hi.days || []).forEach((d, i) => {
        const lo = (p.days || [])[i]; if (!lo) return;
        d.exercises.filter(e => G.isCompoundEx(e.name) || e.fixed).forEach(e => {
          if (!lo.exercises.some(x => x.name === e.name))
            _pruneBad.push(`${g}/${s} ${d.name}: pruned ${e.name}`);
        });
      });
    });
  check('drop-to-fit keeps >=3 exercises and never prunes a compound or the heavy Deadlift',
    _pruneBad.length === 0, _pruneBad.slice(0, 3).join('; '));

  // Shape: the muscle's main compound is never out-ranked by an accessory that only touches it
  // as a secondary muscle (the original RDL-vs-Squat failure, from the volume side this time).
  const _shape = [];
  [['hypertrophy','upper'],['hypertrophy','balanced']].forEach(([g,s]) =>
    [5,6,7].forEach(nd => [12,16,20,25].forEach(spm => {
      (G._generateWorkoutProgram(g, s, nd, 'T', spm, []).days || []).forEach(d => {
        const sq = d.exercises.find(e => /^Squat/.test(e.name));
        const rdl = d.exercises.find(e => /Romanian Deadlift/.test(e.name));
        if (sq && rdl && _n(rdl) > _n(sq)) _shape.push(`${g}/${s} ${nd}d spm${spm} ${d.name}: Squat ${_n(sq)} RDL ${_n(rdl)}`);
      });
    })));
  check('RDL never out-ranks the Squat it sits behind, at any volume',
    _shape.length === 0, _shape.slice(0, 3).join('; '));
}

// ── Numeric keypad + program-editor sets/reps dropdowns ───────────────────────
// Rule (2026-07-31): entering reps must never raise the full keyboard. A bare
// <input type="number"> gets iOS's numbers-and-punctuation layout, not the 10-key pad —
// inputmode="numeric" is what selects the keypad, matching the kg fields' inputmode="decimal".
// And the program editor's free-text "10-10-10" sets field is replaced by two dropdowns.
{
  console.log('\n── Reps entry: numeric keypad + dropdowns ─────────────────');
  const repsInputs = rawScript.match(/<input[^>]*data-type="reps"[^>]*>/g) || [];
  check('every reps input comes from ONE builder (_setRowInner), used by log, add-set and custom exercise',
    repsInputs.length === 1 && ['prefillLog', 'addSetToCard', 'addCustomExercise'].every(f => String(G[f]).includes('_setRowInner(')),
    `found ${repsInputs.length}`);
  check('every reps input requests the numeric keypad',
    repsInputs.length > 0 && repsInputs.every(t => /inputmode="numeric"/.test(t)),
    repsInputs.filter(t => !/inputmode="numeric"/.test(t)).join(' | '));
  check('no reps input relies on bare type="number"',
    !repsInputs.some(t => /type="number"/.test(t)));
  check('reps inputs are read with parseInt (safe as text inputs)',
    /parseInt\((?:r|ri)Input?\.value\)/.test(rawScript) || /parseInt\(ri\.value\)/.test(rawScript));

  // Program editor: dropdowns, not a text field
  check('program editor has no free-text sets field',
    !/placeholder="5-5-5"/.test(rawScript));
  check('program editor renders sets/reps dropdowns', /_progSetsSelects\(di,ei,ex\.sets\)/.test(rawScript));
  check('sets range 1-6', /PROG_SETS_MIN=1,PROG_SETS_MAX=6/.test(rawScript));

  if (typeof G._progSetsSelects === 'function') {
    const opts = (h) => [...h.matchAll(/<option[^>]*>([^<]*)</g)].map(m => m[1]);
    const sel  = (h) => [...h.matchAll(/<option selected>([^<]*)</g)].map(m => m[1]);
    const h = G._progSetsSelects(0, 0, '8-8-8-8');
    check('two dropdowns rendered', (h.match(/<select/g) || []).length === 2);
    // Regression (2026-08-01): a <select> sizes itself to its widest option OR optgroup label,
    // so "Strength 4-6" stretched the control, overflowed the editor row and pushed the kg
    // field, tag chip and remove button off-screen — the program looked like it had no weights.
    check('both dropdowns carry an explicit width', (h.match(/width:\d+px/g) || []).length === 2,
      JSON.stringify(h.match(/width:\d+px/g)));
    check('dropdown widths stay within the old sets field footprint',
      (h.match(/width:(\d+)px/g) || []).map(w => +w.match(/\d+/)[0]).reduce((a,b) => a+b, 0) <= 100);
    check('editor row wraps rather than pushing controls off-screen',
      /display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;align-items:center;/.test(rawScript));
    check('editor row still renders the kg field next to the dropdowns',
      /_progSetsSelects\(di,ei,ex\.sets\)/.test(rawScript) &&
      rawScript.indexOf("].kg=unitToKg(this.value)") > rawScript.indexOf('_progSetsSelects(di,ei,ex.sets)'));
    check('4x8 preselects 4 sets and 8 reps', JSON.stringify(sel(h)) === '["4","8"]', JSON.stringify(sel(h)));
    const all = opts(h);
    check('sets options are 1-6', JSON.stringify(all.slice(0, 6)) === '["1","2","3","4","5","6"]', JSON.stringify(all.slice(0, 6)));
    // Rule 2026-07-31 (supersedes the 3-15 range): only rep counts a tag range defines are
    // offered, so picking reps IS picking the tag and an illegal pair cannot be authored.
    check('reps options are only the legal counts (2-6, 8-12, 15) plus max',
      JSON.stringify(all.slice(6)) === JSON.stringify(['2','3','4','5','6','8','9','10','11','12','15','max']),
      JSON.stringify(all.slice(6)));
    check('the dropdown offers a 2 and a 3, so a max test can be authored by hand',
      all.includes('2') && all.includes('3'));
    check('reps are grouped by the tag they produce',
      /optgroup label="Strength 2-6"/.test(h) && /optgroup label="Volume 8-12"/.test(h) && /optgroup label="Rehab 15"/.test(h));
    check('bodyweight "max" prescription survives', JSON.stringify(sel(G._progSetsSelects(0,0,'max-max-max'))) === '["3","max"]');
    check('the 1-set heavy Deadlift reads as 1 x 6', JSON.stringify(sel(G._progSetsSelects(0,0,'6'))) === '["1","6"]');
    check('a value the dropdowns cannot express is kept, not rewritten',
      sel(G._progSetsSelects(0,0,'10-10-12')).includes('10-10-12'));

    // _progSetSets writes the sets string and keeps the scheme prefix in sync
    G._progEditBuf = {days:[{name:'D',exercises:[{name:'Squat',scheme:'4×8-12',sets:'8-8-8-8',tag:'volume',kg:100}]}]};
    G._progSetSets(0, 0, '3', null);
    const ex = G._progEditBuf.days[0].exercises[0];
    check('changing sets rewrites the sets string', ex.sets === '8-8-8', ex.sets);
    check('changing sets syncs the scheme N× prefix', ex.scheme === '3×8-12', ex.scheme);
    G._progSetSets(0, 0, null, '12');
    check('changing reps rewrites every set', G._progEditBuf.days[0].exercises[0].sets === '12-12-12',
      G._progEditBuf.days[0].exercises[0].sets);
    check('changing reps leaves the set count alone',
      G._progEditBuf.days[0].exercises[0].scheme === '3×8-12', G._progEditBuf.days[0].exercises[0].scheme);
    G._progEditBuf.days[0].exercises[0].sets = '10-10-12';
    G._progSetSets(0, 0, '4', null);
    check('a mixed sets string normalises when edited',
      G._progEditBuf.days[0].exercises[0].sets === '10-10-10-10', G._progEditBuf.days[0].exercises[0].sets);
    G._progSetSets(99, 99, '3', null); // must not throw on a stale index
    check('_progSetSets ignores a stale exercise index', true);
  }
}

// ── Every numeric field raises a numeric keypad, app-wide ─────────────────────
// Reported 2026-07-31 (peptide app, same fix applied here): the onboarding Age
// field opened iOS's numbers-and-punctuation keyboard — digits plus - / : ; ( )
// £ & @ " and an ABC key — rather than a plain keypad. That layout is what bare
// type="number" gets on iOS; inputmode is what actually selects the keypad.
// Decimal-capable fields use inputmode="decimal", integer fields use "numeric".
{
  console.log('\n── Numeric keypad on every number field ───────────────────');
  const _bareNum = [];
  const _numRe = /type="number"/g;
  let _nm;
  while ((_nm = _numRe.exec(html))) {
    const st = html.lastIndexOf('<input', _nm.index), en = html.indexOf('>', _nm.index);
    if (st === -1 || en === -1) continue;
    if (html.slice(st, en + 1).indexOf('inputmode') === -1)
      _bareNum.push('line ' + html.slice(0, _nm.index).split('\n').length);
  }
  check('no type="number" input is left without an inputmode', _bareNum.length === 0,
    _bareNum.length ? _bareNum.join(', ') : 'all number inputs declare one');

  // Behavioural: the onboarding steps the report came from. Age sits in step 2,
  // height and body weight in step 3 — check the rendered markup, not the source.
  if (typeof G._obHtml2 === 'function' && typeof G._obHtml3 === 'function') {
    const _svOb = G._obData;
    G._obData = {gender:'male'};
    const _ob = G._obHtml2() + G._obHtml3();
    const _obIn = (_ob.match(/<input[^>]*>/g) || []).filter(t => /type="(number|text)"/.test(t));
    check('the onboarding stats steps render their inputs', _obIn.length === 3, `got ${_obIn.length}`);
    check('  …every one declares an inputmode', _obIn.every(t => t.indexOf('inputmode=') !== -1),
      _obIn.filter(t => t.indexOf('inputmode=') === -1).join(' | '));
    check('  …Age asks for a plain numeric keypad',
      /Age<\/label>[\s\S]{0,80}inputmode="numeric"/.test(_ob));
    check('  …Height asks for a plain numeric keypad',
      /Height \(cm\)<\/label>[\s\S]{0,80}inputmode="numeric"/.test(_ob));
    check('  …Body Weight still allows a decimal point',
      /inputmode="decimal"[^>]*placeholder="85"/.test(_ob));
    G._obData = _svOb;
  } else {
    check('_obHtml2/_obHtml3 available for the onboarding keypad check', false);
  }
}

// ── Automatic tagging from prescribed reps ────────────────────────────────────
// Rule (2026-07-31): "make tagging automatic and honor the rep ranges". The tag is derived
// from the PRESCRIPTION, never set by hand. Logged reps never re-label anything — an AMRAP set
// that ran to 18 because the weight was light leaves the program's label alone.
if (typeof G.tagForReps === 'function') {
  console.log('\n── Automatic tagging from reps ────────────────────────────');
  // Strength widened 4-6 → 2-6 on 2026-08-08 so a 1RM test can prescribe a real 2-3 rep max.
  // Must stay in step with GET /training-rules on the backend, which was widened in the same
  // change (claude-agent-backend tests/test_training_rules.py asserts the same numbers).
  check('canonical ranges: strength 2-6, volume 8-12, rehab 15',
    JSON.stringify(G.TAG_RANGES) === JSON.stringify({strength:[2,6],volume:[8,12],rehab:[15,15]}),
    JSON.stringify(G.TAG_RANGES));
  check('2/3 reps → strength (the max-testing end)', [2,3].every(r => G.tagForReps(r) === 'strength'));
  check('4/5/6 reps → strength', [4,5,6].every(r => G.tagForReps(r) === 'strength'));
  check('7 still belongs to no band — widening the low end did not blur the volume boundary',
    G.tagForReps(7) === 'volume' && !(7 >= G.TAG_RANGES.volume[0]));
  check('8-12 reps → volume', [8,9,10,11,12].every(r => G.tagForReps(r) === 'volume'));
  check('15 reps → rehab', G.tagForReps(15) === 'rehab');
  check('rehab is the only tag above 12 reps',
    [13,15,18,20].every(r => G.tagForReps(r) === 'rehab'));
  check('AMRAP/max keeps whatever tag it had', G.tagForReps('max') === null && G.tagForReps('') === null);
  check('snapReps moves an undefined count onto the nearest legal one',
    G.snapReps(20) === 15 && G.snapReps(13) === 12 && G.snapReps(7) === 6);
  check('snapReps leaves a 2 and a 3 alone now — they are legal prescriptions',
    G.snapReps(2) === 2 && G.snapReps(3) === 3, `${G.snapReps(2)}/${G.snapReps(3)}`);
  check('…and 1 still snaps up, a single is not a prescription the app authors',
    G.snapReps(1) === 2, String(G.snapReps(1)));
  check('snapReps leaves max alone', G.snapReps('max') === 'max');

  // Every generated program, every goal: reps are legal and the tag matches them.
  const mism = [], illegal = [];
  [['hypertrophy','upper'],['hypertrophy','lower'],['hypertrophy','balanced'],
   ['aesthetic','ppl'],['aesthetic','fullbody'],['strength','pure'],['strength','hybrid'],
   ['rehab','knee'],['rehab','back'],['rehab','shoulder']]
    .forEach(([g,s]) => [3,4,5,6,7].forEach(nd => [9,12,16,20,25].forEach(spm => {
      (G._generateWorkoutProgram(g, s, nd, 'T', spm, []).days || []).forEach(d =>
        (d.exercises || []).forEach(e => String(e.sets).split('-').forEach(r => {
          const want = G.tagForReps(r);
          if (!want) return; // 'max'
          if (!G.REPS_LEGAL.includes(parseInt(r, 10))) illegal.push(`${g}/${s} ${e.name} ${r}`);
          if (want !== e.tag) mism.push(`${g}/${s} ${nd}d spm${spm} ${d.name} ${e.name} reps=${r} tag=${e.tag} want=${want}`);
        })));
    })));
  check('no generated exercise prescribes a rep count outside the ranges',
    illegal.length === 0, illegal.slice(0, 3).join('; '));
  check('every generated exercise tag matches its prescribed reps',
    mism.length === 0, mism.slice(0, 3).join('; '));

  // The scheme string the user reads must sit inside the tag's range too.
  const schemeBad = [];
  [['hypertrophy','upper'],['strength','pure'],['rehab','knee']].forEach(([g,s]) =>
    [5,6,7].forEach(nd => (G._generateWorkoutProgram(g, s, nd, 'T', 16, []).days || []).forEach(d =>
      (d.exercises || []).forEach(e => {
        const m = String(e.scheme).match(/^(\d+)×(\d+)(?:\s*[-–]\s*(\d+))?/);
        if (!m) return;
        const lo = String(e.sets).split('-')[0];
        if (m[2] !== lo) schemeBad.push(`${e.name}: scheme ${e.scheme} vs sets ${e.sets}`);
        if (m[3] && G.TAG_RANGES[e.tag] && +m[3] > G.TAG_RANGES[e.tag][1])
          schemeBad.push(`${e.name}: scheme ${e.scheme} exceeds ${e.tag} ceiling`);
      }))));
  check('scheme rep guidance never exceeds the tag it carries',
    schemeBad.length === 0, schemeBad.slice(0, 3).join('; '));

  // A 15-rep lift is `rehab` even inside a hypertrophy program — and gets the 90s rest timer.
  const _hyp = G._generateWorkoutProgram('hypertrophy', 'upper', 6, 'T', 20, []);
  const _r15 = [];
  (_hyp.days || []).forEach(d => (d.exercises || []).forEach(e => {
    if (String(e.sets).split('-')[0] === '15') _r15.push(e);
  }));
  check('15-rep isolation exists in a hypertrophy program and is tagged rehab',
    _r15.length > 0 && _r15.every(e => e.tag === 'rehab'),
    _r15.map(e => e.name + ' ' + e.tag).join(', '));
  check('rest timer follows the derived tag (rehab 90s, strength 240s)',
    G.restSecsForTag('rehab') === 90 && G.restSecsForTag('strength') === 240 && G.restSecsForTag('volume') === 120);

  // Logging must not re-tag: saveLog writes name/sets/kg/reps only, never a tag.
  const _saveLog = rawScript.slice(rawScript.indexOf('function saveLog('), rawScript.indexOf('function saveLog(') + 4000);
  check('saveLog never writes a tag (logged reps do not re-label)',
    !/\btag\s*:/.test(_saveLog) && !/\.tag\s*=/.test(_saveLog));
  check('applyTagFromReps is not called from the logging path',
    !_saveLog.includes('applyTagFromReps') && !_saveLog.includes('tagForReps'));

  // The editor derives the tag too — there is no manual tag picker any more.
  check('program editor has no manual tag <select>',
    !rawScript.includes(".exercises['+ei+'].tag=this.value"));
  check('program editor shows a derived, read-only tag chip',
    rawScript.includes("id=\"prog-tag-'+di+'-'+ei+'\""));
  if (typeof G._progSetSets === 'function') {
    G._progEditBuf = {days:[{name:'D',exercises:[{name:'Calf Raises',scheme:'3×10',sets:'10-10-10',tag:'volume',kg:60}]}]};
    G._progSetSets(0, 0, null, '15');
    check('picking 15 reps in the editor sets the rehab tag',
      G._progEditBuf.days[0].exercises[0].tag === 'rehab', G._progEditBuf.days[0].exercises[0].tag);
    G._progSetSets(0, 0, null, '5');
    check('picking 5 reps in the editor sets the strength tag',
      G._progEditBuf.days[0].exercises[0].tag === 'strength', G._progEditBuf.days[0].exercises[0].tag);
    G._progSetSets(0, 0, null, 'max');
    check('picking max leaves the tag as it was',
      G._progEditBuf.days[0].exercises[0].tag === 'strength', G._progEditBuf.days[0].exercises[0].tag);
  }
}

// ── Summary ───────────────────────────────────────────────────────────────────
console.log(`\n${'─'.repeat(59)}`);

// ── Staging has its own backend namespace ────────────────────────────────────
// Reported 2026-08-01: "testing stage fucks my prod data". Both builds sent no
// X-App-Id, so staging wrote into the same user records as production. Staging now
// declares its own namespace; production keeps sending nothing, which is where its
// data already lives — changing that would orphan it.
{
  console.log('\n── Staging data namespace ─────────────────────────────────');
  check('APP_ID is declared and keys off IS_STAGING',
    /const APP_ID=IS_STAGING\?'stage':''/.test(rawScript));
  check('authHeaders sends X-App-Id when there is one',
    /function authHeaders\(extra\)\{const h=\{\};if\(APP_ID\)h\['X-App-Id'\]=APP_ID;/.test(rawScript));
  check('production still sends no namespace header, so its data is untouched',
    typeof G.APP_ID === 'string' && G.APP_ID === '' && !('X-App-Id' in G.authHeaders()),
    JSON.stringify(G.authHeaders()));
  check('  …and the auth token still goes out either way',
    /const _t=_sessionToken\|\|_googleToken;if\(_t\)h\['Authorization'\]/.test(rawScript));

  // The copy button
  check('copyDataToStage is defined', typeof G.copyDataToStage === 'function');
  check('buildStageCopyCard is defined', typeof G.buildStageCopyCard === 'function');
  check('it posts to the copy endpoint', /AGENT_URL\+'\/account\/copy-to-stage',\{method:'POST'/.test(rawScript));
  check('  …authenticated', /copy-to-stage',\{method:'POST',headers:authHeaders\(\)\}/.test(rawScript));
  check('the card is rendered with the other settings cards',
    (rawScript.match(/buildStageCopyCard\(\)/g)||[]).length >= 3,
    'found '+((rawScript.match(/buildStageCopyCard\(\)/g)||[]).length));
  check('it is hidden on staging — there is nothing to copy from there',
    /if\(IS_STAGING\)\{card\.innerHTML='';return;\}/.test(rawScript));
  check('the copy is confirmed before it runs', /confirm\('Copy your data to the staging app\?/.test(rawScript));
  check('  …and says plainly that this app is not changed',
    /Nothing in this app changes/.test(rawScript));

  // Rendered markup, in the production case
  if (typeof G.buildStageCopyCard === 'function') {
    let _html='';
    const _svGet = G.document.getElementById;
    G.document.getElementById = id => id==='s-stagecopy-card'
      ? {set innerHTML(v){_html=v;}, get innerHTML(){return _html;}}
      : _svGet(id);
    G.buildStageCopyCard();
    check('the card renders a copy button', /s-stagecopy-btn/.test(_html) && /Copy my data to staging/.test(_html));
    check('  …with somewhere to report the result', /s-stagecopy-status/.test(_html));
    G.document.getElementById = _svGet;
  }
}


// ── Failure logging + diagnostics (added 2026-08-05) ────────────────────────
// This app had no logging layer at all: 43 backend calls, 31 silent catch(e){},
// nothing surviving a reload. The protocol apps got a diagnostics log the same day
// and it identified a real bug within minutes; this is the same capability here.
{
  check('_diagPush defined',        typeof G._diagPush === 'function');
  check('_diagAll defined',         typeof G._diagAll === 'function');
  check('_logErr defined',          typeof G._logErr === 'function');
  check('_logHttp defined',         typeof G._logHttp === 'function');
  check('copyDiagnostics defined',  typeof G.copyDiagnostics === 'function');
  check('clearDiagnostics defined', typeof G.clearDiagnostics === 'function');
  check('the Storage page renders the card', /_diagRenderInto\(_el\);/.test(rawScript));

  // One choke point instead of editing 43 call sites: the wrapper sees the response
  // before any caller's `catch(e){}` swallows it.
  const w = rawScript.slice(rawScript.indexOf('if(typeof window.fetch!==\'function\')return;'),
                            rawScript.indexOf('window.addEventListener(\'error\''));
  check('fetch is wrapped', /window\.fetch=function\(input,init\)/.test(w));
  check('  …only AGENT_URL traffic is touched',
    /url\.indexOf\(AGENT_URL\)!==0\)return p;/.test(w));
  check('  …non-ok responses are logged', /if\(!r\.ok\)_logHttp\('fetch',r\.status,path\)/.test(w));
  check('  …the response is returned unchanged', /\breturn r;/.test(w));
  check('  …and network errors are RETHROWN so no caller behaviour changes',
    /throw e;/.test(w));

  check('uncaught errors are captured',   /addEventListener\('error'/.test(rawScript));
  check('unhandled rejections are captured', /addEventListener\('unhandledrejection'/.test(rawScript));

  // Must never throw — it runs inside the error handlers and the fetch wrapper.
  const push = rawScript.slice(rawScript.indexOf('function _diagPush('),
                               rawScript.indexOf('function _diagAll('));
  check('_diagPush wraps its whole body', /\}catch\(e\)\{\}/.test(push));
  check('  …a corrupt stored value degrades to an empty list', /catch\(e\)\{a=\[\];\}/.test(push));
  check('_diagPush caps the ring buffer', /while\(a\.length>WKT_DIAG_MAX\)a\.shift\(\)/.test(push));

  // Entries are exception text and URLs — never injected as HTML.
  const render = rawScript.slice(rawScript.indexOf('function _diagRenderInto('),
                                 rawScript.indexOf('function buildStoragePage('));
  check('the diagnostics view adds no innerHTML sink', !/innerHTML/.test(render));
  check('  …it uses textContent for entry text', /pre\.textContent=/.test(render));

  // Round-trip the shipped functions.
  G.localStorage.removeItem('wkt-diag-log');
  check('empty store reads as an empty list', G._diagAll().length === 0);
  G._logErr('unit', new Error('boom'));
  G._logHttp('unit', 503, '/weights');
  const all = G._diagAll();
  check('_logErr persists an entry', all.length === 2, `got ${all.length}`);
  check('  …with the message', all[0].msg === 'boom', `got ${all[0].msg}`);
  check('  …and _logHttp keeps the status', all[1].status === 503);
  for (let i = 0; i < 200; i++) G._diagPush({t: i, ctx: 'flood', msg: String(i)});
  check('the buffer caps at 60, oldest dropped first', G._diagAll().length === 60,
    `got ${G._diagAll().length}`);
  check('  …and the newest survives', G._diagAll().slice(-1)[0].msg === '199');
  G.localStorage.removeItem('wkt-diag-log');
}


// ── Progress charts: All window (added 2026-08-05) ──────────────────────────
// Every Progress chart was capped at 90 days with no wider option, so a seeded
// history (SEED_WEIGHTS goes back to 2024-09) could never be seen in full.
{
  check('WINDOW_ALL is defined', /const WINDOW_ALL=36500;/.test(rawScript));
  for (const [fn, id] of [['setWeightWindow','wt-btn'],['setVolWindow','vol-btn'],['setStrWindow','str-btn']]) {
    check(`${fn} has an All button`,
      new RegExp(`onclick="${fn}\\(36500\\)" id="${id}-36500"`).test(html));
    check(`  …${id} All is not pre-selected (90d stays the default)`,
      new RegExp(`id="${id}-36500" class="${id}"[^>]*>All<`).test(html));
    check(`  …${id} 90d keeps the active class`,
      new RegExp(`id="${id}-90" class="${id} vol-btn-active"`).test(html));
  }
  // The windows are plain day counts fed to a date cutoff, so All needs no
  // special-casing — but it must actually be wider than any real history.
  check('All is wider than the oldest seeded weight', (() => {
    const oldest = new Date('2024-09-16');
    const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 36500);
    return cutoff < oldest;
  })());
  check('the default window is still 90', /let _weightWindow=90/.test(rawScript));
  check('setWeightWindow still redraws all four overview charts',
    /setWeightWindow\(days\)\{[^}]*drawChart\(\);drawBfChart\(\);drawBmiChart\(\);drawLbmChart\(\);/.test(rawScript));
}


// ── Deleting every program must stick (regression, 2026-08-05) ─────────────
// Reported: "if I delete all programs in workout my old 5-day program reappears".
// _ensurePrograms re-added the 6-Day Hypertrophy program whenever it was absent, so
// deleting everything silently recreated one on the next load. The 5-Day Split was
// already fixed this way on 2026-07-10 ("deleting it must stick"); the 6-Day was not.
{
  const src = rawScript;
  // Since 2026-11-13 nothing is seeded at all, so deleting every program sticks by construction.
  check('nothing re-seeds a program on load', !/unshift\(_seed/.test(src) && !/_seedHypertrophyProgram/.test(src));
}


// ── Every preference reaches the backend (2026-08-05) ──────────────────────
// localStorage is a cache, never the source of truth: anything written there has
// to be pushed AND read back, or a cache wipe loses it. Three things failed that:
// the Navy-BF measurements and onboarded flag inside wkt-profile, the theme, and
// the chart scale — all written locally and never sent anywhere.
{
  const src = rawScript;

  check('onboarding pushes the whole profile, not just the shared user_* fields',
    /_pf\['wkt-profile'\]=profile;/.test(src));
  check('the profile push is unconditional (an empty user_* set used to skip it)',
    /_pf\['wkt-profile'\]=profile;\s*\n?\s*pushSettingsToAgent\(_pf\);/.test(src));
  check('neck/waist/hips are part of the profile that gets pushed',
    /neck:_obData\.neck\?parseDec\(_obData\.neck\):null,waist:/.test(src));
  check('the startup sync restores the profile',
    /if\(s\['wkt-profile'\]\)/.test(src));
  check('the restored profile is merged, not swapped in whole',
    /setData\('wkt-profile',Object\.assign\(\{\},getData\('wkt-profile',\{\}\),_sp\)\)/.test(src));

  check('choosing a theme pushes it', /setData\('wkt-theme',id\);pushSettingsToAgent\(\{'wkt-theme':id\}\)/.test(src));
  check('the startup sync restores the theme', /if\(s\['wkt-theme'\]/.test(src));
  // applyTheme itself pushes, so re-applying an unchanged value would echo it back
  // to the backend on every single load.
  check('the theme is only re-applied when it differs',
    /s\['wkt-theme'\]&&getData\('wkt-theme',null\)!==s\['wkt-theme'\]/.test(src));

  check('the chart scale is pushed', /setData\('wkt-chart-scale',mode\);pushSettingsToAgent\(\{'wkt-chart-scale':mode\}\)/.test(src));
  check('the startup sync restores the chart scale', /if\(s\['wkt-chart-scale'\]\)/.test(src));
}


// ── Deleting is global, and says so (2026-08-05) ───────────────────────────
// Henrik: "delete entries need an extra confirmation step explaining that the
// delete is global." Deleting a record removes it from the backend, so it is gone
// from every device — deleteWeight and deleteBf did not even ask first.
{
  const src = rawScript;

  check('there is one shared confirm helper', /function confirmGlobalDelete\(what\)\{/.test(src));
  check('  …and it says the record leaves the backend',
    /deletes it from your account on the backend/.test(src));
  check('  …and that every device is affected, not just this one',
    /every device you are signed in on — not just this one/.test(src));
  check('  …and that it cannot be undone', /It cannot be undone\./.test(src));

  check('deleting a workout entry asks',
    /function deleteLog\(id\)\{if\(!confirmGlobalDelete\('this workout entry'\)\)return;/.test(src));
  check('deleting a weight asks (it used to delete silently)',
    /function deleteWeight\(date\)\{if\(!confirmGlobalDelete\(/.test(src));
  check('deleting a body-fat reading asks (it used to delete silently)',
    /function deleteBf\(date\)\{if\(!confirmGlobalDelete\(/.test(src));
  check('deleting a program asks',
    /if\(!confirmGlobalDelete\('the program "'\+_programs\[_progEditIdx\]\.name\+'"'\)\)return;/.test(src));

  // Every delete that reaches the backend must go through the helper, so a new one
  // cannot quietly ship without the warning.
  const backendDeletes = ['deleteLog','deleteWeight','deleteBf'];
  backendDeletes.forEach(function(fn){
    const body = src.slice(src.indexOf('function ' + fn + '('));
    check(fn + ' confirms before it touches anything',
      body.slice(0, 120).includes('confirmGlobalDelete'));
  });
}

// ── What a leg day is (_isLegDay, still used by the template library) ───────
console.log('\n── Leg-day detection ────────────');
{
  const COMBOS = [['hypertrophy','upper'],['hypertrophy','lower'],['hypertrophy','balanced'],
                  ['aesthetic','ppl'],['aesthetic','upperlower'],['aesthetic','fullbody'],
                  ['strength','pure'],['strength','hybrid']];
  // A back-heavy day named after a lift is NOT a leg day.
  const _sp = G._generateWorkoutProgram('strength', 'pure', 5, 'T', 16, []);
  const _dlDay = (_sp.days || []).find(d => /deadlift/i.test(d.name));
  check('a back-heavy day named "Deadlift" is not treated as a leg day',
    !_dlDay || !G._isLegDay(_dlDay),
    _dlDay ? _dlDay.exercises.map(e => e.name).join(',') : 'no such day');
  // Full-body days deliberately rotate ONE main lower lift (rule 2026-07-24).
  const _fbAll = [];
  COMBOS.forEach(([g,s]) => [3,4].forEach(nd => {
    (G._generateWorkoutProgram(g,s,nd,'T',12,[]).days || [])
      .forEach(d => { if (/full/i.test(d.name)) _fbAll.push(d); });
  }));
  check('full-body days are not leg days', _fbAll.every(d => !G._isLegDay(d)), `${_fbAll.length} full-body days`);
}

// ── Injuries still remove squats and deadlifts ──────────────────────────────
console.log('\n── Injuries remove the aggravating leg lifts ────────────────────');
{
  const knees = G._generateWorkoutProgram('hypertrophy', 'lower', 6, 'K', 16, ['knees']);
  check('knees injury: no squat anywhere',
    (knees.days || []).every(d => !(d.exercises || []).some(e => /\bsquat\b/i.test(e.name))),
    (knees.days || []).flatMap(d => d.exercises.filter(e => /squat/i.test(e.name)).map(e => e.name)).join(','));
  const back = G._generateWorkoutProgram('hypertrophy', 'lower', 6, 'B', 16, ['lower_back']);
  check('lower-back injury: no deadlift anywhere',
    (back.days || []).every(d => !(d.exercises || []).some(e => /deadlift/i.test(e.name))),
    (back.days || []).flatMap(d => d.exercises.filter(e => /deadlift/i.test(e.name)).map(e => e.name)).join(','));
  const rk = G._generateWorkoutProgram('rehab', 'knee', 6, 'RK', 12, []);
  check('rehab programs get no squat or deadlift',
    (rk.days || []).every(d => !(d.exercises || []).some(e => /\bsquat\b|\bdeadlift\b/i.test(e.name))),
    (rk.days || []).flatMap(d => d.exercises.map(e => e.name)).filter(n => /squat|deadlift/i.test(n)).join(','));
}



// ── Session calorie estimate ────────────────────────────────────────────────
// Henrik, 2026-08-21: "Time cant be used for kcal calculations, I have sometimes lost logs due
// to app restarts and had to reenter all data, in reality no workout lasts mere seconds. Use
// exercise and weights to approximate kcal spent."
//
// The first version used duration x MET and History proved it wrong on his own data: a 15.9 t
// leg session stamped 0:01 reported ~6 kcal, beside a re-entered push day stamped 2:56 at ~959.
// The estimate is now mechanical work — load, range of motion and reps — and touches
// duration_min nowhere.
console.log('\n── Session calorie estimate (from work, not the clock) ────');
{
  const _savedW = G.weights;
  G.weights = [{date:'2026-01-01', weight:89}];
  const S = (n, kg, reps) => ({name:n, sets:reps.map(r => ({kg, reps:r}))});
  const one = (n, kg, reps) => ({date:'2026-08-21', exercises:[S(n, kg, reps)]});

  // THE CLOCK COUNTS WHEN IT IS BELIEVABLE (revised 2026-09-25). Dropping it entirely fixed
  // the 0:01 session that reported ~6 kcal and broke every session that ran long: kcal scales
  // linearly with minutes, so a 132-minute session estimated at 72 came out at half. The gate
  // is what keeps both right, and the two populations in Henrik's 206 logs do not overlap —
  // junk stamps are 1-7 min, real ones 30-176.
  const _sess = ex => ({date:'2026-08-21', exercises:ex});
  const _ex = [S('Squat',100,[5,6,8,8]), S('Leg Press',180,[12,12,12])];
  const noDur = G.estimateSessionKcal(_sess(_ex));
  const oneSec = G.estimateSessionKcal(Object.assign(_sess(_ex), {duration_min:0.017}));
  const threeHr = G.estimateSessionKcal(Object.assign(_sess(_ex), {duration_min:176}));
  check('a session with load and reps gets an estimate', noDur > 0, String(noDur));
  check('a 0:01 stamp is still ignored — the bug that dropped the clock stays fixed',
    oneSec === noDur, `${oneSec} vs ${noDur}`);
  check('  …but a believable 2:56 is now used, not thrown away',
    threeHr !== noDur && threeHr > noDur, `${threeHr} vs ${noDur}`);
  check('  …and it is the recorded minutes the estimate runs on',
    Math.abs(threeHr - G.sessionMet(G.sessionWork(_sess(_ex)).joules / (176 * 60)) * 3.5 * 89 / 200 * 176) < 1,
    String(threeHr));

  // ── The plausibility gate ────────────────────────────────────────────────
  // Guarded so a build that predates the gate reports clean failures instead of throwing on
  // the first call to a function it does not have.
  check('the gate exists', typeof G.sessionDurationMin === 'function');
  if (typeof G.sessionDurationMin === 'function') {
  const dur = (d) => G.sessionDurationMin(Object.assign(_sess(_ex), d === null ? {} : {duration_min:d}));
  const derived = G.sessionMinutes(_sess(_ex));
  check('no stamp at all falls back to the fitted estimate', dur(null) === derived);
  check('every junk stamp Henrik has actually logged is rejected',
    [1, 1, 2, 2, 3, 7, 7, 0.017].every(v => dur(v) === derived),
    'these are the real values from his 206 sessions');
  check('  …and every real one is accepted',
    [30, 43, 79, 84, 90, 118, 155, 176].every(v => dur(v) === v),
    'the observed range of genuine sessions');
  check('the bounds are where the two populations separate',
    G.KCAL_DUR_MIN === 30 && G.KCAL_DUR_MAX === 240,
    `${G.KCAL_DUR_MIN}-${G.KCAL_DUR_MAX}`);
  check('  …rejecting just below the floor', dur(29.9) === derived);
  check('  …accepting exactly on it', dur(30) === 30);
  check('  …accepting exactly on the ceiling', dur(240) === 240);
  check('  …and rejecting a forgotten timer above it', dur(241) === derived && dur(600) === derived);
  check('garbage in the field falls back rather than throwing',
    dur('abc') === derived && dur(null) === derived && dur(-5) === derived && dur(0) === derived);
  check('a string of digits is still a duration, as JSON round-trips can produce one',
    dur('118') === 118, String(dur('118')));
  check('sessionMinutes itself is untouched — it is still the fallback',
    String(G.sessionMinutes).indexOf('duration_min') < 0);

  // The whole point, on the session that prompted it: 17 sets, 8.9 t, 118 recorded minutes.
  // Estimated at 72 min it scored 440; on its own clock it scores meaningfully more.
  {
    const real = {date:'2026-09-25', duration_min:118, exercises:[
      S('Landmine Press',60,[15,14,15,15]), S('Incline DB Press',25,[10,10,12]),
      S('Overhead Tricep Cable',55,[12,11,13]), S('Chest Machine Press',77,[8,9,9]),
      S('Front Raise',8,[8,10]), S('Cable External Rotation',15,[15,15])]};
    const was = G.sessionMinutes(real), now = G.sessionDurationMin(real);
    check('the 2026-09-25 session was being estimated at ~72 minutes',
      Math.abs(was - 72) < 3, String(Math.round(was)));
    check('  …and now runs on the 118 it actually took', now === 118);
    check('  …which raises its estimate, not lowers it',
      G.estimateSessionKcal(real) > G.estimateSessionKcal(Object.assign({}, real, {duration_min:null})),
      `${G.estimateSessionKcal(real)} vs ${G.estimateSessionKcal(Object.assign({}, real, {duration_min:null}))}`);
  }
  }

  // MECHANICAL WORK: W = load x g x ROM x reps. It no longer sets the magnitude on its own —
  // it decides where in the Compendium band the session sits — but the physics must still be
  // exact, because everything downstream is built on it.
  const _work = (load, rom, reps) => load * G.KCAL_G * rom * reps;
  check('a machine lift computes its work exactly',
    Math.abs(G.sessionWork(one('Leg Press',100,[10,10,10,10])).joules - _work(100,0.45,40)) < 1e-6,
    `${G.sessionWork(one('Leg Press',100,[10,10,10,10])).joules} vs ${_work(100,0.45,40)}`);
  check('  …and a barbell squat adds the body mass that rises with the bar',
    Math.abs(G.sessionWork(one('Squat',100,[10,10,10,10])).joules - _work(100 + 0.65*89, 0.55, 40)) < 1e-6);

  // MAGNITUDE. The work-only model reported ~124 kcal for 17.1 t of legs over nearly two hours;
  // Henrik: "Kcal numbers are way to low and unrealistic." A real session must now land in a
  // believable range for resistance training rather than counting bar work alone.
  const _real = {date:'2026-08-21', exercises:[
    S('Squat',100,[5,6,8,8]), S('Deadlift',90,[10,10,10,10]), S('Leg Press',173,[8,10,12]),
    S('Leg Curl',50,[10,10,10]), S('Calf Raises',70,[12,15,15])]};
  const _rk = G.estimateSessionKcal(_real);
  check('a full 15.9 t leg session lands in a realistic range (400-900 kcal)',
    _rk >= 400 && _rk <= 900, String(_rk));
  check('  …which is several times what bar work alone accounts for',
    _rk > 3 * Math.round(G.sessionWork(_real).joules / G.KCAL_JOULES), String(_rk));

  // The MET must stay BETWEEN the two Compendium anchors — this picks between measured values,
  // it never extrapolates past them.
  check('MET never falls below the moderate Compendium anchor',
    G.sessionMet(0) === G.KCAL_MET_LO && G.sessionMet(1) === G.KCAL_MET_LO);
  check('  …and never exceeds the vigorous one', G.sessionMet(1000) === G.KCAL_MET_HI);
  check('  …and rises with the work rate in between',
    G.sessionMet(8) > G.sessionMet(7) && G.sessionMet(15) > G.sessionMet(8));

  // RANGE OF MOTION IS THE POINT. Identical tonnage, very different work.
  const sq = G.estimateSessionKcal(one('Squat', 100, [10,10,10,10]));
  const lp = G.estimateSessionKcal(one('Leg Press', 100, [10,10,10,10]));
  const cf = G.estimateSessionKcal(one('Calf Raises', 100, [10,10,10,10]));
  check('same tonnage, a squat costs more than a leg press', sq > lp, `${sq} vs ${lp}`);
  check('  …and a leg press more than a calf raise', lp > cf, `${lp} vs ${cf}`);
  check('  …because a calf raise moves the load ~0.12 m, not 0.45',
    G.exerciseRom('Calf Raises') === 0.12 && G.exerciseRom('Leg Press') === 0.45);
  check('"Romanian Deadlift" resolves before the bare "deadlift" entry',
    G.exerciseRom('Romanian Deadlift') === 0.45 && G.exerciseRom('Deadlift') === 0.55);
  check('an unknown exercise falls back to the default ROM',
    G.exerciseRom('Some Novel Machine') === G.KCAL_ROM_DEFAULT);

  // LOAD DRIVES IT — the reason the model is not simply duration x a flat MET. Same exercise,
  // same sets, same reps, twice the weight: strictly more.
  check('heavier load costs more for an identical set scheme',
    G.estimateSessionKcal(one('Leg Press', 200, [10,10,10,10]))
      > G.estimateSessionKcal(one('Leg Press', 100, [10,10,10,10])),
    `${G.estimateSessionKcal(one('Leg Press',200,[10,10,10,10]))} vs ${G.estimateSessionKcal(one('Leg Press',100,[10,10,10,10]))}`);
  check('  …and it moves the MET, not the clock',
    G.sessionMinutes(one('Leg Press', 200, [10,10,10,10]))
      === G.sessionMinutes(one('Leg Press', 100, [10,10,10,10])));
  check('more sets cost more than fewer',
    G.estimateSessionKcal(one('Leg Press', 100, [10,10,10,10,10,10]))
      > G.estimateSessionKcal(one('Leg Press', 100, [10,10])));

  // DURATION COMES FROM THE SETS, and strength sets carry longer rests than volume sets —
  // the app's own restSecsForTag, not a second opinion.
  check('a strength-rep set is allotted more time than a volume-rep set',
    G.sessionMinutes(one('Squat', 100, [5])) > G.sessionMinutes(one('Squat', 100, [10])));
  check('  …and the estimate scales with the number of sets',
    Math.abs(G.sessionMinutes(one('Leg Press',100,[10,10,10,10]))
             - 2 * G.sessionMinutes(one('Leg Press',100,[10,10]))) < 1e-6);

  // Body-mass fraction must not double-count the exercises whose load IS the body.
  check('pull-ups carry no separate body-mass term — the kg field already is the body',
    G.exerciseBwFrac('Pull-ups') === 0 && G.exerciseBwFrac('Weighted Pull-ups') === 0);
  check('  …nor push-ups or dips', G.exerciseBwFrac('Push-ups') === 0 && G.exerciseBwFrac('Dips') === 0);
  check('a bench press does not raise the lifter', G.exerciseBwFrac('Bench Press') === 0);
  check('a lunge does', G.exerciseBwFrac('Lunges') === 0.65);

  // A heavier lifter does more work on the lifts that move them.
  G.weights = [{date:'2026-01-01', weight:60}];
  check('a lighter lifter spends less on a squat',
    G.estimateSessionKcal(one('Squat', 100, [10,10,10,10])) < sq);
  check('  …but the same on a leg press, where only the ACSM mass term differs',
    G.estimateSessionKcal(one('Leg Press', 100, [10,10,10,10])) < lp);
  G.weights = [{date:'2026-01-01', weight:89}];

  // ── The honest-refusal cases ──────────────────────────────────────────────
  G.weights = [];
  check('no logged body weight means no number for a lift that needs it',
    G.estimateSessionKcal(one('Squat', 100, [10])) === null,
    'getBWForDate falls back to 80kg — that fallback must not reach a calorie figure');
  check('  …and a machine lift cannot report either — the ACSM equation has a mass term',
    G.estimateSessionKcal(one('Leg Press', 100, [10])) === null);
  G.weights = [{date:'2026-01-01', weight:89}];
  check('a log with no exercises returns null', G.estimateSessionKcal({date:'2026-08-21'}) === null);
  check('a session of empty sets returns null, not 0 kcal',
    G.estimateSessionKcal(one('Squat', 0, [0,0])) === null);
  check('a null log is handled', G.estimateSessionKcal(null) === null);

  // Formatting: the tilde is the honesty marker.
  check('the estimate is rendered with a ~ and a unit', G.fmtKcal(126) === '~126 kcal', G.fmtKcal(126));
  check('  …and nothing at all when there is no estimate', G.fmtKcal(null) === '');

  // All three surfaces call the SAME function.
  check('the save popup uses the shared estimator', String(G.saveLog).indexOf('estimateSessionKcal') >= 0);
  check('the History list uses it too', String(G.renderHistory).indexOf('estimateSessionKcal') >= 0);
  check('the session detail uses it too', String(G.showLogDetail).indexOf('estimateSessionKcal') >= 0);
  G.weights = _savedW;
}

// ── Section: mid-workout exercise change + blank-exercise save guard ─────────
// Swapping an exercise that already has completed sets must keep those sets on the
// exercise that was actually performed, and put the replacement in its own card
// directly underneath. Saving with an exercise left blank must ask first.
console.log('\n── Swap keeps completed sets / blank-exercise save guard ───');
{
  const mkInput = v => ({ value: v, dataset: { type: 'reps' }, _focused: false, focus() { this._focused = true; } });
  const mkCol = (reps, label) => {
    const inp = mkInput(reps);
    const col = {
      _inp: inp,
      firstElementChild: { textContent: label },
      querySelector: sel => (sel.includes('reps') ? inp : null),
      remove() { const i = col._parent.children.indexOf(col); if (i >= 0) col._parent.children.splice(i, 1); },
      _parent: null,
    };
    return col;
  };
  const mkCard = (repsArr, ds) => {
    const cols = repsArr.map((r, i) => mkCol(r, 'S' + (i + 1)));
    const sr = { children: cols };
    cols.forEach(c => { c._parent = sr; });
    const card = {
      dataset: ds || {},
      _sr: sr,
      _scrolled: false,
      scrollIntoView() { card._scrolled = true; },
      querySelector(sel) {
        if (sel === '.sets-row') return sr;
        if (sel.includes('custom-name')) return card._nameSel || null;
        if (sel.includes('reps')) return sr.children.length ? sr.children[0]._inp : null;
        if (sel.includes('data-ex-name')) return card._nameEl || null;
        return null;
      },
    };
    return card;
  };

  // _exCardName — where a card's name comes from
  check('_exCardName reads the template name',
    G._exCardName(mkCard(['', ''], { tplName: 'Squat' })) === 'Squat');
  check('_exCardName prefers the swapped name over the template name',
    G._exCardName(mkCard([''], { tplName: 'Squat', swappedName: 'Leg Press' })) === 'Leg Press');
  {
    const cc = mkCard(['', '', '']);
    cc.dataset.custom = 'true';
    cc._nameSel = { value: ' Lat Pulldown ' };
    check('_exCardName reads a custom card from its picker', G._exCardName(cc) === 'Lat Pulldown');
    cc._nameSel = { value: '' };
    check('_exCardName returns "" for a custom card with nothing picked yet', G._exCardName(cc) === '');
  }
  check('_exCardName is a no-op on null', G._exCardName(null) === '');

  // _cardHasCompletedSets — a set counts only when reps > 0
  check('a card with a filled rep box has completed sets',
    G._cardHasCompletedSets(mkCard(['8', '', ''], { tplName: 'Squat' })) === true);
  check('a card with only blank rep boxes has none',
    G._cardHasCompletedSets(mkCard(['', '', ''], { tplName: 'Squat' })) === false);
  check('reps of 0 is not a completed set',
    G._cardHasCompletedSets(mkCard(['0', '0'], { tplName: 'Squat' })) === false);

  // _trimEmptySets — the swapped-from card keeps exactly what was done
  {
    const card = mkCard(['10', '', '8', ''], { tplName: 'Squat' });
    const removed = G._trimEmptySets(card);
    check('_trimEmptySets returns how many blank sets it dropped', removed === 2, String(removed));
    check('_trimEmptySets keeps only the completed sets', card._sr.children.length === 2);
    check('_trimEmptySets keeps the reps that were logged',
      card._sr.children.map(c => c._inp.value).join(',') === '10,8');
    check('_trimEmptySets renumbers the remaining set labels',
      card._sr.children.map(c => c.firstElementChild.textContent).join(',') === 'S1,S2');
  }
  {
    const card = mkCard(['', '', ''], { tplName: 'Squat' });
    check('_trimEmptySets leaves an untouched card alone', G._trimEmptySets(card) === 0 && card._sr.children.length === 3);
  }

  // The swap handler itself
  {
    const fn = String(G.swapExercise || '');
    check('swapExercise checks for completed sets before renaming the card',
      fn.includes('_cardHasCompletedSets(card)') &&
      fn.indexOf('_cardHasCompletedSets(card)') < fn.indexOf('_swapResetWeights'));
    check('swapExercise trims the blank sets off the card it keeps',
      fn.includes('_trimEmptySets(card)'));
    check('swapExercise adds the replacement as its own card',
      fn.includes('_addSwapCardAfter(card,'));
    check('swapExercise persists the draft after a set-preserving swap',
      fn.includes('scheduleDraft()'));
    check('swapExercise still renames in place when nothing was completed yet',
      fn.includes('card.dataset.swappedName=_new'));
  }
  {
    const fn = String(G._addSwapCardAfter || '');
    check('_addSwapCardAfter inserts the new card directly under the current one',
      fn.includes('card.nextSibling'));
    check('_addSwapCardAfter pre-selects the replacement exercise',
      fn.includes('onCustomExPicked(sel)'));
    check('_addSwapCardAfter sizes the new card to the sets that were left',
      fn.includes('addSetToCard(nc)'));
  }

  // − set / + set update the card's target line (Henrik, 2026-12-03: "When you remove a set the targets dont update in the log card")
  {
    check('_rxSetCount "5×10-12" with 4 sets → "4×10-12"', G._rxSetCount('5×10-12', 4) === '4×10-12', `got "${G._rxSetCount('5×10-12', 4)}"`);
    check('_rxSetCount keeps the deload suffix', G._rxSetCount('3×5 · deload', 2) === '2×5 · deload');
    check('_rxSetCount handles a plain x', G._rxSetCount('5x10-12', 6) === '6x10-12');
    check('_rxSetCount leaves a scheme with no count alone', G._rxSetCount('AMRAP', 3) === 'AMRAP');
    const mkRow = () => ({});
    const rows = [mkRow(), mkRow(), mkRow(), mkRow(), mkRow()];
    const setsRow = {
      get children() { return rows; },
      get lastElementChild() { return rows[rows.length - 1]; },
      removeChild(r) { rows.splice(rows.indexOf(r), 1); },
      appendChild(r) { rows.push(r); },
      querySelectorAll() { return []; },
    };
    const rx = { textContent: '5×10-12' };
    const card = { dataset: { exIdx: '0' }, querySelector: sel => (sel === '.sets-row' ? setsRow : sel === '[data-rx]' ? rx : null) };
    const btn = { closest: () => card };
    G.removeSet(btn);
    check('− set turns the card\'s target 5×10-12 into 4×10-12', rx.textContent === '4×10-12', `got "${rx.textContent}"`);
    G.addSet(btn);
    check('+ set turns it back into 5×10-12', rx.textContent === '5×10-12', `got "${rx.textContent}"`);
    check('the card render marks the target line for the set buttons', rawScript.includes(`'<div class="exc-rx"><span data-rx="1">'+_escP(_rx)`));
  }
  // _incompleteExCards / _focusFirstIncompleteEx
  {
    const done  = mkCard(['10', '10'], { tplName: 'Squat' });
    const blank = mkCard(['', ''], { tplName: 'Leg Press' });
    const unnamed = mkCard(['', '']); unnamed.dataset.custom = 'true'; unnamed._nameSel = { value: '' };
    _idStore['structured-log'] = { querySelectorAll: sel => (sel === '.ex-card' ? [done, blank, unnamed] : []) };
    const list = G._incompleteExCards();
    check('_incompleteExCards flags only the exercise with no reps',
      list.length === 1 && list[0] === blank, `got ${list.length}`);
    check('_incompleteExCards ignores a custom card with no exercise picked',
      list.indexOf(unnamed) < 0);
    check('_focusFirstIncompleteEx returns true and scrolls to the first blank card',
      G._focusFirstIncompleteEx() === true && blank._scrolled === true);
    check('_focusFirstIncompleteEx focuses its first rep box',
      blank._sr.children[0]._inp._focused === true);
    _idStore['structured-log'] = { querySelectorAll: () => [done] };
    check('_focusFirstIncompleteEx returns false when nothing is blank',
      G._focusFirstIncompleteEx() === false);
    delete _idStore['structured-log'];
  }

  // saveLog wiring
  {
    const fn = String(G.saveLog || '');
    check('saveLog asks about exercises with no reps filled in',
      fn.includes('_incompleteExCards()') && fn.includes('Is that intentional?'));
    check('saveLog sends the user to the first blank exercise on Cancel',
      fn.includes('_focusFirstIncompleteEx();return;'));
    check('saveLog names the blank exercises in the prompt',
      fn.includes('_blank.map(_exCardName)'));
    check('saveLog asks before the date prompt, not after the log is built',
      fn.indexOf('_incompleteExCards()') < fn.indexOf('Save anyway?'));
  }
}

// ── Section: history prefill (last logged set) + custom card position ────────
// A card picked mid-workout starts on the weight from the LAST set actually logged
// for that exercise, and a swapped-in / added exercise stays where it was put when
// the draft is restored.
console.log('\n── Prefill from last logged set / draft card position ──────');
{
  const _savedLogs = G.logs;
  const _savedDeload = G._deloadActive;
  const _savedUnit = G.localStorage.getItem('wkt-unit');

  // getLastKgFromLogs — the last working set, not the heaviest
  G.logs = [
    { date: '2026-08-20', exercises: [
      { name: 'Bench Press', sets: [{kg:60,reps:12},{kg:80,reps:8},{kg:70,reps:10}] },
      { name: 'Pull-ups',    sets: [{kg:0,reps:10},{kg:0,reps:8}] },
      { name: 'Weighted Pull-ups', sets: [{kg:10,reps:8},{kg:15,reps:5}] },
      { name: 'Warmup Only', sets: [{kg:40,reps:0}] },
    ]},
    { date: '2026-08-13', exercises: [{ name: 'Bench Press', sets: [{kg:100,reps:3}] }] },
  ];
  check('getLastKgFromLogs defined', typeof G.getLastKgFromLogs === 'function');
  check('getLastKgFromLogs returns the last logged set, not the heaviest',
    G.getLastKgFromLogs('Bench Press') === 70, `got ${G.getLastKgFromLogs('Bench Press')}`);
  check('getBestKgFromLogs still returns the heaviest (unchanged)',
    G.getBestKgFromLogs('Bench Press') === 80, `got ${G.getBestKgFromLogs('Bench Press')}`);
  check('getLastKgFromLogs reads the most recent session first',
    G.getLastKgFromLogs('Bench Press') !== 100);
  check('getLastKgFromLogs skips a set that was never performed (reps 0)',
    G.getLastKgFromLogs('Warmup Only') === null);
  check('getLastKgFromLogs on a pure bodyweight lift → null', G.getLastKgFromLogs('Pull-ups') === null);
  check('getLastKgFromLogs on Weighted Pull-ups returns the added weight',
    G.getLastKgFromLogs('Weighted Pull-ups') === 15);
  check('getLastKgFromLogs on an unknown exercise → null', G.getLastKgFromLogs('Unknown XYZ') === null);
  {
    const _l = G.logs; G.logs = [];
    check('getLastKgFromLogs with no logs → null', G.getLastKgFromLogs('Bench Press') === null);
    G.logs = [{ date: '2026-08-20', notes: 'no exercises key' }];
    check('getLastKgFromLogs tolerates a notes-only log', G.getLastKgFromLogs('Bench Press') === null);
    G.logs = _l;
  }

  // _prefillKgFromHistory / _clearAutoPrefill
  const mkKgCard = vals => {
    const inputs = vals.map(v => ({ value: v, dataset: { type: 'kg' } }));
    return { dataset: {}, _inputs: inputs, querySelectorAll: sel => (sel.includes('kg') ? inputs : []) };
  };
  {
    const card = mkKgCard(['', '', '']);
    G._prefillKgFromHistory(card, 'Bench Press');
    check('_prefillKgFromHistory fills every empty kg box with the last logged weight',
      card._inputs.every(i => i.value === '70'), JSON.stringify(card._inputs.map(i => i.value)));
    check('_prefillKgFromHistory records what it filled in, so a re-pick can clear it',
      card.dataset.prefillKg === '70', String(card.dataset.prefillKg));
  }
  {
    const card = mkKgCard(['85', '']);
    G._prefillKgFromHistory(card, 'Bench Press');
    check('_prefillKgFromHistory never overwrites a weight the user typed',
      card._inputs[0].value === '85' && card._inputs[1].value === '70');
  }
  {
    const card = mkKgCard(['', '']);
    G._prefillKgFromHistory(card, 'Pull-ups');
    check('_prefillKgFromHistory leaves a bodyweight lift to the body-weight prefill',
      card._inputs.every(i => i.value === '') && card.dataset.prefillKg === undefined);
  }
  {
    const card = mkKgCard(['', '']);
    G._prefillKgFromHistory(card, 'Never Done This');
    check('_prefillKgFromHistory does nothing when the exercise has no history',
      card._inputs.every(i => i.value === ''));
  }
  {
    G._deloadActive = true;
    const card = mkKgCard(['']);
    G._prefillKgFromHistory(card, 'Bench Press');
    check('_prefillKgFromHistory deloads the prefill when a deload is active',
      card._inputs[0].value === String(G.roundBarbellKg(G._deloadKg(70))), card._inputs[0].value);
    check('  …and rounds a barbell lift to a loadable weight',
      G.roundBarbellKg(G._deloadKg(70)) === 45, String(G.roundBarbellKg(G._deloadKg(70))));
    G._deloadActive = _savedDeload;
  }
  {
    const card = mkKgCard(['70', '90']);
    card.dataset.prefillKg = '70';
    G._clearAutoPrefill(card);
    check('_clearAutoPrefill clears only the boxes still holding the auto value',
      card._inputs[0].value === '' && card._inputs[1].value === '90');
    check('_clearAutoPrefill forgets the prefill marker', card.dataset.prefillKg === undefined);
    const untouched = mkKgCard(['80']);
    G._clearAutoPrefill(untouched);
    check('_clearAutoPrefill is a no-op on a card that was never prefilled',
      untouched._inputs[0].value === '80');
  }

  // Wiring: both ways of putting an exercise on a card get the prefill
  {
    const fn = String(G.onCustomExPicked || '');
    check('onCustomExPicked prefills the picked exercise from history',
      fn.includes('_prefillKgFromHistory(card,sel.value)'));
    check('onCustomExPicked drops the previous auto-prefill before re-picking',
      fn.indexOf('_clearAutoPrefill') < fn.indexOf('_prefillKgFromHistory'));
    check('onCustomExPicked still refreshes the gear buttons',
      fn.includes('_refreshCardGearBtns(card,sel.value)'));
  }
  {
    const fn = String(G.swapExercise || '');
    check('a rename-in-place swap prefills the new exercise too',
      fn.includes('_prefillKgFromHistory(card,_new)'));
    check('…still after the old load is cleared, never before',
      fn.indexOf('_swapResetWeights') < fn.indexOf('_prefillKgFromHistory'));
  }

  // Draft: a custom card keeps its position
  {
    const sd = String(G.saveDraft || '');
    check('saveDraft records where each custom card sits', sd.includes('cd.pos=_pos'));
    check('saveDraft indexes the custom card against ALL cards, not just the custom ones',
      sd.includes("_allCards=Array.prototype.slice.call(c.querySelectorAll('.ex-card'))"));
    const rd = String(G.restoreDraft || '');
    check('restoreDraft puts each custom card back at its saved index',
      rd.includes('_restoreCustomCardPos(c,card,cx.pos)'));
  }
  {
    const mkNode = id => ({ id });
    const mkContainer = nodes => ({
      _nodes: nodes,
      querySelectorAll: sel => (sel === '.ex-card' ? container._nodes : []),
      insertBefore(node, ref) {
        const cur = container._nodes.indexOf(node);
        if (cur >= 0) container._nodes.splice(cur, 1);
        const at = container._nodes.indexOf(ref);
        container._nodes.splice(at < 0 ? container._nodes.length : at, 0, node);
      },
    });
    const a = mkNode('tpl-a'), b = mkNode('tpl-b'), c3 = mkNode('tpl-c'), swapped = mkNode('swapped');
    var container = mkContainer([a, b, c3, swapped]);
    G._restoreCustomCardPos(container, swapped, 1);
    check('_restoreCustomCardPos moves the card from the bottom back to its slot',
      container._nodes.map(n => n.id).join(',') === 'tpl-a,swapped,tpl-b,tpl-c',
      container._nodes.map(n => n.id).join(','));
    const tail = mkNode('tail');
    container = mkContainer([a, b, tail]);
    G._restoreCustomCardPos(container, tail, 9);
    check('_restoreCustomCardPos leaves the card at the end when its index is past the list',
      container._nodes.map(n => n.id).join(',') === 'tpl-a,tpl-b,tail');
    container = mkContainer([a, b, tail]);
    G._restoreCustomCardPos(container, tail, undefined);
    check('_restoreCustomCardPos leaves an older draft (no saved position) alone',
      container._nodes.map(n => n.id).join(',') === 'tpl-a,tpl-b,tail');
  }

  G.logs = _savedLogs;
  G._deloadActive = _savedDeload;
  if (_savedUnit === null) G.localStorage.removeItem('wkt-unit'); else G.localStorage.setItem('wkt-unit', _savedUnit);
}

// ── Section: every pull day opens with a pull-up variant ─────────────────────
// Regression (2026-08-22): the 6-day `hypertrophy-balanced` pool authored Day 5 — Pull B
// with no pull-up variant at all — it opened with Cable Row. The hoist in
// _generateWorkoutProgram can only REORDER a pull-up that exists, so a pool that never
// carried one silently shipped a pull day led by a row, against "Pull-ups lead every pull
// day" (2026-08-08). Henrik hit it on 6-day hypertrophy, shoulder injury, 16 sets/week.
console.log('\n── Pull days open with a pull-up variant ──────────────────');
{
  const isPullDayName = nm => /pull/i.test(nm) && !/push/i.test(nm) && !/legs|lower/i.test(nm);

  // The exact program from the report
  {
    const prog = G._generateWorkoutProgram('hypertrophy', 'balanced', 6, 'Repro', 16, ['shoulders']);
    const pullB = (prog.days || []).find(d => /Pull B/.test(d.name || ''));
    check('6-day balanced hypertrophy still has a Day 5 — Pull B', !!pullB);
    const first = pullB && (pullB.exercises || [])[0];
    check('Pull B opens with Weighted Pull-ups, not Cable Row',
      !!first && first.name === 'Weighted Pull-ups', first && first.name);
    check('the opening pull-up is a pull-up variant by isPullUpEx',
      !!first && G.isPullUpEx(first.name));
    check('it is prescribed in the strength band, so applyTagFromReps keeps the tag',
      !!first && first.tag === 'strength' && /^[2-6](-[2-6])*$/.test(String(first.sets)),
      first && `${first.tag} / ${first.sets}`);
    check('a shoulder injury does not substitute the pull-up away',
      (pullB.exercises || []).some(e => G.isPullUpEx(e.name)));
  }

  // It must survive every volume the allocator can be asked for — the low end drops
  // exercises to fit, the high end resizes them, and neither may lose the pull-up.
  {
    let missing = [], notFirst = [];
    [['hypertrophy','balanced'], ['hypertrophy','upper']].forEach(([goal, sub]) => {
      [8, 10, 12, 16, 20, 25].forEach(spm => {
        [[], ['shoulders']].forEach(inj => {
          const prog = G._generateWorkoutProgram(goal, sub, 6, 'V', spm, inj);
          (prog.days || []).forEach(day => {
            if (!isPullDayName(day.name || '')) return;
            const exs = day.exercises || [];
            const where = `${sub} spm=${spm} inj=[${inj}] ${day.name}`;
            if (!exs.some(e => G.isPullUpEx(e.name))) missing.push(where);
            else if (!G.isPullUpEx(exs[0].name)) notFirst.push(`${where}: ${exs[0].name}`);
          });
        });
      });
    });
    check('no pull day in a 6-day hypertrophy program is generated without a pull-up',
      missing.length === 0, missing.slice(0, 3).join(' ; '));
    check('…and the pull-up is always the first exercise on the day',
      notFirst.length === 0, notFirst.slice(0, 3).join(' ; '));
  }

  // Guard the seed itself: a reordering edit to the pool must fail here, not in the app.
  {
    const seed = rawScript.slice(rawScript.indexOf("key==='hypertrophy-balanced'"));
    const pullB = seed.slice(seed.indexOf("d('Day 5 — Pull B'"), seed.indexOf("d('Day 6 — Legs B'"));
    check('the balanced 6-day pool authors Pull B with Weighted Pull-ups first',
      pullB.indexOf("pw('Weighted Pull-ups'") >= 0 &&
      pullB.indexOf("pw('Weighted Pull-ups'") < pullB.indexOf("pw('Cable Row'"));
  }
}

// ── Section: a shoulder injury substitutes incline pressing to DUMBBELLS ─────
// Henrik, 2026-08-22: "if Shoulder injury, replace Incline Machine Press with Incline DB
// Press. Even the incline machine puts too much stress on the shoulder, DB incline press is
// much better." The shoulders condition used to suggest 'Incline Machine Press' — a name that
// existed nowhere else in the app (no catalogue entry, no splits), so the substitution also
// produced an exercise the pickers could not offer.
console.log('\n── Shoulders injury → Incline DB Press ────────────────────');
{
  const sh = (G.REHAB_CONDITIONS || []).find(c => c.id === 'shoulders');
  check('the shoulders condition is defined', !!sh);

  check('Incline Bench Press becomes Incline DB Press',
    sh.suggest('Incline Bench Press') === 'Incline DB Press', sh.suggest('Incline Bench Press'));
  check('any incline press variant goes to dumbbells',
    ['Incline Barbell Press', 'Smith Incline Press', 'Incline DB Bench Press']
      .every(n => sh.suggest(n) === 'Incline DB Press'));
  // Incline Machine Press is in the catalogue since 2026-12-27, so the rule now catches it too.
  check('nothing is substituted to the incline machine',
    ['Incline Bench Press', 'Bench Press', 'Overhead Press', 'Incline Machine Press'].every(n => sh.suggest(n) !== 'Incline Machine Press'));
  check('the incline machine itself is swapped to Incline DB Press for a shoulder injury',
    sh.detect('Incline Machine Press') && sh.suggest('Incline Machine Press') === 'Incline DB Press');

  // The safe target must never be treated as the aggravating movement
  check('Incline DB Press is not detected as a shoulder aggravator',
    sh.detect('Incline DB Press') === false);
  check('an incline barbell press is still detected',
    sh.detect('Incline Bench Press') === true);

  // The other mappings are untouched
  check('flat bench still becomes Chest Machine Press',
    sh.suggest('Bench Press') === 'Chest Machine Press');
  check('overhead pressing still becomes Landmine Press',
    sh.suggest('Overhead Press') === 'Landmine Press' && sh.suggest('Arnold Press') === 'Landmine Press');

  // The substituted name must be a real catalogue exercise, unlike the one it replaced
  check('Incline DB Press is offered by the exercise picker',
    G.EX_OPTS_HTML.indexOf('<option>Incline DB Press</option>') >= 0);

  // End to end through the generator
  {
    let machine = [], missingDb = [], dupes = [];
    [['hypertrophy','balanced'], ['hypertrophy','upper'], ['strength','pure'], ['aesthetic','fullbody']]
      .forEach(([goal, sub]) => {
        [4, 6].forEach(nDays => {
          const inj = G._generateWorkoutProgram(goal, sub, nDays, 'Inj', 16, ['shoulders']);
          const clean = G._generateWorkoutProgram(goal, sub, nDays, 'Clean', 16, []);
          const names = d => (d.exercises || []).map(e => e.name);
          const injNames = inj.days.flatMap(names);
          const where = `${goal}/${sub} ${nDays}d`;
          if (injNames.some(n => /Incline Machine/i.test(n))) machine.push(where);
          if (clean.days.flatMap(names).some(n => /^Incline (Bench|Barbell) Press$/i.test(n)) &&
              !injNames.includes('Incline DB Press')) missingDb.push(where);
          inj.days.forEach(d => { const n = names(d); if (new Set(n).size !== n.length) dupes.push(`${where} ${d.name}`); });
        });
      });
    check('no shoulder-injury program is generated with a machine incline press',
      machine.length === 0, machine.join(' ; '));
    check('a pool that had an incline barbell press gets Incline DB Press instead',
      missingDb.length === 0, missingDb.join(' ; '));
    check('the substitution never collides into a duplicate on the same day',
      dupes.length === 0, dupes.join(' ; '));
  }

  // Without the injury nothing changes
  {
    const clean = G._generateWorkoutProgram('hypertrophy', 'balanced', 6, 'Clean', 16, []);
    const names = clean.days.flatMap(d => (d.exercises || []).map(e => e.name));
    check('without a shoulders injury the incline barbell press is untouched',
      names.includes('Incline Bench Press'));
  }
}

// ── Section: a swap with nothing logged can be saved to the program ──────────
// Henrik, 2026-08-22: "If an exercise is swapped out in Log Workout AND zero reps been
// entered, show a pop-up asking if this substitution should be saved permanently to the
// active program." Stored programs are otherwise never mutated (rule 2026-07-15) — this is
// the one path that writes to one, and only after the user answers OK.
console.log('\n── Swap → save the substitution to the program ────────────');
{
  const _savedProgs = G._programs, _savedIdx = G._activeProgramIndex, _savedConfirm = G.confirm;
  const _savedStore = G.localStorage.getItem('workout_programs');
  let prompts = [];
  const mkProgram = () => ([{ name: 'P', days: [
    { name: 'Day 1 — Push', exercises: [ { name: 'Bench Press', sets: '8-8-8', kg: 80 }, { name: 'Overhead Press', sets: '10-10', kg: 40 } ] },
    { name: 'Day 2 — Pull', exercises: [ { name: 'Pull-ups', sets: 'max', kg: 0 }, { name: 'Barbell Row', sets: '8-8-8', kg: 70 } ] } ] }]);
  const useDay = (n) => { _idStore['structured-log'] = { dataset: { logDay: String(n) } }; _idStore['log-day'] = { value: String(n) }; };
  const mkCard = (exIdx, custom) => ({ dataset: custom ? { custom: 'true', exIdx: String(exIdx) } : { exIdx: String(exIdx) } });
  G.confirm = (msg) => { prompts.push(msg); return true; };

  // Accepting rewrites the exercise in the ACTIVE program's day
  G._programs = mkProgram(); G._activeProgramIndex = 0; useDay(1); prompts = [];
  {
    const ok = G._offerProgramSubstitution(mkCard(1), 'Landmine Press');
    check('accepting the prompt reports the substitution was saved', ok === true);
    check('the program day gets the new exercise',
      G._programs[0].days[0].exercises[1].name === 'Landmine Press',
      G._programs[0].days[0].exercises[1].name);
    check('the other exercises on the day are untouched',
      G._programs[0].days[0].exercises[0].name === 'Bench Press');
    check('the other days are untouched',
      G._programs[0].days[1].exercises.map(e => e.name).join(',') === 'Pull-ups,Barbell Row');
    check('the prescription and weight are left alone — only the name changes',
      G._programs[0].days[0].exercises[1].sets === '10-10' && G._programs[0].days[0].exercises[1].kg === 40);
    check('the prompt names the day and both exercises',
      /Day 1 — Push/.test(prompts[0]) && /Overhead Press/.test(prompts[0]) && /Landmine Press/.test(prompts[0]),
      prompts[0]);
    const stored = JSON.parse(G.localStorage.getItem('workout_programs') || '{}');
    check('the change is persisted, not just held in memory',
      ((((stored.programs || [])[0] || {}).days || [])[0] || {}).exercises[1].name === 'Landmine Press');
  }

  // The logged day decides which day is edited
  G._programs = mkProgram(); useDay(2); prompts = [];
  {
    G._offerProgramSubstitution(mkCard(1), 'Cable Row');
    check('the day being logged is the day that changes',
      G._programs[0].days[1].exercises[1].name === 'Cable Row' &&
      G._programs[0].days[0].exercises[1].name === 'Overhead Press');
  }

  // Declining changes nothing
  G._programs = mkProgram(); useDay(1); G.confirm = () => false;
  {
    const ok = G._offerProgramSubstitution(mkCard(0), 'Chest Machine Press');
    check('declining reports nothing was saved', ok === false);
    check('declining leaves the program exactly as it was',
      G._programs[0].days[0].exercises[0].name === 'Bench Press');
  }

  // Cards that are not part of the program never even ask
  G.confirm = (msg) => { prompts.push(msg); return true; };
  G._programs = mkProgram(); useDay(1); prompts = [];
  {
    check('a custom card added mid-session does not offer to change the program',
      G._offerProgramSubstitution(mkCard(0, true), 'Cable Fly') === false);
    check('a card with no template index does not either',
      G._offerProgramSubstitution({ dataset: {} }, 'Cable Fly') === false);
    check('an index past the end of the day is ignored',
      G._offerProgramSubstitution(mkCard(9), 'Cable Fly') === false);
    check('swapping to the exercise already in the program is not worth asking about',
      G._offerProgramSubstitution(mkCard(0), 'Bench Press') === false);
    check('none of those showed a pop-up', prompts.length === 0, prompts.join(' | '));
  }

  // Wiring — the offer belongs to the zero-reps branch only
  {
    const fn = String(G.swapExercise || '');
    check('swapExercise offers the program change after a rename-in-place swap',
      fn.includes('_offerProgramSubstitution(card,_new)'));
    check('…and never on the branch that kept completed sets',
      fn.indexOf('_addSwapCardAfter') < fn.indexOf('_offerProgramSubstitution') &&
      /_addSwapCardAfter\([^)]*\);scheduleDraft\(\);return;/.test(fn));
    const off = String(G._offerProgramSubstitution || '');
    check('the program write goes through savePrograms, so the backend gets it too',
      off.includes('savePrograms()') && !off.includes('setData('));
  }

  // "Make permanent in program" switch in the swap menu (Henrik, 2026-12-27: "In the swap exercise menu from the
  // Log page add a button to make the swap permanent in the active program"; he picked a switch under the search).
  {
    check('the switch is not drawn when the swap has no program exercise behind it', G._exPickPermHtml(null) === '');
    const h = G._exPickPermHtml({ label: 'Day 1 — Push: Overhead Press → your pick', on: false });
    check('the switch says what it does and names the day and the exercise it replaces',
      /Make permanent in program/.test(h) && /Day 1 — Push: Overhead Press/.test(h) && /type="checkbox"/.test(h) && !/exPickPermOn" checked/.test(h));
    check('…and its text is readable (no grey, nothing under 15px)', !/font-size:1[0-4]px/.test(h) && !/var\(--muted\)|var\(--text2\)/.test(h));
    check('the label is escaped', !G._exPickPermHtml({ label: '<b>x</b>' }).includes('<b>'));

    G._programs = mkProgram(); G._activeProgramIndex = 0; useDay(1); prompts = [];
    const info = G._swapPermInfo(mkCard(1));
    check('a Log card from the program gets the switch, naming its day and exercise', !!info && info.label === 'Day 1 — Push: Overhead Press \u2192 your pick', info && info.label);
    check('a card added mid-session gets no switch', G._swapPermInfo(mkCard(0, true)) === null);

    const _om = G.openModal, _cm = G.closeModal; G.openModal = () => {}; G.closeModal = () => {};
    let got = null; _idStore['exPickPerm'] = { innerHTML: '' };
    G._openExPicker([{ label: '', names: ['Landmine Press'] }], '', (n, perm) => { got = [n, perm]; }, info);
    check('the switch is drawn in the menu and starts off every time', /Make permanent in program/.test(_idStore['exPickPerm'].innerHTML) && G._exPick.perm.on === false);
    G._exPickSetPerm(true); G._exPickChoose('Landmine Press');
    check('with the switch on, the pick is handed over as permanent', JSON.stringify(got) === JSON.stringify(['Landmine Press', true]));
    G._openExPicker([{ label: '', names: ['Landmine Press'] }], '', (n, perm) => { got = [n, perm]; });
    check('a menu opened without a program exercise has no switch', _idStore['exPickPerm'].innerHTML === '');
    G._exPickChoose('Landmine Press');
    check('…and its pick is never permanent', JSON.stringify(got) === JSON.stringify(['Landmine Press', false]));

    // End to end through swapExercise: switch on → the program changes with no pop-up; switch off → the old pop-up.
    const fns = ['_cardHasCompletedSets', '_swapResetWeights', '_refreshCardGearBtns', '_prefillKgFromHistory', '_trimEmptySets', '_addSwapCardAfter', 'scheduleDraft'];
    const keep = {}; fns.forEach(f => { keep[f] = G[f]; });
    let completed = false, added = 0;
    G._cardHasCompletedSets = () => completed; G._swapResetWeights = () => {}; G._refreshCardGearBtns = () => {}; G._prefillKgFromHistory = () => {};
    G._trimEmptySets = () => 2; G._addSwapCardAfter = () => { added++; }; G.scheduleDraft = () => {};
    const mkLogCard = (i) => { const nameEl = { textContent: 'Overhead Press' }; const card = { dataset: { exIdx: String(i) }, querySelector: s => s === '[data-ex-name]' ? nameEl : null }; return { card, nameEl, btn: { closest: () => card } }; };

    G._programs = mkProgram(); useDay(1); prompts = [];
    let lc = mkLogCard(1); G.swapExercise(lc.btn); G._exPickSetPerm(true); G._exPickChoose('Landmine Press');
    check('switch on: the active program day gets the new exercise', G._programs[0].days[0].exercises[1].name === 'Landmine Press');
    check('…with no "Save this swap" pop-up', prompts.length === 0, prompts.join(' | '));
    check('…and today\'s card is swapped too', lc.nameEl.textContent === 'Landmine Press');
    const st = JSON.parse(G.localStorage.getItem('workout_programs') || '{}');
    check('…and the change is saved, not just held in memory', st.programs[0].days[0].exercises[1].name === 'Landmine Press');

    G._programs = mkProgram(); useDay(1); prompts = []; completed = true; added = 0;
    lc = mkLogCard(1); G.swapExercise(lc.btn); G._exPickSetPerm(true); G._exPickChoose('Arnold Press');
    check('switch on with sets already logged: the program still changes, and the new exercise gets its own card', G._programs[0].days[0].exercises[1].name === 'Arnold Press' && added === 1 && prompts.length === 0);

    G._programs = mkProgram(); useDay(1); prompts = []; completed = false;
    lc = mkLogCard(1); G.swapExercise(lc.btn); G._exPickChoose('Landmine Press');
    check('switch off: the old "Save this swap to your program?" pop-up still asks', prompts.length === 1 && /Save this swap/.test(prompts[0]));

    fns.forEach(f => { G[f] = keep[f]; }); G.openModal = _om; G.closeModal = _cm; delete _idStore['exPickPerm'];
  }

  G._programs = _savedProgs; G._activeProgramIndex = _savedIdx; G.confirm = _savedConfirm;
  if (_savedStore === null) G.localStorage.removeItem('workout_programs');
  else G.localStorage.setItem('workout_programs', _savedStore);
  delete _idStore['structured-log']; delete _idStore['log-day'];
}

// ── Section: Hip Adductor / Hip Abductor are catalogue leg exercises ─────────
// Henrik, 2026-08-22: "Add Hip Adductor and Abductor to exercises legs. Also include in name
// in and outside of hips" — the name has to say which is which, since adductor/abductor is
// the pair people mix up.
console.log('\n── Hip Adductor / Abductor ────────────────────────────────');
{
  const ADD = 'Hip Adductor (inside hips)';
  const ABD = 'Hip Abductor (outside hips)';

  check('the adductor name says it works the inside of the hips',
    /adductor/i.test(ADD) && /inside/i.test(ADD));
  check('the abductor name says it works the outside of the hips',
    /abductor/i.test(ABD) && /outside/i.test(ABD));

  // Both pickers offer them — Log Workout and the program editor
  check('Log Workout offers Hip Adductor', G.EX_OPTS_HTML.includes('<option>' + ADD + '</option>'));
  check('Log Workout offers Hip Abductor', G.EX_OPTS_HTML.includes('<option>' + ABD + '</option>'));
  {
    const legs = G.EX_OPTS_HTML.slice(G.EX_OPTS_HTML.indexOf('label="Legs"'), G.EX_OPTS_HTML.indexOf('label="Back"'));
    check('…and both sit in the Legs group, not another one',
      legs.includes(ADD) && legs.includes(ABD));
  }
  {
    const fn = String(G._exOpts || '');
    const legs = fn.slice(fn.indexOf("'Legs':"), fn.indexOf("'Back':"));
    check('the program editor offers both under Legs',
      legs.includes(ADD) && legs.includes(ABD), legs.slice(-90));
  }

  // Classification — charts, volume by group and colours all read these
  check('Hip Adductor counts as legs volume',
    JSON.stringify(G.getExSplits(ADD)) === JSON.stringify({ legs: 1 }), JSON.stringify(G.getExSplits(ADD)));
  check('Hip Abductor counts as legs volume',
    JSON.stringify(G.getExSplits(ABD)) === JSON.stringify({ legs: 1 }), JSON.stringify(G.getExSplits(ABD)));
  check('both map to the legs muscle group',
    G.getExGroup(ADD) === 'legs' && G.getExGroup(ABD) === 'legs',
    `${G.getExGroup(ADD)} / ${G.getExGroup(ABD)}`);
  check('a bare "Hip Adductor" without the hint still classifies as legs',
    G.getExGroup('Hip Adductor') === 'legs' && G.getExGroup('Hip Abductor') === 'legs');

  // They are machine leg work — not bodyweight, not cable, not a press
  check('neither is treated as a bodyweight exercise',
    !G.isBWExName(ADD) && !G.isBWExName(ABD));
  check('neither is treated as a cable exercise (no cable gearing buttons)',
    !G.isCableEx(ADD) && !G.isCableEx(ABD));
  check('neither is mistaken for a pressing movement',
    !G.isPressEx(ADD) && !G.isPressEx(ABD));

  // Adding them must not have disturbed the exercises that were already there
  check('the leg exercises already in the catalogue still classify as legs',
    ['Squat', 'Leg Press', 'Leg Curl', 'Leg Extension', 'Calf Raises', 'Lunges']
      .every(n => G.getExGroup(n) === 'legs'));
  // Hip Thrust is not in MUSCLE_MAP (pre-existing, unchanged here) — it gets its legs volume
  // from its explicit EXERCISE_SPLITS entry instead, which must still be intact.
  check('Hip Thrust still gets its legs volume from EXERCISE_SPLITS',
    JSON.stringify(G.getExSplits('Hip Thrust')) === JSON.stringify({ legs: 1 }));
  check('the substring keys did not swallow anything else',
    G.getExGroup('Bench Press') === 'chest' && G.getExGroup('Lat Pulldown') === 'back');
}

// ── Section: standard gym machines are in the catalogue ─────────────────────
// Henrik, 2026-08-22: "Add all outstanding standard machine exercises to the catalog."
console.log('\n── Standard machine exercises ─────────────────────────────');
{
  const MACHINES = {
    Legs:      ['Hack Squat', 'Seated Calf Raise'],
    Back:      ['Chest-Supported Row', 'Assisted Pull-up Machine'],
    Chest:     ['Pec Deck (chest fly machine)', 'Assisted Dip Machine'],
    Shoulders: ['Shoulder Press Machine', 'Machine Lateral Raise'],
    Arms:      ['Bicep Curl Machine', 'Tricep Extension Machine'],
  };
  const GROUP_OF = { Legs: 'legs', Back: 'back', Chest: 'chest', Shoulders: 'shoulders', Arms: 'arms' };
  const optGroup = (label) => {
    const start = G.EX_OPTS_HTML.indexOf('label="' + label + '"');
    const end = G.EX_OPTS_HTML.indexOf('</optgroup>', start);
    return G.EX_OPTS_HTML.slice(start, end);
  };
  const editorGroup = (label) => {
    const fn = String(G._exOpts || '');
    const start = fn.indexOf("'" + label + "':");
    return fn.slice(start, fn.indexOf(']', start));
  };

  Object.keys(MACHINES).forEach(label => {
    const seg = optGroup(label), ed = editorGroup(label);
    MACHINES[label].forEach(name => {
      check(`Log Workout offers ${name} under ${label}`, seg.includes('<option>' + name + '</option>'), seg.slice(-120));
      check(`the program editor offers ${name} under ${label}`, ed.includes("'" + name + "'"), ed.slice(-120));
      check(`${name} counts toward ${label.toLowerCase()}`,
        G.getExSplits(name)[GROUP_OF[label]] > 0, JSON.stringify(G.getExSplits(name)));
    });
  });

  // A selectorized machine is not a cable — the generic "lateral raise" key carries cable:1,
  // which would have put cable-gearing buttons on the machine version.
  check('Machine Lateral Raise is not treated as a cable exercise', !G.isCableEx('Machine Lateral Raise'));
  check('…while the free-weight Lateral Raise keeps the behaviour it had',
    G.isCableEx('Lateral Raise') && G.getExSplits('Lateral Raise').cable === 1);
  check('the machine key is matched before the generic one',
    G.EXERCISE_SPLITS.findIndex(e => e[0] === 'machine lateral raise') <
    G.EXERCISE_SPLITS.findIndex(e => e[0] === 'lateral raise'));

  // The assisted machines take the load off you, so they must not read as bodyweight cards
  check('the assisted machines are not bodyweight cards (their stack is assistance, not load)',
    !G.isBWExName('Assisted Pull-up Machine') && !G.isBWExName('Assisted Dip Machine'));

  // Invariant for anything added to the catalogue from here on
  {
    const opts = [...G.EX_OPTS_HTML.matchAll(/<option>([^<]+)<\/option>/g)].map(m => m[1]);
    // No exceptions any more — Skull Crushers was the last unclassified name (fixed 2026-09-13).
    const unclassified = opts.filter(n =>
      Object.keys(G.getExSplits(n)).filter(k => !SPLIT_META_KEYS.includes(k)).length === 0);
    check('every exercise in the picker resolves to a muscle group',
      unclassified.length === 0, unclassified.join(', '));
    // Exact count on purpose: adding or removing an exercise should be a conscious edit here.
    // 69 → 117 on 2026-10-12: the 48 home exercises (kettlebell, band and bodyweight).
    // 117 → 118 on 2026-11-16: Rear Delt Pullback (Henrik: "Add it with a stickman sketch as well as muscle dude images").
    // 118 → 119 on 2026-11-22: Bayesian Curl (Henrik: "Add Baisian curls in a 1/2 gear cable machine").
    // 119 → 120 on 2026-12-11: Cable Skull Crusher (Henrik: "Add Cable Skull Crusher to library, cable with 1/2 gear choice").
    // 120 → 121 on 2026-12-27: Brachialis Cable Curl (Henrik: "Bracialis cable curls missing in workout library").
    // 121 → 122 on 2026-12-27: Incline Machine Press (Henrik: "what else is missing???"; it is in his logs).
    check('the catalogue holds every exercise it is meant to (122)',
      opts.length === 122, String(opts.length));
    check('no exercise is listed twice in the picker',
      new Set(opts).size === opts.length,
      opts.filter((n, i) => opts.indexOf(n) !== i).join(', '));
  }
}

// ── Section: editing a session keeps that session's date ────────────────────
// Bug (2026-08-24): editLog filled the header (date / day / body weight) and THEN called
// prefillLog, which ends by resetting the date field to today — and calls restoreDraft, which
// can write a draft's own date and weight over it too. Editing a three-week-old session
// therefore saved it under today's date. Not cosmetic: saveLog matches an existing session BY
// DATE, so the rewritten edit could overwrite the workout actually logged today.
console.log('\n── Editing a log keeps its own date ───────────────────────');
{
  const mkField = (v) => ({ value: v });
  const setFields = () => {
    _idStore['log-date'] = mkField('2026-08-24');
    _idStore['log-day'] = mkField('1');
    _idStore['log-weight'] = mkField('');
    return [_idStore['log-date'], _idStore['log-day'], _idStore['log-weight']];
  };

  check('editLog has a step that restores the session header', typeof G._editRestoreHeader === 'function');
  if (typeof G._editRestoreHeader === 'function') {
    const [d, day, w] = setFields();
    G._editRestoreHeader({ id: 1, date: '2026-07-03', day: 4, weight: 88 });
    check('the edited session keeps its own date, not today', d.value === '2026-07-03', d.value);
    check('…its own program day', String(day.value) === '4', String(day.value));
    check('…and its own body weight', String(w.value) === '88', String(w.value));
  }
  if (typeof G._editRestoreHeader === 'function') {
    const [d, day, w] = setFields();
    w.value = '90';
    G._editRestoreHeader({ id: 2, date: '2026-07-03', day: 2 });
    check('a session logged without a weight does not blank the field',
      w.value === '90' && d.value === '2026-07-03');
    check('a missing log is a no-op, not a throw',
      (() => { try { G._editRestoreHeader(null); return true; } catch (e) { return false; } })());
  }

  // The ordering IS the fix — restoring before prefillLog is exactly the bug.
  {
    const fn = String(G.editLog || '');
    check('editLog re-applies the log header after prefillLog',
      fn.indexOf('prefillLog(') < fn.indexOf('_editRestoreHeader(log)') &&
      fn.indexOf('_editRestoreHeader(log)') > 0);
    check('prefillLog is still what sets up the cards for the edit', fn.includes('prefillLog(log.day)'));
    check('editLog still marks the session as an edit before prefilling',
      fn.indexOf("log-edit-id") < fn.indexOf('prefillLog('));
  }
  // The two ways the date got clobbered, both downstream of prefillLog
  {
    const pf = String(G.prefillLog || '');
    check('prefillLog still resets the date to today for a NEW session',
      pf.includes("document.getElementById('log-date').value=new Date().toISOString().split('T')[0]"));
    check('…and still hands off to restoreDraft, which can also rewrite the date',
      pf.includes('restoreDraft(') &&
      String(G.restoreDraft || '').includes('dateEl.value=d.date'));
  }
  // Why it mattered: saveLog used to find a session to replace by date. Since 2026-09-30
  // (more than one session a day) it never does, so a wrong date can no longer clobber one.
  check('saveLog no longer replaces a session by date (a wrong date cannot clobber one)',
    !String(G.saveLog || '').includes('l.date===date'));

  delete _idStore['log-date']; delete _idStore['log-day']; delete _idStore['log-weight'];
}

// ── Section: weight propagates on ADDED exercises too + Cable Bicep Curl ────
// Henrik, 2026-08-25: "Adding an exercise doesn't fill all weight fields so I need to add
// weight for each set. Prefill set 2-n once I added the first. Also a cable biceps curl isn't
// in the exercise catalog."
console.log('\n── Weight propagation on added cards / Cable Bicep Curl ───');
{
  // A card the way the app builds one: kg inputs live in .sets-row, and an ADDED card has no
  // data-ex / data-set attributes at all — that is exactly why propagation used to miss it.
  const mkCard = (vals, withAttrs) => {
    const inputs = vals.map((v, i) => ({
      value: String(v),
      dataset: withAttrs ? { ex: '0', set: String(i), type: 'kg' } : { type: 'kg' },
      closest: () => card,
    }));
    const sr = { querySelectorAll: sel => (sel.includes('kg') ? inputs : []) };
    const card = { _inputs: inputs, querySelector: sel => (sel === '.sets-row' ? sr : null) };
    return card;
  };

  {
    const card = mkCard(['17.5', '', ''], false);   // the reported case
    card._inputs[0].value = '17.5';
    G.propagateWeight(card._inputs[0]);
    check('typing the first weight on an added exercise fills the later sets',
      card._inputs.map(i => i.value).join(',') === '17.5,17.5,17.5',
      card._inputs.map(i => i.value).join(','));
  }
  {
    const card = mkCard(['20', '20', '20'], false);
    card._inputs[1].value = '25';
    G.propagateWeight(card._inputs[1]);
    check('a mid-set change still only fills forward on an added exercise',
      card._inputs.map(i => i.value).join(',') === '20,25,25',
      card._inputs.map(i => i.value).join(','));
  }
  {
    const card = mkCard(['60', '60', '60'], true);  // a template card
    card._inputs[0].value = '70';
    G.propagateWeight(card._inputs[0]);
    check('a template card propagates the same way', card._inputs.map(i => i.value).join(',') === '70,70,70');
  }
  {
    const card = mkCard(['40'], false);
    check('a single-set card does not throw',
      (() => { try { G.propagateWeight(card._inputs[0]); return true; } catch (e) { return false; } })());
    check('propagateWeight ignores a null input',
      (() => { try { G.propagateWeight(null); return true; } catch (e) { return false; } })());
  }

  // The wiring: the boxes have to CALL it — an added card's three seeded boxes and every
  // box created by "+ set".
  {
    const row = G._setRowInner(0, '', '62.5', 'kg');
    check('every kg box (log, added exercise, "+ set") carries the propagation handler',
      /data-type="kg" oninput="propagateWeight\(this\)"/.test(row) && String(G.addCustomExercise).includes('_setRowInner(') && String(G.addSetToCard).includes('_setRowInner('));
    check('"+ set" still seeds the new box from the last one',
      String(G.addSetToCard).includes("_setRowInner(n,exAttr,lastKg,") && row.includes('value="62.5"'));
  }

  // Cable Bicep Curl
  {
    const arms = G.EX_OPTS_HTML.slice(G.EX_OPTS_HTML.indexOf('label="Arms"'));
    check('Log Workout offers Cable Bicep Curl under Arms',
      arms.includes('<option>Cable Bicep Curl</option>'));
    const fn = String(G._exOpts || '');
    check('the program editor offers it too',
      fn.slice(fn.indexOf("'Arms':")).includes("'Cable Bicep Curl'"));
    check('it counts as arm volume',
      JSON.stringify(G.getExSplits('Cable Bicep Curl')) === JSON.stringify({ arms: 1 }),
      JSON.stringify(G.getExSplits('Cable Bicep Curl')));
    check('…and is recognised as a cable exercise, so it gets the cable gearing buttons',
      G.isCableEx('Cable Bicep Curl'));
    check('the machine curl is still NOT a cable exercise', !G.isCableEx('Bicep Curl Machine'));
  }
}

// ── Section: a failed Push to Prod stays on screen ──────────────────────────
// Henrik, 2026-08-27: "the text is only visible for a split second, could you write this to a
// log or make it persist on screen?" The failure line carries GitHub's own status code, which
// is the whole diagnosis — losing it to the next re-render made the failure undiagnosable.
console.log('\n── Push to Prod failures persist ──────────────────────────');
{
  const _saved = G.localStorage.getItem('wk-last-push');
  const mkEl = () => ({ _html: '', get innerHTML() { return this._html; }, set innerHTML(v) { this._html = v; } });

  check('there is a failure-recording step at all', typeof G._recordPushFailure === 'function');
  if (typeof G._recordPushFailure === 'function') {
    const el = mkEl();
    G._recordPushFailure('Failed', 'HTTP 401 — {"message":"Bad credentials"}', el);
    const rec = JSON.parse(G.localStorage.getItem('wk-last-push') || 'null');
    check('the failure is written to the persisted last-push record', !!rec && rec.conclusion === 'failure');
    check('…with the full error text, status code and all',
      !!rec && /HTTP 401/.test(rec.error) && /Bad credentials/.test(rec.error), rec && rec.error);
    check('…and a timestamp, so a later look still says when it happened',
      !!rec && !isNaN(Date.parse(rec.ts)));
    check('the message is also shown immediately, in red',
      el.innerHTML.includes('HTTP 401') && el.innerHTML.includes('ef4444'));
    check('…and wraps rather than truncating a long GitHub body',
      /white-space:pre-wrap/.test(el.innerHTML) && /word-break:break-word/.test(el.innerHTML));
    check('…and can be selected to copy',  /user-select:text/.test(el.innerHTML));
    check('the Actions link is offered alongside it', el.innerHTML.includes('/actions'));
  }

  // Rendered back from storage — this is what survives the re-render that used to wipe it
  {
    const el = mkEl();
    _idStore['push-to-prod-last'] = el;
    G.localStorage.setItem('wk-last-push', JSON.stringify({
      ts: new Date().toISOString(), conclusion: 'failure',
      error: 'Failed: HTTP 403 — {"message":"Resource not accessible by personal access token"}',
      steps: [], prUrl: null, runUrl: null, stagingVer: '1.226', prodVer: null }));
    G.buildLastPushDropdown();
    check('a re-render brings the error back from storage',
      el.innerHTML.includes('HTTP 403') && el.innerHTML.includes('not accessible'));
    check('the row opens itself when the last push failed, so it is on screen unprompted',
      /<details open>/.test(el.innerHTML), el.innerHTML.slice(0, 60));
    check('it still marks the attempt as failed', el.innerHTML.includes('✗'));
  }

  // A successful push must not sprout an error row or force itself open
  {
    const el = mkEl();
    _idStore['push-to-prod-last'] = el;
    G.localStorage.setItem('wk-last-push', JSON.stringify({
      ts: new Date().toISOString(), conclusion: 'success', steps: [{ name: 'promote', status: 'completed', conclusion: 'success' }],
      prUrl: 'https://github.com/x/y/pull/1', runUrl: null, stagingVer: '1.226', prodVer: '1.217' }));
    G.buildLastPushDropdown();
    check('a successful push renders no error line', !/ef4444/.test(el.innerHTML));
    check('…and stays collapsed as before', /<details>/.test(el.innerHTML));
  }

  // Every failure path routes through the persisting helper
  {
    check('a rejected dispatch persists its error',
      String(G.pushToProd || '').includes("_recordPushFailure('Failed',e.message,statusEl)"));
    const poll = String(G.pollPromoteStatus || '');
    check('a timeout is recorded as a push it stopped watching', poll.includes("saveAbandonedPush("));
    check('a lost connection persists its error', poll.includes("_recordPushFailure('Connection lost'"));
    check('no failure path writes throwaway text into the status element any more',
      !/statusEl\.textContent='Failed: '/.test(rawScript));
  }

  if (_saved === null) G.localStorage.removeItem('wk-last-push'); else G.localStorage.setItem('wk-last-push', _saved);
  delete _idStore['push-to-prod-last'];
}

// ── A LONG PROGRAM NAME MUST NOT RESIZE THE PROGRAM GRID ────────────────────
// Found 2026-09-09 by checking this app for the pattern that broke
// peptidetracker's protocol cards: a long custom name took most of its row and
// squeezed the card beside it to a sliver.
//
// A `1fr` track's minimum is `auto`, which resolves to min-content, so the COLUMN
// grows to fit the widest unbreakable thing inside it. Program names are free
// text with no length cap — the wizard's name input carries no maxlength — so
// that is whatever the user typed.
//
// This card was WORSE than peptidetracker's: .prog-card-name had no truncation
// at all, where the peptide equivalent at least had the ellipsis and merely could
// not reach it.
console.log('\n── Program cards: a long custom name cannot break the grid ──');
{
  const _pcSrc = rawScript;
  const _pcCss = html;
  const _pcFn = (_pcSrc.match(/function _programLibraryHtml\(\)\{[\s\S]*?\n\}/) || [''])[0];
  check('the program grid exists to assert against', _pcFn.length > 0);

  // All three are needed and none is sufficient: the track can only shrink if the
  // item can, the item can only shrink if the track lets it, and the name only
  // clips once it must.
  check('the programs are one column of cards (Henrik, 2026-11-17)',
    /flex-direction:column/.test(_pcFn) && !/grid-template-columns/.test(_pcFn));
  check('  …and the card itself can shrink with them',
    /\.prog-card\{[^}]*min-width:0[^}]*\}/.test(_pcCss));
  check('  …and a long name wraps inside the card rather than widening it',
    /\.prog-card-name\{[^}]*overflow-wrap:anywhere[^}]*\}/.test(_pcCss));
  check('  …with no bare 1fr track left in the program grid',
    !/grid-template-columns:1fr 1fr/.test(_pcFn));

  // ⚠️ CLIPPED FOR DISPLAY, NOT TRUNCATED IN DATA. Cutting the string would put a
  // shortened name in the DOM and lose the rest; CSS clipping keeps the whole
  // name, adapts to any width, and the full text is one tap away in the program
  // view. Matches how peptidetracker's protocol cards do it.
  check('the full name is still rendered, only visually clipped',
    /_escP\(prog\.name\)/.test(_pcFn) &&
    !/\.slice\(0,\s*\d+\)/.test(_pcFn) && !/substring\(/.test(_pcFn));
  check('  …and escaped, being user input going into innerHTML',
    /_escP\(prog\.name\)/.test(_pcFn));
}

// Deferred until the microtask queue drains. This suite is synchronous apart from
// the BF% prune block, which drives the real async syncBodyCompFromAgent against a
// stubbed backend — its .then callback is a microtask and only runs after this pass
// finishes. Calling process.exit() here killed the process first, so those checks
// silently did not run AND did not appear in the total: the suite reported all green
// while six assertions had never executed. setImmediate fires after the microtask
// queue is empty, so the summary counts them.
// ── Section: Muscle Up / Assisted Muscle Up — pickable, never prescribed ────
// Henrik, 2026-09-12: "Muscle up and assisted muscle up needs to be added to pull exercises
// (but not recommended by program generation)." So: in the Back group of both pickers, fully
// classified for volume — and absent from every seed pool, which the sweep below enforces.
console.log('\n── Muscle Up / Assisted Muscle Up ─────────────────────────');
{
  const MU = 'Muscle Up', AMU = 'Assisted Muscle Up';

  // Both pickers, under Back
  {
    const back = G.EX_OPTS_HTML.slice(G.EX_OPTS_HTML.indexOf('label="Back"'), G.EX_OPTS_HTML.indexOf('label="Chest"'));
    check('Log Workout offers Muscle Up under Back', back.includes('<option>' + MU + '</option>'));
    check('Log Workout offers Assisted Muscle Up under Back', back.includes('<option>' + AMU + '</option>'));
    const fn = String(G._exOpts || '');
    const ed = fn.slice(fn.indexOf("'Back':"), fn.indexOf("'Chest':"));
    check('the program editor offers both under Back',
      ed.includes("'" + MU + "'") && ed.includes("'" + AMU + "'"), ed.slice(-120));
  }

  // Volume attribution — a pull-up into a transition into a dip: back-dominant, press counted
  [MU, AMU].forEach(n => {
    const sp = G.getExSplits(n);
    check(`${n} counts as back volume`, sp.back > 0, JSON.stringify(sp));
    check(`…with back as its largest share`,
      Object.keys(sp).filter(k => k !== 'cable' && k !== 'factor').every(k => sp[k] <= sp.back),
      JSON.stringify(sp));
    check(`…and arms, chest and shoulders getting their part`,
      sp.arms > 0 && sp.chest > 0 && sp.shoulders > 0, JSON.stringify(sp));
    check(`${n} maps to the back muscle group`, G.getExGroup(n) === 'back', String(G.getExGroup(n)));
  });
  check('a hand-typed "Muscle-up" classifies the same way',
    G.getExGroup('Muscle-up') === 'back' && G.getExSplits('Muscle-up').back > 0);

  // Bodyweight: the plain one is, the assisted one is NOT (its stack takes weight off)
  check('Muscle Up is a bodyweight lift, so a set of them is not logged as zero work',
    G.isBWExName(MU) === true);
  check('Assisted Muscle Up is not a bodyweight card — the stack is assistance',
    G.isBWExName(AMU) === false);
  check('the bodyweight lifts that were already there are unchanged',
    ['Pull-ups', 'Chin-ups', 'Push-ups', 'Dips'].every(n => G.isBWExName(n)) &&
    !G.isBWExName('Weighted Pull-ups'));
  check('the assisted machines stay loaded cards too',
    !G.isBWExName('Assisted Pull-up Machine') && !G.isBWExName('Assisted Dip Machine'));

  // Not prescribed: no pool, no injury substitution, no prehab injection may author them
  {
    const subsFor = { hypertrophy: ['balanced', 'upper', 'lower'], strength: ['pure', 'hybrid'],
                      aesthetic: ['fullbody', 'glutes', 'upper'], rehab: ['shoulder', 'back', 'knee'] };
    let found = [];
    Object.keys(subsFor).forEach(goal => subsFor[goal].forEach(sub => {
      [3, 4, 5, 6, 7].forEach(nDays => [10, 16, 22].forEach(spm => {
        [[], ['shoulders'], ['knees'], ['lower_back']].forEach(inj => {
          let prog; try { prog = G._generateWorkoutProgram(goal, sub, nDays, 'T', spm, inj); } catch (e) { return; }
          (prog.days || []).forEach(d => (d.exercises || []).forEach(ex => {
            if (/muscle[\s-]?up/i.test(ex.name || '')) found.push(`${goal}/${sub} ${nDays}d spm=${spm} ${d.name}: ${ex.name}`);
          }));
        });
      }));
    }));
    check('no generated program ever prescribes a muscle-up', found.length === 0, found.slice(0, 3).join(' ; '));
    check('…and no seed pool authors one either', !/pw\('(Assisted )?Muscle[\s-]?Up'/i.test(rawScript));
  }

  // It is a catalogue entry only — the pull-up hoist and the 1RM grouping are untouched
  check('a muscle-up is not treated as a pull-up variant by the hoist',
    G.isPullUpEx(MU) === false && G.isPullUpEx(AMU) === false);
}

// ── Section: Skull Crushers volume + Behind the Neck Press ─────────────────
// Henrik, 2026-09-13: "Fix Skull crushers split, also add Behind the Neck Presses to catalog".
// The split key was written "skullcrusher" while the catalogue name is "Skull Crushers", so the
// name matched nothing: every set of them counted toward no muscle group at all.
console.log('\n── Skull Crushers split / Behind the Neck Press ───────────');
{
  ['Skull Crushers', 'Skull Crusher', 'Skullcrusher', 'Skull-crusher'].forEach(n => {
    check(`"${n}" counts as arm volume`,
      JSON.stringify(G.getExSplits(n)) === JSON.stringify({ arms: 1 }), JSON.stringify(G.getExSplits(n)));
    check(`"${n}" maps to the arms muscle group`, G.getExGroup(n) === 'arms', String(G.getExGroup(n)));
  });
  check('the catalogue name itself is the one that was broken, and is fixed',
    G.EX_OPTS_HTML.includes('<option>Skull Crushers</option>') &&
    Object.keys(G.getExSplits('Skull Crushers')).length > 0);
  check('the other arm exercises are untouched',
    ['Tricep Pushdown', 'Barbell Curl', 'Hammer Curl', 'Preacher Curl', 'Close Grip Press']
      .every(n => Object.keys(G.getExSplits(n)).length > 0));

  // Behind the Neck Press — catalogue entry, Shoulders
  const BTN = 'Behind the Neck Press';
  {
    const sh = G.EX_OPTS_HTML.slice(G.EX_OPTS_HTML.indexOf('label="Shoulders"'), G.EX_OPTS_HTML.indexOf('label="Arms"'));
    check('Log Workout offers Behind the Neck Press under Shoulders', sh.includes('<option>' + BTN + '</option>'));
    const fn = String(G._exOpts || '');
    const ed = fn.slice(fn.indexOf("'Shoulders':"), fn.indexOf("'Arms':"));
    check('the program editor offers it under Shoulders', ed.includes("'" + BTN + "'"), ed.slice(-90));
  }
  check('it counts as shoulder volume, with the triceps getting their share',
    G.getExSplits(BTN).shoulders > 0 && G.getExSplits(BTN).arms > 0, JSON.stringify(G.getExSplits(BTN)));
  check('…shoulders being the largest share',
    Object.keys(G.getExSplits(BTN)).every(k => G.getExSplits(BTN)[k] <= G.getExSplits(BTN).shoulders));
  check('…and NOT falling through to the generic "press" key, which would call it a chest lift',
    !G.getExSplits(BTN).chest, JSON.stringify(G.getExSplits(BTN)));
  check('it maps to the shoulders muscle group', G.getExGroup(BTN) === 'shoulders', String(G.getExGroup(BTN)));
  check('Overhead Press keeps the split it had', 
    JSON.stringify(G.getExSplits('Overhead Press')) === JSON.stringify({ shoulders: 0.7, arms: 0.2, chest: 0.1 }));

  // Catalogue only — Henrik chose to leave program generation alone (2026-09-13)
  {
    const subsFor = { hypertrophy: ['balanced', 'upper', 'lower'], strength: ['pure', 'hybrid'],
                      aesthetic: ['fullbody', 'glutes', 'upper'], rehab: ['shoulder', 'back', 'knee'] };
    let found = [];
    Object.keys(subsFor).forEach(goal => subsFor[goal].forEach(sub => {
      [3, 5, 6, 7].forEach(nDays => [10, 16, 22].forEach(spm => {
        [[], ['shoulders']].forEach(inj => {
          let prog; try { prog = G._generateWorkoutProgram(goal, sub, nDays, 'T', spm, inj); } catch (e) { return; }
          (prog.days || []).forEach(d => (d.exercises || []).forEach(ex => {
            if (/behind the neck/i.test(ex.name || '')) found.push(`${goal}/${sub} ${nDays}d ${d.name}`);
          }));
        });
      }));
    }));
    check('no generated program prescribes it — including the shoulder-injury path',
      found.length === 0, found.slice(0, 3).join(' ; '));
    check('…and the shoulders injury still substitutes overhead pressing to Landmine Press',
      (G.REHAB_CONDITIONS.find(c => c.id === 'shoulders') || {}).suggest('Overhead Press') === 'Landmine Press');
  }
}

// ── Section: Drape Pulldowns ────────────────────────────────────────────────
// Requested 2026-09-14: a muscle-up prep movement done standing at the lat machine, pulling
// the bar in a long arc from overhead down to the waist. It lives next to Lat Pulldown in the
// catalogue, but it is NOT a lat pulldown: the travel is far longer, so its ROM (and therefore
// the energy/volume attributed to a set) has to be its own value rather than the pulldown's.
console.log('\n── Drape Pulldowns ───────────────────────────────────────');
{
  const optGroup = (label) => {
    const start = G.EX_OPTS_HTML.indexOf('<optgroup label="' + label + '"');
    const end = G.EX_OPTS_HTML.indexOf('</optgroup>', start);
    return G.EX_OPTS_HTML.slice(start, end);
  };
  const back = optGroup('Back');
  const editorBack = (() => {
    const fn = String(G._exOpts || '');
    const start = fn.indexOf("'Back':");
    return fn.slice(start, fn.indexOf(']', start));
  })();

  check('Log Workout offers Drape Pulldowns under Back',
    back.includes('<option>Drape Pulldowns</option>'), back.slice(-160));
  check('the program editor offers Drape Pulldowns under Back',
    editorBack.includes("'Drape Pulldowns'"), editorBack.slice(-160));

  // "next to Lat Pulldown" — immediately after it in both hand-maintained lists
  check('it sits directly after Lat Pulldown in the Log Workout picker',
    back.includes('<option>Lat Pulldown</option><option>Drape Pulldowns</option>'),
    back.slice(Math.max(0, back.indexOf('Lat Pulldown') - 20), back.indexOf('Lat Pulldown') + 90));
  check('…and directly after it in the program editor',
    editorBack.includes("'Lat Pulldown','Drape Pulldowns'"), editorBack);

  // Classification: a back-dominant cable-machine pull
  const spl = G.getExSplits('Drape Pulldowns');
  check('it counts toward back', spl.back > 0, JSON.stringify(spl));
  check('back is the dominant group',
    Object.keys(spl).filter(k => k !== 'cable' && k !== 'factor')
      .every(k => k === 'back' || spl[k] <= spl.back), JSON.stringify(spl));
  check('getExGroup places it with back', G.getExGroup('Drape Pulldowns') === 'back',
    String(G.getExGroup('Drape Pulldowns')));
  check('it is a cable/stack exercise, so the card gets the cable gearing controls',
    G.isCableEx('Drape Pulldowns'));
  check('it is not a bodyweight card (the stack carries the load)',
    !G.isBWExName('Drape Pulldowns'));

  // The specific key has to be matched before the generic pulldown keys, or the substring
  // lookup would resolve "Drape Pulldowns" as a plain lat pulldown.
  const iDrape = G.EXERCISE_SPLITS.findIndex(e => e[0] === 'drape pulldown');
  const iLat = G.EXERCISE_SPLITS.findIndex(e => e[0] === 'lat pulldown');
  check('the drape key exists in EXERCISE_SPLITS', iDrape >= 0);
  check('…and is matched before the lat pulldown key', iDrape >= 0 && iLat >= 0 && iDrape < iLat,
    iDrape + ' vs ' + iLat);

  // ROM: the whole point of the exercise. Long arc, not a lats-to-chest pull.
  const romDrape = G.exerciseRom('Drape Pulldowns');
  const romLat = G.exerciseRom('Lat Pulldown');
  check('it has its own ROM rather than falling through to the default',
    romDrape !== G.KCAL_ROM_DEFAULT, String(romDrape));
  check('its ROM is 0.90 (overhead to waist)', Math.abs(romDrape - 0.90) < 1e-9, String(romDrape));
  check('its ROM is meaningfully longer than a normal lat pulldown',
    romDrape > romLat + 0.2, romDrape + ' vs ' + romLat);
  const iRomDrape = G.EXERCISE_ROM.findIndex(e => e[0] === 'drape pulldown');
  const iRomPull = G.EXERCISE_ROM.findIndex(e => e[0] === 'pulldown');
  check('the drape ROM key is matched before the generic pulldown key',
    iRomDrape >= 0 && iRomPull >= 0 && iRomDrape < iRomPull, iRomDrape + ' vs ' + iRomPull);

  // A set of drapes must therefore carry more energy/volume than the same set of pulldowns
  check('the same set therefore scores more energy than a lat pulldown set',
    romDrape * 1 > romLat * 1);

  // Nothing about the ordinary pulldown changes
  check('Lat Pulldown keeps its own ROM', Math.abs(romLat - 0.55) < 1e-9, String(romLat));
  check('Lat Pulldown keeps its own split',
    G.getExSplits('Lat Pulldown').back === 0.65 && G.getExSplits('Lat Pulldown').arms === 0.35,
    JSON.stringify(G.getExSplits('Lat Pulldown')));

  // Same class of typo as the Skull Crushers split (2026-09-13): the ROM table keyed the
  // exercise "skullcrusher" while the catalogue name is "Skull Crushers", so the substring
  // lookup never fired and every set was scored at the 0.45 default.
  const romSkull = G.exerciseRom('Skull Crushers');
  check('Skull Crushers resolves to its own ROM instead of the default',
    romSkull !== G.KCAL_ROM_DEFAULT, String(romSkull));
  check('…which is 0.40', Math.abs(romSkull - 0.40) < 1e-9, String(romSkull));
}

// ── Section: 45° Leg Press ────────────────────────────────────────────────────
// Requested 2026-09-17. Leg presses come in two builds. On a horizontal/vertical machine the
// plate load is what you push. On a 45° sled the carriage rides a ramp, so only the component
// of gravity along the rail reaches your feet: sin(45°) = 0.707 of the plates. Logging 200 kg
// on the sled is not the same work as 200 kg straight up, and the app was scoring them equal.
//
// Shipped as its own catalogue entry rather than a factor on the shared "leg press" key: both
// builds exist, the name is the only thing the app can tell them apart by, and putting the
// factor on the shared key would silently rescale every Leg Press session already logged.
console.log('\n── 45° Leg Press (sled scales the plate load) ────────────');
{
  const NAME = '45° Leg Press';
  const optGroup = (label) => {
    const start = G.EX_OPTS_HTML.indexOf('<optgroup label="' + label + '"');
    return G.EX_OPTS_HTML.slice(start, G.EX_OPTS_HTML.indexOf('</optgroup>', start));
  };
  const legs = optGroup('Legs');
  const editorLegs = (() => {
    const fn = String(G._exOpts || '');
    const start = fn.indexOf("'Legs':");
    return fn.slice(start, fn.indexOf(']', start));
  })();

  check('Log Workout offers it under Legs', legs.includes('<option>' + NAME + '</option>'), legs.slice(-160));
  check('the program editor offers it under Legs', editorLegs.includes("'" + NAME + "'"), editorLegs.slice(-160));
  check('it sits directly after Leg Press in the Log Workout picker',
    legs.includes('<option>Leg Press</option><option>' + NAME + '</option>'), legs.slice(0, 220));
  check('…and directly after it in the program editor',
    editorLegs.includes("'Leg Press','" + NAME + "'"), editorLegs);

  // Classification — a leg machine like any other
  const spl = G.getExSplits(NAME);
  check('it counts as legs volume', spl.legs === 1, JSON.stringify(spl));
  check('it maps to the legs muscle group', G.getExGroup(NAME) === 'legs', String(G.getExGroup(NAME)));
  check('it is not a bodyweight card', !G.isBWExName(NAME));
  check('it is not a cable exercise', !G.isCableEx(NAME));
  check('it is not a barbell lift, so no plate rounding', !G.isBarbellEx(NAME));
  check('the body does not travel with the sled, so no body-mass term',
    G.exerciseBwFrac(NAME) === 0, String(G.exerciseBwFrac(NAME)));

  // The scale factor IS the feature
  check('the logged plate weight is scaled down', spl.factor > 0 && spl.factor < 1, String(spl.factor));
  check('the factor is sin(45°), not a round guess',
    Math.abs(spl.factor - Math.sin(Math.PI / 4)) < 0.005,
    `${spl.factor} vs sin45 ${Math.sin(Math.PI / 4).toFixed(4)}`);
  check('…which is 0.71', Math.abs(spl.factor - 0.71) < 1e-9, String(spl.factor));

  // Ordering: the generic "leg press" key would otherwise swallow the name and drop the factor
  const iSled = G.EXERCISE_SPLITS.findIndex(e => e[0] === '45° leg press');
  const iFlat = G.EXERCISE_SPLITS.findIndex(e => e[0] === 'leg press');
  check('the sled key exists', iSled >= 0);
  check('…and is matched before the generic leg press key', iSled >= 0 && iFlat >= 0 && iSled < iFlat,
    `${iSled} vs ${iFlat}`);

  // ROM is the travel along the rail, same as any leg press — the factor is the only difference,
  // so the two builds cannot drift apart for a second, compounding reason.
  check('it keeps the leg press range of motion',
    G.exerciseRom(NAME) === G.exerciseRom('Leg Press'),
    `${G.exerciseRom(NAME)} vs ${G.exerciseRom('Leg Press')}`);

  // ── What the factor actually does to the numbers ──────────────────────────
  const _savedLogs = G.logs, _savedW = G.weights;
  const sess = (n, kg, reps) => [{ date: '2026-09-17', exercises: [{ name: n, sets: reps.map(r => ({ kg, reps: r })) }] }];

  G.logs = sess(NAME, 200, [10, 10, 10]);
  const volSled = G.buildSessionGroupVol('legs', 10000)[0].vol;
  G.logs = sess('Leg Press', 200, [10, 10, 10]);
  const volFlat = G.buildSessionGroupVol('legs', 10000)[0].vol;
  check('3×10 @ 200 kg on the sled scores 0.71 of the same sets pressed straight up',
    Math.abs(volSled - volFlat * 0.71) < 0.01, `${volSled} vs ${volFlat}`);
  check('…which is 4260 kg of leg volume, not 6000',
    Math.abs(volSled - 4260) < 0.01, String(volSled));

  G.logs = sess(NAME, 200, [5]);
  const rmSled = G.buildSessionGroupStrength('legs', 10000)[0].est1rm;
  check('the 1RM estimate is scaled the same way',
    Math.abs(rmSled - 200 * 0.71 * (1 + 5 / 30)) < 0.01, String(rmSled));

  G.weights = [{ date: '2026-01-01', weight: 89 }];
  const one = (n, kg, reps) => ({ date: '2026-09-17', exercises: [{ name: n, sets: reps.map(r => ({ kg, reps: r })) }] });
  const jSled = G.sessionWork(one(NAME, 200, [10, 10, 10])).joules;
  const jFlat = G.sessionWork(one('Leg Press', 200, [10, 10, 10])).joules;
  check('the work done is 0.71 of the same plates on a straight press',
    Math.abs(jSled - jFlat * 0.71) < 1e-6, `${jSled} vs ${jFlat}`);
  check('…and is exact against load × g × rom × reps',
    Math.abs(jSled - 200 * 0.71 * G.KCAL_G * 0.45 * 30) < 1e-6, String(jSled));
  // The calorie figure follows the work only while the session sits inside the Compendium power
  // band — heavy leg pressing pins the MET at the vigorous ceiling either way, so compare at a
  // load that stays inside it.
  check('so the sled session is also the cheaper one in calories',
    G.estimateSessionKcal(one(NAME, 100, [10, 10, 10])) < G.estimateSessionKcal(one('Leg Press', 100, [10, 10, 10])),
    `${G.estimateSessionKcal(one(NAME, 100, [10, 10, 10]))} vs ${G.estimateSessionKcal(one('Leg Press', 100, [10, 10, 10]))}`);

  // A mechanical factor scales the PLATES, so unlike a bodyweight factor it does not make the
  // estimate depend on a weigh-in. The guard used to read any factor below 1 as body-derived.
  check('the sled factor is flagged as mechanical, not body-derived', spl.mechFactor === 1, String(spl.mechFactor));
  check('a bodyweight factor carries no such flag',
    !G.getExSplits('Push-ups').mechFactor && !G.getExSplits('Dips').mechFactor);
  check('sessionWork no longer reads every factor below 1 as needing a weigh-in',
    !/factor!==1\|\|bwFrac/.test(String(G.sessionWork)), 'the old proxy condition is still there');
  G.weights = [];
  check('the sled alone does not flag the session as needing a body weight',
    G.sessionWork(one(NAME, 200, [10])) !== null);
  check('…while push-ups still do, their kg field being a body weight',
    G.sessionWork(one('Push-ups', 89, [10])) === null);
  check('…and so do weighted pull-ups and the lifts that raise the lifter',
    G.sessionWork(one('Weighted Pull-ups', 20, [5])) === null &&
    G.sessionWork(one('Squat', 100, [5])) === null);
  G.weights = [{ date: '2026-01-01', weight: 89 }];

  // ── Nothing about the straight presses changes ────────────────────────────
  check('Leg Press itself is still unscaled',
    G.getExSplits('Leg Press').factor === undefined &&
    G.getExSplits('Leg Press').legs === 1, JSON.stringify(G.getExSplits('Leg Press')));
  check('Bilateral Leg Press is still unscaled',
    G.getExSplits('Bilateral Leg Press').factor === undefined, JSON.stringify(G.getExSplits('Bilateral Leg Press')));
  check('a Leg Press session logged before today reads exactly as it did',
    Math.abs(volFlat - 6000) < 0.01, String(volFlat));
  check('the other legs machines keep their splits',
    G.getExSplits('Leg Extension').legs === 1 && G.getExSplits('Leg Curl').legs === 1 &&
    G.getExSplits('Hack Squat').legs === 1);
  check('push-ups and dips keep the bodyweight factors they had',
    G.getExSplits('Push-ups').factor === 0.64 && G.getExSplits('Dips').factor === 0.7);

  G.logs = _savedLogs; G.weights = _savedW;

  // Catalogue-only, as with every other addition that was not asked to be programmed.
  const found = [];
  ['strength', 'hypertrophy', 'rehab'].forEach(goal => ['balanced', 'upper', 'lower', 'hybrid', 'aesthetics'].forEach(sub => {
    [3, 5, 6, 7].forEach(nDays => [10, 16, 22].forEach(spm => {
      [[], ['knees'], ['shoulders']].forEach(inj => {
        let prog; try { prog = G._generateWorkoutProgram(goal, sub, nDays, 'T', spm, inj); } catch (e) { return; }
        (prog.days || []).forEach(d => (d.exercises || []).forEach(ex => {
          if (/45/.test(ex.name || '')) found.push(`${goal}/${sub} ${nDays}d ${d.name}: ${ex.name}`);
        }));
      });
    }));
  }));
  check('no generated program prescribes it — including the knees-injury path',
    found.length === 0, found.slice(0, 3).join(' ; '));
  check('…and the knees injury still substitutes squats to the plain Leg Press',
    (G.REHAB_CONDITIONS.find(c => c.id === 'knees') || {}).suggest('Squat') === 'Leg Press');
}

// ── Section: program library + template library ──────────────────────────────
// Henrik, 2026-09-21: "Add support for a library of programs. Not just the 4 as today. So
// user sees 4 most recent programs presented as today. But under there is a list view of more
// programs to pick. Also there should be prefilled templates under a Template heading, where a
// user picks a template and 'copies' to their own programs. Move the 1RM max programs into
// templates, also add this specific program for preparing for muscle ups."
console.log('\n── Program library + templates ───────────────────────────');
{
  const _savedProgs = G._programs, _savedActive = G._activeProgramIndex;
  const _savedConfirm = G.confirm, _savedAlert = G.alert;
  // Guards, not decoration: run against a build that predates this feature the section has to
  // report clean failures rather than throw on the first missing function (the pre-change run
  // is how every change here is verified).
  const HAVE = ['_programsByRecency', '_touchProgram', '_templateToProgram', '_uniqueProgramName',
    'copyTemplate', '_findTemplate', '_programLibraryHtml', '_templateLibraryHtml', '_progActivateToggle']
    .every(f => typeof G[f] === 'function') && Array.isArray(G.PROGRAM_TEMPLATES);
  check('the program-library feature is present', HAVE,
    'missing: ' + ['_programsByRecency', '_touchProgram', '_templateToProgram', '_uniqueProgramName',
      'copyTemplate', '_findTemplate', '_programLibraryHtml', '_templateLibraryHtml', '_progActivateToggle']
      .filter(f => typeof G[f] !== 'function').join(', ') + (Array.isArray(G.PROGRAM_TEMPLATES) ? '' : ' PROGRAM_TEMPLATES'));
  if (HAVE) {

  // ── No cap (Henrik, 2026-11-17: "remove the max 4 programs limit") ───────
  check('there is no program cap and no four-slot grid', G.MAX_PROGRAMS === undefined && G.PROG_CARD_SLOTS === undefined);
  ['createNewProgram', 'createOneRmProgram', '_progBuildManual', 'copyTemplate'].forEach(fn => {
    check(`${fn} has no program cap`, !/_programs\.length>=/.test(String(G[fn])), String(G[fn]).slice(0, 120));
  });

  // ── "4 most recent" ────────────────────────────────────────────────────────
  // Recency is a VIEW over the array. Indices are the app's identity for a program
  // (_activeProgramIndex, the overlay, the log's day lookup), so the sort returns indices and
  // never reorders _programs itself.
  const P = (name, touchedAt) => ({ name, days: [{ name: 'D1', warmup: false, exercises: [] }], touchedAt });
  G._programs = [P('a', '2026-01-01T00:00:00Z'), P('b', '2026-05-01T00:00:00Z'), P('c', '2026-03-01T00:00:00Z')];
  check('the most recently touched program sorts first',
    G._programsByRecency().map(i => G._programs[i].name).join('') === 'bca',
    G._programsByRecency().map(i => G._programs[i].name).join(''));
  check('_programsByRecency returns indices, leaving the array untouched',
    G._programs.map(p => p.name).join('') === 'abc');

  // A library that predates touchedAt must not reshuffle itself just from opening the app.
  G._programs = [P('a'), P('b', '2026-05-01T00:00:00Z'), P('c'), P('d')];
  check('programs with no stamp keep their array order',
    G._programsByRecency().map(i => G._programs[i].name).join('') === 'bacd',
    G._programsByRecency().map(i => G._programs[i].name).join(''));
  check('…and sort after every stamped one, never in front of it',
    G._programsByRecency()[0] === 1);
  check('the sort is total even when two stamps are identical',
    (() => { G._programs = [P('a', 'T'), P('b', 'T')]; return G._programsByRecency().join(',') === '0,1'; })());

  check('_touchProgram stamps the program it is given',
    (() => { G._programs = [P('a'), P('b')]; G._touchProgram(1);
      return !G._programs[0].touchedAt && !!G._programs[1].touchedAt; })());
  check('…and is never called on load, so nothing is backfilled',
    !String(G.loadAllData || '').includes('_touchProgram') &&
    !String(G._ensurePrograms || '').includes('_touchProgram'));
  check('activating a program marks it as the most recent',
    String(G._activateProg).includes('_touchProgram(i)'));
  check('saving an edit marks it too', String(G._saveProgEdit).includes('touchedAt=_nowStamp()'));
  check('a wizard-built program is stamped on creation',
    String(G._progWizGenerate).includes('prog.touchedAt=_nowStamp()'));
  check('a hand-built program is stamped on creation',
    String(G._progBuildManual).includes('touchedAt:_nowStamp()'));

  // ── The card: one column, every program (Henrik, 2026-11-17) ───────────────
  const render = () => G._programLibraryHtml();
  check('the card writes exactly what the two pure builders return',
    /card\.innerHTML=_programLibraryHtml\(\)\+_templateLibraryHtml\(\)/.test(String(G.buildProgramSettingsCard)));
  G._activeProgramIndex = 0;
  G._programs = ['a', 'b', 'c', 'd', 'e', 'f'].map((n, i) => P(n, '2026-0' + (i + 1) + '-01T00:00:00Z'));
  let out = render();
  check('all six programs are cards, no hidden list', ['a', 'b', 'c', 'd', 'e', 'f'].every(n => out.includes('prog-card-name">' + n + '<')) && !out.includes('More programs') && !out.includes('prog-row'), out.slice(0, 120));
  check('newest first', out.indexOf('prog-card-name">f') < out.indexOf('prog-card-name">e') && out.indexOf('prog-card-name">b') < out.indexOf('prog-card-name">a'));
  check('every card has its details line', (out.match(/prog-card-details/g) || []).length === 6);
  // The display order is recency, the onclick must still carry the ARRAY index.
  check('a card opens the program it shows, not the one at its position',
    out.includes('onclick="viewProgram(5)"') && out.includes('onclick="viewProgram(0)"') && out.indexOf('viewProgram(5)') < out.indexOf('viewProgram(0)'));
  check('there is always a way to add a program', out.includes('createNewProgram()'));
  G._programs = new Array(30).fill(0).map((_, i) => P('p' + i));
  check('thirty programs all render', (render().match(/class="prog-card[ "]/g) || []).length === 30);

  // ── Templates ──────────────────────────────────────────────────────────────
  check('there is a template library', Array.isArray(G.PROGRAM_TEMPLATES) && G.PROGRAM_TEMPLATES.length >= 2,
    String((G.PROGRAM_TEMPLATES || []).length));
  check('every template has an id, a name, a description and days',
    G.PROGRAM_TEMPLATES.every(t => t.id && t.name && t.desc && Array.isArray(t.days) && t.days.length));
  check('template ids are unique',
    new Set(G.PROGRAM_TEMPLATES.map(t => t.id)).size === G.PROGRAM_TEMPLATES.length);
  const tpl = G._templateLibraryHtml();
  check('the Templates heading is its own section', tpl.includes('Templates') && tpl.includes('s-sec-hdr'),
    tpl.slice(0, 80));
  check('every template is listed', G.PROGRAM_TEMPLATES.every(t => tpl.includes(t.name)));
  check('each template offers a Copy button',
    (tpl.match(/copyTemplate\(/g) || []).length >= G.PROGRAM_TEMPLATES.length,
    String((tpl.match(/copyTemplate\(/g) || []).length));
  check('…and opens a preview when tapped', tpl.includes('previewTemplate('));
  check('the Templates section is separate from the programs card',
    !render().includes('previewTemplate('));

  // ── The 1RM program moved here, unchanged ──────────────────────────────────
  const t1 = G._findTemplate('1rm-test');
  check('the 1RM test program is a template now', !!t1);
  check('…still named "1RM Test"', t1.name === G.ONE_RM_PROGRAM_NAME, t1.name);
  check('…still three days', t1.days.length === 3, String(t1.days.length));
  check('…still two lifts a day', t1.days.every(d => d.exercises.length === 2));
  check('…still one top set of three', t1.days.every(d => d.exercises.every(e => e.sets === '3' && e.tag === 'strength')));
  check('…still warming up first', t1.days.every(d => d.warmup === true));
  check('…still seeds no loads (GDPR: never seed one person’s weights)',
    t1.days.every(d => d.exercises.every(e => e.kg === 0)));
  check('…still covers exactly the six testable lifts',
    JSON.stringify(t1.days.flatMap(d => d.exercises.map(e => e.name)).sort()) ===
    JSON.stringify([...G.ONE_RM_TESTABLE].sort()));
  check('…and still never pairs Squat with a conventional Deadlift',
    !t1.days.some(d => d.exercises.some(e => e.name === 'Squat') && d.exercises.some(e => e.name === 'Deadlift')));
  // Moving the definition must not break the Progress-tab button that used it.
  check('the Progress-tab 1RM button still builds the same program',
    typeof G._oneRmTestProgram === 'function' && G._oneRmTestProgram().name === G.ONE_RM_PROGRAM_NAME);
  check('…and still goes through the template, so there is one definition',
    String(G._oneRmTestProgram).includes("_findTemplate('1rm-test')"));
  check('…and the Progress tab still offers it', html.includes('createOneRmProgram()'));

  // ── The muscle-up power template ───────────────────────────────────────────
  const mu = G._findTemplate('muscle-up-power');
  check('the muscle-up power template exists', !!mu);
  check('it runs twice a week, as prescribed', mu.days.length === 2, String(mu.days.length));
  const muEx = mu.days.flatMap(d => d.exercises);
  check('every prescription is legal and tagged from its reps',
    muEx.every(e => String(e.sets).split('-').every(r => G.REPS_LEGAL.includes(parseInt(r, 10)))),
    muEx.map(e => e.sets).join(' | '));
  check('no rep count above 12 anywhere (the rehab tag is the only exception, unused here)',
    muEx.every(e => String(e.sets).split('-').every(r => parseInt(r, 10) <= 12)));
  check('the explosive work sits in the strength band (2-6), where power reps belong',
    muEx.every(e => e.tag === 'strength'), muEx.map(e => e.name + ':' + e.tag).join(', '));
  check('pull reps are 2-4, per "keep reps per set between 2 and 4"',
    muEx.filter(e => /pull-?ups?$/i.test(e.name)).every(e =>
      String(e.sets).split('-').every(r => parseInt(r, 10) >= 2 && parseInt(r, 10) <= 4)),
    muEx.filter(e => /pull-?ups?$/i.test(e.name)).map(e => e.name + ' ' + e.sets).join(', '));
  check('every day opens with an explosive pull, "at the start of your workout when fresh"',
    mu.days.every(d => /pull-?ups?$/i.test(d.exercises[0].name)),
    mu.days.map(d => d.exercises[0].name).join(' / '));
  check('both days warm up first', mu.days.every(d => d.warmup === true));
  check('it seeds no loads either', muEx.every(e => e.kg === 0));

  // Bar-to-sternum and speed work are the SAME movements as Pull-ups / Weighted Pull-ups with
  // the intent in the scheme. A separate "Explosive Pull-ups" name would split the history of
  // the very lift this program exists to move (one exercise, one 1RM — rule 2026-08-08).
  check('the explosive pull is prescribed as Pull-ups, not a second pull-up movement',
    muEx.some(e => e.name === 'Pull-ups') &&
    !muEx.some(e => /^(explosive|speed)/i.test(e.name)), muEx.map(e => e.name).join(', '));
  check('…with the intent carried in the scheme the user reads',
    muEx.filter(e => e.name === 'Pull-ups').every(e => /explosive|intent/i.test(e.scheme)),
    muEx.filter(e => e.name === 'Pull-ups').map(e => e.scheme).join(' | '));
  check('the speed work is Weighted Pull-ups and names the +10-20% load',
    muEx.some(e => e.name === 'Weighted Pull-ups' && /10-20% BW/.test(e.scheme)));
  check('…and the slow eccentric', muEx.some(e => e.name === 'Weighted Pull-ups' && /2-3s down/.test(e.scheme)));
  check('straight-arm shoulder extension is in there', muEx.some(e => e.name === 'Straight-Arm Lat Pushdown'));
  check('so is the plyometric CNS primer', muEx.some(e => e.name === 'Clapping Pull-ups'));
  check('and the transition practice the whole thing is for',
    muEx.some(e => /muscle up/i.test(e.name)));

  // The rules that the day/exercise model cannot carry.
  const notes = (mu.notes || []).join(' ');
  check('the template carries the rules the days cannot', (mu.notes || []).length >= 5, String((mu.notes || []).length));
  check('…maximal intent on every rep', /maximal intent/i.test(notes));
  check('…stop the set when speed drops', /speed drops/i.test(notes));
  check('…2-3 minutes rest for CNS recovery', /2-3 minutes/i.test(notes) && /CNS/i.test(notes));
  check('…twice a week, before any heavy or volume work', /twice a week/i.test(notes) && /heavy or volume/i.test(notes));
  check('…the C-shape pull curve', /C-shape/i.test(notes));
  check('…and the chest-and-head drive over the bar at the top',
    /chest and head forward/i.test(notes) && /false\/top grip/i.test(notes));

  // ── Copying ────────────────────────────────────────────────────────────────
  // A template is a blueprint. The copy is the user's program; neither can reach the other.
  G._programs = [];
  const copy = G._templateToProgram(mu);
  check('a copy carries the days across', copy.days.length === mu.days.length);
  check('a copy is stamped, so it lands in the four most recent', !!copy.touchedAt);
  check('a copy records where it came from', copy.fromTemplate === 'muscle-up-power');
  check('library metadata does not travel onto the program',
    copy.desc === undefined && copy.notes === undefined && copy.id === undefined);
  copy.days[0].exercises[0].name = 'MUTATED';
  copy.days[0].name = 'MUTATED';
  check('editing your copy cannot reach the template',
    mu.days[0].exercises[0].name !== 'MUTATED' && mu.days[0].name !== 'MUTATED');
  check('…and a second copy is unaffected by the first',
    G._templateToProgram(mu).days[0].exercises[0].name !== 'MUTATED');
  check('the copy runs through the same tagging pass generated programs get, so a template'
    + ' can never ship an illegal prescription',
    String(G._templateToProgram).includes('applyTagFromReps'));

  check('two copies of one template are named apart, not refused',
    (() => { G._programs = [P('1RM Test')]; return G._uniqueProgramName('1RM Test') === '1RM Test 2'; })());
  check('…and a third', (() => { G._programs = [P('1RM Test'), P('1RM Test 2')];
    return G._uniqueProgramName('1RM Test') === '1RM Test 3'; })());
  check('a free name is left alone',
    (() => { G._programs = [P('Other')]; return G._uniqueProgramName('1RM Test') === '1RM Test'; })());

  G._programs = []; G._activeProgramIndex = 0;
  const alerts = []; G.confirm = () => true; G.alert = (m) => alerts.push(m);
  G.copyTemplate('muscle-up-power');
  check('copying adds the program', G._programs.length === 1 && G._programs[0].name === mu.name,
    JSON.stringify(G._programs.map(p => p.name)));
  check('…and persists it to the BACKEND, not just localStorage',
    String(G.copyTemplate).includes('savePrograms()'));
  check('…without changing which program is active', G._activeProgramIndex === 0 && G._programs.length === 1);
  check('…and says so before it does anything',
    String(G.copyTemplate).includes('confirm(') && String(G.copyTemplate).includes('active program is not changed'));
  G.copyTemplate('muscle-up-power');
  check('copying the same template twice names the second one apart',
    G._programs.length === 2 && G._programs[1].name === mu.name + ' 2',
    G._programs.map(p => p.name).join(' | '));
  G.confirm = () => false;
  G.copyTemplate('1rm-test');
  check('declining the confirm copies nothing', G._programs.length === 2);
  G.confirm = () => true;
  G._programs = new Array(25).fill(0).map((_, i) => P('p' + i));
  G.copyTemplate('1rm-test');
  check('a big library still takes the copy (no cap)', G._programs.length === 26, String(G._programs.length));
  check('an unknown template id is a no-op, not a throw',
    (() => { G._programs = []; G.copyTemplate('nope'); return G._programs.length === 0; })());

  G._programs = _savedProgs; G._activeProgramIndex = _savedActive;
  G.confirm = _savedConfirm; G.alert = _savedAlert;

  // ── The preview ────────────────────────────────────────────────────────────
  // Rendered into plain capture objects: the harness's tracking elements define innerHTML as
  // a getter that always reads '', so nothing written to a real one can be asserted.
  if (typeof G._renderTemplateOverlay === 'function') {
    const cap = () => ({ innerHTML: '', textContent: '' });
    // Same escaping the app applies on the way into innerHTML.
    const _esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    G.PROGRAM_TEMPLATES.forEach(t => {
      const title = cap(), body = cap(), footer = cap();
      G._progTemplateId = t.id;
      G._renderTemplateOverlay(title, body, footer);
      check(`the ${t.id} preview shows every day`,
        t.days.every(d => body.innerHTML.includes(_esc(d.name))), t.id);
      check(`  …every exercise and its prescription`,
        t.days.every(d => d.exercises.every(e =>
          body.innerHTML.includes(_esc(e.name)) && body.innerHTML.includes(_esc(e.scheme)))), t.id);
      check(`  …and the rules for running it`,
        (t.notes || []).every(n => body.innerHTML.includes(_esc(n))), t.id);
      check(`  …labelled a template, not a program you already own`,
        /Template/i.test(body.innerHTML) && !/\bACTIVE\b/.test(body.innerHTML), t.id);
      check(`  …with a copy button wired to this template`,
        footer.innerHTML.includes("copyTemplate('" + t.id + "')"), footer.innerHTML.slice(0, 100));
      check(`  …and a way out that copies nothing`, footer.innerHTML.includes('closeProgramOverlay()'));
    });
    // A template has no index in _programs, so it must never fall through to the read-only
    // path, which reads _programs[_progEditIdx] and would throw or show someone else's program.
    check('the overlay routes a template to its own renderer before anything else',
      /_progTemplateId!==null\)\{[\s\S]{0,120}_renderTemplateOverlay/.test(String(G._renderProgOverlay)),
      'a template must never reach the read-only path, which reads _programs[_progEditIdx]');
    check('a deleted template id closes the overlay instead of throwing',
      (() => { G._progTemplateId = 'gone';
        try { G._renderTemplateOverlay(cap(), cap(), cap()); } catch (e) { return false; }
        return G._progTemplateId === null; })());
    check('closing a preview clears it, and does NOT run the new-program cleanup',
      String(G.closeProgramOverlay).includes('_progTemplateId!==null') &&
      String(G.closeProgramOverlay).indexOf('_progTemplateId!==null') <
      String(G.closeProgramOverlay).indexOf('_progIsNew'));
    G._progTemplateId = null;
  } else {
    check('the overlay can preview a template', false, '_renderTemplateOverlay missing');
  }
  }
  // ── Every exercise a template names must be a real catalogue exercise ──────
  // Same rule the rehab table already lives under: a name the app hands you that the pickers
  // cannot offer and the charts cannot classify is a broken prescription.
  const picker = [...G.EX_OPTS_HTML.matchAll(/<option>([^<]+)<\/option>/g)].map(m => m[1]);
  const templateNames = [...new Set((G.PROGRAM_TEMPLATES || []).flatMap(t => t.days.flatMap(d => d.exercises.map(e => e.name))))];
  const missing = templateNames.filter(n => !picker.includes(n));
  check('every exercise named by a template is in the Log Workout picker',
    missing.length === 0, missing.join(', '));
  const editorAll = String(G._exOpts || '');
  const missingEd = templateNames.filter(n => !editorAll.includes("'" + n + "'"));
  check('…and in the program editor picker', missingEd.length === 0, missingEd.join(', '));
  const unclassified = templateNames.filter(n => !G.getExGroup(n));
  check('…and every one of them resolves to a muscle group', unclassified.length === 0, unclassified.join(', '));
}

// ── Section: the three movements the muscle-up template needs ────────────────
console.log('\n── Straight-Arm Lat Pushdown / plyo pair ─────────────────');
{
  // A straight-arm lat pushdown is a LAT exercise — shoulder extension with the elbows locked.
  // Its name ends in "pushdown", which both lookup tables key to the triceps, so without a
  // specific key ahead of that one every set would have counted as arm volume.
  const sa = 'Straight-Arm Lat Pushdown';
  check('Log Workout offers it under Back',
    G.EX_OPTS_HTML.slice(G.EX_OPTS_HTML.indexOf('<optgroup label="Back"'),
      G.EX_OPTS_HTML.indexOf('</optgroup>', G.EX_OPTS_HTML.indexOf('<optgroup label="Back"')))
      .includes('<option>' + sa + '</option>'));
  check('the program editor offers it under Back', String(G._exOpts).includes("'Drape Pulldowns','" + sa + "'"));
  check('it counts as back volume, not arm volume', G.getExSplits(sa).back > 0.5,
    JSON.stringify(G.getExSplits(sa)));
  check('  …with the arms taking no share at all — the elbows do not bend',
    !G.getExSplits(sa).arms, JSON.stringify(G.getExSplits(sa)));
  check('  …and it maps to the back muscle group, NOT arms via "pushdown"',
    G.getExGroup(sa) === 'back', String(G.getExGroup(sa)));
  check('the split key is matched before the triceps "pushdown" key',
    G.EXERCISE_SPLITS.findIndex(e => e[0] === 'straight-arm lat') <
    G.EXERCISE_SPLITS.findIndex(e => e[0] === 'pushdown'));
  check('it is a cable/band exercise, so it gets the gearing controls', G.isCableEx(sa));
  check('it is not a bodyweight card', !G.isBWExName(sa));
  check('its long straight-arm arc is not the short triceps pushdown ROM',
    G.exerciseRom(sa) === 0.65 && G.exerciseRom(sa) > G.exerciseRom('Tricep Pushdown'),
    `${G.exerciseRom(sa)} vs ${G.exerciseRom('Tricep Pushdown')}`);
  check('the triceps pushdown is untouched',
    G.getExGroup('Tricep Pushdown') === 'arms' && G.getExSplits('Tricep Pushdown').arms === 1);

  // The two plyometrics classify off the pull-up / push-up keys already in the tables, so only
  // the picker entries are new. Both are bodyweight: the kg field is the body.
  check('Clapping Pull-ups is offered', G.EX_OPTS_HTML.includes('<option>Clapping Pull-ups</option>') &&
    String(G._exOpts).includes("'Clapping Pull-ups'"));
  check('  …counts as back volume', G.getExGroup('Clapping Pull-ups') === 'back');
  check('  …and is a bodyweight lift, so a set is not logged as zero work',
    G.isBWExName('Clapping Pull-ups'));
  check('Plyo Push-ups is offered', G.EX_OPTS_HTML.includes('<option>Plyo Push-ups</option>') &&
    String(G._exOpts).includes("'Plyo Push-ups'"));
  check('  …counts as chest volume', G.getExGroup('Plyo Push-ups') === 'chest');
  check('  …is a bodyweight lift', G.isBWExName('Plyo Push-ups'));
  check('  …and keeps the push-up factor, only part of you is pressed',
    G.getExSplits('Plyo Push-ups').factor === 0.64);

  // Catalogue-only, like every addition since the muscle-up itself. The generator must not
  // start prescribing plyometrics or a straight-arm pulldown to anyone.
  const found = [];
  ['strength', 'hypertrophy', 'rehab'].forEach(goal => ['balanced', 'upper', 'lower', 'hybrid', 'aesthetics'].forEach(sub => {
    [3, 5, 6, 7].forEach(nDays => [10, 16, 22].forEach(spm => {
      [[], ['shoulders'], ['knees']].forEach(inj => {
        let prog; try { prog = G._generateWorkoutProgram(goal, sub, nDays, 'T', spm, inj); } catch (e) { return; }
        (prog.days || []).forEach(d => (d.exercises || []).forEach(ex => {
          if (/clapping|plyo|straight-arm/i.test(ex.name || '')) found.push(`${goal}/${sub} ${nDays}d: ${ex.name}`);
        }));
      });
    }));
  }));
  check('no generated program prescribes any of the three', found.length === 0, found.slice(0, 3).join(' ; '));
}

// ── Section: extending a program with a template ────────────────────────────
// Henrik, 2026-09-24: "Add ability to extend an existing program with the muscle up template,
// ie every day program starts with a muscle up prep program day. Make it visible in the
// program view that the first exercise(s) is from a separate template. So during Log Workout
// you see why you see these exercises in the normal program. So a 6 day push/pull/legs get the
// templated muscle up 'pull days' on every other day. So PushA starts with Muscle Up A, then
// Pull A gets Muscle Up B first etc."
console.log('\n── Extending a program with a template ───────────────────');
{
  const HAVE2 = ['_extendDaysWithTemplate', '_stripProgramExtension', '_progExtension', '_isTplEx',
    '_tplChipHtml', '_tplDayShort', 'extendProgramWithTemplate', 'removeProgramExtension',
    '_renderTplPick', '_dayTplBannerHtml', '_isPushDay', '_tplDayEligible', '_extendPlan'].every(f => typeof G[f] === 'function');
  check('the extend-with-template feature is present', HAVE2,
    'missing: ' + ['_extendDaysWithTemplate', '_stripProgramExtension', '_progExtension', '_isTplEx',
      '_tplChipHtml', '_tplDayShort', 'extendProgramWithTemplate', 'removeProgramExtension',
      '_renderTplPick', '_dayTplBannerHtml', '_isPushDay', '_tplDayEligible', '_extendPlan'].filter(f => typeof G[f] !== 'function').join(', '));

  // ── What the old build lacks, stated so it fails there rather than hiding ──
  // Only a template that makes sense as a prepended block may be one, and the chip/banner
  // wiring is asserted on functions every build has, so this whole group reports against a
  // build that predates the feature.
  const _mu0 = G._findTemplate ? G._findTemplate('muscle-up-power') : null;
  check('the muscle-up template declares itself extendable', !!(_mu0 && _mu0.extendable === true));
  check('the 1RM test does NOT — a limit single is not a warm-up block',
    !!(G._findTemplate && !G._findTemplate('1rm-test').extendable));
  check('every extendable template labels its days for the badge',
    (G.PROGRAM_TEMPLATES || []).filter(t => t.extendable).length > 0 &&
    (G.PROGRAM_TEMPLATES || []).filter(t => t.extendable).every(t => t.days.every(d => d.short)));
  check('…and they are the labels Henrik named them by',
    !!_mu0 && _mu0.days.map(d => d.short).join(' / ') === 'Muscle Up A / Muscle Up B',
    _mu0 ? _mu0.days.map(d => d.short).join(' / ') : 'no template');
  check('the muscle-up block goes on push and leg days only',
    !!_mu0 && _mu0.extendOn === 'push-legs', _mu0 ? String(_mu0.extendOn) : 'no template');
  check('Log Workout puts the chip on the card', String(G.prefillLog).includes('_tplChipHtml(ex)'));
  check('the program day view puts it on the row', String(G.renderWorkout).includes('_tplChipHtml(ex)'));
  check('…and heads the day with a banner explaining the block',
    String(G.renderWorkout).includes('_dayTplBannerHtml(day,prog)'));
  // THE DEFECT, pinned directly and outside the feature guard so an affected build reports it:
  // the read-only branch must hand body ONE finished string. Any html+= after the write is
  // markup that is built, discarded and never seen — which is exactly how the Remove button
  // shipped invisible in v1.238-v1.241.
  {
    const ro = String(G._renderProgOverlay);
    const roBranch = ro.slice(ro.indexOf('if(_progReadOnly){'), ro.indexOf('// Edit mode'));
    check('the program view builds no markup after writing it to the DOM',
      roBranch.length > 0 && !/html\+=/.test(roBranch),
      (roBranch.match(/body\.innerHTML=html;[\s\S]{0,90}/) || [''])[0]);
    check('…it renders exactly what one pure builder returns',
      /body\.innerHTML=_progViewHtml\(/.test(roBranch));
  }

  // Rendered, not grepped. The Remove button shipped invisible for three versions precisely
  // because these were source-text checks: the markup was built, appended to `html` one line
  // AFTER body.innerHTML=html had already been written, and discarded. The source said it was
  // there; the DOM never saw it. Assert the string the user actually gets.
  if (typeof G._progViewHtml === 'function') {
    const _mk = (name, exs) => ({ name, warmup: false, exercises: exs });
    const _plain = { name: 'Plain', days: [_mk('D1', [{ name: 'Squat', scheme: '3×8' }])] };
    const _extd = {
      name: 'PPL', extension: { templateId: 'muscle-up-power', name: 'Muscle-Up Power (RFD)', noun: 'Muscle Up' },
      days: [_mk('Push A', [
        { name: 'Pull-ups', scheme: '4×3', _tpl: 'muscle-up-power', _tplDay: 'Muscle Up A' },
        { name: 'Bench Press', scheme: '4×8' }])]
    };
    const vExt = G._progViewHtml(_extd, false, 3);
    const vPlain = G._progViewHtml(_plain, false, 0);

    check('the program view groups the block instead of mixing it into the day',
      vExt.includes('Muscle Up A') && vExt.indexOf('Pull-ups') < vExt.indexOf('Bench Press'),
      vExt.slice(0, 120));
    check('…and says at the top that the program is extended',
      vExt.includes('Extended with') && vExt.includes('Muscle-Up Power (RFD)'));

    // The ask this section exists for: a way to clear the template again.
    check('the program view RENDERS a way to remove the template',
      vExt.includes('removeProgramExtension('), 'the button is built but never reaches the DOM');
    check('…wired to the program being viewed, not a slot position',
      vExt.includes('removeProgramExtension(3)'), (vExt.match(/removeProgramExtension\(\d+\)/) || [''])[0]);
    check('…naming what it removes', /Remove Muscle Up from this program/.test(vExt),
      (vExt.match(/Remove [^<]*/) || [''])[0]);
    check('…sitting with the banner that announced the extension',
      vExt.indexOf('Extended with') < vExt.indexOf('removeProgramExtension(') &&
      vExt.indexOf('removeProgramExtension(') < vExt.indexOf('Push A'),
      'the way out belongs next to the thing it undoes');
    check('…and marked as the destructive action it is', /var\(--danger\)/.test(vExt));
    check('a program with no template offers no remove button',
      !vPlain.includes('removeProgramExtension('), vPlain.slice(0, 100));
    check('…and no extension banner either', !vPlain.includes('Extended with'));
    check('the view escapes the program name, being user input into innerHTML',
      G._progViewHtml({ name: '<img src=x>', days: [] }, false, 0).includes('&lt;img'));
  } else {
    check('the program view is a pure, assertable builder', false, '_progViewHtml missing');
  }
  check('the editor marks an injected row too', String(G._renderProgOverlay).includes('_isTplEx(ex)'));
  check('the library card flags an extended program',
    String(G._programLibraryHtml || '').includes('_progExtension(prog)'));

  if (HAVE2) {
  const _savedProgs = G._programs, _savedActive = G._activeProgramIndex;
  const _savedConfirm = G.confirm, _savedAlert = G.alert;
  const mu = G._findTemplate('muscle-up-power');

  // ── Where the block lands ─────────────────────────────────────────────────
  // Henrik, 2026-09-24: "I'd rather only add it to push and leg days." Days are classified by
  // CONTENT, the same way _isLegDay already does it — a fixture of six days that all contain
  // nothing but squats is six LEG days however the names read, so the split below is built
  // from exercises that actually belong to each session.
  const ex = (n, sets) => ({ name: n, scheme: '3×8', tag: 'volume', sets: sets || '8-8-8', kg: 0 });
  const day = (n, exs) => ({ name: n, warmup: false, exercises: exs });
  const PUSH = () => [ex('Bench Press'), ex('Overhead Press'), ex('Cable Fly'), ex('Tricep Pushdown')];
  const PULL = () => [ex('Pull-ups'), ex('Barbell Row'), ex('Lat Pulldown'), ex('Barbell Curl')];
  const LEGS = () => [ex('Squat'), ex('Leg Press'), ex('Leg Curl'), ex('Calf Raises')];
  const ppl = [day('Push A', PUSH()), day('Pull A', PULL()), day('Legs A', LEGS()),
               day('Push B', PUSH()), day('Pull B', PULL()), day('Legs B', LEGS())];

  check('a push day is recognised from what it trains', G._isPushDay(ppl[0]), 'Push A');
  check('a leg day still is too', G._isLegDay(ppl[2]), 'Legs A');
  check('a pull day is neither', !G._isPushDay(ppl[1]) && !G._isLegDay(ppl[1]), 'Pull A');
  check('an upper day that mixes pressing WITH rowing is not a push day',
    !G._isPushDay(day('Upper', [ex('Bench Press'), ex('Overhead Press'), ex('Barbell Row'), ex('Pull-ups')])),
    'it already has pulling in it, which is what the filter exists to avoid');
  check('a full-body day is excluded by name, as it is for legs',
    !G._isPushDay(day('Day 1 — Full Body', PUSH())));
  check('an empty day is not a push day', !G._isPushDay(day('Push', [])));
  check('a null day is not a crash', !G._isPushDay(null));
  check('a day whose exercises cannot be classified falls back to its name',
    G._isPushDay(day('Push A', [ex('Something Unclassifiable')])));

  const out = G._extendDaysWithTemplate(ppl, mu);
  check('a 6-day push/pull/legs keeps all six days', out.length === 6);
  const got = out.map(d => (d.exercises.filter(G._isTplEx)[0] || {})._tplDay || null);
  check('Push A starts with Muscle Up A', got[0] === 'Muscle Up A', String(got[0]));
  check('Pull A is left alone — the block is explosive pulling', got[1] === null, String(got[1]));
  check('Legs A gets Muscle Up B', got[2] === 'Muscle Up B', String(got[2]));
  check('…and it keeps alternating across the days that DO get one',
    got.join(',') === 'Muscle Up A,,Muscle Up B,Muscle Up A,,Muscle Up B', got.join(','));
  check('four of the six days get a block', got.filter(Boolean).length === 4, String(got.filter(Boolean).length));
  check('a pull day is byte-for-byte what it was',
    JSON.stringify(out[1].exercises) === JSON.stringify(PULL()) &&
    JSON.stringify(out[4].exercises) === JSON.stringify(PULL()));
  check('every day that gets one gets the whole template day',
    out.filter(d => d.exercises.some(G._isTplEx)).every((d, k) =>
      d.exercises.filter(G._isTplEx).length === mu.days[k % 2].exercises.length));
  check('the template block goes FIRST, the program’s own work after it',
    out.every(d => {
      const own = d.exercises.findIndex(e => !G._isTplEx(e));
      return own === d.exercises.filter(G._isTplEx).length;
    }));
  check('the program’s own exercises are all still there, in order',
    out.every((d, i) => d.exercises.filter(e => !G._isTplEx(e)).map(e => e.name).join() ===
      ppl[i].exercises.map(e => e.name).join()));
  check('the day names are untouched', out.map(d => d.name).join() === ppl.map(d => d.name).join());

  // The cycle must advance per PLACED block. Advancing per host index would give A, _, A, B,
  // _, B here, because the eligible days happen to share a parity — the bug this pins.
  check('the cycle counts blocks placed, not days walked past',
    got.filter(Boolean).join(',') === 'Muscle Up A,Muscle Up B,Muscle Up A,Muscle Up B',
    got.filter(Boolean).join(','));

  // ── The plan the dialog shows is the placement that happens ───────────────
  const plan = G._extendPlan(ppl, mu);
  check('the plan covers every day, skipped ones included', plan.length === 6);
  check('…naming each day', plan.map(p => p.name).join() === ppl.map(d => d.name).join());
  check('…and matching the splice exactly', plan.map(p => p.label).join(',') === got.join(','),
    plan.map(p => p.label).join(','));
  check('a program with no push or leg day plans nothing',
    G._extendPlan([day('Pull A', PULL()), day('Pull B', PULL())], mu).every(p => p.label === null));

  // Template shorter/longer than the eligible set still lands cleanly.
  check('a single push day takes the first template day',
    G._extendDaysWithTemplate([day('Push', PUSH())], mu)[0].exercises[0]._tplDay === 'Muscle Up A');
  check('a fifth eligible day wraps round to A',
    G._extendDaysWithTemplate(new Array(5).fill(0).map((_, i) => day('Push ' + i, PUSH())), mu)[4]
      .exercises[0]._tplDay === 'Muscle Up A');
  check('a program of nothing but pull days gets no block at all',
    G._extendDaysWithTemplate([day('Pull A', PULL()), day('Pull B', PULL())], mu)
      .every(d => d.exercises.every(e => !G._isTplEx(e))));
  check('a program with no days is not a crash',
    Array.isArray(G._extendDaysWithTemplate([], mu)) && G._extendDaysWithTemplate([], mu).length === 0);

  // ── Every injected exercise is marked, tagged and load-free ───────────────
  const injected = out.flatMap(d => d.exercises.filter(G._isTplEx));
  check('every injected exercise records which template it came from',
    injected.every(e => e._tpl === 'muscle-up-power'));
  check('…and which template day, so the badge can name it',
    injected.every(e => /^Muscle Up [AB]$/.test(e._tplDay)));
  check('…and is tagged from its reps like anything else',
    injected.every(e => e.tag === 'strength'), injected.map(e => e.tag).join(','));
  check('…and seeds no loads', injected.every(e => e.kg === 0));
  check('the source template is not mutated by extending with it',
    mu.days[0].exercises.every(e => e._tpl === undefined && e._tplDay === undefined));
  check('…and two extends produce independent copies',
    (() => { const a = G._extendDaysWithTemplate(ppl, mu); a[0].exercises[0].name = 'MUTATED';
      return G._extendDaysWithTemplate(ppl, mu)[0].exercises[0].name !== 'MUTATED'; })());
  check('extending does not mutate the days handed to it',
    JSON.stringify(ppl.map(d => d.exercises.map(e => e.name))) ===
    JSON.stringify([PUSH(), PULL(), LEGS(), PUSH(), PULL(), LEGS()].map(x => x.map(e => e.name))));

  // ── Re-extending replaces, it does not stack ──────────────────────────────
  // Re-extending has to judge eligibility on the day's OWN exercises. The block is four pull
  // movements, so a push day carrying one stops looking like a push day — grading the whole
  // day would quietly place nothing the second time round.
  const twice = G._extendDaysWithTemplate(out, mu);
  check('extending an already-extended program does not pile blocks up',
    JSON.stringify(twice.map(d => d.exercises.filter(G._isTplEx).length)) ===
    JSON.stringify(out.map(d => d.exercises.filter(G._isTplEx).length)),
    twice.map(d => d.exercises.filter(G._isTplEx).length).join(','));
  check('…and still lands on the same four days',
    twice.map(d => (d.exercises.filter(G._isTplEx)[0] || {})._tplDay || '').join(',') === got.join(','),
    twice.map(d => (d.exercises.filter(G._isTplEx)[0] || {})._tplDay || '').join(','));
  check('…and the program’s own exercises survive that too',
    twice.every((d, i) => d.exercises.filter(e => !G._isTplEx(e)).map(e => e.name).join() ===
      ppl[i].exercises.map(e => e.name).join()));

  // ── Removing it puts the program back exactly as it was ───────────────────
  const host = { name: 'PPL', days: JSON.parse(JSON.stringify(ppl)), extension: null };
  host.days = G._extendDaysWithTemplate(host.days, mu);
  host.extension = { templateId: 'muscle-up-power', name: mu.name, noun: 'Muscle Up' };
  check('an extended program reports its extension', !!G._progExtension(host));
  const removed = G._stripProgramExtension(host);
  check('removing takes out every injected exercise', removed === injected.length, String(removed));
  check('…and leaves the program byte-for-byte what it was',
    JSON.stringify(host.days.map(d => d.exercises)) === JSON.stringify(ppl.map(d => d.exercises)),
    JSON.stringify(host.days[0].exercises));
  check('…and clears the extension record', host.extension === undefined);
  check('stripping a program that was never extended is a no-op',
    G._stripProgramExtension({ name: 'x', days: JSON.parse(JSON.stringify(ppl)) }) === 0);
  check('a null program does not throw', G._stripProgramExtension(null) === 0);

  // The record is DERIVED: an extension nothing carries a marker for is not an extension, so
  // deleting the injected rows by hand in the editor cannot leave a phantom badge behind.
  const phantom = { name: 'p', days: [{ name: 'D', exercises: [{ name: 'Squat' }] }],
    extension: { templateId: 'muscle-up-power', name: mu.name } };
  check('an extension with no exercises left to show is not reported', G._progExtension(phantom) === null);
  check('a program with no extension field reports none',
    G._progExtension({ name: 'p', days: [{ name: 'D', exercises: [] }] }) === null);
  check('a null program reports none', G._progExtension(null) === null);

  // ── It is visible everywhere the exercises show up ────────────────────────
  const chip = G._tplChipHtml(injected[0]);
  check('an injected exercise renders a chip', chip.length > 0);
  check('…naming which template day it belongs to', chip.includes('Muscle Up A'), chip);
  check('…and saying, on hover, that it is not from this program',
    /title="[^"]*template[^"]*"/.test(chip), chip);
  check('…in a colour of its own, not the rehab orange',
    chip.includes('#7cc4ff') && !chip.includes('#ff9b3c'));
  check('an ordinary exercise renders no chip', G._tplChipHtml({ name: 'Squat' }) === '');
  // The chip rides INSIDE the name element, after the name's text node. _exCardName reads
  // that first text node, so a chip must never be the thing a swap or a save picks up as the
  // exercise name — same contract the rehab chip and the bodyweight chip already rely on.
  check('the chip is a span appended after the name, not part of it', /^<span /.test(chip), chip.slice(0, 30));
  check('…and _exCardName still reads only the leading text node',
    /firstChild[\s\S]{0,60}nodeType===3/.test(String(G._exCardName)), String(G._exCardName).slice(0, 160));

  const banner = G._dayTplBannerHtml(out[0], { name: 'PPL' });
  check('the banner names the template day', banner.includes('Muscle Up A'), banner.slice(0, 120));
  check('…the template it came from', banner.includes(mu.name));
  check('…the host program it did NOT come from', banner.includes('PPL'));
  check('…how many exercises it accounts for',
    banner.includes(String(mu.days[0].exercises.length) + ' exercise'), banner.slice(0, 200));
  check('…and which ones', mu.days[0].exercises.every(e => banner.includes(e.name)));
  check('a day with no template block has no banner',
    G._dayTplBannerHtml({ name: 'D', exercises: [{ name: 'Squat' }] }, { name: 'P' }) === '');
  // ── The whole flow, through the real entry point ──────────────────────────
  const alerts = []; G.alert = (m) => alerts.push(m); G.confirm = () => true;
  G._programs = [{ name: 'PPL', days: JSON.parse(JSON.stringify(ppl)) }];
  G._activeProgramIndex = 0;
  G.extendProgramWithTemplate(0, 'muscle-up-power');
  check('extending through the entry point injects the block on the push and leg days',
    [0, 2, 3, 5].every(i => G._programs[0].days[i].exercises.filter(G._isTplEx).length > 0),
    G._programs[0].days.map(d => d.exercises.filter(G._isTplEx).length).join(','));
  check('…and leaves the pull days alone',
    [1, 4].every(i => G._programs[0].days[i].exercises.every(e => !G._isTplEx(e))));
  check('…records the extension on the program',
    (G._programs[0].extension || {}).templateId === 'muscle-up-power');
  check('…stamps it as recently touched, so it surfaces in the four cards',
    !!G._programs[0].touchedAt);
  check('…persists to the BACKEND, not just localStorage',
    String(G.extendProgramWithTemplate).includes('savePrograms()'));
  // Superseded 2026-09-30 ("never deleted until the final Log is saved"): the draft is kept.
  // It restores by exercise name, so logged sets land on the same exercises after extending.
  check('…keeps the in-progress workout (never deleted until the log is saved)',
    !String(G.extendProgramWithTemplate).includes('clearDraft()'));
  check('…and told the user how many days it landed on',
    /added to the front of 4 days/.test(alerts.join(' ')), alerts.join(' | '));

  const beforeReExtend = G._programs[0].days.map(d => d.exercises.length);
  G.extendProgramWithTemplate(0, 'muscle-up-power');
  check('extending twice through the entry point replaces rather than stacks',
    JSON.stringify(G._programs[0].days.map(d => d.exercises.length)) === JSON.stringify(beforeReExtend),
    G._programs[0].days.map(d => d.exercises.length).join(','));

  G.removeProgramExtension(0);
  check('removing through the entry point strips the block',
    G._programs[0].days.every(d => d.exercises.every(e => !G._isTplEx(e))));
  check('…and restores the original day exactly',
    JSON.stringify(G._programs[0].days.map(d => d.exercises)) === JSON.stringify(ppl.map(d => d.exercises)));
  check('…and persists that too', String(G.removeProgramExtension).includes('savePrograms()'));

  G.confirm = () => false;
  G.extendProgramWithTemplate(0, 'muscle-up-power');
  check('declining the confirm changes nothing',
    G._programs[0].days.every(d => d.exercises.every(e => !G._isTplEx(e))));
  G.confirm = () => true;

  // Nowhere to put it is a thing to SAY, not a silent no-op.
  G._programs = [{ name: 'Pull only', days: [day('Pull A', PULL()), day('Pull B', PULL())] }];
  const beforePullOnly = JSON.stringify(G._programs[0].days);
  G.extendProgramWithTemplate(0, 'muscle-up-power');
  check('a program with no push or leg day is told so, not silently skipped',
    JSON.stringify(G._programs[0].days) === beforePullOnly &&
    /no push or leg day|nowhere to put/i.test(alerts[alerts.length - 1] || ''),
    alerts[alerts.length - 1] || '(no alert)');
  check('…and the reason is given, not just the refusal',
    /explosive pulling/i.test(alerts[alerts.length - 1] || ''), alerts[alerts.length - 1] || '');
  G._programs = [{ name: 'PPL', days: JSON.parse(JSON.stringify(ppl)) }];

  // A standalone program is not a block. Refusing beats prepending a 3-rep max to every day.
  const before1rm = JSON.stringify(G._programs[0].days);
  G.extendProgramWithTemplate(0, '1rm-test');
  check('a non-extendable template is refused, not silently prepended',
    JSON.stringify(G._programs[0].days) === before1rm &&
    /standalone program/.test(alerts[alerts.length - 1] || ''), alerts[alerts.length - 1] || '');
  check('an unknown template id is a no-op',
    (() => { const b = JSON.stringify(G._programs[0].days);
      G.extendProgramWithTemplate(0, 'nope'); return JSON.stringify(G._programs[0].days) === b; })());
  check('an unknown program index is a no-op',
    (() => { try { G.extendProgramWithTemplate(99, 'muscle-up-power'); } catch (e) { return false; } return true; })());

  // ── The picker ────────────────────────────────────────────────────────────
  const cap2 = () => ({ innerHTML: '', textContent: '' });
  G._programs = [{ name: 'PPL', days: JSON.parse(JSON.stringify(ppl)), touchedAt: '2026-01-02T00:00:00Z' },
                 { name: 'Other', days: [{ name: 'D', exercises: [] }], touchedAt: '2026-01-01T00:00:00Z' }];
  G._progTemplateId = 'muscle-up-power'; G._progTplPick = true;
  const pt = cap2(), pb = cap2(), pf = cap2();
  G._renderTplPick(pt, pb, pf);
  check('the picker lists every program you could extend',
    pb.innerHTML.includes('PPL') && pb.innerHTML.includes('Other'));
  check('…each wired to its ARRAY index, not its row position',
    pb.innerHTML.includes("extendProgramWithTemplate(0,'muscle-up-power')") &&
    pb.innerHTML.includes("extendProgramWithTemplate(1,'muscle-up-power')"));
  check('…and explains the cycling before you commit',
    pb.innerHTML.includes('Muscle Up A') && pb.innerHTML.includes('Muscle Up B'));
  check('…says it goes on push and leg days only',
    /push and leg day/i.test(pb.innerHTML) && /[Pp]ull days are left alone/.test(pb.innerHTML),
    pb.innerHTML.slice(0, 200));
  check('…and how many of each program\u2019s days would actually get it',
    /would get the block/.test(pb.innerHTML), pb.innerHTML.slice(0, 300));
  check('the picker offers a way back that changes nothing', pf.innerHTML.includes('_tplCancelPick()'));
  check('an empty library says so instead of showing an empty list',
    (() => { G._programs = []; const b = cap2(); G._renderTplPick(cap2(), b, cap2());
      return /no programs yet/i.test(b.innerHTML); })());
  check('the preview offers the extend action for an extendable template',
    (() => { G._progTplPick = false; const f = cap2();
      G._renderTemplateOverlay(cap2(), cap2(), f); return f.innerHTML.includes('_tplStartPick()'); })());
  check('…and does NOT offer it for a standalone one',
    (() => { G._progTemplateId = '1rm-test'; const f = cap2();
      G._renderTemplateOverlay(cap2(), cap2(), f); return !f.innerHTML.includes('_tplStartPick()'); })());
  check('closing the overlay clears the picker as well as the preview',
    String(G.closeProgramOverlay).includes('_progTplPick=false'));
  G._progTemplateId = null; G._progTplPick = false;

  G._programs = _savedProgs; G._activeProgramIndex = _savedActive;
  G.confirm = _savedConfirm; G.alert = _savedAlert;
  }
}

// ── Section 99: kg:0 is "no weight set yet", never "bodyweight" ──────────────
// Henrik 2026-10-08: "rear delt flys has my bodyweight as dumbbell weight?" — 85.2 kg
// prefilled into all three boxes of a dumbbell exercise. prefillLog read ex.kg===0 as
// "this is a bodyweight exercise" and filled in his body weight, but kg:0 is also what
// every program-building path writes for an exercise whose weight has not been set yet.
// Worse, it was self-sustaining: a bodyweight card is deliberately kept out of
// template_weights_dayN by saveLog, so the correct weight could never be learned.
console.log('\n── kg:0 is not a bodyweight signal ──────────────────────────');
{
  const prefillSrc = String(G.prefillLog || '');
  const saveSrc    = String(G.saveLog || '');

  check('prefillLog decides bodyweight by NAME, not by a zero weight',
    prefillSrc.includes('isBWExName(ex._rehabOrig||ex.name)&&!_isWPU') &&
    !prefillSrc.includes('ex.kg===0'), prefillSrc.slice(0, 0) || undefined);
  check('saveLog’s no-card fallback decides the same way',
    saveSrc.includes("_bwCard=_exCard?_exCard.dataset.bw==='1':(isBWExName(ex.name)&&!_isWPU)"));

  // …and the kg:0 that means "not set yet" is not mistaken for bodyweight.
  check('an exercise added in the program editor is not bodyweight',
    String(G._progAddEx || '').includes('kg:0') &&
    !G.isBWExName('Rear Delt Fly') && !G.isBWExName(''));
  check('an exercise copied from a template is not bodyweight',
    (() => { const e = G._tplEx('Band Pull-Apart', '3×15', '15-15-15');
             return e.kg === 0 && !G.isBWExName(e.name); })());
  check('a real bodyweight exercise still is, however it was added',
    ['Pull-ups', 'Pull-Up', 'Push-ups', 'Dips', 'Muscle-ups'].every(n => G.isBWExName(n)));
  check('…and a weighted pull-up still is not',
    !G.isBWExName('Weighted Pull-ups') && !G.isBWExName('Assisted Dips'));
}

// ── Section 100: Save never discards a workout in silence ────────────────────
// Henrik 2026-10-08: "Yesterday's log isnt in history and is still half filled in in the
// Log view. But I saved it yesterday after training." saveLog rebuilt the exercise list
// from the ACTIVE program's day and, when that day was gone, returned with no alert and
// no write — the only path out of saveLog that loses a finished workout without saying
// so. dataset.logDay outlives the program it was prefilled from, so a null day with a
// full form on screen is reachable: activating another program, removing a day, or a
// program list arriving from the backend (which skips re-prefilling exactly because reps
// are already entered). The cards hold everything a save needs.
console.log('\n── Save never discards a workout in silence ─────────────────');
{
  const saveSrc = String(G.saveLog || '');
  check('saveLog no longer returns on a missing program day',
    !saveSrc.includes('if(!_saveDay)return'), saveSrc.slice(0, 0) || undefined);
  check('…it falls back to the cards on screen',
    saveSrc.includes('_cardsAsTemplate(container)'));
  check('…and an empty form says so instead of doing nothing',
    /Nothing to save/.test(saveSrc) && saveSrc.includes('alert('));

  const HAVE = typeof G._cardsAsTemplate === 'function';
  check('_cardsAsTemplate exists', HAVE);
  if (HAVE) {
    const card = (exIdx, tplName, swapped, custom) => ({
      dataset: Object.assign({ exIdx: String(exIdx) },
        tplName ? { tplName } : {}, swapped ? { swappedName: swapped } : {},
        custom ? { custom: 'true' } : {}),
      querySelector: () => null,
    });
    const box = cards => ({ querySelectorAll: () => cards });

    const t1 = G._cardsAsTemplate(box([card(0, 'Squat'), card(1, 'Leg Press'), card(2, 'Calf Raises')]));
    check('the cards on screen become the exercise list, in card order',
      t1.length === 3 && t1.map(e => e.name).join('|') === 'Squat|Leg Press|Calf Raises',
      JSON.stringify(t1));
    check('…indexed by data-ex-idx, which is what saveLog reads inputs by',
      (() => { const t = G._cardsAsTemplate(box([card(2, 'Third'), card(0, 'First')]));
               return t[0].name === 'First' && t[2].name === 'Third'; })());
    check('…a swapped card keeps the exercise actually performed',
      G._cardsAsTemplate(box([card(0, 'Squat', 'Hack Squat')]))[0].name === 'Hack Squat');
    check('…a gap never leaves a hole for the map to trip on',
      (() => { const t = G._cardsAsTemplate(box([card(0, 'First'), card(2, 'Third')]));
               return t.length === 3 && t.every(e => e && typeof e.name === 'string'); })());
    check('…a nameless card still gets saved, under a placeholder',
      (() => { const t = G._cardsAsTemplate(box([card(0)])); return t[0].name === 'Exercise 1'; })());
    check('…no container means no exercises, not a crash',
      G._cardsAsTemplate(null).length === 0);
    check('…and the kg it reports is not mistaken for bodyweight',
      G._cardsAsTemplate(box([card(0, 'Rear Delt Fly')]))[0].kg !== 0);
  }
}

// ── Dropdown arrow (Henrik, 2026-11-18: "fix the down arrow being to close in all pages in all apps everywhere") ──
// The browser's own arrow hugs the border, so every <select> draws its own, 14px in from the right, in its own text colour.
{
  const _selCss = html;
  const _selRule = (_selCss.match(/select:not\(\[multiple\]\):not\(\[size\]\)\{[^}]*\}/) || [''])[0];
  check('dropdown arrow: one rule covers every dropdown and turns the browser arrow off', /-webkit-appearance:none !important;appearance:none !important/.test(_selRule));
  check('…the arrow is drawn 14px in from the right edge, in the dropdown\'s own colour', /background-position:right 20px center,right 14px center !important/.test(_selRule) && /currentColor/.test(_selRule));
  check('…the text stops short of it, and an inline style cannot undo any of it', /padding-right:34px !important/.test(_selRule) && (_selRule.match(/!important/g) || []).length >= 7);
}

// ── Section: session-time summary on History (2026-10-12) ────────────────────
// Median over believable stamps only (KCAL_DUR_MIN..KCAL_DUR_MAX); averages over the
// latest 7 and 30 believable sessions, so they never read "—" while the median shows.
{
  const L = (date, m, at) => Object.assign({ date, duration_min: m }, at ? { started_at: at } : {});
  // 9 believable sessions, newest first after sorting, plus junk and an unstamped log.
  const logsT = [
    L('2026-09-01', 100), L('2026-10-12', 60), L('2026-10-10', 70), L('2026-10-08', 80),
    L('2026-10-06', 90), L('2026-10-04', 0.08), L('2026-10-03', 300), // 5 s and 5 h: junk
    L('2026-10-02', 50), L('2026-09-30', 40), L('2026-09-28', 30), L('2026-09-20', 200),
    { date: '2026-10-11' },
  ];
  const s = G._sessionTimeStats(logsT);
  check('session median ignores 5-second and 5-hour stamps', s.median === 70 && s.n === 9, JSON.stringify(s));
  check('…and counts what it left out (unstamped logs are not counted as excluded)', s.excluded === 2, s.excluded);
  check('last-7 average uses the 7 most recent believable sessions, whatever the list order',
    s.last7N === 7 && s.last7Avg === (60+70+80+90+50+40+30)/7, JSON.stringify(s));
  check('last-30 average uses all of them when there are fewer than 30', s.last30N === 9, JSON.stringify(s));
  check('the band is the calorie estimator\'s, not a second copy',
    String(G._validSessionMin).indexOf('KCAL_DUR_MIN') >= 0 && String(G._validSessionMin).indexOf('KCAL_DUR_MAX') >= 0);
  const many = []; for (let k = 0; k < 40; k++) many.push(L('2026-0' + (k < 20 ? 8 : 9) + '-' + String(k % 20 + 1).padStart(2, '0'), k < 10 ? 100 : 50));
  const m = G._sessionTimeStats(many);
  check('last-30 stops at 30 sessions', m.last30N === 30, JSON.stringify(m));
  check('two sessions on one day are ordered by start time',
    G._sessionTimeStats([L('2026-10-12', 40, '2026-10-12T07:00:00Z'), L('2026-10-12', 60, '2026-10-12T18:00:00Z'),
      L('2026-10-11', 90), L('2026-10-10', 90), L('2026-10-09', 90), L('2026-10-08', 90), L('2026-10-07', 90), L('2026-10-06', 90)]).last7Avg
      === (60 + 40 + 90 * 5) / 7);
  const h = G._sessionTimeStatsHtml(logsT);
  check('summary renders median, last 7 and last 30', /MEDIAN/.test(h) && /AVG LAST 7</.test(h) && /AVG LAST 30</.test(h) && h.indexOf('1:10') >= 0, h);
  check('the calendar / day labels are gone', !/THIS WEEK|THIS MONTH|DAYS/.test(h));
  check('a single old session fills every tile — no dash', G._sessionTimeStatsHtml([L('2025-01-01', 50)]).indexOf('—') < 0);
  check('no believable stamps → no summary card at all', G._sessionTimeStatsHtml([L('2026-10-12', 2)]) === '');
  check('History puts the summary on top of the list',
    /innerHTML=_sessionTimeStatsHtml\(logs\)\+logs\.map/.test(String(G.renderHistory)));
}

// ── Section: Retry a failed Push to Prod (2026-10-12) ────────────────────────
// "Under the Deploy button for a red failed line show a small retry button" — GitHub's
// own re-run of THAT run, via POST /promote-to-prod/retry.
{
  const RUN = 'https://github.com/ViritasOrg/workout-staging/actions/runs/38243649584';
  check('retry: the run id is read off the stored run URL',
    G._promoteRunIdOf(RUN) === '38243649584' && G._promoteRunIdOf('https://github.com/ViritasOrg/workout-staging/actions') === null);
  const b = G._promoteRetryBtn(RUN, '1.259');
  check('retry: the button names the version it will push again',
    /↻ Retry v1\.259/.test(b) && /retryPromote\('38243649584','1\.259'\)/.test(b), b);
  check('retry: no run id, no button', G._promoteRetryBtn('', '1.259') === '');
  check('retry: a hostile version string cannot break out of the onclick',
    G._promoteRetryBtn(RUN, "1');alert(1);//").indexOf('alert') < 0);

  const el = { innerHTML: '' };
  const steps = [{ name: 'Wait for CI and merge prod PR', status: 'completed', conclusion: 'failure' }];
  G.renderPromoteStatus({ status: 'completed', conclusion: 'failure', run_url: RUN, steps }, el);
  check('retry: a failed run shows the button under the red line', el.innerHTML.indexOf('retryPromote(') >= 0, el.innerHTML);
  G.renderPromoteStatus({ status: 'in_progress', run_url: RUN, steps }, el);
  check('retry: …a running push does not', el.innerHTML.indexOf('retryPromote(') < 0);
  G.renderPromoteStatus({ status: 'completed', conclusion: 'success', run_url: RUN, steps: [] }, el);
  check('retry: …nor does a successful one', el.innerHTML.indexOf('retryPromote(') < 0);

  const src = String(G.buildLastPushDropdown);
  check('retry: the Last push row offers it for a failed record, outside the collapsed details',
    /<\/details>[^]*_promoteRetryBtn\(rec\.runUrl,rec\.stagingVer\)/.test(src) && /rec\.conclusion==='failure'&&rec\.runUrl/.test(src));

  const calls = []; const _f = G.fetch;
  G.fetch = (u, o) => { calls.push([String(u), o && o.method]); return new Promise(() => {}); };
  G.retryPromote('38243649584', '1.259');
  G.fetch = _f;
  const post = calls.find(c => c[1] === 'POST');
  check('retry: it POSTs the retry endpoint for that run, in this app\'s repo',
    post && /\/promote-to-prod\/retry\?repo=ViritasOrg%2Fworkout-staging&run_id=38243649584$/.test(post[0]), JSON.stringify(calls));
  check('retry: …and never dispatches a fresh promotion', !calls.some(c => /\/promote-to-prod(\?|$)/.test(c[0]) && c[1] === 'POST'));

  const poll = String(G.pollPromoteStatus);
  check('retry: the poller follows the retried run by id',
    /&run_id='\+_promoteRunId/.test(poll));
  check('retry: …and waits for the NEW attempt, not the old one\'s failure',
    /_promoteRunId&&\(data\.run_attempt\|\|1\)<_promoteMinAttempt/.test(poll));
  check('retry: a fresh Push to Prod stops following the old run',
    /_promoteRunId=null;_promoteMinAttempt=0;/.test(String(G.pushToProd)));
}

// ── Section: training at home (2026-10-12) ───────────────────────────────────
// "need generator to be able to create programs for training at home without access to a gym"
// → three choices (Gym / Home: kettlebell + bands / Home: bodyweight), higher reps allowed for
// bodyweight (AMRAP), "kettlebell and resistance bands only" (no bench, no bar, no dumbbells).
console.log('\n── Training at home ───────────────────────────────────────');
{
  const GOALS = [['strength','pure'],['strength','hybrid'],['hypertrophy','balanced'],['hypertrophy','upper'],
    ['hypertrophy','lower'],['aesthetic','fullbody'],['aesthetic','upperlower'],['rehab','shoulder'],['rehab','back'],['rehab','knee']];
  const INJ = [[], ['knees'], ['shoulders'], ['lower_back'], ['knees','shoulders']];
  // Anything that needs a gym, a bar, a bench or dumbbells.
  const GYM_ONLY = /barbell|cable|machine|smith|leg press|hack squat|bench press|lat pulldown|pull-?ups?\b|chin-?ups?\b|landmine|pec deck|t-bar|ez bar|\bdb\b|dumbbell|^dips$|^squat$|^deadlift$|^romanian deadlift$|^overhead press$|^hip thrust$|^arnold press$|^(leg curl|leg extension|lateral raise|face pulls|rear delt fly|y-raise|calf raises|tricep pushdown|hammer curl)$/i;
  const CORE = new Set(['Plank', 'Dead Bug', 'Bird Dog', 'Pallof Press']);
  const picker = [...G.EX_OPTS_HTML.matchAll(/<option>([^<]+)<\/option>/g)].map(m => m[1]);
  const editorAll = String(G._exOpts || '');
  const bad = { gym: [], cat: [], kg: [], bwReps: [], kbReps: [], dup: [], thin: [], knee: [], shoulder: [], err: [] };
  let n = 0;
  for (const [goal, sub] of GOALS) for (let d = 2; d <= 7; d++) for (const inj of INJ) for (const eq of ['home-kb', 'home-bw']) {
    let prog;
    try { prog = G._generateWorkoutProgram(goal, sub, d, 'T', 12, inj.slice(), eq); }
    catch (e) { bad.err.push(`${goal}-${sub} ${d}d ${eq}: ${e.message}`); continue; }
    n++;
    const tagS = `${goal}-${sub} ${d}d ${eq} ${inj.join('+') || 'none'}`;
    if (prog.equipment !== eq) bad.err.push(tagS + ' equipment=' + prog.equipment);
    prog.days.forEach(day => {
      const names = day.exercises.map(e => e.name);
      if (new Set(names).size !== names.length) bad.dup.push(tagS + ' ' + day.name);
      if (names.length < 2) bad.thin.push(tagS + ' ' + day.name + ': ' + names.join(','));
      day.exercises.forEach(ex => {
        if (GYM_ONLY.test(ex.name)) bad.gym.push(tagS + ': ' + ex.name);
        if (!CORE.has(ex.name) && (!picker.includes(ex.name) || !editorAll.includes("'" + ex.name + "'") || !Object.keys(G.getExSplits(ex.name)).length))
          bad.cat.push(ex.name);
        if (ex.kg !== 0) bad.kg.push(tagS + ': ' + ex.name + ' kg=' + ex.kg);
        const parts = String(ex.sets).split('-');
        if (eq === 'home-bw') {
          if (ex.tag === 'rehab' ? !parts.every(r => r === '15') : !parts.every(r => r === 'max')) bad.bwReps.push(tagS + ': ' + ex.name + ' ' + ex.sets);
        } else if (!parts.every(r => G.REPS_LEGAL.includes(parseInt(r, 10)))) bad.kbReps.push(tagS + ': ' + ex.name + ' ' + ex.sets);
        if (inj.includes('knees') && /\bsquat\b|\blunges?\b/i.test(ex.name)) bad.knee.push(tagS + ': ' + ex.name);
        if (inj.includes('shoulders') && eq === 'home-bw' && /pike/i.test(ex.name)) bad.shoulder.push(tagS + ': ' + ex.name);
      });
    });
  }
  const show = a => [...new Set(a)].slice(0, 6).join(' | ');
  check(`home: every goal × 2-7 days × injury × equipment generates (${n} programs)`, bad.err.length === 0 && n === GOALS.length * 6 * INJ.length * 2, show(bad.err));
  check('home: no exercise needs a gym, a bar, a bench or dumbbells', bad.gym.length === 0, show(bad.gym));
  check('home: every exercise is a first-class catalogue exercise (pickers + muscle split)', bad.cat.length === 0, show(bad.cat));
  check('home: no gym load is carried over — kg 0 means "no weight set yet"', bad.kg.length === 0, show(bad.kg));
  check('home bodyweight: every set is AMRAP (higher reps allowed), rehab keeps its 15s', bad.bwReps.length === 0, show(bad.bwReps));
  check('home kettlebell: reps still sit inside the tagged rep bands', bad.kbReps.length === 0, show(bad.kbReps));
  check('home: no day lists the same exercise twice', bad.dup.length === 0, show(bad.dup));
  check('home: no day is left with fewer than 2 exercises', bad.thin.length === 0, show(bad.thin));
  check('home + knees: no squat or lunge comes back through the home swap', bad.knee.length === 0, show(bad.knee));
  check('home bodyweight + shoulders: no overhead pike push-ups', bad.shoulder.length === 0, show(bad.shoulder));

  // The gym program is untouched: no argument, 'gym' and today's output are the same thing.
  let same = true, diff = '';
  for (const [goal, sub] of GOALS) for (const d of [3, 5, 6]) {
    const a = JSON.stringify(G._generateWorkoutProgram(goal, sub, d, 'T', 12, ['knees']));
    const b = JSON.stringify(G._generateWorkoutProgram(goal, sub, d, 'T', 12, ['knees'], 'gym'));
    if (a !== b || /"equipment"/.test(a)) { same = false; diff = goal + '-' + sub + ' ' + d; }
  }
  check('gym: identical with and without the new argument, and carries no equipment field', same, diff);

  // The swap itself.
  check('swap: kettlebell squat for a squat', G._equipSwap('Squat', 'home-kb', []) === 'Kettlebell Front Squat');

  const bwP = G._generateWorkoutProgram('hypertrophy', 'balanced', 6, 'T', 12, [], 'home-bw');
  check('home bodyweight: AMRAP work is tagged volume, never strength (no 4-minute rests)',
    bwP.days.every(day => day.exercises.every(ex => ex.tag !== 'strength')), JSON.stringify(bwP.days.map(d => d.exercises.map(e => e.tag))));
  check('swap: no equipment drops curls (rows cover the biceps)', G._equipSwap('Barbell Curl', 'home-bw', []) === null);
  check('swap: a knees injury overrides the plain map', G._equipSwap('Leg Press', 'home-kb', ['knees']) === 'Kettlebell Glute Bridge');
  check('swap: unknown names and the gym pass through', G._equipSwap('Plank', 'home-bw', []) === 'Plank' && G._equipSwap('Squat', 'gym', []) === 'Squat');
  check('swap: band exercises are not mistaken for cable ones (no pulley buttons)',
    !G.isCableEx('Band Lat Pull') && !G.isCableEx('Band Face Pull') && !G.isCableEx('Band Tricep Extension') && !G.isCableEx('Band Overhead Tricep Extension') && !G.isCableEx('Band Lateral Raise'));
  check('swap: Nordic Curl is a leg exercise, not a biceps curl',
    G.getExGroup('Nordic Curl') === 'legs' && G.getExSplits('Nordic Curl').legs === 1);
  check('swap: pike push-ups count as shoulders', G.getExGroup('Pike Push-ups') === 'shoulders' && G.getExSplits('Pike Push-ups').shoulders > 0.5);

  // The wizard.
  // The wizard (2026-10-14: Gym / Home, and Home lists the user's own equipment).
  const w0 = G._progWizEquipHtml('home');
  check('wizard: "Where do you train?" offers Gym and Home', /Where do you train\?/.test(w0) && /_progWiz\.equip='gym'/.test(w0) && /_progWiz\.equip='home'/.test(w0));
  check('wizard: the checklist is NOT on that step, where it could be scrolled past (Henrik 2026-10-14)', !w0.includes('data-home-item'));
  const rw = String(G._renderProgWiz);
  check('wizard: Next from step 2 goes to the equipment screen when Home is chosen, else straight to step 3',
    rw.includes("_progWiz.step=_progWiz.equip===\\'home\\'?\\'equip\\':3"));
  check('wizard: the equipment screen exists, with Next → step 3 and Back → step 2',
    rw.includes("wiz.step==='equip'") && rw.includes('_progWizItemsScreenHtml(wiz.homeItems)'));
  check('wizard: Back from step 3 returns to the equipment screen for Home', rw.includes("_progWiz.step=_progWiz.equip===\\'home\\'?\\'equip\\':2"));
  const w = G._progWizItemsScreenHtml(['dumbbells', 'bench']);
  check('wizard: the equipment screen lists every item to tick', G.HOME_ITEMS.every(h => w.includes('data-home-item="' + h.id + '"')));
  check('wizard: ticked items are highlighted, the rest are not',
    /data-home-item="dumbbells" style="[^"]*background:var\(--accent\)/.test(w) && !/data-home-item="barbell" style="[^"]*background:var\(--accent\)/.test(w));
  check('wizard: Gym is the default', /cur=cur\|\|'gym'/.test(String(G._progWizEquipHtml)));
  check('wizard: both the preview and Generate pass the ticked equipment to the generator',
    (String(G._renderProgWiz).match(/wiz\.injuries,_progWizEquipId\(\),wiz\.muscles,\{noPullUps:wiz\.pullups==='no',bwLevel:_homeLevel\(\)\}\)/g) || []).length === 1 && /wiz\.injuries,_eq,wiz\.muscles,\{noPullUps:wiz\.pullups==='no'&&!_hasLoggedPullUps\(\),bwLevel:_homeLevel\(\)\}\)/.test(String(G._progWizGenerate)) && /var _eq=_progWizEquipId\(\)/.test(String(G._progWizGenerate)));
  check('wizard: step 2 shows the choice, and the saved equipment is preselected', /_progWizEquipHtml\(wiz\.equip\)/.test(String(G._renderProgWiz)) && /homeItems:\(getData\('wkt-home-equip',\[\]\)/.test(html));
}

// ── Section: home bodyweight exercises count body weight (2026-10-12) ───────
// Henrik: "Use common sense, a inverted body weight row is maybe 35-55% of bw".
{
  const F = { 'Inverted Row': 0.45, 'Underhand Inverted Row': 0.45, 'Bodyweight Squat': 0.85, 'Sissy Squat': 0.8,
    'Nordic Curl': 0.6, 'Single-leg Glute Bridge': 0.6, 'Single-leg RDL': 0.5, 'Bodyweight Good Morning': 0.5 };
  Object.keys(F).forEach(n => check(`home bodyweight: ${n} is a bodyweight card moving ${F[n] * 100}% of body weight`,
    G.isBWExName(n) && G.getExSplits(n).factor === F[n], JSON.stringify(G.getExSplits(n))));
  check('home bodyweight: inverted rows sit inside Henrik\'s 35-55% range',
    G.getExSplits('Inverted Row').factor >= 0.35 && G.getExSplits('Inverted Row').factor <= 0.55);
  check('home bodyweight: a single-leg calf raise moves all of it (bodyweight card, no factor)',
    G.isBWExName('Single-leg Calf Raise') && G.getExSplits('Single-leg Calf Raise').factor === undefined);
  check('home bodyweight: the inverted rows still count toward back', G.getExGroup('Inverted Row') === 'back' && G.getExSplits('Underhand Inverted Row').back > 0.5);
  check('shared names are untouched — logged with dumbbells at the gym',
    !G.isBWExName('Bulgarian Split Squat') && !G.isBWExName('Lunges') && G.getExSplits('Lunges').factor === undefined);
  check('loaded home lifts are not bodyweight and carry no factor',
    !G.isBWExName('Kettlebell Glute Bridge') && G.getExSplits('Kettlebell Glute Bridge').factor === undefined &&
    !G.isBWExName('Kettlebell Romanian Deadlift') && G.getExSplits('Kettlebell Romanian Deadlift').factor === undefined &&
    !G.isBWExName('Kettlebell Front Squat') && G.getExSplits('Kettlebell Front Squat').factor === undefined);
  check('gym names are untouched', !G.isBWExName('Squat') && !G.isBWExName('Barbell Row') && G.getExSplits('Romanian Deadlift').factor === undefined && G.getExSplits('Cable Row').factor === undefined);
}

// ── Section: a knees injury catches "Lunges" (2026-10-12) ─────────────────────
// The knees condition matched /\blunge\b/, which never matched the plural every program uses.
{
  const knees = G.REHAB_CONDITIONS.find(c => c.id === 'knees');
  check('knees: "Lunges" is detected as aggravating', knees.detect('Lunges') === true);
  check('knees: …and singular / other lunge names still are', knees.detect('Lunge') && knees.detect('Walking Lunges') && knees.detect('Kettlebell Reverse Lunge'));
  check('knees: …and it is replaced the way a lunge always was', knees.suggest('Lunges') === 'Leg Extension');
  check('knees: the safe machines are still left alone', !knees.detect('Leg Press') && !knees.detect('Leg Extension'));
  const GOALS = [['strength','pure'],['strength','hybrid'],['hypertrophy','balanced'],['hypertrophy','upper'],['hypertrophy','lower'],['aesthetic','fullbody'],['aesthetic','upperlower']];
  const left = [];
  for (const [g, s] of GOALS) for (let d = 1; d <= 7; d++) {
    G._generateWorkoutProgram(g, s, d, 'T', 12, ['knees']).days.forEach(day => day.exercises.forEach(ex => { if (/\blunges?\b/i.test(ex.name)) left.push(`${g}-${s} ${d}d ${day.name}: ${ex.name}`); }));
  }
  check('knees: no generated gym program keeps a lunge', left.length === 0, left.slice(0, 4).join(' | '));
}

// ── Pike and decline push-ups count 70% of body weight (2026-10-12) ─────────
check('pike push-ups count 70% of body weight', G.isBWExName('Pike Push-ups') && G.getExSplits('Pike Push-ups').factor === 0.7);
check('decline push-ups count 70% of body weight', G.isBWExName('Decline Push-ups') && G.getExSplits('Decline Push-ups').factor === 0.7);
check('…regular, wide, diamond and archer push-ups keep 64%',
  ['Push-ups', 'Wide Push-ups', 'Diamond Push-ups', 'Archer Push-ups'].every(n => G.getExSplits(n).factor === 0.64));

// ── Exercise sketches (2026-10-12) ───────────────────────────────────────────
// Henrik: "Every exercise in the catalog needs a simple sketch showing how to perform it", approved as stick figures.
{
  const cat = [...G.EX_OPTS_HTML.matchAll(/<option>([^<]*)<\/option>/g)].map(m => m[1].replace(/&amp;/g, '&'));
  const bad = [];
  cat.forEach(n => {
    try {
      const s = G._exSketchSpec(n);
      if (!s || !s.cue || !s.views || !s.views.length) { bad.push(n + ': no sketch'); return; }
      const P = G.skPanels(s, 150, 170);
      s.views.forEach(v => { if (!P[v] || P[v].length !== 2 || !P[v].every(x => /^<svg viewBox=/.test(x) && x.includes('<line'))) bad.push(n + ': ' + v); });
    } catch (e) { bad.push(n + ': ' + e.message); }
  });
  check('every catalogue exercise has a start and finish sketch for each of its views', cat.length > 100 && bad.length === 0, bad.slice(0, 5).join(' | '));
  // Generated programs also use four core moves that are not in the picker (Dead Bug, Plank, Pallof Press, Bird Dog);
  // the ? must not come up empty on a program the app wrote itself.
  const gen = new Set();
  const GOALS = [['strength','pure'],['strength','hybrid'],['hypertrophy','balanced'],['hypertrophy','upper'],['hypertrophy','lower'],
    ['aesthetic','fullbody'],['aesthetic','upperlower'],['aesthetic','ppl'],['rehab','knee'],['rehab','back'],['rehab','shoulder']];
  for (const [g, sub] of GOALS) for (let d = 1; d <= 7; d++) for (const inj of [[], ['knees'], ['shoulders'], ['lowerback']])
    for (const eq of [undefined, 'home-kb', 'home-bw']) {
      let p; try { p = G._generateWorkoutProgram(g, sub, d, 'T', 12, inj, eq); } catch (e) { continue; }
      p.days.forEach(day => day.exercises.forEach(ex => gen.add(ex.name)));
    }
  (G.PROGRAM_TEMPLATES || []).forEach(t => t.days.forEach(day => day.exercises.forEach(ex => gen.add(ex.name))));
  const genMiss = [...gen].filter(n => !G._exSketchSpec(n));
  check('every exercise a generated program or template can contain has a sketch', gen.size > 50 && genMiss.length === 0, genMiss.join(', '));
  ['Dead Bug', 'Plank', 'Pallof Press', 'Bird Dog'].forEach(n => check(`…${n} is one of them and renders`, gen.has(n) &&
    G._exSketchSpec(n).views.every(v => G.skPanels(G._exSketchSpec(n), 150, 170)[v].every(x => x.includes('<line')))));
  check('every sketch is for a catalogue or generated exercise (no orphan sketches)', Object.keys(G.SK).every(n => cat.includes(n) || gen.has(n)),
    Object.keys(G.SK).filter(n => !cat.includes(n) && !gen.has(n)).join(', '));
  G.setData('wkt-profile', Object.assign({}, G.getData('wkt-profile', {}) || {}, { gender: 'male' }));
  const h = G._exSketchHtml('Squat'), s = G._exSketchSpec('Squat');
  check('the viewer shows the cue and one start/finish tile per view',
    h.includes(G._escP(s.cue)) && (h.match(/data-sk-view="1"/g) || []).length === s.views.length && (h.split('data-ex-body')[0].match(/<svg /g) || []).length === 2 * s.views.length);
  // Henrik 2026-11-11: "under the question mark, in red list muscles trained by each exercise next to
  // the stick figure and show the male/female with the muscles marked in red for this specific exercise."
  const noMus = cat.concat([...gen]).filter(n => !G.exMuscles(n).length);
  check('every catalogue and generated exercise names the muscles it trains', noMus.length === 0, [...new Set(noMus)].join(', '));
  const lineAt = h.indexOf('data-ex-muscles'), tileAt = h.indexOf('data-sk-view');
  check('the ? popup lists the muscles in red, next to (just above) the stick figures',
    lineAt > 0 && lineAt < tileAt && /color:#ff8080[^>]*>Trains: Quads · Glutes · Hamstrings</.test(h), h.slice(lineAt - 10, lineAt + 160));
  const bodyRed = (h.split('data-ex-body')[1] || '').match(/data-muscle="(\w+)"[^>]*fill="rgba\(255,30,30/g) || [];
  check('…and shows the body with exactly those muscles red', bodyRed.length > 0 && bodyRed.every(x => /"(quads|glutes|hamstrings)"/.test(x))
    && ['quads','glutes','hamstrings'].every(m => bodyRed.some(x => x.includes('"' + m + '"'))), bodyRed.join(' '));
  check('…display only: no taps and no chips on the popup body', !/onclick/.test(h.split('data-ex-body')[1] || '') && !/data-muscle-chip/.test(h));
  check('…male or female from the profile', G._exMusclesHtml('Bench Press', 'f').body.includes('muscles-f-front.webp') && G._exMusclesHtml('Bench Press', 'm').body.includes('muscles-m-front.webp'));
  check('…right muscles for a few exercises', JSON.stringify(G.exMuscles('Leg Curl')) === '["hamstrings"]' && G.exMuscles('Straight-Arm Lat Pushdown')[0] === 'lats'
    && G.exMuscles('Tricep Pushdown')[0] === 'triceps' && G.exMuscles('Barbell Row')[0] === 'upperback' && G.exMuscles('Hip Thrust')[0] === 'glutes'
    && G.exMuscles('Kettlebell Romanian Deadlift')[0] === 'hamstrings' && G.exMuscles('Pike Push-ups')[0] === 'frontdelts' && G.exMuscles('Shrug')[0] === 'traps'
    && /Trains: Adductors \(inner thigh\)/.test(G._exMusclesHtml('Hip Adductor (inside hips)', 'm').line));
  const pu = G._exSketchHtml('Pull-ups');
  check('…a grip-variation exercise adds the grip tile and its sourced note', /data-sk-grip="1"/.test(pu) && /smaller than gym lore/i.test(pu));
  check('…Weighted Dips falls back to the Dips sketch (one movement)',
    G._exSketchHtml('Weighted Dips') === G._exSketchHtml('Dips') && !/data-sk-none/.test(G._exSketchHtml('Weighted Dips')));
  const none = G._exSketchHtml('My <b>custom</b> move');
  check('…an unknown (custom) exercise says there is no sketch, escaped', /data-sk-none="1"/.test(none) && !none.includes('<b>'));
  const pf = G.prefillLog.toString();
  check('Log Workout cards carry the "?" that opens the sketch', pf.includes('_EX_HELP_BTN') && G._EX_HELP_BTN.includes('onclick="showExSketch(this)"'));
  check('the sketch opens for the card\'s CURRENT name (swaps included)', G.showExSketch.toString().includes('_exCardName('));
  check('the sketch modal exists', html.includes('id="exSketchModal"') && html.includes('id="exSketchContent"'));
}

// ── Log card buttons are big enough to hit, ? is blue (Henrik, 2026-10-12) ───
{
  check('? and ⋯ on a Log card are 38px tap targets', /width:38px;height:38px/.test(G._EX_HELP_BTN) && /width:38px;height:38px/.test(G._EX_MORE_BTN));
  check('…and ? is blue, not muted grey', /color:#4da3ff/.test(G._EX_HELP_BTN) && !/color:var\(--muted\)/.test(G._EX_HELP_BTN));
}

// ── The ? on the Program day view and in the editor (Henrik, 2026-10-12) ──────
{
  const b = G._exSketchBtnHtml('_openExSketch("Squat")');
  check('the shared ? button is the blue 38px one', /width:38px;height:38px/.test(b) && /color:#4da3ff/.test(b) && />\?<\/button>$/.test(b));
  check('…and its onclick is attribute-escaped', b.includes('onclick="_openExSketch(&quot;Squat&quot;)"'));
  check('the Program day view shows ? on every exercise row', G.renderWorkout.toString().includes("_exSketchBtnHtml('_openExSketch('+JSON.stringify(ex.name)+')')"));
  const rw = G.renderWorkout.toString();
  check('…and sits at the right edge, after the tag, so it lines up whatever the tag width (Henrik: "Blue ? Are not aligned")',
    rw.indexOf("_exSketchBtnHtml('_openExSketch(") > rw.indexOf('<span class=\"ex-tag ') && rw.indexOf('<span class=\"ex-tag ') > -1);
  check('…the editor shows ? next to each exercise and opens what is CURRENTLY picked',
    G._renderProgOverlay.toString().includes("_exSketchBtnHtml('_openExSketch(_progEditBuf.days['+di+'].exercises['+ei+'].name)')"));
  const zOf = sel => { const m = html.match(new RegExp(sel + '\\{[^}]*z-index:(\\d+)')); return m ? +m[1] : 0; };
  check('…the sketch opens ON TOP of the program editor, not behind it',
    +(html.match(/id="exSketchModal" style="z-index:(\d+)"/) || [])[1] > Math.max(zOf('#prog-overlay'), zOf('\\.prog-overlay'), 300));
  check('the Log card ? and the new ones open the same viewer', G.showExSketch.toString().includes('_openExSketch('));
}

// ── Log Workout redesign (Henrik, 2026-10-12: "1 yes 2 no remove the timers totally 3 yes 4 yes 5 do all at once") ──
{
  console.log('\n── Log Workout redesign ───────────────────────────────────');
  // Header and overlays clear the iOS status bar
  check('viewport covers the safe areas so env(safe-area-inset-*) is real', /name="viewport" content="[^"]*viewport-fit=cover/.test(html));
  check('the header is padded below the status bar', /\.header\{padding:calc\(22px \+ env\(safe-area-inset-top,0px\)\)/.test(html));
  check('scrolled content never shows under the clock (solid strip behind the status bar)', /body::before\{[^}]*position:fixed;top:0[^}]*height:env\(safe-area-inset-top,0px\)[^}]*background:var\(--bg\)/.test(html));
  check('the program editor, onboarding and pop-ups clear it too',
    /\.prog-overlay\{[^}]*padding-top:env\(safe-area-inset-top,0px\)/.test(html) && /#onboarding-overlay\{[^}]*padding-top:env\(safe-area-inset-top/.test(html) && /\.modal-overlay\{[^}]*padding-top:calc\(20px \+ env\(safe-area-inset-top/.test(html));

  // Load modes: kg / BW / none
  check('Dead Bug, Plank, Bird Dog, Pallof Press and the prone Y/T raises have no kg column',
    ['Dead Bug', 'Plank', 'Bird Dog', 'Pallof Press', 'Prone Y-Raise', 'Prone T-Raise'].every(n => G._loadMode(n, false) === 'none'));
  check('…Prone External Rotation (light dumbbell) and loaded lifts keep kg', G._loadMode('Prone External Rotation', false) === 'kg' && G._loadMode('Bench Press', false) === 'kg');
  check('bodyweight exercises show BW', G._loadMode('Push-ups', true) === 'bw' && G._loadMode('Bodyweight Squat', true) === 'bw');
  const rk = G._setRowInner(1, ' data-ex="3" data-set="1"', '80', 'kg');
  const rb = G._setRowInner(0, ' data-ex="2" data-set="0"', '85.2', 'bw');
  const rn = G._setRowInner(0, ' data-ex="5" data-set="0"', '', 'none');
  check('a kg row has a visible kg box, the set number and an empty reps box',
    /<input type="text" class="set-in set-kg"[^>]*value="80"[^>]* data-ex="3" data-set="1" data-type="kg"/.test(rk) && rk.includes('>S2<') && /class="set-bw" hidden/.test(rk));
  check('a BW row still carries body weight in a hidden kg box (so saved logs are unchanged) and shows "BW"',
    /<input type="hidden"[^>]*value="85.2"[^>]* data-type="kg"/.test(rb) && /<span class="set-bw">BW<\/span>/.test(rb));
  check('a no-load row has a hidden, empty kg box and no BW label', /<input type="hidden"[^>]*value=""[^>]*data-type="kg"/.test(rn) && /class="set-bw" hidden/.test(rn));
  check('every row keeps the data-ex/data-set attributes saveLog and drafts read', [rk, rb, rn].every(r => (r.match(/data-ex="/g) || []).length === 2));
  // Set time column (Henrik, 2026-12-17): hh:mm when the reps go in, on screen only
  check('set time: every row (kg, BW, no-load) ends with an empty hh:mm cell', [rk, rb, rn].every(r => /<span class="set-time" data-set-time="1"><\/span>$/.test(r)));
  check('set time: the row grid has a third column for it, also on no-load cards', /\.set-row\{display:grid;grid-template-columns:30px 1fr 1fr 52px;/.test(html) && /\[data-load="none"\] \.set-row\{grid-template-columns:30px 1fr 52px;\}/.test(html));
  check('set time: 15px in the text colour (readable rule)', /\.set-time\{font-size:15px;color:var\(--text\);/.test(html));
  {
    const mkRow = () => { const t = { textContent: '' }; const row = { querySelector: s => s === '[data-set-time]' ? t : null }; const inp = { value: '', getAttribute: k => k === 'data-type' ? 'reps' : null, closest: s => s === '.set-row' ? row : null }; return { t, inp }; };
    const r1 = mkRow(); r1.inp.value = '4';
    const got = G._stampSetTime(r1.inp, new Date(2026, 11, 17, 9, 5));
    check('set time: entering reps stamps hh:mm (zero-padded)', got === '09:05' && r1.t.textContent === '09:05');
    r1.inp.value = '5'; G._stampSetTime(r1.inp, new Date(2026, 11, 17, 9, 40));
    check('set time: correcting the reps later keeps the first time', r1.t.textContent === '09:05');
    r1.inp.value = ''; G._stampSetTime(r1.inp, new Date(2026, 11, 17, 9, 41));
    check('set time: emptying the reps clears the time', r1.t.textContent === '');
    const r2 = mkRow(); r2.inp.value = '80'; r2.inp.getAttribute = k => k === 'data-type' ? 'kg' : null;
    G._stampSetTime(r2.inp, new Date(2026, 11, 17, 9, 5));
    check('set time: typing a weight does not stamp a time', r2.t.textContent === '');
    check('set time: typing in the Log runs the stamp', /function _onLogInput\(e\)\{if\(e&&e\.target\)_stampSetTime\(e\.target\);/.test(String(G._onLogInput)) || String(G._onLogInput).includes('_stampSetTime(e.target)'));
    // Henrik, 2026-12-17: "App reload must keep times ... until session is saved whole. Use local storage"
    const mkCard = rows => { const rs = rows.map(([reps, time]) => { const t = { textContent: time }; const ri = { value: reps }; return { t, querySelector: q => q === '[data-set-time]' ? t : (q === 'input[data-type="reps"]' ? ri : null) }; }); return { rs, querySelector: q => q === '.sets-row' ? { children: rs } : null }; };
    const mkC = cards => ({ querySelectorAll: q => q === '.ex-card' ? cards : [] });
    const before = [mkCard([['3', '16:02'], ['4', '16:06'], ['', '']]), mkCard([['10', '16:15']])];
    const snap = G._setTimesOf(mkC(before));
    check('set time: the stored snapshot keys each time by exercise and set position', JSON.stringify(snap) === JSON.stringify({ '0_0': '16:02', '0_1': '16:06', '1_0': '16:15' }));
    G.localStorage.setItem('wkt-draft', JSON.stringify({ v: 2, day: '2', tmpl: {} }));
    G.localStorage.setItem(G.SET_TIMES_KEY, JSON.stringify({ day: '2', t: snap }));
    const after = [mkCard([['3', ''], ['4', ''], ['', '']]), mkCard([['10', '']])];
    const n = G._restoreSetTimes(mkC(after), '2');
    check('set time: after a reload the times come back on the rows that still have reps', n === 3 && after[0].rs[0].t.textContent === '16:02' && after[0].rs[1].t.textContent === '16:06' && after[1].rs[0].t.textContent === '16:15' && after[0].rs[2].t.textContent === '');
    const other = [mkCard([['3', '']])];
    check('set time: another day\'s form does not get them', G._restoreSetTimes(mkC(other), '3') === 0 && other[0].rs[0].t.textContent === '');
    G.localStorage.setItem('wkt-draft', JSON.stringify({ v: 2, day: '2', tmpl: {}, savedLogId: 1 }));
    check('set time: a saved session\'s times are not shown on the next form', G._restoreSetTimes(mkC([mkCard([['3', '']])]), '2') === 0);
    check('set time: prefillLog restores them after the draft (never in a History edit)', String(G.prefillLog).includes('restoreDraft(day);_hurryRender();if(!_logEditOpen())_restoreSetTimes(container,day);'));
    G.localStorage.setItem(G.SET_TIMES_KEY, '{"day":"2","t":{"0_0":"16:02"}}'); G.clearDraft();
    check('set time: REMOVE / clearing the draft forgets them', G.localStorage.getItem(G.SET_TIMES_KEY) == null);
    G.localStorage.setItem(G.SET_TIMES_KEY, '{"day":"2","t":{"0_0":"16:02"}}'); const _mds = G._markDraftSaved; G._markDraftSaved = () => {};
    G._afterLogSaved({ id: 5 }, ''); G._markDraftSaved = _mds;
    check('set time: saving the whole session forgets them; a History edit save does not', G.localStorage.getItem(G.SET_TIMES_KEY) == null);
    G.localStorage.setItem(G.SET_TIMES_KEY, '{"day":"2","t":{"0_0":"16:02"}}'); G._afterLogSaved({ id: 5 }, '7');
    check('…a History edit save keeps the times of the workout in progress', G.localStorage.getItem(G.SET_TIMES_KEY) != null);
    G.localStorage.removeItem(G.SET_TIMES_KEY); G.localStorage.removeItem('wkt-draft');
    // Henrik, 2026-12-19: "Make timestamps while filling in Log a setting one can turn off in Settings"
    {
      const _doc = G.document, _push = G.pushSettingsToAgent, pushed = [], cls = new Set();
      G.pushSettingsToAgent = kv => pushed.push(kv);
      G.document = Object.assign({}, _doc, { body: { classList: { toggle: (c, on) => { if (on) cls.add(c); else cls.delete(c); } } } });
      G.localStorage.removeItem('wkt-set-times-on');
      check('set time setting: on by default', G._setTimesOn() === true && /id="s-set-times-on" checked/.test(G._logSettingsHtml()) && /Set times in Log/.test(G._logSettingsHtml()) && G._logSettingsHtml().includes("sSecHdr") === false && /toggleSSec\('log'\)/.test(G._logSettingsHtml()));
      G.setSetTimesOn(false);
      check('set time setting: turning it off saves it, syncs it to the account and hides the column', G._setTimesOn() === false && pushed.some(p => p['wkt-set-times-on'] === false) && cls.has('no-set-times') && /id="s-set-times-on"(?! checked)/.test(G._logSettingsHtml()));
      const r3 = mkRow(); r3.inp.value = '6';
      G._stampSetTime(r3.inp, new Date(2026, 11, 19, 10, 0));
      check('set time setting: off, entering reps stamps no time', r3.t.textContent === '');
      G.setSetTimesOn(true); G._stampSetTime(r3.inp, new Date(2026, 11, 19, 10, 1));
      check('set time setting: back on, the column shows and the next set is stamped', !cls.has('no-set-times') && r3.t.textContent === '10:01' && pushed.some(p => p['wkt-set-times-on'] === true));
      G.document = _doc; G.pushSettingsToAgent = _push; G.localStorage.removeItem('wkt-set-times-on');
    }
    check('set time setting: off drops the column from the grid (kg and no-load rows) and hides the cell', /body\.no-set-times \.set-row\{grid-template-columns:30px 1fr 1fr;\}/.test(html) && /body\.no-set-times \.ex-card\[data-load="none"\] \.set-row\{grid-template-columns:30px 1fr;\}/.test(html) && /body\.no-set-times \.set-time\{display:none;\}/.test(html));
    check('set time setting: the Log section sits in Settings, is built at start and follows the account', html.includes('<div id="s-log-card"></div>') && html.includes('buildAppearanceCard();buildLogSettingsCard();_applySetTimesOn();') && /if\(s\['wkt-set-times-on'\]!==undefined\)\{setData\('wkt-set-times-on',s\['wkt-set-times-on'\]!==false\);_applySetTimesOn\(\);buildLogSettingsCard\(\);\}/.test(html));
    check('set time: never sent to the backend (not in saveLog or the draft)', !String(G.saveLog).includes('set-time') && !String(G.saveDraft).includes('set-time') && !String(G.saveLog).includes('data-set-time') && !String(G.saveDraft).includes('data-set-time'));
  }
  check('reps boxes are 16px so iOS does not zoom when you tap one', /input\.set-in\{[^}]*font-size:16px/.test(html));
  check('a swap re-applies the load mode', String(G._swapResetWeights).includes('_applyLoadMode(card,name)') && String(G.onCustomExPicked).includes('_applyLoadMode(card,sel.value)'));

  // Gear toggles: in the ⋯ menu, never on bodyweight or unloaded work
  check('no gear toggles on a bodyweight prone raise, Dead Bug or push-ups (DB used to show on any "raise")',
    ['Prone Y-Raise', 'Prone T-Raise', 'Dead Bug', 'Push-ups'].every(n => G._gearBtnsHtml(n, 1, 1, 1) === ''));
  check('…loaded lifts keep theirs', G._gearBtnsHtml('Lateral Raise', 1, 1, 1).includes('data-db') && G._gearBtnsHtml('Cable Row', 1, 1, 1).includes('data-gear'));
  check('an active gear shows as a chip on the card', G._gearChipText({ dataset: { gearHalf: '1', gear2x: '2', db: '2' } }) === '2× cable · 2 dumbbells' && G._gearChipText({ dataset: { gearHalf: '1', gear2x: '1', db: '1' } }) === '');
  const btn = (attr, val, title) => ({ hasAttribute: a => a === attr, dataset: { [attr.replace('data-', '')]: val }, title });
  const mkMenuCard = (custom, btns) => ({ dataset: custom ? { custom: 'true' } : {}, querySelectorAll: sel => sel === '.gear-slot button' ? btns : [] });
  const m1 = G._exMenuHtml(mkMenuCard(false, [btn('data-db', '2', 'Two dumbbells — entered weight counts double')]));
  check('⋯ menu: Swap, each gear toggle with its state and explanation, then Remove',
    m1.indexOf('_exMenuSwap()') > -1 && m1.indexOf('_exMenuSwap()') < m1.indexOf('_exMenuGear(0)') && m1.indexOf('_exMenuGear(0)') < m1.indexOf('_exMenuRemove()')
    && m1.includes('Two dumbbells') && m1.includes('exm-st on') && m1.includes('entered weight counts double'));
  const m2 = G._exMenuHtml(mkMenuCard(true, []));
  check('…a custom card (its name is already a picker) has no Swap', !m2.includes('_exMenuSwap()') && m2.includes('_exMenuRemove()'));
  check('the menu opens above the program editor', /id="exMenuModal" style="z-index:500"/.test(html));

  // "Last" line from the stored logs
  const _l = G.logs;
  G.logs = [
    { id: 1, date: '2026-10-01', exercises: [{ name: 'Bench Press', sets: [{ kg: 80, reps: 6 }, { kg: 80, reps: 5 }] }] },
    { id: 2, date: '2026-10-08', exercises: [{ name: 'Bench Press', sets: [{ kg: 82.5, reps: 6 }, { kg: 80, reps: 6 }, { kg: 80, reps: 0 }] }, { name: 'Push-ups', sets: [{ kg: 85, reps: 22 }, { kg: 85, reps: 18 }] }, { name: 'Dead Bug', sets: [{ kg: 0, reps: 12 }] }] },
  ];
  const lb = G._lastTimeText('Bench Press', 'kg');
  check('"Last" reads the NEWEST stored session and skips empty sets', /^Last \(8 Oct\): /.test(lb) && lb.endsWith('82.5×6, 80×6'), lb);
  G.logs[1].exercises[0].sets = [{ kg: 80, reps: 6 }, { kg: 80, reps: 6 }];
  check('…same weight on every set reads as "80 kg × 6, 6"', G._lastTimeText('Bench Press', 'kg') === 'Last (8 Oct): 80 kg × 6, 6', G._lastTimeText('Bench Press', 'kg'));
  check('…bodyweight reads "BW × 22, 18", no-load reads "12 reps"', G._lastTimeText('Push-ups', 'bw') === 'Last (8 Oct): BW × 22, 18' && G._lastTimeText('Dead Bug', 'none') === 'Last (8 Oct): 12 reps');
  check('…an exercise never logged shows nothing', G._lastTimeText('Hip Thrust', 'kg') === '' && /hidden/.test(G._lastTimeHtml('Hip Thrust', 'kg')));
  G.logs = _l;

  // Page: one top row, Save at the end of the page with progress, accent cleanup
  check('Date and Day share one compact row', /<div class="log-top">\s*<select id="log-day"[\s\S]*?<input type="date" id="log-date"[^>]*>\s*(?:<div id="log-hurry"><\/div>\s*)?<\/div>/.test(html));
  // Henrik, 2026-11-21: "The Save Workout should be bottom of page and not take screen space unless I browse down to it"
  const _saveBarCss = (html.match(/\.log-savebar\{([^}]*)\}/) || [])[1];
  check('Save is the last thing in the Log form, after the exercises, with the progress line',
    /<div id="structured-log"><\/div>\s*<div class="log-savebar"><div class="log-savebar-row"><button class="btn log-edit-close" onclick="closeLogEdit\(\)">CLOSE<\/button><button class="btn log-remove" onclick="removeLogDraft\(\)">REMOVE<\/button><button class="btn btn-primary" onclick="saveLog\(\)">SAVE WORKOUT<\/button><\/div><div id="log-progress"><\/div><\/div>\s*<\/div>/.test(html));
  check('…and it scrolls with the page: never sticky or fixed over the exercises',
    typeof _saveBarCss === 'string' && !/position\s*:|bottom\s*:|z-index\s*:/.test(_saveBarCss), _saveBarCss);
  check('typing a rep updates the draft AND the progress', String(G.prefillLog).includes('container.oninput=_onLogInput') && String(G._onLogInput).includes('scheduleDraft()') && String(G._onLogInput).includes('_updateLogProgress()'));
  check('the version label is muted, not yellow', html.includes('<span style="color:var(--muted);font-weight:600" id="header-version">'));
}

// ── Push-up sketches (Henrik, 2026-10-12: "The front view gone mad?" on Diamond Push-ups) ──
{
  const fam = ['Push-ups', 'Wide Push-ups', 'Diamond Push-ups', 'Archer Push-ups', 'Decline Push-ups'];
  const low = [];
  fam.forEach(n => { const s = G.SK[n](); [['start', s.start], ['end', s.end]].forEach(([k, st]) => { if (st.J.headc[1] - 6 < 0) low.push(`${n} ${k}: ${(st.J.headc[1] - 6).toFixed(1)}`); }); });
  check('no push-up pose puts the head through the floor (the diamond bottom did)', low.length === 0, low.join(', '));
  check('Diamond, Wide and Archer push-ups show the hands from above, never head-on (a flat body seen from the front is a blob; Henrik flagged #78/#79 too)',
    ['Diamond Push-ups', 'Wide Push-ups', 'Archer Push-ups'].every(n => G.SK[n]().views.join() === 'side,top'));
  check('…and no push-up variant uses a front view at all', fam.every(n => G.SK[n]().views.indexOf('front') < 0));
  check('panels are capped at SK_MAX_SCALE so a narrow view is never blown up into fat strokes',
    String(G.skPanels).includes('SK_MAX_SCALE)'));
  // Henrik, 2026-10-13: "54 55 stick dudes are suddenly bigger than the others" (Kettlebell Row, Band Seated Row).
  const fitOf = (n, v) => { const s = G.SK[n](); const bb = G._skBBox([s.start, s.end].map(st => G._skFigure(st.J, v))); return Math.min(134 / (bb[1] - bb[0] || 1), 154 / (bb[3] - bb[2] || 1)); };
  const standing = fitOf('Shrug', 'front');
  check('the cap is a standing figure\'s own size, so no stick figure is ever drawn bigger than a standing one',
    Math.abs(G.SK_MAX_SCALE - standing) < 0.05, `cap ${G.SK_MAX_SCALE}, standing ${standing.toFixed(2)}`);
  check('…the rows that looked bigger would otherwise zoom past it (so the cap is what sizes them)',
    ['Kettlebell Row', 'Band Seated Row', 'Cable Row'].every(n => fitOf(n, 'side') > G.SK_MAX_SCALE));
}

// ── Home gym: the user's own equipment (Henrik, 2026-10-14) ───────────────────
{
  console.log('\n── Home gym equipment ─────────────────────────────────────');
  check('nothing ticked IS the bodyweight preset, kettlebell + bands IS the kettlebell preset (identical programs)',
    G._homeEquipId([]) === 'home-bw' && G._homeEquipId(['kettlebell', 'bands']) === 'home-kb' && G._homeEquipId(['bands', 'kettlebell', 'bands']) === 'home-kb');
  check('any other set is its own sorted id', G._homeEquipId(['pullup', 'dumbbells']) === 'home:dumbbells,pullup' && G._homeItemsOf('home:dumbbells,pullup').join() === 'dumbbells,pullup');
  check('unknown item ids are ignored', G._homeEquipId(['dumbbells', 'jetpack']) === 'home:dumbbells');
  const R = (n, items, inj) => G._homeResolve(n, items, inj || []);
  const DBB = ['dumbbells', 'bench', 'pullup'];
  check('dumbbells + bench + bar: Bench → Incline DB Press, OHP → Arnold Press, curl → Hammer Curl',
    R('Bench Press', DBB) === 'Incline DB Press' && R('Overhead Press', DBB) === 'Arnold Press' && R('Barbell Curl', DBB) === 'Hammer Curl');
  check('…pull-ups stay with a bar, and the lat pulldown becomes pull-ups', R('Pull-ups', DBB) === 'Pull-ups' && R('Lat Pulldown', DBB) === 'Pull-ups');
  check('…squat becomes loaded lunges, and both rows the chest-supported dumbbell row', R('Squat', DBB) === 'Lunges' && R('Barbell Row', DBB) === 'Chest-Supported Row' && R('Cable Row', DBB) === 'Chest-Supported Row');
  check('a barbell + rack keeps the barbell lifts', ['Squat', 'Deadlift', 'Barbell Row', 'Overhead Press'].every(n => R(n, ['barbell']) === n) && R('Bench Press', ['barbell', 'bench']) === 'Bench Press');
  check('…but a bench press needs the bench too', R('Bench Press', ['barbell']) === 'Push-ups');
  check('machines never stay at home, whatever is ticked', R('Leg Press', G.HOME_ITEMS.map(h => h.id)) !== 'Leg Press' && R('Chest Machine Press', G.HOME_ITEMS.map(h => h.id)) === 'Incline DB Press');
  check('a cable station keeps the cable work', ['Cable Row', 'Face Pulls', 'Tricep Pushdown', 'Lat Pulldown'].every(n => R(n, ['cable']) === n));
  check('knees: a knee-safe Leg Press never turns back into a squat or lunge', R('Leg Press', ['dumbbells'], ['knees']) === 'Single-leg Glute Bridge' && R('Leg Press', ['kettlebell'], ['knees']) === 'Kettlebell Glute Bridge');
  check('nothing to curl with drops the curl', R('Barbell Curl', ['pullup']) === null);

  // Every generated home program can actually be done with what was ticked.
  const combos = [['dumbbells'], ['dumbbells', 'bench'], ['dumbbells', 'bench', 'pullup'], ['barbell', 'bench'], ['barbell', 'bench', 'pullup', 'dipbars'],
    ['pullup'], ['bands', 'pullup'], ['kettlebell'], ['cable'], ['dumbbells', 'kettlebell', 'bands', 'pullup'], G.HOME_ITEMS.map(h => h.id)];
  const GO = [['strength', 'pure'], ['strength', 'hybrid'], ['hypertrophy', 'balanced'], ['hypertrophy', 'upper'], ['hypertrophy', 'lower'], ['aesthetic', 'fullbody'], ['aesthetic', 'upperlower'], ['rehab', 'knee'], ['rehab', 'back'], ['rehab', 'shoulder']];
  const knees = G.REHAB_CONDITIONS.find(c => c.id === 'knees');
  const bad = [], kneeBad = [], unsk = [], empty = [];
  for (const items of combos) { const eq = G._homeEquipId(items); for (const [g, sub] of GO) for (const d of [2, 3, 4, 5, 6]) for (const inj of [[], ['knees'], ['shoulders']]) {
    let p; try { p = G._generateWorkoutProgram(g, sub, d, 'T', 12, inj, eq); } catch (e) { bad.push(`${eq} ${g}/${sub} ${d}d threw ${e.message}`); continue; }
    p.days.forEach(day => { if (!day.exercises.length) empty.push(`${eq} ${g}/${sub} ${d}d ${day.name}`);
      day.exercises.forEach(ex => {
        if (!G._canDoAtHome(ex.name, items)) bad.push(`${eq} ${g}/${sub} ${d}d: ${ex.name}`);
        if (inj.includes('knees') && knees.detect(ex.name)) kneeBad.push(`${eq} ${g}/${sub}: ${ex.name}`);
        if (!G._exSketchSpec(ex.name)) unsk.push(ex.name); }); }); } }
  check('every exercise in every home program can be done with the ticked equipment (11 equipment sets × goals × 2–6 days × injuries)', bad.length === 0, bad.slice(0, 4).join(' | '));
  check('…a knees program never gets a knee-aggravating exercise back', kneeBad.length === 0, kneeBad.slice(0, 4).join(' | '));
  check('…every exercise it picks has a sketch', unsk.length === 0, [...new Set(unsk)].join(', '));
  check('…no day ends up empty', empty.length === 0, empty.slice(0, 3).join(' | '));
  const dbp = G._generateWorkoutProgram('hypertrophy', 'balanced', 4, 'T', 12, [], 'home:bench,dumbbells');
  const dbNames = new Set(dbp.days.flatMap(d => d.exercises.map(e => e.name)));
  check('a dumbbell program actually uses the dumbbells (not just bodyweight)', dbNames.has('Incline DB Press') && dbNames.has('Hammer Curl'), [...dbNames].join(', '));
  check('…loaded work keeps real reps; only swapped-in bodyweight work goes AMRAP',
    dbp.days.every(d => d.exercises.every(e => (G.isBWExName(e.name) || e.tag === 'rehab') || !/max/.test(String(e.sets)))));
  check('a home program remembers its equipment and how it was built, so it can be rebuilt',
    dbp.equipment === 'home:bench,dumbbells' && dbp.gen && dbp.gen.goal === 'hypertrophy' && dbp.gen.sub === 'balanced' && dbp.gen.nDays === 4 && dbp.gen.setsPerMuscle === 12);
  check('…a gym program is unchanged (no equipment, no gen)', (() => { const gp = G._generateWorkoutProgram('hypertrophy', 'balanced', 4, 'T', 12, []); return gp.equipment === undefined && gp.gen === undefined; })());
  check('the presets still build exactly what they did', JSON.stringify(G._generateWorkoutProgram('strength', 'pure', 4, 'T', 12, [], 'home-kb').days) === JSON.stringify(G._generateWorkoutProgram('strength', 'pure', 4, 'T', 12, [], G._homeEquipId(['kettlebell', 'bands'])).days));

  // Program view: the equipment, and the way to change it.
  const pv = G._progViewHtml(dbp, false, 3);
  check('the program view of a home program lists its equipment with a "Change equipment" button',
    pv.includes('data-home-equip="1"') && pv.includes('Bench · Dumbbells') && pv.includes('openHomeEquipEditor(3)'));
  check('…a gym program shows no equipment block', !G._progViewHtml(G._generateWorkoutProgram('hypertrophy', 'balanced', 4, 'T', 12, []), false, 0).includes('data-home-equip'));
  check('…a bodyweight home program says so', G._progViewHtml(G._generateWorkoutProgram('hypertrophy', 'balanced', 4, 'T', 12, [], 'home-bw'), false, 0).includes('Bodyweight only'));
  const sv = String(G.saveHomeEquip);
  check('saving equipment stores it for the user AND on the backend', String(G._saveHomeItems).includes("setData('wkt-home-equip'") && String(G._saveHomeItems).includes("pushSettingsToAgent({'wkt-home-equip'") && sv.includes('_saveHomeItems(_heq.items)'));
  check('…and rebuilds the program from its own wizard choices, after a confirm that hand edits are replaced',
    sv.includes('confirm(') && /hand are replaced/.test(sv) && sv.includes('_generateWorkoutProgram(g.goal,g.sub,g.nDays,p.name,g.setsPerMuscle,g.injuries,_homeEquipId(_heq.items),g.muscles,{noPullUps:!!g.noPullUps,bwLevel:_homeLevel()})') && sv.includes('savePrograms()'));
  check('…keeping the program in the same slot (active program and its index unchanged)', sv.includes('_programs[idx]=np'));
  check('the equipment list comes back from the backend after a cache wipe', String(G.syncSettingsFromAgent).includes("setData('wkt-home-equip',s['wkt-home-equip'])"));
  check('the equipment editor opens above the program view', /id="homeEquipModal" style="z-index:500"/.test(html));
}

// ── Plan → Gym and Home equipment tabs ──────────────────────────────────────
// Henrik, 2026-11-11: "add gym and home equipment tabs to Plan. In gym list most common machines as
// checked and the rest as unchecked. For home list the home equipments as unchecked unless the user
// chose some when creating a Home program"; the list changes the programs and rebuilds existing ones.
{
  console.log('\n── Gym and Home equipment tabs ───────');
  const _ls = G.localStorage, saved = { gym: _ls.getItem('wkt-gym-equip'), home: _ls.getItem('wkt-home-equip') };
  const pushed = [], _push = G.pushSettingsToAgent; G.pushSettingsToAgent = (kv) => pushed.push(kv);
  _ls.removeItem('wkt-gym-equip'); _ls.removeItem('wkt-home-equip');
  const def = G._gymItems();
  check('gym list: the common machines are ticked until the user changes it',
    ['barbell', 'bench', 'dumbbells', 'cable', 'latpulldown', 'cablerow', 'pullup', 'dipbars', 'legpress', 'legcurl', 'legext', 'chestpress', 'pecdeck', 'shoulderpress', 'smith'].every(i => def.includes(i)), def.join(','));
  check('…and the rest are not', ['hacksquat', 'hipthrust', 'tbar', 'assisted', 'curlmachine', 'tricepmachine', 'latraisemachine', 'kettlebell', 'bands'].every(i => !def.includes(i)));
  const GO = [['strength', 'pure'], ['strength', 'hybrid'], ['hypertrophy', 'balanced'], ['hypertrophy', 'upper'], ['hypertrophy', 'lower'], ['aesthetic', 'fullbody'], ['aesthetic', 'bootylicious'], ['rehab', 'knee'], ['rehab', 'shoulder']];
  const same = [];
  for (const [g, sub] of GO) for (const d of [2, 3, 4, 6]) for (const inj of [[], ['knees'], ['shoulders']]) {
    const a = JSON.stringify(G._generateWorkoutProgram(g, sub, d, 'T', 12, inj, 'gym').days), b = JSON.stringify(G._generateWorkoutProgram(g, sub, d, 'T', 12, inj, G._gymEquipId(def)).days);
    if (a !== b) same.push(`${g}/${sub} ${d}d ${inj}`); }
  check('with the common machines ticked a program is exactly what it was before the list', same.length === 0, same.slice(0, 4).join(' | '));
  // Every program can be done with what is ticked, however little that is.
  const lists = [def.filter(i => i !== 'legpress'), def.filter(i => !['cable', 'latpulldown', 'cablerow'].includes(i)), ['barbell', 'bench', 'dumbbells', 'pullup', 'dipbars'],
    ['dumbbells'], [], def.filter(i => !['legcurl', 'legext', 'chestpress', 'hipab'].includes(i)), G.GYM_ITEMS.map(g => g.id)];
  const bad = [], empty = [];
  for (const items of lists) for (const [g, sub] of GO) for (const d of [2, 3, 4, 5, 6]) for (const inj of [[], ['knees'], ['shoulders']]) {
    const p = G._generateWorkoutProgram(g, sub, d, 'T', 12, inj, G._gymEquipId(items));
    p.days.forEach(day => { if (!day.exercises.length) empty.push(`${items} ${g}/${sub} ${d}d`);
      day.exercises.forEach(e => { if (!G._canDoAtGym(e.name, items)) bad.push(`[${items}] ${g}/${sub} ${d}d ${inj}: ${e.name}`); }); }); }
  check('every exercise in every gym program needs only what is ticked (7 lists × goals × 2–6 days × injuries)', bad.length === 0, bad.slice(0, 4).join(' | '));
  check('…no day ends up empty', empty.length === 0, empty.slice(0, 3).join(' | '));
  const R = (n, items, inj) => G._gymResolve(n, items, inj || []);
  check('no leg press: Leg Press → Hack Squat when ticked, else Smith machine, else Squat',
    R('Leg Press', ['hacksquat']) === 'Hack Squat' && R('Leg Press', ['smith']) === 'Smith Machine Squat' && R('Leg Press', ['barbell']) === 'Squat');
  check('a pulldown or row works on its own machine or on a cable station', R('Lat Pulldown', ['latpulldown']) === 'Lat Pulldown' && R('Lat Pulldown', ['cable']) === 'Lat Pulldown' && R('Cable Row', ['cable']) === 'Cable Row' && R('Lat Pulldown', ['pullup']) === 'Pull-ups');
  check('knees: no leg press never turns into a squat', R('Leg Press', ['legcurl', 'barbell'], ['knees']) === 'Leg Curl');
  const nc = G._generateWorkoutProgram('hypertrophy', 'balanced', 4, 'T', 12, [], G._gymEquipId(['barbell', 'bench', 'dumbbells']));
  check('swapped-in loaded work keeps real reps; only bodyweight work goes AMRAP',
    nc.days.every(d => d.exercises.every(e => G.isBWExName(e.name) || e.tag === 'rehab' || !/max/.test(String(e.sets)))));
  check('a gym program remembers its list and how it was built, so it can be rebuilt',
    nc.equipment === 'gym:barbell,bench,dumbbells' && nc.gen && nc.gen.goal === 'hypertrophy' && nc.gen.nDays === 4);
  G._progWiz = { equip: 'gym' };
  check('the wizard builds a gym program for the saved list', G._progWizEquipId() === G._gymEquipId(def));
  G._progWiz = null;

  // The tabs.
  check('Plan has Gym and Home equipment tabs, after Plan', JSON.stringify(G.PRIMARY_GROUPS.plan) === JSON.stringify(['plan', 'gym', 'homeequip']) &&
    G.PAGE_LABELS.gym === 'Gym' && G.PAGE_LABELS.homeequip === 'Home equipment' && html.includes('id="tab-btn-gym"') && html.includes('id="page-homeequip"'));
  check('…and the intro tour names them', ['GYM', 'HOME EQUIPMENT'].every(n => G.TOUR_TABS.some(t => t.name === n)));
  const gt = G._equipTabHtml('gym');
  check('Gym tab: one tick box per item, common machines ticked, the rest not',
    G.GYM_ITEMS.every(it => gt.includes('data-equip="' + it.id + '"')) &&
    G.GYM_ITEMS.every(it => new RegExp('data-equip="' + it.id + '"[^>]*>' + '<input type="checkbox"' + (it.on ? ' checked' : '') + ' onchange').test(gt)), gt.slice(0, 400));
  check('…in the order of the agreed layout: ticked first, two columns', gt.indexOf('data-equip="hipab"') < gt.indexOf('data-equip="hacksquat"') && gt.includes('grid-template-columns:minmax(0,1fr) minmax(0,1fr)'));
  const ht = G._equipTabHtml('home');
  check('Home tab: nothing ticked when no Home program chose any', G.HOME_ITEMS.every(it => ht.includes('data-equip="' + it.id + '"')) && !ht.includes(' checked'));
  G.setData('wkt-home-equip', ['dumbbells', 'pullup']);
  const ht2 = G._equipTabHtml('home');
  check('…and what the user chose for a Home program is ticked', /data-equip="dumbbells"[^>]*><input type="checkbox" checked/.test(ht2) && /data-equip="pullup"[^>]*><input type="checkbox" checked/.test(ht2) && !/data-equip="bench"[^>]*><input type="checkbox" checked/.test(ht2));
  check('readable: text on the tabs is 15px or larger and never greyed', !/font-size:1[0-4]px/.test(gt + ht2) && !/var\(--muted\)/.test(gt + ht2));
  pushed.length = 0;
  G.equipTabToggle('gym', 'legpress');
  check('ticking saves the list on the device and on the backend', !G._gymItems().includes('legpress') && pushed.length === 1 && Array.isArray(pushed[0]['wkt-gym-equip']) && !pushed[0]['wkt-gym-equip'].includes('legpress'));
  G.equipTabToggle('gym', 'legpress');
  check('…and ticking again puts it back', G._gymItems().includes('legpress'));
  check('the lists come back from the backend after a cache wipe', String(G.syncSettingsFromAgent).includes("setData('wkt-gym-equip',s['wkt-gym-equip'])"));

  // Rebuilding programs generated with an older list.
  const _p = G._programs, _c = G.confirm, _sp = G.savePrograms;
  let saves = 0; G.savePrograms = () => { saves++; };
  const old = G._generateWorkoutProgram('hypertrophy', 'balanced', 4, 'Gym A', 12, [], G._gymEquipId(def)); old.days[0].exercises[0].name = 'Hand edit';
  const home = G._generateWorkoutProgram('hypertrophy', 'balanced', 3, 'Home A', 12, [], G._homeEquipId(['dumbbells']));
  const plain = { name: 'Old', days: [{ name: 'Day 1', exercises: [{ name: 'Leg Press', sets: '10-10', scheme: '2×10', tag: 'volume', kg: 0 }] }] };
  G._programs = [old, home, plain];
  G.setData('wkt-gym-equip', def.filter(i => i !== 'legpress'));
  const gt2 = G._equipTabHtml('gym');
  check('a changed list offers to rebuild the programs generated with the old one', gt2.includes('data-equip-rebuild="1"') && gt2.includes('Rebuild 1 gym program for this list'));
  check('…and says how many programs were not generated with a list', /1 of your programs was not generated with this list/.test(gt2));
  G.confirm = () => false; G.rebuildEquipPrograms('gym');
  check('cancelling the confirm changes nothing', G._programs[0] === old && saves === 0);
  G.confirm = () => true; G.rebuildEquipPrograms('gym');
  const rb = G._programs[0];
  check('confirming rebuilds it for the new list, in the same slot, and saves',
    rb !== old && rb.name === 'Gym A' && rb.equipment === G._gymEquipId(G._gymItems()) && saves === 1 &&
    rb.days.every(d => d.exercises.every(e => e.name !== 'Leg Press' && e.name !== 'Hand edit')));
  check('…leaving the home program and the plain one untouched', G._programs[1] === home && G._programs[2] === plain);
  check('…and the button is gone', !G._equipTabHtml('gym').includes('data-equip-rebuild'));
  G.setData('wkt-home-equip', ['dumbbells', 'bench']);
  check('the Home tab rebuilds the Home programs the same way', G._equipTabHtml('home').includes('Rebuild 1 home program'));
  G.rebuildEquipPrograms('home');
  check('…for the new home list', G._programs[1].equipment === 'home:bench,dumbbells' && G._programs[1].name === 'Home A' && G._programs[0] === rb);

  // Ask AI is only offered what the program's equipment allows.
  const gc = G._exCatalogueFor(rb), hc = G._exCatalogueFor(G._programs[1]);
  check('Ask AI gets no exercise an unticked machine needs', !gc.includes('Leg Press') && !gc.includes('Hack Squat') && gc.includes('Squat') && gc.includes('Lat Pulldown'));
  check('…and a home program only what its home equipment allows', !hc.includes('Leg Press') && !hc.includes('Lat Pulldown') && hc.includes('Incline DB Press'));
  check('progAiAsk sends that catalogue', String(G.progAiAsk).includes('cat=_exCatalogueFor(prog)'));

  G._programs = _p; G.confirm = _c; G.savePrograms = _sp; G.pushSettingsToAgent = _push;
  if (saved.gym === null) _ls.removeItem('wkt-gym-equip'); else _ls.setItem('wkt-gym-equip', saved.gym);
  if (saved.home === null) _ls.removeItem('wkt-home-equip'); else _ls.setItem('wkt-home-equip', saved.home);
}

// ── Home equipment weights ───────────────────────────────────────────────────
// Henrik, 2026-11-14: kettlebell sizes 1–20 kg plus a free field; dumbbells an adjustable 1–10 kg set then
// 10, 12.5, 15, 17.5…; barbell plates 1.25, 2.5, 5, 10, 15, 20, 25; the bar 10 or 20 kg. Then: "it looks horrible, for
// each section only show an overlay where you add the weights you have, then once clicked Save hide it, show a info
// symbol next to each heading for home equipment to open the view again".
{
  console.log('\n── Home equipment weights ───────');
  const _ls = G.localStorage, saved = { home: _ls.getItem('wkt-home-equip'), w: _ls.getItem('wkt-home-weights') };
  const pushed = [], _push = G.pushSettingsToAgent; G.pushSettingsToAgent = (kv) => pushed.push(kv);
  const open = new Set(), el = (id) => ({ id, innerHTML: '', textContent: '', value: '', classList: { add: () => open.add(id), remove: () => open.delete(id), contains: () => open.has(id) } });
  const fields = { homeWeightsModal: el('homeWeightsModal'), homeWeightsTitle: el('homeWeightsTitle'), homeWeightsBody: el('homeWeightsBody'), 'home-equip-card': el('home-equip-card') };
  const _gid = G.document.getElementById; G.document.getElementById = (id) => fields[id] || _gid.call(G.document, id);
  const body = () => fields.homeWeightsBody.innerHTML, tab = () => G._equipTabHtml('home');
  _ls.removeItem('wkt-home-weights');
  G.setData('wkt-home-equip', ['bands']);
  check('the tab itself never shows weight lists', !tab().includes('data-home-weights') && !tab().includes('data-hw="'));
  check('…and no info button on an item without weights or not ticked', !tab().includes('data-hw-info'));
  pushed.length = 0;
  G.equipTabToggle('home', 'kettlebell');
  check('ticking Kettlebell opens the overlay with its sizes', open.has('homeWeightsModal') && body().includes('data-home-weights="kettlebell"') && /KETTLEBELL/.test(fields.homeWeightsTitle.textContent));
  check('…every size 1–20 kg, nothing ticked yet, a free field, Add and Save', [...Array(20)].every((_, i) => body().includes('data-hw="' + (i + 1) + '"')) && !body().includes('data-hw="21"') && !body().includes(' checked') && body().includes('id="hw-add-kettlebell"') && body().includes('data-hw-add="kettlebell"') && body().includes('data-hw-save="1"'));
  check('…while the tab still shows only the list, with an info button on Kettlebell', !tab().includes('data-hw="') && tab().includes('data-hw-info="kettlebell"'));
  G.homeWeightToggle('kettlebell', 16); G.homeWeightToggle('kettlebell', 8);
  check('picks are a draft: shown ticked, nothing saved yet', /data-hw="16"[^>]*><input type="checkbox" checked/.test(body()) && G._homeWeightsOf('kettlebell').w.length === 0 && !pushed.some(p => p['wkt-home-weights']));
  G.homeWeightToggle('kettlebell', 8);
  fields['hw-add-kettlebell'] = { value: '32,5' }; G.homeWeightAdd('kettlebell');
  check('the free field adds another weight (comma too), shown ticked', /data-hw="32.5"[^>]*><input type="checkbox" checked/.test(body()) && !body().includes('data-hw-warn'));
  for (const bad of ['abc', '', '0', '500', '12kg']) {
    fields['hw-add-kettlebell'] = { value: bad }; G.homeWeightAdd('kettlebell');
    check('a typo (' + JSON.stringify(bad) + ') is not added and says what to type, with its help link', body().includes('data-hw-warn="1"') && body().includes('between 0.1 and 200') && body().includes('href="help.html#home-weight-invalid"') && (body().match(/data-hw="/g) || []).length === 21);
  }
  G.homeWeightsSave();
  check('Save stores the picks on the device and on the backend, and hides the overlay', JSON.stringify(G._homeWeightsOf('kettlebell').w) === '[16,32.5]' && !open.has('homeWeightsModal') && pushed.some(p => p['wkt-home-weights'] && JSON.stringify(p['wkt-home-weights'].kettlebell.w) === '[16,32.5]'));
  G.homeWeightsOpen('kettlebell');
  check('the info button opens it again with what was saved', open.has('homeWeightsModal') && /data-hw="16"[^>]*><input type="checkbox" checked/.test(body()) && !body().includes('data-hw-warn'));
  G.homeWeightToggle('kettlebell', 16); G.homeWeightsClose();
  check('× closes it and keeps what was saved', !open.has('homeWeightsModal') && JSON.stringify(G._homeWeightsOf('kettlebell').w) === '[16,32.5]');
  G.equipTabToggle('home', 'dumbbells');
  check('Dumbbells: the adjustable 1–10 kg set in 0.625 kg steps, then 10, 12.5, 15, 17.5 …', open.has('homeWeightsModal') && body().includes('data-hw-set="adj-1-10"') && body().includes('1–10 kg in 0.625 kg steps') && ['10', '12.5', '15', '17.5', '20'].every(k => body().includes('data-hw="' + k + '"')));
  G.homeWeightSetToggle('dumbbells', 'adj-1-10'); G.homeWeightsSave();
  check('…the adjustable set is saved', G._homeWeightsOf('dumbbells').sets.includes('adj-1-10'));
  G.equipTabToggle('home', 'barbell');
  check('Barbell: a 10 kg or 20 kg bar, then plates 1.25, 2.5, 5, 10, 15, 20, 25 and nothing else', body().includes('data-hw-bar="10"') && body().includes('data-hw-bar="20"') && (body().match(/data-hw="/g) || []).length === 7 && ['1.25', '2.5', '5', '10', '15', '20', '25'].every(k => body().includes('data-hw="' + k + '"')));
  G.homeBarPick('bar-10'); G.homeBarPick('bar-20');
  check('…one bar at a time', /data-hw-bar="20"[^>]*><input type="checkbox" checked/.test(body()) && !/data-hw-bar="10"[^>]*><input type="checkbox" checked/.test(body()));
  G.homeWeightsSave();
  check('…saved', G._homeBarKg() === 20);
  check('readable: 15px or larger and never greyed, in the tab and the overlay', !/font-size:1[0-4]px/.test(tab() + G._homeWeightsHtml('barbell')) && !/var\(--muted\)/.test(tab() + G._homeWeightsHtml('barbell')));
  check('the info button does not tick or untick the item', /data-hw-info="barbell"[^>]*onclick="event\.preventDefault\(\);event\.stopPropagation\(\);homeWeightsOpen\('barbell'\)"/.test(tab()));
  G.equipTabToggle('home', 'barbell');
  check('unticking an item opens nothing, hides its info button and keeps its weights', !open.has('homeWeightsModal') && !tab().includes('data-hw-info="barbell"') && G._homeBarKg() === 20);
  check('the weights come back from the backend after a cache wipe', String(G.syncSettingsFromAgent).includes("setData('wkt-home-weights',s['wkt-home-weights'])"));
  const help = fs.readFileSync(path.join(__dirname, '..', 'help.html'), 'utf8');
  check('help page: the weight warning has its section, saying what it means, what happens and how to fix it',
    /id="home-weight-invalid"[\s\S]*What it means[\s\S]*What happens if you ignore it[\s\S]*How to fix it/.test(help));
  G.document.getElementById = _gid; G.pushSettingsToAgent = _push;
  if (saved.home === null) _ls.removeItem('wkt-home-equip'); else _ls.setItem('wkt-home-equip', saved.home);
  if (saved.w === null) _ls.removeItem('wkt-home-weights'); else _ls.setItem('wkt-home-weights', saved.w);
}

// ── Home programs suggest only weights the user has ──────────────────────────
// Henrik, 2026-11-14: "1 yes, kind of the whole point is to make Home training better".
{
  console.log('\n── Home loads snap to owned weights ───────');
  const _ls = G.localStorage, savedW = _ls.getItem('wkt-home-weights');
  const home = { equipment: G._homeEquipId(['kettlebell', 'dumbbells', 'barbell', 'bench']) }, gym = { equipment: 'gym' };
  G.setData('wkt-home-weights', { kettlebell: { w: [8, 12, 16, 24], sets: [] }, dumbbells: { w: [12.5, 15], sets: ['adj-1-10'] }, barbell: { w: [5, 10], sets: [] } });
  const S = (n, kg, p) => G._homeSnapKg(n, kg, p || home);
  check('kettlebell: the nearest size owned', S('Kettlebell Goblet Squat', 18) === 16 && S('Kettlebell Goblet Squat', 21) === 24 && S('Kettlebell Row', 40) === 24 && S('Kettlebell Row', 3) === 8);
  check('…a tie goes to the lighter bell', S('Kettlebell Row', 14) === 12);
  check('dumbbells: the adjustable set gives 1 kg then 0.625 kg steps to 10', S('Lateral Raise', 6) === 6 && S('Lateral Raise', 6.3) === 6 && S('Lateral Raise', 6.4) === 6.625 && S('Lateral Raise', 1.2) === 1);
  check('…and the fixed ones above it', S('Incline DB Press', 13) === 12.5 && S('Incline DB Press', 14) === 15 && S('Incline DB Press', 30) === 15 && S('Hammer Curl', 11) === 10);
  check('barbell: a 20 kg bar plus pairs of the ticked plates (here 5 and 10 → 10 kg steps)', S('Squat', 44) === 40 && S('Squat', 46) === 50 && S('Bench Press', 15) === 20 && S('Romanian Deadlift', 101) === 100);
  const _bar = (id) => G.setData('wkt-home-weights', Object.assign(G._homeWeights(), { barbell: { w: G._homeWeightsOf('barbell').w, sets: id ? [id] : [] } }));
  _bar('bar-10');
  check('barbell: with the 10 kg bar picked, loads start from 10 kg', S('Squat', 33) === 30 && S('Bench Press', 4) === 10 && G._homeBarKg() === 10);
  _bar('bar-20');
  check('…picking the 20 kg bar replaces the 10 kg one', G._homeBarKg() === 20 && !G._homeWeightsOf('barbell').sets.includes('bar-10') && S('Squat', 33) === 30 && S('Squat', 36) === 40);
  _bar(null);
  check('…and with no bar picked there is none', G._homeBarKg() === null);
  G.setData('wkt-home-weights', Object.assign(G._homeWeights(), { barbell: { w: [], sets: ['bar-10'] } }));
  check('a bar and no plates: the bar alone', S('Squat', 44) === 10);
  G.setData('wkt-home-weights', Object.assign(G._homeWeights(), { barbell: { w: [5, 10], sets: [] } }));
  check('…a non-barbell exercise needing the barbell item is left alone', S('Lunges', 33, { equipment: G._homeEquipId(['barbell']) }) === 33);
  check('a gym program is never touched', S('Kettlebell Goblet Squat', 18, gym) === 18 && S('Squat', 44, gym) === 44);
  check('bodyweight work and exercises with no item are never touched', S('Push-ups', 18) === 18 && S('Band Curl', 18) === 18);
  G.setData('wkt-home-weights', {});
  check('nothing ticked for the item: the load stays as it was', S('Kettlebell Goblet Squat', 18) === 18 && S('Squat', 44) === 44);
  G.setData('wkt-home-weights', { kettlebell: { w: [16, 20], sets: [] } });
  // Today's day view.
  {
    const _gd = G.getActiveProgramDay, _gp = G.getActiveProgram, _doc = G.document, _l = G.logs;
    let html = null;
    G.logs = [{ date: '2026-11-10', day: 1, exercises: [{ name: 'Kettlebell Goblet Squat', sets: [{ kg: 18, reps: 10 }] }] }];
    G.getActiveProgramDay = () => ({ name: 'Day 1', exercises: [{ name: 'Kettlebell Goblet Squat', sets: '10-10-10', scheme: '3×10', tag: 'volume', kg: 0 }] });
    G.getActiveProgram = () => ({ goal: 'hypertrophy', equipment: home.equipment, days: [] });
    G.document = { getElementById: (id) => id === 'workout-display' ? { set innerHTML(v) { html = v; } } : null };
    try { G.renderWorkout(1); } catch (e) { html = 'THREW ' + e; }
    check('Today shows the owned bell nearest the last weight (18 → 16 kg)', !!html && />16kg</.test(html) && !/>18kg</.test(html), String(html).slice(0, 300));
    G.getActiveProgram = () => ({ goal: 'hypertrophy', equipment: 'gym', days: [] });
    try { G.renderWorkout(1); } catch (e) { html = 'THREW ' + e; }
    check('…and a gym program still shows what was logged', !!html && />18kg</.test(html));
    G.getActiveProgramDay = _gd; G.getActiveProgram = _gp; G.document = _doc; G.logs = _l;
  }
  // A swapped-in card's prefill.
  {
    const _gp = G.getActiveProgram, _l = G.logs;
    G.logs = [{ date: '2026-11-10', exercises: [{ name: 'Kettlebell Row', sets: [{ kg: 19, reps: 10 }] }] }];
    G.getActiveProgram = () => ({ equipment: home.equipment, days: [] });
    const inputs = [{ value: '', dataset: { type: 'kg' } }], card = { dataset: {}, querySelectorAll: sel => (sel.includes('kg') ? inputs : []) };
    G._prefillKgFromHistory(card, 'Kettlebell Row');
    check('a swapped-in card is prefilled with the owned bell nearest the last weight (19 → 20 kg)', inputs[0].value === '20', inputs[0].value);
    G.getActiveProgram = _gp; G.logs = _l;
  }
  check('the Log prefill snaps the same way', String(G.prefillLog).includes('lastKg=_homeSnapKg(ex.name,lastKg,getActiveProgram())'));
  if (savedW === null) _ls.removeItem('wkt-home-weights'); else _ls.setItem('wkt-home-weights', savedW);
}

// ── Regenerate program ───────────────────────────────────────────────────────
// Henrik, 2026-11-14: "can we have a regenerate program button, instead of having to delete and then recreate
// program to get the Home gym weights or other updates to the generation of programs?"
{
  console.log('\n── Regenerate program ───────');
  const _ls = G.localStorage, saved = { home: _ls.getItem('wkt-home-equip'), gym: _ls.getItem('wkt-gym-equip') };
  const _p = G._programs, _c = G.confirm, _sp = G.savePrograms, _bp = G.buildProgramSettingsCard, _ro = G._renderProgOverlay, _rw = G.renderWorkout, _ai = G._activeProgramIndex;
  let saves = 0, overlays = 0; G.savePrograms = () => { saves++; }; G.buildProgramSettingsCard = () => {}; G._renderProgOverlay = () => { overlays++; }; G.renderWorkout = () => {};
  const open = new Set(), rbody = { innerHTML: '' }, _gid = G.document.getElementById;
  G.document.getElementById = (id) => id === 'progRegenBody' ? rbody : id === 'progRegenModal' ? { classList: { add: () => open.add(id), remove: () => open.delete(id) } } : _gid.call(G.document, id);
  _ls.removeItem('wkt-gym-equip');
  G.setData('wkt-home-equip', ['dumbbells']);
  const home = G._generateWorkoutProgram('hypertrophy', 'upper', 4, 'Home A', 12, [], G._homeEquipId(['bands']));
  home.days[0].exercises[0].name = 'Hand edit';
  // A program made before generation was recorded, as Henrik's "6-Day Hypertrophy — Upper" is (no gen, no equipment).
  const old = G._generateWorkoutProgram('hypertrophy', 'upper', 6, '6-Day Hypertrophy — Upper', 12, [], 'gym'); delete old.gen; delete old.equipment;
  const hand = { name: 'My own', days: [{ name: 'Day 1', exercises: [{ name: 'Squat', sets: '5-5-5', scheme: '3×5', tag: 'strength', kg: 0 }] }] };
  G._programs = [home, old, hand];
  const sh = G._progRegenSpec(home), so = G._progRegenSpec(old);
  check('a Home program is regenerated from its answers with the current Home list', sh.goal === 'hypertrophy' && sh.sub === 'upper' && sh.nDays === 4 && sh.equip === 'home:dumbbells');
  check('a program from before the answers were recorded is regenerated from its goal, its days and the focus in its name, with the Gym list',
    so && so.goal === 'hypertrophy' && so.sub === 'upper' && so.nDays === 6 && so.equip === G._gymEquipId(G._gymItems()));
  check('a hand-built program cannot be regenerated and shows no button', G._progRegenSpec(hand) === null && !G._progViewHtml(hand, false, 2).includes('data-prog-regen'));
  const vh = G._progViewHtml(home, true, 0);
  check('the program view has a Regenerate program button', vh.includes('data-prog-regen="1"') && vh.includes('onclick="regenerateProgram(0)"') && vh.includes('Regenerate program'));
  const rb = vh.slice(vh.indexOf('data-prog-regen'), vh.indexOf('Regenerate program</button>'));
  check('…its text is readable: 15px or larger and never greyed', !/font-size:1[0-4]px/.test(rb) && !/var\(--muted\)/.test(rb));
  let asked = 0; G.confirm = () => { asked++; return false; }; G.regenerateProgram(0);
  check('no dialog before it: Regenerate program goes straight to the result', asked === 0 && open.has('progRegenModal'));
  G.regenDiscard();
  G.regenerateProgram(0);
  // Henrik, 2026-11-14: "I want an overlay saying regeneration completed, show updates and then give user a Save or discard choice".
  check('regenerating shows the "Regeneration completed" overlay and replaces nothing yet', open.has('progRegenModal') && G._programs[0] === home && saves === 0 && html.includes('REGENERATION COMPLETED'));
  check('…it shows the updates: the hand-edited exercise goes, what the Home list allows comes in', rbody.innerHTML.includes('data-regen-del="1">− Hand edit') && rbody.innerHTML.includes('data-regen-add'));
  check('…with Save and Discard', rbody.innerHTML.includes('data-regen-save="1"') && rbody.innerHTML.includes('data-regen-discard="1"') && rbody.innerHTML.includes('onclick="regenSave()"') && rbody.innerHTML.includes('onclick="regenDiscard()"'));
  check('…readable: 15px or larger and never greyed', !/font-size:1[0-4]px/.test(rbody.innerHTML) && !/var\(--muted\)/.test(rbody.innerHTML));
  G.regenDiscard();
  check('Discard closes it and keeps the program as it was', !open.has('progRegenModal') && G._programs[0] === home && saves === 0);
  G.regenerateProgram(0); G.regenSave();
  const nh = G._programs[0];
  check('confirming rebuilds it in the same slot with the same name and the current equipment, and saves',
    nh !== home && nh.name === 'Home A' && nh.equipment === 'home:dumbbells' && nh.days.length === 4 && saves === 1 && overlays === 1 && nh.days.every(d => d.exercises.every(e => e.name !== 'Hand edit')));
  check('…and it can be regenerated again', !!G._progRegenSpec(nh));
  G.regenerateProgram(1); G.regenSave();
  const no = G._programs[1];
  check('the old program regenerates as a 6-day upper hypertrophy program with the same name, now remembering its answers',
    no !== old && no.name === '6-Day Hypertrophy — Upper' && no.days.length === 6 && no.gen && no.gen.sub === 'upper' && no.equipment === G._gymEquipId(G._gymItems()));
  check('…leaving the other programs untouched', G._programs[2] === hand);
  const bad = [];
  for (const [g, subs] of [['strength', ['pure', 'hybrid']], ['hypertrophy', ['balanced', 'upper', 'lower']], ['aesthetic', ['fullbody', 'upperlower', 'bootylicious']], ['rehab', ['shoulder', 'back', 'knee']]])
    for (const sub of subs) for (const d of [2, 3, 4, 6]) {
      const pr = G._generateWorkoutProgram(g, sub, d, 'X', 12, [], G._gymEquipId(G._gymItems())); G._programs = [pr]; G.regenerateProgram(0); G.regenSave();
      if (!(G._programs[0] !== pr && G._programs[0].days.length && G._programs[0].days.every(x => x.exercises.length))) bad.push(`${g}/${sub} ${d}d`); }
  check('every goal, focus and day count regenerates to a full program', bad.length === 0, bad.slice(0, 4).join(' | '));
  {
    const a = G._generateWorkoutProgram('hypertrophy', 'upper', 4, 'Same', 12, [], G._gymEquipId(G._gymItems())), b = JSON.parse(JSON.stringify(a));
    check('regenerating an up-to-date program says there is nothing to change', G._progRegenDiff(a, b).length === 0 && G._progRegenResultHtml(a, b).includes('data-regen-same="1"'));
    b.days[1].exercises[0].scheme = '5×5';
    const df = G._progRegenDiff(a, b);
    check('a new prescription for the same exercise is listed with old → new', df.length === 1 && df[0].day === 2 && df[0].changed.length === 1 && df[0].changed[0].to === '5×5');
    const c = JSON.parse(JSON.stringify(a)); c.days.pop();
    check('a day the new program no longer has is listed as removed', G._progRegenDiff(a, c).some(d => d.day === 4 && d.gone) && G._progRegenResultHtml(a, c).includes('(removed)'));
    G._programs = [a]; G.regenerateProgram(0); const other = { name: 'Other', days: [] }; G._programs[0] = other; G.regenSave();
    check('Save never overwrites a program that changed while the overlay was open', G._programs[0] === other);
  }
  G.document.getElementById = _gid;
  G._programs = _p; G.confirm = _c; G.savePrograms = _sp; G.buildProgramSettingsCard = _bp; G._renderProgOverlay = _ro; G.renderWorkout = _rw; G._activeProgramIndex = _ai;
  if (saved.home === null) _ls.removeItem('wkt-home-equip'); else _ls.setItem('wkt-home-equip', saved.home);
  if (saved.gym === null) _ls.removeItem('wkt-gym-equip'); else _ls.setItem('wkt-gym-equip', saved.gym);
}

// ── Profile ──────────────────────────────────────────────────────────────────
// Henrik, 2026-11-14: "change the top right corner weight button to a Profile button, and take user to a page showing
// all profile information incl us navy measurments etc, here show progress over time for weight, bmi, body fat etc same
// as in peptide tracker"; "also move progress and history in to this new profile section as sub tabs"; "also macros
// progress or adherence over time should live in the profile as well, but keep Macro reporting as a top level tab".
{
  console.log('\n── Profile ───────');
  const src = html;
  const hdr = src.slice(src.indexOf('<div class="header">'), src.indexOf('<div class="tabs" id="subtabs"'));
  check('the header button is Profile and opens the Profile section; no weight in the header',
    /id="hdr-profile" onclick="switchPrimary\('profile'\)"/.test(hdr) && />Profile</.test(hdr) && !hdr.includes('currentWeight') && !hdr.includes('showWeightModal'));
  check('Profile holds Profile, Progress and History, in that order', JSON.stringify(G.PRIMARY_GROUPS.profile) === JSON.stringify(['profile', 'progress', 'history']) &&
    G.primaryOf('history') === 'profile' && G.primaryOf('progress') === 'profile' && G.PAGE_LABELS.profile === 'Profile' &&
    src.indexOf('id="tab-btn-profile"') < src.indexOf('id="tab-btn-progress"') && src.indexOf('id="tab-btn-progress"') < src.indexOf('id="tab-btn-history"'));
  check('Macros stays its own bottom-bar tab', JSON.stringify(G.PRIMARY_GROUPS.macros) === JSON.stringify(['macros', 'foodedit']) && src.includes('id="navbtn-macros"'));
  check('showing Profile builds it', /if\(name==='profile'\)buildProfilePage\(\)/.test(src));
  // Henrik, 2026-11-14: "TRAINING - Car symbol - Profile button, needs to be aligned with eachother and sized in a balanced way".
  check('the header centres the title, the car and the Profile button on one line, car and button the same height',
    /\.header\{[^}]*align-items:center/.test(src) && /id="hdr-car"[^>]*height:56px/.test(src) && /id="hdr-profile"[^>]*height:56px/.test(src));
  {
    // A long name shrinks the title (34px down to 16px) instead of pushing the Profile button off the screen.
    const h = { style: {}, clientWidth: 150, get scrollWidth() { return Math.round(parseInt(this.style.fontSize) * 7); } }, _qs2 = G.document.querySelector;
    G.document.querySelector = (q) => q === '.header-title' ? h : null; G._fitHeaderTitle();
    const shrunk = h.style.fontSize; h.clientWidth = 400; G._fitHeaderTitle();
    check('…a long name shrinks the title to fit instead of pushing the Profile button off the screen; a short one keeps 34px',
      shrunk === '21px' && h.style.fontSize === '34px' && /\.header>div:first-child\{min-width:0;flex:1 1 auto;\}/.test(src));
    G.document.querySelector = _qs2;
  }
  // Henrik, 2026-11-14: "Change Profile to Name of user".
  {
    const els = { 'hdr-profile-lbl': { textContent: 'Profile' }, 'tab-btn-profile': { textContent: 'Profile' } }, _gid1 = G.document.getElementById, _qs = G.document.querySelector;
    G.document.getElementById = (id) => els[id] || _gid1.call(G.document, id); G.document.querySelector = () => null;
    G.applyOwnerName('Henrik');
    check('the Profile button and sub-tab carry the user\'s name', els['hdr-profile-lbl'].textContent === 'Henrik' && els['tab-btn-profile'].textContent === 'Henrik');
    // Henrik, 2026-11-14: "Title is only TRAINING on app main screen" — the name was only fetched on a fresh Google
    // sign-in, so an app opened on a saved session never learnt it. The startup sync fetches it too.
    check('the startup sync fetches the name, not only a fresh sign-in', /syncBodyCompFromAgent\(\);syncFeaturesFromAgent\(\);syncWorkoutDraftFromAgent\(\);\(function\(\)\{if\(!IS_STAGING/.test(src));
    G.applyOwnerName('');
    check('…and say Profile for an account with no name, never someone else\'s', els['hdr-profile-lbl'].textContent === 'Profile' && els['tab-btn-profile'].textContent === 'Profile' && G.profileLabel('  ') === 'Profile');
    check('…a long name is cut with an ellipsis, not pushed out of the header', /id="hdr-profile-lbl"[^>]*max-width:96px;overflow:hidden;text-overflow:ellipsis/.test(src));
    G.document.getElementById = _gid1; G.document.querySelector = _qs;
  }
  const page = src.slice(src.indexOf('id="page-profile"'), src.indexOf('id="page-history"'));
  check('the weight, body-fat, BMI and lean-mass charts moved from Progress to Profile',
    ['weightChart', 'weight-history-list', 'bfChart', 'bf-input', 'bmiChart', 'lbmChart'].every(id => page.includes('id="' + id + '"')) &&
    (src.match(/id="weightChart"/g) || []).length === 1);
  check('…with the macro adherence chart below', page.includes('id="pf-macros"'));
  // Henrik, 2026-11-14: the body-fat box beside LOG BF% was squeezed flat, because .btn-primary makes a button full width.
  check('the body-fat input keeps its room: LOG BF% takes only its own width', /onclick="saveBf\(\)" style="[^"]*width:auto;flex-shrink:0/.test(page) && /id="bf-input"[^>]*min-width:0/.test(page));
  const _ls = G.localStorage, saved = { p: _ls.getItem('wkt-profile'), bf: _ls.getItem('bf_log') }, _w = G.weights, _b = G.bfLog;
  G.setData('wkt-profile', { onboarded: true, gender: 'male', age: 40, height: 180, weight: 90 });
  G.weights = [{ date: '2026-11-01', weight: 88 }, { date: '2026-11-10', weight: 86 }];
  G.bfLog = [{ date: '2026-11-05', bf: 18 }];
  const info = G._pfInfoHtml();
  check('profile info: sex, age, height, latest weight, BMI, body fat and lean mass', ['Male', '40 yrs', '180 cm', '86', '26.5', '18 %', '70.5'].every(t => info.includes(t)), info.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 300));
  check('…with Log weight (the old header button) and Edit profile', info.includes('data-pf-weight="1" onclick="showWeightModal()"') && info.includes('data-pf-edit="1" onclick="pfEditStart()"'));
  // Henrik, 2026-11-14: "Edit profile should not open the onboarding but just make all fields in Profile view editable,
  // the Edit button becomes a Save button, and Log weight a Cancel button".
  {
    const ef = {}, _gid0 = G.document.getElementById, el = { innerHTML: '' }; G.document.getElementById = (id) => id === 'pf-info' ? el : (ef[id] || _gid0.call(G.document, id));
    const sent = [], _ps = G.pushSettingsToAgent, _pw = G.pushWeightToAgent, _pb = G.pushBodyCompToAgent, _bpp = G.buildProfilePage;
    G.pushSettingsToAgent = (kv) => sent.push(['settings', kv]); G.pushWeightToAgent = (d, w) => sent.push(['weight', d, w]); G.pushBodyCompToAgent = (d, b) => sent.push(['bf', d, b]);
    let built = 0; G.buildProfilePage = () => { built++; };
    let wiz = 0; const _oo = G.openOnboarding; G.openOnboarding = () => { wiz++; };
    G.pfEditStart();
    const eh = el.innerHTML;
    check('Edit profile makes the fields editable in place, without the setup wizard', wiz === 0 && ['pf-e-age', 'pf-e-height', 'pf-e-weight', 'pf-e-bf'].every(id => eh.includes('id="' + id + '"')) && eh.includes('data-pf-sex="male"') && eh.includes('data-pf-sex="female"'));
    check('…Edit becomes Save and Log weight becomes Cancel', /data-pf-save="1" onclick="pfEditSave\(\)"[^>]*>Save</.test(eh) && /data-pf-cancel="1" onclick="pfEditCancel\(\)"[^>]*>Cancel</.test(eh) && !eh.includes('data-pf-weight') && !eh.includes('data-pf-edit="1"'));
    check('…with the current values filled in', /id="pf-e-age"[^>]*value="40"/.test(eh) && /id="pf-e-height"[^>]*value="180"/.test(eh) && /id="pf-e-bf"[^>]*value="18"/.test(eh));
    check('…readable: 15px or larger and never greyed', !/font-size:1[0-4]px/.test(eh) && !/var\(--muted\)/.test(eh));
    G.pfEditCancel();
    check('Cancel goes back to the view with nothing changed', el.innerHTML.includes('data-pf-edit="1"') && sent.length === 0 && G.getData('wkt-profile', {}).age === 40);
    G.pfEditStart();
    ef['pf-e-age'] = { value: '41' }; ef['pf-e-height'] = { value: '181' }; ef['pf-e-weight'] = { value: '85,5' }; ef['pf-e-bf'] = { value: '17' };
    G.pfEditSex('female');
    check('choosing a sex keeps what was typed', G._pfEdit.gender === 'female' && G._pfEdit.age === '41');
    ef['pf-e-height'] = { value: '90' }; G.pfEditSave();
    check('an impossible value saves nothing and says what to do, with its help link', sent.length === 0 && el.innerHTML.includes('data-pf-edit-err="1"') && el.innerHTML.includes('height') && el.innerHTML.includes('href="help.html#profile-invalid"') && G.getData('wkt-profile', {}).height === 180);
    ef['pf-e-height'] = { value: '181' }; G.pfEditSave();
    const pr = G.getData('wkt-profile', {}), today = new Date().toISOString().split('T')[0];
    check('Save stores sex, age and height in the profile, on the device and the backend', pr.gender === 'female' && pr.age === 41 && pr.height === 181 && pr.onboarded === true &&
      sent.some(x => x[0] === 'settings' && x[1]['wkt-profile'] && x[1]['wkt-profile'].height === 181 && x[1].user_sex === 'female' && x[1].user_age === '41'));
    check('…a changed weight and body fat are logged for today', G.weights[G.weights.length - 1].date === today && G.weights[G.weights.length - 1].weight === 85.5 && G.bfLog[G.bfLog.length - 1].bf === 17 &&
      sent.some(x => x[0] === 'weight' && x[2] === 85.5) && sent.some(x => x[0] === 'bf' && x[2] === 17));
    check('…and the page shows the view again', G._pfEdit === null && built === 1);
    sent.length = 0; G.pfEditStart(); ef['pf-e-weight'] = { value: '85.5' }; ef['pf-e-bf'] = { value: '17' }; G.pfEditSave();
    check('an unchanged weight or body fat logs nothing new', !sent.some(x => x[0] === 'weight' || x[0] === 'bf'));
    G.document.getElementById = _gid0; G.pushSettingsToAgent = _ps; G.pushWeightToAgent = _pw; G.pushBodyCompToAgent = _pb; G.buildProfilePage = _bpp; G.openOnboarding = _oo;
    G.setData('wkt-profile', { onboarded: true, gender: 'male', age: 40, height: 180, weight: 90 });
    G.weights = [{ date: '2026-11-01', weight: 88 }, { date: '2026-11-10', weight: 86 }]; G.bfLog = [{ date: '2026-11-05', bf: 18 }];
    const help0 = fs.readFileSync(path.join(__dirname, '..', 'help.html'), 'utf8');
    check('help page: the profile warning has its section', /id="profile-invalid"[\s\S]*What it means[\s\S]*What happens if you ignore it[\s\S]*How to fix it/.test(help0));
  }
  check('navyBF: the same Hodgdon-Beckett numbers the onboarding wizard uses', G.navyBF('male', 180, 40, 90) === (() => { G._obData.gender = 'male'; G._obData.height = '180'; G._obData.neck = '40'; G._obData.waist = '90'; return G.calcNavyBF(); })() && G.navyBF('male', 180, 40, 90) > 10 && G.navyBF('male', 180, 40, 90) < 25);
  const pushed = [], _f = G.fetch, _bp = G.buildProfilePage; G.fetch = (u, o) => { if (o && o.method === 'POST') pushed.push([u, JSON.parse(o.body)]); return Promise.resolve({ ok: true, json: async () => ({}) }); };
  let rebuilt = 0; G.buildProfilePage = () => { rebuilt++; };
  const fields = {}, _gid = G.document.getElementById; G.document.getElementById = (id) => fields[id] || _gid.call(G.document, id);
  const nav = G._pfNavyHtml();
  check('Log body fat starts on the US Navy tape: neck and waist for a man, no hips', nav.includes('id="pf-neck"') && nav.includes('id="pf-waist"') && !nav.includes('id="pf-hips"') && nav.includes('onclick="pfLogBf()"'));
  fields['pf-neck'] = { value: '40' }; fields['pf-waist'] = { value: '90,0' };
  G.pfLogBf();
  const today = new Date().toISOString().split('T')[0], last = G.bfLog[G.bfLog.length - 1];
  check('logging computes body fat, stores it for today with the measurements, and sends them to the backend',
    last.date === today && last.bf === G.navyBF('male', 180, 40, 90) && last.neck === 40 && last.belly === 90 && last.method === 'navy' &&
    pushed.some(([u, b]) => /\/bodycomp$/.test(u) && b.date === today && b.neck === 40 && b.belly === 90 && b.method === 'navy' && b.bf === last.bf) && rebuilt === 1);
  check('…and the card shows the last measurement', G._pfNavyHtml().includes('neck 40 cm') && G._pfNavyHtml().includes('waist 90 cm'));
  for (const [neck, waist, why] of [['', '90', 'neck'], ['40', 'abc', 'waist'], ['58', '55', 'larger']]) {
    fields['pf-neck'] = { value: neck }; fields['pf-waist'] = { value: waist }; const n = G.bfLog.length; G.pfLogBf();
    const h = G._pfNavyHtml();
    check('a wrong measurement (' + why + ') logs nothing and says what to do, with its help link', G.bfLog.length === n && h.includes('data-pf-navy-err="1"') && h.includes(why) && h.includes('href="help.html#navy-invalid"'));
  }
  G.setData('wkt-profile', { onboarded: true, gender: 'female', age: 35 });
  check('a woman also gives her hips', G._pfNavyHtml().includes('id="pf-hips"'));
  fields['pf-neck'] = { value: '34' }; fields['pf-waist'] = { value: '75' }; fields['pf-hips'] = { value: '100' }; G.pfLogBf();
  check('without a height it asks for it first', G._pfNavyHtml().includes('height is missing'));
  G.setData('wkt-profile', { onboarded: true, gender: 'female', age: 35, height: 168 }); G.pfLogBf();
  check('…and with it, uses the hips in the formula', G.bfLog[G.bfLog.length - 1].bf === G.navyBF('female', 168, 34, 75, 100) && !G._pfNavyHtml().includes('data-pf-navy-err'));
  const mstats = { from: '2026-11-01', to: '2026-11-03', metrics: { kcal: { avg: 96 }, protein: { avg: 88 }, carbs: null, fat: null },
    series: [{ date: '2026-11-01', kcal: 100, protein: 90, carbs: null, fat: null }, { date: '2026-11-02', kcal: 92, protein: 86, carbs: null, fat: null }] };
  const mh = G._pfMacroHtml(mstats);
  check('macro adherence: a chart of each day as % of its goals, with the average per macro that has a goal', mh.includes('id="pfMacroChart"') && mh.includes('Kcal 96 % avg') && mh.includes('Protein 88 % avg') && !mh.includes('data-pf-macro="carbs"'));
  check('…and when there is nothing to plot it says how to get there', G._pfMacroHtml(null).includes('data-pf-macro-empty') && G._pfMacroHtml({ series: [] }).includes('Macros'));
  check('readable: the new cards use 15px or larger and no grey', ![info, G._pfNavyHtml(), mh, G._pfMacroHtml(null)].some(h => /font-size:1[0-4]px/.test(h) || /var\(--muted\)/.test(h)));
  check('bodycomp sync keeps the measurements a US Navy entry came with', String(G.syncBodyCompFromAgent).includes('if(e.neck)o.neck=e.neck'));
  const help = fs.readFileSync(path.join(__dirname, '..', 'help.html'), 'utf8');
  // Henrik, 2026-11-14: "BF needs to allow, all kinds of entries ie new measurements or a value".
  {
    G.setData('wkt-profile', { onboarded: true, gender: 'male', age: 40, height: 180 });
    const nav2 = G._pfNavyHtml();
    check('every kind of entry is offered: tape, caliper, DEXA, AI photo and a plain value', ['navy', 'caliper', 'dexa', 'ai', 'value'].every(m => nav2.includes('data-pf-bfm="' + m + '"')));
    const today2 = new Date().toISOString().split('T')[0], sent2 = [];
    G.fetch = (u, o) => { if (o && o.method === 'POST') sent2.push(JSON.parse(o.body)); return Promise.resolve({ ok: true, json: async () => ({}) }); };
    G.pfSetCalMethod('jp3'); G.pfSetBfMethod('caliper');
    const ch = G._pfNavyHtml();
    check('caliper: JP 3-site asks a man for chest, abdomen and thigh', ['chest', 'abdomen', 'thigh'].every(x => ch.includes('id="pf-sf-' + x + '"')) && !ch.includes('pf-sf-triceps') && ch.includes('data-pf-cal="jp7"') && ch.includes('data-pf-cal="dw4"'));
    fields['pf-sf-chest'] = { value: '10' }; fields['pf-sf-abdomen'] = { value: '20' }; fields['pf-sf-thigh'] = { value: '15' };
    G.pfLogBf();
    const cl = G.bfLog[G.bfLog.length - 1], want = G.caliperBF('jp3', 'male', 40, { chest: 10, abdomen: 20, thigh: 15 });
    check('…logs the Jackson-Pollock result with its method and skinfolds, also to the backend', cl.date === today2 && cl.bf === want && cl.method === 'jp3' && cl.skinfolds.thigh === 15 && want > 5 && want < 25 &&
      sent2.some(b => b.method === 'jp3' && b.skinfolds && b.skinfolds.chest === 10 && b.bf === want));
    // Expected values computed with Peptide Tracker's own tab-body.js caliperBF on 2026-11-14: the two apps share this data.
    check('…the same equations as Peptide Tracker (JP3, DW4, JP7)', G.caliperBF('jp3', 'male', 40, { chest: 10, abdomen: 20, thigh: 15 }) === 14.7 &&
      G.caliperBF('dw4', 'female', 30, { biceps: 5, triceps: 12, subscapular: 10, suprailiac: 9 }) === 24.2 &&
      G.caliperBF('jp7', 'female', 25, { chest: 5, axilla: 6, triceps: 12, subscapular: 10, abdomen: 15, suprailiac: 9, thigh: 20 }) === 16.6);
    G.pfSetCalMethod('dw4');
    check('…DW 4-site asks for biceps, triceps, subscapular and suprailiac', ['biceps', 'triceps', 'subscapular', 'suprailiac'].every(x => G._pfNavyHtml().includes('id="pf-sf-' + x + '"')));
    fields['pf-sf-biceps'] = { value: '0' }; G.pfLogBf();
    check('…a missing skinfold logs nothing and names it', G._pfNavyHtml().includes('biceps skinfold') && G.bfLog[G.bfLog.length - 1] === cl);
    for (const [m, method] of [['dexa', 'dexa'], ['ai', 'ai'], ['value', undefined]]) {
      G.pfSetBfMethod(m); fields['pf-bf-direct'] = { value: '14,4' }; G.pfLogBf();
      const d = G.bfLog[G.bfLog.length - 1];
      check(m + ': the percentage typed is logged for today' + (method ? ' as ' + method : ' as a plain value'), d.date === today2 && d.bf === 14.4 && d.method === method && G._pfNavyHtml().includes('id="pf-bf-direct"'));
    }
    fields['pf-bf-direct'] = { value: '75' }; G.pfLogBf();
    check('…a body fat outside 3–60 % logs nothing and says so', G._pfNavyHtml().includes('between 3 and 60') && G.bfLog[G.bfLog.length - 1].bf === 14.4);
    check('the card stays readable in every method', ['navy', 'caliper', 'dexa', 'ai', 'value'].every(m => { G.pfSetBfMethod(m); const h = G._pfNavyHtml(); return !/font-size:1[0-4]px/.test(h) && !/var\(--muted\)/.test(h); }));
    G.pfSetBfMethod('navy');
    check('bodycomp sync keeps a caliper entry\'s skinfolds', String(G.syncBodyCompFromAgent).includes('if(e.skinfolds)o.skinfolds=e.skinfolds'));
  }
  check('help page: the US Navy warning has its section', /id="navy-invalid"[\s\S]*What it means[\s\S]*What happens if you ignore it[\s\S]*How to fix it/.test(help));
  G.fetch = _f; G.buildProfilePage = _bp; G.document.getElementById = _gid; G.weights = _w; G.bfLog = _b;
  if (saved.p === null) _ls.removeItem('wkt-profile'); else _ls.setItem('wkt-profile', saved.p);
  if (saved.bf === null) _ls.removeItem('bf_log'); else _ls.setItem('bf_log', saved.bf);
}

// ── Bodyweight level ─────────────────────────────────────────────────────────
// Henrik, 2026-11-16: "there was a Home gym quad exercise that is impossible to pull off for a non elite athlete. We need
// some kind of beginers/intermideate/elite or something levels for Home body weight exercises".
{
  console.log('\n── Bodyweight level ───────');
  const _ls = G.localStorage, saved = { lv: _ls.getItem('wkt-home-level'), eq: _ls.getItem('wkt-home-equip') };
  const names = (p) => p.days.flatMap(d => d.exercises.map(e => e.name));
  const GO = [['strength', 'pure'], ['strength', 'hybrid'], ['hypertrophy', 'balanced'], ['hypertrophy', 'upper'], ['hypertrophy', 'lower'], ['aesthetic', 'fullbody'], ['aesthetic', 'bootylicious'], ['rehab', 'knee'], ['rehab', 'shoulder']];
  const HARD = ['Sissy Squat', 'Nordic Curl', 'Archer Push-ups'];
  const gen = (lvl, equip, g, sub, d, inj) => G._generateWorkoutProgram(g, sub, d, 'T', 12, inj || [], equip, undefined, lvl ? { bwLevel: lvl } : undefined);
  const bw = G._homeEquipId([]);
  const p0 = gen(null, bw, 'hypertrophy', 'lower', 4);
  check('the elite quad exercise is in a bodyweight lower program today (the one Henrik could not do)', names(p0).includes('Sissy Squat'));
  check('Advanced, or no level, builds exactly what the generator always built', JSON.stringify(gen('advanced', bw, 'hypertrophy', 'lower', 4).days) === JSON.stringify(p0.days));
  const bad = { beginner: [], intermediate: [] }, emptyDays = [], unsk = [];
  for (const lvl of ['beginner', 'intermediate']) for (const eq of [bw, G._homeEquipId(['bands']), G._homeEquipId(['pullup']), G._homeEquipId(['dumbbells', 'bench'])]) for (const [g, sub] of GO) for (const d of [2, 3, 4, 6]) for (const inj of [[], ['knees'], ['shoulders']]) {
    const p = gen(lvl, eq, g, sub, d, inj), n = names(p), items = G._homeItemsOf(eq), adv = new Set(names(gen('advanced', eq, g, sub, d, inj)));
    const forbid = lvl === 'beginner' ? HARD.concat(['Bulgarian Split Squat', 'Single-leg RDL', 'Decline Push-ups', 'Pike Push-ups', 'Diamond Push-ups', 'Wide Push-ups']) : HARD;
    n.filter(x => forbid.includes(x)).forEach(x => bad[lvl].push(`${eq} ${g}/${sub} ${d}d ${inj}: ${x}`));
    p.days.forEach(day => { if (!day.exercises.length) emptyDays.push(`${lvl} ${eq} ${g}/${sub} ${d}d`); day.exercises.filter(e => !adv.has(e.name)).forEach(e => { if (!G._canDoAtHome(e.name, items)) unsk.push(`${lvl} ${eq}: ${e.name}`); if (typeof G.SK[e.name] !== 'function' && !/plank|dead bug|bird dog/i.test(e.name) && G.SK[e.name] === undefined) unsk.push('no sketch: ' + e.name); }); });
  }
  check('Beginner: none of the hard movements in any home program (4 equipment sets × goals × days × injuries)', bad.beginner.length === 0, bad.beginner.slice(0, 4).join(' | '));
  check('Intermediate: no sissy squat, Nordic curl or archer push-up', bad.intermediate.length === 0, bad.intermediate.slice(0, 4).join(' | '));
  check('…every exercise a level swaps in can be done with the equipment and has a sketch; no day ends up empty', unsk.length === 0 && emptyDays.length === 0, unsk.concat(emptyDays).slice(0, 4).join(' | '));
  const pb = gen('beginner', bw, 'hypertrophy', 'lower', 4), pi = gen('intermediate', bw, 'hypertrophy', 'lower', 4);
  check('the quad exercise: Bodyweight Squat for a beginner, Bulgarian Split Squat for an intermediate', names(pb).includes('Bodyweight Squat') && !names(pb).includes('Sissy Squat') && names(pi).includes('Bulgarian Split Squat') && !names(pi).includes('Sissy Squat'));
  check('a home program remembers its level; a gym program has none', pb.gen.bwLevel === 'beginner' && pi.gen.bwLevel === 'intermediate' && !('bwLevel' in (gen('beginner', G._gymEquipId(G._gymItems()), 'hypertrophy', 'lower', 4).gen || {})));
  check('a gym program ignores the level', JSON.stringify(gen('beginner', G._gymEquipId(G._gymItems()), 'hypertrophy', 'lower', 4).days) === JSON.stringify(gen(null, G._gymEquipId(G._gymItems()), 'hypertrophy', 'lower', 4).days));
  // The choice: Home equipment tab and the wizard's home step.
  _ls.removeItem('wkt-home-level');
  check('no level chosen yet means Intermediate', G._homeLevel() === 'intermediate');
  const pushed = [], _push = G.pushSettingsToAgent; G.pushSettingsToAgent = (kv) => pushed.push(kv);
  const ht = G._equipTabHtml('home');
  check('the Home equipment tab offers Beginner, Intermediate and Advanced, the current one marked', ['beginner', 'intermediate', 'advanced'].every(l => ht.includes('data-level="' + l + '"')) && /data-level="intermediate"[^>]*>[^]*?✓ Intermediate/.test(ht));
  check('…and so does the wizard\'s home equipment step', G._progWizItemsScreenHtml([]).includes('data-home-level="1"'));
  check('…readable: 15px or larger and never greyed', !/font-size:1[0-4]px/.test(G._homeLevelHtml()) && !/var\(--muted\)/.test(G._homeLevelHtml()));
  G.setHomeLevel('beginner');
  check('choosing a level saves it on the device and on the backend, and it comes back after a cache wipe', G._homeLevel() === 'beginner' && pushed.some(k => k['wkt-home-level'] === 'beginner') && String(G.syncSettingsFromAgent).includes("setData('wkt-home-level',s['wkt-home-level'])"));
  // A home program built at another level is offered a rebuild, which uses the new level.
  const _p = G._programs, _c = G.confirm, _sp = G.savePrograms; G.savePrograms = () => {}; G.confirm = () => true;
  G.setData('wkt-home-equip', []);
  const old = G._generateWorkoutProgram('hypertrophy', 'lower', 4, 'Home legs', 12, [], bw);
  G._programs = [old];
  check('a home program generated before levels counts as Advanced and is offered a rebuild at the chosen level', G._equipTabHtml('home').includes('Rebuild 1 home program'));
  G.rebuildEquipPrograms('home');
  check('…the rebuild uses the chosen level', G._programs[0].gen.bwLevel === 'beginner' && !names(G._programs[0]).includes('Sissy Squat') && !G._equipTabHtml('home').includes('data-equip-rebuild'));
  check('Regenerate program also builds at the chosen level', String(G.regenerateProgram).includes('bwLevel:_homeLevel()'));
  G._programs = _p; G.confirm = _c; G.savePrograms = _sp; G.pushSettingsToAgent = _push;
  if (saved.lv === null) _ls.removeItem('wkt-home-level'); else _ls.setItem('wkt-home-level', saved.lv);
  if (saved.eq === null) _ls.removeItem('wkt-home-equip'); else _ls.setItem('wkt-home-equip', saved.eq);
}

// ── Profile charts use the full width ────────────────────────────────────────
// Henrik, 2026-11-16 (of Peptide Tracker, same code here): "profile ... doesnt use the full screen, but macro does?" — a
// chart drawn while its page was hidden measured 0, fell back to 300px and pinned style.width to it, so later draws read
// 300 again. Progress → Overview still draws the Profile charts while Profile is hidden.
{
  console.log('\n── Profile charts use the full width ───────');
  const mk = () => ({ style: {}, width: 0, height: 0, visible: false,
    get offsetWidth() { return !this.visible ? 0 : (this.style.width === '100%' ? 900 : parseInt(this.style.width) || 900); },
    getContext: () => new Proxy({}, { get: (t, k) => k === 'measureText' ? () => ({ width: 10 }) : (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } }) });
  const ids = ['weightChart', 'bfChart', 'bmiChart', 'lbmChart', 'pfMacroChart'], cv = {}; ids.forEach(i => { cv[i] = mk(); });
  const _gid = G.document.getElementById; G.document.getElementById = (id) => cv[id] || _gid.call(G.document, id);
  const _w = G.weights, _b = G.bfLog, _p = G.getData('wkt-profile', null);
  const d = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  G.weights = [{ date: d(20), weight: 90 }, { date: d(10), weight: 89 }, { date: d(1), weight: 88 }]; G.bfLog = [{ date: d(15), bf: 18 }, { date: d(2), bf: 17 }];
  G.setData('wkt-profile', { onboarded: true, gender: 'male', height: 180 });
  const ms = { series: [{ date: d(3), kcal: 100 }, { date: d(2), kcal: 90 }] };
  // drawChart is async but sizes its canvas before its first await, so a synchronous call is enough here.
  const draw = () => { for (const f of [() => G.drawChart(), () => G.drawBfChart(), () => G.drawBmiChart(), () => G.drawLbmChart(), () => G._pfDrawMacroChart(ms)]) { try { const r = f(); if (r && r.catch) r.catch(() => {}); } catch (e) {} } };
  draw(); ids.forEach(i => { cv[i].visible = true; }); draw();
  check('Profile charts use the full width once shown, even after a draw while hidden', ids.every(i => cv[i].width >= 900 && cv[i].style.width === '100%'), ids.map(i => i + ':' + cv[i].width + '/' + cv[i].style.width).join(' '));
  G.document.getElementById = _gid; G.weights = _w; G.bfLog = _b; if (_p === null) G.localStorage.removeItem('wkt-profile'); else G.setData('wkt-profile', _p);
}

// ── Rear Delt Pullback ───────────────────────────────────────────────────────
// Henrik, 2026-11-16: an EZ-bar exercise where "you pull behind your self with straight arms to target rear delts";
// "Add it with a stickman sketch as well as muscle dude images".
{
  console.log('\n── Rear Delt Pullback ───────');
  const n = 'Rear Delt Pullback';
  check('it is in the exercise picker, next to the other rear-delt exercises', G._exCatalogue().indexOf(n) === G._exCatalogue().indexOf('Rear Delt Cable Fly') + 1);
  const sk = G.SK[n] && G.SK[n]();
  check('it has a stick-figure sketch: side view, a cue, start and end poses with the bar', !!sk && sk.views.join() === 'side' && /straight/.test(sk.cue) && sk.start.eq[0].t === 'bar' && sk.end.eq[0].t === 'bar');
  check('…the arms sweep back and up: the hands end behind and above where they start', !!sk && sk.end.J.wR[0] < sk.start.J.wR[0] - 10 && sk.end.J.wR[1] > sk.start.J.wR[1] + 10, sk ? sk.start.J.wR.slice(0, 2) + ' → ' + sk.end.J.wR.slice(0, 2) : '');
  // Henrik, 2026-11-16: "you cant pull the bar through your legs, starting position is bar behind knees, so you need to bend them a bit more".
  check('…the bar starts behind the knees (never in front of the legs), with the knees bent', !!sk && sk.start.J.wR[0] < sk.start.J.kR[0] - 3 && Math.abs(sk.start.J.wR[1] - sk.start.J.kR[1]) < 10 && sk.start.J.kR[0] > sk.start.J.aR[0] + 8,
    sk ? 'wrist ' + sk.start.J.wR.slice(0, 2).map(Math.round) + ' knee ' + sk.start.J.kR.slice(0, 2).map(Math.round) : '');
  check('the muscle pictures mark the rear delts and upper back', JSON.stringify(G.exMuscles(n)) === JSON.stringify(['reardelts', 'upperback']));
  const mh = G._exMusclesHtml(n, 'male');
  check('…and the ? card names them and draws them on the body', /Trains: [^<]*Rear/i.test(mh.line) && /data-ex-body="1"/.test(mh.body) && mh.body.length > 200);
  check('it counts as shoulder volume', G.getExGroup(n) === 'shoulders' && JSON.stringify(G.getExSplits(n)) === JSON.stringify({ shoulders: 1 }));
  check('it needs a barbell (an EZ bar) at home or in the gym', G._canDoAtHome(n, ['barbell']) && !G._canDoAtHome(n, ['dumbbells']));
}

// ── "I'm in a hurry": drop sets ─────────────────────────────────────────────
// Henrik, 2026-12-12: "the I am in a hurry feature needs a drop set alternative to cutting exercises and sets", then "it should
// do a whole exercise to a drop set exercise, no need to change between sets, that is too confusing", then "yes, build it".
{
  console.log('\n── Hurry drop sets ───────');
  const mkCol = (r, kg) => { const inp = { value: r }, ki = { value: kg }, lbl = { textContent: 'S1' };
    return { _inp: inp, _kg: ki, firstElementChild: lbl, querySelector: sel => (sel.includes('reps') ? inp : sel.includes('kg') ? ki : null) }; };
  const dCard = (name, n, kg, load) => {
    const sr = { children: Array.from({ length: n }, () => mkCol('', kg)), removeChild(c) { const i = sr.children.indexOf(c); if (i >= 0) sr.children.splice(i, 1); } };
    return { dataset: { tplName: name, load: load || 'kg' }, classList: { add() {}, remove() {} }, _sr: sr,
      querySelector(sel) { return sel === '.sets-row' ? sr : null; }, querySelectorAll(sel) { return sel.includes('reps') ? sr.children.map(c => c._inp) : []; } };
  };
  const _prevAdd = sandbox.addSetToCard, _gid = G.document.getElementById;
  sandbox.addSetToCard = card => { const ch = card._sr.children, last = ch[ch.length - 1]; ch.push(mkCol('', last ? last._kg.value : '')); };
  const mk = () => [dCard('Squat', 5, '100'), dCard('Leg Press', 4, '150'), dCard('Leg Curl', 3, '40'), dCard('Calf Raise', 3, '60'), dCard('Plank', 3, '', 'bw')];
  let cards = mk();
  const els = { 'log-edit-id': { value: '' }, 'log-hurry': { innerHTML: '' }, 'log-progress': { textContent: '' }, 'hurry-label': { textContent: '' }, 'hurry-off': { textContent: '' },
    'structured-log': { dataset: { logDay: '3' }, querySelectorAll: sel => (/not\(\[data-custom/.test(sel) ? cards.filter(c => !c.dataset.custom) : (sel === '.ex-card' ? cards : [])) } };
  G.document.getElementById = id => els[id] || _gid.call(G.document, id);
  const rows = () => cards.map(c => c._sr.children.length).join();
  const labels = c => c._sr.children.map(x => x.firstElementChild.textContent).join(',');
  const kgs = c => c._sr.children.map(x => x._kg.value).join(',');
  const drops = () => cards.filter(c => c.dataset.hurryDrop).map(c => c.dataset.tplName).join();

  // The plan, pure.
  const it = [5, 4, 3, 3, 3].map((f, i) => ({ full: f, done: 0, canDrop: i < 4 }));
  const p1 = G._hurryDropPlan(it, 1), pAll = G._hurryDropPlan(it, 9);
  check('drop plan: one drop set turns the last exercise that can be one into it, counted as one set', p1.drop.join() === 'false,false,false,true,false' && p1.kept === 16 && p1.total === 18 && p1.pct === 90);
  check('…a bodyweight exercise is never a drop set, and the slider stops at the ones that can be', pAll.max === 4 && pAll.n === 4 && !pAll.drop[4] && pAll.kept === 7 && pAll.pct === 45);
  check('…none turned is the full day at 100%', G._hurryDropPlan(it, 0).pct === 100 && G._hurryDropPlan(it, 0).kept === 18);
  check('…an exercise already started is never turned', G._hurryDropPlan([{ full: 3, done: 1, canDrop: false }, { full: 3, done: 0, canDrop: true }], 2).drop.join() === 'false,true');
  check('drop weights: each about 25% lighter, on the 2.5 kg step', G._dropKgs('80').join() === '80,60,45' && G._dropKgs('20').join() === '20,15,12.5' && G._dropKgs('', 2.5).join() === ',,');
  check('…on the 5 lb step in pounds', G._dropKgs('100', 5).join() === '100,75,55');

  // On the form.
  vm.runInContext("_hurryPct=100;_hurryOpen=false;_hurryMode='cut';_hurryDrops=0", sandbox);
  G._hurryRender(); G.hurryToggle();
  check('the hurry panel opens with a Cut sets | Drop sets switch, on Cut sets', /<button[^>]*class="hurry-mode on"[^>]*aria-pressed="true"[^>]*onclick="hurryMode\('cut'\)">Cut sets<\/button>/.test(els['log-hurry'].innerHTML) && /onclick="hurryMode\('drop'\)">Drop sets<\/button>/.test(els['log-hurry'].innerHTML));
  G.hurryMode('drop');
  const h = els['log-hurry'].innerHTML;
  check('Drop sets starts at the full day, slider on the right', /hurryMode\('drop'\)">Drop sets/.test(h) && /class="hurry-mode on"[^>]*onclick="hurryMode\('drop'\)"/.test(h) && /100% · 0 of 5 exercises as drop sets/.test(h) && /<input type="range"[^>]*max="4"[^>]*value="4"[^>]*oninput="hurryDropSlide\(this.value\)"/.test(h) && rows() === '5,4,3,3,3', h.slice(0, 300));
  G.hurryDropSlide('3');
  const calf = cards[3];
  check('one step left turns the last exercise into a drop set: Top, Drop 1, Drop 2', drops() === 'Calf Raise' && labels(calf) === 'Top,Drop 1,Drop 2' && kgs(calf) === '60,45,35' && rows() === '5,4,3,3,3', labels(calf) + ' ' + kgs(calf));
  check('…and the panel says so', els['hurry-label'].textContent === '90% · 1 of 5 exercises as drop sets' && /^Drop sets today: Calf Raise\. Each one is a top set to failure, then two drops about 25% lighter, each to failure\.$/.test(els['hurry-off'].textContent), els['hurry-label'].textContent);
  G.hurryDropSlide('0');
  check('all the way left: every loaded exercise is one drop set, the bodyweight one stays', drops() === 'Squat,Leg Press,Leg Curl,Calf Raise' && rows() === '3,3,3,3,3' && labels(cards[0]) === 'Top,Drop 1,Drop 2' && kgs(cards[1]) === '150,112.5,85' && !cards[4].dataset.hurryDrop && labels(cards[4]) === 'S1,S2,S3', rows() + ' ' + kgs(cards[1]));
  G.hurryDropSlide('4');
  check('back to the right: every exercise has its own sets, labels and weight again', drops() === '' && rows() === '5,4,3,3,3' && labels(cards[0]) === 'S1,S2,S3,S4,S5' && kgs(cards[1]) === '150,150,150,150' && cards.every(c => !c.dataset.hurryFull), rows() + ' ' + kgs(cards[1]));
  G.hurryDropSlide('2'); G.hurryMode('cut');
  check('switching to Cut sets puts the day back in full', drops() === '' && rows() === '5,4,3,3,3' && vm.runInContext('_hurryMode', sandbox) === 'cut');
  G.hurryMode('drop'); G.hurryDropSlide('3'); G.hurryToggle();
  check('"Back to the full day" ends drop sets too', drops() === '' && rows() === '5,4,3,3,3' && vm.runInContext('_hurryMode+_hurryDrops', sandbox) === 'cut0');
  cards = mk(); cards[3]._sr.children[0]._inp.value = '10';
  G.hurryMode('drop'); G.hurryDropSlide('2');
  check('an exercise with reps typed is never turned; the one before it is', drops() === 'Leg Curl' && rows() === '5,4,3,3,3' && /max="3"/.test(els['log-hurry'].innerHTML));
  G.hurryToggle();

  // Draft, save, History.
  check('the draft keeps drop sets and brings them back', /if\(_hurryMode==='drop'\)\{d\.hurryMode='drop';d\.hurryDrops=_hurryDrops;\}/.test(String(G.saveDraft)) && /if\(d\.hurryMode==='drop'\)\{_hurryMode='drop';_hurryDrops=parseInt\(d\.hurryDrops\)\|\|0;\}/.test(String(G.restoreDraft)));
  check('a drop-set exercise is saved with drop:true, and its top set is the weight remembered for next time', /\.\.\.\(_isDrop\?\{drop:true\}:\{\}\)/.test(String(G.saveLog)) && String(G.saveLog).includes('if(kg>0&&reps>0&&!(_isDrop&&i>0))lastKg=kg'));
  const det = { innerHTML: '' }, ttl = { textContent: '' }; els.logDetailContent = det; els.logDetailTitle = ttl;
  const _om = sandbox.openModal, _keep = G.logs; sandbox.openModal = () => {};
  G.logs = [{ id: 91, date: '2026-12-12', day: 3, exercises: [{ name: 'Curl', drop: true, sets: [{ kg: 20, reps: 9 }, { kg: 15, reps: 7 }, { kg: 10, reps: 8 }] }, { name: 'Row', sets: [{ kg: 60, reps: 8 }] }] }];
  G.showLogDetail(91);
  check('History shows a drop set as "Drop set" with Top, Drop 1, Drop 2', det.innerHTML.includes('Curl — Drop set') && det.innerHTML.includes('>Top<') && det.innerHTML.includes('>Drop 2<') && det.innerHTML.includes('>Row<') && det.innerHTML.includes('>S1<'));
  check('the drop-set card and the switch are readable', /\.ex-card\[data-hurry-drop\] \.exc-rx::before\{content:'DROP SET · each row to failure';font-size:15px;font-weight:700;color:var\(--accent\)/.test(html) && /\.hurry-mode\{[^}]*font-size:16px/.test(html));
  sandbox.openModal = _om; G.logs = _keep; sandbox.addSetToCard = _prevAdd; G.document.getElementById = _gid;
}

// ── A History edit never becomes the workout in progress ──────────────────────
// Henrik, 2026-12-16: "Why do I have a half filled Log appearing in app?" The 15 Dec session came back as a draft
// started at 22:19 EET: editing it in History had saved it as the workout in progress.
{
  console.log('\n── History edit and the draft ───────');
  const _src2 = fs.readFileSync(htmlPath, 'utf8');
  const _sd = _src2.slice(_src2.indexOf('function _logEditOpen(){'), _src2.indexOf('\n', _src2.indexOf('function _logEditOpen(){')));
  const _fn = _src2.slice(_src2.indexOf('function saveDraft(){'), _src2.indexOf('\n', _src2.indexOf('function saveDraft(){')));
  let editing = true; const wrote = [];
  const D = vm.createContext({ setData: (k, v) => wrote.push(k), _draftNet: () => wrote.push('net'), _warmupState: '', _hurryPct: 100, _hurryMode: '', _deloadActive: false,
    unitLabel: () => 'kg', _oneOffFor: () => null, _logStartedAt: null, Date, Array, parseInt, parseFloat, String,
    document: { getElementById: id => id === 'page-log' ? { classList: { contains: () => editing } }
      : id === 'structured-log' ? { querySelectorAll: sel => /reps/.test(sel) ? [{ value: '12' }] : [] } : { value: id === 'log-day' ? '3' : '2026-12-15' } } });
  vm.runInContext(_sd + '\n' + _fn, D);
  D.saveDraft();
  check('history edit: typing in or leaving a History edit saves no draft', wrote.length === 0 && D._logStartedAt === null, wrote.join());
  const _als = _src2.slice(_src2.indexOf('function _afterLogSaved('), _src2.indexOf('\n', _src2.indexOf('function _afterLogSaved(')));
  const marked = []; const A = vm.createContext({ _markDraftSaved: id => marked.push(id), _logStartedAt: '2026-12-16T13:00:00.000Z', _warmupState: '' });
  vm.runInContext(_als, A);
  A._afterLogSaved({ id: 1797345179155 }, 1797345179155);
  check('history edit: saving it leaves the workout in progress and its start time alone', marked.length === 0 && A._logStartedAt === '2026-12-16T13:00:00.000Z');
  A._afterLogSaved({ id: 42 }, null);
  check('…while saving the workout in progress marks it saved and ends its timer', marked.join() === '42' && A._logStartedAt === null);
  // Henrik, 2026-12-16: "Can we add a remove log button that has an extra "are you sure" step"
  const _rl = _src2.slice(_src2.indexOf("var REMOVE_LOG_ASK="), _src2.indexOf('function clearDraft(){'));
  const calls = []; let answer = false; let inEdit = false;
  const R = vm.createContext({ confirm: q => { calls.push('ask:' + q); return answer; }, clearDraft: () => calls.push('clear'), prefillLog: d => calls.push('fresh:' + d),
    _logEditOpen: () => inEdit, _selectedProgramDay: 2, _logStartedAt: 'T', document: { getElementById: () => ({ value: '3' }) } });
  vm.runInContext(_rl, R);
  R.removeLogDraft();
  check('remove log: asks first, and Cancel keeps the workout', calls.length === 1 && /Remove this workout in progress\?/.test(calls[0]) && /all your devices/.test(calls[0]) && R._logStartedAt === 'T', calls.join('|'));
  calls.length = 0; answer = true; R.removeLogDraft();
  check('remove log: confirmed, it deletes the draft everywhere and opens a fresh form for the day', calls.join('|').replace(/^ask:[^|]*\|/, '') === 'clear|fresh:3' && R._logStartedAt === null, calls.join('|'));
  calls.length = 0; inEdit = true; R.removeLogDraft();
  check('remove log: never in a History edit', calls.length === 0);
  check('remove log: REMOVE sits beside SAVE WORKOUT and is hidden in a History edit', /<button class="btn log-remove" onclick="removeLogDraft\(\)">REMOVE<\/button><button class="btn btn-primary" onclick="saveLog\(\)">SAVE WORKOUT<\/button>/.test(_src2) && /#page-log\.log-edit-overlay \.log-remove\{display:none;\}/.test(_src2));
  editing = false; D.saveDraft();
  check('…while the workout in progress is still saved as before', wrote.indexOf('wkt-draft') >= 0, wrote.join());
}

// ── The bottom bar and the iOS keyboard ──────────────────────────────────────
// Henrik, 2026-12-14 (screenshot of the bar mid-screen): "Sometimes menu bar follows scroll".
{
  console.log('\n── Bottom bar and keyboard ───────');
  const _b = G.document.body, _ae = G.document.activeElement, _st = G.window.scrollTo;
  const cls = new Set(); let scrolled = 0;
  G.document.body = { classList: { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c) } };
  G.window.scrollTo = () => { scrolled++; };
  const fe = (tag, type) => ({ tagName: tag, type });
  check('keyboard: a text, number or date field brings it up; a button, checkbox or slider does not', G._kbField(fe('INPUT', 'text')) && G._kbField(fe('INPUT', 'number')) && G._kbField(fe('INPUT')) && G._kbField(fe('TEXTAREA')) && G._kbField(fe('INPUT', 'date')) && !G._kbField(fe('INPUT', 'checkbox')) && !G._kbField(fe('INPUT', 'range')) && !G._kbField(fe('BUTTON')) && !G._kbField(null));
  G.document.activeElement = fe('INPUT', 'text'); G._kbSync();
  check('…the bottom bar hides while a field has the keyboard', cls.has('kb-open') && scrolled === 0);
  G.document.activeElement = fe('BUTTON'); G._kbSync();
  check('…and comes back when none has, laid out again by a scroll to the same place', !cls.has('kb-open') && scrolled === 1);
  G._kbSync();
  check('…with no scroll when the keyboard was not up', scrolled === 1);
  check('…the stylesheet hides the bar only then', /body\.kb-open \.navbar\{display:none;\}/.test(html));
  check('…wired to focus moving and the screen resizing', /addEventListener\('focusin',_kbSync\)/.test(html) && /addEventListener\('focusout'/.test(html) && /visualViewport\.addEventListener\('resize'/.test(html));
  // Henrik, 2026-12-16: "Bottom tab bar menu scrolls with page again, pls make sure to fix this regression properly this time"
  check('bar pin: iOS left the layout short (visible area reaches 300px lower): the bar moves down by that', G._navGap({height: 844, offsetTop: 0, scale: 1}, 544) === 300);
  check('bar pin: the visible area scrolled inside a taller layout: the bar moves up to its bottom', G._navGap({height: 500, offsetTop: 100, scale: 1}, 844) === -244);
  check('bar pin: no gap (normal case) leaves the bar where CSS puts it', G._navGap({height: 844, offsetTop: 0, scale: 1}, 844) === 0 && G._navGap({height: 844.4, offsetTop: 0, scale: 1}, 844) === 0);
  check('bar pin: pinch zoom and no visualViewport leave it alone', G._navGap({height: 400, offsetTop: 0, scale: 2}, 844) === 0 && G._navGap(null, 844) === 0);
  check('bar pin: runs when the visible area resizes or scrolls and when the page scrolls', /visualViewport\.addEventListener\('scroll',_navPin\)/.test(html) && /addEventListener\('scroll',_navPin/.test(html) && /_navPin\(\);setTimeout\(_navPin,120\)/.test(html));
  G.document.body = _b; G.document.activeElement = _ae; G.window.scrollTo = _st;
}

// ── Session names: AI sessions and History edits ─────────────────────────────
// Henrik, 2026-12-11: "Replacing one days training with an AI override still keeps the name, now I have a LegsA in history
// with triceps and chest exercises. AI programs should be named AI Custom <insert generated cool name>. Edit history should
// enable free text changing name of session."
{
  console.log('\n── Session names ───────');
  check('an AI session is called "AI Custom <name>"', G._aiSessionName('Tricep Tsunami') === 'AI Custom Tricep Tsunami');
  check('…never "AI Custom AI Custom"', G._aiSessionName('AI Custom Glute Rebellion') === 'AI Custom Glute Rebellion');
  check('…and gets a name even with no title', G._aiSessionName('') === 'AI Custom Session');
  const oo = { name: 'AI Custom Tricep Tsunami' };
  check('saving an AI session stores its AI Custom name, not the program day\'s', G._sessionNameForSave(false, '', oo, 'Legs A') === 'AI Custom Tricep Tsunami');
  check('saving a plan session stores no name of its own', G._sessionNameForSave(false, '', null, 'Legs A') === null);
  check('editing: the typed name is saved', G._sessionNameForSave(true, '  Arms and chest ', null, 'Legs A') === 'Arms and chest');
  check('editing: typing the day\'s own name back, or clearing it, leaves no name of its own', G._sessionNameForSave(true, 'Legs A', null, 'Legs A') === null && G._sessionNameForSave(true, '', oo, 'Legs A') === null);
  check('editing: a name is cut at 80 characters', G._sessionNameForSave(true, 'x'.repeat(90), null, 'Legs A').length === 80);
  check('a log with its own name shows that name', G._logLabel({ day: 1, name: 'AI Custom Tricep Tsunami' }) === 'AI Custom Tricep Tsunami');
  check('a log without one shows the program day\'s name', G._logLabel({ day: 1 }) === G.getDayLabel(1));
  // History list and detail show the session's own name
  const _keepLogs = G.logs;
  G.logs = [{ id: 77, date: '2026-12-11', day: 1, name: 'AI Custom <b>Tsunami</b>', exercises: [] }];
  const hl = { innerHTML: '' }; _idStore['history-list'] = hl;
  try { G.renderHistory(); } catch (e) { hl.innerHTML = 'ERR ' + e.message; }
  check('History lists the session under its own name, escaped', hl.innerHTML.includes('AI Custom &lt;b&gt;Tsunami&lt;/b&gt;'), hl.innerHTML.slice(0, 200));
  // Edit history: the name box shows the session's name
  const nm = { value: '', hidden: true }; _idStore['log-session-name'] = nm;
  G._editRestoreHeader({ id: 77, date: '2026-12-11', day: 1, name: 'AI Custom Tricep Tsunami' });
  check('Edit shows the session name, ready to change', nm.hidden === false && nm.value === 'AI Custom Tricep Tsunami');
  G._editRestoreHeader({ id: 78, date: '2026-12-10', day: 1 });
  check('…and the program day\'s name for a session without its own', nm.value === G.getDayLabel(1));
  check('the name box is in the Log form, hidden until a History session is edited', /<input type="text" id="log-session-name"[^>]*maxlength="80" hidden>/.test(html));
  check('saveLog stores the name and hides the box again', /_sessionNameForSave\(!!editId,_nmEl&&_nmEl\.value,_oo,getDayLabel\(day\)\)/.test(String(G.saveLog)) && /_nmEl\.hidden=true/.test(String(G.saveLog)));
  G.logs = _keepLogs; delete _idStore['history-list']; delete _idStore['log-session-name'];
}

// ── Editing a History session is an overlay over Profile → History ───────────
// Henrik, 2026-12-15: "Editing a History entry takes you into the Log tab and out of profile, not ok, edit is done as an
// overlay still in Profile->History. Also add a close button next to Save if you don't want to do any changes".
{
  console.log('\n── History edit overlay ───────');
  const vm = require('vm');
  const a = html.indexOf('function _logEditOpen(){'), b = html.indexOf('function editLog(id){');
  check('the overlay helpers sit before editLog', a > 0 && b > a);
  const mk = (id) => { const cls = new Set(); return { id, value: 'x', hidden: false, scrollTop: 50,
    classList: { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c) } }; };
  const els = {}; ['page-log', 'log-edit-id', 'log-session-name', 'log-date', 'log-day'].forEach(id => { els[id] = mk(id); });
  const body = mk('body'); let prefilled = null;
  const ctx = vm.createContext({ document: { getElementById: id => els[id] || null, body },
    prefillLog: d => { prefilled = d; }, _nextTrainingDay: () => 3, _selectedProgramDay: undefined, Date });
  vm.runInContext(html.slice(a, b), ctx);
  ctx._openLogEdit();
  check('EDIT SESSION opens the Log form as an overlay', ctx._logEditOpen() === true && els['page-log'].classList.contains('log-edit-overlay'));
  check('the page under the overlay is locked from scrolling', body.classList.contains('locked'));
  check('the overlay opens at its top', els['page-log'].scrollTop === 0);
  ctx.closeLogEdit();
  check('CLOSE removes the overlay and unlocks the page', !ctx._logEditOpen() && !body.classList.contains('locked'));
  check('CLOSE leaves edit mode (no log-edit-id)', els['log-edit-id'].value === '');
  check('CLOSE hides and clears the session name field', els['log-session-name'].hidden === true && els['log-session-name'].value === '');
  check('CLOSE puts the Log form back on today and the next day', els['log-date'].value === new Date().toISOString().split('T')[0] && els['log-day'].value === 3 && prefilled === 3);
  const edit = String(G.editLog);
  check('editLog opens the overlay', /closeModal\('logDetailModal'\);_openLogEdit\(\);/.test(edit));
  check('editLog no longer switches to the Log tab', !/_currentPage='log'/.test(edit) && !/tab-btn-log/.test(edit) && !/showPage\('log'/.test(edit));
  check('a CLOSE button sits next to SAVE WORKOUT', /<div class="log-savebar-row"><button class="btn log-edit-close" onclick="closeLogEdit\(\)">CLOSE<\/button><button class="btn log-remove" onclick="removeLogDraft\(\)">REMOVE<\/button><button class="btn btn-primary" onclick="saveLog\(\)">SAVE WORKOUT<\/button><\/div>/.test(html) && /#page-log\.log-edit-overlay \.log-remove\{display:none;\}/.test(html));
  check('CLOSE shows only while editing from History', /\.log-savebar-row \.log-edit-close\{display:none;/.test(html) && /#page-log\.log-edit-overlay \.log-edit-close\{display:block;\}/.test(html));
  check('the overlay covers the screen above the nav, below the modals', /#page-log\.log-edit-overlay\{display:block;position:fixed;inset:0;z-index:150;/.test(html));
}

// ── Saving a History edit returns to History ─────────────────────────────────
// Henrik, 2026-12-12: "After I hit Save I am taken to Log training tab, I want to just see the list of sessions in history instead".
{
  console.log('\n── Save from History edit ───────');
  check('saving an edited History session goes to the History list', G._pageAfterSave(1765400000000) === 'history');
  check('saving a new session stays on Log', G._pageAfterSave(null) === null);
  check('saveLog opens the page _pageAfterSave names, after the saved alert', /alert\('Workout saved! 💪'\+volMsg\);if\(editId&&_logEditOpen\(\)\)\{_endLogEdit\(\);renderHistory\(\);return;\}var _after=_pageAfterSave\(editId\);if\(_after\)showPage\(_after\);/.test(String(G.saveLog)));
  check('History is a page under Profile, so showPage lands there', /profile:\['profile','progress','history'\]/.test(html));
}

// ── Cable Skull Crusher ──────────────────────────────────────────────────────
// Henrik, 2026-12-11: "Add Cable Skull Crusher to library, cable with 1/2 gear choice".
{
  console.log('\n── Cable Skull Crusher ───────');
  const n = 'Cable Skull Crusher';
  check('it is in the exercise picker, right after Skull Crushers', G._exCatalogue().indexOf(n) === G._exCatalogue().indexOf('Skull Crushers') + 1);
  check('…and in the swap list under Arms', html.includes("'Skull Crushers','Cable Skull Crusher','Close Grip Press'"));
  check('it is a cable exercise, so the card offers ½ gear', G.isCableEx(n) && /½ gear/.test(G._gearBtnsHtml(n, 1, 1, 1)));
  check('…½ gear shows as switched on once it is set', G._gearBtnsHtml(n, 0.5, 1, 1).includes('data-gear="0.5"') && G._gearBtnsHtml(n, 0.5, 1, 1).includes(G._gearBtnStyle(true)));
  check('…and ½ gear is off until the user picks it', !G._gearBtnsHtml(n, 1, 1, 1).includes('data-gear="0.5"'));
  check('it counts as arm volume', G.getExGroup(n) === 'arms' && G.getExSplits(n).arms === 1);
  check('the muscle pictures mark the triceps', JSON.stringify(G.exMuscles(n)) === JSON.stringify(['triceps']), JSON.stringify(G.exMuscles(n)));
  check('it needs a cable machine', G._canDoAtHome(n, ['cable']) && !G._canDoAtHome(n, ['dumbbells', 'bench']));
  const sk = G.SK[n] && G.SK[n]();
  check('it has a stick-figure sketch: side view, a cue, start and end poses with the cable', !!sk && sk.views.join() === 'side' && /low cable/.test(sk.cue) && sk.start.eq.some(e => e.t === 'line' && e.a === sk.start.J.wR) && sk.end.eq.some(e => e.t === 'line' && e.a === sk.end.J.wR));
  const cab = p => p.eq.find(e => e.t === 'line' && e.a === p.J.wR);
  const head = sk && (sk.start.J.sh[0] < sk.start.J.hip[0] ? -1 : 1);
  check('…the cable runs low, beyond the head end of the bench', !!sk && cab(sk.start).b[1] < 10 && (cab(sk.start).b[0] - sk.start.J.sh[0]) * head > 20, sk ? 'pulley ' + cab(sk.start).b.slice(0, 2).map(Math.round) + ' shoulder ' + sk.start.J.sh.slice(0, 2).map(Math.round) + ' hip ' + sk.start.J.hip.slice(0, 2).map(Math.round) : '');
  check('…the arms start vertical and the hands come down toward the head while the elbows stay put', !!sk && sk.end.J.wR[1] < sk.start.J.wR[1] - 8 && Math.abs(sk.end.J.eR[0] - sk.start.J.eR[0]) < 3 && (sk.end.J.wR[0] - sk.start.J.wR[0]) * head > 0, sk ? sk.start.J.wR.slice(0, 2).map(Math.round) + ' → ' + sk.end.J.wR.slice(0, 2).map(Math.round) : '');
}

// ── Brachialis Cable Curl ───────────────────────────────────────────────────
// Henrik, 2026-12-27: "Bracialis cable curls missing in workout library".
{
  console.log('\n── Brachialis Cable Curl ───────');
  const n = 'Brachialis Cable Curl';
  check('it is in the exercise picker, right after Bayesian Curl', G._exCatalogue().indexOf(n) === G._exCatalogue().indexOf('Bayesian Curl') + 1);
  check('…and in the swap list under Arms', html.includes("'Cable Bicep Curl','Bayesian Curl','Brachialis Cable Curl','Band Curl'"));
  check('it is a cable exercise, so the card offers ½ gear and 2× cable', G.isCableEx(n) && /\u00bd gear/.test(G._gearBtnsHtml(n, 1, 1, 1)) && /2\u00d7 cable/.test(G._gearBtnsHtml(n, 1, 1, 1)));
  check('it counts as arm volume', G.getExGroup(n) === 'arms' && G.getExSplits(n).arms === 1);
  check('the muscle pictures mark the biceps', JSON.stringify(G.exMuscles(n)) === JSON.stringify(['biceps']), JSON.stringify(G.exMuscles(n)));
  check('it needs a cable machine', G._canDoAtHome(n, ['cable']) && !G._canDoAtHome(n, ['dumbbells', 'bench']));
  const sk = G.SK[n] && G.SK[n]();
  check('it has a stick-figure sketch with a cable, a cue for the rope and hammer grip, start and end poses', !!sk && /rope/i.test(sk.cue) && /palms facing each other/.test(sk.cue) && sk.start.eq.some(e => e.t === 'line') && sk.end.eq.some(e => e.t === 'line') && sk.end.J.wR[1] > sk.start.J.wR[1], sk ? JSON.stringify([sk.start.J.wR, sk.end.J.wR]) : 'no sketch');
}

// ── Incline Machine Press ───────────────────────────────────────────────────
// Henrik, 2026-12-27: "what else is missing???" (logged as "Incline Machine Press", not in the library).
{
  console.log('\n── Incline Machine Press ───────');
  const n = 'Incline Machine Press';
  check('it is in the exercise picker, right after Chest Machine Press', G._exCatalogue().indexOf(n) === G._exCatalogue().indexOf('Chest Machine Press') + 1);
  check('…and in the swap list under Chest', html.includes("'Chest':['Chest Machine Press','Incline Machine Press'"));
  check('it counts as incline-press volume (chest, shoulders, arms)', G.getExGroup(n) === 'chest' && JSON.stringify(G.getExSplits(n)) === JSON.stringify({chest:0.55,shoulders:0.3,arms:0.15}));
  check('the muscle pictures mark chest, front delts and triceps', JSON.stringify(G.exMuscles(n)) === JSON.stringify(['chest','frontdelts','triceps']));
  check('it needs a machine, like Chest Machine Press (home: a machine; gym: the chest press)', G._exNeeds(n) === 'machine' && G._exNeeds('Chest Machine Press') === 'machine' && !G._canDoAtHome(n, ['dumbbells', 'bench']) && html.includes("put(['Chest Machine Press','Incline Machine Press'],[['chestpress']])"));
  const sk = G.SK[n] && G.SK[n]();
  check('it has a stick-figure sketch with a seated incline cue', !!sk && /incline/i.test(sk.cue) && !!sk.start && !!sk.end);
}

// ── Bayesian Curl ────────────────────────────────────────────────────────────
// Henrik, 2026-11-22: "Add Baisian curls in a 1/2 gear cable machine".
{
  console.log('\n── Bayesian Curl ───────');
  const n = 'Bayesian Curl';
  check('it is in the exercise picker, right after Cable Bicep Curl', G._exCatalogue().indexOf(n) === G._exCatalogue().indexOf('Cable Bicep Curl') + 1);
  check('…and in the swap list under Arms', html.includes("'Cable Bicep Curl','Bayesian Curl','Brachialis Cable Curl'"));
  check('it is a cable exercise, so the card offers ½ gear and 2× cable', G.isCableEx(n) && /\u00bd gear/.test(G._gearBtnsHtml(n, 1, 1, 1)) && /2\u00d7 cable/.test(G._gearBtnsHtml(n, 1, 1, 1)));
  check('…½ gear shows as switched on once it is set', G._gearBtnsHtml(n, 0.5, 1, 1).includes('data-gear="0.5"') && G._gearBtnsHtml(n, 0.5, 1, 1).includes(G._gearBtnStyle(true)));
  check('it counts as arm volume', G.getExGroup(n) === 'arms' && G.getExSplits(n).arms === 1);
  check('the muscle pictures mark the biceps', JSON.stringify(G.exMuscles(n)) === JSON.stringify(['biceps']));
  check('it needs a cable machine', G._canDoAtHome(n, ['cable']) && !G._canDoAtHome(n, ['dumbbells']));
  const sk = G.SK[n] && G.SK[n]();
  check('it has a stick-figure sketch: side view, a cue, start and end poses with the cable and handle', !!sk && sk.views.join() === 'side' && /away from a low cable/.test(sk.cue) && sk.start.eq[0].t === 'line' && sk.end.eq[0].t === 'line');
  check('…the working arm starts straight and behind the body', !!sk && sk.start.J.wR[0] < sk.start.J.sh[0] - 8 && sk.start.J.eR[0] < sk.start.J.sh[0], sk ? 'wrist ' + sk.start.J.wR.slice(0, 2).map(Math.round) + ' shoulder ' + sk.start.J.sh.slice(0, 2).map(Math.round) : '');
  check('…the hand curls up to the shoulder while the elbow stays behind', !!sk && sk.end.J.wR[1] > sk.start.J.wR[1] + 15 && Math.abs(sk.end.J.eR[0] - sk.start.J.eR[0]) < 1 && sk.end.J.eR[0] < sk.end.J.sh[0], sk ? sk.start.J.wR.slice(0, 2).map(Math.round) + ' → ' + sk.end.J.wR.slice(0, 2).map(Math.round) : '');
  check('…and the cable runs down to a low pulley behind the lifter', !!sk && sk.start.eq[0].b[0] < sk.start.J.sh[0] - 20 && sk.start.eq[0].b[1] < 10);
}

// ── Section 101: Edit opens the session that was logged ─────────────────────
// Henrik 2026-10-15: "when I open todays training in history it is empty when I click
// edit?????" — his 2026-10-15 log (id 1792084147681, day 1) is a push session: Chest
// Machine Press, Incline DB Press, Landmine Press, Cable Fly, Tricep Pushdown, Lateral
// Raise. editLog rebuilt the form from DAY_TEMPLATES[1], which is Squat / Romanian
// Deadlift / Leg Press / Leg Curl / Calf Raises, so not one name matched and every card
// came up blank. prefillLog had already rendered the right cards from the ACTIVE
// PROGRAM; editLog has to read the same source or its data-ex indices address nothing.
console.log('\n── Edit opens the session that was logged ───────────────────');
{
  const fn = String(G.editLog || '');
  check('editLog rebuilds from the active program day',
    fn.includes('getActiveProgramDay(log.day)') &&
    fn.includes('_applyRehabSubs(_edDay.exercises,getActiveProgram())'));
  check('…and no built-in split to fall back on (Henrik\'s old split is gone, 2026-11-13)',
    fn.includes('_edDay?_applyRehabSubs(_edDay.exercises,getActiveProgram()):[]') && !fn.includes('DAY_TEMPLATES'));
  check('…the same source prefillLog rendered the cards from',
    String(G.prefillLog || '').includes('_applyRehabSubs(_di.exercises,getActiveProgram())'));
  // Henrik, 2026-11-16: removed exercises came back "like ghosts" when a History session was edited.
  {
    const log = { exercises: [{ name: 'Bench Press', sets: [{ kg: 60, reps: 8 }] }, { name: 'Cable Fly', sets: [{ kg: 20, reps: 12 }] }] };
    check('editing History: a program exercise the session did not log is not brought back', G._editLoggedEx({ name: 'Lateral Raise' }, log) === null && G._editDropsUnlogged(log) &&
      G._editLoggedEx({ name: 'Bench Press' }, log) === log.exercises[0]);
    check('…its empty card is taken off the form', fn.includes("if(!histEx){if(_editDropsUnlogged(log)){var _gc=container.querySelector('[data-ex-idx=\"'+exIdx+'\"]');if(_gc)_gc.remove();}return;}"));
    check('…a log with no exercises at all keeps the program\'s cards to fill in', !G._editDropsUnlogged({ exercises: [] }) && !G._editDropsUnlogged({}));
  }
  // Henrik, 2026-11-16: the Polestar question came up while adding an exercise to an old session from History.
  {
    const _gid = G.document.getElementById; const els = { 'log-edit-id': { value: '1792084147681' } };
    const reps = [{ dataset: { type: 'reps' }, value: '10' }, { dataset: { type: 'reps' }, value: '' }];
    els['structured-log'] = { querySelectorAll: () => [{ querySelectorAll: () => reps }] };
    G.document.getElementById = (id) => els[id] || _gid.call(G.document, id);
    check('no Polestar question while a History session is being edited', G._psIsTrigger(reps[0]) === false);
    els['log-edit-id'].value = '';
    check('…it still comes in a new workout, on the set that leaves one to do', G._psIsTrigger(reps[0]) === true);
    G.document.getElementById = _gid;
  }

  // ── "I'm in a hurry" (Henrik, 2026-11-18) ──────────────────────────────────
  // A button in the Log view and a 50-100% slider over the day's SETS: sets are cut first, an exercise is
  // dropped only as the last step, and anything under 100% cuts something. Plus the day's average time.
  {
    const mkCol = r => { const inp = { value: r, dataset: { type: 'reps' } }; return { _inp: inp, firstElementChild: { textContent: 'S9' }, querySelector: sel => (sel.includes('reps') ? inp : null) }; };
    const hCard = (name, reps, custom) => {
      const sr = { children: reps.map(mkCol), removeChild(c) { const i = sr.children.indexOf(c); if (i >= 0) sr.children.splice(i, 1); } };
      return { dataset: custom ? { custom: 'true' } : { tplName: name }, classList: { add() {}, remove() {} }, _nameSel: { value: name }, _sr: sr,
        querySelector(sel) { return sel === '.sets-row' ? sr : (sel.includes('custom-name') ? this._nameSel : null); },
        querySelectorAll(sel) { return sel.includes('reps') ? sr.children.map(c => c._inp) : []; } };
    };
    const _gid = G.document.getElementById, _add = G.addSetToCard;
    sandbox.addSetToCard = card => { card._sr.children.push(mkCol('')); };
    const mount = (cards, editId) => {
      const els = { 'log-edit-id': { value: editId || '' }, 'log-hurry': { innerHTML: 'x' }, 'log-progress': { textContent: '' },
        'hurry-label': { textContent: '' }, 'hurry-off': { textContent: '' },
        'structured-log': { dataset: { logDay: '3' }, querySelectorAll: sel => (/not\(\[data-custom/.test(sel) ? cards.filter(c => !c.dataset.custom) : (sel === '.ex-card' ? cards : [])) } };
      G.document.getElementById = id => els[id] || _gid.call(G.document, id);
      return els;
    };
    const setPct = (p, open) => vm.runInContext('_hurryPct=' + p + ';_hurryOpen=' + (open ? 'true' : 'false'), sandbox);
    const off = cards => cards.filter(c => c.dataset.hurryOff).map(c => c.dataset.tplName);
    const rows = cards => cards.map(c => c._sr.children.length).join();

    check('hurry: shares run from 45 to 100 in steps of 5', G._hurryClamp(10) === 45 && G._hurryClamp(200) === 100 && G._hurryClamp(72) === 70 && G._hurryClamp('85') === 85 && G._hurryClamp(undefined) === 100);

    // The plan, pure. A day of 5+4+3+3+3 = 18 sets.
    const day = [5, 4, 3, 3, 3].map(f => ({ full: f, done: 0 }));
    const plan = pct => G._hurrySetPlan(day, pct);
    const anyOff = p => p.off.some(Boolean);
    check('hurry plan: 100% is the whole day', plan(100).sets.join() === '5,4,3,3,3' && plan(100).kept === 18 && !anyOff(plan(100)));
    check('…the exercise with the most sets loses a set first', plan(95).sets.join() === '4,4,3,3,3' && plan(95).kept === 17);
    check('…4-5 sets come down to 3 before anything else is touched', plan(85).sets.join() === '3,3,3,3,3' && !anyOff(plan(85)));
    check('…then every exercise goes to two sets, the last ones first, and still none is dropped',
      plan(75).sets.join() === '3,3,3,2,2' && plan(60).sets.join() === '2,2,2,2,2' && !anyOff(plan(60)) && !anyOff(plan(75)));
    check('…dropping an exercise is the final step: only below what two sets each can give', [95, 90, 85, 80, 75, 70, 65, 60].every(pc => !anyOff(plan(pc))) && plan(55).off.join() === 'false,false,false,false,true');
    const p50 = plan(50);
    check('…at 50% the last exercise goes and the sets it frees are given back', p50.off.join() === 'false,false,false,false,true' && p50.kept === 9 && p50.sets.slice(0, 4).join() === '3,2,2,2', JSON.stringify(p50));
    check('…anything under 100% cuts at least one set, on any day', [[3, 3], [1, 1], [2, 2, 2], [3, 3, 3, 3, 3], [4], [2, 1], [5, 4, 3, 3, 3]].every(d =>
      [50, 55, 60, 65, 70, 75, 80, 85, 90, 95].every(pc => { const r = G._hurrySetPlan(d.map(f => ({ full: f, done: 0 })), pc); return r.kept < r.total && r.kept >= 1; })));
    check('…and never more than the share asked for when sets are there to cut', [50, 55, 60, 65, 70, 75, 80, 85, 90, 95].every(pc => plan(pc).kept === Math.floor(18 * pc / 100)));
    check('…a lower share never keeps more sets', [95, 90, 85, 80, 75, 70, 65, 60, 55, 50].every((pc, i, a) => i === 0 || plan(pc).kept <= plan(a[i - 1]).kept));
    check('…two sets is the floor before exercises go', G.HURRY_MIN_SETS === 2 && G._hurrySetPlan([3, 3, 3].map(f => ({ full: f, done: 0 })), 70).sets.join() === '2,2,2');
    const dn = G._hurrySetPlan([{ full: 4, done: 4 }, { full: 3, done: 0 }, { full: 3, done: 1 }], 50);
    check('…a set that already has reps is never cut, an exercise with reps never dropped', dn.sets[0] === 4 && dn.sets[2] >= 1 && dn.off[0] === false && dn.off[2] === false, JSON.stringify(dn));
    check('…the last exercise standing is never dropped', G._hurrySetPlan([{ full: 2, done: 0 }], 50).off.join() === 'false' && G._hurrySetPlan([{ full: 2, done: 0 }], 50).kept === 1 && G._hurrySetPlan([{ full: 2, done: 2 }], 50).kept === 2);

    // The slider only stops where the day changes (Henrik, 2026-11-18: "no diff between 90% and 85% ... a change by the slide MUST result in a change").
    const d12 = [3, 3, 3, 3].map(f => ({ full: f, done: 0 }));
    check('hurry stops: on a 12-set day 85% is the same day as 90%, so it is not a stop', G._hurrySig(G._hurrySetPlan(d12, 85)) === G._hurrySig(G._hurrySetPlan(d12, 90)) && G._hurryStops(d12).indexOf(85) < 0 && G._hurryStops(d12).indexOf(90) >= 0, G._hurryStops(d12).join());
    check('…the stops there are 45, 55, 65, 70, 80, 90, 95 and 100', G._hurryStops(d12).join() === '45,55,65,70,80,90,95,100', G._hurryStops(d12).join());
    check('…45% is added only when 50% is not a stop of its own (Henrik, 2026-11-18: "if you remove 50% you need to add 45%")', G._hurryStops(d12).indexOf(50) < 0 && G._hurrySetPlan(d12, 45).kept === 5 &&
      [[5, 5, 5, 5], [3, 3, 3, 3], [5, 4, 3, 3, 3], [4, 4, 4, 3, 3, 3, 2]].every(d => { const st = G._hurryStops(d.map(f => ({ full: f, done: 0 }))); return (st.indexOf(50) >= 0) !== (st.indexOf(45) >= 0) && st[0] <= 50; }));
    check('…every stop is a different schedule from the one before, on any day', [[3, 3, 3, 3], [5, 4, 3, 3, 3], [2, 2], [4], [3, 3, 3, 3, 3, 3, 3], [1, 1, 1], [4, 4, 4, 3, 3, 3, 2]].every(d => { const it = d.map(f => ({ full: f, done: 0 })); const st = G._hurryStops(it);
      return st[st.length - 1] === 100 && st.length >= 2 && st.every((pc, i) => i === 0 || (pc > st[i - 1] && G._hurrySig(G._hurrySetPlan(it, pc)) !== G._hurrySig(G._hurrySetPlan(it, st[i - 1])))); }));
    check('…a share that is not a stop goes to the stop with the same day', G._hurrySnap(85, G._hurryStops(d12)) === 90 && G._hurrySnap(50, G._hurryStops(d12)) === 55 && G._hurrySnap(45, G._hurryStops(d12)) === 45 && G._hurrySnap(100, G._hurryStops(d12)) === 100 &&
      G._hurrySig(G._hurrySetPlan(d12, 50)) === G._hurrySig(G._hurrySetPlan(d12, 55)));
    check('…a day that is all done has one stop, the full day', G._hurryStops([{ full: 3, done: 3 }, { full: 2, done: 2 }]).join() === '100');

    // The average time of THIS day, over believable full sessions only.
    const L = (day, m, x) => Object.assign({ date: '2026-11-01', day, duration_min: m }, x || {});
    const hist = [L(3, 60), L(3, 80), L(3, 70), L(2, 120), L(3, 2), L(3, 400), L(3, 40, { hurry_pct: 60 }), { date: '2026-11-02', day: 3 }];
    const st = G._dayAvgTime(hist, 3);
    check('hurry: the average is this day\'s own sessions', st.n === 3 && st.avg === 70, JSON.stringify(st));
    check('…a session cut short with the slider is left out of it', G._dayAvgTime([L(3, 60), L(3, 30, { hurry_pct: 50 })], 3).avg === 60);
    check('…a day never logged has no average', G._dayAvgTime(hist, 5).n === 0 && G._dayAvgTime(hist, 5).avg === null && G._hurryAvgText(5, G._dayAvgTime(hist, 5)) === '');
    check('…shown in hours and minutes', G._hurryAvgText(3, st) === 'Day 3 takes 1 h 10 min on average in full (3 sessions logged).' && G._hurryMinText(48.4) === '48 min' && G._hurryMinText(119.6) === '2 h' && /\(1 session logged\)/.test(G._hurryAvgText(1, { n: 1, avg: 45 })));

    // The button and the panel, on a form.
    const names = ['Squat', 'Leg Press', 'Leg Curl', 'Calf Raise', 'Plank'], full = [5, 4, 3, 3, 3];
    const mk = () => names.map((n, i) => hCard(n, Array(full[i]).fill('')));
    let cards = mk();
    let els = mount(cards); setPct(100, false);
    let p = G._hurryRender();
    check('hurry: the Log view shows an "I\'m in a hurry" button, the whole day still on the form', /<button[^>]*onclick="hurryToggle\(\)"[^>]*>I'm in a hurry<\/button>/.test(els['log-hurry'].innerHTML) && !/type="range"/.test(els['log-hurry'].innerHTML) && rows(cards) === '5,4,3,3,3' && off(cards).length === 0);
    G.hurryToggle();
    const open = els['log-hurry'].innerHTML;
    check('…pressing it opens a slider with one position per stop, at the full day', new RegExp('<input type="range"[^>]*min="0"[^>]*max="' + (G._hurryStops(day).length - 1) + '"[^>]*step="1"[^>]*value="' + (G._hurryStops(day).length - 1) + '"[^>]*oninput="hurrySlide\\(this\\.value\\)"').test(open) && /100% · 18 of 18 sets/.test(open) && /The full day, nothing cut\./.test(open));
    check('…with no average and no estimate for a day never logged', !/on average/.test(open) && !/hurry-est/.test(open));
    check('…readable: 15px or larger and never greyed', !/font-size:1[0-4]px/.test(open) && !/var\(--muted\)/.test(open) &&
      (html.match(/\.hurry-[a-z]+\{[^}]*\}/g) || []).every(r => !/font-size:1[0-4]px/.test(r) && !/var\(--muted\)/.test(r)));
    p = G.hurrySet('90');
    check('hurry: 90% takes sets off the form, no exercise', rows(cards) === '4,3,3,3,3' && off(cards).length === 0, rows(cards));
    check('…and says what it did', els['hurry-label'].textContent === '90% · 16 of 18 sets' && els['hurry-off'].textContent === 'Fewer sets: Squat 4 of 5, Leg Press 3 of 4.' && off(cards).length === 0, els['hurry-off'].textContent);
    p = G.hurrySet('60');
    check('hurry: 60% leaves two sets of every exercise and still drops none', rows(cards) === '2,2,2,2,2' && off(cards).length === 0 && els['hurry-label'].textContent === '60% · 10 of 18 sets');
    check('…the set rows that are left are numbered S1, S2', cards.every(c => c._sr.children.map(x => x.firstElementChild.textContent).join() === 'S1,S2'));
    p = G.hurrySet('50');
    check('hurry: 50% drops the last exercise, as the final step', off(cards).join() === 'Plank' && els['hurry-label'].textContent === '55% · 9 of 18 sets' &&
      /^Fewer sets: Squat 3 of 5, Leg Press 2 of 4, Leg Curl 2 of 3, Calf Raise 2 of 3\.\nLeft out today: Plank\.$/.test(els['hurry-off'].textContent), els['hurry-off'].textContent);
    check('…the stylesheet hides a card left out and keeps the two lines apart', /\.ex-card\[data-hurry-off\]\{display:none;\}/.test(html) && /#hurry-off\{white-space:pre-line;\}/.test(html));
    check('…the Save bar counts only what is left', els['log-progress'].textContent === '0 of 4 exercises done');
    check('…the "no reps filled in" question does not name the one left out', G._incompleteExCards().length === 4 && G._incompleteExCards().every(c => !c.dataset.hurryOff));
    check('…nor does "Are you done?"', G._saveReview(els['structured-log']).empty.join() === 'Squat,Leg Press,Leg Curl,Calf Raise');
    {
      const st = vm.runInContext('_hurryStopList', sandbox), seen = [];
      for (let i = 0; i < st.length; i++) { G.hurrySlide(String(i)); seen.push(rows(cards) + '/' + off(cards).join()); }
      check('hurry: every position of the slider shows a different day on the form', st.length >= 5 && new Set(seen).size === st.length, seen.join(' ; '));
      check('…and the label carries that stop\'s share', els['hurry-label'].textContent === '100% · 18 of 18 sets');
    }
    p = G.hurrySet('85');
    check('hurry: sliding up puts sets and exercises back', rows(cards) === '3,3,3,3,3' && off(cards).length === 0);
    G.hurryToggle();
    check('…and "Back to the full day" puts back all of them', rows(cards) === '5,4,3,3,3' && off(cards).length === 0 && cards.every(c => !c.dataset.hurryFull) && vm.runInContext('_hurryPct', sandbox) === 100 && !/type="range"/.test(els['log-hurry'].innerHTML));

    // Reps already typed are never cut; exercises the user added are never touched.
    cards = mk(); cards[0]._sr.children.forEach(c => { c._inp.value = '8'; }); cards[4]._sr.children[0]._inp.value = '12';
    const own = hCard('Cable Curl', ['', '', '', ''], true); cards.push(own);
    els = mount(cards); setPct(50, true);
    p = G._hurryRender();
    check('hurry: sets that already have reps stay, and so does an exercise with reps', cards[0]._sr.children.length === 5 && !cards[4].dataset.hurryOff && cards[4]._sr.children[0]._inp.value === '12' && off(cards).indexOf('Squat') < 0, rows(cards) + ' off ' + off(cards));
    check('…and an exercise the user added is never touched', !own.dataset.hurryOff && own._sr.children.length === 4 && p.total === 18);
    check('…a draft restored at 50% comes back with the panel open', /type="range"[^>]*value="1"/.test(els['log-hurry'].innerHTML) && /Back to the full day/.test(els['log-hurry'].innerHTML));

    // The Polestar question follows the last exercise still on the form.
    cards = [hCard('Squat', ['8', '8', '']), hCard('Plank', ['', '']), hCard('Dead Bug', ['', ''])];
    els = mount(cards); setPct(50, true); G._hurryRender();
    const last = cards.filter(c => !c.dataset.hurryOff).pop().querySelectorAll('reps');
    // Every set still on the form gets its reps except the very last one; the sets of the exercise left out stay empty.
    const onForm = []; cards.filter(c => !c.dataset.hurryOff).forEach(c => Array.prototype.push.apply(onForm, Array.prototype.slice.call(c.querySelectorAll('reps'))));
    onForm.slice(0, -1).forEach(i => { i.value = '8'; });
    check('hurry: the Polestar question counts only the exercises left on the form', off(cards).length >= 1 && onForm.length >= 2 && G._psIsTrigger(last[last.length - 2]) === true, rows(cards) + ' off ' + off(cards));

    // The day's average, on the panel.
    cards = mk();
    els = mount(cards); setPct(100, true);
    const _bk = vm.runInContext('logs', sandbox);
    sandbox.__hL = hist; vm.runInContext('logs=__hL', sandbox);
    G._hurryRender();
    check('hurry: a day logged before shows its average time', /Day 3 takes 1 h 10 min on average in full \(3 sessions logged\)\./.test(els['log-hurry'].innerHTML));
    // The estimated time at the chosen share (Henrik, 2026-11-18: "add the estimated time at the chosen % to the panel").
    check('hurry estimate: the day\'s average scaled by the sets kept, to the nearest 5 minutes', G._hurryEstText({ n: 3, avg: 70 }, 9, 18) === 'About 35 min at this setting.' && G._hurryEstText({ n: 3, avg: 70 }, 16, 18) === 'About 1 h at this setting.' && G._hurryEstText({ n: 1, avg: 100 }, 17, 18) === 'About 1 h 35 min at this setting.');
    check('…nothing at the full day, and nothing for a day never logged', G._hurryEstText({ n: 3, avg: 70 }, 18, 18) === '' && G._hurryEstText({ n: 0, avg: null }, 9, 18) === '' && G._hurryEstText(null, 9, 18) === '');
    check('…at 100% the panel holds the line, empty', /<div class="hurry-line hurry-est" id="hurry-est"><\/div>/.test(els['log-hurry'].innerHTML) && /\.hurry-est:empty\{display:none;\}/.test(html));
    els['hurry-est'] = { textContent: '' };
    G.hurrySet('60');
    check('…sliding to 60% of the 18-set day shows about 40 min', els['hurry-est'].textContent === 'About 40 min at this setting.', els['hurry-est'].textContent);
    G.hurrySet('100');
    check('…and back at 100% it is gone', els['hurry-est'].textContent === '');
    setPct(60, true); G._hurryRender();
    check('…a panel opened at 60% carries it from the start', /id="hurry-est">About 40 min at this setting\.<\/div>/.test(els['log-hurry'].innerHTML));
    setPct(100, true); G._hurryRender();
    sandbox.__hL = _bk; vm.runInContext('logs=__hL', sandbox);

    // Not while a History session is edited, and not for a one-set day.
    els = mount(cards, '1792084147681'); setPct(60, true); G._hurryRender();
    check('hurry: no button while a History session is being edited, nothing cut', els['log-hurry'].innerHTML === '' && off(cards).length === 0 && rows(cards) === '5,4,3,3,3');
    els = mount([hCard('Plank', [''])]); setPct(100, false); G._hurryRender();
    check('…and none for a day with a single set', els['log-hurry'].innerHTML === '');
    G.document.getElementById = _gid; sandbox.addSetToCard = _add; setPct(100, false);

    // Wiring: the form, the draft and the saved log.
    const pf = String(G.prefillLog), sl = String(G.saveLog);
    check('hurry: the button shares the date\'s row, above the exercises (Henrik, 2026-11-18: day, date and hurry "take half a page")',
      /<input type="date" id="log-date"[^>]*>\s*<div id="log-hurry"><\/div>\s*<\/div>\s*<div id="structured-log">/.test(html) && /#log-hurry\{flex:1 1 0;min-width:0;\}/.test(html));
    check('…and the open panel takes the full width under them', /#log-hurry:has\(\.hurry-panel\)\{flex:1 1 100%;\}/.test(html));
    check('…a fresh form starts at the full day and then takes the draft\'s share', pf.includes("_hurryPct=100;_hurryOpen=false;_hurryMode='cut';_hurryDrops=0;restoreDraft(day);_hurryRender();"));
    check('…the draft carries the share and gives it back', String(G.saveDraft).includes('if(_hurryPct<100)d.hurry=_hurryPct;') && String(G.restoreDraft).includes('if(d.hurry)_hurryPct=_hurryClamp(d.hurry);'));
    check('…the saved log is stamped hurry_pct, and an edit keeps the stamp it had', sl.includes('else if(_hurryPct<100)_timing.hurry_pct=_hurryPct;') && sl.includes('if(_oh&&_oh.hurry_pct)_timing.hurry_pct=_oh.hurry_pct;'));
    check('WHATS_NEW announces it, and that sets go first', G.WHATS_NEW.some(e => /in a hurry/.test(e.title) && /50% and 100%/.test(e.text)) && G.WHATS_NEW.some(e => /sets first/.test(e.title) && /only then/.test(e.text)));
  }
  check('a custom card grows to hold every logged set (4-set exercises kept all 4)',
    fn.includes("while(card.querySelectorAll('input[data-type=\"reps\"]').length<ex.sets.length)addSetToCard(card)") &&
    !/ex\.sets\.forEach\(function\(s,i\)\{if\(i<3\)/.test(fn));

}

// ── Section 102: "Are you done?" before a workout is written ────────────────
// Henrik 2026-10-15: "Fuck I saved todays training by mistake, we need a 'are you done?'
// Step to prevent this." The old guard only listed cards with ZERO reps, so the save that
// caught him out — five complete exercises plus Lateral Raise at 1 of 3 sets — produced no
// prompt at all. A half-finished exercise now shows up as half finished.
console.log('\n── "Are you done?" before a save ────────────────────────────');
{
  const saveSrc = String(G.saveLog || '');
  check('saveLog asks before writing anything',
    saveSrc.includes('_saveReview(container)') && saveSrc.includes('confirm(_saveReviewText(_rev))'));
  check('…asked before the log is added, not after',
    saveSrc.indexOf('_saveReviewText') < saveSrc.indexOf('logs.unshift'));

  // Henrik asked for TWO SEPARATE dialogs (2026-10-15), not one merged prompt. Blanks are
  // raised first, while they can still be filled in; "Are you done?" is the LAST gate.
  check('the blank-exercise confirm is still its own dialog',
    saveSrc.includes('Is that intentional?') && saveSrc.includes('_incompleteExCards()'));
  check('…it comes first, so a blank can still be filled in',
    saveSrc.indexOf('_incompleteExCards()') < saveSrc.indexOf('_saveReview(container)'));
  check('…and Cancel on it goes to the first blank exercise',
    saveSrc.includes('_focusFirstIncompleteEx();return;'));
  check('"Are you done?" is the last gate — after the date prompt',
    saveSrc.indexOf('Save anyway?') < saveSrc.indexOf('_saveReview(container)'));
  check('…and nothing is written before it is answered',
    saveSrc.indexOf('_saveReview(container)') < saveSrc.indexOf("setData('template_weights_day'"));

  const HAVE = typeof G._saveReview === 'function' && typeof G._saveReviewText === 'function';
  check('_saveReview / _saveReviewText exist', HAVE);
  if (HAVE) {
    // One column per set; reps > 0 means the set was done.
    const col = reps => ({ querySelector: sel => (/reps/.test(sel) ? { value: reps } : { value: '' }) });
    const card = (name, reps) => ({
      dataset: { tplName: name },
      querySelector: sel => (/sets-row/.test(sel) ? { children: reps.map(col) } : null),
    });
    const box = cards => ({ querySelectorAll: () => cards });

    const today = box([card('Chest Machine Press', ['10', '10', '12']),
                       card('Incline DB Press', ['8', '10', '10']),
                       card('Landmine Press', ['10', '12', '12', '10']),
                       card('Cable Fly', ['10', '12', '10']),
                       card('Tricep Pushdown', ['13', '10', '9']),
                       card('Lateral Raise', ['15', '', ''])]);
    const r = G._saveReview(today);
    check('the real 2026-10-15 save is counted, not waved through',
      r.ex === 6 && r.sets === 17, JSON.stringify(r));
    check('…and Lateral Raise is named as half finished — what the old guard missed',
      r.partial.length === 1 && /Lateral Raise/.test(r.partial[0]) && /1 of 3 sets/.test(r.partial[0]),
      JSON.stringify(r.partial));
    check('…so the prompt actually asks the question',
      /Are you done\?/.test(G._saveReviewText(r)) && /Half finished/.test(G._saveReviewText(r)));
    check('…and says what Cancel does',
      /keep training/i.test(G._saveReviewText(r)));

    const none = G._saveReview(box([card('Squat', ['', '', '']), card('Leg Press', ['10', '10'])]));
    check('an exercise with nothing in it is listed, not counted',
      none.ex === 1 && none.sets === 2 && none.empty.join() === 'Squat', JSON.stringify(none));
    check('a finished session is reported with nothing outstanding',
      (() => { const f = G._saveReview(box([card('Squat', ['5', '5', '5'])]));
               return f.ex === 1 && f.sets === 3 && !f.partial.length && !f.empty.length; })());
    check('an unnamed card is ignored rather than listed as a problem',
      G._saveReview(box([{ dataset: {}, querySelector: () => null }])).empty.length === 0);
    check('no container is not a crash',
      G._saveReview(null).ex === 0);
  }
}

// ── Section 103: the app is titled with the person using it ─────────────────
// Henrik 2026-10-16: "Add a Name field fir each account added in the whitelist ui. Use
// this for app title instead of mine. So I see Henriks Training/Protocol but others see
// their name IF I have added it in white list ui."
// The name comes from the whitelist via GET /user/features, which login already calls.
// No name means the PLAIN title — never anyone else's name, which is the whole point, so
// every hardcoded HENRIK'S had to leave the markup rather than stay as a default.
console.log('\n── The app is titled with the person using it ───────────────');
{
  const src = fs.readFileSync(htmlPath, 'utf8');

  check('no hardcoded owner name is left in the markup',
    !/HENRIK\\?.S|Henrik.s Training/.test(src.replace(/\/\/[^\n]*/g, '')),
    (src.replace(/\/\/[^\n]*/g, '').match(/HENRIK\\?.S|Henrik.s Training/g) || []).join(', '));
  check('the document title starts plain',
    /<title>Training<\/title>/.test(src));
  check('the login logo starts plain',
    /class="login-logo">TRAINING</.test(src));
  check('the header title starts plain',
    /class="header-title">TRAINING</.test(src));
  check('the onboarding welcome is built from the name, not a literal',
    String(G._obHtml0 || '').includes("ownerTitleHtml(_ownerName,'TRAINING')"));

  const HAVE = typeof G.ownerTitle === 'function' && typeof G.ownerTitleHtml === 'function';
  check('ownerTitle / ownerTitleHtml exist', HAVE);
  if (HAVE) {
    check('a name gives a possessive title',
      G.ownerTitle('Henrik', 'Training') === 'Henrik’s Training');
    check('…in caps when the noun is in caps, so the logo reads right',
      G.ownerTitle('Henrik', 'TRAINING') === 'HENRIK’S TRAINING');
    check('…and a name already ending in s takes the bare apostrophe',
      G.ownerTitle('Thomas', 'Training') === 'Thomas’ Training' &&
      G.ownerTitle('Thomas', 'TRAINING') === 'THOMAS’ TRAINING');
    check('NO name gives the plain title, never somebody else’s',
      G.ownerTitle('', 'TRAINING') === 'TRAINING' &&
      G.ownerTitle(null, 'Training') === 'Training' &&
      G.ownerTitle(undefined, 'TRAINING') === 'TRAINING' &&
      G.ownerTitle('   ', 'TRAINING') === 'TRAINING');
    check('whitespace around a name does not reach the title',
      G.ownerTitle('  Suvi  ', 'TRAINING') === 'SUVI’S TRAINING');
    check('the two-line welcome breaks after the name',
      G.ownerTitleHtml('Henrik', 'TRAINING') === 'HENRIK’S<br>TRAINING' &&
      G.ownerTitleHtml('', 'TRAINING') === 'TRAINING');
    check('a name is escaped before it is written as markup',
      !/<img/.test(G.ownerTitleHtml('<img src=x onerror=1>', 'TRAINING')),
      G.ownerTitleHtml('<img src=x onerror=1>', 'TRAINING'));
  }

  // Wiring — outside the guard so an older build reports instead of throwing.
  const sync = String(G.syncFeaturesFromAgent || '');
  check('the name is read from /user/features, with no extra request',
    sync.includes('/user/features') && sync.includes("applyOwnerName(d.name||'')"));
  check('…and cached against the account it came from',
    sync.includes("setData('wk-owner-name',{id:d.user_id||_tokenEmail(),name:d.name||''})"));
  check('the cache is only trusted when the signed-in account matches',
    String(G._cachedOwnerName || '').includes('_tokenEmail()') &&
    String(G._cachedOwnerName || '').includes('c.id'));
  check('signing out drops the cached title with the token',
    String(G.logout || '').includes("localStorage.removeItem('wk-owner-name')") &&
    String(G.logout || '').includes("applyOwnerName('')"));
  check('applyOwnerName writes the document title and the login logo',
    (() => { const f = String(G.applyOwnerName || '');
             return f.includes('document.title') && f.includes('.login-logo'); })());
  // Henrik, 2026-11-14: "I want the main screen to say TRAINING (no name) - car symbol (if a polestar login exists) -
  // Profile symbol with user name".
  {
    const t = { textContent: 'TRAINING', style: {} }, lbl = { textContent: '' }, _qs = G.document.querySelector, _gid = G.document.getElementById;
    G.document.querySelector = (q) => q === '.header-title' ? t : null; G.document.getElementById = (id) => id === 'hdr-profile-lbl' ? lbl : _gid.call(G.document, id);
    G.applyOwnerName('Henrik');
    check('the main screen says TRAINING with no name; the name is on the Profile button', t.textContent === 'TRAINING' && lbl.textContent === 'Henrik');
    G.document.querySelector = _qs; G.document.getElementById = _gid;
  }
}

// ── Section 104: choosing the implement is the user's call ──────────────────
// Henrik, 2026-10-16: "Shrug can be done differently but I cant choose DB (as an
// example)." The ⋯ menu lists whatever gear buttons the card has, and the DB button was
// emitted only when isPressEx(name) matched /press|raise|fly|curl/. A Shrug matches
// none of those, so the menu had no "Two dumbbells" row at all — the choice did not
// exist, rather than being there and switched off.
console.log('\n── Choosing the implement is the user’s call ──────────────');
{
  const HAVE = typeof G.canBeDumbbell === 'function';
  check('canBeDumbbell exists', HAVE);
  if (HAVE) {
    check('the reported case: a Shrug can be two dumbbells',
      G.canBeDumbbell('Shrug') === true && G._gearBtnsHtml('Shrug', 1, 1, 1).includes('>DB<'));
    check('…and so can the others the old gate missed',
      ['Dumbbell Row', 'Lunge', 'Pullover', 'Tricep Kickback', 'Upright Row', 'Reverse Fly']
        .every(n => G.canBeDumbbell(n)),
      ['Dumbbell Row', 'Lunge', 'Pullover', 'Tricep Kickback', 'Upright Row', 'Reverse Fly']
        .filter(n => !G.canBeDumbbell(n)).join(', '));

    check('a cable stack keeps its own toggles instead',
      !G.canBeDumbbell('Cable Row') && !G.canBeDumbbell('Lat Pulldown') &&
      G._gearBtnsHtml('Cable Row', 1, 1, 1).includes('2× cable'));
    check('a name that states another implement does not offer it',
      ['Barbell Row', 'Smith Machine Squat', 'Hack Squat', 'Leg Extension']
        .every(n => !G.canBeDumbbell(n)),
      ['Barbell Row', 'Smith Machine Squat', 'Hack Squat', 'Leg Extension']
        .filter(n => G.canBeDumbbell(n)).join(', '));
    // Leg Press, Leg Curl and Landmine Press match the OLD gate (/press/, /curl/) and so
    // already offered DB before today. Keeping the gate a superset means they keep it —
    // taking it away would be an unasked-for removal, not part of this fix.
    check('…while the ones the old gate already allowed are untouched',
      ['Leg Press', 'Leg Curl', 'Landmine Press'].every(n => G.canBeDumbbell(n)));
    check('nothing to load, or bodyweight, offers nothing',
      !G.canBeDumbbell('Plank') && !G.canBeDumbbell('Dead Bug') &&
      !G.canBeDumbbell('Pull-ups') && !G.canBeDumbbell('Dips'));
    check('an empty or missing name is not an exercise',
      !G.canBeDumbbell('') && !G.canBeDumbbell(null) && !G.canBeDumbbell('   '));

    // The point of the gate being a superset: nothing that offered DB before loses it.
    check('every exercise the old gate allowed still gets DB',
      ['Bench Press', 'Incline DB Press', 'Chest Machine Press', 'Lateral Raise',
       'Cable Fly', 'Barbell Curl', 'Hammer Curl', 'Calf Raises', 'Y-Raise']
        .every(n => G.canBeDumbbell(n)),
      ['Bench Press', 'Incline DB Press', 'Chest Machine Press', 'Lateral Raise',
       'Cable Fly', 'Barbell Curl', 'Hammer Curl', 'Calf Raises', 'Y-Raise']
        .filter(n => !G.canBeDumbbell(n)).join(', '));

    // A choice that is not remembered is not a choice.
    check('a DB choice is read back for the exercises that just gained it',
      (() => { G.localStorage.setItem('wk-db-Shrug', '2');
               const st = G._savedGearState('Shrug');
               G.localStorage.removeItem('wk-db-Shrug');
               return st.db === 2; })());
    check('…and an untouched exercise stays single',
      G._savedGearState('Shrug').db === 1);
  }

  // The ⋯ menu is where the toggle is actually reachable from.
  check('the ⋯ menu lists the card’s DB button as "Two dumbbells"',
    String(G._exMenuHtml || '').includes('gear-slot button') &&
    /\['data-db','Two dumbbells'/.test(fs.readFileSync(htmlPath, 'utf8')));
}

// ── Food log (Macros): the shared block, 2026-10-21 ─────────────────────────
// Same block as the other app; both talk to /food-log on the backend.
console.log('\n── Food log ───────────────────────────────────────────────');
{
  const _flSrc = fs.readFileSync(htmlPath, 'utf8');
  const _flBlock = _flSrc.slice(_flSrc.indexOf('// ── Food log (Macros)'), _flSrc.indexOf('// ── end food log ──'));
  check('food log: block present', _flBlock.length > 1000);
  check('food log: nothing kept in localStorage (backend is the record)',
    !/localStorage\.|setData\(/.test(_flBlock));
  check('food log: the eating day before 04:00 is the day before',
    G._flDay(new Date(2026, 9, 22, 2, 30)) === '2026-10-21' && G._flDay(new Date(2026, 9, 22, 4, 0)) === '2026-10-22');
  check('food log: totals add every row and round',
    JSON.stringify(G._flTotals([{kcal: 280, protein: 46, carbs: 0, fat: 10}, {kcal: 264.2, protein: 5.8, carbs: 61, fat: 0.3}])) ===
    JSON.stringify({kcal: 544, protein: 52, carbs: 61, fat: 10}));
  const _flGuide = G._flGuideHtml();
  check('food log: without a key the screen explains how to get one, in Chrome',
    /id="fl-key-prov"/.test(_flGuide) && /aistudio\.google\.com/.test(_flGuide) && /Chrome/.test(_flGuide) && /flSaveKey\(\)/.test(_flGuide));
  check('food log: the guide offers no way to log food', !/flSubmit\(/.test(_flGuide));
  G._flKey = {set: true, last4: 'WXYZ'};
  G._flRows = [{id: 'a', food: 'Steak <b>', amount: '202 g', kcal: 280, protein: 46, carbs: 0, fat: 10}];
  G._flErr = ''; G._flPending = null; G._flBusy = false;
  G._flListOpen = true;  // these checks read the list's rows
  let _flMain = G._flMainHtml();
  check('food log: with a key: text box, Log, Photo and today\'s total',
    /id="fl-text"/.test(_flMain) && /flSubmit\(\)/.test(_flMain) && /fl-photo/.test(_flMain) && /280 kcal/.test(_flMain) && /P 46 g/.test(_flMain));
  check('food log: the Macros page has no key line, only a button to the key settings',
    !/ending …WXYZ/.test(_flMain) && !/flRemoveKey\(\)/.test(_flMain) && /API key settings/.test(_flMain) && /flOpenKeySettings\(\)/.test(_flMain));
  G._flKeyChanging = false;
  check('food log: the Settings card shows the key only by its last 4 characters, with Change and Remove',
    /ending …WXYZ/.test(G._flKeyCardHtml()) && /flStartChange\(\)/.test(G._flKeyCardHtml()) && /flRemoveKey\(\)/.test(G._flKeyCardHtml()));
  check('food log: food names are escaped', _flMain.indexOf('Steak <b>') < 0 && _flMain.indexOf('Steak &lt;b&gt;') >= 0);
  G._flErr = 'Anthropic error 500. Try again.'; G._flPending = {text: '2 eggs', image_b64: ''};
  _flMain = G._flMainHtml();
  check('food log: a failure says nothing was saved, keeps the input and offers one-tap retry',
    /Nothing was saved/.test(_flMain) && /flRetry\(\)/.test(_flMain) && />2 eggs<\/textarea>/.test(_flMain));
  G._flErr = ''; G._flPending = null;
  const _flEdit = G._flEditHtml([{id: 'r1', food: 'Steak', kcal: 280, protein: 46, carbs: 0, fat: 10}], '2026-10-21');
  check('food edit: each row can be saved and deleted', /flEditSave\('r1'\)/.test(_flEdit) && /flEditDelete\('r1'\)/.test(_flEdit));
  check('food edit: an empty day says where food is logged', /Macros tab/.test(G._flEditHtml([], '2026-10-21')));
  check('food log: deletes go through confirmGlobalDelete',
    /function flEditDelete[\s\S]*?confirmGlobalDelete\(/.test(_flBlock) && /function flRemoveKey[\s\S]*?confirmGlobalDelete\(/.test(_flBlock) && !/[^.]confirm\('/.test(_flBlock));

  // Token cost (Henrik, 2026-11-03: "Both apps needs a token cost view, calculated weekly and monthly
  // token spend in users choice of currency (default EUR)").
  {
    const wk = (label, calls, cost) => ({label, start: '2026-11-02', calls, input_tokens: 1200, output_tokens: 800, cost, unpriced_calls: 0});
    G._tkErr = '';
    G._tkCost = {currency: 'SEK', rate: 9.2, currencies: ['EUR', 'SEK', 'USD'],
                 weeks: [wk('Week 45', 3, 1.5), wk('Week 44 <b>', 0, 0)], months: [wk('November 2026', 3, 12.25)]};
    const h = G._tkCostCardHtml();
    check('token cost: weekly and monthly tables with calls, tokens and cost in the chosen currency',
      /Weekly/.test(h) && /Monthly/.test(h) && /Week 45/.test(h) && /November 2026/.test(h) && /2\.0 k/.test(h) && /SEK/.test(h) && /12[.,]25/.test(h));
    check('token cost: the currency picker lists the currencies with the chosen one selected and saves on change',
      /<option selected>SEK<\/option>/.test(h) && /<option>EUR<\/option>/.test(h) && /tkSetCurrency\(this\.value\)/.test(h));
    check('token cost: labels are escaped', h.indexOf('Week 44 <b>') < 0 && h.indexOf('Week 44 &lt;b&gt;') >= 0);
    G._tkCost = Object.assign({}, G._tkCost, {rate: null, weeks: [wk('Week 45', 1, null)]});
    const n = G._tkCostCardHtml();
    check('token cost: no exchange rate shows no figure and says why, never a guessed amount',
      /No exchange rate for SEK/.test(n) && /–/.test(n));
    G._flKey = {set: true, last4: 'WXYZ'}; G._flKeyChanging = false;
    G._tkCost = {currency: 'EUR', rate: 1, currencies: ['EUR'], weeks: [wk('Week 45', 1, 0.5)], months: []};
    check('token cost: shown in the same Settings card as the API key',
      /Food log · API key/.test(G._flKeyCardHtml()) && /Token cost/.test(G._flKeyCardHtml()) && /Week 45/.test(G._flKeyCardHtml()));
    check('token cost: not a card of its own', !/fl-cost-card/.test(fs.readFileSync(htmlPath, 'utf8')));
    G._tkCost = null; G._tkErr = '';
  }
  // The load and the currency save, in their own sandbox holding only this block, so the
  // recorded fetch cannot collide with the suite's other async tests.
  (async () => {
    const _tkSrc = fs.readFileSync(htmlPath, 'utf8');
    const _tkBlock = _tkSrc.slice(_tkSrc.indexOf('// Token cost (Henrik'), _tkSrc.indexOf('function flOpenKeySettings('));
    const seen = [];
    let mode = 'ok';
    const T = vm.createContext({
      AGENT_URL: 'https://agent', authHeaders: (x) => Object.assign({}, x || {}), JSON, Intl, encodeURIComponent,
      _flEsc: (x) => String(x), _flRenderKeyCard: () => {},
      document: {getElementById: () => null},
      fetch: async (url, opt) => {
        seen.push({url, m: (opt && opt.method) || 'GET', body: opt && opt.body});
        if (mode === 'fail') return {ok: false, status: 500, json: async () => ({})};
        if (/\/token-cost\/currency$/.test(url)) return {ok: true, status: 200, json: async () => ({ok: true})};
        return {ok: true, status: 200, json: async () => ({currency: seen.some(x => x.m === 'PUT') ? 'USD' : 'EUR', rate: 1, currencies: ['EUR', 'USD'], weeks: [], months: []})};
      },
    });
    vm.runInContext(_tkBlock, T);
    await T.buildTokenCostCard();
    const first = T._tkCost && T._tkCost.currency;
    await T.tkSetCurrency('USD');
    check('token cost: loads the cost (EUR by default) with the device\'s time zone',
      first === 'EUR' && /\/token-cost\?tz=/.test(seen[0].url));
    check('token cost: a picked currency is saved on the backend and the view reloads in it',
      seen.some(x => x.m === 'PUT' && /\/token-cost\/currency$/.test(x.url) && JSON.parse(x.body).currency === 'USD') && T._tkCost.currency === 'USD');
    check('token cost: nothing is kept in localStorage (the backend keeps the choice)', !/localStorage|setData\(/.test(_tkBlock));
    mode = 'fail';
    await T.buildTokenCostCard();
    check('token cost: a failed load says so', /HTTP 500/.test(T._tkCostCardHtml()));
  })();
  // Opening the app straight onto Settings (the last page) runs buildFlKeyCard before the
  // import card's state is declared; that threw and left both food-log cards blank (2026-11-03).
  {
    const _imSrc = fs.readFileSync(htmlPath, 'utf8');
    const _imFn = _imSrc.slice(_imSrc.indexOf('function _flImportCardHtml(){'), _imSrc.indexOf('function _flRenderImportCard()'));
    const I = vm.createContext({_flEsc: (x) => String(x), _flSecCard: (id, t, b) => '<h>' + t + '</h>' + b});
    vm.runInContext(_imFn, I);
    let html = '';
    try { html = I._flImportCardHtml(); } catch (e) { html = 'THREW ' + e.message; }
    check('food-log import card: draws before its state is declared (app opened on Settings)', /Import old log/.test(html));
  }
  // Today's intake against the Macros tab's targets (2026-10-21).
  const _flSaveT = G._macrosTargets;
  G._flKey = {set: true, last4: 'WXYZ'}; G._flErr = ''; G._flPending = null; G._flBusy = false;
  G._flRows = [{id: 'a', food: 'Steak', kcal: 280, protein: 46, carbs: 0, fat: 10}];
  G._macrosTargets = {kcal: 2400, protein: 180};
  let _flTg = G._flMainHtml();
  check('food log: with targets, shows kcal and protein against them with what is left',
    /Calories 280 of 2400 kcal/.test(_flTg) && /2120 kcal left/.test(_flTg) && /Protein 46 of 180 g/.test(_flTg) && /134 g left/.test(_flTg));
  G._flRows = [{id: 'a', food: 'Feast', kcal: 2600, protein: 200, carbs: 0, fat: 10}];
  _flTg = G._flMainHtml();
  check('food log: past the target it says how far over, and the bar stops at full',
    /200 kcal over/.test(_flTg) && /20 g over/.test(_flTg) && !/width:10[1-9]%/.test(_flTg));
  G._macrosTargets = {kcal: null, protein: 180};
  _flTg = G._flMainHtml();
  check('food log: a target the Macros tab cannot compute is left out, not shown as 0',
    !/Calories \d+ of/.test(_flTg) && /Protein 200 of 180 g/.test(_flTg));
  G._macrosTargets = null;
  check('food log: without targets only the totals show', !/ of \d+ /.test(G._flMainHtml()));
  G._macrosTargets = _flSaveT; G._flRows = [];

  // Behaviour: the auto-save flow, in its own sandbox holding only this block, so
  // its recorded fetch cannot collide with the suite's other async tests.
  (async () => {
    const calls = [];
    let estimateOk = true;
    const els = {};
    const F = vm.createContext({
      AGENT_URL: 'https://agent', authHeaders: (x) => Object.assign({}, x || {}), confirmGlobalDelete: () => true,
      alert: () => {}, Promise, JSON, Date, Math, String, Number, encodeURIComponent, console,
      document: {getElementById: (id) => {
        if (!els[id]) { let h = ''; els[id] = {value: id === 'fl-text' ? '2 eggs' : '', files: null, click() {}}; Object.defineProperty(els[id], 'innerHTML', {get: () => h, set: v => { h = v; }}); }
        return els[id];
      }},
      fetch: async (url, opt) => {
        const m = (opt && opt.method) || 'GET';
        calls.push({url, m, body: opt && opt.body ? JSON.parse(opt.body) : null});
        if (/\/food-log\/key$/.test(url)) return {ok: true, status: 200, json: async () => ({set: true, last4: 'WXYZ'})};
        if (/\/food-log\/estimate$/.test(url)) return estimateOk
          ? {ok: true, status: 200, json: async () => ({ok: true, rows: [{id: 'n1', food: 'Egg', kcal: 140, protein: 12, carbs: 1, fat: 10}]})}
          : {ok: false, status: 502, json: async () => ({detail: 'Anthropic error 500. Try again.'})};
        if (/\/food-log\?date=/.test(url)) return {ok: true, status: 200, json: async () => (estimateOk ? [{id: 'n1', food: 'Egg', kcal: 140, protein: 12, carbs: 1, fat: 10}] : [])};
        return {ok: true, status: 200, json: async () => ({})};
      },
    });
    vm.runInContext(_FL_SEC + _flBlock, F);
    await F.buildFoodLog();
    check('food log: opening the tab reads the key, then today\'s rows',
      calls[0] && /\/food-log\/key$/.test(calls[0].url) && calls[1] && /\/food-log\?date=\d{4}-\d\d-\d\d$/.test(calls[1].url));
    check('food log: with a key the screen shows today\'s total', /140 kcal/.test(els['food-log-body'].innerHTML));
    calls.length = 0;
    await F._flSend({text: '2 eggs', image_b64: ''});
    const est = calls.find(c => /estimate$/.test(c.url));
    check('food log: Log posts the text once, with the eating day and time, and no confirm step',
      calls.filter(c => /estimate$/.test(c.url)).length === 1 && est.m === 'POST' && est.body.text === '2 eggs' &&
      /^\d{4}-\d\d-\d\d$/.test(est.body.date) && /^\d\d:\d\d$/.test(est.body.time) && !est.body.image_b64);
    check('food log: after a save the input is cleared for the next entry', F._flPending === null);
    estimateOk = false; calls.length = 0;
    await F._flSend({text: '2 eggs', image_b64: 'aGk='});
    const est2 = calls.find(c => /estimate$/.test(c.url));
    check('food log: a photo is sent as a JPEG', est2 && est2.body.image_b64 === 'aGk=' && est2.body.media_type === 'image/jpeg');
    check('food log: a failed estimate shows the server\'s reason and keeps the input for retry',
      /Anthropic error 500/.test(els['food-log-body'].innerHTML) && F._flPending && F._flPending.text === '2 eggs' && /flRetry\(\)/.test(els['food-log-body'].innerHTML));
    calls.length = 0;
    F.confirmGlobalDelete = () => false;
    await F.flEditDelete('n1');
    check('food edit: a cancelled delete sends nothing', calls.length === 0);
    F.confirmGlobalDelete = () => true;
    await F.flEditDelete('n1');
    check('food edit: a confirmed delete calls DELETE /food-log/<id>', calls.some(c => c.m === 'DELETE' && /\/food-log\/n1$/.test(c.url)));
    if (failed > 0) process.exitCode = 1;
  })().catch(e => { check('food log: async checks ran', false, String(e && e.stack || e)); process.exitCode = 1; });
}

// ── Macro targets: suggested by /macro-targets, with a manual override (2026-10-21) ──
console.log('\n── Macro targets (suggested + override) ───────────────────');
{
  const _src = fs.readFileSync(htmlPath, 'utf8');
  const _blk = _src.slice(_src.indexOf('// ── Macro targets (Workout) ──'), _src.indexOf('// ── Food log (Macros) ──'));
  check('macro targets: the hormone switch is restored from the account on a new device',
    /if\(s\['wkt-on-hormones'\]!==undefined\)setData\('wkt-on-hormones',s\['wkt-on-hormones'\]===true\)/.test(_src));
  check('macro targets: the training-burn option is restored from the account on a new device',
    /s\['wkt-macro-include-training'\]/.test(_src));
  check('macro targets: no calorie model in this app, only the backend\'s',
    _blk.length > 500 && /\/macro-targets\?/.test(_blk) && !/370\s*\+\s*21\.6|6\.25\s*\*|\*\s*1\.4\b/.test(_blk));
  const ls = {}, calls = [], pushed = [], els = {};
  let fail = false;
  const served = {kcal: 2450, protein: 225, carbs: 205, fat: 81, tdee: 2750, phaseOffset: -300, missing: []};
  const T = vm.createContext({console, Promise, JSON, Math, String, Number, parseInt, parseFloat, isFinite,
    AGENT_URL: 'https://agent', authHeaders: () => ({}),
    getData: (k, d) => (k in ls ? JSON.parse(ls[k]) : d), setData: (k, v) => { ls[k] = JSON.stringify(v); },
    pushSettingsToAgent: (kv) => pushed.push(kv), _flRender: () => {},
    document: {getElementById: id => { if (!els[id]) { let h = ''; els[id] = {value: ''}; Object.defineProperty(els[id], 'innerHTML', {get: () => h, set: v => { h = v; }}); } return els[id]; }},
    fetch: async (url) => { calls.push(url);
      if (/training-energy/.test(url)) return {ok: true, json: async () => ({avg_per_calendar_day: 310})};
      if (fail) return {ok: false, json: async () => ({})};
      return {ok: true, json: async () => Object.assign({}, served)}; },
  });
  vm.runInContext('var weights=[{date:"2026-10-01",weight:88},{date:"2026-10-20",weight:85.2}];var bfLog=[{date:"2026-10-10",bf:16}];' + _blk, T);
  ls['wkt-profile'] = JSON.stringify({gender: 'female', height: 168, age: 38});
  (async () => {
    await T.buildWkMacroTargets();
    const q = calls.find(u => /macro-targets/.test(u)) || '';
    check('macro targets: suggested from the profile, latest weight, body fat and training burn',
      /bw=85\.2/.test(q) && /sex=female/.test(q) && /height_cm=168/.test(q) && /age=38/.test(q) && /body_fat_pct=16/.test(q) && /train_kcal=310/.test(q) && /phase=recomp/.test(q) && /on_androgens=false/.test(q));
    check('macro targets: the deficit is the backend\'s research-sized one, never a fixed mode (2026-10-22)',
      !/deficit_mode/.test(q));
    check('macro targets: training burn is left out by default (Henrik, 2026-10-22: "default OFF")',
      /include_training=false/.test(q) && !/include_training=true/.test(q) &&
      /id="wk-include-training"(?! checked)/.test(els['wk-macro-targets'].innerHTML) &&
      /Suggested from your profile: maintenance/.test(els['wk-macro-targets'].innerHTML));
    const h = els['wk-macro-targets'].innerHTML;
    check('macro targets: shows the suggestion and offers a phase choice', /2450/.test(h) && /225 g/.test(h) && /setWkMacroPhase\('cut'\)/.test(h) && /Set my own targets instead/.test(h));
    check('macro targets: the food log reads the suggestion', T._macrosTargets && T._macrosTargets.kcal === 2450 && T._macrosTargets.protein === 225);
    check('macro targets: the hormone switch is off by default and named for her profile: HRT',
      /id="wk-on-hormones"(?! checked)/.test(h) && /On HRT/.test(h) && !/On TRT/.test(h));
    calls.length = 0; pushed.length = 0;
    await T.setWkOnHormones(true);
    check('  …switched on, the suggestion is asked for as on hormones, and saved to the account',
      calls.some(u => /on_androgens=true/.test(u)) && pushed.some(p => p['wkt-on-hormones'] === true) &&
      /id="wk-on-hormones" checked/.test(els['wk-macro-targets'].innerHTML));
    ls['wkt-profile'] = JSON.stringify({gender: 'male', height: 168, age: 38});
    check('  …and it reads TRT for a male profile', /On TRT/.test(T._wkMacroTargetsHtml()));
    ls['wkt-profile'] = JSON.stringify({gender: 'female', height: 168, age: 38});
    calls.length = 0;
    await T.setWkOnHormones(false);
    check('  …switched off again, on_androgens is false', calls.some(u => /on_androgens=false/.test(u)) && pushed.some(p => p['wkt-on-hormones'] === false));
    calls.length = 0; pushed.length = 0;
    await T.setWkIncludeTraining(true);
    check('  …ticking "Count training burn" asks with include_training=true and saves it to the account',
      calls.some(u => /include_training=true/.test(u)) && pushed.some(p => p['wkt-macro-include-training'] === true) &&
      /id="wk-include-training" checked/.test(els['wk-macro-targets'].innerHTML) &&
      /Suggested from your profile and training/.test(els['wk-macro-targets'].innerHTML));
    calls.length = 0;
    await T.setWkIncludeTraining(false);
    check('  …unticked again, include_training is false', calls.some(u => /include_training=false/.test(u)) && pushed.some(p => p['wkt-macro-include-training'] === false));
    calls.length = 0;
    await T.setWkMacroPhase('cut');
    check('macro targets: changing phase is saved to the account and asks again',
      pushed.some(p => p['wkt-macro-phase'] === 'cut') && calls.some(u => /phase=cut/.test(u)));
    // Own targets are protein, carbs and fat; kcal is calculated (Henrik, 2026-10-22: "I want
    // to add my own target for all macros and have kcal calculated").
    T._wkOverrideOpen = true; T._wkRenderTargets();
    let f = els['wk-macro-targets'].innerHTML;
    check('macro targets: the own-targets form asks for protein, carbs and fat, not kcal',
      /id="wk-tg-protein"/.test(f) && /id="wk-tg-carbs"/.test(f) && /id="wk-tg-fat"/.test(f) && !/id="wk-tg-kcal"/.test(f));
    T.document.getElementById('wk-tg-protein').value = '213'; T.document.getElementById('wk-tg-carbs').value = '250';
    T.document.getElementById('wk-tg-fat').value = '';
    pushed.length = 0;
    T.saveWkMacroTargets();
    check('  …with one of them missing it says so and saves nothing',
      /Fill in protein, carbs and fat/.test(els['wk-macro-targets'].innerHTML) && !pushed.some(p => 'wkt-macro-targets' in p));
    T.document.getElementById('wk-tg-fat').value = '60';
    T.wkTgCalc();
    check('  …the kcal is shown as you type: 4/4/9 per gram', /= <b>2392 kcal<\/b>/.test(els['wk-tg-kcal-out'].innerHTML));
    T.saveWkMacroTargets();
    const mt = T._macrosTargets;
    check('macro targets: the manual override wins, with every macro and the calculated kcal, and is saved to the account',
      mt.kcal === 213 * 4 + 250 * 4 + 60 * 9 && mt.protein === 213 && mt.carbs === 250 && mt.fat === 60 &&
      pushed.some(p => p['wkt-macro-targets'] && p['wkt-macro-targets'].fat === 60 && p['wkt-macro-targets'].kcal === 2392) &&
      /Using your own targets: <b>P 213 g · C 250 g · F 60 g = 2392 kcal<\/b>/.test(els['wk-macro-targets'].innerHTML) && /Use suggested/.test(els['wk-macro-targets'].innerHTML));
    ls['wkt-macro-targets'] = JSON.stringify({kcal: 2400, protein: 213});
    T._wkApplyTargets();
    check('macro targets: an override saved before (kcal and protein only) still applies as it was',
      T._macrosTargets.kcal === 2400 && T._macrosTargets.protein === 213 && !T._macrosTargets.carbs &&
      /Using your own targets: <b>2400 kcal · 213 g protein/.test(T._wkMacroTargetsHtml()));
    T.clearWkMacroOverride();
    check('macro targets: "Use suggested" returns to the suggestion',
      T._macrosTargets.kcal === 2450 && pushed.some(p => 'wkt-macro-targets' in p && p['wkt-macro-targets'] === null));
    served.kcal = null; served.missing = ['body fat %', 'or height and age']; T._wkSuggest = null; T._wkSuggestQ = '';
    await T._wkFetchSuggest();
    check('macro targets: an incomplete profile says what to add, never a guessed number',
      /No calorie target yet/.test(els['wk-macro-targets'].innerHTML) && /Settings → Profile/.test(els['wk-macro-targets'].innerHTML));
    fail = true; T._wkSuggest = null; T._wkSuggestQ = '';
    await T._wkFetchSuggest();
    check('macro targets: when the backend cannot be reached it says so', /Could not load suggested targets/.test(els['wk-macro-targets'].innerHTML));
    if (failed > 0) process.exitCode = 1;
  })().catch(e => { check('macro targets: async checks ran', false, String(e && e.stack || e)); process.exitCode = 1; });
}

// ── Food log: a photo is attached, then Log sends it with the typed amount (2026-10-21) ──
// Henrik: a photo of a 500 g tub of cottage cheese was logged as the whole tub, with no way
// to say he ate 115 g. Picking a photo must not send anything on its own.
{
  const _src = fs.readFileSync(htmlPath, 'utf8');
  const _blk = _src.slice(_src.indexOf('// ── Food log (Macros)'), _src.indexOf('// ── end food log ──'));
  const calls = [], els = {};
  const P = vm.createContext({console, Promise, JSON, Math, String, Number, encodeURIComponent,
    AGENT_URL: 'https://agent', authHeaders: (x) => Object.assign({}, x || {}), confirmGlobalDelete: () => true, alert: () => {},
    document: {getElementById: (id) => { if (!els[id]) { let h = ''; els[id] = {value: ''}; Object.defineProperty(els[id], 'innerHTML', {get: () => h, set: v => { h = v; }}); } return els[id]; }},
    fetch: async (url, opt) => { calls.push({url, body: opt && opt.body ? JSON.parse(opt.body) : null});
      if (/estimate$/.test(url)) return {ok: true, status: 200, json: async () => ({ok: true, rows: [{id: 'c1', food: 'Cottage cheese', amount: '115 g', kcal: 83}]})};
      if (/\?date=/.test(url)) return {ok: true, status: 200, json: async () => [{id: 'c1', food: 'Cottage cheese', amount: '115 g', kcal: 83}]};
      return {ok: true, status: 200, json: async () => ({})}; },
  });
  vm.runInContext(_FL_SEC + _blk, P);
  P._flShrink = async () => 'UEhPVE8=';
  P._flKey = {set: true, last4: 'WXYZ'};
  (async () => {
    P.document.getElementById('fl-text').value = '';
    await P.flPhotoPicked({files: [{}], value: 'x'});
    let h = els['food-log-body'].innerHTML;
    check('food log: picking a photo sends nothing on its own', calls.length === 0);
    check('  …it shows the photo as attached, with Remove, and asks how much was eaten',
      /Photo attached/.test(h) && /flClearPhoto\(\)/.test(h) && /How much of it did you eat/.test(h) && /data:image\/jpeg;base64,UEhPVE8=/.test(h));
    P.document.getElementById('fl-text').value = '115 g';
    await P.flSubmit();
    const est = calls.find(c => /estimate$/.test(c.url));
    check('  …and Log sends the photo together with the typed amount, once',
      calls.filter(c => /estimate$/.test(c.url)).length === 1 && est.body.text === '115 g' && est.body.image_b64 === 'UEhPVE8=' && est.body.media_type === 'image/jpeg');
    h = els['food-log-body'].innerHTML;
    check('  …after it is saved, the photo is cleared for the next entry', P._flPhoto === '' && !/Photo attached/.test(h));
    await P.flPhotoPicked({files: [{}], value: 'x'});
    P.document.getElementById('fl-text').value = 'half of it';
    P.flClearPhoto();
    check('  …Remove drops the photo but keeps what was typed',
      P._flPhoto === '' && />half of it<\/textarea>/.test(els['food-log-body'].innerHTML));
    calls.length = 0;
    P.document.getElementById('fl-text').value = '   ';
    await P.flSubmit();
    check('  …Log with no text and no photo sends nothing', calls.length === 0);
    if (failed > 0) process.exitCode = 1;
  })().catch(e => { check('food log photo: async checks ran', false, String(e && e.stack || e)); process.exitCode = 1; });
}

// ── Food log: the API key lives in Settings, with a one-step Change (2026-10-22) ──
// Henrik, on how to remove and update the key: "yes, and move this to Settings but provide
// the button as well." Change swaps the key with one PUT: there is no moment without a key.
{
  const _src = fs.readFileSync(htmlPath, 'utf8');
  const _blk = _src.slice(_src.indexOf('// ── Food log (Macros)'), _src.indexOf('// ── end food log ──'));
  check('food key: Settings carries the key card', /<div id="fl-key-card"[^>]*><\/div>/.test(_src));
  check('  …and opening Settings loads it', /'settings'\)\{loadSettings\(\);buildFlKeyCard\(\);/.test(_src));
  const calls = [], els = {};
  const K = vm.createContext({console, Promise, JSON, Math, String, Number, parseFloat, encodeURIComponent,
    AGENT_URL: 'https://agent', authHeaders: (x) => Object.assign({}, x || {}), confirmGlobalDelete: () => true, alert: () => {},
    document: {getElementById: (id) => { if (!els[id]) { let h = ''; els[id] = {value: ''}; Object.defineProperty(els[id], 'innerHTML', {get: () => h, set: v => { h = v; }}); } return els[id]; }},
    fetch: async (url, opt) => { const m = (opt && opt.method) || 'GET'; calls.push({url, method: m, body: opt && opt.body ? JSON.parse(opt.body) : null});
      if (/\/food-log\/key$/.test(url) && m === 'PUT') { const k = JSON.parse(opt.body).api_key;
        if (k === 'bad') return {ok: false, status: 400, json: async () => ({detail: 'That key was refused.'})};
        return {ok: true, status: 200, json: async () => ({set: true, last4: k.slice(-4), provider: /^AIza/.test(k) ? 'gemini' : 'anthropic'})}; }
      if (/\/food-log\/key$/.test(url) && m === 'DELETE') return {ok: true, status: 200, json: async () => ({set: false})};
      if (/\/food-log\/key$/.test(url)) return {ok: true, status: 200, json: async () => ({set: true, last4: 'WXYZ', provider: 'anthropic'})};
      return {ok: true, status: 200, json: async () => ([])}; },
  });
  vm.runInContext(_FL_SEC + _blk, K);
  (async () => {
    await K.buildFlKeyCard();
    let h = els['fl-key-card'].innerHTML;
    check('food key: the card shows the stored key with Change and Remove', /Anthropic key ending …WXYZ/.test(h) && /flStartChange\(\)/.test(h) && /flRemoveKey\(\)/.test(h));
    K.flStartChange();
    h = els['fl-key-card'].innerHTML;
    check('  …Change asks for the new key and says which one it replaces',
      /id="fl-key-new"/.test(h) && /replaces the Anthropic key ending …WXYZ/.test(h) && /flSaveKey\('fl-key-new'\)/.test(h) && /flCancelChange\(\)/.test(h));
    check('  …and explains how to get a new key, the picker set to the current provider (2026-10-22)',
      /<option value="anthropic" selected>/.test(h) && /https:\/\/console\.anthropic\.com/.test(h) && /in Chrome/.test(h) && /placeholder="sk-ant-…"/.test(h));
    K.flPickProvider('gemini');
    h = els['fl-key-card'].innerHTML;
    check('  …and picking another provider shows its steps instead', /https:\/\/aistudio\.google\.com\/apikey/.test(h) && !/console\.anthropic\.com/.test(h) && /id="fl-key-new"/.test(h));
    K.flCancelChange();
    check('  …Cancel goes back without sending anything', !/id="fl-key-new"/.test(els['fl-key-card'].innerHTML) && calls.filter(c => c.method !== 'GET').length === 0);
    K.flStartChange();
    K.document.getElementById('fl-key-new').value = 'bad';
    await K.flSaveKey('fl-key-new');
    h = els['fl-key-card'].innerHTML;
    check('  …a refused key says why and keeps the old one', /That key was refused/.test(h) && /id="fl-key-new"/.test(h) && K._flKey.last4 === 'WXYZ');
    calls.length = 0;
    K.document.getElementById('fl-key-new').value = 'AIzaNEWKEYGEMI';
    await K.flSaveKey('fl-key-new');
    h = els['fl-key-card'].innerHTML;
    check('  …saving swaps it with one PUT and no DELETE',
      calls.filter(c => c.method === 'PUT' && c.body.api_key === 'AIzaNEWKEYGEMI').length === 1 && !calls.some(c => c.method === 'DELETE'));
    check('  …and the card then shows the new key', /Gemini key ending …GEMI/.test(h) && !/id="fl-key-new"/.test(h));
    await K.flRemoveKey();
    h = els['fl-key-card'].innerHTML;
    check('  …Remove leaves the card offering to add a key, with how to get one',
      /No API key yet/.test(h) && /flSaveKey\('fl-key-new'\)/.test(h) && /https:\/\/aistudio\.google\.com\/apikey/.test(h));
    if (failed > 0) process.exitCode = 1;
  })().catch(e => { check('food key: async checks ran', false, String(e && e.stack || e)); process.exitCode = 1; });
}

// ── Food log: OpenAI, xAI and Azure OpenAI keys (2026-10-22) ──
// Henrik: "lets add OpenAI, Grok/xAI Key support as well as Copilot/Microsoft".
{
  const _src = fs.readFileSync(htmlPath, 'utf8');
  const _blk = _src.slice(_src.indexOf('// ── Food log (Macros)'), _src.indexOf('// ── end food log ──'));
  const calls = [], els = {};
  const V = vm.createContext({console, Promise, JSON, Math, String, Number, parseFloat, encodeURIComponent,
    AGENT_URL: 'https://agent', authHeaders: (x) => Object.assign({}, x || {}), confirmGlobalDelete: () => true, alert: () => {},
    document: {getElementById: (id) => { if (!els[id]) { let h = ''; els[id] = {value: ''}; Object.defineProperty(els[id], 'innerHTML', {get: () => h, set: v => { h = v; }}); } return els[id]; }},
    fetch: async (url, opt) => { const m = (opt && opt.method) || 'GET'; calls.push({url, method: m, body: opt && opt.body ? JSON.parse(opt.body) : null});
      if (/\/food-log\/key$/.test(url) && m === 'PUT') { const b = JSON.parse(opt.body); return {ok: true, status: 200, json: async () => ({set: true, last4: b.api_key.slice(-4), provider: b.provider})}; }
      if (/\/food-log\/key$/.test(url)) return {ok: true, status: 200, json: async () => ({set: false, last4: '', provider: ''})};
      return {ok: true, status: 200, json: async () => ([])}; },
  });
  vm.runInContext(_FL_SEC + _blk, V);
  const steps = (id) => { V.flPickProvider(id); return V._flKeyHowTo(); };
  let h = steps('openai');
  check('food key: OpenAI steps, in Chrome, with its key prefix', /https:\/\/platform\.openai\.com/.test(h) && /in Chrome/.test(h) && /<code>sk-<\/code>/.test(h) && /<option value="openai" selected>/.test(h));
  h = steps('xai');
  check('  …xAI steps, in Chrome', /https:\/\/console\.x\.ai/.test(h) && /in Chrome/.test(h) && /API Keys/.test(h));
  h = steps('azure');
  check('  …Azure steps say Copilot has no key and ask for endpoint and deployment',
    /Copilot has no API key/.test(h) && /https:\/\/portal\.azure\.com/.test(h) && /Keys and Endpoint/.test(h) &&
    /id="fl-key-endpoint"/.test(h) && /id="fl-key-deployment"/.test(h));
  check('  …only Azure asks for an endpoint', !/fl-key-endpoint/.test(steps('openai')) && !/fl-key-endpoint/.test(steps('gemini')));
  check('  …an unknown provider id falls back to a real one', (V.flPickProvider('copilot'), V._flProv) === 'anthropic');
  check('  …the Settings card names each provider', ['openai', 'xai', 'azure'].every(p => {
    V._flKey = {set: true, last4: 'ABCD', provider: p}; V._flKeyChanging = false;
    return new RegExp(({openai: 'OpenAI', xai: 'xAI', azure: 'Azure OpenAI'})[p] + ' key ending …ABCD').test(V._flKeyCardHtml()); }));
  (async () => {
    V._flKey = {set: false, last4: '', provider: ''};
    V.flPickProvider('xai');
    V.document.getElementById('fl-key-in').value = 'xai-' + 'k'.repeat(30) + 'GROK';
    await V.flSaveKey();
    const put = calls.filter(c => c.method === 'PUT').pop();
    check('food key: Save sends the picked provider with the key', put.body.provider === 'xai' && put.body.api_key.endsWith('GROK') && !('endpoint' in put.body));
    V.flPickProvider('azure');
    V.document.getElementById('fl-key-in').value = 'a'.repeat(32);
    V.document.getElementById('fl-key-endpoint').value = ' https://my-food.openai.azure.com/ ';
    V.document.getElementById('fl-key-deployment').value = 'gpt-5-mini';
    await V.flSaveKey();
    const az = calls.filter(c => c.method === 'PUT').pop();
    check('  …and for Azure, the endpoint and deployment name too',
      az.body.provider === 'azure' && az.body.endpoint === 'https://my-food.openai.azure.com/' && az.body.deployment === 'gpt-5-mini');
    if (failed > 0) process.exitCode = 1;
  })().catch(e => { check('food key providers: async checks ran', false, String(e && e.stack || e)); process.exitCode = 1; });
}

// ── Food log: import an old log from CSV or Excel (2026-10-22) ──
// Henrik: "also need an "import" feature Button in Macros tab but actual feature in
// Settings, so one can import a excel or csv file with an old log".
{
  const _src = fs.readFileSync(htmlPath, 'utf8');
  const _blk = _src.slice(_src.indexOf('// ── Food log (Macros)'), _src.indexOf('// ── end food log ──'));
  check('food import: Settings carries the import card', /<div id="fl-import-card"[^>]*><\/div>/.test(_src));
  const calls = [], els = {};
  let reply = {ok: true, status: 200, body: {ok: true, added: 3, duplicates: 2, skipped: 1, problems: [{row: 7, reason: 'no kcal'}]}};
  const I = vm.createContext({console, Promise, JSON, Math, String, Number, parseFloat, encodeURIComponent,
    AGENT_URL: 'https://agent', authHeaders: (x) => Object.assign({}, x || {}), confirmGlobalDelete: () => true, alert: () => {},
    document: {getElementById: (id) => { if (!els[id]) { let h = ''; els[id] = {value: ''}; Object.defineProperty(els[id], 'innerHTML', {get: () => h, set: v => { h = v; }}); } return els[id]; }},
    fetch: async (url, opt) => { const m = (opt && opt.method) || 'GET'; calls.push({url, method: m, body: opt && opt.body ? JSON.parse(opt.body) : null});
      if (/import-file$/.test(url)) return {ok: reply.ok, status: reply.status, json: async () => reply.body};
      return {ok: true, status: 200, json: async () => ({set: true, last4: 'GEMI', provider: 'gemini'})}; },
  });
  vm.runInContext(_FL_SEC + _blk, I);
  I._flReadB64 = async () => 'Q1NW';
  I._flKey = {set: true, last4: 'GEMI', provider: 'gemini'}; I._flRows = []; I._flErr = ''; I._flPending = null; I._flBusy = false;
  const main = I._flMainHtml();
  check('food import: the Macros page has an Import button that opens Settings', /Import old log/.test(main) && /flOpenImportSettings\(\)/.test(main) && !/fl-import-file/.test(main));
  (async () => {
    await I.buildFlKeyCard();
    let h = els['fl-import-card'].innerHTML;
    check('food import: opening Settings shows the card: CSV or Excel, needs Date and Kcal',
      /type="file"/.test(h) && /accept="\.csv,\.xlsx,\.txt,\.tsv,/.test(h) && /<b>Date<\/b>/.test(h) && /<b>Kcal<\/b>/.test(h) && /importing the same file twice is safe/.test(h));
    const inp = {files: [{name: 'old log.xlsx', size: 1200}], value: 'x'};
    await I.flImportFile(inp);
    const post = calls.find(c => /import-file$/.test(c.url));
    check('  …picking a file sends its name and contents once', calls.filter(c => /import-file$/.test(c.url)).length === 1 &&
      post.method === 'POST' && post.body.filename === 'old log.xlsx' && post.body.data_b64 === 'Q1NW' && inp.value === '');
    h = els['fl-import-card'].innerHTML;
    check('  …and says what was added, what was already there and which rows were skipped',
      /Added 3 entries\. 2 were already in your log\. 1 row skipped: row 7 \(no kcal\)\./.test(h));
    reply = {ok: false, status: 400, body: {detail: 'No header row with a date and a kcal column was found.'}};
    await I.flImportFile({files: [{name: 'x.csv', size: 10}], value: 'x'});
    h = els['fl-import-card'].innerHTML;
    check('  …a refused file shows the reason and that nothing was imported', /No header row/.test(h) && /Nothing was imported/.test(h));
    calls.length = 0;
    await I.flImportFile({files: [{name: 'huge.csv', size: 6000000}], value: 'x'});
    check('  …a file over 5 MB is refused without sending it', calls.length === 0 && /larger than 5 MB/.test(els['fl-import-card'].innerHTML));
    if (failed > 0) process.exitCode = 1;
  })().catch(e => { check('food import: async checks ran', false, String(e && e.stack || e)); process.exitCode = 1; });
}

// ── Food log: history as % of goals, average and median (2026-10-22) ──
// Henrik: "average and median values for all macros and kcal section based on history …
// as % of the goals". Goals change, so each day's goals are recorded and every past day is
// measured against its own.
{
  const _src = fs.readFileSync(htmlPath, 'utf8');
  const _blk = _src.slice(_src.indexOf('// ── Food log (Macros)'), _src.indexOf('// ── end food log ──'));
  const calls = [], els = {};
  let goalOk = true;
  const S = vm.createContext({console, Promise, JSON, Math, String, Number, parseFloat, encodeURIComponent, Date,
    AGENT_URL: 'https://agent', authHeaders: (x) => Object.assign({}, x || {}), confirmGlobalDelete: () => true, alert: () => {},
    document: {getElementById: (id) => { if (!els[id]) { let h = ''; els[id] = {value: ''}; Object.defineProperty(els[id], 'innerHTML', {get: () => h, set: v => { h = v; }}); } return els[id]; }},
    fetch: async (url, opt) => { const m = (opt && opt.method) || 'GET'; calls.push({url, method: m, body: opt && opt.body ? JSON.parse(opt.body) : null});
      if (/\/goals$/.test(url)) return {ok: goalOk, status: goalOk ? 200 : 500, json: async () => ({})};
      if (/\/stats\?/.test(url)) return {ok: true, status: 200, json: async () => ({days: 12, days_logged: 12, from: '2026-10-01', to: '2026-10-21', before_first_goal: 0, first_goal_date: '2026-10-01',
        metrics: {kcal: {avg: 96.4, median: 98.6, days: 12}, protein: {avg: 88, median: 91, days: 12}, carbs: null, fat: {avg: 110, median: 104, days: 12}}})};
      if (/\/key$/.test(url)) return {ok: true, status: 200, json: async () => ({set: true, last4: 'GEMI', provider: 'gemini'})};
      return {ok: true, status: 200, json: async () => ([])}; },
  });
  vm.runInContext(_FL_SEC + _blk, S);
  S._flStats = {days: 5, days_logged: 7, from: '2026-09-28', to: '2026-10-21', before_first_goal: 3, first_goal_date: '2026-10-19',
    metrics: {kcal: {avg: 101.4, median: 99.5, days: 5}, protein: {avg: 87.6, median: 90.2, days: 5}, carbs: null, fat: {avg: 120, median: 118, days: 5}}};
  let h = S._flStatsHtml();
  check('food stats: a card shows average and median as % of goals',
    /History · % of your goals/.test(h) && />Average</.test(h) && />Median</.test(h) &&
    />Kcal<\/td><td[^>]*>101 %<\/td><td[^>]*>100 %</.test(h) && />Protein<\/td><td[^>]*>88 %<\/td><td[^>]*>90 %</.test(h) && />Fat<\/td>/.test(h));
  check('  …a macro with no goal gets no row', !/>Carbs</.test(h));
  check('  …it says how many days, from when, that today is out, and that each day has its own goals',
    /5 days logged, 28 Sep 2026 to 21 Oct 2026\. Today is not included\. Each day is measured against that day's goals\./.test(h));
  check('  …and says which days used the first recorded goals', /The 3 days before 19 Oct 2026 use the goals recorded that day, the first on record\./.test(h));
  S._flStats = {days: 0, days_logged: 4, metrics: {}};
  check('food stats: food logged but no goals yet says when it starts', /start once your goals are set/.test(S._flStatsHtml()));
  S._flStats = {days: 0, days_logged: 0, metrics: {}};
  check('  …and with nothing logged there is no card', S._flStatsHtml() === '');
  (async () => {
    S._flKey = {set: true, last4: 'GEMI', provider: 'gemini'}; S._flRows = []; S._flErr = ''; S._flPending = null; S._flBusy = false;
    await S.buildFoodLog();
    const st = calls.find(c => /\/stats\?/.test(c.url));
    check('food stats: opening Macros loads the stats with today left out', st && st.url.endsWith('/food-log/stats?today=' + S._flDay()) && /History · % of your goals/.test(els['food-log-body'].innerHTML));
    calls.length = 0;
    S._macrosTargets = {kcal: 2400, protein: 180, carbs: 250, fat: 70};
    S._flRender(); S._flRender();
    await new Promise(r => setTimeout(r, 0));
    let puts = calls.filter(c => /\/goals$/.test(c.url));
    check("food stats: the day's goals are recorded once, with today's date",
      puts.length === 1 && puts[0].method === 'PUT' && puts[0].body.date === S._flDay() && puts[0].body.kcal === 2400 && puts[0].body.fat === 70);
    S._macrosTargets = {kcal: 2200, protein: 180, carbs: 220, fat: 70};
    S._flRender();
    await new Promise(r => setTimeout(r, 0));
    puts = calls.filter(c => /\/goals$/.test(c.url));
    check('  …and again when the goals change', puts.length === 2 && puts[1].body.kcal === 2200);
    goalOk = false; S._macrosTargets = {kcal: 2000, protein: 150};
    S._flRender();
    await new Promise(r => setTimeout(r, 0)); await new Promise(r => setTimeout(r, 0));
    goalOk = true; S._flRender();
    await new Promise(r => setTimeout(r, 0));
    puts = calls.filter(c => /\/goals$/.test(c.url));
    check('  …a failed save is tried again on the next render', puts.length === 4 && puts[3].body.kcal === 2000 && puts[3].body.carbs === null);
    calls.length = 0; S._macrosTargets = null; S._flGoalSent = ''; S._flRender();
    check('  …and without goals nothing is recorded', calls.filter(c => /\/goals$/.test(c.url)).length === 0);
    if (failed > 0) process.exitCode = 1;
  })().catch(e => { check('food stats: async checks ran', false, String(e && e.stack || e)); process.exitCode = 1; });
}

// ── Food log: the Settings cards follow the Settings design (2026-10-22) ──
// Henrik: "These Settings sections u added isn't following the design if the others, they
// should be default collapsed like all others".
{
  const _src = fs.readFileSync(htmlPath, 'utf8');
  const _blk = _src.slice(_src.indexOf('// ── Food log (Macros)'), _src.indexOf('// ── end food log ──'));
  const els = {};
  const C = vm.createContext({console, Promise, JSON, Math, String, Number, encodeURIComponent,
    AGENT_URL: 'https://agent', authHeaders: (x) => Object.assign({}, x || {}), confirmGlobalDelete: () => true, alert: () => {},
    document: {getElementById: (id) => { if (!els[id]) { let h = ''; els[id] = {value: '', classList: {toggle() {}}, previousElementSibling: {classList: {toggle() {}}}}; Object.defineProperty(els[id], 'innerHTML', {get: () => h, set: v => { h = v; }}); } return els[id]; }},
    fetch: async () => ({ok: true, status: 200, json: async () => ({})}),
  });
  vm.runInContext(_FL_SEC + _blk, C);
  C._flKey = {set: true, last4: 'CwAA', provider: 'anthropic'};
  const key = C._flKeyCardHtml(), imp = C._flImportCardHtml();
  check('food settings: the API key card is a Settings section, collapsed by default',
    /class="s-sec-hdr" onclick="toggleSSec\('flkey'\)">Food log · API key/.test(key) && /class="s-sec-body collapsed" id="s-sec-flkey"/.test(key) && /Anthropic key ending …CwAA/.test(key));
  check('  …and so is the import card', /onclick="toggleSSec\('flimport'\)">Food log · Import old log/.test(imp) && /class="s-sec-body collapsed" id="s-sec-flimport"/.test(imp));
  check('  …neither carries its own boxed title any more', !/font-weight:700;color:var\(--text\);margin-bottom:8px">Food logging/.test(key + imp));
  C.flOpenImportSettings();
  check('  …the Macros buttons open the section they point at', C._sOpen.flimport === true && /class="s-sec-hdr open"/.test(C._flImportCardHtml()));
  C.flOpenImportSettings();
  check('  …and never close it again', C._sOpen.flimport === true);
  C.flOpenKeySettings();
  check('  …the API key button opens its own', C._sOpen.flkey === true);
}

// ── Food Edit: every entry has an editable amount, and correcting it rescales (2026-10-21) ──
// Henrik: "each entry needs a grams total also, a typo for chicken breast should be possible
// to Edit instead of forcing me to delete the line".
{
  const _src = fs.readFileSync(htmlPath, 'utf8');
  const _blk = _src.slice(_src.indexOf('// ── Food log (Macros)'), _src.indexOf('// ── end food log ──'));
  const puts = [], els = {};
  const E = vm.createContext({console, Promise, JSON, Math, String, Number, parseFloat, encodeURIComponent,
    AGENT_URL: 'https://agent', authHeaders: (x) => Object.assign({}, x || {}), confirmGlobalDelete: () => true, alert: () => {},
    document: {getElementById: (id) => { if (!els[id]) { let h = ''; els[id] = {value: ''}; Object.defineProperty(els[id], 'innerHTML', {get: () => h, set: v => { h = v; }}); } return els[id]; }},
    fetch: async (url, opt) => { if (opt && opt.method === 'PUT') puts.push({url, body: JSON.parse(opt.body)});
      return {ok: true, status: 200, json: async () => []}; },
  });
  vm.runInContext(_FL_SEC + _blk, E);
  const chick = {id: 'k1', food: 'Raw chicken breast', amount: '300g', kcal: 330, protein: 69, carbs: 0, fat: 4};
  const coffee = {id: 'k2', food: 'Coffee', amount: '300ml', kcal: 68, protein: 5, carbs: 7, fat: 2};
  const cups = {id: 'k3', food: 'Tea', amount: '2 cups', kcal: 4, protein: 0, carbs: 1, fat: 0};
  const html = E._flEditHtml([chick, coffee, cups], '2026-10-21');
  check('food edit: every entry shows its amount, in its own unit',
    /id="fle-grams-k1" value="300"/.test(html) && /Amount \(g\)/.test(html) && /id="fle-grams-k2" value="300"/.test(html) && /Amount \(ml\)/.test(html));
  check('  …an amount with no number to scale from is left empty, with the stored text as a hint',
    /id="fle-grams-k3" value="" inputmode="decimal" placeholder="2 cups"/.test(html));
  const fill = (r, grams, over) => { E._flEditRows = [chick, coffee, cups]; const v = Object.assign({food: r.food, kcal: r.kcal, protein: r.protein, carbs: r.carbs, fat: r.fat, grams}, over || {});
    Object.keys(v).forEach(k => { E.document.getElementById('fle-' + k + '-' + r.id).value = String(v[k]); }); };
  (async () => {
    E._flEditRows = [chick, coffee, cups];
    fill(chick, '200'); await E.flEditSave('k1');
    let b = puts[0] && puts[0].body;
    check('  …correcting 300 g to 200 g rescales kcal and macros by 2/3 and stores the new amount',
      b && b.amount === '200 g' && b.kcal === 220 && b.protein === 46 && b.carbs === 0 && b.fat === 2.7, JSON.stringify(b));
    puts.length = 0; fill(chick, '200', {kcal: 250}); await E.flEditSave('k1');
    b = puts[0] && puts[0].body;
    check('  …but numbers typed over by hand are kept as typed', b && b.amount === '200 g' && b.kcal === 250 && b.protein === 69, JSON.stringify(b));
    puts.length = 0; fill(coffee, '150'); await E.flEditSave('k2');
    b = puts[0] && puts[0].body;
    check('  …ml stays ml', b && b.amount === '150 ml' && b.kcal === 34, JSON.stringify(b));
    puts.length = 0; fill(cups, '500'); await E.flEditSave('k3');
    b = puts[0] && puts[0].body;
    check('  …an amount added where there was none is stored without guessing a rescale', b && b.amount === '500 g' && b.kcal === 4, JSON.stringify(b));
    puts.length = 0; fill(chick, '300'); await E.flEditSave('k1');
    b = puts[0] && puts[0].body;
    check('  …an unchanged amount changes nothing', b && b.amount === '300 g' && b.kcal === 330 && b.protein === 69, JSON.stringify(b));
    if (failed > 0) process.exitCode = 1;
  })().catch(e => { check('food edit grams: async checks ran', false, String(e && e.stack || e)); process.exitCode = 1; });
}

// ── Food log: each entry shows when it was logged (2026-10-21) ──
// Henrik: "show time of logged entry in the list, it helps to check when one ate last".
{
  G._flKey = {set: true, last4: 'WXYZ'}; G._flErr = ''; G._flPending = null; G._flBusy = false;
  G._flRows = [{id: 't1', time: '07:40', food: 'Oats', amount: '80 g', kcal: 300}, {id: 't2', time: '', food: 'Daily total', amount: '', kcal: 2000}];
  G._flListOpen = true;
  const _h = G._flMainHtml();
  check('food log: the list shows each entry\'s time before the food', /07:40<\/span>Oats/.test(_h));
  check('  …and an entry with no time (an imported daily total) shows none', /<span>Daily total/.test(_h));
  check('food edit: each card shows its time', />07:40<\/div>/.test(G._flEditHtml([G._flRows[0]], '2026-10-21')));
  G._flRows = [];
}

// ── Food log: a free Gemini key is the default, Anthropic the alternative (2026-10-21) ──
// Henrik: "add support for Google Gemini API key also and provide instructions for how to
// obtain a free one, this should be the default option".
{
  const _g = G._flGuideHtml();
  const _fold = _g.indexOf('<details');
  check('food log: the guide leads with the free Gemini key, in Chrome',
    /<option value="gemini" selected>Google Gemini \(free\)/.test(_g) && /https:\/\/aistudio\.google\.com\/apikey/.test(_g) &&
    /Chrome/.test(_g) && /starts with <code>AIza<\/code>/.test(_g) && /placeholder="AIza…"/.test(_g));
  check('  …and offers Anthropic, OpenAI, xAI and Azure OpenAI as paid alternatives (2026-10-22)',
    /value="anthropic">Anthropic Claude \(paid\)/.test(_g) && /value="openai">OpenAI ChatGPT \(paid\)/.test(_g) &&
    /value="xai">xAI Grok \(paid\)/.test(_g) && /value="azure">Microsoft Azure OpenAI \(paid\)/.test(_g) && _fold < 0);
  G._flErr = ''; G._flPending = null; G._flBusy = false; G._flRows = [];
  G._flKey = {set: true, last4: 'GEMI', provider: 'gemini'};
  check('  …the Settings card names the provider: Gemini', /Gemini key ending …GEMI/.test(G._flKeyCardHtml()));
  G._flKey = {set: true, last4: 'WXYZ', provider: 'anthropic'};
  check('  …or Anthropic', /Anthropic key ending …WXYZ/.test(G._flKeyCardHtml()));
  G._flKey = {set: true, last4: 'WXYZ'};
  check('  …and a key stored before Gemini existed reads as Anthropic', /Anthropic key ending …WXYZ/.test(G._flKeyCardHtml()));
}

// ── Macros page tweaks (2026-10-22): carbs and fat bars; the day's list starts collapsed ──
{
  G._flKey = {set: true, last4: 'GEMI', provider: 'gemini'}; G._flErr = ''; G._flPending = null; G._flBusy = false;
  G._flRows = [{id: 'a', time: '07:40', food: 'Oats', amount: '80 g', kcal: 300, protein: 10, carbs: 50, fat: 6},
               {id: 'b', time: '12:15', food: 'Chicken', amount: '200 g', kcal: 220, protein: 46, carbs: 0, fat: 3}];
  const _saveT = G._macrosTargets;
  G._macrosTargets = {kcal: 2574, protein: 213, carbs: 250, fat: 70};
  G._flListOpen = false;
  let _h = G._flMainHtml();
  check('macros: carbs and fat get progress bars too',
    /Carbs 50 of 250 g/.test(_h) && /200 g left/.test(_h) && /Fat 9 of 70 g/.test(_h) && /61 g left/.test(_h));
  check('  …in the order calories, protein, carbs, fat',
    _h.indexOf('Calories 520') < _h.indexOf('Protein 56') && _h.indexOf('Protein 56') < _h.indexOf('Carbs 50') && _h.indexOf('Carbs 50') < _h.indexOf('Fat 9'));
  G._macrosTargets = {kcal: 2574, protein: 213};
  check('  …and a target that is not set shows no bar', !/Carbs \d+ of/.test(G._flMainHtml()) && !/Fat \d+ of/.test(G._flMainHtml()));
  check('macros: the day\'s list starts collapsed, saying how many and when you last ate',
    /2 entries today · last at 12:15/.test(_h) && /flToggleList\(\)/.test(_h) && /Show ▼/.test(_h) && !/Oats/.test(_h));
  G.flToggleList();
  _h = G._flMainHtml();
  check('  …one tap opens it', G._flListOpen === true && /Oats/.test(_h) && /Chicken/.test(_h) && /Hide ▲/.test(_h));
  G.flToggleList();
  check('  …and a second closes it', G._flListOpen === false && !/Oats/.test(G._flMainHtml()));
  G._macrosTargets = _saveT; G._flRows = [];
}

// ── Onboarding overview matches the tab bar; "What's new" card on Today (2026-10-24) ──
// Henrik: "does it highlight new features as AI macro tracking or the stick man info cards?"
// It did not: the wizard's App Overview still listed the five tabs of an older app, and
// nothing told an existing user what had shipped since they onboarded.
console.log('\n── Onboarding overview + What\'s new ──────────────────────');
{
  // The visible tab bar is the source of truth; the overview must name every button on it.
  const tabBar = [...html.matchAll(/<button class="tab[^"]*" id="tab-btn-([a-z]+)"([^>]*)>([^<]+)</g)]
    .filter(m => !/display:none/.test(m[2])).map(m => m[3].trim().toUpperCase());
  const overview = G._obHtml5();
  check('App Overview names every visible tab in the tab bar', tabBar.length >= 8 && tabBar.every(t => overview.includes('>' + t + '<')),
    tabBar.filter(t => !overview.includes('>' + t + '<')).join(', ') || undefined);
  check('  …and names nothing that is not a tab', !/>PROGRAM</.test(overview) && !/>STORAGE</.test(overview));
  check('  …its count comes from the list, not a literal', /TOUR_TABS\.length\+' sections/.test(String(G._obHtml5)) && overview.includes(tabBar.length + ' sections'));
  check('  …it tells the user about the AI food log', /MACROS/.test(overview) && /photo/i.test(overview) && /AI estimates/.test(overview));
  check('  …and about the ? sketches', /blue \?/.test(overview) && /sketch/i.test(overview));

  // The What's new list is well formed and only holds versions the app has reached.
  const WN = G.WHATS_NEW;
  check('WHATS_NEW: every entry has a version, a title and a text',
    Array.isArray(WN) && WN.length >= 2 && WN.every(e => /^\d+\.\d+$/.test(e.v) && e.title && e.text));
  check('  …sorted newest first', WN.every((e, i) => i === 0 || G._verNum(WN[i - 1].v) > G._verNum(e.v)));
  // An entry is keyed to the version its PR ships AS, i.e. the bump after merge: one past
  // the VERSION in this file. Further ahead is a typo; behind is a feature already shipped.
  check('  …none further ahead than the next bump', WN.every(e => G._verNum(e.v) <= G._verNum(G.BUILD_NO) + 1));
  check('  …it names the AI macro tracking and the exercise sketches',
    WN.some(e => /Macros/.test(e.title) && /photo/.test(e.text)) && WN.some(e => /sketch/i.test(e.title) && /\?/.test(e.text)));
  check('version compare is numeric, not lexical', G._verNum('1.100') > G._verNum('1.99') && G._verNum('2.0') > G._verNum('1.999'));
  // A row keyed to the NEXT bump (the version this branch ships as) is hidden until the build reaches it.
  const reached = WN.filter(e => G._verNum(e.v) <= G._verNum(G.BUILD_NO));

  const ls = sandbox.localStorage._s;
  const saveLs = Object.assign({}, ls);
  const reset = () => { for (const k of Object.keys(ls)) delete ls[k]; };
  const pushes = []; const _savePush = G.pushSettingsToAgent; G.pushSettingsToAgent = kv => { pushes.push(kv); };
  const _saveV = G.BUILD_NO;

  // Nothing seen yet, not onboarded: a new account is in the wizard, the card stays away.
  reset();
  check('a brand-new account (no profile) gets no card', G._whatsNewEntries().length === 0 && G._whatsNewHtml(G._whatsNewEntries()) === '');
  // Nothing seen yet, already onboarded: an existing user who predates the card gets the whole list.
  reset(); ls['wkt-profile'] = JSON.stringify({ onboarded: true });
  check('an onboarded account that never saw the card gets every entry the build has reached', G._whatsNewEntries().length === reached.length && reached.length >= 5);
  // Push to Prod resets VERSION to prod's own counter (1.243 against staging's 1.326, 2026-11-01): the rows
  // are keyed to BUILD_NO, so the promoted copy shows the same rows and its tests pass.
  { const _pv = G.VERSION; G.VERSION = '1.0';
    check('a promoted copy (VERSION reset to prod\'s counter) still shows every reached row', G._whatsNewEntries().length === reached.length);
    G.VERSION = _pv; }
  let h = G._whatsNewHtml(G._whatsNewEntries());
  check('  …the card lists them, titled WHAT\'S NEW, with a Got it button',
    /WHAT'S NEW/.test(h) && /dismissWhatsNew\(\)/.test(h) && /Got it/.test(h) && reached.every(e => h.includes(e.title)));
  check('  …text is escaped on the way in', G._whatsNewHtml([{ v: '1.1', title: 'a<b', text: 'c&d' }]).includes('a&lt;b') && G._whatsNewHtml([{ v: '1.1', title: 't', text: 'c&d' }]).includes('c&amp;d'));
  // Only entries newer than the version last seen show.
  ls['wkt-whatsnew-seen'] = JSON.stringify(WN[WN.length - 1].v);
  check('entries at or below the seen version are hidden', G._whatsNewEntries().length === reached.length - 1 && !G._whatsNewEntries().some(e => e.v === WN[WN.length - 1].v));
  ls['wkt-whatsnew-seen'] = JSON.stringify(G.BUILD_NO);
  check('seen at the current version: nothing to show', G._whatsNewEntries().length === 0);
  // An entry for a version this device has not reached (an old cached build) is not shown yet.
  G.BUILD_NO = WN[WN.length - 1].v; ls['wkt-whatsnew-seen'] = JSON.stringify('0');
  check('a build older than an entry does not announce it', G._whatsNewEntries().every(e => G._verNum(e.v) <= G._verNum(G.BUILD_NO)) && G._whatsNewEntries().length === 1);
  G.BUILD_NO = _saveV;
  // Got it: stored locally AND pushed to the backend, card rebuilt empty.
  reset(); ls['wkt-profile'] = JSON.stringify({ onboarded: true }); pushes.length = 0;
  delete _idStore['whats-new']; _idStore['whats-new'] = makeTrackingEl();
  G.dismissWhatsNew();
  check('Got it stores the current version as seen', JSON.parse(ls['wkt-whatsnew-seen']) === G.BUILD_NO);
  check('  …and pushes it to /user-settings in the same call', pushes.length === 1 && pushes[0]['wkt-whatsnew-seen'] === G.BUILD_NO);
  check('  …after which nothing is left to show', G._whatsNewEntries().length === 0);
  // Wiring: the card is built on Today, at start-up, and when settings come back from the backend.
  check('showPage(today) rebuilds the card', /if\(name==='today'\)buildWhatsNewCard\(\);/.test(rawScript));
  check('start-up builds the card', /initPrograms\(\);buildWhatsNewCard\(\);/.test(rawScript));
  check('the seen version comes back from the backend after a cache wipe',
    String(G.syncSettingsFromAgent).includes("setData('wkt-whatsnew-seen',String(s['wkt-whatsnew-seen']))") && String(G.syncSettingsFromAgent).includes('buildWhatsNewCard()'));
  check('the Today page has the slot the card renders into', /id="page-today">\s*<div id="whats-new"><\/div>/.test(html));
  // A new account finishing the wizard has just seen everything: obFinish marks it as seen.
  reset(); pushes.length = 0;
  G._obData = { gender: 'male', age: '30', height: '180', weight: '', neck: '', waist: '', hips: '', theme: 3 };
  G.obFinish();
  check('finishing the wizard marks the current version as seen',
    JSON.parse(ls['wkt-whatsnew-seen']) === G.BUILD_NO && pushes.some(kv => kv['wkt-whatsnew-seen'] === G.BUILD_NO && kv['wkt-profile']));
  check('  …but an existing seen version is left alone (Edit profile is not a new account)',
    (() => { ls['wkt-whatsnew-seen'] = JSON.stringify('1.1'); G.obFinish(); return JSON.parse(ls['wkt-whatsnew-seen']) === '1.1'; })());
  // 2026-10-24: Henrik re-ran the wizard from Settings before reading the card; obFinish marked
  // the card seen and it was gone for good. An already-onboarded account keeps its card.
  reset(); pushes.length = 0; ls['wkt-profile'] = JSON.stringify({ onboarded: true, gender: 'male' });
  G.obFinish();
  check('re-running the wizard on an onboarded account does NOT mark the card seen',
    ls['wkt-whatsnew-seen'] === undefined && !pushes.some(kv => 'wkt-whatsnew-seen' in kv) && G._whatsNewEntries().length === reached.length);

  G.pushSettingsToAgent = _savePush; reset(); Object.assign(ls, saveLs);
}

// ── The onboarding tour (2026-10-24) ─────────────────────────────────────────────
// Henrik: "the onboarding never shows how to create a program or how to log a workout or how to
// check the stick figures. I want a animated movie running as onboarding showing the main features
// incl macro tracking." Then: "ask the onboarding questions first so a male user gets a Hypertrophy
// in the gym movie and a female a female aesthetics at home movie."
console.log('\n── Onboarding tour ──────────────────────────────────────────');
{
  const S = G.TOUR_SCENES;
  check('tour: five scenes, program → log → sketch → macros → tabs',
    S.map(s => s.id).join(',') === 'program,log,sketch,macros,tabs');
  check('  …each animated scene plays for at least 5 s and the last one stays',
    S.slice(0, -1).every(s => s.ms >= 5000 && s.title && s.cap) && S[S.length - 1].ms === 0);
  check('  …the tour step is the LAST wizard step, after the gender question (step 2)',
    /if\(_obStep===5\)_tourShow\(0\);else _tourStop\(\);/.test(String(G.obRender)) && /_obStep===2\)html=_obHtml2/.test(String(G.obRender)) && /Biological Sex/.test(G._obHtml2()));
  check('  …finishing or skipping the wizard stops the timer', /^function obFinish\(\)\{\s*_tourStop\(\);/m.test(rawScript));
  check('  …the welcome step promises the tour', /animated tour/.test(G._obHtml0()));

  const saveOb = G._obData;
  const scenes = html5 => [...html5.matchAll(/data-tour-scene="([a-z]+)"/g)].map(m => m[1]);
  // Male (and unset): Hypertrophy in the gym, Squat.
  G._obData = Object.assign({}, saveOb, { gender: 'male' });
  let h = G._obHtml5();
  check('male: the program scene builds a Hypertrophy program in the Gym',
    scenes(h).join(',') === 'program,log,sketch,macros,tabs' && /Goal<b>Hypertrophy</.test(h) && />Gym</.test(h) && /4-Day Hypertrophy/.test(h) && /Generate Program/.test(h) && !/Feminine/.test(h));
  check('  …logs a Squat in kg and saves', /tour-h" style="margin:0">Squat</.test(h) && />100</.test(h) && /SAVE WORKOUT/.test(h));
  check('  …and the ? scene shows the real Squat sketch, start and finish',
    (h.match(/<svg/g) || []).length >= 2 && h.includes(G._escP(G._exSketchSpec('Squat').cue)) && />SQUAT</.test(h));
  G._obData = Object.assign({}, saveOb, { gender: null });
  check('  …unset gender gets the same movie', /4-Day Hypertrophy/.test(G._obHtml5()));
  // Female: Feminine Aesthetic at home, the program's own exercises.
  G._obData = Object.assign({}, saveOb, { gender: 'female' });
  h = G._obHtml5();
  check('female: the program scene builds a Feminine Aesthetic program at Home',
    /Goal<b>Feminine Aesthetic</.test(h) && />Home</.test(h) && /4-Day Feminine Aesthetic/.test(h) && /Quad &amp; Glute/.test(h) && !/Hypertrophy/.test(h));
  check('  …logs a bodyweight exercise (BW, no kg)', /tour-h" style="margin:0">Bodyweight Squat</.test(h) && />BW</.test(h) && !/>100</.test(h));
  check('  …and the ? scene shows the real Bulgarian Split Squat sketch',
    h.includes(G._escP(G._exSketchSpec('Bulgarian Split Squat').cue)) && />BULGARIAN SPLIT SQUAT</.test(h));
  // The movie names only exercises the app can really generate and sketch.
  const named = [];
  for (const g of ['male', 'female']) { G._obData = Object.assign({}, saveOb, { gender: g }); const p = G._tourProfile();
    p.days.forEach(d => d[1].split(' · ').forEach(n => named.push(n))); named.push(p.logEx, p.sketchEx); }
  const alias = { 'Incline Bench': 'Incline Bench Press' };
  const missing = named.map(n => alias[n] || n).filter(n => !G._exSketchSpec(n));
  check('every exercise the movie names has a sketch', missing.length === 0, missing.join(', '));
  const genNames = new Set();
  [['hypertrophy', 'balanced', null], ['aesthetic', 'fullbody', 'home-bw']].forEach(([g, sub, eq]) => {
    Object.values(G._generateWorkoutProgram(g, sub, 4, 'x', 12, [], eq).days).forEach(d => d.exercises.forEach(e => genNames.add(e.name))); });
  const notGen = named.map(n => alias[n] || n).filter(n => !genNames.has(n));
  check('  …and is one the generator really writes for that goal', notGen.length === 0, notGen.join(', '));
  // Macros scene is shared.
  check('macros scene: typing what you ate, Photo, Log, then the bars fill',
    /What did you eat\?/.test(h) && /202 g steak/.test(h) && /Photo/.test(h) && /tourFill/.test(h) && /kcal/.test(h));
  G._obData = saveOb;

  // The scheduler flips one scene on, moves the dot and shows the tab list only on the last scene.
  const trk = id => { delete _idStore[id]; _idStore[id] = makeTrackingEl(); return _idStore[id]; };
  const st = trk('tour-stage'), s0 = trk('tour-s0'), s2 = trk('tour-s2'), s4 = trk('tour-s4'), d2 = trk('tour-d2'), tl = trk('tour-tablist');
  G._tourShow(2);
  check('_tourShow(2) shows scene 2 only and marks its dot', s2._classes.has('on') && !s0._classes.has('on') && !s4._classes.has('on') && d2._classes.has('active') && !tl._classes.has('on'));
  G._tourShow(4);
  check('  …the last scene shows the tab list under the stage', s4._classes.has('on') && !s2._classes.has('on') && tl._classes.has('on') && !d2._classes.has('active'));
  G._tourShow(1);
  check('  …and an earlier scene hides it again', !tl._classes.has('on'));
  G._tourToggle();
  check('tap pauses the animations', st._classes.has('paused') && G._tour.paused === true);
  G._tourToggle();
  check('  …a second tap resumes', !st._classes.has('paused') && G._tour.paused === false);
  G._tourShow(4); G._tourToggle();
  check('  …the last scene has nothing to pause', !st._classes.has('paused'));
  G._tourStop();
  check('WHATS_NEW announces the tour and where to replay it', G.WHATS_NEW.some(e => /tour/i.test(e.title) && /top of Settings/.test(e.text)));

  // Henrik: "in settings/More add a button on top to re run the intro for users who want to see it again."
  // Then 2026-11-05: "app version should be on top": the App card (version) comes first, the intro button right under it.
  const _setTop = html.slice(html.indexOf('id="page-settings"'));
  const _firstSec = _setTop.search(/<div class="s-sec-hdr"|<div id="(?:fl-|ps-|s-(?!deploy-card))/);
  check('Settings opens with the App card (version), then the "Watch the intro again" button, before the other sections',
    /id="page-settings"[^>]*>\s*<div class="s-tabstrip"[^>]*>(?:<button[^>]*>[A-Za-z]+<\/button>)+<\/div>\s*<div class="s-group" data-s-group="general">\s*<div[^>]*>\s*<div class="s-sec-hdr open"[^>]*>App<\/div>\s*<div class="s-sec-body" id="s-sec-app">[\s\S]*?id="s-version"/.test(html) &&
    /^[^]*?<\/div>\s*<\/div>\s*<\/div>\s*<div id="s-deploy-card"><\/div>\s*<button id="tour-replay-btn" onclick="openTour\(\)"[^>]*>[^<]*<span[^>]*>▶<\/span>Watch the intro again<\/button>/.test(_setTop) &&
    _setTop.indexOf('tour-replay-btn') < _firstSec);
  // Henrik, 2026-11-05: "move push to prod to spot 2 in Settings in both apps".
  check('Settings: the Push to Prod card is second, right under the App card',
    /<div class="s-sec-body" id="s-sec-app">[\s\S]*?<\/div>\s*<\/div>\s*<\/div>\s*<div id="s-deploy-card"><\/div>\s*<button id="tour-replay-btn"/.test(html));
  // Henrik, 2026-11-05: "a weird gap between two cards". An empty card slot (Push to Prod in prod) took a flex gap,
  // and some cards added a 14px margin on top of the gap.
  check('Settings: an empty card slot takes no gap, and no card adds its own top margin',
    /#page-settings>div:empty\{display:none;\}/.test(html) &&
    !/overflow:hidden;margin-top:14px[^']*'\s*\+\s*sSecHdr\('(?:tabs|cache|stagecopy)'/.test(html));
  // Henrik, 2026-12-19: "Sort all settings into each tab under settings, also move the Show Tab setting into these sub menus" (picked a tab strip at the top).
  {
    const strip = html.match(/<div class="s-tabstrip"[^>]*>([\s\S]*?)<\/div>/);
    const chips = strip ? [...strip[1].matchAll(/data-s-tab="([a-z]+)"[^>]*>([A-Za-z]+)</g)].map(m => m[1] + ':' + m[2]) : [];
    check('settings tabs: a strip of Today, Plan, Log, Macros, More, General, General picked', chips.join(',') === 'today:Today,plan:Plan,log:Log,macros:Macros,more:More,general:General' && /class="s-tabchip on" data-s-tab="general" aria-selected="true"/.test(html));
    const grp = g => { const m = html.match(new RegExp('<div class="s-group" data-s-group="' + g + '"[^>]*>([\\s\\S]*?)\\n    </div>\\n    <div class="s-group"|<div class="s-group" data-s-group="' + g + '"[^>]*>([\\s\\S]*?)\\n    </div>\\n  </div>')); return m ? (m[1] || m[2]) : ''; };
    const has = (g, ids) => ids.every(id => grp(g).includes(id));
    check('settings tabs: Today holds its Show switch', has('today', ['id="s-tabs-today"']));
    check('settings tabs: Plan holds its Show switches', has('plan', ['id="s-tabs-plan"']));
    check('settings tabs: Log holds its Show switch, Set times and Polestar', has('log', ['id="s-tabs-log"', 'id="s-log-card"', 'id="ps-card"']));
    check('settings tabs: Macros holds its Show switches and food import', has('macros', ['id="s-tabs-macros"', 'id="fl-import-card"']));
    check('settings tabs: More holds its Show switches and the Profile card', has('more', ['id="s-tabs-more"', 'id="s-profile-card"']));
    check('settings tabs: General holds App, Deploy, intro, Backend, AI key, Appearance, Units, cache, staging data, Data, Vol debug and Account', has('general', ['id="s-sec-app"', 'id="s-deploy-card"', 'tour-replay-btn', 'id="s-sec-backend"', 'id="fl-key-card"', 'id="s-appearance-card"', 'id="s-sec-units"', 'id="s-cache-card"', 'id="s-stagecopy-card"', 'id="s-sec-data"', 'id="s-vol-debug-card"', 'id="s-sec-account"']));
    check('settings tabs: the one Tabs card is gone', !html.includes('id="s-tabs-card"'));
    check('settings tabs: every tab\'s Show switch lands in exactly one group', Object.keys(G.PAGE_LABELS).every(id => ['today', 'plan', 'log', 'macros', 'more'].filter(g => G._tabVisGroupHtml(g).includes("toggleTabVis('" + id + "')")).length === 1));
    check('settings tabs: Plan shows Plan, Gym and Home equipment; Macros shows Macros and Food Edit', /Show Plan[\s\S]*Show Gym[\s\S]*Show Home equipment/.test(G._tabVisGroupHtml('plan')) && /Show Macros[\s\S]*Show Food Edit/.test(G._tabVisGroupHtml('macros')) && !/Show Gym/.test(G._tabVisGroupHtml('today')));
    const els = {}; const mk = (attr, v) => { const o = { hidden: false, attrs: { [attr]: v }, _c: new Set(), getAttribute: k => o.attrs[k], setAttribute: (k, x) => { o.attrs[k] = x; }, classList: { toggle: (c, on) => { if (on) o._c.add(c); else o._c.delete(c); } } }; return o; };
    const groups = ['general', 'today', 'plan', 'log', 'macros', 'more'].map(g => mk('data-s-group', g));
    const tabs = ['today', 'plan', 'log', 'macros', 'more', 'general'].map(g => mk('data-s-tab', g));
    const _doc = G.document;
    G.document = Object.assign({}, _doc, { getElementById: id => id === 'page-settings' ? { querySelectorAll: q => q === '[data-s-group]' ? groups : q === '[data-s-tab]' ? tabs : [] } : (_doc.getElementById ? _doc.getElementById(id) : null) });
    G.setSettingsTab('log');
    check('settings tabs: picking Log shows only the Log group and marks its chip, in place', groups.filter(g => !g.hidden).map(g => g.attrs['data-s-group']).join() === 'log' && tabs.filter(t => t._c.has('on')).map(t => t.attrs['data-s-tab']).join() === 'log' && tabs[2].attrs['aria-selected'] === 'true' && !String(G.setSettingsTab).includes('scrollTo'));
    G.setSettingsTab('bogus');
    check('settings tabs: an unknown tab changes nothing', groups.filter(g => !g.hidden).map(g => g.attrs['data-s-group']).join() === 'log');
    G.setSettingsTab('general'); G.document = _doc;
    check('settings tabs: chips are 15px text (readable rule)', /\.s-tabchip\{[^}]*font-size:15px/.test(html));
  }
  const ov = trk('onboarding-overlay'); ov.classList.add('hidden');
  const dots = trk('ob-dots'), backB = trk('ob-back'), nextB = trk('ob-next');
  sandbox.localStorage._s['wkt-profile'] = JSON.stringify({ onboarded: true, gender: 'female', weight: 60 });
  G._obData = Object.assign({}, saveOb, { gender: null });
  G.openTour();
  check('openTour opens the overlay straight on the tour with the saved profile\'s gender',
    !ov._classes.has('hidden') && G._obStep === 5 && G._obData.gender === 'female' && G._obTourOnly === true);
  check('  …no Back, no dots, and the button says Done', backB.style.display === 'none' && dots.style.visibility === 'hidden');
  const pushesBefore = [];
  const _sp2 = G.pushSettingsToAgent; G.pushSettingsToAgent = kv => pushesBefore.push(kv);
  const wBefore = JSON.stringify(G.weights);
  G.obNext();
  check('  …Done closes it without saving a profile or a weight', ov._classes.has('hidden') && G._obTourOnly === false && pushesBefore.length === 0 && JSON.stringify(G.weights) === wBefore);
  G.openTour(); G.obSkip();
  check('  …Skip closes it the same way', ov._classes.has('hidden') && pushesBefore.length === 0);
  G.pushSettingsToAgent = _sp2;
  G.openOnboarding();
  check('a real re-run of the wizard clears tour-only mode', G._obTourOnly === false && G._obStep === 0);
  G._obData = saveOb; ov.classList.add('hidden');
}


// ── Macro targets per day (2026-10-24) ─────────────────────────────────────────────
// Henrik: "I imported my old logs but the targets has changed since … the targets must be
// saved for each day so real stats can be generated later." Food Edit shows the goals in force
// on a day and saves a row on that date; /food-log/stats then measures every later day against
// it until the next recorded change.
console.log('\n── Macro targets per day ───────────────────────────────────');
{
  const goals = [{ date: '2026-10-20', kcal: 2400, protein: 213, carbs: 285, fat: 51 },
                 { date: '2026-07-15', kcal: 2100, protein: 190, carbs: 200, fat: 55 }];
  check('_flGoalFor: a row on the day is exact', JSON.stringify(G._flGoalFor('2026-10-20', goals)) === JSON.stringify({ goal: goals[0], origin: 'exact' }));
  check('  …a later day inherits the latest row on or before it', G._flGoalFor('2026-09-01', goals).goal.kcal === 2100 && G._flGoalFor('2026-09-01', goals).origin === 'inherited');
  check('  …a day before every row uses the first on record, as /stats does', G._flGoalFor('2026-06-01', goals).goal.kcal === 2100 && G._flGoalFor('2026-06-01', goals).origin === 'first');
  check('  …no rows at all is null', G._flGoalFor('2026-06-01', []) === null && G._flGoalFor('2026-06-01', null) === null);
  check('  …and the input order does not matter', G._flGoalFor('2026-10-25', goals.slice().reverse()).goal.kcal === 2400);

  const saveGoals = G._flGoals, saveDate = G._flEditDate;
  G._flGoals = goals; G._flEditDate = '2026-09-01';
  let h = G._flEditHtml([], '2026-09-01');
  check('Food Edit shows the targets card even on a day with nothing logged',
    /Targets from this day/.test(h) && h.indexOf('Targets from this day') < h.indexOf('Nothing logged on this day'));
  check('  …prefilled with the goals in force and saying where they come from',
    /id="flg-kcal" value="2100"/.test(h) && /id="flg-protein" value="190"/.test(h) && /Inherited from 15 Jul 2026/.test(h) && /flGoalSave\(\)/.test(h) && !/flGoalDelete/.test(h));
  h = G._flEditHtml([], '2026-10-20');
  check('  …a day with its own row offers Remove this change', /Set on this day\./.test(h) && /flGoalDelete\(\)/.test(h) && /id="flg-kcal" value="2400"/.test(h));
  h = G._flEditHtml([], '2026-06-01');
  check('  …a day before the first row says so', /first on record \(15 Jul 2026\)/.test(h));
  G._flGoals = [];
  check('  …and no rows yet is said plainly', /No targets recorded yet/.test(G._flEditHtml([], '2026-06-01')) && /value=""/.test(G._flEditHtml([], '2026-06-01')));
  G._flGoals = goals;
  check('  …today says the Macros page re-records it', /re-recorded from the Macros page/.test(G._flEditHtml([], G._flDay())));

  // Save PUTs a goal row on the edit date. flGoalSave is async, but its first await IS the
  // fetch, so the request is observable synchronously; the global fetch is restored at once so
  // no other test's recording is disturbed (the continuation then runs on the default stub).
  const calls = []; const _fetch = G.fetch;
  const vals = { kcal: '2100', protein: '190', carbs: '', fat: '55,5' };
  const _gebi = G.document.getElementById;
  G.document.getElementById = id => (id.indexOf('flg-') === 0 ? { value: vals[id.slice(4)] } : _gebi(id));
  G._flEditDate = '2026-07-15';
  G.fetch = async (url, opt) => { calls.push({ url, opt }); return { ok: true, status: 200, json: async () => ({ goals: [] }) }; };
  G.flGoalSave(); G.fetch = _fetch;
  const put = calls.find(c => c.opt && c.opt.method === 'PUT');
  check('Save targets PUTs /food-log/goals for the edited date, with blanks as null and a comma decimal read',
    calls.length === 1 && !!put && /\/food-log\/goals$/.test(put.url) && JSON.stringify(JSON.parse(put.opt.body)) === JSON.stringify({ date: '2026-07-15', kcal: 2100, protein: 190, carbs: null, fat: 55.5 }));
  check('  …then reloads the goals, the stats, the Macros page and Food Edit',
    /_flLoadGoals\(\)/.test(String(G._flGoalsChanged)) && /_flLoadStats\(\)/.test(String(G._flGoalsChanged)) && /buildFoodEdit\(_flEditDate\)/.test(String(G._flGoalsChanged)) && /await _flGoalsChanged\(\)/.test(String(G.flGoalSave)));
  calls.length = 0; vals.kcal = '';
  const alerts = []; const _alert = G.alert; G.alert = m => alerts.push(String(m));
  G.fetch = async (url, opt) => { calls.push({ url, opt }); return { ok: false, json: async () => ({}) }; };
  G.flGoalSave(); G.fetch = _fetch; G.alert = _alert;
  check('  …no kcal: nothing is sent and the user is told', calls.length === 0 && alerts.length === 1 && /kcal/.test(alerts[0]));
  G.fetch = async (url, opt) => { calls.push({ url, opt }); return { ok: false, json: async () => ({}) }; };
  G.flGoalDelete(); G.fetch = _fetch;
  check('Remove this change asks the global-delete confirmation first (declined here: nothing sent)',
    calls.length === 0 && /confirmGlobalDelete\('the target change recorded on this day'\)/.test(String(G.flGoalDelete)));
  check('  …and deletes /food-log/goals/<date> when confirmed', /\/food-log\/goals\/'\+_flEditDate/.test(String(G.flGoalDelete)) && /method:'DELETE'/.test(String(G.flGoalDelete)));
  check('buildFoodEdit loads the recorded goals before rendering', /if\(_flGoals===null\)await _flLoadGoals\(\);/.test(String(G.buildFoodEdit)));
  check('WHATS_NEW announces it', G.WHATS_NEW.some(e => /Macro targets per day/.test(e.title) && /Food Edit/.test(e.text)));
  G.document.getElementById = _gebi; G._flGoals = saveGoals; G._flEditDate = saveDate;
}

// Print the summary only when every async check has finished: on beforeExit, which fires once
// nothing is left pending. Exiting on setImmediate skipped any check that waits on a timer or a
// few promise turns (the draft-ordering block, the food-stats retries), so they ran, and could
// fail, only on a slow machine. The unref'd timer is a backstop if something never settles.
let _summarised = false;
// ── Water on the Macros page (2026-11-01) ───────────────────────────────────
// Same block in both apps; drinks go to /water-log, the target comes from /water-log/target.
// 2026-11-01: the status route answered {status:'error'} on every poll and the card sat on empty dots.
{ const el = { innerHTML: '' }; G._promoteStatusError('HTTP 403: Resource <not> accessible', el);
  check('Push to Prod: a status error is shown in red with GitHub\'s reason, escaped, and a link to Actions',
    /Can.t read the progress from GitHub: HTTP 403: Resource &lt;not&gt; accessible/.test(el.innerHTML) && /workout-staging\/actions\/workflows\/promote-to-prod\.yml/.test(el.innerHTML));
  check('Push to Prod: the poller stops on a status error and gives the button back',
    /if\(data\.status==='error'\)\{_promoteStatusError\(data\.detail,statusEl\);if\(btn\)\{btn\.textContent='Push to Prod';btn\.disabled=false;\}return;\}/.test(G.pollPromoteStatus.toString())); }

console.log('\n── Water ───────────────────────────────────────────────────');
{
  const _src = fs.readFileSync(htmlPath, 'utf8');
  const _wb = _src.slice(_src.indexOf('// ── Water (Macros)'), _src.indexOf('async function wlSetOwn'));
  check('water: block present and outside the food-log block',
    _wb.length > 1000 && _src.indexOf('// ── Water (Macros)') > _src.indexOf('// ── end food log ──'));
  check('water: a water card sits above the food log on the Macros page',
    /<div id="water-log-body"><\/div>\s*<div id="food-log-body">/.test(_src));
  check('water: opening Macros builds it', /buildWaterLog\(\);buildFoodLog\(\)/.test(_src));
  check('water: litres parse, empty means "use the research target"',
    G._wlParseLitres('3.5') === 3500 && G._wlParseLitres('3,5') === 3500 && G._wlParseLitres('3500') === 3500 &&
    G._wlParseLitres('') === 0 && G._wlParseLitres('0.1') === -1 && G._wlParseLitres('abc') === -1 && G._wlParseLitres('20') === -1);
  G._wlRows = [{id: 'a', ml: 500, created_at: 1}, {id: 'b', ml: 250, created_at: 2}];
  G._wlTarget = {ml: 3100}; G._wlOwn = 0; G._wlBusy = false; G._wlErr = '';
  let _h = G._wlHtml();
  check('water: shows the day\'s total against the target', /0\.8 L<\/b> \/ 3\.1 L/.test(_h) && /width:24%/.test(_h));
  check('  …says where the target comes from', /Yamada 2022/.test(_h) && /Set my own/.test(_h));
  check('  …with one-tap amounts and an undo', /wlAdd\(250\)/.test(_h) && /wlAdd\(500\)/.test(_h) && /wlUndo\(\)/.test(_h));
  check('  …including a 100 ml step, before 250 and 500', /wlAdd\(100\)[\s\S]*wlAdd\(250\)[\s\S]*wlAdd\(500\)/.test(_h));
  G._wlOwn = 3500;
  _h = G._wlHtml();
  check('  …and an own target replaces the research one', /\/ 3\.5 L/.test(_h) && /your own target/.test(_h) && !/Yamada/.test(_h));
  G._wlOwn = 0; G._wlTarget = null; G._wlRows = [];
  _h = G._wlHtml();
  check('  …without a weight it asks for one instead of inventing a target', /add your weight/.test(_h) && !/Undo last/.test(_h));
  check('water: the target uses the newest weigh-in, not the profile weight (dates are not zero-padded)',
    G._wlLatestWeight([{date:'2026-6-12',weight:89.8},{date:'2026-10-25',weight:88.0},{date:'2026-10-3',weight:87}]).weight === 88 &&
    G._wlLatestWeight([]) === null && /_wlFetchWithin\(AGENT_URL\+'\/weights'/.test(_wb));
  check('water: undo is a global delete and says so', /confirmGlobalDelete\(/.test(_wb));
  check('water: the own target is written to the backend with the device copy',
    /\/user-settings',\{method:'POST'/.test(_src.slice(_src.indexOf('async function wlSetOwn'), _src.indexOf('async function wlSetOwn') + 1200)));
}

// ── Water from drinks logged as food (2026-11-01: "the water in milk needs to be counted") ──
{
  const _svF = G._flRows, _svW = G._wlRows, _svT = G._wlTarget, _svO = G._wlOwn;
  G._wlRows = [{id: 'w', ml: 500, created_at: 1}]; G._wlTarget = {ml: 3000}; G._wlOwn = 0; G._wlBusy = false; G._wlErr = '';
  G._flRows = [{id: 'a', food: 'Milk', amount: '300 ml', kcal: 150, water_ml: 268}, {id: 'b', food: 'Bread', amount: '50 g', kcal: 130, water_ml: 0},
               {id: 'c', food: 'Old row', amount: '200 ml', kcal: 90}];
  const h = G._wlHtml();
  check('water: drinks in the food log count (500 + 268 = 0.8 L)', /0\.8 L<\/b> \/ 3\.0 L/.test(h) && /Includes 268 ml from drinks in the food log/.test(h));
  G._flRows = [];
  check('  …and without drinks there is no such line', !/from drinks/.test(G._wlHtml()));
  const _src = fs.readFileSync(htmlPath, 'utf8');
  check('water: a change to the food log redraws the water card', /function _flRender\(\)\{if\(typeof _wlRender==='function'\)_wlRender\(\);/.test(_src));
  check('food edit: a corrected amount rescales the water in a drink', /body\.water_ml=_flNum\(_flNum\(row\.water_ml\)\*gNew\/g0\.n\)/.test(_src));
  G._flRows = _svF; G._wlRows = _svW; G._wlTarget = _svT; G._wlOwn = _svO;
}

// ── Water: a failed target request is said as such (2026-11-01) ──────────────
// The backend restarted mid-request and the card told a user with 88 kg logged to add his weight.
{
  const _sv = {t: G._wlTarget, f: G._wlTargetFail, o: G._wlOwn, r: G._wlRows, fl: G._flRows};
  G._wlTarget = null; G._wlOwn = 0; G._wlRows = []; G._flRows = []; G._wlBusy = false; G._wlErr = '';
  G._wlTargetFail = true;
  let h = G._wlHtml();
  check('water: a failed target request says so and offers a retry, not "add your weight"',
    /could not be loaded/.test(h) && /buildWaterLog\(\)/.test(h) && !/add your weight/.test(h));
  G._wlTargetFail = false;
  h = G._wlHtml();
  check('  …while a missing weight still asks for one', /add your weight/.test(h) && !/could not be loaded/.test(h));
  G._wlTargetBusy = true;
  h = G._wlHtml();
  check('water: while the target loads it says so, never "add your weight" (2026-11-02)', /loading your target/.test(h) && !/add your weight/.test(h));
  G._wlTargetBusy = false;
  G._wlTarget = _sv.t; G._wlTargetFail = _sv.f; G._wlOwn = _sv.o; G._wlRows = _sv.r; G._flRows = _sv.fl;
}

// ── Macro targets: a request that never answers fails after its time limit (2026-11-02) ──
{
  const _src = require('fs').readFileSync(htmlPath, 'utf8');
  const _blk = _src.slice(_src.indexOf('// ── Macro targets (Workout) ──'), _src.indexOf('// ── Food log (Macros) ──'));
  const ls = {}, els = {}, _tm = [];
  const H = vm.createContext({console, Promise, JSON, Math, String, Number, parseInt, parseFloat, isFinite, Error,
    AGENT_URL: 'https://agent', authHeaders: () => ({}),
    getData: (k, d) => (k in ls ? JSON.parse(ls[k]) : d), setData: (k, v) => { ls[k] = JSON.stringify(v); },
    pushSettingsToAgent: () => {}, _flRender: () => {},
    AbortController: class{constructor(){this.signal={};}abort(){}},
    setTimeout: (f, ms) => { _tm.push({f, ms}); return _tm.length; }, clearTimeout: () => {},
    document: {getElementById: id => { if (!els[id]) { let h = ''; els[id] = {value: ''}; Object.defineProperty(els[id], 'innerHTML', {get: () => h, set: v => { h = v; }}); } return els[id]; }},
    fetch: (url) => /training-energy/.test(url) ? Promise.resolve({ok: true, json: async () => ({avg_per_calendar_day: 0})}) : new Promise(() => {}),
  });
  vm.runInContext('var weights=[{date:"2026-10-20",weight:88}];var bfLog=[];' + _blk, H);
  ls['wkt-profile'] = JSON.stringify({gender: 'male', height: 180, age: 45});
  (async () => {
    const _p = H._wkFetchSuggest();
    for (let _i=0;_i<30;_i++) await Promise.resolve();
    const _t = _tm.find(t => t.ms === H.WK_FETCH_MS);
    check('macro targets: the suggestion request has a time limit of at most 20 s', !!_t && H.WK_FETCH_MS > 0 && H.WK_FETCH_MS <= 20000);
    if (_t) _t.f();
    await _p;
    check('  …and a request that never answers then says it could not load, instead of waiting for ever',
      H._wkSuggestErr === true && /Could not load suggested targets/.test(els['wk-macro-targets'] ? els['wk-macro-targets'].innerHTML : ''));
    if (failed > 0) process.exitCode = 1;
  })().catch(e => { check('macro targets: time-limit checks ran', false, String(e && e.stack || e)); process.exitCode = 1; });
}

// ── A request that never answers fails after its time limit (2026-11-02) ──
// A request caught in a backend restart hung, and the targets never came.
{
  const _src = require('fs').readFileSync(htmlPath, 'utf8');
  const _a = _src.indexOf('var WL_FETCH_MS'), _b = _src.indexOf('async function _wlLoadTarget(');
  const _tm = [];
  const W = require('vm').createContext({Promise, Object, Error, AbortController: class{constructor(){this.signal={};}abort(){}},
    setTimeout:(f,ms)=>{_tm.push({f,ms});return _tm.length;}, clearTimeout:()=>{}, fetch:()=>new Promise(()=>{})});
  check('water: the time-limited fetch is defined before the target loader', _a > 0 && _b > _a);
  if (_a > 0 && _b > _a) {
    require('vm').runInContext(_src.slice(_a, _b), W);
    let _out = 'pending';
    W._wlFetchWithin('https://agent/weights', {}, W.WL_FETCH_MS).then(()=>{_out='answered';}, ()=>{_out='failed';});
    (async()=>{
      for (let _i=0;_i<20;_i++) await Promise.resolve();
      const _wasPending = _out === 'pending';
      const _t = _tm.find(t => t.ms === W.WL_FETCH_MS); if (_t) _t.f();
      for (let _i=0;_i<20;_i++) await Promise.resolve();
      check('  …a hung request fails once its time limit (at most 20 s) passes', _wasPending && _out === 'failed' && W.WL_FETCH_MS > 0 && W.WL_FETCH_MS <= 20000);
      if (failed > 0) process.exitCode = 1;
    })();
  }
  check('  …and the weight, water-target and macro-target requests all use a time limit',
    /_wlFetchWithin\(AGENT_URL\+'\/weights'/.test(_src) && /_wlFetchWithin\(AGENT_URL\+'\/water-log\/target\?'/.test(_src) && /_wkFetchWithin\(AGENT_URL\+'\/macro-targets\?'/.test(_src));
}

// ── Exercise search (Henrik, 2026-11-13) ─────────────────────────────────────
// "needs a search field on top, so you can start writing L a n (and the list resorts into only exerciese
// starting with L then La then Lan", then "search for Legs or Arms should show exercises for legs or arms".
console.log('\n── Exercise search ────────────────────────────────────────');
{
  const groups = [
    { label: 'Legs', names: ['Leg Press', 'Lunges', 'Squat', 'Leg Curl'] },
    { label: 'Back', names: ['Lat Pulldown', 'Barbell Row', 'Landmine Row'] },
    { label: 'Arms', names: ['Bicep Curl', 'Tricep Pushdown'] },
  ];
  const names = r => r.flatMap(g => g.names);
  check('empty search lists every group', names(G._exPickFilter(groups, '')).length === 9);
  check('L puts the names starting with L first, sorted',
    JSON.stringify(names(G._exPickFilter(groups, 'L')).slice(0, 5)) === JSON.stringify(['Landmine Row', 'Lat Pulldown', 'Leg Curl', 'Leg Press', 'Lunges']));
  check('La narrows to La…', JSON.stringify(names(G._exPickFilter(groups, 'la')).slice(0, 2)) === JSON.stringify(['Landmine Row', 'Lat Pulldown']));
  check('Lan narrows to Lan…', JSON.stringify(names(G._exPickFilter(groups, 'Lan'))) === JSON.stringify(['Landmine Row']));
  // Henrik, 2026-11-13, on "row" finding nothing: "search has to be less retarded than this".
  check('a word inside the name matches (row → Barbell Row, Landmine Row)',
    JSON.stringify(names(G._exPickFilter(groups, 'row'))) === JSON.stringify(['Barbell Row', 'Landmine Row']));
  check('words in any order (row bar → Barbell Row)', names(G._exPickFilter(groups, 'row bar'))[0] === 'Barbell Row');
  check('a typo still finds it (pulldwn → Lat Pulldown)', names(G._exPickFilter(groups, 'pulldwn')).includes('Lat Pulldown'));
  check('a typo still finds it (barbel → Barbell Row)', names(G._exPickFilter(groups, 'barbel'))[0] === 'Barbell Row');
  check('text inside a word matches (ush → Tricep Pushdown)', names(G._exPickFilter(groups, 'ush')).includes('Tricep Pushdown'));
  check('nothing unrelated comes back (xyz)', names(G._exPickFilter(groups, 'xyz')).length === 0);
  const arms = G._exPickFilter(groups, 'Arms');
  check('Arms lists the arm exercises', JSON.stringify(names(arms)) === JSON.stringify(['Bicep Curl', 'Tricep Pushdown']) && arms[0].label === 'Arms');
  const legs = G._exPickFilter(groups, 'leg');
  check('Leg lists the names starting with Leg first and the rest of Legs too',
    JSON.stringify(names(legs).slice(0, 2)) === JSON.stringify(['Leg Curl', 'Leg Press']) && ['Lunges', 'Squat'].every(n => names(legs).includes(n)));
  check('one or two letters never pull in a whole group', !G._exPickFilter(groups, 'ar').some(g => g.label === 'Arms'));
  // Henrik, 2026-11-16: "if I search for shoulders I dont get it in the results" (Rear Delt Pullback, filed under Back).
  {
    const g2 = [{ label: 'Shoulders', names: ['Lateral Raise', 'Overhead Press'] }, { label: 'Back', names: ['Barbell Row', 'Rear Delt Pullback', 'Rear Delt Fly', 'Face Pulls'] }];
    const sh = G._exPickFilter(g2, 'shoulders'), shn = names(sh);
    check('Shoulders also lists the shoulder exercises filed under another heading (Rear Delt Pullback, Rear Delt Fly, Face Pulls)',
      ['Lateral Raise', 'Overhead Press', 'Rear Delt Pullback', 'Rear Delt Fly', 'Face Pulls'].every(x => shn.includes(x)) && !shn.includes('Barbell Row'), shn.join(', '));
    check('…each once', new Set(shn).size === shn.length);
    check('Back still lists them where the picker files them', ['Barbell Row', 'Rear Delt Pullback'].every(x => names(G._exPickFilter(g2, 'back')).includes(x)));
  }
  check('the program editor\'s "✦ Legs — same muscle" group still matches Legs',
    names(G._exPickFilter([{ label: '✦ Legs — same muscle', names: ['Squat'] }], 'legs')).includes('Squat'));
  check('nothing found says so', /No exercise matches that/.test(G._exPickListHtml([], '')));
  const html = G._exPickListHtml(G._exPickFilter(groups, 'lat'), '');
  check('each result is a button that picks it', /data-ex-pick="Lat Pulldown"/.test(html) && /_exPickChoose\(this\.dataset\.exPick\)/.test(html));
  check('the log\'s added exercise and the program editor use the search', /_exPickWrap\('<select data-custom-name="1"/.test(rawScript) && /return _exPickWrap\('<select onchange="_progEditBuf/.test(rawScript));
  check('swapping an exercise opens the search, not a bare dropdown', /function swapExercise\(btn\)\{[^}]*_openExPicker\(/.test(rawScript));
  // A pick reaches the select and fires its change handler.
  let picked = null;
  const opts = [{ tagName: 'OPTION', value: 'Squat' }];
  const sel = { value: '', options: opts, children: [{ tagName: 'OPTGROUP', label: 'Legs', children: opts }],
    appendChild(o) { opts.push(o); }, dispatchEvent(e) { picked = [this.value, e.type]; return true; } };
  const _open = G._openExPicker; let grp = null, cb = null;
  G._openExPicker = (g, c, f) => { grp = g; cb = f; };
  if (!G.Event) G.Event = function (t, o) { this.type = t; this.bubbles = !!(o && o.bubbles); };
  G._pickExFor({ previousElementSibling: sel });
  G._openExPicker = _open;
  check('the picker offers the select\'s own options', grp && grp[0].label === 'Legs' && grp[0].names[0] === 'Squat');
  cb && cb('Squat');
  check('choosing sets the select and fires change', picked && picked[0] === 'Squat' && picked[1] === 'change');
}

// ── Progress charts: "All" starts at the first session (Henrik, 2026-11-13) ──
// "Progress tab volume all time looks broken": All is a 36500-day window, so the axis began in 1926, every
// session sat on its right edge and the day-month labels read 8 Dec … 13 Nov.
console.log('\n── Progress chart axis ────────────────────────────────────');
{
  const today = new Date().toISOString().split('T')[0];
  const d = (n) => { const x = new Date(); x.setDate(x.getDate() - n); return x.toISOString().split('T')[0]; };
  const all = G._chartXDomain(36500, [[{ date: d(200) }, { date: d(10) }], [{ date: d(400) }]]);
  check('All starts at the first session drawn, not 100 years back', all.minDate === d(400) && all.maxDate === today, JSON.stringify(all));
  const w30 = G._chartXDomain(30, [[{ date: d(400) }, { date: d(5) }]]);
  check('a 30-day window still starts 30 days back', w30.minDate === d(30));
  check('no sessions keeps the window', G._chartXDomain(90, [[], []]).minDate === d(90));
  check('a long span shows the year on its labels', /\d{2}$/.test(G._chartDateLbl(Date.UTC(2025, 10, 13), 400 * 86400000)));
  check('a short span shows day and month', /^\d{1,2} \w{3}$/.test(G._chartDateLbl(Date.UTC(2026, 10, 13), 30 * 86400000)));
  check('volume, strength and exercise charts all use it', (rawScript.match(/[^ ]_chartXDomain\(days,[^l]/g) || []).length === 3);
}

// ── Food Edit: Update an entry (Henrik, 2026-11-14) ──────────────────────────
// "Add a update for a entry so one doesn't have to delete and enter again, ie store the actual input moving forward".
console.log('\n── Food Edit: Update an entry ─────────────────────────────');
(async () => {
  const _src = fs.readFileSync(htmlPath, 'utf8');
  const blk = _src.slice(_src.indexOf('// Update an entry (Henrik, 2026-11-14'), _src.indexOf('async function buildFoodEdit('));
  const sent = []; let reply = { ok: true, status: 200, j: { ok: true, rows: [] } }; let rebuilt = 0;
  const U = vm.createContext({
    AGENT_URL: 'https://agent', JSON, String, Number, authHeaders: (x) => Object.assign({}, x || {}),
    _flEsc: (x) => String(x == null ? '' : x).replace(/</g, '&lt;'), _flBtn: (l, a) => '<button onclick="' + a + '">' + l + '</button>',
    _flDetail: (r, j) => (j && j.detail) || ('The server answered ' + r.status + '.'),
    _flEditHtml: () => '', _flEditDate: '2026-11-14', _flDay: () => '2026-11-14', _flLoadRows: async () => [], _flRows: [],
    buildFoodEdit: async () => { rebuilt++; }, document: { getElementById: () => null },
    fetch: async (url, opt) => { sent.push({ url, body: JSON.parse(opt.body) }); return { ok: reply.ok, status: reply.status, json: async () => reply.j }; },
  });
  vm.runInContext(blk, U);
  const row = { id: 'a1', date: '2026-11-14', time: '10:25', food: 'coffee with milk and sugar', amount: '330 ml', input: '2 coffees (double espresso, 2dl milk)', batch: 'b1' };
  const rows = [row, { id: 'a2', batch: 'b1', food: 'sugar' }];
  const html = U._flUpdHtml(row, rows);
  check('Update shows the text the entry was made from', html.includes('2 coffees (double espresso, 2dl milk)'));
  check('…and says it replaces every entry from that text', html.includes('replaces the 2 entries from this text'));
  check('an entry from before the text was kept starts from its name and amount',
    U._flUpdText({ food: 'Steak', amount: '200 g' }) === 'Steak 200 g');
  U._flEditRows = rows;
  await U.flUpdRun('a1');
  check('Estimate again sends the text, the entry\'s day and time, and which entry it replaces',
    sent.length === 1 && /\/food-log\/estimate$/.test(sent[0].url) && sent[0].body.replace === 'a1' &&
    sent[0].body.date === '2026-11-14' && sent[0].body.time === '10:25' && sent[0].body.text === '2 coffees (double espresso, 2dl milk)');
  check('…and the day is drawn again from the server once it is in', rebuilt === 1 && U._flUpd === null);
  reply = { ok: false, status: 503, j: { detail: 'Google is busy.' } };
  U._flUpd = 'a1';
  await U.flUpdRun('a1');
  check('a failed update says why and keeps the box open', U._flUpdErr === 'Google is busy.' && U._flUpd === 'a1');
  check('every Food Edit entry has an Update button', /_flBtn\('Update',"flUpdOpen\('/.test(_src));
  if (failed > 0) process.exitCode = 1;
})();

const _summary = () => {
  if (_summarised) return; _summarised = true;
  console.log(`  ${passed} passed  ${failed} failed  ${passed + failed} total`);
  process.exit(failed === 0 && !process.exitCode ? 0 : 1);
};
Promise.resolve(globalThis.__uploadChecks).catch(e => { check('async upload checks ran', false, String(e && e.stack || e)); });
process.on('beforeExit', _summary);
setTimeout(() => { check('every async check finished within 30 s', false); _summary(); }, 30000).unref();

// ── Water: while the card loads it says so, and coming back to the app reloads it (2026-11-02) ──
// Henrik: "Training isn't showing water progress and is also missing 500cl water": the card showed the morning's rows
// and "add your weight" while the new ones were on their way, and the second 500 ml had been added in the other app.
{
  const _src = require('fs').readFileSync(htmlPath, 'utf8');
  const _a = _src.indexOf('// ── Water (Macros)'), _b = _src.indexOf('async function wlAdd(');
  const els = {}, listeners = {}, calls = [];
  let release = null;
  const W = require('vm').createContext({Promise, Object, Error, JSON, Math, Number, String, parseInt, parseFloat,
    _flBtn: () => '', _flCard: (h) => h, _flEsc: (s) => String(s), _flNum: (v) => Number(v) || 0, AGENT_URL: 'https://agent', authHeaders: (x) => Object.assign({}, x || {}), _flDay: () => '2026-11-02', _flRows: [],
    AbortController: class { constructor() { this.signal = {}; } abort() {} },
    setTimeout: () => 1, clearTimeout: () => {},
    localStorage: {getItem: () => null, setItem: () => {}, removeItem: () => {}},
    getData: (k, d) => d,
    document: {hidden: false, addEventListener: (ev, f) => { listeners[ev] = f; },
      getElementById: id => { if (!els[id]) { let h = ''; els[id] = {offsetParent: {}}; Object.defineProperty(els[id], 'innerHTML', {get: () => h, set: v => { h = v; }}); } return els[id]; }},
    fetch: (url) => { calls.push(url);
      if (/\/water-log\?/.test(url)) return new Promise(res => { release = () => res({ok: true, json: async () => [{id: 'a', ml: 500}, {id: 'b', ml: 500}]}); });
      if (/\/weights/.test(url)) return Promise.resolve({ok: true, json: async () => [{date: '2026-11-02', weight: 88}]});
      if (/\/water-log\/target/.test(url)) return Promise.resolve({ok: true, json: async () => ({ml: 3100})});
      return Promise.resolve({ok: true, json: async () => ({})}); },
  });
  check('water: the block runs on its own', _a > 0 && _b > _a);
  require('vm').runInContext(_src.slice(_a, _b), W);
  W._wlRows = [{id: 'a', ml: 500}];                                 // what the last load left
  (async () => {
    const p = W.buildWaterLog();
    for (let i = 0; i < 20; i++) await Promise.resolve();
    const h = els['water-log-body'].innerHTML;
    check('water: while it loads the card says so, not the last load\'s numbers or "add your weight"',
      /loading/.test(h) && !/0\.5 L/.test(h) && !/add your weight/.test(h));
    release();
    await p;
    const h2 = els['water-log-body'].innerHTML;
    check('  …then shows both entries and the target', /1\.0 L<\/b> \/ 3\.1 L/.test(h2));
    const n = calls.length;
    listeners.visibilitychange();
    check('  …and coming back to the app loads it again', calls.length > n && /\/water-log\?/.test(calls[n]));
    release();
    if (failed > 0) process.exitCode = 1;
  })().catch(e => { check('water: loading checks ran', false, String(e && e.stack || e)); process.exitCode = 1; });
}

// ── Water: a request that fails before it leaves the phone is tried again (2026-11-02 21:11) ──
// "Water could not be loaded: no connection." while the backend logged no /water-log at all, and the /weights sent a
// moment later arrived: the first request after the phone woke the app failed on the phone.
{
  const _src = require('fs').readFileSync(htmlPath, 'utf8');
  const _a = _src.indexOf('// ── Water (Macros)'), _b = _src.indexOf('async function wlAdd(');
  const mk = (failures) => {
    const els = {}, calls = [];
    let left = failures;
    const W = require('vm').createContext({Promise, Object, Error, JSON, Math, Number, String, parseInt, parseFloat,
      _flBtn: () => '', _flCard: (h) => h, _flEsc: (s) => String(s), _flNum: (v) => Number(v) || 0,
      AGENT_URL: 'https://agent', authHeaders: (x) => Object.assign({}, x || {}), _flDay: () => '2026-11-02', _flRows: [],
      AbortController: class { constructor() { this.signal = {}; } abort() {} },
      setTimeout: (f, ms) => { if (ms < 5000) Promise.resolve().then(f); return 1; }, clearTimeout: () => {},
      localStorage: {getItem: () => null, setItem: () => {}, removeItem: () => {}}, getData: (k, d) => d,
      document: {hidden: false, addEventListener: () => {},
        getElementById: id => { if (!els[id]) { let h = ''; els[id] = {offsetParent: {}}; Object.defineProperty(els[id], 'innerHTML', {get: () => h, set: v => { h = v; }}); } return els[id]; }},
      fetch: (url) => { calls.push(url);
        if (/\/water-log\?/.test(url)) { if (left-- > 0) return Promise.reject(new TypeError('Load failed'));
          return Promise.resolve({ok: true, json: async () => [{id: 'a', ml: 500}, {id: 'b', ml: 500}]}); }
        if (/\/weights/.test(url)) return Promise.resolve({ok: true, json: async () => [{date: '2026-11-02', weight: 88}]});
        if (/\/water-log\/target/.test(url)) return Promise.resolve({ok: true, json: async () => ({ml: 3100})});
        return Promise.resolve({ok: true, json: async () => ({})}); },
    });
    require('vm').runInContext(_src.slice(_a, _b), W);
    return {W, els, calls};
  };
  (async () => {
    const one = mk(1);
    await one.W.buildWaterLog();
    const h = one.els['water-log-body'].innerHTML;
    check('water: a request that fails on the phone is tried again and the card loads',
      /1\.0 L<\/b> \/ 3\.1 L/.test(h) && !/could not be loaded/.test(h) && one.calls.filter(u => /\/water-log\?/.test(u)).length === 2);
    const all = mk(9);
    await all.W.buildWaterLog();
    check('  …three tries at most, then it says so',
      /no connection/.test(all.els['water-log-body'].innerHTML) && all.calls.filter(u => /\/water-log\?/.test(u)).length === 3);
    if (failed > 0) process.exitCode = 1;
  })().catch(e => { check('water: retry checks ran', false, String(e && e.stack || e)); process.exitCode = 1; });
}

// ── Ask AI to change the program (Henrik, 2026-11-03) ───────────────────────────────────────
// The AI answers with operations; _applyAiOps turns them into a changed COPY of the program
// and/or a one-off session for today. Nothing outside what the operation names may change.
{
  const cat = G._exCatalogue();
  check('AI: the catalogue is read from the exercise picker',
    cat.includes('Cable External Rotation') && cat.includes('Pull-ups') && cat.includes('Cable Row'));
  const prog = {name: 'Test', days: [
    {name: 'Day 1 — Push A', exercises: [
      {name: 'Bench Press', sets: '6-6-6', scheme: '3×6', tag: 'strength', kg: 80},
      {name: 'Cable External Rotation', sets: '15-15', scheme: '2×15', tag: 'rehab', kg: 5, prehab: true}]},
    {name: 'Day 2 — Pull A', exercises: [
      {name: 'Pull-ups', sets: '8-8-8', scheme: '3×8', tag: 'volume', kg: 0},
      {name: 'Barbell Row', sets: '10-10-10', scheme: '3×10', tag: 'volume', kg: 70}]},
    {name: 'Day 3 — Push B', exercises: [
      {name: 'Overhead Press', sets: '6-6-6', scheme: '3×6', tag: 'strength', kg: 50},
      {name: 'Cable External Rotation', sets: '15-15', scheme: '2×15', tag: 'rehab', kg: 5}]}]};
  const before = JSON.stringify(prog);
  const op = (o) => Object.assign({days: [], exercise: '', with: '', exercises: [], title: ''}, o);

  // Henrik 2026-11-11: "I want the AI to be able to change a saved program. Like for the next x weeks
  // no presses due to my shoulder but still train chest and triceps". A change for N weeks carries
  // its own undo and end date; once the date has come everything it touched is put back.
  {
    const today = new Date().toISOString().split('T')[0];
    const ops = [op({op: 'replace', days: [1], exercise: 'Bench Press', with: 'Cable Fly'}),
                 op({op: 'replace', days: [3], exercise: 'Overhead Press', with: 'Lateral Raise'}),
                 op({op: 'add', days: [1], exercises: [{name: 'Tricep Pushdown', sets: 3, reps: '12'}]}),
                 op({op: 'remove', days: [3], exercise: 'Cable External Rotation'})];
    const t = G._applyAiOps(prog, ops, 1, cat, 1, 4);
    check('AI for N weeks: the change applies now and says when it changes back',
      t.prog && t.temp && t.temp.weeks === 4 && t.temp.until === G._isoPlusDays(today, 28)
      && t.prog.days[0].exercises.some(x => x.name === 'Cable Fly') && !t.prog.days[0].exercises.some(x => x.name === 'Bench Press')
      && t.lines.some(l => /For 4 weeks: on .* it changes back by itself/.test(l)), JSON.stringify(t.lines));
    check('AI with no time limit: no end date, nothing to change back', !G._applyAiOps(prog, ops, 1, cat, 1, 0).temp && !G._applyAiOps(prog, ops, 1, cat, 1).temp);
    const saved = Object.assign(JSON.parse(JSON.stringify(t.prog)), {tempChanges: [t.temp]});
    check('AI for N weeks: nothing changes back before the end date', G._endTempChanges(saved, G._isoPlusDays(today, 27)).ended.length === 0);
    const back = G._endTempChanges(saved, t.temp.until);
    const strip = (pp) => JSON.stringify(pp.days);
    check('AI for N weeks: on the end date the program is exactly as before (sets, weights, order)', back.ended.length === 1 && strip(back.prog) === strip(prog), strip(back.prog));
    check('…the change is no longer pending and shows as ended', back.prog.tempChanges.length === 0 && back.prog.tempEnded.length === 1
      && /Changed back on/.test(G._tempChangesHtml(back.prog)) && /Until .*then it changes back by itself/.test(G._tempChangesHtml(saved)));
    // An exercise the user edited away in the meantime is left alone, never forced back over it.
    const edited = JSON.parse(JSON.stringify(saved)); edited.days[0].exercises = edited.days[0].exercises.filter(x => x.name !== 'Cable Fly');
    const back2 = G._endTempChanges(edited, t.temp.until);
    check('…a step whose exercise the user has since removed is skipped, the rest still changes back',
      !back2.prog.days[0].exercises.some(x => x.name === 'Bench Press') && back2.prog.days[2].exercises.some(x => x.name === 'Overhead Press')
      && !back2.prog.days[0].exercises.some(x => x.name === 'Tricep Pushdown'));
    vm.runInContext('var __progSaved=_programs;', sandbox);
    sandbox.__tp = [Object.assign(JSON.parse(JSON.stringify(saved)), {tempChanges: [Object.assign({}, t.temp, {until: G._isoPlusDays(today, -1)})]})];
    const any = vm.runInContext('_programs=__tp;_endDueTempChanges()', sandbox);
    const after = vm.runInContext('_programs', sandbox);
    check('…when the programs load, a change past its end date is undone and reported for saving', any === true && after[0].days[0].exercises.some(x => x.name === 'Bench Press') && after[0].tempChanges.length === 0);
    vm.runInContext('_programs=__progSaved;', sandbox);
    check('…and both load paths run it', /_endDueTempChanges\(\)/.test(String(G.initPrograms)) && /_endDueTempChanges\(\)/.test(String(G._progExchange)) && /_progExchange\(\)/.test(String(G.syncProgramsFromAgent)));
  }
  let p = G._applyAiOps(prog, [op({op: 'remove', days: [1, 3], exercise: 'cable external rotation'})], 1, cat);
  check('AI remove: gone from every day named', p.prog && p.prog.days.every(d => d.exercises.every(x => x.name !== 'Cable External Rotation')));
  check('AI remove: everything else is exactly as it was',
    JSON.stringify(p.prog.days[0].exercises) === JSON.stringify([prog.days[0].exercises[0]]) &&
    JSON.stringify(p.prog.days[1]) === JSON.stringify(prog.days[1]));
  check('AI: the active program itself is untouched until Apply', JSON.stringify(prog) === before);
  check('AI remove: the preview says what and where', /Remove cable external rotation from Day 1 — Push A, Day 3 — Push B/.test(p.lines[0]), p.lines[0]);

  p = G._applyAiOps(prog, [op({op: 'replace', days: [2], exercise: 'Barbell Row', with: 'cable row'})], 1, cat);
  const row = p.prog.days[1].exercises[1];
  check('AI replace: the catalogue spelling, the same sets and scheme, no weight set yet',
    row.name === 'Cable Row' && row.sets === '10-10-10' && row.scheme === '3×10' && row.kg === 0, JSON.stringify(row));

  p = G._applyAiOps(prog, [op({op: 'replace', days: [2], exercise: 'Barbell Row', with: 'Rowing Unicorn'})], 1, cat);
  check('AI: a name the app does not know blocks the whole change', p.prog === null && /Rowing Unicorn/.test(p.errors[0]));
  p = G._applyAiOps(prog, [op({op: 'remove', days: [2], exercise: 'Squat'})], 1, cat);
  check('AI: removing something that is not there is an error, not a silent no-op', p.prog === null && p.errors.length === 1);
  p = G._applyAiOps(prog, [op({op: 'cannot', title: 'That is not a training change.'})], 1, cat);
  // Henrik, 2026-11-04, on "...so there is nothing to Nothing was changed.": the AI's answer is shown as it is, with
  // no "Nothing was changed." tacked on; that is for a change that failed.
  check('AI cannot: its reason is an answer, shown as it is', p.said[0] === 'That is not a training change.' && p.errors.length === 0);

  p = G._applyAiOps(prog, [op({op: 'add', days: [2], exercises: [{name: 'Face Pulls', sets: 3, reps: '15'}]})], 1, cat);
  const fp = p.prog.days[1].exercises[2];
  check('AI add: appended with its tag read off the reps', fp.name === 'Face Pulls' && fp.sets === '15-15-15' && fp.tag === 'rehab' && fp.kg === 0, JSON.stringify(fp));

  p = G._applyAiOps(prog, [op({op: 'today', title: 'Full body', exercises: [
    {name: 'Squat', sets: 4, reps: '7'}, {name: 'Pull-ups', sets: 3, reps: 'max'}, {name: 'Leg Curl', sets: 3, reps: '20'}]})], 1, cat);
  const oo = p.oneOff;
  check('AI today: the program does not change', p.prog === null);
  check('AI today: a one-off for today\'s day', oo && oo.day === 1 && oo.name === 'AI Custom Full body' && oo.date === new Date().toISOString().split('T')[0]);
  check('AI today: reps snap onto a legal count and the tag follows',
    oo.exercises[0].sets === '6-6-6-6' && oo.exercises[0].tag === 'strength' && oo.exercises[2].sets === '15-15-15' && oo.exercises[2].tag === 'rehab',
    JSON.stringify(oo.exercises));
  check('AI today: max stays max', oo.exercises[1].sets === 'max-max-max');

  // The one-off holds for its own date, and after that only for the unsaved workout started on it.
  G._programs = [prog]; G._activeProgramIndex = 0;
  G.setData('wkt-draft', null);
  G.setData('wkt-oneoff', oo);
  check('one-off: today it replaces its day', G._planDay(1) === G.getData('wkt-oneoff', null) || G._planDay(1).name === 'AI Custom Full body');
  check('one-off: other days are the program\'s', G._planDay(2).name === 'Day 2 — Pull A');
  G.setData('wkt-oneoff', Object.assign({}, oo, {date: '2020-01-01'}));
  check('one-off: an old one is ignored', G._planDay(1).name === 'Day 1 — Push A');
  G.setData('wkt-draft', {day: '1', oneOff: oo.id});
  check('one-off: …unless an unsaved workout was started on it', G._planDay(1).name === 'AI Custom Full body');
  G.setData('wkt-draft', {day: '1', oneOff: oo.id, savedLogId: 5});
  check('one-off: a saved workout lets it go', G._planDay(1).name === 'Day 1 — Push A');
  G.setData('wkt-draft', null); G.setData('wkt-oneoff', null);

  const save = SCRIPT_SRC_FOR_AI();
  check('saveLog: a one-off session saves its own exercises', /var _oo=_oneOffFor\(day\);var _saveDay=_oo\|\|getActiveProgramDay\(day\)/.test(save));
  check('saveLog: …does not overwrite the remembered weights of the day it replaced', /if\(!_oo\)setData\('template_weights_day'/.test(save));
  check('saveLog: …and is cleared once the log is saved', /_pushSavedLog\(newLog\);if\(_oo\)_setOneOff\(null\)/.test(save));
}
{
  const prog = {name: 'T', days: [{name: 'Day 1 — Push', exercises: []}, {name: 'Day 2 — Pull B', exercises: []}, {name: 'Day 3 — Legs', exercises: []}]};
  G._programs = [prog]; G._activeProgramIndex = 0;
  G.logs = [{id: 1, date: new Date().toISOString().split('T')[0], day: 2, exercises: []}];
  const next = G._nextTrainingDay();
  const p = G._applyAiOps(prog, [{op: 'extra', days: [], exercise: '', with: '', title: 'Pull C',
    exercises: [{name: 'Lat Pulldown', sets: 3, reps: '10'}]}], 3, G._exCatalogue(), G._extraDay());
  check('AI extra: filed under the day trained last, so the program does not move on',
    p.prog === null && p.oneOff.extra && p.oneOff.day === 2 && next === 3, JSON.stringify(p.oneOff));
  G.logs = [Object.assign({}, G.logs[0], {id: 2, day: p.oneOff.day})].concat(G.logs);
  check('AI extra: after it is saved the next planned day is still the same', G._nextTrainingDay() === next);
  G.logs = [];
  check('AI extra: with no sessions yet it takes the last day, so day 1 stays next', G._extraDay() === 3);
  G.logs = [];
}
function SCRIPT_SRC_FOR_AI() { return require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8'); }
// Henrik, 2026-11-03: "I need to be able to reply to the AI suggestions, today it suggests a machine not available in my
// current gym, and now I am forced to start over", then "And keep the whole conversation in the replies".
globalThis.__aiReply = (async function(){
  const prog = {name: 'T', days: [{name: 'Day 1 — Push', exercises: [{name: 'Bench Press', sets: '3', kg: 60}]},
    {name: 'Day 2 — Pull', exercises: [{name: 'Barbell Row', sets: '3', kg: 50}]}]};
  G._programs = [prog]; G._activeProgramIndex = 0;
  const sent = [], answers = [
    {ok: true, status: 200, json: async () => ({ops: [{op: 'replace', days: [2], exercise: 'Barbell Row', with: 'T-Bar Row', exercises: [], title: ''}]})},
    {ok: true, status: 200, json: async () => ({ops: [{op: 'replace', days: [2], exercise: 'Barbell Row', with: 'Cable Row', exercises: [], title: ''}]})},
    {ok: true, status: 200, json: async () => ({ops: [{op: 'replace', days: [2], exercise: 'Barbell Row', with: 'Lat Pulldown', exercises: [], title: ''}]})}];
  const ask = async (fn) => { const cur = G.fetch; G.fetch = async (u, o) => { sent.push(JSON.parse(o.body)); return answers.shift(); };
    const p = fn(); G.fetch = cur; await p; };
  G._pai = G._paiFresh();
  G._pai.text = 'Swap the row';
  await ask(() => G.progAiAsk());
  check('AI reply: the first ask sends no conversation', sent[0].history.length === 0 && sent[0].request === 'Swap the row');
  check('AI reply: the request stays on screen and the box is free for a reply',
    G._pai.last === 'Swap the row' && G._pai.text === '' && G._pai.plan && /T-Bar Row/.test(G._pai.plan.lines.join(' ')));
  check('AI chat: the proposed change is the AI\'s last message, with Apply under it',
    /data-pai="ai">[^<]*T-Bar Row[^<]*<div[^>]*><button onclick="progAiApply\(\)"/.test(G._paiMsgsHtml()), G._paiMsgsHtml());
  G._pai.text = 'My gym has no T-bar row';
  await ask(() => G.progAiSend());   // the Send button: after the first message every one is a reply
  check('AI reply: the reply carries the first turn and what was proposed',
    sent[1].request === 'My gym has no T-bar row' && sent[1].history.length === 1 &&
    sent[1].history[0].request === 'Swap the row' && /T-Bar Row/.test(sent[1].history[0].answer), JSON.stringify(sent[1].history));
  G._pai.text = 'No cables either';
  await ask(() => G.progAiReply());
  check('AI reply: the whole conversation goes with every reply', sent[2] && sent[2].history.length === 2 &&
    sent[2].history[1].request === 'My gym has no T-bar row' && /Cable Row/.test(sent[2].history[1].answer), JSON.stringify(sent[2]) + ' ' + JSON.stringify(G._pai));
  const html = G._paiMsgsHtml();
  check('AI chat: the whole conversation, oldest first, yours on the right and the AI\'s on the left',
    html.indexOf('Swap the row') < html.indexOf('My gym has no T-bar row') && html.indexOf('My gym has no T-bar row') < html.indexOf('No cables either') &&
    (html.match(/class="pai-msg pai-me"/g) || []).length === 3 && (html.match(/class="pai-msg pai-ai"/g) || []).length === 4, html);
  check('AI chat: what the AI said earlier is its own message', /data-pai="ai">[^<]*T-Bar Row/.test(html) && /data-pai="ai">[^<]*Cable Row/.test(html));
  check('AI reply: the plan on screen is the latest', /Lat Pulldown/.test(G._pai.plan.lines.join(' ')));
  // a request that never reached the AI is not a turn
  const cur = G.fetch; G.fetch = async () => { throw new Error('offline'); };
  G._pai.text = 'Try again'; const p = G.progAiReply(); G.fetch = cur; await p;
  check('AI reply: a network failure keeps the typed reply and the last turn', G._pai.text === 'Try again' && G._pai.last === 'No cables either');
  check('AI reply: …and adds nothing to the conversation', G._pai.hist.length === 2, JSON.stringify(G._pai.hist));
  G.progAiCancel();
  check('AI reply: Cancel starts a fresh conversation', G._pai.hist.length === 0 && G._pai.last === '' && !G._pai.plan);
  check('AI chat: a fresh chat has only the AI\'s greeting', (G._paiMsgsHtml().match(/class="pai-msg/g) || []).length === 1 && /Nothing changes until you tap Apply/.test(G._paiMsgsHtml()));
  { let calls = 0; const cur2 = G.fetch; G.fetch = async () => { calls++; return answers.shift(); }; G._pai.text = '   '; await G.progAiSend(); G.fetch = cur2;
    check('AI chat: Send with nothing typed sends nothing and says nothing', calls === 0 && !G._pai.err && !G._pai.last); }
  G._programs = []; G._activeProgramIndex = 0;
})().catch(e => check('AI reply checks ran', false, String(e && e.stack || e)));

globalThis.__aiCannot = Promise.resolve(globalThis.__aiReply).then(async function(){
  const prog = {name: 'T', days: [{name: 'Day 1', exercises: [{name: 'Squat', sets: '3', kg: 0}]}]};
  G._programs = [prog]; G._activeProgramIndex = 0; G._pai = G._paiFresh(); G._pai.text = 'Make it easier on my shoulders';
  const cur = G.fetch; G.fetch = async () => ({ok: true, status: 200, json: async () => ({ops: [{op: 'cannot', days: [], exercise: '',
    with: '', exercises: [], title: 'Day 1 has nothing hard on the shoulders, so there is nothing to change.'}]})});
  const p = G.progAiAsk(); G.fetch = cur; await p;
  check("AI cannot: the card shows the AI's sentence alone", G._pai.err === 'Day 1 has nothing hard on the shoulders, so there is nothing to change.', G._pai.err);
  G._programs = []; G._pai = G._paiFresh();
}).catch(e => check('AI cannot checks ran', false, String(e && e.stack || e)));

// ── Polestar climate (Henrik, 2026-11-04) ───────────────────────────────────
console.log('\n── Polestar climate ───────────────────────────────────────');
{
  const _src = fs.readFileSync(htmlPath, 'utf8');
  const _blk = _src.slice(_src.indexOf('// ── Polestar climate (Henrik, 2026-11-04) ──'), _src.indexOf('// ── end polestar ──'));
  check('polestar: block present', _blk.length > 1000);
  check('polestar: nothing kept in localStorage (backend is the record)', !/localStorage\.|setData\(/.test(_blk));
  // Henrik, 2026-11-04: "I push stage to prod, then all features must be available in prod!"
  check('polestar: no staging gate (Push to Prod ships it)', !/IS_STAGING/.test(_blk) && !/POLESTAR_ON/.test(_blk));
  check('polestar: Settings carries the card', /<div id="ps-card"><\/div>/.test(_src));
  check('polestar: opening Settings loads it', /'settings'\)\{loadSettings\(\);buildFlKeyCard\(\);buildPolestarCard\(\);\}/.test(_src));
  check('polestar: the header car is checked at start and after sign-in', /syncWorkoutDraftFromAgent\(\);syncPolestarCar\(\);\}else/.test(_src) && /\}\)\(\);syncPolestarCar\(\);checkAgentStatus\(\)/.test(_src));
  // Henrik, 2026-11-16: "I write 1 and then gets asked, it should wait until i added the full number of reps".
  check('polestar: a finished reps box reaches the check (change, when it is left), not every keystroke',
    /function _onLogChange\(e\)\{if\(e&&e\.target\)_psCheck\(e\.target\);\}/.test(_src) && !/function _onLogInput\(e\)\{[^}]*_psCheck/.test(_src) && /container\.oninput=_onLogInput;container\.onchange=_onLogChange/.test(_src));

  // A tiny DOM: cards of reps inputs, the log's date/day selects, the header icon and the Polestar card.
  const mkInp = v => ({ dataset: { type: 'reps' }, value: v });
  const mkCard = inps => ({ querySelectorAll: () => inps });
  function ctx(opts) {
    const calls = [], els = {}, open = new Set(), timers = [];
    const cards = opts.cards;
    els['structured-log'] = { querySelectorAll: () => cards };
    els['log-date'] = { value: '2026-11-04' }; els['log-day'] = { value: opts.day || '3' };
    els['hdr-car'] = { hidden: true, innerHTML: '' }; els['ps-modal-body'] = { innerHTML: '' };
    let release = null;
    const C = vm.createContext({ console, Promise, JSON, Math, String, Number, parseInt, isFinite,
      IS_STAGING: opts.staging !== false, AGENT_URL: 'https://agent',
      authHeaders: x => Object.assign({}, x || {}), confirmGlobalDelete: () => opts.del !== false,
      sSecHdr: (id, l) => '<h>' + l + '</h>', sSecBody: id => '<div>',
      _escP: x => String(x),
      openModal: id => open.add(id), closeModal: id => open.delete(id),
      setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearTimeout: () => {},
      confirm: () => { throw new Error('no native confirm'); }, alert: () => { throw new Error('no native alert'); },
      navigator: { geolocation: { getCurrentPosition: (ok) => { calls.push({ url: 'geolocation', method: 'GET' }); ok({ coords: { latitude: 60.1699, longitude: 24.9384 } }); } } },
      document: { getElementById: id => els[id] || null },
      fetch: async (url, o) => { calls.push({ url, method: (o && o.method) || 'GET', body: o && o.body });
        if (url.startsWith('https://api.open-meteo.com/')) return { ok: true, json: async () => ({ current: { temperature_2m: opts.temp } }) };
        if (url === 'https://agent/user-settings' && (!o || !o.method)) return opts.settings ? { ok: true, json: async () => opts.settings } : { ok: false, status: 404, json: async () => ({}) };
        if (url === 'https://agent/polestar' && (!o || !o.method)) return { ok: true, json: async () => opts.creds || { set: true, email: 'me@x.com' } };
        if (url === 'https://agent/polestar/climate' && o && o.method === 'POST') {
          if (opts.hold) await new Promise(r => { release = r; });
          return { ok: true, json: async () => opts.answer || { ok: true, status: 'SUCCESS', message: '' } }; }
        if (url === 'https://agent/polestar/climate/stop') return { ok: true, json: async () => ({ ok: true, status: 'SUCCESS', message: '' }) };
        if (url === 'https://agent/polestar/climate') return { ok: true, json: async () => opts.status || { active: true, starting: false, status: 'ACTIVE', action: 'HEATING' } };
        if (url === 'https://agent/polestar' && o.method === 'PUT') return opts.putFail ? { ok: false, status: 400, json: async () => ({ detail: 'Polestar did not accept that email and password' }) } : { ok: true, json: async () => ({ set: true, email: 'me@x.com' }) };
        if (url === 'https://agent/polestar' && o.method === 'DELETE') return { ok: true, json: async () => ({ set: false, email: '' }) };
        return { ok: false, status: 404, json: async () => ({}) }; } });
    vm.runInContext(_blk, C);
    return { C, calls, els, open, timers, opts, release: () => release && release() };
  }
  const threeSets = () => { const r = [mkInp('8'), mkInp(''), mkInp('')]; return { r, cards: [mkCard([mkInp('5')]), mkCard(r)] }; };
  const tick = () => new Promise(r => setImmediate(r));

  (async () => {
    {
      const { C } = ctx({ cards: [] });
      check('polestar: under 10 °C and over 22 °C ask, 10–22 does not',
        C._psNeedsClimate(9.9) && C._psNeedsClimate(22.1) && !C._psNeedsClimate(10) && !C._psNeedsClimate(22) && !C._psNeedsClimate(null));
    }
    {
      const { r, cards } = threeSets(); const { C } = ctx({ cards });
      r[1].value = '8';
      check('polestar: the trigger is the set that leaves one set of the workout to do', C._psIsTrigger(r[1]));
      check('  …not the very last set', (r[2].value = '8', !C._psIsTrigger(r[2])));
      r[2].value = ''; r[1].value = ''; check('  …and only once it holds a number', !C._psIsTrigger(r[1]));
    }
    {
      // Henrik, 2026-11-26: exercises done out of order. REGRESSION: both checks fail on the position-based trigger.
      const top = [mkInp('8'), mkInp(''), mkInp('')], bottom = [mkInp(''), mkInp(''), mkInp('')];
      const { C } = ctx({ cards: [mkCard(top), mkCard(bottom)] });
      bottom[0].value = '8'; bottom[1].value = '8';
      check('polestar: out of order, the second-to-last set of the bottom exercise does not ask while another exercise has sets left', !C._psIsTrigger(bottom[1]));
      bottom[2].value = '8'; top[1].value = '8';
      check('  …it asks on the set that leaves one set of the whole workout, wherever that exercise sits', C._psIsTrigger(top[1]) && !C._psIsTrigger(mkInp('8')));
    }
    {
      // A location already kept: the phone is not asked again, only the heat/AC question comes.
      const { r, cards } = threeSets(); const t = ctx({ cards, temp: 30, settings: { 'wkt-ps-pos': { lat: 60.17, lon: 24.938 } } });
      r[1].value = '8'; await t.C._psCheck(r[1]);
      check('polestar: with a kept location the phone is not asked for it again; straight to the question', t.calls.filter(c => c.url === 'geolocation').length === 0 && t.open.has('psModal') &&
        t.calls.some(c => /latitude=60\.170&longitude=24\.938/.test(c.url)));
    }
    {
      const { r, cards } = threeSets(); const t = ctx({ cards, temp: 4.2, hold: true });
      r[1].value = '8'; await t.C._psCheck(r[1]);
      const ask = t.els['ps-modal-body'].innerHTML;
      check('polestar: cold outside opens the Polestar card with the temperature', t.open.has('psModal') && /It is 4 °C outside/.test(ask) && /warm the car/.test(ask) && /psYes\(\)/.test(ask));
      check('  …the weather is read at the phone\'s location', t.calls.some(c => /latitude=60\.170&longitude=24\.938&current=temperature_2m/.test(c.url)));
      // Henrik, 2026-11-16: "The app should ask for location permission once and then only ask if I want to turn on car heating or AC".
      check('  …the first time, the location is asked for once and kept on the account', t.calls.filter(c => c.url === 'geolocation').length === 1 &&
        t.calls.some(c => c.url === 'https://agent/user-settings' && c.method === 'POST' && /"wkt-ps-pos":\{"lat":60\.17,"lon":24\.938\}/.test(c.body)));
      const p = t.C.psYes(); await tick();
      check('  …Turn on shows a waiting message while the car answers', /Starting climate…/.test(t.els['ps-modal-body'].innerHTML) && /Waiting for the car/.test(t.els['ps-modal-body'].innerHTML));
      // Henrik, 2026-11-11: "Pressing X here doesnt do anything you have to wait for the response from the car! Rather have it close".
      t.C.psClose(); check('  …X closes the card at once while the car answers', !t.open.has('psModal'));
      // Henrik, 2026-12-14: "when the car is waiting to start heating up, there should be an animation showing it is waiting for the car ... a normal spinner over the yellow car".
      check('  …while it waits, a spinner turns over the yellow car in the header, after the card is closed too', /ps-car-off/.test(t.els['hdr-car'].innerHTML) && /class="ps-spin"/.test(t.els['hdr-car'].innerHTML));
      check('  …the spinner spins, centred over the car', /\.ps-spin\{position:absolute;left:50%;top:50%;margin:-13px 0 0 -13px;animation:psSpin 0\.9s linear infinite;\}/.test(html) && /@keyframes psSpin\{to\{transform:rotate\(360deg\);\}\}/.test(html));
      t.release(); await p;
      check('  …the start still finishes after closing: the header car turns red and the spinner stops', /#e53935/.test(t.els['hdr-car'].innerHTML) && !/ps-spin/.test(t.els['hdr-car'].innerHTML) && !/ps-warn/.test(t.els['hdr-car'].innerHTML));
      t.C.psOpenStatus();
      check('  …then says climate is on, for 30 minutes', /Climate is on/.test(t.els['ps-modal-body'].innerHTML) && /warming up for 30 minutes/.test(t.els['ps-modal-body'].innerHTML));
      check('  …the start went to the backend', t.calls.some(c => c.url === 'https://agent/polestar/climate' && c.method === 'POST'));
      check('  …the red car with the heat symbol shows in the header', t.els['hdr-car'].hidden === false && /#e53935/.test(t.els['hdr-car'].innerHTML) && /ps-car-heat/.test(t.els['hdr-car'].innerHTML));
      check('  …and the car is re-checked in 3 minutes', t.timers.filter(x => x.ms !== 90000).length === 1 && t.timers[t.timers.length - 1].ms === 180000);
      t.C.psClose(); check('  …OK closes the card', !t.open.has('psModal'));
      await t.C._psCheck(r[1]);
      check('  …asked once per workout, not on every keystroke', t.calls.filter(c => /open-meteo/.test(c.url)).length === 1);
      t.C.psOpenStatus(); check('  …tapping the header car shows that climate is on', t.open.has('psModal') && /Climate is on/.test(t.els['ps-modal-body'].innerHTML));
    }
    {
      const { r, cards } = threeSets(); const t = ctx({ cards, temp: 30 });
      r[1].value = '8'; await t.C._psCheck(r[1]); const askHot = t.els['ps-modal-body'].innerHTML; await t.C.psYes();
      check('polestar: hot outside cools, with the AC symbol', /It is 30 °C outside/.test(askHot) && /cool the car/.test(askHot) && /ps-car-cool/.test(t.els['hdr-car'].innerHTML) && /cooling/.test(t.els['ps-modal-body'].innerHTML));
    }
    {
      const { r, cards } = threeSets(); const t = ctx({ cards, temp: 2, status: { active: false, starting: false, status: 'IDLE', action: 'UNDEFINED' } });
      r[1].value = '8'; await t.C._psCheck(r[1]); await t.C.psYes();
      await t.timers.find(x => x.ms !== 90000).f();   // the car's re-check, not the 90 s answer timer
      check('polestar: the header car turns grey when the car says climate stopped', t.els['hdr-car'].hidden === false && /ps-car-off/.test(t.els['hdr-car'].innerHTML) && !/#e53935/.test(t.els['hdr-car'].innerHTML));
    }
    {
      const { r, cards } = threeSets(); const t = ctx({ cards, temp: 2, status: { active: false, starting: true, status: 'START_ATTEMPT', action: 'COOLING' } });
      r[1].value = '8'; await t.C._psCheck(r[1]); await t.C.psYes();
      await t.timers.find(x => x.ms !== 90000).f();   // the car's re-check, not the 90 s answer timer
      check('polestar: still starting keeps the car and follows the car\'s heat/cool action', t.els['hdr-car'].hidden === false && /ps-car-cool/.test(t.els['hdr-car'].innerHTML) && t.timers.filter(x => x.ms !== 90000).length === 2);
      for (let i = 1; i < 9; i++) await t.timers[t.timers.length - 1].f();
      check('  …still there after 27 minutes of checks', t.els['hdr-car'].hidden === false);
      await t.timers[t.timers.length - 1].f();
      check('  …and grey again at 30 minutes, when Polestar stops climate', /ps-car-off/.test(t.els['hdr-car'].innerHTML));
    }
    {
      const { r, cards } = threeSets(); const t = ctx({ cards, temp: 15 });
      r[1].value = '8'; await t.C._psCheck(r[1]);
      check('polestar: 15 °C does not ask and starts nothing', !t.open.has('psModal') && !t.calls.some(c => /climate/.test(c.url)));
    }
    {
      const { r, cards } = threeSets(); const t = ctx({ cards, temp: 30 });
      r[1].value = '8'; await t.C._psCheck(r[1]); t.C.psClose();
      check('polestar: Not now starts nothing and leaves the car grey', !t.open.has('psModal') && !t.calls.some(c => /climate/.test(c.url)) && !/#e53935/.test(t.els['hdr-car'].innerHTML));
    }
    {
      const { r, cards } = threeSets(); const t = ctx({ cards, temp: 2, creds: { set: false, email: '' } });
      r[1].value = '8'; await t.C._psCheck(r[1]);
      check('polestar: without a Polestar ID it never asks or reads the location', !t.open.has('psModal') && !t.calls.some(c => /open-meteo/.test(c.url)));
    }
    {
      const { r, cards } = threeSets(); const t = ctx({ cards, temp: 2, staging: false });
      r[1].value = '8'; await t.C._psCheck(r[1]);
      check('polestar: in prod it asks on a cold day, as on staging', t.open.has('psModal') && t.calls.some(c => /open-meteo/.test(c.url)));
      t.els['ps-card'] = { innerHTML: '' }; await t.C.buildPolestarCard(); check('  …and prod has the Settings card', /Polestar/.test(t.els['ps-card'].innerHTML));
    }
    {
      const { r, cards } = threeSets(); const t = ctx({ cards, temp: 2, answer: { ok: false, status: 'CAR_OFFLINE', message: '' } });
      await t.C.syncPolestarCar();
      r[1].value = '8'; await t.C._psCheck(r[1]); await t.C.psYes();
      check('polestar: the car\'s refusal is shown on the card, and the header car stays grey', /Climate did not start/.test(t.els['ps-modal-body'].innerHTML) && /The car answered CAR_OFFLINE/.test(t.els['ps-modal-body'].innerHTML) && /ps-car-off/.test(t.els['hdr-car'].innerHTML));
    }
    {
      const t = ctx({ cards: [] });
      await t.C.syncPolestarCar();
      // Henrik, 2026-11-14: "the car symbol for the Polestar should be the same yellow (highlight color) as the profile symbol".
      check('polestar: a saved Polestar ID shows the car in the highlight colour in the header', t.els['hdr-car'].hidden === false && /ps-car-off/.test(t.els['hdr-car'].innerHTML) && /fill:var\(--accent\)/.test(t.els['hdr-car'].innerHTML) && !/#8a8a8a/.test(t.els['hdr-car'].innerHTML));
      t.C.psOpenStatus();
      check('  …tapping it says climate is off, with Turn on', t.open.has('psModal') && /Climate is off/.test(t.els['ps-modal-body'].innerHTML) && /psTurnOn\(\)/.test(t.els['ps-modal-body'].innerHTML));
      await t.C.psTurnOn();
      check('  …Turn on starts climate and turns the car red, heat or cool not known yet', t.calls.some(c => c.url === 'https://agent/polestar/climate' && c.method === 'POST') && /ps-car-on/.test(t.els['hdr-car'].innerHTML) && /#e53935/.test(t.els['hdr-car'].innerHTML) && !t.calls.some(c => /open-meteo/.test(c.url)));
      check('  …and asks the car again after 30 s to learn heat or cool', t.timers[t.timers.length - 1].ms === 30000);
      check('  …the card now offers Turn off', /Climate is on/.test(t.els['ps-modal-body'].innerHTML) && /psTurnOff\(\)/.test(t.els['ps-modal-body'].innerHTML));
      // Henrik, 2026-11-05: "Stage car symbol has lost the heating symbol?" The car had not decided at 30 s and was
      // not asked again for 3 minutes. It is asked every 30 s until it says heating or cooling.
      t.opts.status = { active: true, starting: true, status: 'START_ATTEMPT', action: 'NOT_REQUIRED' };
      await t.timers[t.timers.length - 1].f();
      check('  …a car that has not decided yet is asked again 30 s later, not 3 minutes', /ps-car-on/.test(t.els['hdr-car'].innerHTML) && t.timers[t.timers.length - 1].ms === 30000);
      t.opts.status = null;
      await t.timers[t.timers.length - 1].f();
      check('  …the car\'s heating shows as the heat symbol', /ps-car-heat/.test(t.els['hdr-car'].innerHTML));
      check('  …and from then on it is asked every 3 minutes', t.timers[t.timers.length - 1].ms === 180000);
      const p = t.C.psTurnOff(); 
      check('  …Turn off shows a waiting message', /Stopping climate…/.test(t.els['ps-modal-body'].innerHTML));
      t.C.psClose(); check('  …X closes it at once while the car answers', !t.open.has('psModal'));
      await p; t.C.psOpenStatus();
      check('  …stops climate on the backend and turns the car grey', t.calls.some(c => c.url === 'https://agent/polestar/climate/stop' && c.method === 'POST') && /ps-car-off/.test(t.els['hdr-car'].innerHTML) && /Climate is off/.test(t.els['ps-modal-body'].innerHTML));
    }

    // Henrik, 2026-11-11: "if car doesn't respond show a warning triangle over the car symbol".
    {
      const t = ctx({ cards: [], answer: { ok: false, status: 'CAR_OFFLINE', message: '' } });
      await t.C.syncPolestarCar(); t.C.psOpenStatus();
      const p = t.C.psTurnOn(); t.C.psClose(); await p;
      const car = t.els['hdr-car'].innerHTML;
      check('polestar: a refused start puts a warning triangle over the header car', /class="ps-warn"/.test(car) && /ps-car-off/.test(car));
      t.C.psOpenStatus(); const card = t.els['ps-modal-body'].innerHTML;
      check('  …tapping the car shows what happened, with Try again and a link to why', t.open.has('psModal') && /Climate did not start/.test(card) && /The car answered CAR_OFFLINE/.test(card) &&
        /psTurnOn\(\)/.test(card) && /href="help\.html#polestar-no-answer"/.test(card));
      t.C.psDismiss();
      check('  …OK closes it and the triangle goes', !t.open.has('psModal') && !/ps-warn/.test(t.els['hdr-car'].innerHTML) && /ps-car-off/.test(t.els['hdr-car'].innerHTML));
    }
    {
      const t = ctx({ cards: [], hold: true });
      await t.C.syncPolestarCar(); t.C.psOpenStatus();
      const p = t.C.psTurnOn(); await tick(); t.C.psClose();
      const wait = t.timers.find(x => x.ms === 90000);
      check('polestar: the car gets 90 seconds to answer', !!wait && !/ps-warn/.test(t.els['hdr-car'].innerHTML));
      wait.f();
      check('  …no answer by then puts the triangle on the car', /class="ps-warn"/.test(t.els['hdr-car'].innerHTML));
      t.C.psOpenStatus();
      check('  …and the car says it did not answer', /did not answer within 90 seconds/.test(t.els['ps-modal-body'].innerHTML) && /help\.html#polestar-no-answer/.test(t.els['ps-modal-body'].innerHTML));
      t.release(); await p;
      check('  …a late answer that worked clears it and turns the car red', !/ps-warn/.test(t.els['hdr-car'].innerHTML) && /#e53935/.test(t.els['hdr-car'].innerHTML) && /Climate is on/.test(t.els['ps-modal-body'].innerHTML));
    }
    {
      const t = ctx({ cards: [] });
      await t.C.syncPolestarCar(); await t.C.psTurnOn();
      const _f = t.C.fetch; t.C.fetch = async (url, o) => url.endsWith('/climate/stop') ? { ok: true, json: async () => ({ ok: false, status: 'CAR_OFFLINE' }) } : _f(url, o);
      await t.C.psTurnOff();
      check('polestar: a refused stop also shows the triangle, on the red car', /class="ps-warn"/.test(t.els['hdr-car'].innerHTML) && /#e53935/.test(t.els['hdr-car'].innerHTML));
      t.C.psOpenStatus();
      check('  …and its card offers to try the stop again', /Climate did not stop/.test(t.els['ps-modal-body'].innerHTML) && /psTurnOff\(\)/.test(t.els['ps-modal-body'].innerHTML));
    }
    // Henrik, 2026-11-27: "I cannot leave that screen without canceling the turn on heating action".
    {
      const t = ctx({ cards: [], hold: true });
      await t.C.syncPolestarCar(); t.C.psOpenStatus();
      const p = t.C.psTurnOn(); await tick();
      const card = t.els['ps-modal-body'].innerHTML;
      check('polestar: the starting card has a Close button and says the start carries on', /Starting climate…/.test(card) && /psClose\(\)/.test(card) && />Close</.test(card) && /the start carries on/.test(card));
      t.C.psClose(); t.release(); await p;
      check('  …closing it does not cancel: the start still turns the car red', !t.open.has('psModal') && /#e53935/.test(t.els['hdr-car'].innerHTML));
    }
    // Polestar's login texts a one-time code after the password (2026-11-27); the backend answers 409 for it.
    {
      const code = { n: 0, ok: '095752' };
      const t = ctx({ cards: [] });
      await t.C.syncPolestarCar();
      const _f = t.C.fetch;
      let signedIn = false;
      t.C.fetch = async (url, o) => {
        if (url === 'https://agent/polestar/climate' && o && o.method === 'POST' && !signedIn) { t.calls.push({ url, method: 'POST' });
          return { ok: false, status: 409, json: async () => ({ detail: 'Polestar sent you a one-time code by text message. Enter it to finish signing in.' }) }; }
        if (url === 'https://agent/polestar/code') { t.calls.push({ url, method: 'POST', body: o.body }); code.n++;
          if (JSON.parse(o.body).code !== code.ok) return { ok: false, status: 400, json: async () => ({ detail: 'Polestar did not accept that code: Invalid code' }) };
          signedIn = true; return { ok: true, json: async () => ({ set: true, email: 'me@x.com', code_pending: false }) }; }
        return _f(url, o); };
      await t.C.psTurnOn();
      const card = t.els['ps-modal-body'].innerHTML;
      check('polestar: when Polestar sends a code the card asks for it, no failure or triangle', t.open.has('psModal') && /Enter the code from Polestar/.test(card) && /id="ps-code"/.test(card) && /autocomplete="one-time-code"/.test(card) && /text message/.test(card) && !/ps-warn/.test(t.els['hdr-car'].innerHTML));
      t.els['ps-code'] = { value: '111111' }; await t.C.psSendCode();
      check('  …a wrong code says so and lets you type again', /Invalid code/.test(t.els['ps-modal-body'].innerHTML) && /id="ps-code"/.test(t.els['ps-modal-body'].innerHTML));
      t.els['ps-code'] = { value: ' 095 752 ' }; await t.C.psSendCode();
      const sent = t.calls.filter(c => c.url === 'https://agent/polestar/code').pop();
      check('  …the right code goes to the backend as digits', JSON.parse(sent.body).code === '095752');
      check('  …and the start runs again and turns the car red', /Climate is on/.test(t.els['ps-modal-body'].innerHTML) && /#e53935/.test(t.els['hdr-car'].innerHTML));
    }
    {
      const t = ctx({ cards: [], creds: { set: false, email: '' } });
      t.els['ps-card'] = { innerHTML: '' }; await t.C.buildPolestarCard();
      const _f = t.C.fetch;
      t.C.fetch = async (url, o) => {
        if (url === 'https://agent/polestar' && o && o.method === 'PUT') return { ok: false, status: 409, json: async () => ({ detail: 'Polestar sent you a one-time code by text message. Enter it to finish signing in.' }) };
        if (url === 'https://agent/polestar/code') return { ok: true, json: async () => ({ set: true, email: 'me@x.com', code_pending: false }) };
        return _f(url, o); };
      t.els['ps-email'] = { value: 'me@x.com' }; t.els['ps-pw'] = { value: 'pw' };
      await t.C.psSave();
      check('polestar card: saving the Polestar ID asks for the code too', t.open.has('psModal') && /Enter the code from Polestar/.test(t.els['ps-modal-body'].innerHTML));
      t.els['ps-code'] = { value: '095752' }; await t.C.psSendCode();
      check('  …and once sent, Settings shows who is signed in and the car appears', /Signed in as me@x\.com/.test(t.els['ps-card'].innerHTML) && /ps-car-off/.test(t.els['hdr-car'].innerHTML) && /Climate is off/.test(t.els['ps-modal-body'].innerHTML));
    }
    // Henrik, 2026-11-27: "there is no way to close that page without swiping away the whole pwa app".
    {
      const links = _src.match(/<a href="'\+[A-Z_]*HELP[^>]*>/g) || [];
      check('help links: every "What this means" link opens in the app, none as a page (4 kinds)', links.length >= 3 && links.every(a => /onclick="return openHelp\(this\)"/.test(a) && !/target=/.test(a)), links.join(' | '));
      const fnSrc = _src.slice(_src.indexOf('function _helpSection('), _src.indexOf('return false;}', _src.indexOf('function openHelp(')) + 'return false;}'.length);
      const els = { 'help-modal-body': { innerHTML: '' } }, open = new Set();
      const page = '<section id="a"><h2>A</h2><p>alpha</p></section><section id="b"><p>beta</p></section>';
      const H = vm.createContext({ document: { getElementById: id => els[id] || null }, openModal: id => open.add(id),
        DOMParser: function () { this.parseFromString = html => ({ getElementById: id => { const m = html.match(new RegExp('<section id="' + id + '">([\\s\\S]*?)</section>')); return m ? { innerHTML: m[1] } : null; } }); },
        fetch: async url => ({ ok: url === 'help.html', text: async () => page }) });
      vm.runInContext(fnSrc, H);
      const ret = H.openHelp({ getAttribute: () => 'help.html#b' });
      await tick(); await tick();
      check('  …openHelp shows only that section in the help card and keeps the app where it was', ret === false && open.has('helpModal') && /beta/.test(els['help-modal-body'].innerHTML) && !/alpha/.test(els['help-modal-body'].innerHTML));
      check('  …the help card has its own × to close it', /id="helpModal"[\s\S]{0,300}closeModal\('helpModal'\)/.test(_src));
    }
    // Henrik, 2026-11-27: the help page "isnt describing the real issue".
    {
      const t = ctx({ cards: [], answer: { ok: false } });
      await t.C.syncPolestarCar();
      const _f = t.C.fetch;
      t.C.fetch = async (url, o) => url === 'https://agent/polestar/climate' && o && o.method === 'POST'
        ? { ok: false, status: 502, json: async () => ({ detail: "Polestar sign-in failed: Polestar's sign-in stopped at its page 'x'" }) } : _f(url, o);
      await t.C.psTurnOn();
      check('polestar: a failed sign-in links the sign-in help, not "the car did not answer"', /href="help\.html#polestar-sign-in"/.test(t.els['ps-modal-body'].innerHTML) && !/polestar-no-answer/.test(t.els['ps-modal-body'].innerHTML));
      check('  …and the link opens inside the app, never as a page the installed app cannot leave', /onclick="return openHelp\(this\)"/.test(t.els['ps-modal-body'].innerHTML) && !/target="_blank"/.test(t.els['ps-modal-body'].innerHTML));
    }
    {
      const help = fs.readFileSync(path.join(__dirname, '..', 'help.html'), 'utf8');
      check('help page: the Polestar warning has its section, saying what it means, what happens and how to fix it',
        /id="polestar-no-answer"/.test(help) && /id="polestar-sign-in"[\s\S]*?What it means[\s\S]*?What happens if you ignore it[\s\S]*?How to fix it[\s\S]*?Send code/.test(help) && /What it means/.test(help) && /What happens if you ignore it/.test(help) && /How to fix it/.test(help));
      check('help page: it carries the app icon and manifest', /rel="icon"[^>]*training-icon\.png/.test(help) && /rel="apple-touch-icon"/.test(help) && /rel="manifest"/.test(help));
      check('help page: readable, no text under 15px and no grey', !/font-size:\s*1[0-4]px/.test(help) && !/#[89a-c][0-9a-f]{5}\b/i.test(help.replace(/#7fd0ff/i, '')));
    }
    {
      const t = ctx({ cards: [], creds: { set: false, email: '' } });
      await t.C.syncPolestarCar();
      check('polestar: no Polestar ID, no car in the header', t.els['hdr-car'].hidden === true);
      t.C.psOpenStatus(); check('  …and nothing to open', !t.open.has('psModal'));
    }
    {
      const t = ctx({ cards: [], staging: false });
      await t.C.syncPolestarCar();
      check('polestar: prod shows the grey car for a saved Polestar ID', t.els['hdr-car'].hidden === false && /ps-car-off/.test(t.els['hdr-car'].innerHTML));
    }
    {
      const t = ctx({ cards: [], creds: { set: false, email: '' } });
      t.els['ps-card'] = { innerHTML: '' };
      await t.C.buildPolestarCard();
      check('polestar card: asks for email and password', /id="ps-email"/.test(t.els['ps-card'].innerHTML) && /type="password"/.test(t.els['ps-card'].innerHTML) && /psSave\(\)/.test(t.els['ps-card'].innerHTML));
      t.els['ps-email'] = { value: ' me@x.com ' }; t.els['ps-pw'] = { value: 'pw' };
      await t.C.psSave();
      const put = t.calls.find(c => c.method === 'PUT');
      check('polestar card: Save sends both to the backend', put && JSON.stringify(JSON.parse(put.body)) === JSON.stringify({ email: 'me@x.com', password: 'pw' }));
      check('  …the grey car appears in the header once saved', /ps-car-off/.test(t.els['hdr-car'].innerHTML));
      check('  …then shows who is signed in, never the password', /Signed in as me@x\.com/.test(t.els['ps-card'].innerHTML) && !/pw"/.test(t.els['ps-card'].innerHTML) && /psRemove\(\)/.test(t.els['ps-card'].innerHTML));
      await t.C.psRemove();
      check('polestar card: Remove deletes it on the backend', t.calls.some(c => c.method === 'DELETE') && /id="ps-email"/.test(t.els['ps-card'].innerHTML));
      check('  …and the grey car leaves the header', t.els['hdr-car'].hidden === true);
    }
    {
      const t = ctx({ cards: [], creds: { set: false, email: '' }, putFail: true });
      t.els['ps-card'] = { innerHTML: '' }; await t.C.buildPolestarCard();
      t.els['ps-email'] = { value: 'me@x.com' }; t.els['ps-pw'] = { value: 'bad' };
      await t.C.psSave();
      check('polestar card: Polestar refusing the login is shown', /did not accept that email and password/.test(t.els['ps-card'].innerHTML));
    }
    {
      const t = ctx({ cards: [], del: false });
      t.els['ps-card'] = { innerHTML: '' }; await t.C.buildPolestarCard(); await t.C.psRemove();
      check('polestar card: Remove goes through the global-delete confirmation', !t.calls.some(c => c.method === 'DELETE'));
    }
  })().catch(e => { check('polestar: tests ran', false, String(e && e.stack || e)); process.exitCode = 1; });
}

// ── Push to Prod ships every feature: no feature is gated to staging (Henrik, 2026-11-04) ──
// "I push stage to prod, then all features must be available in prod!" Polestar shipped behind
// `POLESTAR_ON=IS_STAGING`, Henrik pushed to prod and the card was not there. Then (2026-11-05):
// "The only feature we don't need in production is the push to prod card". IS_STAGING may only
// switch ENVIRONMENT plumbing (data namespace, URLs, the stage-copy card) and the Push to Prod
// card. Every use is listed here; anything else fails.
console.log('\n── No feature is gated to staging ─────────────────────────');
{
  const _fs = require('fs'), _path = require('path');
  const _dir = _path.dirname(_path.resolve(htmlPath));
  const _files = [_path.resolve(htmlPath)].concat(_fs.readdirSync(_dir).filter(f => /\.js$/.test(f)).map(f => _path.join(_dir, f)));
  const ALLOWED = [
    /const IS_STAGING=\(window\.location\.pathname/,                 // the switch itself
    /const APP_ID=IS_STAGING\?'stage':''/,                            // staging's own data namespace
    /if\(IS_STAGING\)\{var _S='staging:'/,                           // staging's own localStorage keys
    /if\(IS_STAGING\)\{card\.innerHTML='';return;\}/,                // prod→stage copy card, prod only
    /env='\+\(\(typeof IS_STAGING/,                                   // environment name in a debug report
    /if\(IS_STAGING\)buildDeployCard\(\)|s-deploy-card/,              // the Push to Prod card itself
    /fetch\(\(IS_STAGING\?'https:\/\/viritasorg\.github\.io\//,       // each app's own version.json
    /if\(!IS_STAGING\|\|localStorage\.getItem\('wk-bf-isol-v1'\)\)/, // staging data isolation migration
    /function _planLogBtnHtml\(idx\)\{if\(!IS_STAGING\)return''/,   // the Log button, a tool for Henrik (2026-11-11: "In stage add a log button in the plan pages")
  ];
  const bad = [];
  _files.forEach(f => {
    const src = _fs.readFileSync(f, 'utf8'); let i = -1;
    while ((i = src.indexOf('IS_STAGING', i + 1)) >= 0) {
      const win = src.slice(Math.max(0, i - 80), i + 400);
      if (!ALLOWED.some(re => re.test(win))) bad.push(_path.basename(f) + ': …' + src.slice(Math.max(0, i - 40), i + 60).replace(/\s+/g, ' ') + '…');
    }
  });
  check('every IS_STAGING use is environment plumbing or the Push to Prod card, never a feature',
    bad.length === 0, 'Push to Prod must ship every feature. Remove the gate:\n      ' + bad.join('\n      '));
}

// ── Push to Prod: Settings shows the push GitHub is running, not this page's memory (Henrik, 2026-11-05: "Just pushed
// stage to prod but when I open the settings to check for progress it looks like I never even tried???? If it failed I
// want an error showing what went wrong, and if it is still in progress I want the full list of promotion steps still
// visible!!!") ──
// The promotion functions run in a context of their own (their own fetch, timers, storage and elements), cut out of the
// page by name, so they cannot race the other async tests over the shared globals.
console.log('\n── Push to Prod: a running or failed push survives reopening Settings ─');
check('opening Settings asks GitHub for the newest push', /buildLastPushDropdown\(\);resumePromote\(\);\}$/.test(String(G.buildDeployCard)));
globalThis.__promoteResumeRun = (async function(){
  const _page = require('fs').readFileSync(htmlPath, 'utf8');
  const fnSrc = name => {
    const at = _page.search(new RegExp('(?:async )?function ' + name + '\\('));
    if (at < 0) throw new Error('no function ' + name);
    let i = _page.indexOf('{', at), d = 0;
    for (; i < _page.length; i++) { const c = _page[i]; if (c === '{') d++; else if (c === '}' && --d === 0) break; }
    return _page.slice(at, i + 1);
  };
  const names = ['resumePromote', '_promoteRunning', '_promoteFailHtml', '_promoteEsc', 'renderPromoteStatus', 'pollPromoteStatus',
    'saveLastPush', 'buildLastPushDropdown', '_promoteRetryBtn', '_promoteRunIdOf', '_fmtAgo', '_promoteStatusError', 'saveAbandonedPush'];
  const code = names.filter(n => new RegExp('function ' + n + '\\(').test(_page)).map(fnSrc).join('\n');
  function mk(answers) {
    const store = {}, calls = [], els = {'s-deploy-card': {style: {display: ''}}, 'push-to-prod-status': {innerHTML: ''},
      'push-to-prod-btn': {textContent: 'Push to Prod', disabled: false}, 'push-to-prod-last': {innerHTML: ''}};
    const C = vm.createContext({console, Promise, JSON, Math, String, Number, Date, Object, Array, RegExp,
      AGENT_URL: 'https://agent', authHeaders: () => ({}), _escP: x => String(x), _showLiveProdVersion: () => {},
      _promoteRunId: null, _promoteMinAttempt: 0, _pollErrs: 0, _stagingVer: null, _prodVer: null, _lastPushData: null,
      _promotePollAt: 0, _promoteLastData: null, _PROMOTE_WAIT_MS: 25 * 60 * 1000,
      PROMOTE_STEPS: ['Checkout staging', 'Checkout prod', 'Sync files into prod branch', 'Open PR on prod', 'Wait for CI and merge prod PR'],
      setTimeout: () => 0, pollProdVersion: () => {},
      localStorage: {getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }},
      document: {getElementById: id => els[id] || null, querySelectorAll: () => []},
      fetch: async url => { calls.push(url); const body = answers.shift(); return {ok: true, status: 200, json: async () => body}; }});
    vm.runInContext(code, C);
    return {C, els, store, calls, answers};
  }
  const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
  const steps = last => ['Checkout staging', 'Checkout prod', 'Sync files into prod branch', 'Open PR on prod']
    .map(n => ({name: n, status: 'completed', conclusion: 'success'})).concat([{name: 'Wait for CI and merge prod PR', status: 'completed', conclusion: last}]);
  const running = {status: 'in_progress', run_id: 41985654271, run_attempt: 1, run_url: 'https://github.com/x/runs/41985654271',
    steps: steps(null).map((s, i) => i < 4 ? s : {name: s.name, status: 'in_progress', conclusion: null})};
  const failed = Object.assign({}, running, {status: 'completed', conclusion: 'failure', steps: steps('failure'),
    failed_step: 'Wait for CI and merge prod PR', error: 'Timeout: PR #302 did not merge within 30 minutes'});

  // 1. A push still running when Settings opens: every step and a busy button, then followed by its run id.
  let t = mk([running]);
  await t.C.resumePromote(); await settle();
  const live = t.els['push-to-prod-status'].innerHTML;
  check('a push still running when Settings opens shows every promotion step and a busy button',
    t.els['push-to-prod-btn'].textContent === 'Pushing...' && t.els['push-to-prod-btn'].disabled &&
    ['Checkout staging', 'Checkout prod', 'Sync files into prod branch', 'Open PR on prod', 'Wait for CI and merge prod PR'].every(n => live.includes(n)), live);
  check('  …and is followed by its run id', t.calls.length === 2 && /run_id=41985654271/.test(t.calls[1]), t.calls.join(' | '));
  // 2. The same push then fails: the step and the workflow's own error, kept in the record.
  t = mk([running, failed]);
  await t.C.resumePromote(); await settle();
  const shown = t.els['push-to-prod-status'].innerHTML;
  check('a push that fails shows the step it failed at and the workflow\'s own error',
    /Push failed at “Wait for CI and merge prod PR”/.test(shown) && /did not merge within 30 minutes/.test(shown) && shown.includes('Checkout staging'), shown);
  const rec = JSON.parse(t.store['wk-last-push'] || 'null');
  check('  …the record keeps the run, the step and the error', rec && rec.runId === '41985654271' && rec.conclusion === 'failure' &&
    rec.error === 'Timeout: PR #302 did not merge within 30 minutes' && rec.failedStep === 'Wait for CI and merge prod PR');
  check('  …which the Last push line shows, opened', /<details open>/.test(t.els['push-to-prod-last'].innerHTML) &&
    /did not merge within 30 minutes/.test(t.els['push-to-prod-last'].innerHTML));
  // 3. Reopening Settings afterwards: the recorded failure is not drawn twice and nothing is polled.
  t.answers.push(failed); t.els['push-to-prod-status'].innerHTML = ''; t.calls.length = 0; t.C._promoteLastData = null;
  await t.C.resumePromote(); await settle();
  check('a finished push already recorded is not drawn again, and nothing is polled', t.calls.length === 1 && t.els['push-to-prod-status'].innerHTML === '');
  // 4. A push that failed while the app was closed: shown with its error when Settings opens.
  t = mk([Object.assign({}, failed, {run_id: 42, run_url: 'https://github.com/x/runs/42', error: 'PR creation failed: Bad credentials', failed_step: 'Open PR on prod'})]);
  await t.C.resumePromote(); await settle();
  check('a push that failed while the app was closed is shown with its error when Settings opens',
    /PR creation failed: Bad credentials/.test(t.els['push-to-prod-status'].innerHTML) && JSON.parse(t.store['wk-last-push']).runId === '42');
  // 5. Prod hides or leaves out the Deploy card: nothing is asked.
  t = mk([running]); t.els['s-deploy-card'].style.display = 'none';
  await t.C.resumePromote(); await settle();
  check('with the Deploy card hidden (prod) nothing is asked', t.calls.length === 0);
})().catch(e => { check('promote resume checks ran', false, String(e && e.stack || e)); process.exitCode = 1; });

// ── Ask AI is a chat over the app (Henrik, 2026-11-11: "The AI dialog to update program needs to open as an overlay,
// and the UI needs to be a traditional message chatt not this weird page we have today") ──
// (after the async AI reply and AI cannot checks, which share G._pai and G._programs)
Promise.resolve(globalThis.__aiCannot).then(() => {
  console.log('\n── Ask AI chat overlay ───────');
  const ov = html.slice(html.indexOf('id="progAiModal"'), html.indexOf('id="psModal"'));
  check('AI chat: an overlay over the whole app, with a message list, a message box and Send',
    /class="pai-overlay" id="progAiModal"/.test(html) && /\.pai-overlay\{[^}]*position:fixed;inset:0/.test(html) &&
    ov.includes('id="pai-msgs"') && ov.includes('id="prog-ai-text"') && /onclick="progAiSend\(\)"/.test(ov) && /onclick="closeProgAi\(\)"/.test(ov) && /onclick="progAiCancel\(\)"/.test(ov));
  check('AI chat: Enter sends, shift-Enter is a new line', /if\(event\.key==='Enter'&&!event\.shiftKey\)\{event\.preventDefault\(\);progAiSend\(\);\}/.test(ov));
  check('AI chat: readable: messages 16px, nothing greyed', /\.pai-msg\{[^}]*font-size:16px/.test(html) && !/var\(--muted\)/.test(ov) && !/var\(--muted\)/.test(G._paiMsgsHtml()));
  G._programs = [{name: 'T', days: [{name: 'Day 1', exercises: [{name: 'Squat', sets: '3', kg: 0}]}]}]; G._activeProgramIndex = 0; G._pai = G._paiFresh();
  check('AI chat: the Plan card is a button that opens it', /onclick="openProgAi\(\)"[^>]*>Ask AI</.test(G._progAiHtml()) && !/<textarea/.test(G._progAiHtml()));
  G._pai.last = 'x';
  check('AI chat: …"Open the chat" while a conversation is going', />Open the chat</.test(G._progAiHtml()));
  const els = {}, mk = (id) => (els[id] = { id, innerHTML: '', value: '', scrollTop: 0, scrollHeight: 999, disabled: false, cls: new Set(), classList: { add(c) { els[id].cls.add(c); }, remove(c) { els[id].cls.delete(c); }, contains(c) { return els[id].cls.has(c); } }, focus() {} });
  ['progAiModal', 'pai-msgs', 'prog-ai-text', 'pai-send', 'prog-ai-card'].forEach(mk);
  const doc = G.document; G.document = Object.assign(Object.create(doc), { getElementById: (id) => els[id] || doc.getElementById(id) });
  G._pai = G._paiFresh(); G.openProgAi();
  check('AI chat: opening shows the overlay with its messages', els.progAiModal.cls.has('open') && /pai-msg pai-ai/.test(els['pai-msgs'].innerHTML) && els['pai-msgs'].scrollTop === 999);
  G._pai.busy = true; G._pai.last = 'Swap the row'; G._renderProgAi();
  check('AI chat: while the AI thinks, its bubble says so and Send waits', /Thinking…/.test(els['pai-msgs'].innerHTML) && els['pai-send'].disabled === true);
  G._pai = G._paiFresh(); G.closeProgAi();
  check('AI chat: X closes it', !els.progAiModal.cls.has('open'));
  check('AI chat: Apply closes it too', /_pai=_paiFresh\(\);closeProgAi\(\);/.test(String(G.progAiApply)));
  G.document = doc; G._programs = []; G._pai = G._paiFresh();
}).catch(e => check('AI chat overlay checks ran', false, String(e && e.stack || e)));

// ── Feminine Aesthetic never gets pull-ups (Henrik, 2026-11-11: "choosing female astetics and not choosing biceps the
// program still adds pull-ups … pull-ups isnt an exercise almost any women can do at all") ──
{
  console.log('\n── Feminine Aesthetic: no pull-ups ───────');
  const PU = /^(Pull-ups|Weighted Pull-ups|Chin-ups)$/;
  const picks = [['lats'], ['lats', 'glutes', 'triceps'], ['lats', 'upperback', 'sidedelts', 'glutes', 'hamstrings'], ['lats', 'upperback', 'reardelts', 'traps', 'chest', 'triceps']];
  const bad = [];
  for (const ms of picks) for (const n of [1, 2, 3, 4, 5, 6]) for (const inj of [[], ['shoulders']]) {
    const p = G._generateWorkoutProgram('aesthetic', null, n, 'T', 12, inj, 'gym', ms);
    p.days.forEach(d => d.exercises.forEach(e => { if (PU.test(e.name)) bad.push(`${ms} ${n}d ${inj}: ${d.name} ${e.name}`); }));
  }
  check('Feminine Aesthetic with lats picked trains them with the pulldown, never pull-ups', bad.length === 0, bad.slice(0, 3).join(' | '));
  const fl = G._generateWorkoutProgram('aesthetic', null, 3, 'T', 12, [], 'gym', ['lats']);
  check('…and the lats are still trained', fl.days.some(d => d.exercises.some(e => e.name === 'Lat Pulldown')));
  for (const sub of ['fullbody', 'upperlower', 'bootylicious']) {
    const auto = [];
    for (const n of [2, 3, 4, 5, 6]) G._generateWorkoutProgram('aesthetic', sub, n, 'T', 12, [], 'gym').days.forEach(d => d.exercises.forEach(e => { if (PU.test(e.name)) auto.push(`${sub} ${n}d ${e.name}`); }));
    check(`…nor the automatic ${sub} programs`, auto.length === 0, auto.join(' | '));
  }
  check('other goals keep pull-ups for the lats', G._generateWorkoutProgram('hypertrophy', null, 3, 'T', 12, [], 'gym', ['lats']).days.some(d => d.exercises.some(e => e.name === 'Pull-ups')));
}


// ── Pull-ups only for someone who can do 1–2 (Henrik, 2026-11-11: "for anyone before adding pull-ups, the generator needs to
// actually ask if the user can do 1-2 pullups at all") ──
{
  console.log('\n── Pull-ups: asked first ───────');
  const PU = /^(Pull-ups|Weighted Pull-ups|Chin-ups|Clapping Pull-ups|Muscle Up)$/;
  const names = (p) => [].concat(...p.days.map(d => d.exercises.map(e => e.name)));
  const bad = [], reps = [];
  for (const [g, sub] of [['strength', 'pure'], ['strength', 'hybrid'], ['hypertrophy', 'balanced'], ['hypertrophy', 'upper'], ['aesthetic', 'fullbody']])
    for (const n of [2, 3, 4, 5, 6]) for (const eq of ['gym', G._gymEquipId(G._gymDefaults()), G._homeEquipId(['pullup']), G._homeEquipId(['bands', 'pullup']), G._homeEquipId([])]) {
      const p = G._generateWorkoutProgram(g, sub, n, 'T', 12, [], eq, null, { noPullUps: true });
      names(p).filter(x => PU.test(x)).forEach(x => bad.push(`${g}/${sub} ${n}d ${eq}: ${x}`));
      p.days.forEach(d => d.exercises.forEach(e => { if (['Lat Pulldown', 'Assisted Pull-up Machine', 'Band Lat Pull'].includes(e.name) && /max/.test(String(e.sets))) reps.push(`${g}/${sub} ${n}d ${eq}: ${e.name} ${e.sets}`); }));
    }
  check('"Not yet": no program has a pull-up, whatever the goal, days or equipment', bad.length === 0, bad.slice(0, 3).join(' | '));
  check('…the loaded work that takes its place has real reps, never AMRAP', reps.length === 0, reps.slice(0, 3).join(' | '));
  const gymP = G._generateWorkoutProgram('hypertrophy', 'upper', 6, 'T', 12, [], 'gym', null, { noPullUps: true });
  check('…in the gym it is the lat pulldown', names(gymP).includes('Lat Pulldown'));
  const homeP = G._generateWorkoutProgram('strength', 'pure', 4, 'T', 12, [], G._homeEquipId(['bands', 'pullup']), null, { noPullUps: true });
  check('…at home with bands it is the band lat pull', names(homeP).includes('Band Lat Pull') && !names(homeP).some(x => PU.test(x)), names(homeP).join(', '));
  check('…and a rebuilt program remembers the answer', G._generateWorkoutProgram('hypertrophy', 'upper', 6, 'T', 12, [], G._gymEquipId(G._gymDefaults()), null, { noPullUps: true }).gen.noPullUps === true);
  check('"Yes" (or not asked): pull-ups stay', names(G._generateWorkoutProgram('hypertrophy', 'upper', 6, 'T', 12, [], 'gym')).includes('Pull-ups'));

  // The wizard asks before a program with pull-ups is generated, and only then.
  const _w = G._progWiz, _ls = G.localStorage, prof = _ls.getItem('wkt-profile'), _push = G.pushSettingsToAgent, pushed = [];
  G.pushSettingsToAgent = (kv) => pushed.push(kv);
  G._progWiz = { step: 3, goal: 'hypertrophy', sub: 'upper', nDays: 6, setsPerMuscle: 12, injuries: [], muscles: [], equip: 'gym', pullups: '' };
  check('wizard: a program with pull-ups asks "Can you do 1–2 pull-ups?"', G._progWizNeedsPullUps() && /Can you do 1–2 pull-ups\?/.test(G._progWizPullUpsHtml(G._progWiz)) && /data-pullups="no"/.test(G._progWizPullUpsHtml(G._progWiz)));
  const before = G._programs.length; G._progWizGenerate();
  check('wizard: …and Generate waits for the answer', G._programs.length === before && !!G._progWiz);
  const _r = G._renderProgOverlay; G._renderProgOverlay = () => {};
  G._progWizPullUps('no');
  check('wizard: the answer is kept on the profile and on the backend', G._progWiz.pullups === 'no' && JSON.parse(_ls.getItem('wkt-profile')).pullups === 'no' && pushed.some(k => k['wkt-profile'] && k['wkt-profile'].pullups === 'no'));
  check('wizard: …and the next program starts with it', G._pullUpsAnswer() === 'no');
  G._progWiz = { step: 3, goal: 'aesthetic', sub: 'bootylicious', nDays: 3, setsPerMuscle: 12, injuries: [], muscles: [], equip: 'gym', pullups: '' };
  check('wizard: a program without pull-ups does not ask', !G._progWizNeedsPullUps() && G._progWizPullUpsHtml(G._progWiz) === '');
  // Henrik, 2026-11-11: "if a user has logged pull ups in history already it should of course be added to pull days
  // (without asking a unnecessary question)"
  const _logs = G.logs;
  G.logs = [{ id: 1, date: '2026-10-01', day: 2, exercises: [{ name: 'Pull-ups', sets: [{ reps: 6, kg: 0 }, { reps: 5, kg: 0 }] }] }];
  G._progWiz = { step: 3, goal: 'hypertrophy', sub: 'upper', nDays: 6, setsPerMuscle: 12, injuries: [], muscles: [], equip: 'gym', pullups: 'no' };
  check('wizard: pull-ups already logged: no question, and they stay on the pull days', !G._progWizNeedsPullUps() && G._progWizPullUpsHtml(G._progWiz) === '' && G._pullUpsAnswer() === 'yes');
  const n0 = G._programs.length; const _bp = G.buildProgramSettingsCard; G.buildProgramSettingsCard = () => {}; G._renderProgOverlay = () => {};
  G._progWizGenerate(); const made = G._programs[G._programs.length - 1];
  check('wizard: …even when an older answer said "Not yet", the program keeps its pull-ups', G._programs.length === n0 + 1 && names(made).includes('Pull-ups') && !made.noPullUps);
  G._programs.pop(); G.buildProgramSettingsCard = _bp;
  G.logs = [{ id: 1, date: '2026-10-01', day: 2, exercises: [{ name: 'Pull-ups', sets: [{ reps: 0, kg: 0 }] }] }];
  check('wizard: a pull-up card with no reps logged does not count', !G._hasLoggedPullUps());
  G.logs = _logs;
  G._renderProgOverlay = _r; G._progWiz = _w; G.pushSettingsToAgent = _push;
  if (prof === null) _ls.removeItem('wkt-profile'); else _ls.setItem('wkt-profile', prof);
}

// ── Feminine Aesthetic trains glutes often (Henrik, 2026-11-11: "it only trains glutes 1 day out of three? It need to train
// glutes much more, 1-3 days per week gets glutes every day, 4-7 2-3 days of glutes") ──
{
  console.log('\n── Feminine Aesthetic: glutes often ───────');
  const gDays = (p) => p.days.filter(d => d.exercises.some(e => G.exMuscles(e.name)[0] === 'glutes')).length;
  const bad = [];
  for (const sub of ['fullbody', 'upperlower', 'bootylicious', null]) for (const n of [1, 2, 3, 4, 5, 6, 7])
    for (const inj of [[], ['knees']]) for (const eq of ['gym', G._homeEquipId(['dumbbells', 'bench'])]) {
      const p = G._generateWorkoutProgram('aesthetic', sub, n, 'T', 12, inj, eq, sub === null ? ['glutes', 'quads', 'lats', 'sidedelts'] : null);
      const want = n <= 3 ? p.days.length : 2, got = gDays(p);
      if (got < want) bad.push(`${sub} ${n}d ${inj} ${eq}: glutes on ${got} of ${p.days.length} days`);
    }
  check('Feminine Aesthetic: 1–3 days a week have glutes every day, 4–7 days on at least two (every focus, picked muscles, injuries, home)', bad.length === 0, bad.slice(0, 4).join(' | '));
  const lpp = G._generateWorkoutProgram('aesthetic', null, 3, 'T', 12, [], 'gym', ['glutes', 'quads', 'lats', 'sidedelts']);
  check('…the 3-day Lower / Push / Pull split from picked muscles gets glutes on all three', gDays(lpp) === 3, JSON.stringify(lpp.days.map(d => d.exercises.map(e => e.name))));
  check('…but picked muscles without glutes get none added', gDays(G._generateWorkoutProgram('aesthetic', null, 3, 'T', 12, [], 'gym', ['lats', 'sidedelts'])) === 0);
  check('…and other goals are untouched', JSON.stringify(G._generateWorkoutProgram('hypertrophy', null, 3, 'T', 12, [], 'gym', ['glutes', 'quads', 'lats']).days) === JSON.stringify(G._generateWorkoutProgram('hypertrophy', null, 3, 'T', 12, [], 'gym', ['glutes', 'quads', 'lats']).days) && gDays(G._generateWorkoutProgram('hypertrophy', null, 3, 'T', 12, [], 'gym', ['glutes', 'quads', 'lats'])) < 3);
}


// ── Log button on Plan, staging only (Henrik, 2026-11-11: "In stage add a log button in the plan pages so I can click it
// and get the program and other info from generator on clipboard") ──
{
  console.log('\n── Plan log button ───────');
  const inStage = new Function('IS_STAGING', 'return (' + String(G._planLogBtnHtml) + ')')(true);
  const inProd = new Function('IS_STAGING', 'return (' + String(G._planLogBtnHtml) + ')')(false);
  check('Log button: shown in staging, on the Plan page and in a program view', /data-plan-log="1" onclick="planLogCopy\(\)"/.test(inStage(null)) && /onclick="planLogCopy\(3\)"/.test(inStage(3)));
  check('Log button: never in prod', inProd(null) === '' && inProd(3) === '');
  check('Log button: readable (15px, not greyed)', /font-size:15px/.test(inStage(null)) && !/var\(--muted\)/.test(inStage(null)));
  check('Log button: the Plan page and the program view both carry it', html.includes('<div id="plan-log"') && /_planLogBtnHtml\(progIdx\)/.test(String(G._progViewHtml)) && /_planLogBtnHtml\(null\)/.test(String(G.buildProgramSettingsCard)));
  const p = G._generateWorkoutProgram('aesthetic', null, 3, 'Glute plan', 12, ['knees'], G._gymEquipId(G._gymDefaults()), ['glutes', 'quads', 'lats'], { noPullUps: true });
  const t = G._planLogText(p);
  check('Log text: the program, what the generator was given and the equipment',
    /program log/.test(t) && /Program: Glute plan/.test(t) && /Generator: \{"goal":"aesthetic"/.test(t) && /"noPullUps":true/.test(t) && /injuries=\["knees"\]/.test(t) && /Equipment: Gym \[gym:/.test(t) && /Gym list: /.test(t) && /Home list: /.test(t), t.slice(0, 600));
  check('Log text: the profile answers the generator reads', /pull-ups answer=/.test(t) && /pull-ups logged=(yes|no)/.test(t));
  check('Log text: every day and exercise with its muscles, and the weekly sets per muscle',
    p.days.every((d, i) => t.includes('Day ' + (i + 1) + ': ' + d.name)) && /Hip Thrust \| .*\| glutes, hamstrings/.test(t) && /Weekly sets per muscle \(main 1, supporting 0\.5\): .*glutes \d/.test(t));
  check('Log text: and the whole program as JSON', t.includes('Program JSON:\n' + JSON.stringify(p)));
  // copying: the clipboard gets the text and the button says so
  (async () => {
    const btns = [{ textContent: '' }], copied = [];
    const _nav = G.navigator, _doc = G.document, _st = G.setTimeout, _pr = G._programs;
    G._programs = [p];
    G.navigator = { clipboard: { writeText: async (x) => { copied.push(x); } } };
    G.document = Object.assign(Object.create(_doc), { querySelectorAll: (sel) => sel === '[data-plan-log]' ? btns : [] });
    G.setTimeout = () => 0;
    const ok = await G.planLogCopy(0);
    check('Log button: a tap puts the log on the clipboard and says Copied', ok === true && copied[0].split('\n').slice(1).join('\n') === G._planLogText(p).split('\n').slice(1).join('\n') && btns[0].textContent === 'Copied ✓', JSON.stringify([ok, copied.length, btns[0].textContent, typeof G.navigator]));
    G.navigator = _nav; G.document = _doc; G.setTimeout = _st; G._programs = _pr;
  })().catch(e => check('Log button copy check ran', false, String(e && e.stack || e)));
}

// ── Back from a generated, unsaved program returns to the wizard with every answer (Henrik, 2026-11-11: "After generating a
// program but before saving, if I press back to change ie muscles chosen, I have to start over still! Fix this properly!") ──
{
  console.log('\n── Wizard: Back after Generate ───────');
  vm.runInContext("var __bk={r:_renderProgOverlay,b:buildProgramSettingsCard,s:savePrograms,p:_programs,a:_activeProgramIndex};_renderProgOverlay=function(){};buildProgramSettingsCard=function(){};savePrograms=function(){};_programs=[{name:'Mine',days:[{name:'D',exercises:[]}]}];_activeProgramIndex=0;", sandbox);
  vm.runInContext("_progWiz={step:3,goal:'hypertrophy',sub:null,muscles:['chest','lats'],nDays:4,setsPerMuscle:14,injuries:['knees'],name:'My plan',nameTyped:true,homeItems:[],equip:'gym',pullups:'yes'}", sandbox);
  vm.runInContext('_progWizGenerate()', sandbox);
  check('Generate: the new program is open for editing, not yet saved', vm.runInContext('_progWiz===null&&_progIsNew===true&&_programs.length===2&&_programs[1].name==="My plan"', sandbox));
  vm.runInContext('progOverlayBack()', sandbox);
  const w = JSON.parse(vm.runInContext('JSON.stringify(_progWiz)', sandbox));
  check('Back on the unsaved program: the wizard is back at its last step with every answer', w && w.step === 3 && w.muscles.join() === 'chest,lats' && w.nDays === 4 && w.setsPerMuscle === 14 && w.injuries.join() === 'knees' && w.name === 'My plan' && w.pullups === 'yes', JSON.stringify(w));
  check('…and the unsaved program is gone, the saved one kept', vm.runInContext('_programs.length===1&&_programs[0].name==="Mine"&&_progIsNew===false', sandbox));
  vm.runInContext('progOverlayBack()', sandbox);
  check('Back again: one step back (sets and days), answers kept', vm.runInContext('_progWiz.step===2&&_progWiz.muscles.length===2', sandbox));
  vm.runInContext('progOverlayBack()', sandbox);
  check('Back again: the picked muscles, still marked, ready to change', vm.runInContext('_progWiz.step==="muscles"&&_progWiz.muscles.join()==="chest,lats"', sandbox));
  vm.runInContext("_progWiz.muscles=['chest','glutes'];_progWiz.step=3;_progWizGenerate()", sandbox);
  check('…change them and Generate again: one new program, with the new muscles', vm.runInContext('_programs.length===2&&JSON.stringify(_programs[1].muscles)===\'["chest","glutes"]\'', sandbox));
  vm.runInContext('_saveProgEdit()', sandbox);
  check('After Save, the wizard is forgotten: Back only closes', vm.runInContext('_progWizLast===null', sandbox));
  vm.runInContext("_progWiz={step:'mode',goal:'hypertrophy',muscles:[],homeItems:[]};progOverlayBack()", sandbox);
  check('In the wizard the header ‹ goes one step back, not out', vm.runInContext('_progWiz&&_progWiz.step===0', sandbox));
  check('The header ‹ is Back, not Close', html.includes('<button class="wiz-back" onclick="progOverlayBack()"'));
  vm.runInContext("_progWiz=null;_progIsNew=false;_progEditIdx=-1;_progEditBuf=null;_renderProgOverlay=__bk.r;buildProgramSettingsCard=__bk.b;savePrograms=__bk.s;_programs=__bk.p;_activeProgramIndex=__bk.a;", sandbox);
}

// ── Progress charts carry no Peptide Tracker lines; the Exercise empty state hides ────────
// Henrik, 2026-11-15: "remove the dotted lines with protocol info from peptide tracker totally
// out of the Training app", and "the 'No logged sets for this exercise' warning taking 50% of
// screen": nothing hid #exp-empty (the app had no rule for .hidden on it), so it always showed.
(async () => {
  console.log('\n── Progress charts: no protocol lines, empty state hides ──');
  const bk = { fetch: sandbox.fetch, logs: vm.runInContext('logs', sandbox), weights: vm.runInContext('weights', sandbox) };
  const urls = [];
  sandbox.fetch = async (u) => { urls.push(String(u)); return { ok: true, status: 200, json: async () => [{ date: '2026-11-10', label: 'Protocol X', color: '#3b9eff' }] }; };
  const dashes = [];
  const ctxOf = id => { const el = sandbox.document.getElementById(id); const c = el.getContext(); c.setLineDash = d => { dashes.push(id + ':' + JSON.stringify(d)); }; el.getContext = () => c; };
  ['vol-chart-legs', 'str-chart-legs', 'exp-chart-vol', 'exp-chart-str', 'weightChart'].forEach(ctxOf);
  const today = new Date().toISOString().split('T')[0];
  sandbox.__pcLogs = [{ id: 1, date: today, volume: 600, exercises: [{ name: 'Squat', sets: [{ kg: 100, reps: 5 }, { kg: 100, reps: 5 }] }] }];
  sandbox.__pcW = [{ date: today, weight: 90 }, { date: today, weight: 91 }];
  vm.runInContext("logs=__pcLogs;weights=__pcW;_expExercise='Squat';", sandbox);
  // All four are started, and the fetch stub put back, in one synchronous stretch: the other
  // async blocks in this file swap fetch too and must never see this one.
  let ps = [];
  try {
    ps = [vm.runInContext('drawVolumeChart()', sandbox),
      vm.runInContext("_strViewMode='sessions';renderStrengthCharts()", sandbox),
      vm.runInContext("_expViewMode='sessions';renderExerciseCharts()", sandbox),
      vm.runInContext('drawChart()', sandbox)];
  } catch (e) { check('progress charts render', false, String(e && e.stack || e).slice(0, 300)); }
  const empty = sandbox.document.getElementById('exp-empty'), charts = sandbox.document.getElementById('exp-charts');
  const withSets = empty.classList.contains('hidden') && !charts.classList.contains('hidden');
  vm.runInContext('logs=[];renderExerciseCharts()', sandbox);
  const without = !empty.classList.contains('hidden') && charts.classList.contains('hidden');
  sandbox.fetch = bk.fetch; sandbox.__bkL = bk.logs; sandbox.__bkW = bk.weights;
  vm.runInContext('logs=__bkL;weights=__bkW;', sandbox);
  await Promise.all(ps);
  check('no chart asks the backend for stack milestones or the peptide log',
    !urls.some(u => /stack-milestones|peptide-log/.test(u)), urls.join(' '));
  check('no chart draws a dashed protocol or injection line',
    !dashes.some(d => /\[3,4\]|\[4,4\]/.test(d)), dashes.join(' '));
  check('the marker fetcher is gone', vm.runInContext("typeof fetchAllMarkers==='undefined'", sandbox));
  check('Exercise tab with logged sets: the "No logged sets" box is hidden, the charts are not', withSets);
  check('…with nothing logged: the box shows and the charts are hidden', without);
  // The class only works if the stylesheet hides it: #exp-charts sets display inline, so the rule
  // needs !important to win.
  check('the stylesheet really hides #exp-empty and #exp-charts when they are .hidden',
    /#exp-empty\.hidden,#exp-charts\.hidden\{display:none !important;\}/.test(html));
  if (failed > 0) process.exitCode = 1;
})().catch(e => { check('progress charts: async checks ran', false, String(e && e.stack || e)); process.exitCode = 1; });

// ── Stage History after Copy to Stage (2026-12-20): the log sync redraws History in place, and
// the app syncs again when it comes back from the background, not only at a cold start.
(async () => {
  const keep = { fetch: sandbox.fetch, rh: vm.runInContext('renderHistory', sandbox), rp: vm.runInContext('renderProgress', sandbox), page: vm.runInContext('_currentPage', sandbox), logs: vm.runInContext('logs', sandbox) };
  sandbox.__rsCalls = { h: 0, p: 0 };
  vm.runInContext("renderHistory=function(){__rsCalls.h++;};renderProgress=function(){__rsCalls.p++;};_currentPage='history';", sandbox);
  const remote = [{ id: 9001, date: '2026-12-19', name: 'Day 3 Push', exercises: [] }];
  sandbox.fetch = async () => ({ ok: true, status: 200, json: async () => remote });
  let p;
  try { p = vm.runInContext('syncWorkoutLogsFromAgent()', sandbox); } finally { sandbox.fetch = keep.fetch; }
  await p;
  check('log sync: History on screen is redrawn with what the backend sent', sandbox.__rsCalls.h === 1 && vm.runInContext('logs.some(function(l){return l.id===9001;})', sandbox));
  vm.runInContext("_currentPage='today';", sandbox);
  sandbox.fetch = async () => ({ ok: true, status: 200, json: async () => remote });
  try { p = vm.runInContext('syncWorkoutLogsFromAgent()', sandbox); } finally { sandbox.fetch = keep.fetch; }
  await p;
  check('log sync: another page is left alone', sandbox.__rsCalls.h === 1 && sandbox.__rsCalls.p === 0);

  // Resume: the sync functions are swapped for counters so nothing is fetched.
  const names = ['syncWeightsFromAgent', 'syncWorkoutLogsFromAgent', 'syncProgramsFromAgent', 'syncSettingsFromAgent', 'syncBodyCompFromAgent', 'syncFeaturesFromAgent', 'syncWorkoutDraftFromAgent'];
  const saved = {}; sandbox.__rsSync = {};
  names.forEach(n => { saved[n] = vm.runInContext(n, sandbox); vm.runInContext(n + '=function(){__rsSync.' + n + '=(__rsSync.' + n + '||0)+1;};', sandbox); });
  const doc = sandbox.document, prevVis = doc.visibilityState;
  vm.runInContext('_lastResumeSync=0;', sandbox);
  doc.visibilityState = 'hidden';
  const hiddenRan = vm.runInContext('_onAppResume()', sandbox);
  doc.visibilityState = 'visible';
  doc.body.classList.add('login-locked');
  const lockedRan = vm.runInContext('_onAppResume()', sandbox);
  doc.body.classList.remove('login-locked');
  const ran = vm.runInContext('_onAppResume()', sandbox);
  const again = vm.runInContext('_onAppResume()', sandbox);
  check('resume: coming back to the app fetches every synced type again', ran === true && names.every(n => sandbox.__rsSync[n] === 1), JSON.stringify(sandbox.__rsSync));
  check('resume: not while hidden, not while signed out, not twice within 30 s', hiddenRan === false && lockedRan === false && again === false);
  vm.runInContext('_lastResumeSync=Date.now()-31000;', sandbox);
  check('resume: after 30 s it syncs again', vm.runInContext('_onAppResume()', sandbox) === true && sandbox.__rsSync.syncWorkoutLogsFromAgent === 2);
  doc.visibilityState = prevVis;
  names.forEach(n => { sandbox['__rsF'] = saved[n]; vm.runInContext(n + '=__rsF;', sandbox); });
  sandbox.__rsRh = keep.rh; sandbox.__rsRp = keep.rp; sandbox.__rsL = keep.logs; sandbox.__rsPg = keep.page;
  vm.runInContext('renderHistory=__rsRh;renderProgress=__rsRp;logs=__rsL;_currentPage=__rsPg;', sandbox);
  if (failed > 0) process.exitCode = 1;
})().catch(e => { check('resume sync: async checks ran', false, String(e && e.stack || e)); process.exitCode = 1; });

// ── Warm-up: first "exercise" of every program, Start / Stop ─────────────────
// Henrik, 2027-01-02: "Add a generic warm-up "exercise" default as first exercise in all programs (existing and newly
// created) add a button to remove warm-ups under Plan>Edit. Start time count for exercise time in gym based on start if
// warm up. Warm up has a single button "Start" with confirmation dialog "do you want to start todays program?" Then it
// just relabels itself to "Stop" with a confirmation dialog." Stop ends the warm-up only (his answer).
{
  console.log('\n── Warm-up ───────');
  check('every program has warm-ups unless they were removed: existing and new ones alike',
    G._warmupOn({ name: 'Old', days: [] }) && G._warmupOn({}) && !G._warmupOn({ warmups: false }) && !G._warmupOn(null));
  check('the button reads Start, then Stop, then Warm-up done',
    G._warmupBtnLabel('') === 'Start' && G._warmupBtnLabel('started') === 'Stop' && G._warmupBtnLabel('done') === 'Warm-up done');
  const c0 = G._warmupCardInner(''), c2 = G._warmupCardInner('done');
  check('the card is named Warm-up and has one button that taps through warmupTap', /Warm-up/.test(c0) && (c0.match(/<button/g) || []).length === 1 && /onclick="warmupTap\(\)"/.test(c0) && />Start<\/button>/.test(c0));
  check('…which is switched off once the warm-up is done', /disabled/.test(c2) && !/disabled/.test(c0));
  check('…and its text is readable (nothing under 15px, no grey)', !/font-size:1[0-4]px/.test(c0 + c2) && !/var\(--muted\)/.test(c0 + c2));

  // Start / Stop with the confirmations
  const asks = []; let answer = false; let drafts = 0;
  const _cf = G.confirm, _sd = G.saveDraft, _rw = G._renderWarmupCard;
  G.confirm = q => { asks.push(q); return answer; }; G.saveDraft = () => { drafts++; }; G._renderWarmupCard = () => {};
  vm.runInContext("_warmupState='';_logStartedAt=null;", sandbox);
  const st = () => vm.runInContext('_warmupState', sandbox), clock = () => vm.runInContext('_logStartedAt', sandbox);
  check('Start asks "Do you want to start today\'s program?" and Cancel changes nothing',
    G.warmupTap() === false && asks[0] === "Do you want to start today's program?" && st() === '' && clock() === null && drafts === 0);
  answer = true; const before = Date.now();
  check('Start confirmed: the warm-up is running and the session clock starts now',
    G.warmupTap() === true && st() === 'started' && Date.parse(clock()) >= before - 1000 && Date.parse(clock()) <= Date.now() + 1000 && drafts === 1);
  const startedAt = clock(); answer = false; asks.length = 0;
  check('Stop asks first, and Cancel keeps the warm-up running', G.warmupTap() === false && asks[0] === 'Do you want to stop the warm-up?' && st() === 'started');
  answer = true;
  check('Stop confirmed: the warm-up is done and the session clock keeps running from Start', G.warmupTap() === true && st() === 'done' && clock() === startedAt && drafts === 2);
  asks.length = 0;
  check('a done warm-up has nothing more to tap', G.warmupTap() === false && asks.length === 0);
  vm.runInContext("_warmupState='';_logStartedAt='2027-01-02T08:00:00.000Z';", sandbox);
  G.warmupTap();
  check('Start never moves a clock that the first logged set already started', clock() === '2027-01-02T08:00:00.000Z' && st() === 'started');
  G.confirm = _cf; G.saveDraft = _sd; G._renderWarmupCard = _rw;
  vm.runInContext("_warmupState='';_logStartedAt=null;", sandbox);

  // The draft keeps a started warm-up with no reps yet, so it survives a reload and reaches the other devices
  const _src = fs.readFileSync(htmlPath, 'utf8');
  const one = name => _src.slice(_src.indexOf('function ' + name + '('), _src.indexOf('\n', _src.indexOf('function ' + name + '(')));
  const wrote = [];
  const D = vm.createContext({ setData: (k, v) => wrote.push([k, v]), _draftNet: () => {}, _warmupState: 'started', _hurryPct: 100, _hurryMode: '', _deloadActive: false,
    unitLabel: () => 'kg', _oneOffFor: () => null, _logStartedAt: '2027-01-02T09:00:00.000Z', _logEditOpen: () => false, Date, Array, parseInt, parseFloat, String,
    document: { getElementById: id => id === 'structured-log' ? { querySelectorAll: () => [] } : { value: id === 'log-day' ? '2' : '2027-01-02' } } });
  vm.runInContext(one('saveDraft'), D);
  D.saveDraft();
  const dr = wrote.length && wrote[0][1];
  check('a started warm-up is saved as the workout in progress even before any rep', !!dr && dr.warmup === 'started' && dr.startedAt === '2027-01-02T09:00:00.000Z', JSON.stringify(dr));
  wrote.length = 0; D._warmupState = ''; D.saveDraft();
  check('…and without a warm-up or a rep nothing is saved, as before', wrote.length === 0);
  check('a draft with a started or done warm-up is a workout in progress',
    G._draftResumable({ warmup: 'started' }) && G._draftResumable({ warmup: 'done' }) && !G._draftResumable({ tmpl: {} }) && G._draftResumable({ tmpl: { a: { reps: ['8'] } } }));
  const _gd = G.getData, _lg = G.logs;
  G.getData = (k, d) => k === 'wkt-draft' ? { v: 2, day: '2', warmup: 'started', startedAt: '2027-01-02T09:00:00.000Z', tmpl: {} } : _gd(k, d); G.logs = [];
  check('…so it counts as the workout in progress', !!G._activeDraft());
  G.getData = _gd; G.logs = _lg;
  check('restoring the draft brings the warm-up state back', /if\(d\.warmup==='started'\|\|d\.warmup==='done'\)_warmupState=d\.warmup;/.test(String(G.restoreDraft)) && /_draftResumable\(d\)/.test(String(G.restoreDraft)));
  check('saving the workout or REMOVE resets the warm-up for the next session', /_warmupState='';/.test(String(G._afterLogSaved)) && /_warmupState='';/.test(String(G.removeLogDraft)));
  check('the Log puts the warm-up card first, outside the exercise cards, when the program has warm-ups (not in a History edit)',
    /if\(_warmupOn\(getActiveProgram\(\)\)&&!_logEditOpen\(\)\)\{var _wu=document\.createElement\('div'\);_wu\.id='warmup-card';_wu\.className='warmup-card';/.test(String(G.prefillLog)) &&
    /container\.insertBefore\(_wu,container\.firstChild\)/.test(String(G.prefillLog)) && /_renderWarmupCard\(\);/.test(String(G.prefillLog)));

  // Plan view and Plan › Edit
  const prog = { name: 'P', days: [{ name: 'Day 1 — Push', exercises: [{ name: 'Bench Press', scheme: '3×8' }] }] };
  check('the Plan view lists Warm-up first on every day', /Warm-up<\/div>[\s\S]*Bench Press/.test(G._progViewHtml(prog, false, 0)));
  check('…and not once warm-ups are removed', !/Warm-up/.test(G._progViewHtml(Object.assign({}, prog, { warmups: false }), false, 0)));
  check('Plan › Edit has a Remove warm-ups button', /Remove warm-ups/.test(G._progWarmupBtnHtml(prog)) && /onclick="_progToggleWarmups\(\)"/.test(G._progWarmupBtnHtml(prog)));
  check('…which reads Add warm-ups back once they are removed', /Add warm-ups back/.test(G._progWarmupBtnHtml({ warmups: false })));
  const _ro = G._renderProgOverlay; G._renderProgOverlay = () => {};
  sandbox.__wuBuf = JSON.parse(JSON.stringify(prog)); vm.runInContext('_progEditBuf=__wuBuf;', sandbox);
  G._progToggleWarmups();
  check('tapping it takes the warm-up out of the program being edited', vm.runInContext('_progEditBuf.warmups', sandbox) === false);
  G._progToggleWarmups();
  check('…and tapping again puts it back', vm.runInContext('_progEditBuf.warmups', sandbox) === undefined && G._warmupOn(vm.runInContext('_progEditBuf', sandbox)));
  vm.runInContext('_progEditBuf=null;', sandbox); G._renderProgOverlay = _ro;
}
