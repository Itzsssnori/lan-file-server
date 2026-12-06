'use strict';

const http = require('node:http');
const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const os = require('node:os');

const HOST = '0.0.0.0';
const PORT = Number(process.env.PORT) || 8000;

const ROOT_DIR = __dirname;
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const STORAGE_DIR = path.join(ROOT_DIR, 'storage');
const META_FILE = path.join(STORAGE_DIR, '.metadata.json');

const MAX_LOGS = 100;
const activityLogs = [];
const serverStartedAt = Date.now();

// Ensure storage directory exists
fs.mkdirSync(STORAGE_DIR, { recursive: true });

// Load or initialize file metadata (tracks uploader IP & upload time)
let fileMetadata = {};
try {
  if (fs.existsSync(META_FILE)) {
    fileMetadata = JSON.parse(fs.readFileSync(META_FILE, 'utf8'));
  }
} catch {
  fileMetadata = {};
}

function saveMetadata() {
  try {
    fs.writeFileSync(META_FILE, JSON.stringify(fileMetadata, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to persist metadata:', err.message);
  }
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.mp3': 'audio/mpeg',
  '.zip': 'application/zip',
  '.tar': 'application/x-tar',
  '.gz': 'application/gzip',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

function getMimeType(filename) {
  const ext = path.extname(filename).toLowerCase();
  return MIME_TYPES[ext] || 'application/octet-stream';
}

function getClientIp(req) {
  const raw = req.socket?.remoteAddress || 'unknown';
  if (raw === '::1') return '127.0.0.1';
  if (raw.startsWith('::ffff:')) return raw.slice(7);
  return raw;
}

function getServerNetworkInterfaces() {
  const nets = os.networkInterfaces();
  const addresses = [];
  for (const [iface, infos] of Object.entries(nets)) {
    if (!infos) continue;
    for (const info of infos) {
      if (info.family === 'IPv4' && !info.internal) {
        addresses.push({ interface: iface, address: info.address, netmask: info.netmask });
      }
    }
  }
  return addresses;
}

function sanitizeFilename(rawName) {
  let decoded;
  try {
    decoded = decodeURIComponent(rawName);
  } catch {
    return null;
  }
  const base = path.basename(decoded).trim();
  // Reject empty, dotfiles, path separators, or traversal attempts
  if (
    !base ||
    base === '.' ||
    base === '..' ||
    base.startsWith('.') ||
    base.includes('/') ||
    base.includes('\\') ||
    base.includes('\0')
  ) {
    return null;
  }
  return base;
}

function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function recordActivity({ clientIp, method, urlPath, status, bytes = 0, durationMs = 0, note = '' }) {
  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    clientIp,
    method,
    path: urlPath,
    status,
    bytes,
    durationMs,
    note,
  };
  activityLogs.unshift(entry);
  if (activityLogs.length > MAX_LOGS) {
    activityLogs.length = MAX_LOGS;
  }

  // Colorized terminal output for live presentation visibility
  const timeStr = new Date().toLocaleTimeString('en-GB', { hour12: false });
  const color =
    method === 'PUT'
      ? '\x1b[33m' // yellow
      : method === 'DELETE'
        ? '\x1b[31m' // red
        : '\x1b[32m'; // green
  const reset = '\x1b[0m';
  const sizeInfo = bytes > 0 ? ` (${formatBytes(bytes)})` : '';
  console.log(
    `[${timeStr}] ${clientIp.padEnd(15)} ${color}${method.padEnd(6)}${reset} ${urlPath} -> ${status}${sizeInfo} [${durationMs}ms]`
  );
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function listStoredFiles() {
  const entries = await fsp.readdir(STORAGE_DIR, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    if (!entry.isFile() || entry.name.startsWith('.')) continue;
    const fullPath = path.join(STORAGE_DIR, entry.name);
    try {
      const stat = await fsp.stat(fullPath);
      const meta = fileMetadata[entry.name] || {};
      files.push({
        name: entry.name,
        size: stat.size,
        modifiedAt: stat.mtime.toISOString(),
        uploadedBy: meta.uploadedBy || 'Server (Local)',
        mimeType: getMimeType(entry.name),
      });
    } catch {
      // Ignore files removed concurrently
    }
  }

  files.sort((a, b) => new Date(b.modifiedAt) - new Date(a.modifiedAt));
  return files;
}

async function handleApiStatus(req, res) {
  const files = await listStoredFiles();
  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
  sendJson(res, 200, {
    hostname: os.hostname(),
    platform: `${os.type()} ${os.release()} (${os.arch()})`,
    port: PORT,
    interfaces: getServerNetworkInterfaces(),
    clientIp: getClientIp(req),
    fileCount: files.length,
    totalBytes,
    uptimeSeconds: Math.floor((Date.now() - serverStartedAt) / 1000),
  });
}

async function handleListFiles(req, res) {
  const files = await listStoredFiles();
  sendJson(res, 200, { files });
}

async function handlePutFile(req, res, rawFilename) {
  const start = Date.now();
  const clientIp = getClientIp(req);
  const filename = sanitizeFilename(rawFilename);

  if (!filename) {
    recordActivity({
      clientIp,
      method: 'PUT',
      urlPath: `/api/files/${rawFilename}`,
      status: 400,
      durationMs: Date.now() - start,
      note: 'Invalid filename',
    });
    return sendJson(res, 400, { error: 'Invalid filename' });
  }

  const targetPath = path.join(STORAGE_DIR, filename);
  const tempPath = path.join(STORAGE_DIR, `.tmp-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const existed = fs.existsSync(targetPath);

  let receivedBytes = 0;
  const writeStream = fs.createWriteStream(tempPath);

  req.on('data', (chunk) => {
    receivedBytes += chunk.length;
  });

  req.on('aborted', () => {
    writeStream.destroy();
    fs.unlink(tempPath, () => {});
  });

  writeStream.on('error', (err) => {
    fs.unlink(tempPath, () => {});
    if (!res.headersSent) {
      sendJson(res, 500, { error: `Write failed: ${err.message}` });
    }
  });

  writeStream.on('finish', async () => {
    try {
      await fsp.rename(tempPath, targetPath);
      fileMetadata[filename] = {
        uploadedBy: clientIp,
        uploadedAt: new Date().toISOString(),
      };
      saveMetadata();

      const status = existed ? 200 : 201;
      recordActivity({
        clientIp,
        method: 'PUT',
        urlPath: `/api/files/${filename}`,
        status,
        bytes: receivedBytes,
        durationMs: Date.now() - start,
        note: existed ? 'Overwrote existing file' : 'Stored new file',
      });

      sendJson(res, status, {
        message: existed ? 'File updated' : 'File uploaded',
        file: {
          name: filename,
          size: receivedBytes,
          uploadedBy: clientIp,
          modifiedAt: new Date().toISOString(),
          mimeType: getMimeType(filename),
        },
      });
    } catch (err) {
      fs.unlink(tempPath, () => {});
      sendJson(res, 500, { error: `Finalize failed: ${err.message}` });
    }
  });

  req.pipe(writeStream);
}

async function handleGetFile(req, res, rawFilename, urlObj) {
  const start = Date.now();
  const clientIp = getClientIp(req);
  const filename = sanitizeFilename(rawFilename);

  if (!filename) {
    return sendJson(res, 400, { error: 'Invalid filename' });
  }

  const targetPath = path.join(STORAGE_DIR, filename);
  let stat;
  try {
    stat = await fsp.stat(targetPath);
    if (!stat.isFile()) throw new Error('Not a file');
  } catch {
    recordActivity({
      clientIp,
      method: 'GET',
      urlPath: `/api/files/${filename}`,
      status: 404,
      durationMs: Date.now() - start,
      note: 'File not found',
    });
    return sendJson(res, 404, { error: 'File not found' });
  }

  const isPreview = urlObj.searchParams.get('preview') === '1';
  const disposition = isPreview ? 'inline' : 'attachment';
  const encodedName = encodeURIComponent(filename);

  res.writeHead(200, {
    'Content-Type': getMimeType(filename),
    'Content-Length': stat.size,
    'Content-Disposition': `${disposition}; filename="${filename.replace(/"/g, '')}"; filename*=UTF-8''${encodedName}`,
    'Cache-Control': 'no-store',
  });

  const readStream = fs.createReadStream(targetPath);
  readStream.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(500);
    }
    res.end();
  });

  res.on('finish', () => {
    recordActivity({
      clientIp,
      method: 'GET',
      urlPath: `/api/files/${filename}`,
      status: 200,
      bytes: stat.size,
      durationMs: Date.now() - start,
      note: isPreview ? 'Previewed file' : 'Downloaded file',
    });
  });

  readStream.pipe(res);
}

async function handleDeleteFile(req, res, rawFilename) {
  const start = Date.now();
  const clientIp = getClientIp(req);
  const filename = sanitizeFilename(rawFilename);

  if (!filename) {
    return sendJson(res, 400, { error: 'Invalid filename' });
  }

  const targetPath = path.join(STORAGE_DIR, filename);
  try {
    const stat = await fsp.stat(targetPath);
    await fsp.unlink(targetPath);
    delete fileMetadata[filename];
    saveMetadata();

    recordActivity({
      clientIp,
      method: 'DELETE',
      urlPath: `/api/files/${filename}`,
      status: 200,
      bytes: stat.size,
      durationMs: Date.now() - start,
      note: 'Deleted file',
    });

    sendJson(res, 200, { message: 'File deleted', name: filename });
  } catch {
    recordActivity({
      clientIp,
      method: 'DELETE',
      urlPath: `/api/files/${filename}`,
      status: 404,
      durationMs: Date.now() - start,
      note: 'File not found',
    });
    sendJson(res, 404, { error: 'File not found' });
  }
}

async function serveStatic(req, res, pathname) {
  const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const fullPath = path.resolve(PUBLIC_DIR, relPath);

  // Prevent directory traversal outside PUBLIC_DIR
  if (!fullPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    return res.end('Forbidden');
  }

  try {
    const stat = await fsp.stat(fullPath);
    if (!stat.isFile()) throw new Error('Not a file');

    res.writeHead(200, {
      'Content-Type': getMimeType(fullPath),
      'Content-Length': stat.size,
      'Cache-Control': 'no-cache',
    });
    fs.createReadStream(fullPath).pipe(res);

    if (pathname === '/') {
      recordActivity({
        clientIp: getClientIp(req),
        method: 'GET',
        urlPath: '/',
        status: 200,
        bytes: stat.size,
        durationMs: 1,
        note: 'Client connected to Web UI',
      });
    }
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('404 Not Found');
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = urlObj.pathname;
    const method = req.method.toUpperCase();

    // API Routes
    if (pathname === '/api/status' && method === 'GET') {
      return await handleApiStatus(req, res);
    }

    if (pathname === '/api/logs' && method === 'GET') {
      return sendJson(res, 200, { logs: activityLogs });
    }

    if (pathname === '/api/files' && method === 'GET') {
      return await handleListFiles(req, res);
    }

    if (pathname.startsWith('/api/files/')) {
      const rawFilename = pathname.slice('/api/files/'.length);
      if (method === 'PUT') return await handlePutFile(req, res, rawFilename);
      if (method === 'GET') return await handleGetFile(req, res, rawFilename, urlObj);
      if (method === 'DELETE') return await handleDeleteFile(req, res, rawFilename);
    }

    // Static frontend files
    if (method === 'GET' || method === 'HEAD') {
      return await serveStatic(req, res, pathname);
    }

    sendJson(res, 405, { error: 'Method Not Allowed' });
  } catch (err) {
    console.error('Unhandled request error:', err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: 'Internal Server Error' });
    }
  }
});

server.listen(PORT, HOST, () => {
  const ifaces = getServerNetworkInterfaces();
  console.log('\n=======================================================');
  console.log('  LAN FILE SERVER — READY FOR CLIENT CONNECTIONS');
  console.log('=======================================================');
  console.log(`  Host OS   : ${os.type()} ${os.release()} (${os.hostname()})`);
  console.log(`  Storage   : ${STORAGE_DIR}`);
  console.log(`  Listening : http://${HOST}:${PORT}`);
  console.log('-------------------------------------------------------');
  console.log('  Access URLs for Client Laptops:');
  console.log(`    • Localhost : http://127.0.0.1:${PORT}`);
  if (ifaces.length > 0) {
    for (const net of ifaces) {
      console.log(`    • ${net.interface.padEnd(9)} : http://${net.address}:${PORT}`);
    }
  } else {
    console.log('    • (No external IPv4 detected yet — plug in Ethernet & set static IP)');
  }
  console.log('=======================================================\n');
  console.log('Waiting for HTTP requests (GET / PUT / DELETE)...\n');
});
