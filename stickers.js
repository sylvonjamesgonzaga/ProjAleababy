'use strict';
/* LoveBooth stickers: one set of die-cut art used on the hero, in the decorate tray,
   on printed strips and in the confetti. No external images. */
window.LoveStickers = (() => {
  const INK='#2A1152', PINK='#FF4FA3', ROSE='#D9127E', LILAC='#A678FF', GRAPE='#6E3BDB',
    AQUA='#57DDEB', TEAL='#17A9BD', LEMON='#FFE869', GOLD='#F2B705', WHITE='#fff';
  // The white kiss-cut edge every sticker shares.
  const cut = d => `<path d="${d}" fill="${WHITE}" stroke="${WHITE}" stroke-width="13" stroke-linejoin="round" stroke-linecap="round"/>`;
  const fill = (d,color,edge,width=3) => `<path d="${d}" fill="${color}" stroke="${edge||color}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"/>`;
  const gloss = d => `<path d="${d}" fill="none" stroke="${WHITE}" stroke-width="6" stroke-linecap="round" opacity=".85"/>`;
  const face = (x,y,s=1) => `<g fill="${INK}" transform="translate(${x} ${y}) scale(${s})"><circle cx="-9" cy="-3" r="3.2"/><circle cx="9" cy="-3" r="3.2"/><path d="M-6 4C-3 9 3 9 6 4" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/></g>`;
  const circle = (x,y,r) => `M${x-r} ${y}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0z`;
  const mirror = body => `<g transform="translate(100 0) scale(-1 1)">${body}</g>`;

  const heart='M50 86C20 66 10 50 10 34 10 20 21 11 33 11 41 11 47 15 50 21 53 15 59 11 67 11 79 11 90 20 90 34 90 50 80 66 50 86z';
  const star='M50 10 61.5 36.5 90 39.5 68.5 58.5 75 87 50 72 25 87 31.500 58.500 10 39.500 38.500 36.500z';
  const sparkle='M50 4C54 34 66 46 96 50 66 54 54 66 50 96 46 66 34 54 4 50 34 46 46 34 50 4z';
  const loop='M48 48C36 28 15 18 8 26 2 36 3 64 9 73 17 80 36 68 48 56z';
  const tail='M46 56 26 90 39 87 46 96 53 62z';
  const petals=[[50,25],[74,42],[65,70],[35,70],[26,42]].map(([x,y])=>circle(x,y,18)).join('');
  const wingTop='M50 48C42 14 16 4 7 16 0 34 16 56 48 55z';
  const wingLow='M49 54C26 53 13 66 19 82 27 95 46 80 51 60z';
  const drag='M22 52C22 34 34 26 50 26 66 26 78 34 78 52V62C78 78 66 88 50 88 34 88 22 78 22 62z';
  const flame='M51 6C57 26 82 36 82 62 82 81 68 94 50 94 32 94 18 81 18 62 18 48 27 42 30 29 37 36 40 40 42 40 41 26 45 14 51 6z';

  const art = {
    heart: cut(heart)+fill(heart,PINK,ROSE)+gloss('M24 38C22 30 26 24 33 23'),
    bow: cut(loop)+mirror(cut(loop))+cut(tail)+mirror(cut(tail))
      +fill(tail,PINK,ROSE)+mirror(fill(tail,PINK,ROSE))+fill(loop,PINK,ROSE)+mirror(fill(loop,PINK,ROSE))
      +`<path d="M20 40C28 44 36 47 42 51M80 40C72 44 64 47 58 51" stroke="${ROSE}" stroke-width="4" stroke-linecap="round" fill="none"/><rect x="40" y="40" width="20" height="23" rx="8" fill="#FF86C2" stroke="${ROSE}" stroke-width="3"/>`,
    star: cut(star)+fill(star,LEMON,GOLD,7)+fill(star,LEMON,LEMON,1)+gloss('M42 42 48 28')+face(50,55),
    sparkle: cut(sparkle)+fill(sparkle,AQUA,TEAL)+gloss('M47 34C46 39 43 42 39 45'),
    flower: cut(petals)+fill(petals,'#C9A8FF',LILAC)+`<circle cx="50" cy="50" r="17" fill="${LEMON}" stroke="${GOLD}" stroke-width="3"/>`+face(50,50,.75),
    cherry: cut('M30 60C36 34 50 18 66 12M70 62C71 40 69 24 66 12')+cut(circle(29,70,18))+cut(circle(70,74,18))+cut('M66 12C78 3 92 8 96 20 84 27 72 23 66 12z')
      +`<path d="M30 56C36 34 50 18 66 12M70 60C71 40 69 24 66 12" fill="none" stroke="#2F9E6E" stroke-width="5" stroke-linecap="round"/>`
      +fill('M66 12C78 3 92 8 96 20 84 27 72 23 66 12z','#6FDDA6','#2F9E6E')+fill(circle(29,70,18),'#FF3F6E','#C4154A')+fill(circle(70,74,18),'#FF3F6E','#C4154A')
      +gloss('M20 67C20 63 23 60 27 60')+gloss('M61 71C61 67 64 64 68 64'),
    camera: cut('M16 28H24V16H50V28H84Q94 28 94 38V74Q94 84 84 84H16Q6 84 6 74V38Q6 28 16 28z')
      +`<rect x="24" y="16" width="26" height="18" rx="6" fill="${GRAPE}"/><rect x="6" y="28" width="88" height="56" rx="12" fill="#D9C8FF" stroke="${GRAPE}" stroke-width="3"/><circle cx="48" cy="57" r="21" fill="${WHITE}" stroke="${GRAPE}" stroke-width="3"/><circle cx="48" cy="57" r="13" fill="${INK}"/><circle cx="43" cy="52" r="4.500" fill="${AQUA}"/><rect x="72" y="36" width="14" height="10" rx="4" fill="${LEMON}" stroke="${GOLD}" stroke-width="2"/><circle cx="16" cy="39" r="4" fill="${PINK}"/>`,
    envelope: cut('M12 22H88Q94 22 94 28V76Q94 82 88 82H12Q6 82 6 76V28Q6 22 12 22z')
      +`<rect x="6" y="22" width="88" height="60" rx="8" fill="#FFB8DC" stroke="${ROSE}" stroke-width="3"/><path d="M8 27 50 60 92 27" fill="#FFD9EC" stroke="${ROSE}" stroke-width="3" stroke-linejoin="round"/><g transform="translate(35.500 42) scale(.29)">${fill(heart,PINK,ROSE,8)}</g>`,
    cd: cut(circle(50,50,42))+`<circle cx="50" cy="50" r="42" fill="#EDE6FF" stroke="${LILAC}" stroke-width="3"/><path d="M50 50 77 18A42 42 0 0 1 91 42z" fill="#8FEFF7"/><path d="M50 50 91 42A42 42 0 0 1 89 66z" fill="#FFB1DA"/><path d="M50 50 23 82A42 42 0 0 1 9 58z" fill="#8FEFF7"/><path d="M50 50 9 58A42 42 0 0 1 11 34z" fill="#FFF1A3"/><circle cx="50" cy="50" r="16" fill="${PINK}"/><circle cx="50" cy="50" r="6.500" fill="${WHITE}"/>`,
    butterfly: cut(wingTop)+mirror(cut(wingTop))+cut(wingLow)+mirror(cut(wingLow))
      +fill(wingTop,AQUA,TEAL)+mirror(fill(wingTop,AQUA,TEAL))+fill(wingLow,'#C9A8FF',GRAPE)+mirror(fill(wingLow,'#C9A8FF',GRAPE))
      +`<circle cx="22" cy="28" r="7" fill="${WHITE}"/><circle cx="78" cy="28" r="7" fill="${WHITE}"/><circle cx="31" cy="73" r="4.500" fill="${WHITE}"/><circle cx="69" cy="73" r="4.500" fill="${WHITE}"/><rect x="46.500" y="36" width="7" height="44" rx="3.500" fill="${INK}"/><path d="M49 38C46 28 42 24 37 22M51 38C54 28 58 24 63 22" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`,
    smile: cut(circle(50,50,40))+fill(circle(50,50,40),LEMON,GOLD)+gloss('M22 42C24 32 30 26 38 23')+face(50,52,1.7)+`<circle cx="25" cy="62" r="6" fill="#FF9BCB"/><circle cx="75" cy="62" r="6" fill="#FF9BCB"/>`,
    dragon: cut(drag)+cut('M30 34 24 10 44 26zM70 34 76 10 56 26z')+cut('M24 56C8 44 2 52 4 68 12 66 18 70 24 74zM76 56C92 44 98 52 96 68 88 66 82 70 76 74z')
      +fill('M24 56C8 44 2 52 4 68 12 66 18 70 24 74z','#FFB1DA',ROSE)+fill('M76 56C92 44 98 52 96 68 88 66 82 70 76 74z','#FFB1DA',ROSE)
      +fill('M30 34 24 10 44 26zM70 34 76 10 56 26z',LEMON,GOLD)+fill(drag,LILAC,GRAPE)
      +`<ellipse cx="50" cy="72" rx="18" ry="11" fill="#E3D2FF"/><circle cx="44" cy="70" r="2.500" fill="${INK}"/><circle cx="56" cy="70" r="2.500" fill="${INK}"/><circle cx="37" cy="50" r="6" fill="${INK}"/><circle cx="63" cy="50" r="6" fill="${INK}"/><circle cx="39" cy="48" r="2" fill="${WHITE}"/><circle cx="65" cy="48" r="2" fill="${WHITE}"/><circle cx="29" cy="62" r="4.500" fill="${PINK}"/><circle cx="71" cy="62" r="4.500" fill="${PINK}"/>`,
    flame: cut(flame)+fill(flame,'#FF6A4D','#D93B1E')+fill('M50 48C56 58 66 62 66 74 66 84 59 90 50 90 41 90 34 84 34 74 34 62 45 60 50 48z',LEMON,GOLD)
  };
  const names = { heart:'Heart', bow:'Bow', star:'Star', sparkle:'Sparkle', flower:'Flower', cherry:'Cherry',
    camera:'Camera', envelope:'Love letter', cd:'CD', butterfly:'Butterfly', smile:'Smile', dragon:'Dragon', flame:'Flame' };
  const svg = (id,size) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-9 -9 118 118"${size?` width="${size}" height="${size}"`:''}>${art[id]||art.heart}</svg>`;

  /* <i data-sticker="heart"> placeholders become inline art. */
  function paint(root=document) {
    root.querySelectorAll('[data-sticker]').forEach(el => {
      if (el.dataset.painted === el.dataset.sticker) return;
      el.innerHTML = svg(el.dataset.sticker);
      el.firstChild.setAttribute('aria-hidden','true');
      el.dataset.painted = el.dataset.sticker;
    });
  }
  /* Rasterise for canvas. Data URLs do not taint the canvas, so downloads keep working. */
  const images = new Map();
  function image(id) {
    if (!images.has(id)) images.set(id, new Promise((resolve,reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => { images.delete(id); reject(new Error('Sticker could not be drawn.')); };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg(id,480));
    }));
    return images.get(id);
  }

  /* Pointer + keyboard dragging inside a box. Positions are 0–1 of the box, so they
     survive resizing. onDrop runs when the sticker is put down. */
  function draggable(el, { box, get, set, onDrop, onPick }) {
    const clamp = n => Math.min(1,Math.max(0,n));
    let start = null;
    el.addEventListener('pointerdown', event => {
      if (event.button) return;
      const rect = box.getBoundingClientRect(), pos = get();
      start = { px:event.clientX, py:event.clientY, x:pos.x, y:pos.y, w:rect.width, h:rect.height };
      el.setPointerCapture(event.pointerId);
      el.classList.add('is-lifted');
      onPick?.();
    });
    el.addEventListener('pointermove', event => {
      if (!start) return;
      set({ x:clamp(start.x+(event.clientX-start.px)/start.w), y:clamp(start.y+(event.clientY-start.py)/start.h) });
    });
    const drop = () => { if (!start) return; start=null; el.classList.remove('is-lifted'); onDrop?.(); };
    el.addEventListener('pointerup', drop);
    el.addEventListener('pointercancel', drop);
    el.addEventListener('keydown', event => {
      const step = { ArrowLeft:[-.02,0], ArrowRight:[.02,0], ArrowUp:[0,-.02], ArrowDown:[0,.02] }[event.key];
      if (!step) return;
      event.preventDefault();
      const pos = get();
      set({ x:clamp(pos.x+step[0]), y:clamp(pos.y+step[1]) });
      onDrop?.();
    });
  }
  return { ids:Object.keys(art), names, svg, paint, image, draggable };
})();
