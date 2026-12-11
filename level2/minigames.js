// Little games for the big house: Tic-Tac-Toe (2 players) and Dice Battle (everyone). The server keeps the state.
import { NAMES, WHOS } from '../shared.js';

export function createMinigames({ $, send, getWho }) {
  let tab = 'ttt';
  let mini = null;
  const root = $('mini');
  const body = $('miniBody');

  const nm = (w) => (w ? NAMES[w] : '—');
  function ttt() {
    const t = (mini && mini.ttt) || { b: Array(9).fill(''), turn: 'X', X: null, O: null, win: '' };
    const me = getWho();
    const seated = t.X === me || t.O === me;
    let status;
    if (!t.X || !t.O) status = `Waiting for players… X: ${nm(t.X)} · O: ${nm(t.O)}`;
    else if (t.win === 'draw') status = "It's a draw! 🤝";
    else if (t.win) status = `${nm(t[t.win])} (${t.win}) wins! 🎉`;
    else status = `${nm(t[t.turn])}'s turn (${t.turn})`;
    let html = `<p class="miniStatus">${status}</p><div class="tttGrid">`;
    t.b.forEach((c, i) => { html += `<button class="tttCell ${c}" data-i="${i}">${c === 'X' ? '❌' : c === 'O' ? '⭕' : ''}</button>`; });
    html += '</div><div class="miniRow">';
    if (!seated) html += '<button class="primary" data-a="sit">Sit down and play</button>';
    else html += '<button class="secondary" data-a="leave">Leave the table</button>';
    html += '<button class="secondary" data-a="reset">New game</button></div>';
    body.innerHTML = html;
    body.querySelectorAll('.tttCell').forEach((b) => b.addEventListener('click', () => send({ t: 'mini', g: 'ttt', a: 'move', i: Number(b.dataset.i) })));
    body.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => send({ t: 'mini', g: 'ttt', a: b.dataset.a })));
  }
  function dice() {
    const r = (mini && mini.dice && mini.dice.r) || {};
    const me = getWho();
    const rolled = WHOS.filter((w) => r[w]);
    const best = rolled.reduce((m, w) => Math.max(m, r[w]), 0);
    const winners = rolled.filter((w) => r[w] === best);
    let html = '<p class="miniStatus">Everyone taps Roll. The highest number wins! 🎲</p><div class="diceRow">';
    for (const w of WHOS) html += `<div class="dieBox ${r[w] && r[w] === best && rolled.length > 1 ? 'win' : ''}"><div class="die">${r[w] ? ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'][r[w]] : '❔'}</div><span>${NAMES[w]}</span></div>`;
    html += '</div>';
    if (rolled.length > 1) html += `<p class="miniStatus">${winners.length > 1 ? 'Tie between ' + winners.map(nm).join(' & ') : nm(winners[0]) + ' is ahead! 🏆'}</p>`;
    html += '<div class="miniRow">' + (r[me] ? '' : '<button class="primary" data-a="roll">🎲 Roll</button>') + '<button class="secondary" data-a="reset">New round</button></div>';
    body.innerHTML = html;
    body.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => send({ t: 'mini', g: 'dice', a: b.dataset.a })));
  }
  function render() { (tab === 'ttt' ? ttt : dice)(); document.querySelectorAll('.miniTab').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab)); }
  document.querySelectorAll('.miniTab').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; render(); }));
  $('miniClose').addEventListener('click', () => root.classList.add('hidden'));
  return {
    open() { root.classList.remove('hidden'); send({ t: 'mini', g: 'get' }); render(); },
    close() { root.classList.add('hidden'); },
    isOpen: () => !root.classList.contains('hidden'),
    onState(m) { mini = m; if (!root.classList.contains('hidden')) render(); },
  };
}
