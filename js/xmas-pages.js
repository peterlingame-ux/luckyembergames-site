// 圣诞祝福语、圣诞贺卡几页：祝福语旁边的“复制”按钮
document.addEventListener('click', async (e) => {
  const b = e.target.closest('.wcopy'); if (!b) return;
  const li = b.closest('li'), t = (li.querySelector('.w') || li.querySelector('span')).textContent.trim();
  try { await navigator.clipboard.writeText(t); } catch (err) {
    const a = document.createElement('textarea'); a.value = t; a.setAttribute('readonly', ''); a.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(a); a.select();
    try { document.execCommand('copy'); } catch (e2) { /* 复制不了就算了 */ } a.remove();
  }
  if (!b.dataset.t) b.dataset.t = b.textContent;
  b.textContent = b.dataset.ok; b.classList.add('ok');
  clearTimeout(b._t); b._t = setTimeout(() => { b.textContent = b.dataset.t; b.classList.remove('ok'); }, 1400);
});
