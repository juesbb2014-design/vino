// 反恐大战 · 本地试玩服务器（零依赖）
// 用法：在本目录执行  node serve.js [端口，默认 8000]
//       启动后自动打开浏览器（设置 NO_BROWSER=1 可关闭自动打开）
// 说明：ES 模块被现代浏览器禁止通过 file:// 直接加载（CORS），
//       双击 index.html 会白屏，因此试玩需经本服务器（或 python -m http.server）。

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.argv[2] || 8000);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.md': 'text/plain; charset=utf-8',
};

const server = createServer(async (req, res) => {
  try {
    let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    if (urlPath === '/') urlPath = '/index.html';
    const filePath = normalize(join(ROOT, urlPath));
    // 防目录穿越
    if (!filePath.startsWith(resolve(ROOT) + sep) && filePath !== resolve(ROOT)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    const data = await readFile(filePath);
    res.writeHead(200, {
      'Content-Type': MIME[extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store', // 开发期禁用缓存：改代码后刷新即生效
    });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 Not Found');
  }
});

// 自动打开默认浏览器
function openBrowser(url) {
  if (process.env.NO_BROWSER === '1') return;
  let cmd;
  let args;
  if (process.platform === 'win32') { cmd = 'cmd'; args = ['/c', 'start', '', url]; }
  else if (process.platform === 'darwin') { cmd = 'open'; args = [url]; }
  else { cmd = 'xdg-open'; args = [url]; }
  try {
    const p = spawn(cmd, args, { stdio: 'ignore', detached: true });
    p.unref();
  } catch { /* 打开失败则手动访问 */ }
}

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.log(`端口 ${PORT} 已被占用（可能已在运行）。请直接打开 http://localhost:${PORT}`);
    console.log('或换端口启动：node serve.js 8123');
  } else {
    console.log('启动失败：', err.message);
  }
  process.exit(1);
});

server.listen(PORT, () => {
  console.log('反恐大战试玩服务器已启动：');
  console.log(`  http://localhost:${PORT}`);
  console.log('（Ctrl+C 停止）');
  openBrowser(`http://localhost:${PORT}`);
});
