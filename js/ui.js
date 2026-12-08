// Minimal DOM helpers.

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function mount(root, ...children) {
  root.replaceChildren();
  append(root, children);
}

export function toast(msg, kind = '') {
  const t = h('div', { class: `toast ${kind}` }, msg);
  document.body.append(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 2600);
}

/** Simple modal. `build(close)` returns content. Resolves with whatever close() is given. */
export function modal(build) {
  return new Promise((resolve) => {
    const close = (v) => { back.remove(); resolve(v); };
    const back = h('div', { class: 'modal-back', onclick: (e) => { if (e.target === back) close(); } },
      h('div', { class: 'modal' }, build(close)));
    document.body.append(back);
    const first = back.querySelector('input, select, textarea');
    if (first) setTimeout(() => first.focus(), 50);
  });
}

export function confirmBox(message, okLabel = 'OK', danger = false) {
  return modal((close) => [
    h('p', {}, message),
    h('div', { class: 'row end' },
      h('button', { class: 'btn ghost', onclick: () => close(false) }, 'Cancel'),
      h('button', { class: `btn ${danger ? 'danger' : 'primary'}`, onclick: () => close(true) }, okLabel)),
  ]);
}

export function numberInput(value, onChange, attrs = {}) {
  return h('input', {
    type: 'number', inputmode: 'decimal', value: value ?? '', ...attrs,
    oninput: (e) => onChange(e.target.value === '' ? null : Number(e.target.value)),
    onfocus: (e) => e.target.select(),
  });
}

export function header(title, opts = {}) {
  return h('header', { class: 'topbar' },
    opts.back ? h('button', { class: 'icon-btn', 'aria-label': 'Back', onclick: () => history.back() }, '‹') : null,
    h('h1', {}, title),
    opts.right || null);
}
