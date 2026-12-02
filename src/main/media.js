// Windows medya oturumu (GSMTC) + ses seviyesi köprüsü — PowerShell yardımcısını çalıştırır
const { spawn } = require('child_process');
const path = require('path');
const readline = require('readline');
const EventEmitter = require('events');

class Media extends EventEmitter {
  constructor() {
    super();
    this.state = { hasSession: false, volume: 50, muted: false };
    this.thumb = null;
    this.proc = null;
    this.stopping = false;
  }

  start() {
    const script = path.join(__dirname, '..', 'helpers', 'media.ps1');
    this.proc = spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script], { windowsHide: true });
    this.proc.stdout.setEncoding('utf8');
    readline.createInterface({ input: this.proc.stdout }).on('line', (line) => {
      let msg;
      try { msg = JSON.parse(line.replace(/^﻿/, '')); } catch { return; }
      if (msg.type === 'thumb') {
        this.thumb = msg.data || null;
        this.emit('thumb', { key: msg.key, data: this.thumb });
      } else if (msg.type === 'mixer') {
        this.emit('mixer', msg);
      } else if (msg.type === 'state') {
        const prev = this.state;
        msg.receivedAt = Date.now();
        this.state = msg;
        this.emit('state', msg, prev);
      }
    });
    this.proc.stderr.on('data', (d) => process.env.AURA_DEBUG && console.error('[media]', d.toString()));
    this.proc.on('exit', () => {
      this.proc = null;
      if (!this.stopping) setTimeout(() => this.start(), 3000);
    });
  }

  send(cmd) {
    try { this.proc && this.proc.stdin.write(cmd + '\n'); } catch {}
  }

  stop() {
    this.stopping = true;
    try { this.proc && this.proc.kill(); } catch {}
  }
}

module.exports = new Media();
