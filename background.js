let running = false;
let stopRequested = false;
let paused = false;

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg.action === 'start') {
    if (!running) {
      stopRequested = false;
      paused = false;
      startProcess();
    } else {
      sendLog('Already running.');
    }
  } else if (msg.action === 'stop') {
    stopRequested = true;
  } else if (msg.action === 'pause') {
    paused = true;
    sendStatus('Paused');
    sendLog('Paused by user.');
  } else if (msg.action === 'resume') {
    paused = false;
    sendStatus('Running');
    sendLog('Resumed by user.');
  } else if (msg.action === 'setStatus' && msg.status) {
    sendStatus(msg.status);
  }
});

async function sendLog(text) {
  chrome.runtime.sendMessage({type:'log', text});
}
function sendStatus(text) {
  chrome.runtime.sendMessage({type:'status', text});
}

async function startProcess() {
  running = true;
  try {
    const {
      emails = [],
      sites = [],
      delay = 3000,
      autoSubmit = false,
      autoSubmitAll = false,
      allowed = [],
      name, phone,
      personalEmail, dob
    } = await chrome.storage.local.get(['emails','sites','delay','autoSubmit','autoSubmitAll','allowed','name','phone','personalEmail','dob']);

    if (!emails.length || !sites.length) {
      sendLog('Missing emails or sites - aborting.');
      running = false;
      return;
    }

    let emailIdx = 0;
    for (let site of sites) {
      if (stopRequested) break;
      // If paused, wait until resumed or stopped
      while (paused && !stopRequested) {
        await sleep(500);
      }
      if (stopRequested) break;

      const email = emails[emailIdx % emails.length];
      emailIdx++;

      sendLog(`Opening ${site} with ${email}`);
      try {
        const tab = await chrome.tabs.create({url: site});
        const detectionResult = await waitForDetection(tab.id, 15000, {email, autoSubmit, autoSubmitAll, allowed, name, phone, personalEmail, dob});
        sendLog(`Result for ${site}: ${detectionResult.status} ${detectionResult.note || ''}`);
      } catch (err) {
        sendLog(`Error opening ${site}: ${err.message}`);
      }

      // after one site, respect delay (but allow interruption)
      let waited = 0;
      while (waited < delay && !stopRequested) {
        if (!paused) {
          const step = Math.min(500, delay - waited);
          await sleep(step);
          waited += step;
        } else {
          await sleep(500);
        }
      }
    }
    sendLog('Process finished (or stopped).');
    sendStatus('Idle');
  } catch (e) {
    sendLog('Unexpected error: ' + e.message);
  } finally {
    running = false;
    stopRequested = false;
    paused = false;
  }
}

function sleep(ms) { return new Promise(res => setTimeout(res, ms)); }

function waitForDetection(tabId, timeoutMs, payload) {
  return new Promise((resolve) => {
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      resolve({status: 'timeout', note: 'No response from page within timeout'});
      // close tab after 3s as well if still open
      setTimeout(()=> {
        try { chrome.tabs.remove(tabId); } catch(e){}
      }, 3000);
    }, timeoutMs);

    function onMessage(message, sender) {
      if (!sender.tab || sender.tab.id !== tabId) return;
      if (['detected','not_found','error','skipped'].includes(message.type)) {
        clearTimeout(timer);
        chrome.runtime.onMessage.removeListener(onMessage);
        // close tab after 6 seconds
        setTimeout(()=> {
          try { chrome.tabs.remove(tabId); } catch(e){}
        }, 3000);
        resolve({status: message.type, note: message.note || ''});
      } else if (message.type === 'ready_for_fill' || message.type === 'ready') {
        // send payload into the page
        chrome.scripting.executeScript({
          target: {tabId},
          func: (payload) => window.postMessage({type: 'EXT_FILL_REQUEST', payload}, '*'),
          args: [payload]
        });
      }
    }
    chrome.runtime.onMessage.addListener(onMessage);
  });
}
