// Guide page: filter the FAQ by search text and topic.
{
  const input = document.getElementById('faq-search');
  const chips = [...document.querySelectorAll('.filters .chip')];
  const items = [...document.querySelectorAll('.faq details')];
  const empty = document.getElementById('faq-empty');
  const count = document.getElementById('faq-count');
  let cat = 'all';
  const apply = () => {
    const words = input.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    let shown = 0;
    for (const it of items) {
      const text = it.textContent.toLowerCase();
      const ok = (cat === 'all' || it.dataset.cat === cat) && words.every((w) => text.includes(w) || (w.length > 4 && text.includes(w.replace(/(ies|es|s|y)$/, ''))));
      it.hidden = !ok;
      if (ok) shown++;
      if (ok && words.length) it.open = true;
    }
    empty.hidden = shown > 0;
    count.textContent = `${shown} of ${items.length} questions`;
  };
  input.addEventListener('input', apply);
  for (const c of chips) c.addEventListener('click', () => {
    cat = c.dataset.cat;
    for (const x of chips) x.setAttribute('aria-pressed', String(x === c));
    apply();
  });
  apply();
}
