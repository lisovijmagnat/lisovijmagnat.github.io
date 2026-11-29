// Збирає «Радіо Товстолісся FM» для сайту з гри (E:/lisovyi-magnat):
//  1) через tsx гри читає конфіги ефіру (tools/radio-export.mts);
//  2) відбирає те, що не залежить від стану гри (без новин ринку, порад господаря тощо);
//  3) пише radio/data.json і копіює в audio/ ЛИШЕ потрібні файли (уже Opus з гри, без перекодування).
// Запуск із теки сайту:  node tools/radio-build.mjs      (GAME=інший/шлях — якщо гра не на E:)
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, writeFileSync, existsSync, statSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const GAME = process.env.GAME ?? 'E:/lisovyi-magnat';
const tsx = join(GAME, 'node_modules/.bin', process.platform === 'win32' ? 'tsx.cmd' : 'tsx');
const raw = JSON.parse(execFileSync(tsx, [join(SITE, 'tools/radio-export.mts')], { cwd: GAME, env: { ...process.env, GAME }, maxBuffer: 1 << 26, shell: process.platform === 'win32' }).toString('utf8'));
const { RADIO_LINES, INTERVIEWS, SHOWS, SONG_FILES, SONGS, GUESTS, HIT_LINES, RADIO_DURATIONS: DUR } = raw;

const files = new Set();
const dur = {};
const use = (f) => { if (!DUR[f]) throw new Error(`нема тривалості: ${f}`); files.add(f); dur[f] = DUR[f]; return f; };

// ── Пісні: усі, для яких у грі є файл.
const songs = SONGS.filter((s) => SONG_FILES.includes(s.id)).map((s) => {
  use(`radio/song_${s.id}.ogg`);
  return { id: s.id, title: s.title, ...(s.seasons ? { seasons: s.seasons } : {}), ...(s.cues ? { cues: s.cues.filter((c) => ['morning', 'day', 'evening', 'night', 'rizdvo', 'zakhysnyky'].includes(c)) } : {}) };
});

// ── Репліки Мирося й рубрик (voice/call/<id>.ogg). Без новин стану гри (news-*), порад (tip-*), дзвінків.
const keep = /^(radio-hello|radio-id-|radio-song|radio-after|radio-news|radio-interview|radio-silence|song-intro-|song-after-|life-|ad-|hist-|weather-|crime-[123]$|zhalo-(in|out|misc)-|school-(in-\d+|b\d+|t\d+)$)/; // «Школа Магната»: основи й тонкощі; секрети (school-s*) — лише в грі
const text = {};
for (const l of RADIO_LINES) {
  if (!l.voice || !keep.test(l.id)) continue;
  const f = `voice/call/${l.id}.ogg`;
  if (!DUR[f]) continue;
  if (l.id.startsWith('song-intro-') || l.id.startsWith('song-after-')) {
    const sid = l.id.replace(/^song-(intro|after)-/, '').replace(/-2$/, '');
    if (!songs.some((s) => s.id === sid)) continue;
  }
  use(f); text[l.id] = l.text;
}

// ── Розмови: інтерв'ю «Мирось у людей», «Жало», «Гаряча лінія» — лише ті, що не про стан гри. `m` — місяці (0 — січень).
const TALKS = {
  'int-tolik': 0, 'int-mykyta': 0, 'int-vitok': 0, 'int-ivanovych': 0, 'int-petro': 0,
  'int-halya': [3, 4, 5, 6, 7], 'int-nina-1': [7, 8], 'int-nina-2': [9, 10, 11, 0, 1, 2, 3, 4],
  'int-lyuda-1': [10, 11, 0, 1, 2], 'int-lyuda-2': 0, 'int-serhii-1': 0, 'int-serhii-2': 0,
  'int-oksana': 0, 'int-yavdokha': 0, 'int-vasyl-1': [11, 0, 3], 'int-vasyl-2': 0,
  'zhalo-yama': 0, 'zhalo-med': [4, 5, 6, 7, 8], 'zhalo-lisovozy': 0, 'zhalo-dzvony': 0, 'zhalo-hrechka': 0,
  'hotline-tsiny': 0, 'hotline-taksi': 0, 'hotline-molod': 0, 'hotline-svitlo': [10, 11, 0, 1, 2], 'hotline-lis': 0,
};
const talks = [...INTERVIEWS, ...SHOWS].filter((t) => t.id in TALKS && t.voice !== false).map((t) => {
  use(`radio/${t.id}.ogg`);
  return { id: t.id, guest: t.guest, ...(t.show ? { show: t.show } : {}), ...(TALKS[t.id] ? { m: TALKS[t.id] } : {}), lines: t.lines.map((l) => [l.at, l.who, l.text]) };
});

// ── Позивні, відбивки рубрик, заставки хіт-парадів.
for (const f of ['radio/song_jingle.ogg', 'radio/jingle_drive.ogg', 'radio/jingle_babky.ogg', 'radio/jingle_morning.ogg', 'radio/jingle_evening.ogg',
  'radio/sting_zhalo.ogg', 'radio/sting_rubric.ogg', 'radio/hit_yar_intro.ogg', 'radio/hit_ya_intro.ogg', 'radio/hit_vas_intro.ogg']) if (DUR[f]) use(f);

// ── Хіт-паради: усі записані репліки (уже на підкладці).
const hit = {};
for (const l of HIT_LINES) {
  const f = `radio/hit/${l.id}.ogg`;
  if (!l.voice || !DUR[f]) continue;
  use(f); hit[l.id] = l.text;
}

const guests = Object.fromEntries(Object.entries(GUESTS).map(([k, g]) => [k, g.name]));
const data = { v: 1, songs, text, talks, hit, guests, dur };
mkdirSync(join(SITE, 'radio'), { recursive: true });
writeFileSync(join(SITE, 'radio/data.json'), JSON.stringify(data));

// ── Копіюємо аудіо: audio/<шлях як у грі>. Зайве з попередніх збірок — прибираємо.
const OUT = join(SITE, 'audio');
let bytes = 0;
for (const f of files) {
  const src = join(GAME, 'public/audio', f), dst = join(OUT, f);
  mkdirSync(dirname(dst), { recursive: true });
  if (!existsSync(dst) || statSync(dst).size !== statSync(src).size) copyFileSync(src, dst);
  bytes += statSync(dst).size;
}
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
for (const p of walk(OUT)) {
  const rel = p.slice(OUT.length + 1).replaceAll('\\', '/');
  if (rel.endsWith('.ogg') && !files.has(rel) && !rel.startsWith('people/')) rmSync(p);
}
console.log(`пісень ${songs.length}, реплік ${Object.keys(text).length}, розмов ${talks.length}, хіт-парад ${Object.keys(hit).length}; файлів ${files.size}, ${(bytes / 1048576).toFixed(1)} МБ`);
