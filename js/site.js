// Shared by every page: the mobile menu toggle and the saved light/dark theme.
{
  const KEY = 'mechanossembly:theme';
  const root = document.documentElement;
  const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const write = (v) => { try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); } catch { /* no storage */ } };
  const systemDark = () => window.matchMedia('(prefers-color-scheme: dark)').matches;

  const saved = read();
  if (saved === 'light' || saved === 'dark') root.dataset.theme = saved;

  const themeBtn = document.getElementById('theme-toggle');
  const label = () => {
    const dark = root.dataset.theme ? root.dataset.theme === 'dark' : systemDark();
    themeBtn.setAttribute('aria-pressed', String(dark));
    themeBtn.querySelector('.theme-text').textContent = dark ? 'Dark' : 'Light';
    themeBtn.setAttribute('aria-label', `Theme: ${dark ? 'dark' : 'light'}. Switch to ${dark ? 'light' : 'dark'}`);
  };
  if (themeBtn) {
    label();
    themeBtn.addEventListener('click', () => {
      const dark = root.dataset.theme ? root.dataset.theme === 'dark' : systemDark();
      root.dataset.theme = dark ? 'light' : 'dark';
      write(root.dataset.theme);
      label();
    });
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', label);
  }

  const menuBtn = document.getElementById('menu-toggle');
  const nav = document.getElementById('site-nav');
  if (menuBtn && nav) {
    const set = (open) => {
      menuBtn.setAttribute('aria-expanded', String(open));
      nav.classList.toggle('open', open);
    };
    menuBtn.addEventListener('click', () => set(menuBtn.getAttribute('aria-expanded') !== 'true'));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('open')) { set(false); menuBtn.focus(); } });
    nav.addEventListener('click', (e) => { if (e.target.closest('a')) set(false); });
  }
}
