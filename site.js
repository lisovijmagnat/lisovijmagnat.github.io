// Дрібниці сторінки: картки людей перевертаються, міні-програвач з'являється після першого екрана.
(() => {
  'use strict';
  for (const b of document.querySelectorAll('.pcard-in')) {
    b.addEventListener('click', () => b.closest('.pcard').classList.toggle('flipped'));
  }
  // «▶ Голос» — span із role=button: Enter і пробіл, як у кнопки.
  document.addEventListener('keydown', (e) => {
    const v = e.target.closest?.('.js-voice');
    if (v && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); v.click(); }
  });
  // Перед голосом картка сама перевертається на цитату.
  document.addEventListener('click', (e) => {
    const v = e.target.closest('.js-voice');
    if (v) v.closest('.pcard')?.classList.add('flipped');
  }, true);

  const hero = document.querySelector('.hero');
  if ('IntersectionObserver' in window && hero) {
    new IntersectionObserver(([e]) => document.documentElement.classList.toggle('past-hero', !e.isIntersecting), { rootMargin: '-40% 0px 0px 0px' }).observe(hero);
  } else document.documentElement.classList.add('past-hero');
})();

// 20.12: етапи «від сокири до лісгоспу» й вкладки господарства.
(() => {
  'use strict';
  const st = document.querySelector('.js-stages');
  if (st) {
    const dots = [...st.querySelectorAll('.stage-dots button')], img = st.querySelector('.js-stage-img');
    let cur = 0;
    const show = (i) => {
      cur = (i + dots.length) % dots.length;
      const d = dots[cur].dataset;
      img.classList.add('fade');
      const n = new Image();
      n.src = `assets/shots/${d.img}-1600.webp`;
      n.decode().catch(() => {}).finally(() => {
        img.srcset = `assets/shots/${d.img}-800.webp 800w, assets/shots/${d.img}-1600.webp 1600w`;
        img.src = n.src; img.alt = d.h; img.classList.remove('fade');
      });
      st.querySelector('.js-stage-h').textContent = d.h;
      st.querySelector('.js-stage-p').textContent = d.p;
      st.querySelector('.js-stage-n').textContent = `${cur + 1} / ${dots.length}`;
      dots.forEach((b, k) => (k === cur ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current')));
    };
    dots.forEach((b, k) => b.addEventListener('click', () => show(k)));
    st.querySelector('.js-stage-prev').addEventListener('click', () => show(cur - 1));
    st.querySelector('.js-stage-next').addEventListener('click', () => show(cur + 1));
    // Гортання пальцем по знімку.
    let x0 = null;
    const view = st.querySelector('.stage-view');
    view.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    view.addEventListener('touchend', (e) => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 40) show(cur + (dx < 0 ? 1 : -1)); x0 = null; });
  }
  for (const list of document.querySelectorAll('.js-tabs')) {
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    const pick = (t) => {
      for (const o of tabs) {
        const on = o === t;
        o.setAttribute('aria-selected', String(on)); o.tabIndex = on ? 0 : -1;
        document.getElementById(o.getAttribute('aria-controls')).hidden = !on;
      }
    };
    tabs.forEach((t, k) => {
      t.addEventListener('click', () => pick(t));
      t.addEventListener('keydown', (e) => {
        const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (d) { const n = tabs[(k + d + tabs.length) % tabs.length]; pick(n); n.focus(); }
      });
    });
  }
})();
