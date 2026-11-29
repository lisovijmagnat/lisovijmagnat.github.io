// «Радіо Товстолісся FM» на сайті — прямий ефір за справжнім годинником.
//
// Ефір однаковий для всіх відвідувачів: кожна година (за київським часом) складається з тих самих пісень і реплік,
// бо порядок рахується зерновим генератором від номера години. Двоє вкладок, два телефони — чують одне й те саме,
// з тієї самої секунди. Годинник пристрою звіряємо із заголовком Date сервера (якщо розходиться більше ніж на 3 с).
//
// Логіка — як у грі (src/ui/radio.ts, docs/radio-hitparad.md), але без новин, прив'язаних до стану гри:
// пісні під пору року й доби, Мирось (привітання, позивні, «сільське життя», рубрики), інтерв'ю «Мирось у людей»,
// «Жало», «Гаряча лінія», реклама; хіт-паради за днем тижня: ср–пт — «Топ-5 Вайбу» (Ярик), сб–нд — «Явдошина
// десятка» (баба Явдоха), у грудні–січні щовечора — «Новорічна двадцятка» (отець Василь).
// Дані — radio/data.json (tools/radio-build.mjs), звук — audio/… (вантажиться лише те, що грає).
(() => {
  'use strict';
  const HOUR = 3600_000, TZ = 'Europe/Kyiv';
  let D = null, skew = 0;

  // ── Стале «випадкове» ────────────────────────────────────────────────────────────────────────────
  /** Стале 0…1 з рядка (FNV-1a + перемішування) — як `noise` у грі (systems/hitparad.ts). */
  function noise(key) {
    let h = 2166136261;
    for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
    h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13;
    return ((h >>> 0) % 100000) / 100000;
  }
  /** Генератор mulberry32 із зерном-рядком. */
  function rng(seed) {
    let a = Math.floor(noise(seed) * 4294967296) ^ Math.floor(noise(seed + '#') * 99991);
    const f = () => {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    f.pick = (arr) => arr[Math.floor(f() * arr.length)];
    f.chance = (p) => f() < p;
    return f;
  }

  // ── Київський календар ───────────────────────────────────────────────────────────────────────────
  const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', weekday: 'short', hourCycle: 'h23' });
  const WD = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
  function kyiv(ms) {
    const p = Object.fromEntries(fmt.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
    const y = +p.year, m = +p.month - 1, d = +p.day;
    const day = Math.round(Date.UTC(y, m, d) / 864e5);
    return { y, m, d, h: +p.hour % 24, min: +p.minute, wd: WD[p.weekday], day, week: Math.floor((day + 3) / 7) };
  }
  const dayPart = (h) => (h >= 5 && h < 11 ? 'morning' : h >= 11 && h < 17 ? 'day' : h >= 17 && h < 23 ? 'evening' : 'night');
  const seasonOf = (m) => (m === 11 || m <= 1 ? 0 : m <= 4 ? 1 : m <= 7 ? 2 : 3);

  // ── Що в ефірі ───────────────────────────────────────────────────────────────────────────────────
  const WHO = {
    myros: ['Мирось', '🎙️'], yaryk: ['Ярик', '🎧'], yavdokha: ['Баба Явдоха', '🥁'], vasyl: ['Отець Василь', '⛪'],
    zoya: ['Зоя Жало', '🐝'], serhii: ['Дільничний Сергій', '👮'], kravets: ['Кравець', '🎩'], halya: ['Галя', '🍯'],
  };
  const whoName = (k) => WHO[k]?.[0] ?? D?.guests[k] ?? '';
  const whoIcon = (k) => WHO[k]?.[1] ?? '🎙️';
  const has = (id) => !!D.text[id];
  const ids = (re) => Object.keys(D.text).filter((k) => re.test(k));
  const dur = (f) => D.dur[f] ?? 6;
  const dj = (id, extra) => ({ k: 'dj', f: `voice/call/${id}.ogg`, d: dur(`voice/call/${id}.ogg`), title: 'Мирось у студії', who: 'myros', text: D.text[id], ...extra });

  const HELLO = { morning: ['radio-hello-morning', 'radio-hello-morning2'], day: ['radio-hello', 'radio-hello-day2'], evening: ['radio-hello-evening', 'radio-hello-evening2'], night: ['radio-hello-night'] };
  const SHOW_TITLE = { zhalo: 'Програма «Жало»', hotline: 'Гаряча лінія' };
  const WEATHER = { 0: ['weather-4', 'weather-6'], 1: ['weather-1', 'weather-5'], 2: ['weather-3', 'weather-5', 'weather-1'], 3: ['weather-1', 'weather-2', 'weather-5'] };
  const CHARTS = {
    yar: { title: 'Топ-5 Вайбу', host: 'yaryk', size: 5, full: 5 },
    ya: { title: 'Явдошина десятка', host: 'yavdokha', size: 10, full: 5 },
    vas: { title: 'Новорічна двадцятка', host: 'vasyl', size: 20, full: 5 },
  };
  const WINTER = new Set(['rizdvo', 'babky-shchedrivka', 'zyma', 'svitlo', 'mykola']);

  /** Хіт-парад тижня (як `chart` у грі): «голоси слухачів» тижня з минулим, пора року; у Явдохи бабки — перші. */
  function chart(id, week, m) {
    const sea = seasonOf(m);
    const votes = (x) => {
      let v = 0.65 * noise(`${id}:${week}:${x.id}`) + 0.35 * noise(`${id}:${week - 1}:${x.id}`);
      if (id === 'vas') v += WINTER.has(x.id) ? (x.cues?.includes('rizdvo') ? 2.4 : 1.2) : 0;
      else if (x.seasons?.includes(sea)) v += 0.6;
      return v;
    };
    const list = D.songs.map((x) => ({ id: x.id, v: votes(x) })).sort((a, b) => b.v - a.v).map((x) => x.id);
    if (id === 'ya') { const b = list.find((x) => x.startsWith('babky')); list.splice(list.indexOf(b), 1); list.unshift(b); }
    return list.slice(0, CHARTS[id].size);
  }
  const move = (prev, sid, pos) => { const w = prev.indexOf(sid); return w < 0 ? 'new' : w > pos ? 'up' : w < pos ? 'down' : 'same'; };
  /** Який хіт-парад о цій годині (київський час). */
  function chartAt(k) {
    if ((k.m === 11 || k.m === 0) && k.h === 19) return 'vas';
    if (k.wd >= 2 && k.wd <= 4 && (k.h === 17 || k.h === 21)) return 'yar';
    if (k.wd >= 5 && (k.h === 11 || k.h === 18)) return 'ya';
    return null;
  }
  const songTitle = (id) => D.songs.find((s) => s.id === id)?.title ?? id;

  /** Випуск хіт-параду — як `chartItems` у грі. */
  function chartItems(r, id, k, recent) {
    const c = CHARTS[id], list = chart(id, k.week, k.m), prev = chart(id, k.week - 1, k.m), out = [];
    const hitOk = (i) => !!D.hit[i];
    const say = (lid, title = c.title, who = c.host) => {
      const i = lid.includes('-final') && !lid.startsWith(id) ? lid : `${id}-${lid}`;
      if (!hitOk(i)) return false;
      const f = `radio/hit/${i}.ogg`;
      out.push({ k: 'dj', f, d: dur(f), title, who, text: D.hit[i], chart: id });
      return true;
    };
    const one = (lids, title) => { const ok = lids.filter((l) => hitOk(`${id}-${l}`)); return ok.length ? say(r.pick(ok), title) : false; };
    const variants = (pre) => [1, 2, 3, 4, 5, 6].map((n) => `${pre}-${n}`);
    const jingle = `radio/hit_${id}_intro.ogg`;
    if (D.dur[jingle]) out.push({ k: 'jingle', f: jingle, d: dur(jingle), title: c.title, chart: id });
    one(variants('in'));
    const gags = variants('gag').filter((g) => hitOk(`${id}-${g}`)).sort(() => r() - 0.5).slice(0, 2);
    const gagAt = new Map();
    for (const g of gags) { let p; do p = 2 + Math.floor(r() * (list.length - 1)); while (gagAt.has(p)); gagAt.set(p, g); }
    const againAt = id === 'ya' && r.chance(0.5) ? 6 + Math.floor(r() * 4) : -1;
    for (let pos = list.length; pos >= 1; pos--) {
      const sid = list[pos - 1], place = `${c.title} · ${pos} місце`;
      if (id === 'vas' && pos === 1 && hitOk('vas-final')) {
        say('yar-final', place, 'yaryk'); say('ya-final', place, 'yavdokha'); say('final', place);
      } else say(`pos-${pos}`, place);
      const own = `s-${sid}`;
      if (id === 'ya' && pos === 1 && sid.startsWith('babky')) one(['babky-1', 'babky-2'], place);
      else if (hitOk(`${id}-${own}`) && (id === 'vas' || r.chance(0.6))) say(own, place);
      else if (id !== 'vas') one(variants(move(prev, sid, pos - 1)), place);
      const f = `radio/song_${sid}.ogg`, full = dur(f), seek = Math.round(full * 0.3);
      const item = pos <= c.full ? { k: 'song', f, d: full, title: `${pos}. ${songTitle(sid)}`, chart: id }
        : { k: 'song', f, d: Math.min(30, full - seek), seek, title: `${pos}. ${songTitle(sid)}`, chart: id, fade: true };
      out.push(item);
      if (pos === againAt && hitOk('ya-again')) { say('again', place); out.push({ ...item }); }
      const g = gagAt.get(pos);
      if (g) say(g);
      recent.push(sid);
    }
    one(variants('out'));
    if (D.dur[jingle]) out.push({ k: 'jingle', f: jingle, d: dur(jingle), title: c.title, chart: id });
    return out;
  }

  /** Пісня під пору року, пору доби, свята; останніх кількох не повторюємо. */
  function pickSong(r, recent, k) {
    const sea = seasonOf(k.m), part = dayPart(k.h);
    const cues = new Set([part]);
    if ((k.m === 11 && k.d >= 15) || (k.m === 0 && k.d <= 19)) cues.add('rizdvo');
    if (k.m === 9 || (k.m === 7 && k.d >= 20)) cues.add('zakhysnyky');
    const fresh = D.songs.filter((x) => !recent.includes(x.id));
    const pool = fresh.length ? fresh : D.songs;
    const w = (x) => (!x.seasons && !x.cues?.length ? 1 : x.seasons?.includes(sea) || x.cues?.some((c) => cues.has(c)) ? 3 : 0.4);
    let t = r() * pool.reduce((a, x) => a + w(x), 0);
    for (const x of pool) { t -= w(x); if (t <= 0) return x; }
    return pool[0];
  }

  /** Київська північ дня `dn` (мс UTC). Зсув беремо опівдні — у дні переведення годинника доба 23 чи 25 год. */
  function dayStart(dn) {
    const noon = dn * 864e5 + 12 * HOUR, k = kyiv(noon);
    return dn * 864e5 - (Date.UTC(k.y, k.m, k.d, k.h, k.min) - noon);
  }

  /**
   * Доба ефіру — безперервний потік від київської півночі: щогодини позивний і привітання, о годині хіт-параду —
   * випуск (стартує з першого стику після :00), далі блоки — розмова чи «сільське життя», рубрика, реклама, пісня.
   * Межа лише одна — опівночі: перед нею коротке, останнє тихо стишується.
   */
  const cache = new Map();
  function day(dn, deep = true) {
    const key = `${dn}:${deep}`;
    if (cache.has(key)) return cache.get(key);
    const S = dayStart(dn), END = (dayStart(dn + 1) - S) / 1000, r = rng(`tfm:${dn}`);
    const recent = deep ? day(dn - 1, false).songs.slice(-8) : [];
    const items = [];
    let t = 0, used = new Set(), k = kyiv(S + 60_000), lastH = -1, n = 0;
    const push = (...its) => { for (const it of its) { if (!it) continue; it.at = t; items.push(it); t += it.d; } };
    const fresh = (list) => { const ok = list.filter((x) => has(x) && !used.has(x)); const x = ok.length ? r.pick(ok) : null; if (x) used.add(x); return x; };
    const sting = (f, title) => (D.dur[f] ? { k: 'jingle', f, d: dur(f), title } : null);
    const jingle = () => {
      const part = dayPart(k.h);
      const spoken = r.chance(0.4) && fresh(ids(/^radio-id-/));
      if (spoken) return dj(spoken, { k: 'jingle', title: 'Позивний' });
      const pool = ['radio/song_jingle.ogg', 'radio/jingle_drive.ogg', 'radio/jingle_babky.ogg',
        ...(part === 'morning' ? ['radio/jingle_morning.ogg', 'radio/jingle_morning.ogg'] : []),
        ...(part === 'evening' || part === 'night' ? ['radio/jingle_evening.ogg', 'radio/jingle_evening.ogg'] : [])].filter((f) => D.dur[f]);
      const f = r.pick(pool);
      return { k: 'jingle', f, d: dur(f), title: 'Позивний', text: '«Радіо Товстолісся FM»' };
    };
    const lifePool = ids(/^life-/).filter((x) => x !== 'life-rizdvo-dva' || k.m === 11 || k.m === 0);
    const talksNow = D.talks.filter((x) => !x.m || x.m.includes(k.m));
    const filler = () => {
      const x = r.chance(0.5) ? fresh(lifePool) : fresh(ids(/^(ad-|radio-id-)/));
      return x ? dj(x, x.startsWith('ad-') ? { title: 'Реклама' } : x.startsWith('radio-id') ? { k: 'jingle', title: 'Позивний' } : { title: 'Сільське життя' }) : jingle();
    };
    const chartsHere = [];
    // «Школа Магната з Миросем»: раз на 5 пісень (як RADIO.lessonEvery у грі). Уроки — основи й тонкощі — ідуть
    // перемішаним колом: жоден не повторюється, доки не прозвучать усі; порядок сталий від дня й номера кола.
    const LESSONS = ids(/^school-[bt]\d+$/);
    let songsDay = 0, lessonN = 0, lessonCycle = [];
    const lesson = () => {
      if (!LESSONS.length) return null;
      const j = lessonN % LESSONS.length;
      if (j === 0) {
        const rr = rng(`school:${dn}:${lessonN / LESSONS.length}`), prev = lessonCycle[lessonCycle.length - 1];
        lessonCycle = [...LESSONS].sort(() => rr() - 0.5);
        if (lessonCycle[0] === prev) lessonCycle.push(lessonCycle.shift()); // на стику кіл — не той самий урок двічі
      }
      lessonN++;
      return lessonCycle[j];
    };

    let guard = 0;
    while (t < END && guard++ < 3000) {
      k = kyiv(S + t * 1000 + 500);
      if (END - t < 240) { push(filler()); continue; } // перед північчю — коротке, щоб не різати пісню
      if (k.h !== lastH) { // нова година: позивний, привітання, хіт-парад
        lastH = k.h; used = new Set(); n = 0;
        push(jingle());
        const hi = fresh(HELLO[dayPart(k.h)]);
        if (hi) push(dj(hi));
        const ch = deep ? chartAt(k) : null;
        if (ch) { chartsHere.push([k.h, ch, t]); push(...chartItems(r, ch, k, recent)); continue; }
      }
      n++;
      const part = dayPart(k.h), sea = seasonOf(k.m);
      if (n % 4 === 0) push(jingle());
      if (n % 3 === 2) { // розмова
        const shows = talksNow.filter((x) => x.show && !used.has(x.id)), ints = talksNow.filter((x) => !x.show && !used.has(x.id));
        const want = r.chance(0.5) ? shows : ints, talk = r.pick(want.length ? want : shows.length ? shows : ints);
        if (talk) {
          used.add(talk.id);
          if (talk.show === 'zhalo') push(dj(fresh(ids(/^zhalo-in-/))));
          else if (!talk.show) push(dj(fresh(['radio-interview', 'radio-interview2'])));
          if (talk.show) push(sting(talk.show === 'zhalo' ? 'radio/sting_zhalo.ogg' : 'radio/sting_rubric.ogg', SHOW_TITLE[talk.show]));
          const name = D.guests[talk.guest] ?? '';
          const title = talk.show ? `${SHOW_TITLE[talk.show]}${talk.guest === 'zoya' ? '' : ` · ${name}`}` : `Мирось у людей · ${name}`;
          const f = `radio/${talk.id}.ogg`;
          push({ k: 'talk', f, d: dur(f), title, talk: talk.lines });
          if (talk.show === 'zhalo' && r.chance(0.7)) { const o = fresh(ids(/^zhalo-out-/)); if (o) push(dj(o)); }
        }
      } else { // «сільське життя»
        const many = r.chance(0.5);
        if (r.chance(0.6)) { const ni = fresh(['radio-news', 'radio-news-2', 'radio-news-3']); if (ni) push(dj(ni, { title: 'Новини Товстолісся' })); }
        for (let i = 0; i < (many ? 2 : 1); i++) { const l = fresh(lifePool); if (l) push(dj(l, { title: 'Сільське життя' })); }
        if (n % 3 === 0) { // коротка рубрика
          const kind = r.pick(['hist', 'weather', 'crime']);
          if (kind === 'weather') {
            const w = fresh(WEATHER[sea]);
            if (w) { push(sting('radio/sting_rubric.ogg', 'Коліна баби Явдохи')); if (has('weather-in')) push(dj('weather-in', { title: 'Коліна баби Явдохи' })); push(dj(w, { title: 'Коліна баби Явдохи', who: 'yavdokha' })); }
          } else {
            const x = fresh(ids(kind === 'hist' ? /^hist-/ : /^crime-/));
            if (x) { const title = kind === 'hist' ? 'Цей день у Товстоліссі' : 'Кримінальна хроніка'; push(sting('radio/sting_rubric.ogg', title)); push(dj(x, { title, who: kind === 'crime' ? 'serhii' : 'myros' })); }
          }
        }
      }
      if (part === 'morning' && k.h < 9 && n === 2) { const s = fresh(ids(/^radio-silence/)); if (s) push(dj(s)); }
      if (n % 2 === 1) { const a = fresh(ids(/^ad-/)); if (a) push(dj(a, { title: 'Реклама' })); }
      if (songsDay % 5 === 4) {
        const l = lesson();
        if (l) {
          push(sting('radio/sting_rubric.ogg', 'Школа Магната'));
          const si = fresh(ids(/^school-in-/));
          if (si) push(dj(si, { title: 'Школа Магната' }));
          push(dj(l, { title: 'Школа Магната' }));
        }
      }
      songsDay++;
      const song = pickSong(r, recent, k);
      recent.push(song.id); if (recent.length > 8) recent.shift();
      const named = r.chance(0.5) && has(`song-intro-${song.id}`) ? `song-intro-${song.id}` : fresh(['radio-song', 'radio-song-2', 'radio-song-3', 'radio-song-4']);
      if (named) push(dj(named));
      const f = `radio/song_${song.id}.ogg`;
      push({ k: 'song', f, d: dur(f), title: song.title, song: song.id });
      const own = [`song-after-${song.id}`, `song-after-${song.id}-2`].filter(has);
      const after = own.length && r.chance(0.6) ? r.pick(own)
        : r.chance(0.25) ? (song.id.startsWith('babky') ? fresh(['radio-after-babky', 'radio-after-babky2']) : null) || fresh(['radio-after', 'radio-after2', 'radio-after3']) : null;
      if (after) push(dj(after));
    }
    // Що почалося вже після півночі — викидаємо; останнє урізаємо на межі (з тихим стишенням).
    while (items.length > 1 && items[items.length - 1].at >= END) items.pop();
    const last = items[items.length - 1];
    if (last.at + last.d > END) { last.d = END - last.at; last.fade = true; }
    const res = { S, items, songs: items.filter((x) => x.k === 'song' && x.song).map((x) => x.song), charts: chartsHere };
    if (cache.size > 6) cache.clear();
    cache.set(key, res);
    return res;
  }

  /** Що в ефірі в мить `ms`. */
  function at(ms) {
    let dn = kyiv(ms).day, g = day(dn);
    if (ms < g.S) g = day(--dn); // на межі переведення годинника
    const off = (ms - g.S) / 1000;
    let lo = 0, hi = g.items.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (off < g.items[mid].at + g.items[mid].d) hi = mid; else lo = mid + 1; }
    const it = g.items[lo];
    return { dn, i: lo, it, off: off - it.at, start: g.S + it.at * 1000 };
  }
  const now = () => Date.now() + skew;
  const nextOf = (p) => {
    const g = day(p.dn);
    if (p.i + 1 < g.items.length) { const it = g.items[p.i + 1]; return { dn: p.dn, i: p.i + 1, it, start: g.S + it.at * 1000 }; }
    const g2 = day(p.dn + 1), it = g2.items[0];
    return { dn: p.dn + 1, i: 0, it, start: g2.S };
  };

  // ── Програвач ────────────────────────────────────────────────────────────────────────────────────
  const audio = new Audio();
  audio.preload = 'auto';
  const pre = new Audio(); // наступний файл — заздалегідь, щоб стик був без паузи
  pre.preload = 'auto'; pre.muted = true;
  let on = false, cur = null, loading = false, gen = 0, vol = 1;
  /** Наскільки ми позаду розкладу (с): додатне — відстаємо. */
  const lag = () => (cur ? (now() - cur.start) / 1000 - (audio.currentTime - (cur.it.seek ?? 0)) : 0);

  /**
   * Зіграти запис. `tune` — підключаємось до ефіру: стрибаємо туди, де він за годинником (у розмові — якщо до
   * початку репліки менше 4 с, то з її початку, щоб не почати з пів слова). Без `tune` — природний стик: файл грає
   * з початку, ані склада не з'їдаємо; відставання наздоганяємо потім, урізаючи хвіст пісні.
   */
  function load(p, tune = false) {
    const my = ++gen;
    cur = p; loading = true;
    audio.src = `audio/${p.it.f}`;
    audio.volume = vol;
    const go = () => {
      if (my !== gen || !on) return;
      let from = 0;
      if (tune) {
        const off = (now() - p.start) / 1000;
        if (off > p.it.d - 0.5) { advance(); return; }
        from = p.it.k === 'song' || off >= 4 ? Math.max(0, off) : 0;
      }
      const t0 = (p.it.seek ?? 0) + from;
      if (t0 > 0.05) { try { audio.currentTime = t0; } catch { /* ще не можна — гратиме з початку */ } }
      audio.play().then(() => { loading = false; }).catch(() => { loading = false; setOn(false); });
      const n = nextOf(p);
      if (pre.src !== new URL(`audio/${n.it.f}`, location.href).href) pre.src = `audio/${n.it.f}`;
      paint();
    };
    audio.addEventListener('loadedmetadata', go, { once: true });
    audio.load();
    meta();
    paint();
  }
  function advance() {
    if (!on || !cur) return;
    const n = nextOf(cur), behind = (now() - n.start) / 1000;
    // Наступне за чергою — якщо не відстали надто (вкладка спала); інакше підключаємось туди, де ефір зараз.
    if (behind > 12) load(at(now()), true); else load(n);
  }
  audio.addEventListener('ended', advance);
  audio.addEventListener('error', () => { if (on) setTimeout(advance, 800); });
  audio.addEventListener('timeupdate', () => {
    if (!on || !cur || loading) return;
    const pos = audio.currentTime - (cur.it.seek ?? 0);
    // Відстаємо — пісня закінчується раніше на стільки ж (хвіст тихо стишуємо); розмову не чіпаємо.
    const catchUp = cur.it.k === 'song' ? Math.min(Math.max(0, lag()), 20) : 0;
    const left = cur.it.d - catchUp - pos;
    if ((cur.it.fade || catchUp > 0.3) && left < 2) audio.volume = Math.max(0, vol * left / 2);
    if (left <= 0.05) advance();
  });
  // Раз на 3 с звіряємося з годинником. Дрібне відставання наздоганяють пісні; великий розсинхрон (вкладка спала,
  // пристрій гальмував) — перепідключення туди, де ефір зараз.
  setInterval(() => {
    paint();
    if (!on || !cur || loading || audio.paused) return;
    if (Math.abs(lag()) > 12) load(at(now()), true);
  }, 3000);

  function setOn(v) {
    on = v;
    document.documentElement.classList.toggle('radio-on', on);
    for (const b of document.querySelectorAll('.js-radio')) {
      b.setAttribute('aria-pressed', String(on));
      const l = b.querySelector('.js-radio-label');
      if (l) l.textContent = on ? (b.dataset.off ?? 'Вимкнути') : (b.dataset.on ?? 'Слухати радіо');
    }
    if (!on) { gen++; audio.pause(); }
    paint();
  }
  async function start() {
    if (!D) await ready;
    if (!D) return;
    if (!audio.canPlayType('audio/ogg; codecs=opus')) {
      setStatus('Цей браузер не грає Opus. Оновіть браузер (Safari з iOS 18.4, Chrome, Firefox, Edge).');
      return;
    }
    window.dispatchEvent(new CustomEvent('radio:start'));
    setOn(true);
    load(at(now()), true);
  }
  function toggle() { on ? setOn(false) : start(); }

  // ── Картинка ─────────────────────────────────────────────────────────────────────────────────────
  const $ = (s) => document.querySelectorAll(s);
  const setText = (s, v) => { for (const e of $(s)) if (e.textContent !== v) e.textContent = v; };
  function setStatus(msg) { setText('.js-radio-status', msg); }
  const KIND = { song: 'Пісня', dj: 'Говорить', jingle: 'Позивний', talk: 'Розмова' };

  function line(p, sec) {
    const it = p.it;
    if (it.talk) {
      const l = [...it.talk].reverse().find((x) => x[0] <= sec) ?? it.talk[0];
      return { who: l[1], text: l[2] };
    }
    return { who: it.who, text: it.text ?? '' };
  }
  function paint() {
    if (!D) return;
    const p = on && cur ? cur : at(now());
    const sec = on && cur && !loading ? audio.currentTime - (p.it.seek ?? 0) : (now() - p.start) / 1000;
    const l = line(p, sec);
    const it = p.it;
    const title = it.k === 'song' ? `🎵 ${it.title}` : it.title;
    setText('.js-now-title', title);
    setText('.js-now-kind', it.chart ? CHARTS[it.chart].title : KIND[it.k]);
    setText('.js-now-who', l.who ? `${whoIcon(l.who)} ${whoName(l.who)}` : it.k === 'song' ? '🎶 у студії — музика' : '📻 Радіо Товстолісся FM');
    setText('.js-now-sub', l.text ? `«${l.text.replace(/\n/g, ' ')}»` : it.k === 'song' ? 'Пісні радіо — з гри «Лісовий Магнат». Підспівуйте!' : '');
    setText('.js-now-icon', it.k === 'song' ? '🎵' : whoIcon(l.who));
    for (const b of $('.js-now-bar')) b.style.transform = `scaleX(${Math.max(0, Math.min(1, sec / it.d))})`;
    const nx = nextOf(p).it;
    setText('.js-next', nx ? `Далі: ${nx.k === 'song' ? '🎵 ' : ''}${nx.title}` : '');
    setText('.js-clock', new Intl.DateTimeFormat('uk-UA', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(now())));
  }
  function meta() {
    if (!('mediaSession' in navigator) || !cur) return;
    const it = cur.it;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: it.title, artist: 'Радіо Товстолісся FM', album: 'Лісовий Магнат',
      artwork: [{ src: 'assets/icon-256.webp', sizes: '256x256', type: 'image/webp' }],
    });
  }
  if ('mediaSession' in navigator) {
    navigator.mediaSession.setActionHandler('play', () => start());
    navigator.mediaSession.setActionHandler('pause', () => setOn(false));
    navigator.mediaSession.setActionHandler('stop', () => setOn(false));
  }

  /** Розклад хіт-парадів на сьогодні й тиждень + перші місця цього тижня з ▲▼. */
  function schedule() {
    const k = kyiv(now()), box = document.querySelector('.js-charts');
    if (!box) return;
    const DAYS = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'нд'];
    const today = [];
    for (let h = 0; h < 24; h++) { const c = chartAt({ ...k, h }); if (c) today.push([h, c]); }
    setText('.js-today', today.length ? `Сьогодні в ефірі: ${today.map(([h, c]) => `${String(h).padStart(2, '0')}:00 — «${CHARTS[c].title}»`).join(', ')}.`
      : `Сьогодні (${DAYS[k.wd]}) хіт-парадів нема — Мирось і пісні цілий день. Хіт-паради — із середи.`);
    for (const [id, c] of Object.entries(CHARTS)) {
      const el = box.querySelector(`[data-chart="${id}"] ol`);
      if (!el) continue;
      const list = chart(id, k.week, k.m), prev = chart(id, k.week - 1, k.m);
      el.innerHTML = list.slice(0, 5).map((sid, i) => {
        const mv = move(prev, sid, i), arrow = { new: '<b class="mv new">нова</b>', up: '<b class="mv up">▲</b>', down: '<b class="mv down">▼</b>', same: '<b class="mv same">=</b>' }[mv];
        return `<li><span>${songTitle(sid).replace(/</g, '&lt;')}</span>${arrow}</li>`;
      }).join('');
    }
  }

  // ── Голоси людей (картки) ────────────────────────────────────────────────────────────────────────
  const clip = new Audio();
  let clipBtn = null, resume = false;
  function stopClip() {
    clip.pause();
    if (clipBtn) { clipBtn.classList.remove('playing'); clipBtn.setAttribute('aria-pressed', 'false'); }
    clipBtn = null;
    if (resume) { resume = false; start(); }
  }
  clip.addEventListener('ended', stopClip);
  clip.addEventListener('timeupdate', () => { if (clipBtn?.dataset.to && clip.currentTime >= +clipBtn.dataset.to) stopClip(); });
  window.addEventListener('radio:start', () => { if (clipBtn) { resume = false; stopClip(); } });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.js-voice');
    if (!b) return;
    e.stopPropagation();
    if (clipBtn === b) { stopClip(); return; }
    if (clipBtn) { const r0 = resume; resume = false; stopClip(); resume = r0; }
    if (on) { resume = true; setOn(false); }
    clipBtn = b; b.classList.add('playing'); b.setAttribute('aria-pressed', 'true');
    clip.src = b.dataset.src;
    clip.currentTime = +(b.dataset.from ?? 0);
    clip.play().catch(stopClip);
  }, true);

  // ── Запуск ───────────────────────────────────────────────────────────────────────────────────────
  for (const b of $('.js-radio')) b.addEventListener('click', toggle);
  for (const r of $('.js-vol')) r.addEventListener('input', () => { vol = +r.value; audio.volume = vol; for (const o of $('.js-vol')) o.value = r.value; });

  const ready = fetch('radio/data.json').then((r) => r.json()).then((d) => {
    D = d;
    paint(); schedule();
    document.documentElement.classList.add('radio-ready');
  }).catch(() => setStatus('Радіо не завантажилось — оновіть сторінку.'));
  // Звіряємо годинник пристрою з сервером (Date — з точністю до секунди).
  fetch(location.pathname, { method: 'HEAD', cache: 'no-store' }).then((r) => {
    const d = Date.parse(r.headers.get('date') ?? '');
    if (!d) return;
    const s = d + 500 - Date.now();
    if (Math.abs(s) > 3000) skew = s;
  }).catch(() => {});

  // Для перевірки з консолі: що грає в мить ms і розклад години.
  window.tfm = { at: (ms = now()) => at(ms), day, chart, kyiv, get on() { return on; }, set skew(v) { skew = v; }, get skew() { return skew; }, lag, get cur() { return cur; }, audio, now };
})();
