'use strict';

const root = document.documentElement;
const menu = document.querySelector('#menu');
const nav = document.querySelector('#nav');
function showMenu(open) {
  menu.setAttribute('aria-expanded', String(open));
  nav.classList.toggle('open', open);
}
menu.onclick = () => showMenu(!nav.classList.contains('open'));
document.addEventListener('click', e => {
  if (!menu.contains(e.target)) showMenu(false);
});

function commentTheme() {
  return root.dataset.theme === 'dark' ? 'github-dark' : 'github-light';
}
document.querySelector('#theme').onclick = () => {
  const theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  root.dataset.theme = theme;
  try { localStorage.setItem('theme', theme); } catch {}
  document.querySelector('.utterances-frame')?.contentWindow.postMessage(
    { type: 'set-theme', theme: commentTheme() }, 'https://utteranc.es'
  );
};
const comments = document.querySelector('.comments');
if (comments) {
  comments.addEventListener('toggle', () => {
    const script = document.createElement('script');
    script.src = 'https://utteranc.es/client.js';
    script.setAttribute('repo', comments.dataset.repo);
    script.setAttribute('issue-term', 'title');
    script.setAttribute('theme', commentTheme());
    script.crossOrigin = 'anonymous';
    script.async = true;
    comments.append(script);
  }, { once: true });
}

const dialog = document.querySelector('#search');
const input = dialog.querySelector('input');
const statusLine = document.querySelector('#search-status');
const results = document.querySelector('#results');
let index;
function search() {
  if (!index) return;
  const words = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  results.replaceChildren();
  if (!words.length) {
    statusLine.textContent = '搜索 ' + index.length + ' 篇文章和读书笔记，多个关键词用空格分隔。';
    return;
  }
  const matches = index.filter(item => words.every(word => item.body.includes(word)));
  const score = item => words.reduce((n, w) => n + (item.name.includes(w) ? 2 : item.tags.includes(w) ? 1 : 0), 0);
  matches.sort((a,b) => score(b) - score(a));
  statusLine.textContent = matches.length ? '找到 ' + matches.length + ' 篇' : '没有找到，试试更短的关键词。';
  for (const item of matches) {
    const link = document.createElement('a');
    link.href = item.url;
    link.textContent = item.title;
    const snippet = document.createElement('small');
    const start = Math.max(0, item.text.toLowerCase().indexOf(words[0]) - 20);
    snippet.textContent = item.date + ' · ' + (start ? '…' : '') + item.text.slice(start, start + 85);
    link.append(snippet);
    results.append(link);
  }
}
async function openSearch() {
  showMenu(false);
  dialog.showModal();
  input.select();
  if (!index) {
    statusLine.textContent = '正在加载文章…';
    try {
      const response = await fetch('/index.json');
      if (!response.ok) throw new Error();
      index = (await response.json()).map(item => ({
        ...item, name: item.title.toLowerCase(), tags: item.tags.toLowerCase(),
        body: [item.title, item.tags, item.text].join(' ').toLowerCase()
      }));
    } catch {
      statusLine.textContent = '加载失败，请检查网络后重新打开搜索。';
      return;
    }
  }
  search();
}
document.querySelector('#open-search').onclick = openSearch;
dialog.querySelector('button').onclick = () => dialog.close();
dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
input.oninput = search;
input.onkeydown = e => {
  if (e.isComposing) return;
  if (e.key === 'Enter') results.firstElementChild?.click();
  if (e.key === 'ArrowDown') results.firstElementChild?.focus();
};
results.onkeydown = e => {
  if (e.key === 'ArrowDown') e.target.nextElementSibling?.focus();
  if (e.key === 'ArrowUp') (e.target.previousElementSibling || input).focus();
};
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') showMenu(false);
  if (dialog.open || e.isComposing || e.target.closest('input,textarea,[contenteditable]')) return;
  if (e.key === '/' || ((e.metaKey || e.ctrlKey) && e.key === 'k')) {
    e.preventDefault();
    openSearch();
  }
});

for (const pre of document.querySelectorAll('.prose pre')) {
  const wrapper = document.createElement('div');
  wrapper.className = 'snippet';
  const button = document.createElement('button');
  button.className = 'copy';
  button.textContent = '复制';
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(pre.textContent);
      button.textContent = '已复制';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(pre);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      button.textContent = '请手动复制';
    }
    setTimeout(() => { button.textContent = '复制'; }, 1800);
  };
  pre.replaceWith(wrapper);
  wrapper.append(pre, button);
}

const headings = [...document.querySelectorAll('aside.toc nav a')].map(link =>
  [link, document.getElementById(decodeURIComponent(link.hash.slice(1)))]
).filter(([, heading]) => heading);
if (headings.length) {
  const update = () => {
    let current = headings[0][0];
    for (const [link, heading] of headings) {
      if (heading.getBoundingClientRect().top <= 90) current = link;
    }
    for (const [link] of headings) link.classList.toggle('active', link === current);
  };
  update();
  window.addEventListener('scroll', update, { passive: true });
}
