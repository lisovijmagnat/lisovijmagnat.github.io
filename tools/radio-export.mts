// Вивантаження даних «Радіо Товстолісся FM» з гри для сайту.
// Запуск (з теки сайту): node tools/radio-build.mjs  — він викликає цей файл через tsx гри.
// Бере лише тексти, тривалості й налаштування; новин, прив'язаних до стану гри, на сайті нема.
import { pathToFileURL } from 'node:url';
const GAME = process.env.GAME ?? 'E:/lisovyi-magnat';
const imp = (p: string) => import(pathToFileURL(`${GAME}/src/game/config/${p}`).href);
const { RADIO_LINES, INTERVIEWS, SHOWS, SONG_FILES } = await imp('radioLines.ts');
const { SONGS, GUESTS, RADIO } = await imp('radio.ts');
const { HIT_LINES } = await imp('hitparad.ts');
const { RADIO_DURATIONS } = await imp('radioDurations.ts');
process.stdout.write(JSON.stringify({ RADIO_LINES, INTERVIEWS, SHOWS, SONG_FILES, SONGS, GUESTS, RADIO, HIT_LINES, RADIO_DURATIONS }));
