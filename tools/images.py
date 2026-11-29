"""Ілюстрації сайту: ріже під потрібну пропорцію й стискає у webp кількох ширин (для srcset).

Як замінити тимчасову картинку своєю:
  1. Покладіть файл у теку art-src/ з назвою місця, напр. art-src/hero.png (png, jpg або webp; більший — краще).
  2. Запустіть із теки сайту:   python tools/images.py
Скрипт сам обріже по центру (або за фокусом нижче) і запише assets/art/<місце>-<ширина>.webp.
Нема файлу в art-src/ — бере тимчасовий кадр із гри (якщо є). Перелік місць і розміри — README.md.
"""
import glob
import io
import os
import sys
from PIL import Image

sys.stdout.reconfigure(encoding="utf-8")

SITE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GAME = os.environ.get('GAME', 'E:/lisovyi-magnat')
OUT = os.path.join(SITE, 'assets', 'art')


def frame(scene):
    """Кадр із промо-ролика гри (promo/build/<сцена>-h) — тимчасова ілюстрація."""
    fs = sorted(glob.glob(f'{GAME}/promo/build/{scene}-h/f*'))
    return fs[len(fs) // 2] if fs else None


# місце: (пропорція w/h, ширини, тимчасове джерело, фокус по вертикалі 0..1)
SLOTS = {
    'hero':          (21 / 9, [960, 1600, 2400], os.path.join(SITE, 'assets/hero-1672.webp'), 0.55),
    'path-1':        (4 / 3, [480, 800], frame('honey'), 0.5),
    'path-2':        (4 / 3, [480, 800], frame('plant'), 0.5),
    'path-3':        (4 / 3, [480, 800], frame('village'), 0.5),
    'studio':        (16 / 9, [640, 1200], None, 0.5),
    'host-yar':      (1, [256, 512], None, 0.4),
    'host-ya':       (1, [256, 512], None, 0.4),
    'host-vas':      (1, [256, 512], None, 0.4),
    'season-winter': (3, [800, 1600], frame('xmas'), 0.5),
    'season-spring': (3, [800, 1600], frame('bloom'), 0.5),
    'season-summer': (3, [800, 1600], frame('wide'), 0.6),
    'season-autumn': (3, [800, 1600], frame('forest'), 0.5),
    'ppo':           (16 / 9, [800, 1600], frame('ppo'), 0.5),
    'poster':        (16 / 9, [960, 1600], frame('title2'), 0.5),
    'og':            (1200 / 630, [1200], None, 0.5),
}


def own(slot):
    for ext in ('png', 'jpg', 'jpeg', 'webp'):
        p = os.path.join(SITE, 'art-src', f'{slot}.{ext}')
        if os.path.exists(p):
            return p
    return None


def crop(im, ratio, fy):
    w, h = im.size
    if w / h > ratio:  # зайва ширина — ріжемо боки
        nw = round(h * ratio)
        x = (w - nw) // 2
        return im.crop((x, 0, x + nw, h))
    nh = round(w / ratio)
    y = max(0, min(h - nh, round((h - nh) * fy)))
    return im.crop((0, y, w, y + nh))


def main(only=None):
    os.makedirs(OUT, exist_ok=True)
    for slot, (ratio, widths, temp, fy) in SLOTS.items():
        if only and slot not in only:
            continue
        src = own(slot) or temp
        if not src:
            print(f'{slot:14} — нема (на сторінці заглушка)')
            continue
        im = crop(Image.open(src).convert('RGB'), ratio, fy)
        for old in glob.glob(os.path.join(OUT, f'{slot}-*.webp')):
            os.remove(old)
        made = []
        for w in widths:
            w2 = min(w, im.width)
            r = im.resize((w2, round(w2 / ratio)), Image.LANCZOS)
            if slot == 'og':
                r.save(os.path.join(SITE, 'og.jpg'), quality=86, optimize=True, progressive=True)
                made.append('og.jpg')
                continue
            # завжди пишемо під заявленою шириною, щоб srcset у HTML не мінявся
            r.save(os.path.join(OUT, f'{slot}-{w}.webp'), quality=80 if w > 1000 else 82, method=6)
            made.append(f'{w}')
        print(f'{slot:14} ← {os.path.basename(src)}: {", ".join(made)}')


if __name__ == '__main__':
    main(set(sys.argv[1:]) or None)
