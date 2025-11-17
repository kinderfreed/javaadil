// popup.js (fixes import overwrite bug, adds pause/resume, address replaced by personalEmail)
const startBtn = document.getElementById('start');
const pauseBtn = document.getElementById('pause');
const stopBtn = document.getElementById('stop');
const clearLogsBtn = document.getElementById('clearLogs');
const importEmailsBtn = document.getElementById('importEmailsBtn');
const importSitesBtn = document.getElementById('importSitesBtn');
const emailsFileInput = document.getElementById('emailsFile');
const sitesFileInput = document.getElementById('sitesFile');

const logEl = document.getElementById('log');
const autoSubmitEl = document.getElementById('autoSubmit');
const autoSubmitAllEl = document.getElementById('autoSubmitAll');
const allowedEl = document.getElementById('allowed');
const nameEl = document.getElementById('name');
const phoneEl = document.getElementById('phone');
const delayEl = document.getElementById('delay');
const personalEmailEl = document.getElementById('personalEmail');
const dobEl = document.getElementById('dob');

const emailsCountEl = document.getElementById('emailsCount');
const sitesCountEl = document.getElementById('sitesCount');
const statusText = document.getElementById('statusText');

let isPaused = false;

function log(msg) {
  const p = document.createElement('div');
  p.textContent = `[${new Date().toLocaleTimeString()}] ${msg}`;
  logEl.prepend(p);
}

function setCounts(emails, sites) {
  emailsCountEl.textContent = `${(emails && emails.length) || 0} emails`;
  sitesCountEl.textContent = `${(sites && sites.length) || 0} sites`;
}

// parse file text into lines (supports CSV with comma-separated single column)
function parseListFromText(text) {
  const lines = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (lines.length === 1 && lines[0].includes(',')) {
    return lines[0].split(',').map(s=>s.trim()).filter(Boolean);
  }
  return lines;
}

importEmailsBtn.addEventListener('click', () => emailsFileInput.click());
importSitesBtn.addEventListener('click', () => sitesFileInput.click());

emailsFileInput.addEventListener('change', async (ev) => {
  const f = ev.target.files[0];
  if (!f) return;
  try {
    const txt = await f.text();
    const list = parseListFromText(txt);
    // Merge safely with existing storage to avoid overwriting sites
    const cur = await chrome.storage.local.get(['emails','sites']);
    const existing = Array.isArray(cur.emails) ? cur.emails : [];
    const merged = existing.concat(list);
    // optional dedupe
    const dedup = Array.from(new Set(merged));
    await chrome.storage.local.set({emails: dedup, sites: cur.sites || []});
    setCounts(dedup, cur.sites || []);
    log(`Imported ${list.length} emails (hidden). Total now: ${dedup.length}.`);
  } catch (err) {
    log('Erreur import emails: ' + err.message);
  } finally {
    emailsFileInput.value = '';
  }
});

sitesFileInput.addEventListener('change', async (ev) => {
  const f = ev.target.files[0];
  if (!f) return;
  try {
    const txt = await f.text();
    const list = parseListFromText(txt);
    const normalized = list.map(s => {
      if (/^https?:\/\//i.test(s)) return s;
      return (s.startsWith('http') ? s : 'https://' + s);
    });
    // Merge safely with existing storage
    const cur = await chrome.storage.local.get(['emails','sites']);
    const existing = Array.isArray(cur.sites) ? cur.sites : [];
    const merged = existing.concat(normalized);
    const dedup = Array.from(new Set(merged));
    await chrome.storage.local.set({sites: dedup, emails: cur.emails || []});
    setCounts(cur.emails || [], dedup);
    log(`Imported ${normalized.length} sites (hidden). Total now: ${dedup.length}.`);
  } catch (err) {
    log('Erreur import sites: ' + err.message);
  } finally {
    sitesFileInput.value = '';
  }
});

startBtn.addEventListener('click', async () => {
  const delay = parseInt(delayEl.value, 10) || 3000;
  const autoSubmit = autoSubmitEl.checked;
  const autoSubmitAll = autoSubmitAllEl.checked;
  const allowed = allowedEl.value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  const name = nameEl.value;
  const phone = phoneEl.value;
  const personalEmail = personalEmailEl.value;
  const dob = dobEl.value;

  const res = await chrome.storage.local.get(['emails','sites']);
  const emails = res.emails || [];
  const sites = res.sites || [];

  if (emails.length === 0 || sites.length === 0) {
    log('Fournir au moins une liste d\'emails et une liste de sites via import.');
    return;
  }

  await chrome.storage.local.set({delay, autoSubmit, autoSubmitAll, allowed, name, phone, personalEmail, dob});
  chrome.runtime.sendMessage({action: 'start'});
  chrome.runtime.sendMessage({action: 'setStatus', status: 'running'});
  log('Démarrage lancé.');
  statusText.textContent = 'Running';
});

pauseBtn.addEventListener('click', async () => {
  isPaused = !isPaused;
  if (isPaused) {
    chrome.runtime.sendMessage({action: 'pause'});
    pauseBtn.textContent = 'Resume';
    statusText.textContent = 'Paused';
    log('Pause activée.');
  } else {
    chrome.runtime.sendMessage({action: 'resume'});
    pauseBtn.textContent = 'Pause';
    statusText.textContent = 'Running';
    log('Reprise.');
  }
});

stopBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({action: 'stop'});
  log('Arrêt demandé.');
  statusText.textContent = 'Stopping';
});

clearLogsBtn.addEventListener('click', () => {
  logEl.innerHTML = '';
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'log') log(msg.text);
  if (msg.type === 'status') statusText.textContent = msg.text;
});

// load saved settings and counts
chrome.storage.local.get(['emails','sites','delay','autoSubmit','autoSubmitAll','allowed','name','phone','personalEmail','dob']).then(res=>{
  if (res.delay) delayEl.value = res.delay;
  if (res.autoSubmit) autoSubmitEl.checked = res.autoSubmit;
  if (res.autoSubmitAll) autoSubmitAllEl.checked = res.autoSubmitAll;
  if (res.allowed) allowedEl.value = (Array.isArray(res.allowed)? res.allowed.join('\n') : res.allowed || '');
  if (res.name) nameEl.value = res.name;
  if (res.phone) phoneEl.value = res.phone;
  if (res.personalEmail) personalEmailEl.value = res.personalEmail;
  if (res.dob) dobEl.value = res.dob;

  const emails = Array.isArray(res.emails) ? res.emails : [];
  const sites = Array.isArray(res.sites) ? res.sites : [];
  setCounts(emails, sites);
}).catch(err => log('Erreur lecture settings: ' + err.message));
