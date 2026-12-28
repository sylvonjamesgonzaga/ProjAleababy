'use strict';
/* Phone layout. Parts are moved in the page itself, not only painted in a new spot,
   so keyboard and screen reader order always match what is on screen. */
(() => {
  const narrow = window.matchMedia('(max-width:820px)');
  const one = selector => document.querySelector(selector);

  /* Remembers where a part sits on a wide screen, then moves it for a narrow one. */
  function relocate(part, toPhone) {
    if (!part) return () => {};
    const home = document.createComment('wide-screen place');
    part.before(home);
    return phone => { if (phone) toPhone(part); else home.after(part); };
  }

  const camera = one('.studio-page .camera-shell');
  const shootButtons = one('.studio-page .booth-buttons');
  const far = one('#farPanel');
  const farShoot = one('#farShoot');
  const moves = [
    // Booth: camera first, then the shutter and "far apart". Once two people are in the
    // long-distance booth, its own shutter is the one that matters, so it goes first.
    relocate(shootButtons, part => camera.after(part)),
    relocate(far, part => { if (farShoot.hidden) shootButtons.after(part); else camera.after(part); }),
    // Scrapbook: the photos before the upload form.
    relocate(one('.memory-wall'), part => one('.memory-add').before(part)),
  ];
  const arrange = () => moves.forEach(move => move(narrow.matches));
  narrow.addEventListener('change', arrange);
  arrange();
  new MutationObserver(() => {
    if (!narrow.matches) return;
    arrange();
    if (!farShoot.hidden) camera.scrollIntoView({ behavior: 'instant', block: 'start' });
  }).observe(farShoot, { attributes: true, attributeFilter: ['hidden'] });

  const calm = () => window.matchMedia('(prefers-reduced-motion:reduce)').matches;
  const scrollTo = part => part.scrollIntoView({ behavior: calm() ? 'instant' : 'smooth', block: 'start' });

  /* Once the camera is running, bring it and its shutter into view together. */
  // Waits a moment: the camera's bottom row changes size as it starts.
  one('#cameraVideo')?.addEventListener('playing', () => setTimeout(() => {
    if (narrow.matches && !one('#cameraVideo').hidden && camera.getClientRects().length) camera.scrollIntoView({ behavior: 'instant', block: 'start' });
  }, 250));

  document.querySelectorAll('[data-jump]').forEach(button => button.addEventListener('click', () => {
    const target = one(button.dataset.jump);
    if (!target) return;
    target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
    scrollTo(target);
  }));

  /* "#main" is not a room, so the skip link moves focus without touching the address. */
  one('#skipLink')?.addEventListener('click', event => {
    event.preventDefault();
    one('#main').focus();
  });
})();
