// Manual smoke test: launches PowerShell through node-pty and prints what comes back.
const pty = require('node-pty');

const shell = process.argv[2] || 'powershell.exe';
const args = process.argv.slice(3);
const term = pty.spawn(shell, args, {
  name: 'xterm-256color',
  cols: 100,
  rows: 30,
  cwd: process.cwd(),
  env: { ...process.env, TERM: 'xterm-256color' }
});

let out = '';
term.onData((data) => {
  out += data;
});
term.onExit(({ exitCode }) => {
  console.log('EXIT', exitCode);
  console.log('OUTPUT_JSON', JSON.stringify(out));
  process.exit(0);
});

setTimeout(() => {
  term.write('Write-Host "Xin chào Việt Nam — Quick Run"\r');
}, 1200);
setTimeout(() => {
  term.write('Get-Location\r');
}, 2200);
setTimeout(() => {
  term.write('exit\r');
}, 3400);
setTimeout(() => {
  console.log('TIMEOUT');
  console.log('OUTPUT_JSON', JSON.stringify(out));
  try { term.kill(); } catch {}
  process.exit(2);
}, 9000);
