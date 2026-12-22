'use strict';

/* Muse Accounts shell.
   Each account is a tab with its own isolated Electron session partition
   (persist:account-<id>), so logins never mix. The app never sees or
   stores passwords: you sign in on muse.ai inside the tab itself. */

const HOME_URL = 'https://muse.ai';
const STATE_KEY = 'muse-accounts-state-v1';
const ACCOUNT_COLORS = ['#8b5cf6', '#3b82f6', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#ef4444'];
const THEMES = [
  { id: 'dark', name: 'Dark (Chrome)', swatch: 'linear-gradient(135deg,#1f2020 50%,#3c3c3c 50%)' },
  { id: 'light', name: 'Light', swatch: 'linear-gradient(135deg,#dee1e6 50%,#ffffff 50%)' },
  { id: 'midnight', name: 'Midnight', swatch: 'linear-gradient(135deg,#0b1026 50%,#7c8cff 50%)' },
  { id: 'forest', name: 'Forest', swatch: 'linear-gradient(135deg,#12211a 50%,#10b981 50%)' },
  { id: 'system', name: 'Match system', swatch: 'linear-gradient(135deg,#1f2020 50%,#ffffff 50%)' },
];
// Hosts allowed to navigate inside a tab (Muse + sign-in providers).
// Anything else opens in the user's normal browser.
const ALLOWED_HOSTS = [
  'muse.ai', 'meta.ai', 'meta.com', 'github.com', 'facebook.com', 'instagram.com',
  'google.com', 'apple.com', 'microsoft.com', 'live.com',
];

const $ = (sel) => document.querySelector(sel);
const tabsEl = $('#tabs');
const panesEl = $('#panes');
const dividerEl = $('#divider');
const emptyEl = $('#empty-state');

function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

let state = loadState();

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STATE_KEY));
    if (saved && Array.isArray(saved.accounts)) return saved;
  } catch { /* fall through to defaults */ }
  const first = { id: uid(), name: 'Personal', color: ACCOUNT_COLORS[0] };
  return {
    accounts: [first],
    activeId: first.id,
    splitId: null,
    splitOn: false,
    focusedId: first.id,
    theme: 'dark',
    splitRatio: 0.5,
    welcomed: false,
  };
}

function saveState() {
  localStorage.setItem(STATE_KEY, JSON.stringify(state));
}

const accountById = (id) => state.accounts.find((a) => a.id === id);
const paneEls = new Map(); // accountId -> { pane, webview }

/* ---------------- Panes (one per account, created once) ---------------- */

function ensurePane(account) {
  if (paneEls.has(account.id)) return paneEls.get(account.id);

  const pane = document.createElement('section');
  pane.className = 'pane';
  pane.style.setProperty('--pane-color', account.color);
  const webview = document.createElement('webview');
  webview.setAttribute('partition', `persist:account-${account.id}`);
  webview.setAttribute('allowpopups', '');
  webview.src = HOME_URL;
  pane.appendChild(webview);
  panesEl.appendChild(pane);

  webview.addEventListener('did-stop-loading', updateNavButtons);
  webview.addEventListener('did-navigate', updateNavButtons);
  webview.addEventListener('did-navigate-in-page', updateNavButtons);
  webview.addEventListener('focus', () => focusAccount(account.id));
  pane.addEventListener('mousedown', () => focusAccount(account.id));

  // Keep sign-in + Muse navigation in-tab; send other sites to the browser.
  webview.addEventListener('will-navigate', (event) => {
    try {
      const host = new URL(event.url).hostname;
      const allowed = ALLOWED_HOSTS.some((h) => host === h || host.endsWith('.' + h));
      if (!allowed) {
        event.preventDefault();
        window.museAccounts.openExternal(event.url);
      }
    } catch { /* ignore malformed URLs */ }
  });

  const entry = { pane, webview };
  paneEls.set(account.id, entry);
  return entry;
}

/* ---------------- Rendering ---------------- */

function visibleIds() {
  if (!state.accounts.length) return [];
  if (state.splitOn && state.splitId && accountById(state.splitId) && state.splitId !== state.activeId) {
    return [state.activeId, state.splitId];
  }
  return [state.activeId];
}

function render() {
  // Tabs
  tabsEl.innerHTML = '';
  state.accounts.forEach((account, index) => {
    const tab = document.createElement('button');
    tab.className = 'tab' + (account.id === state.activeId ? ' active' : '');
    tab.title = `${account.name} (Ctrl+${index + 1}) — double-click to rename`;
    tab.innerHTML = `
      <span class="favicon" style="background:${account.color}">M</span>
      <span class="tab-name"></span>
      ${state.splitOn && account.id === state.splitId ? `<span class="split-dot" style="background:${account.color}" title="Shown in split view"></span>` : ''}
      <span class="tab-close" title="Remove account" role="button" aria-label="Remove ${account.name}">&#10005;</span>`;
    tab.querySelector('.tab-name').textContent = `${account.name} Muse`;
    tab.addEventListener('click', (e) => {
      if (e.target.closest('.tab-close')) return;
      selectAccount(account.id);
    });
    tab.addEventListener('dblclick', (e) => {
      if (!e.target.closest('.tab-close')) openRenameModal(account);
    });
    tab.querySelector('.tab-close').addEventListener('click', (e) => {
      e.stopPropagation();
      openRemoveModal(account);
    });
    tabsEl.appendChild(tab);
  });

  // Panes
  const visible = visibleIds();
  state.accounts.forEach((account) => {
    const { pane } = ensurePane(account);
    const slot = visible.indexOf(account.id);
    pane.classList.toggle('visible', slot !== -1);
    pane.classList.toggle('focused', account.id === state.focusedId && slot !== -1);
    pane.style.order = slot === -1 ? 99 : slot;
    if (visible.length === 2) {
      pane.style.flex = slot === 0
        ? `0 0 calc(${state.splitRatio * 100}% - 3px)`
        : '1 1 auto';
    } else {
      pane.style.flex = '1 1 auto';
    }
    // Keep pane bar in sync after renames
    pane.style.setProperty('--pane-color', account.color);
    pane.querySelector('.pane-name').textContent = `${account.name} Muse`;
    const avatar = pane.querySelector('.avatar');
    avatar.style.background = account.color;
    avatar.textContent = account.name.trim().charAt(0).toUpperCase() || 'M';
  });

  emptyEl.hidden = state.accounts.length > 0;
  dividerEl.hidden = visible.length !== 2;
  if (visible.length === 2) {
    dividerEl.style.order = 1;
    paneEls.get(visible[1]).pane.style.order = 2;
  }

  $('#view-single').classList.toggle('selected', !state.splitOn);
  $('#view-split').classList.toggle('selected', state.splitOn);
  updateNavButtons();
  saveState();
}

function focusedWebview() {
  const entry = paneEls.get(state.focusedId) || paneEls.get(state.activeId);
  return entry ? entry.webview : null;
}

function updateNavButtons() {
  const wv = focusedWebview();
  let back = false, forward = false;
  try {
    if (wv && typeof wv.canGoBack === 'function') {
      back = wv.canGoBack();
      forward = wv.canGoForward();
    }
  } catch { /* webview not ready yet */ }
  $('#nav-back').disabled = !back;
  $('#nav-forward').disabled = !forward;
  $('#nav-reload').disabled = !wv;
}

/* ---------------- Account actions ---------------- */

function selectAccount(id) {
  if (state.splitOn && id !== state.activeId && id !== state.splitId) {
    // In split view, picking a third account swaps it into the right pane.
    state.splitId = id;
    state.focusedId = id;
  } else if (!state.splitOn) {
    state.activeId = id;
    state.focusedId = id;
  } else {
    state.focusedId = id;
    if (id === state.splitId) {
      // Promote the right pane to the main (left) account.
      [state.activeId, state.splitId] = [state.splitId, state.activeId];
    }
  }
  render();
}

function focusAccount(id) {
  if (state.focusedId !== id && visibleIds().includes(id)) {
    state.focusedId = id;
    render();
  }
}

function addAccount(name, color) {
  const account = { id: uid(), name: name.trim() || 'Account', color };
  state.accounts.push(account);
  if (state.splitOn && state.accounts.length > 1) {
    state.splitId = account.id;
  } else {
    state.activeId = account.id;
  }
  state.focusedId = account.id;
  render();
  toast(`"${account.name}" tab created — sign in to that Muse account inside the tab.`);
}

async function removeAccount(account) {
  state.accounts = state.accounts.filter((a) => a.id !== account.id);
  const entry = paneEls.get(account.id);
  if (entry) {
    entry.pane.remove();
    paneEls.delete(account.id);
  }
  await window.museAccounts.clearAccountSession(account.id);
  if (state.activeId === account.id) {
    state.activeId = state.accounts[0] ? state.accounts[0].id : null;
  }
  if (state.splitId === account.id) {
    const other = state.accounts.find((a) => a.id !== state.activeId);
    state.splitId = other ? other.id : null;
    if (!state.splitId) state.splitOn = false;
  }
  state.focusedId = state.activeId;
  render();
  toast(`"${account.name}" removed and its session wiped.`);
}

function setSplit(on) {
  if (on && state.accounts.length < 2) {
    toast('Add a second account first, then turn on split view.');
    openAddModal();
    return;
  }
  state.splitOn = on;
  if (on && (!state.splitId || state.splitId === state.activeId)) {
    const other = state.accounts.find((a) => a.id !== state.activeId);
    state.splitId = other ? other.id : null;
  }
  if (!on) state.focusedId = state.activeId;
  render();
}

/* ---------------- Themes ---------------- */

function applyTheme(themeId) {
  state.theme = themeId;
  const resolved = themeId === 'system'
    ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : themeId;
  document.documentElement.dataset.theme = resolved;
  renderThemeMenu();
  saveState();
}

function renderThemeMenu() {
  const menu = $('#theme-menu');
  menu.innerHTML = '';
  THEMES.forEach((theme) => {
    const btn = document.createElement('button');
    btn.className = 'theme-option';
    btn.innerHTML = `
      <span class="swatch" style="background:${theme.swatch}"></span>
      <span>${theme.name}</span>
      ${state.theme === theme.id ? '<span class="check">&#10003;</span>' : ''}`;
    btn.addEventListener('click', () => {
      applyTheme(theme.id);
      menu.hidden = true;
      toast(`Theme: ${theme.name}`);
    });
    menu.appendChild(btn);
  });
}

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (state.theme === 'system') applyTheme('system');
});

/* ---------------- Modal ---------------- */

let modalConfirmHandler = null;

function openModal({ title, bodyHTML, confirmText, danger = false, onConfirm, hideCancel = false }) {
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = bodyHTML;
  const confirmBtn = $('#modal-confirm');
  confirmBtn.textContent = confirmText;
  confirmBtn.classList.toggle('danger', danger);
  $('#modal-cancel').style.display = hideCancel ? 'none' : '';
  modalConfirmHandler = onConfirm;
  $('#modal-backdrop').hidden = false;
  const input = $('#modal-body input[type="text"]');
  if (input) { input.focus(); input.select(); }
}

function closeModal() {
  $('#modal-backdrop').hidden = true;
  modalConfirmHandler = null;
}

$('#modal-cancel').addEventListener('click', closeModal);
$('#modal-backdrop').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) closeModal();
});
$('#modal-confirm').addEventListener('click', () => {
  if (modalConfirmHandler) modalConfirmHandler();
});
document.addEventListener('keydown', (e) => {
  if (!$('#modal-backdrop').hidden && e.key === 'Enter') {
    e.preventDefault();
    if (modalConfirmHandler) modalConfirmHandler();
  }
  if (e.key === 'Escape') {
    closeModal();
    $('#theme-menu').hidden = true;
  }
});

function colorPickerHTML(selected) {
  return `<div class="color-row">${ACCOUNT_COLORS.map((c) =>
    `<button type="button" class="color-swatch${c === selected ? ' selected' : ''}"
       data-color="${c}" style="background:${c}" aria-label="Colour ${c}"></button>`).join('')}</div>`;
}

function wireColorPicker(initial) {
  let chosen = initial;
  document.querySelectorAll('.color-swatch').forEach((sw) => {
    sw.addEventListener('click', () => {
      chosen = sw.dataset.color;
      document.querySelectorAll('.color-swatch').forEach((s) =>
        s.classList.toggle('selected', s === sw));
    });
  });
  return () => chosen;
}

function openAddModal() {
  const suggested = state.accounts.length === 0 ? 'Personal'
    : state.accounts.length === 1 ? 'Work' : `Account ${state.accounts.length + 1}`;
  const color = ACCOUNT_COLORS[state.accounts.length % ACCOUNT_COLORS.length];
  openModal({
    title: 'Add a Muse account',
    bodyHTML: `
      <p>Give this account a name. A new tab opens at muse.ai where you
         sign in to that account — it stays signed in separately from
         your other tabs, and the app never sees your password.</p>
      <label for="account-name">Account name</label>
      <input type="text" id="account-name" value="${suggested}" maxlength="30" />
      <label>Tab colour</label>
      ${colorPickerHTML(color)}`,
    confirmText: 'Create tab',
    onConfirm: () => {
      const name = $('#account-name').value;
      addAccount(name, getColor());
      closeModal();
    },
  });
  const getColor = wireColorPicker(color);
}

function openRenameModal(account) {
  openModal({
    title: `Rename "${account.name}"`,
    bodyHTML: `
      <label for="account-name">Account name</label>
      <input type="text" id="account-name" value="${account.name.replace(/"/g, '&quot;')}" maxlength="30" />
      <label>Tab colour</label>
      ${colorPickerHTML(account.color)}`,
    confirmText: 'Save',
    onConfirm: () => {
      account.name = $('#account-name').value.trim() || account.name;
      account.color = getColor();
      closeModal();
      render();
    },
  });
  const getColor = wireColorPicker(account.color);
}

function openRemoveModal(account) {
  openModal({
    title: `Remove "${account.name}"?`,
    bodyHTML: `<p>This closes the tab and wipes its saved sign-in session
      from this computer. The Muse account itself is not deleted — you can
      add it again later and sign back in.</p>`,
    confirmText: 'Remove account',
    danger: true,
    onConfirm: () => {
      closeModal();
      removeAccount(account);
    },
  });
}

function openWelcomeModal() {
  openModal({
    title: 'Welcome to Muse Accounts',
    bodyHTML: `
      <p>Each tab is a separate Muse account, signed in independently.</p>
      <p style="margin-top:12px"><strong>To add an account:</strong> click the
      <strong>+</strong> in the tab bar, name it (like "Work"), then sign in
      to that account inside the new tab. That's it — it stays signed in.</p>
      <p style="margin-top:12px">Use <strong>Split view</strong> to see two
      accounts side by side, and the <strong>Theme</strong> button to change
      how the app looks.</p>`,
    confirmText: 'Get started',
    hideCancel: true,
    onConfirm: () => {
      state.welcomed = true;
      closeModal();
      saveState();
    },
  });
}

/* ---------------- Toast ---------------- */

let toastTimer = null;
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 4200);
}

/* ---------------- Wiring ---------------- */

$('#add-account').addEventListener('click', openAddModal);
$('#empty-add').addEventListener('click', openAddModal);
$('#view-single').addEventListener('click', () => setSplit(false));
$('#view-split').addEventListener('click', () => setSplit(true));

$('#nav-back').addEventListener('click', () => { const w = focusedWebview(); if (w) w.goBack(); });
$('#nav-forward').addEventListener('click', () => { const w = focusedWebview(); if (w) w.goForward(); });
$('#nav-reload').addEventListener('click', () => { const w = focusedWebview(); if (w) w.reload(); });

$('#theme-btn').addEventListener('click', (e) => {
  e.stopPropagation();
  const menu = $('#theme-menu');
  menu.hidden = !menu.hidden;
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('#theme-wrap')) $('#theme-menu').hidden = true;
});

$('#win-min').addEventListener('click', () => window.museAccounts.minimize());
$('#win-max').addEventListener('click', () => window.museAccounts.maximize());
$('#win-close').addEventListener('click', () => window.museAccounts.close());

// Draggable split divider
dividerEl.addEventListener('mousedown', (e) => {
  e.preventDefault();
  const rect = panesEl.getBoundingClientRect();
  const move = (ev) => {
    state.splitRatio = Math.min(0.8, Math.max(0.2, (ev.clientX - rect.left) / rect.width));
    render();
  };
  const up = () => {
    document.removeEventListener('mousemove', move);
    document.removeEventListener('mouseup', up);
    saveState();
  };
  document.addEventListener('mousemove', move);
  document.addEventListener('mouseup', up);
});

// Keyboard shortcuts
function handleShortcut(action) {
  if (action.type === 'select') {
    const account = state.accounts[action.index];
    if (account) selectAccount(account.id);
  } else if (action.type === 'add') {
    openAddModal();
  } else if (action.type === 'split') {
    setSplit(!state.splitOn);
  } else if (action.type === 'reload') {
    const w = focusedWebview();
    if (w) w.reload();
  } else if (action.type === 'next' || action.type === 'prev') {
    if (!state.accounts.length) return;
    const i = state.accounts.findIndex((a) => a.id === state.activeId);
    const n = state.accounts.length;
    const next = state.accounts[(i + (action.type === 'next' ? 1 : -1) + n) % n];
    selectAccount(next.id);
  }
}

// Shortcuts pressed while an account tab has focus are caught in the main
// process (the tab is a separate webview, so this page never sees its keys)
// and forwarded here.
if (window.museAccounts && window.museAccounts.onShortcut) {
  window.museAccounts.onShortcut(handleShortcut);
}

document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (!mod) return;
  if (e.key >= '1' && e.key <= '9') {
    e.preventDefault();
    handleShortcut({ type: 'select', index: Number(e.key) - 1 });
  } else if (e.key.toLowerCase() === 't') {
    e.preventDefault();
    handleShortcut({ type: 'add' });
  } else if (e.shiftKey && e.key.toLowerCase() === 's') {
    e.preventDefault();
    handleShortcut({ type: 'split' });
  } else if (e.key.toLowerCase() === 'r') {
    e.preventDefault();
    handleShortcut({ type: 'reload' });
  } else if (e.key === 'Tab') {
    e.preventDefault();
    handleShortcut({ type: e.shiftKey ? 'prev' : 'next' });
  }
});
