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
