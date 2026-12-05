// 页面上的小交互：导航变底色、手机上的整屏菜单、滚动到了才显示、卡片跟着鼠标倾斜、按钮轻微吸附、每款游戏的截图轮播。
// 没有依赖。触屏设备和设了“减少动态效果”的系统上，倾斜、吸附、自动轮播都不开。
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;

  // 导航：离开顶部就加上半透明底
  const nav = $('#nav');
  const onScroll = () => nav && nav.classList.toggle('scrolled', scrollY > 24);
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  // 手机上的菜单：点右上角按钮打开整屏菜单；点任何一项、按 Esc、或窗口变宽了就关上
  const menuBtn = $('.menu-btn');
  if (nav && menuBtn) {
    const setMenu = (on) => { nav.classList.toggle('open', on); document.documentElement.classList.toggle('menu-open', on); menuBtn.setAttribute('aria-expanded', on ? 'true' : 'false'); };
    $$('nav a', nav).forEach((a, i) => { a.style.setProperty('--i', i); a.addEventListener('click', () => setMenu(false)); });
    menuBtn.addEventListener('click', () => setMenu(!nav.classList.contains('open')));
    addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });
    matchMedia('(min-width: 901px)').addEventListener('change', () => setMenu(false));
  }

  // 滚动到了才显示；同一排的元素依次出来
  const rev = $$('.reveal');
  if (reduce || !('IntersectionObserver' in window)) rev.forEach((e) => e.classList.add('in'));
  else {
    const io = new IntersectionObserver((es) => {
      es.filter((e) => e.isIntersecting).forEach((e, i) => { e.target.style.setProperty('--d', `${i * 0.08}s`); e.target.classList.add('in'); io.unobserve(e.target); });
    }, { threshold: 0.14, rootMargin: '0px 0px -6% 0px' });
    rev.forEach((e) => io.observe(e));
  }

  if (fine && !reduce) {
    // 卡片倾斜 + 高光
    $$('.tilt').forEach((el) => {
      el.addEventListener('pointermove', (e) => {
        const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        el.style.setProperty('--ry', `${(x - 0.5) * 10}deg`); el.style.setProperty('--rx', `${(0.5 - y) * 8}deg`);
        el.style.setProperty('--mx', `${x * 100}%`); el.style.setProperty('--my', `${y * 100}%`); el.style.setProperty('--lit', '1');
        el.style.transitionDuration = '.12s, .3s, .9s';
      });
      el.addEventListener('pointerleave', () => {
        el.style.transitionDuration = '';
        for (const p of ['--rx', '--ry']) el.style.setProperty(p, '0deg');
        el.style.setProperty('--lit', '0');
      });
    });
    // 按钮吸附：鼠标在按钮上时，按钮朝鼠标挪一点
    $$('[data-magnetic]').forEach((el) => {
      el.addEventListener('pointermove', (e) => {
        const r = el.getBoundingClientRect();
        el.style.setProperty('--tx', `${((e.clientX - r.left) / r.width - 0.5) * 10}px`); el.style.setProperty('--ty', `${((e.clientY - r.top) / r.height - 0.5) * 8}px`);
      });
      el.addEventListener('pointerleave', () => { el.style.setProperty('--tx', '0px'); el.style.setProperty('--ty', '0px'); });
    });
  }

  // 截图轮播：每款游戏一组样机，中间一台朝前，其余的往后退。
  // 竖屏游戏的样机左右排开；横屏游戏（容器带 land）的样机上下叠放。以后加新游戏照着写一组 .phones 就行。
  $$('.phones').forEach((box) => {
    const stage = $('.phone-stage', box), phones = $$('.phone', box), dots = $('.dots', box), land = box.classList.contains('land');
    if (!stage || !phones.length) return;
    const n = phones.length;
    let active = Math.min(n - 1, +box.dataset.start || 0), timer = 0, seen = false, held = false;
    phones.forEach((p, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-label', `Screenshot ${i + 1} of ${n}`);
      b.addEventListener('click', () => go(i, true));
      dots.appendChild(b);
      p.addEventListener('click', () => { if (i !== active) go(i, true); });
    });
    function layout() {
      const w = stage.clientWidth, h = stage.clientHeight, step = land ? h * 0.3 : Math.min(w * 0.4, phones[0].offsetWidth * 0.82);
      phones.forEach((p, i) => {
        let o = ((i - active) % n + n) % n; if (o > n / 2) o -= n;           // 相对中间那台的位置：-1、0、1，其余在背后
        const far = Math.abs(o) > 1, s = p.style;
        s.setProperty('--x', `${far || land ? 0 : o * step}px`); s.setProperty('--y', `${far || !land ? 0 : o * step}px`);
        s.setProperty('--z', `${o === 0 ? 40 : far ? -420 : -190}px`);
        s.setProperty('--ry', `${far || land ? 0 : o * -26}deg`); s.setProperty('--rx', `${far || !land ? 0 : o * 20}deg`);
        s.setProperty('--s', o === 0 ? '1' : far ? '.7' : '.86'); s.setProperty('--o', o === 0 ? '1' : far ? '0' : '.62');
        s.zIndex = String(10 - Math.abs(o) * 3); s.pointerEvents = far ? 'none' : '';
        p.classList.toggle('is-front', o === 0); p.setAttribute('aria-hidden', o === 0 ? 'false' : 'true');
      });
      $$('button', dots).forEach((b, i) => b.setAttribute('aria-selected', i === active ? 'true' : 'false'));
      phones.forEach((p, i) => { const v = $('video', p); if (!v) return; if (i === active && seen && !reduce) { const pl = v.play(); if (pl && pl.catch) pl.catch(() => {}); } else v.pause(); });  // 实机视频：转到最前面才播
    }
    function go(i) { active = ((i % n) + n) % n; layout(); restart(); }
    function restart() { clearTimeout(timer); if (!reduce && seen && !held) timer = setTimeout(() => go(active + 1), $('video', phones[active]) ? 10400 : land ? 5200 : 4600); }  // 视频那一台多停一会儿，正好放完一遍
    $('.prev', box).addEventListener('click', () => go(active - 1, true));
    $('.next', box).addEventListener('click', () => go(active + 1, true));
    box.addEventListener('pointerenter', () => { held = true; clearInterval(timer); });
    box.addEventListener('pointerleave', () => { held = false; restart(); layout(); });
    box.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') go(active - 1, true); if (e.key === 'ArrowRight') go(active + 1, true); });
    // 中间那台跟着鼠标微微转
    if (fine && !reduce) stage.addEventListener('pointermove', (e) => {
      const r = stage.getBoundingClientRect(), f = phones[active];
      f.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * (land ? 12 : 16)}deg`); f.style.setProperty('--rx', `${(0.5 - (e.clientY - r.top) / r.height) * 10}deg`);
    });
    // 手指划：竖屏样机左右划，横屏样机也按左右划（上下留给页面滚动）
    let sx = null;
    stage.addEventListener('pointerdown', (e) => { sx = e.clientX; }, { passive: true });
    stage.addEventListener('pointerup', (e) => { if (sx !== null && Math.abs(e.clientX - sx) > 40) go(active + (e.clientX < sx ? 1 : -1), true); sx = null; }, { passive: true });
    stage.style.touchAction = 'pan-y';
    if ('IntersectionObserver' in window) new IntersectionObserver(([e]) => { seen = e.isIntersecting; layout(); restart(); }, { threshold: 0.3 }).observe(stage);
    else seen = true;
    // 声音开关和点视频暂停 / 继续
    $$('.sound', box).forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); const v = $('video', b.parentNode); v.muted = !v.muted; b.setAttribute('aria-pressed', v.muted ? 'false' : 'true'); if (!v.muted) { const pl = v.play(); if (pl && pl.catch) pl.catch(() => {}); } }));
    $$('video', box).forEach((v) => v.addEventListener('click', () => { if (v.closest('.phone').classList.contains('is-front')) { if (v.paused) v.play(); else v.pause(); } }));
    addEventListener('resize', layout, { passive: true });
    layout();
  });
})();
