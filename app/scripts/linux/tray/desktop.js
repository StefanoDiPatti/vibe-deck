'use strict';
const { ShellRunner } = require('./dock');

class DialogStrategy {
  constructor(command, argsFor) {
    this.command = command;
    this.argsFor = argsFor;
  }
  available(runner) {
    return runner.exists(this.command);
  }
  show(runner, text) {
    return runner.detach(this.command, this.argsFor(text));
  }
}

const DIALOGS = [
  new DialogStrategy('kdialog', function (text) { return ['--title', 'Vibe Deck', '--msgbox', text.replace(/\n/g, '<br>').replace(/ /g, '&nbsp;')]; }),
  new DialogStrategy('zenity', function (text) { return ['--info', '--title=Vibe Deck', '--no-markup', '--text=' + text]; }),
  new DialogStrategy('notify-send', function (text) { return ['-a', 'Vibe Deck', '-t', '20000', 'Vibe Deck', text]; })
];

const CLIPBOARDS = [
  { command: 'wl-copy', args: [] },
  { command: 'xclip', args: ['-selection', 'clipboard'] },
  { command: 'xsel', args: ['--clipboard', '--input'] }
];

class Desktop {
  constructor(runner) {
    this.runner = runner || new ShellRunner();
  }
  open(target) {
    return this.runner.detach('xdg-open', [target]);
  }
  notify(title, text) {
    if (!this.runner.exists('notify-send')) return false;
    return this.runner.detach('notify-send', ['-a', 'Vibe Deck', title, text]);
  }
  copy(text) {
    const tool = CLIPBOARDS.filter(function (c) { return this.runner.exists(c.command); }, this)[0];
    if (!tool) return false;
    const { spawn } = require('child_process');
    try {
      const child = spawn(tool.command, tool.args, { stdio: ['pipe', 'ignore', 'ignore'] });
      child.on('error', function () { });
      child.stdin.on('error', function () { });
      child.stdin.end(text);
      return true;
    } catch (e) {
      return false;
    }
  }
  message(text) {
    const dialog = DIALOGS.filter(function (d) { return d.available(this.runner); }, this)[0];
    return dialog ? dialog.show(this.runner, text) : false;
  }
}

module.exports = { Desktop, DialogStrategy };
