'use strict';

const els = {
  navItems: document.querySelectorAll('.nav-item'),
  views: document.querySelectorAll('.view'),
  quickUploadBtn: document.getElementById('quickUploadBtn'),
  cardUploadBtn: document.getElementById('cardUploadBtn'),
  filesUploadBtn: document.getElementById('filesUploadBtn'),
  globalFileInput: document.getElementById('globalFileInput'),
  dropZone: document.getElementById('dropZone'),

  connectionBadge: document.getElementById('connectionBadge'),
  connectionText: document.getElementById('connectionText'),
  headerClientIp: document.getElementById('headerClientIp'),
  clientAvatar: document.getElementById('clientAvatar'),

  uploadBanner: document.getElementById('uploadBanner'),
  uploadBannerText: document.getElementById('uploadBannerText'),
  uploadBannerPct: document.getElementById('uploadBannerPct'),
  uploadBannerBar: document.getElementById('uploadBannerBar'),

  cardServerIp: document.getElementById('cardServerIp'),
  cardServerHost: document.getElementById('cardServerHost'),
  statFileCount: document.getElementById('statFileCount'),
  statTotalSize: document.getElementById('statTotalSize'),
  statPutCount: document.getElementById('statPutCount'),
  statClientIpShort: document.getElementById('statClientIpShort'),
  statLogCount: document.getElementById('statLogCount'),
  statGetCount: document.getElementById('statGetCount'),

  recentUploadsList: document.getElementById('recentUploadsList'),
  recentActivityList: document.getElementById('recentActivityList'),

  fileSearchInput: document.getElementById('fileSearchInput'),
  refreshFilesBtn: document.getElementById('refreshFilesBtn'),
  allFilesBody: document.getElementById('allFilesBody'),

  refreshLogsBtn: document.getElementById('refreshLogsBtn'),
  allLogsBody: document.getElementById('allLogsBody'),

  infoHostname: document.getElementById('infoHostname'),
  infoOs: document.getElementById('infoOs'),
  infoPort: document.getElementById('infoPort'),
  infoInterfaces: document.getElementById('infoInterfaces'),
  infoClientIp: document.getElementById('infoClientIp'),
  infoConnectedClients: document.getElementById('infoConnectedClients'),

  toastContainer: document.getElementById('toastContainer'),
};

let allFiles = [];
let allLogs = [];
let currentClientIp = '';
let isUploading = false;
let logRefreshTimer = null;

function formatBytes(bytes) {
  if (!bytes || bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function relativeTime(isoString) {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(isoString).getTime()) / 1000));
  if (diffSec < 10) return 'just now';
  if (diffSec < 60) return `${diffSec} sec`;
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min} min`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} hr`;
  return `${Math.floor(hr / 24)} d`;
}

function formatClock(isoString) {
  return new Date(isoString).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getFileExtMeta(filename) {
  const parts = filename.split('.');
  const ext = parts.length > 1 ? parts.pop().toLowerCase().slice(0, 4) : 'FILE';
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'].includes(ext)) return { label: ext, cls: 'ext-img' };
  if (ext === 'pdf') return { label: 'pdf', cls: 'ext-pdf' };
  if (['doc', 'docx', 'txt', 'md', 'ppt', 'pptx', 'xls', 'xlsx'].includes(ext)) return { label: ext, cls: 'ext-doc' };
  if (['zip', 'tar', 'gz', 'rar', '7z'].includes(ext)) return { label: ext, cls: 'ext-zip' };
  return { label: ext, cls: 'ext-def' };
}

function showToast(message, type = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  els.toastContainer.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

function switchView(viewName) {
  els.views.forEach((v) => v.classList.toggle('hidden', v.id !== `view-${viewName}`));
  els.navItems.forEach((btn) => btn.classList.toggle('active', btn.dataset.view === viewName));
}

function describeActivity(log) {
  const filename = log.path.startsWith('/api/files/') ? log.path.slice('/api/files/'.length) : log.path;
  if (log.method === 'SYNC') {
    return {
      cls: 'act-sync',
      symbol: '⇄',
      html: `<strong>Server</strong> ${escapeHtml(log.note || `broadcasted update for ${filename}`)}`,
    };
  }
  if (log.method === 'ACK') {
    return {
      cls: 'act-ack',
      symbol: '✓',
      html: `<strong>${escapeHtml(log.clientIp)}</strong> ${escapeHtml(log.note || 'confirmed sync')} for <strong>${escapeHtml(filename)}</strong>`,
    };
  }
  if (log.method === 'PUT') {
    const extra = log.note ? ` — ${escapeHtml(log.note)}` : '';
    return {
      cls: 'act-put',
      symbol: '↑',
      html: `<strong>${escapeHtml(log.clientIp)}</strong> uploaded <strong>${escapeHtml(filename)}</strong> via PUT (${formatBytes(log.bytes)})${extra}`,
    };
  }
  if (log.method === 'DELETE') {
    return {
      cls: 'act-del',
      symbol: '×',
      html: `<strong>${escapeHtml(log.clientIp)}</strong> deleted <strong>${escapeHtml(filename)}</strong> via DELETE`,
    };
  }
  if (log.path === '/') {
    return {
      cls: 'act-conn',
      symbol: '→',
      html: `New session started from IP <strong>${escapeHtml(log.clientIp)}</strong>`,
    };
  }
  return {
    cls: 'act-get',
    symbol: '↓',
    html: `<strong>${escapeHtml(log.clientIp)}</strong> downloaded <strong>${escapeHtml(filename)}</strong> via GET (${formatBytes(log.bytes)})`,
  };
}

function renderDashboardLists() {
  // Recent Uploads (up to 8)
  const recentFiles = allFiles.slice(0, 8);
  if (recentFiles.length === 0) {
    els.recentUploadsList.innerHTML =
      '<div class="empty-state">No files on server yet. Click <strong>Quick Upload (PUT)</strong> to send a file.</div>';
  } else {
    els.recentUploadsList.innerHTML = recentFiles
      .map((file) => {
        const ext = getFileExtMeta(file.name);
        const enc = encodeURIComponent(file.name);
        const ver = file.version || 1;
        return `
          <div class="upload-row">
            <div class="upload-left">
              <div class="file-ext-badge ${ext.cls}">${escapeHtml(ext.label)}</div>
              <div class="upload-info">
                <a class="upload-name" href="/api/files/${enc}" download="${escapeHtml(file.name)}">${escapeHtml(file.name)}<span class="version-pill">v${ver}</span></a>
                <div class="upload-meta">${escapeHtml(file.uploadedBy)} • ${formatBytes(file.size)}</div>
              </div>
            </div>
            <div class="upload-right">
              <span class="upload-time">${relativeTime(file.modifiedAt)}</span>
              <div class="upload-actions">
                <a class="link-btn" href="/api/files/${enc}" download="${escapeHtml(file.name)}">GET</a>
                <button class="link-danger" type="button" data-delete="${escapeHtml(file.name)}">Delete</button>
              </div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  // Recent Activity (up to 12)
  const recentLogs = allLogs.slice(0, 12);
  if (recentLogs.length === 0) {
    els.recentActivityList.innerHTML = '<div class="empty-state">Waiting for client requests...</div>';
  } else {
    els.recentActivityList.innerHTML = recentLogs
      .map((log) => {
        const desc = describeActivity(log);
        return `
          <div class="activity-row">
            <div class="activity-left">
              <span class="act-icon ${desc.cls}">${desc.symbol}</span>
              <span class="activity-text">${desc.html}</span>
            </div>
            <span class="activity-time">${relativeTime(log.timestamp)}</span>
          </div>
        `;
      })
      .join('');
  }
}

function renderAllFilesTable() {
  const q = els.fileSearchInput.value.trim().toLowerCase();
  const filtered = q
    ? allFiles.filter(
        (f) => f.name.toLowerCase().includes(q) || f.uploadedBy.toLowerCase().includes(q)
      )
    : allFiles;

  if (filtered.length === 0) {
    els.allFilesBody.innerHTML =
      '<tr><td colspan="5" class="empty-state">No files found in centralized storage.</td></tr>';
    return;
  }

  els.allFilesBody.innerHTML = filtered
    .map((file) => {
      const enc = encodeURIComponent(file.name);
      const ver = file.version || 1;
      return `
        <tr>
          <td>
            <a class="upload-name" href="/api/files/${enc}" download="${escapeHtml(file.name)}">${escapeHtml(file.name)}<span class="version-pill">v${ver}</span></a>
          </td>
          <td class="mono">${formatBytes(file.size)}</td>
          <td><span class="ip-chip">${escapeHtml(file.uploadedBy)}</span></td>
          <td class="muted">${relativeTime(file.modifiedAt)} ago</td>
          <td class="text-right">
            <a class="link-btn" href="/api/files/${enc}" download="${escapeHtml(file.name)}" style="margin-right: 0.75rem;">Download (GET)</a>
            <button class="link-danger" type="button" data-delete="${escapeHtml(file.name)}">Delete</button>
          </td>
        </tr>
      `;
    })
    .join('');
}

function renderAllLogsTable() {
  if (allLogs.length === 0) {
    els.allLogsBody.innerHTML =
      '<tr><td colspan="6" class="empty-state">No HTTP activity recorded yet.</td></tr>';
    return;
  }

  els.allLogsBody.innerHTML = allLogs
    .map((log) => {
      const methodClsMap = {
        PUT: 'm-put',
        DELETE: 'm-del',
        SYNC: 'm-sync',
        ACK: 'm-ack',
        GET: 'm-get',
      };
      const methodCls = methodClsMap[log.method] || 'm-get';
      return `
        <tr>
          <td class="mono">${formatClock(log.timestamp)}</td>
          <td><span class="ip-chip">${escapeHtml(log.clientIp)}</span></td>
          <td><span class="method-pill ${methodCls}">${escapeHtml(log.method)}</span></td>
          <td class="mono">${escapeHtml(log.path)}</td>
          <td class="mono">HTTP ${log.status}</td>
          <td class="text-right mono">${log.bytes > 0 ? formatBytes(log.bytes) : '—'} • ${log.durationMs}ms</td>
        </tr>
      `;
    })
    .join('');
}

async function fetchAllData() {
  try {
    const [statusRes, filesRes, logsRes] = await Promise.all([
      fetch('/api/status', { cache: 'no-store' }),
      fetch('/api/files', { cache: 'no-store' }),
      fetch('/api/logs', { cache: 'no-store' }),
    ]);

    if (!statusRes.ok || !filesRes.ok || !logsRes.ok) throw new Error('Server error');

    const status = await statusRes.json();
    const filesData = await filesRes.json();
    const logsData = await logsRes.json();

    els.connectionBadge.classList.remove('offline');
    els.connectionText.textContent = 'Online (Synced)';

    const isLocal =
      window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost';
    const ifaces = status.interfaces || [];
    const wired = ifaces.find((i) => /^(eth|en)/i.test(i.interface));
    const best = wired || ifaces[0];
    const serverAddr = !isLocal
      ? window.location.host
      : best
        ? `${best.address}:${status.port}`
        : window.location.host;

    currentClientIp = status.clientIp;
    els.headerClientIp.textContent = status.clientIp;
    const lastOctet = status.clientIp.split('.').pop() || 'C';
    els.clientAvatar.textContent = lastOctet.slice(0, 3);

    els.cardServerIp.textContent = `Server: ${serverAddr}`;
    els.cardServerHost.textContent = `Host: ${status.hostname}`;
    els.statFileCount.textContent = status.fileCount;
    els.statTotalSize.textContent = formatBytes(status.totalBytes);
    els.statClientIpShort.textContent = status.clientIp;

    allFiles = filesData.files || [];
    allLogs = logsData.logs || [];

    els.statPutCount.textContent = allLogs.filter((l) => l.method === 'PUT').length;
    els.statGetCount.textContent = allLogs.filter(
      (l) => l.method === 'GET' && l.path.startsWith('/api/files/')
    ).length;
    els.statLogCount.textContent = allLogs.length;

    els.infoHostname.textContent = status.hostname;
    els.infoOs.textContent = status.platform;
    els.infoPort.textContent = status.port;
    els.infoClientIp.textContent = status.clientIp;
    if (els.infoConnectedClients) {
      els.infoConnectedClients.textContent = String(status.connectedClients || 0);
    }
    els.infoInterfaces.textContent =
      ifaces.length > 0
        ? ifaces.map((i) => `${i.interface}: ${i.address}`).join(', ')
        : '127.0.0.1 (Localhost only)';

    renderDashboardLists();
    renderAllFilesTable();
    renderAllLogsTable();
  } catch {
    els.connectionBadge.classList.add('offline');
    els.connectionText.textContent = 'Offline';
  }
}

async function fetchLogsOnly() {
  try {
    const res = await fetch('/api/logs', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    allLogs = data.logs || [];
    els.statLogCount.textContent = allLogs.length;
    els.statPutCount.textContent = allLogs.filter((l) => l.method === 'PUT').length;
    els.statGetCount.textContent = allLogs.filter(
      (l) => l.method === 'GET' && l.path.startsWith('/api/files/')
    ).length;
    renderDashboardLists();
    renderAllLogsTable();
  } catch {
    // Ignore transient log refresh failure
  }
}

async function sendSyncAck(syncEvent) {
  try {
    await fetch('/api/sync/ack', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        syncId: syncEvent.syncId,
        filename: syncEvent.filename,
        action: syncEvent.action,
        version: syncEvent.version,
      }),
    });
  } catch {
    // Ignore ACK failure if server disconnected
  }
}

function connectSyncStream() {
  if (typeof EventSource === 'undefined') return;
  const es = new EventSource('/api/events');

  es.addEventListener('connected', () => {
    els.connectionBadge.classList.remove('offline');
    els.connectionText.textContent = 'Online (Synced)';
    fetchAllData();
  });

  // Real-time broadcasted data change from server
  es.addEventListener('sync', async (e) => {
    try {
      const payload = JSON.parse(e.data);
      await fetchAllData();
      await sendSyncAck(payload);

      if (payload.initiatedBy && payload.initiatedBy !== currentClientIp) {
        const verText = payload.version ? ` (v${payload.version})` : '';
        const conflictNote = payload.conflictResolved ? ' [Conflict Resolved]' : '';
        showToast(
          `Synced ${payload.action}: "${payload.filename}"${verText} from ${payload.initiatedBy}${conflictNote}`,
          'info'
        );
      }
    } catch {
      await fetchAllData();
    }
  });

  // Debounced log refresh so ACK & GET entries show up live
  es.addEventListener('logs', () => {
    clearTimeout(logRefreshTimer);
    logRefreshTimer = setTimeout(fetchLogsOnly, 250);
  });

  es.onerror = () => {
    els.connectionBadge.classList.add('offline');
    els.connectionText.textContent = 'Reconnecting...';
  };
}

function uploadFilePut(file) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const url = `/api/files/${encodeURIComponent(file.name)}`;

    els.uploadBanner.classList.remove('hidden');
    els.uploadBannerText.textContent = `PUT /api/files/${file.name} (${formatBytes(file.size)})`;
    els.uploadBannerPct.textContent = '0%';
    els.uploadBannerBar.style.width = '0%';

    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable) {
        const pct = Math.round((e.loaded / e.total) * 100);
        els.uploadBannerPct.textContent = `${pct}%`;
        els.uploadBannerBar.style.width = `${pct}%`;
      }
    });

    xhr.addEventListener('load', () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        els.uploadBannerPct.textContent = '100%';
        els.uploadBannerBar.style.width = '100%';
        try {
          resolve(JSON.parse(xhr.responseText));
        } catch {
          resolve({});
        }
      } else {
        reject(new Error(`Upload failed (HTTP ${xhr.status})`));
      }
    });

    xhr.addEventListener('error', () => reject(new Error('Network error during PUT upload')));

    xhr.open('PUT', url, true);
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.send(file);
  });
}

async function handleUploadList(fileList) {
  if (!fileList || fileList.length === 0 || isUploading) return;
  isUploading = true;
  try {
    for (const file of Array.from(fileList)) {
      const result = await uploadFilePut(file);
      const ver = result?.file?.version ? ` (v${result.file.version})` : '';
      const conflict = result?.conflictResolved ? ' — Conflict resolved (Last-Write-Wins)' : '';
      showToast(`Uploaded "${file.name}"${ver}${conflict}`, 'success');
    }
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    isUploading = false;
    els.globalFileInput.value = '';
    setTimeout(() => {
      if (!isUploading) els.uploadBanner.classList.add('hidden');
    }, 900);
    await fetchAllData();
  }
}

async function handleDelete(filename) {
  if (!confirm(`Delete "${filename}" from the server?`)) return;
  try {
    const res = await fetch(`/api/files/${encodeURIComponent(filename)}`, { method: 'DELETE' });
    if (!res.ok) throw new Error(`Delete failed (HTTP ${res.status})`);
    showToast(`Deleted "${filename}"`, 'success');
    await fetchAllData();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// Navigation
els.navItems.forEach((btn) => {
  btn.addEventListener('click', () => switchView(btn.dataset.view));
});

document.addEventListener('click', (e) => {
  const gotoBtn = e.target.closest('[data-goto]');
  if (gotoBtn) {
    switchView(gotoBtn.dataset.goto);
    return;
  }

  const delBtn = e.target.closest('[data-delete]');
  if (delBtn) {
    handleDelete(delBtn.getAttribute('data-delete'));
  }
});

// Upload triggers
[els.quickUploadBtn, els.cardUploadBtn, els.filesUploadBtn].forEach((btn) => {
  btn.addEventListener('click', () => els.globalFileInput.click());
});

els.globalFileInput.addEventListener('change', (e) => handleUploadList(e.target.files));

// Drop Zone
els.dropZone.addEventListener('click', () => els.globalFileInput.click());
els.dropZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  els.dropZone.classList.add('dragover');
});
els.dropZone.addEventListener('dragleave', () => els.dropZone.classList.remove('dragover'));
els.dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  els.dropZone.classList.remove('dragover');
  handleUploadList(e.dataTransfer.files);
});

// Search & Refresh
els.fileSearchInput.addEventListener('input', renderAllFilesTable);
els.refreshFilesBtn.addEventListener('click', fetchAllData);
els.refreshLogsBtn.addEventListener('click', fetchAllData);

// Initial load, real-time SSE sync stream, & lightweight fallback sync
fetchAllData();
connectSyncStream();
setInterval(fetchAllData, 10000);

/* =====================================================================
   Interactive "How to Use" Guided Tour
   ===================================================================== */
const TOUR_STORAGE_KEY = 'lanFileServer_tourDone_v1';

const tourSteps = [
  {
    selector: '.topbar-right',
    title: '1. Your Client IP & Live Sync Status',
    body: 'This badge shows your laptop’s unique LAN IP address and confirms you are connected to the centralized File Server with real-time synchronization.',
  },
  {
    selector: '#quickUploadBtn',
    title: '2. Send / Upload a File (HTTP PUT)',
    body: 'Click <code>Quick Upload (PUT)</code> anytime to send a file from this laptop to the central server. All other connected laptops will receive the update automatically.',
  },
  {
    selector: '.overview-grid',
    title: '3. Server Overview & Quick Navigation',
    body: 'Check the Server IP, total files stored, and transfer counts here. Click <code>VIEW</code> or <code>UPLOAD</code> to jump straight to All Files, Upload, or the full Activity Log.',
  },
  {
    selector: '#panelUploads',
    title: '4. Receive / Download Files (HTTP GET)',
    body: 'Uploaded files appear here with their uploader IP and version badge (<code>v1</code>, <code>v2</code>). Click a filename or <code>GET</code> to download it, or <code>Delete</code> to remove it.',
  },
  {
    selector: '#panelActivity',
    title: '5. Live Sync & Activity Log (SYNC / ACK)',
    body: 'Watch every <code>PUT</code>, <code>GET</code>, <code>DELETE</code>, server <code>SYNC</code> broadcast, and client <code>ACK</code> confirmation happen in real time across the switch!',
  },
];

const tourEls = {
  startBtn: document.getElementById('startTourBtn'),
  overlay: document.getElementById('tourOverlay'),
  spotlight: document.getElementById('tourSpotlight'),
  card: document.getElementById('tourCard'),
  stepBadge: document.getElementById('tourStepBadge'),
  title: document.getElementById('tourTitle'),
  body: document.getElementById('tourBody'),
  skipBtn: document.getElementById('tourSkipBtn'),
  prevBtn: document.getElementById('tourPrevBtn'),
  nextBtn: document.getElementById('tourNextBtn'),
};

let tourActive = false;
let tourIndex = 0;

function positionTourStep() {
  if (!tourActive) return;
  const step = tourSteps[tourIndex];
  const target = document.querySelector(step.selector);
  if (!target) return;

  const rect = target.getBoundingClientRect();
  const pad = 6;

  tourEls.spotlight.style.top = `${Math.max(4, rect.top - pad)}px`;
  tourEls.spotlight.style.left = `${Math.max(4, rect.left - pad)}px`;
  tourEls.spotlight.style.width = `${rect.width + pad * 2}px`;
  tourEls.spotlight.style.height = `${rect.height + pad * 2}px`;

  // Measure card after content update
  const cardWidth = tourEls.card.offsetWidth || 340;
  const cardHeight = tourEls.card.offsetHeight || 190;
  const margin = 14;

  // Prefer placing below target; if not enough room, place above; clamp horizontally
  let top = rect.bottom + margin;
  if (top + cardHeight > window.innerHeight - 12) {
    top = rect.top - cardHeight - margin;
  }
  if (top < 12) {
    top = Math.max(12, (window.innerHeight - cardHeight) / 2);
  }

  let left = rect.left;
  if (left + cardWidth > window.innerWidth - 12) {
    left = window.innerWidth - cardWidth - 12;
  }
  if (left < 12) left = 12;

  tourEls.card.style.top = `${top}px`;
  tourEls.card.style.left = `${left}px`;
}

function renderTourStep() {
  const step = tourSteps[tourIndex];
  tourEls.stepBadge.textContent = `Step ${tourIndex + 1} of ${tourSteps.length}`;
  tourEls.title.textContent = step.title;
  tourEls.body.innerHTML = step.body;
  tourEls.prevBtn.style.visibility = tourIndex === 0 ? 'hidden' : 'visible';
  tourEls.nextBtn.textContent = tourIndex === tourSteps.length - 1 ? 'Done ✓' : 'Next →';

  const target = document.querySelector(step.selector);
  if (target) {
    target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  requestAnimationFrame(positionTourStep);
  setTimeout(positionTourStep, 260);
}

function startTour() {
  switchView('dashboard');
  tourActive = true;
  tourIndex = 0;
  tourEls.overlay.classList.remove('hidden');
  renderTourStep();
}

function closeTour() {
  tourActive = false;
  tourEls.overlay.classList.add('hidden');
  try {
    localStorage.setItem(TOUR_STORAGE_KEY, '1');
  } catch {
    // Ignore storage restriction
  }
}

if (tourEls.startBtn) {
  tourEls.startBtn.addEventListener('click', startTour);
  tourEls.skipBtn.addEventListener('click', closeTour);

  tourEls.prevBtn.addEventListener('click', () => {
    if (tourIndex > 0) {
      tourIndex -= 1;
      renderTourStep();
    }
  });

  tourEls.nextBtn.addEventListener('click', () => {
    if (tourIndex < tourSteps.length - 1) {
      tourIndex += 1;
      renderTourStep();
    } else {
      closeTour();
    }
  });

  window.addEventListener('resize', positionTourStep);
  window.addEventListener('scroll', positionTourStep, true);
  document.addEventListener('keydown', (e) => {
    if (!tourActive) return;
    if (e.key === 'Escape') closeTour();
    if (e.key === 'ArrowRight') tourEls.nextBtn.click();
    if (e.key === 'ArrowLeft' && tourIndex > 0) tourEls.prevBtn.click();
  });

  // Auto-launch on first visit
  let alreadySeen = false;
  try {
    alreadySeen = localStorage.getItem(TOUR_STORAGE_KEY) === '1';
  } catch {
    alreadySeen = false;
  }
  if (!alreadySeen) {
    setTimeout(startTour, 450);
  }
}
