// Ctrl+K: every tool by name, so nothing has to be hunted for.

import { $, el, icon } from './util.js';

export class Palette {
  /** Each command is { name, words, icon, key, needs, run }. `needs` returns
   *  what is missing ("a picture"), or nothing when the command is ready. */
  constructor(commands) {
    this.commands = commands;
    this.dialog = $('#palette');
    this.input = $('#palette-input');
    this.list = $('#palette-list');
    this.input.addEventListener('input', () => { this.index = 0; this.render(); });
    this.input.addEventListener('keydown', (e) => this.key(e));
    this.dialog.addEventListener('click', (e) => { if (e.target === this.dialog) this.dialog.close(); });
  }

  open() {
    if (document.querySelector('dialog[open]')) return;
    this.input.value = '';
    this.index = 0;
    this.render();
    this.dialog.showModal();
    this.input.focus();
  }

  matches() {
    const terms = this.input.value.toLowerCase().split(/\s+/).filter(Boolean);
    return this.commands
      .map((command) => {
        const name = command.name.toLowerCase();
        const text = `${name} ${command.words || ''}`;
        if (!terms.every((t) => text.includes(t))) return null;
        const missing = command.needs?.() || '';
        const score = (missing ? 10 : 0) + (terms.length && name.startsWith(terms[0]) ? 0 : 1) + (terms.every((t) => name.includes(t)) ? 0 : 2);
        return { command, missing, score };
      })
      .filter(Boolean)
      .sort((a, b) => a.score - b.score);
  }

  render() {
    this.shown = this.matches();
    this.index = Math.max(0, Math.min(this.index, this.shown.length - 1));
    if (!this.shown.length) {
      this.list.replaceChildren(el('li', { class: 'is-off', text: 'No tool by that name.' }));
      this.input.removeAttribute('aria-activedescendant');
      return;
    }
    this.list.replaceChildren(...this.shown.map(({ command, missing }, i) => el('li', {
      id: `palette-${i}`,
      role: 'option',
      class: missing ? 'is-off' : '',
      'aria-selected': String(i === this.index),
      'aria-disabled': String(!!missing),
      onClick: () => this.run(i),
      onPointermove: () => { if (this.index !== i) this.move(i - this.index); },
    }, [icon(command.icon), el('span', { text: command.name }), missing ? el('small', { text: `needs ${missing}` }) : command.key ? el('kbd', { text: command.key }) : null])));
    this.input.setAttribute('aria-activedescendant', `palette-${this.index}`);
  }

  move(by) {
    if (!this.shown.length) return;
    const items = this.list.children;
    items[this.index].setAttribute('aria-selected', 'false');
    this.index = (this.index + by + this.shown.length) % this.shown.length;
    items[this.index].setAttribute('aria-selected', 'true');
    items[this.index].scrollIntoView({ block: 'nearest' });
    this.input.setAttribute('aria-activedescendant', `palette-${this.index}`);
  }

  key(e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); this.move(1); }
    if (e.key === 'ArrowUp') { e.preventDefault(); this.move(-1); }
    if (e.key === 'Enter') { e.preventDefault(); this.run(this.index); }
    // In a search field the first Escape would only clear the text.
    if (e.key === 'Escape') { e.preventDefault(); this.dialog.close(); }
  }

  run(i) {
    const entry = this.shown[i];
    if (!entry || entry.missing) return;
    this.dialog.close();
    entry.command.run();
  }
}
