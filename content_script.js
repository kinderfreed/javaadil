(function() {
  const EMAIL_KEYWORDS = ['email','e-mail','newsletter','subscribe','sign up','signup','mailing','courriel'];
  const BUTTON_KEYWORDS = ['subscribe','sign up','submit','join','send'];
  const CAPTCHA_KEYWORDS = ['captcha','g-recaptcha','hcaptcha'];

  window.addEventListener('message', async (ev) => {
    if (!ev.data || ev.data.type !== 'EXT_FILL_REQUEST') return;
    await tryFill(ev.data.payload);
  });

  chrome.runtime.sendMessage({type: 'ready', note: 'content script loaded'});

  async function tryFill({email, autoSubmit, autoSubmitAll, allowed, name, phone, personalEmail, dob}) {
    try {
      const domain = window.location.hostname;
      const allowedDomains = allowed || [];

      if (detectCaptcha()) {
        chrome.runtime.sendMessage({type: 'skipped', note: 'CAPTCHA detected'});
        return;
      }

      const input = findEmailInput();
      if (!input) {
        chrome.runtime.sendMessage({type: 'not_found', note: 'No email field found'});
        return;
      }

      // Main list-email fill
      input.focus();
      input.value = email || '';
      input.dispatchEvent(new Event('input', {bubbles:true}));
      input.dispatchEvent(new Event('change', {bubbles:true}));

      // Fill personal data fields: personalEmail (other email fields), name, phone, dob
      fillPersonalData({name, phone, personalEmail, dob});

      showOverlay(`Filled email and personal data.`, 8000);

      const shortDomain = domain.replace(/^www\./,'');
      const shouldAutoSubmit = autoSubmit && (autoSubmitAll || allowedDomains.includes(shortDomain));

      if (shouldAutoSubmit) {
        const submitted = trySubmitForm(input);
        chrome.runtime.sendMessage({type:'detected', note: submitted ? 'Filled and auto-submitted' : 'Filled but could not auto-submit'});
      } else {
        chrome.runtime.sendMessage({type:'detected', note:'Filled (manual submit required)'});
      }
    } catch (err) {
      chrome.runtime.sendMessage({type:'error', note: err.message});
    }
  }

  function detectCaptcha() {
    const els = Array.from(document.querySelectorAll('iframe, div'));
    return els.some(el => CAPTCHA_KEYWORDS.some(k => (String(el.id) + ' ' + String(el.className)).toLowerCase().includes(k)));
  }

  function fillPersonalData({name, phone, personalEmail, dob}) {
    const fields = Array.from(document.querySelectorAll('input, textarea, select'));
    for (let f of fields) {
      const attrs = ((f.name||'') + ' ' + (f.id||'') + ' ' + (f.placeholder||'') + ' ' + (f.getAttribute('aria-label')||'')).toLowerCase();
      try {
        if (attrs.includes('name') && name) {
          f.focus(); f.value = name; f.dispatchEvent(new Event('input',{bubbles:true}));
        } else if ((attrs.includes('phone') || attrs.includes('tel')) && phone) {
          f.focus(); f.value = phone; f.dispatchEvent(new Event('input',{bubbles:true}));
        } else if ((attrs.includes('email') || attrs.includes('courriel')) && personalEmail) {
          // avoid overwriting the main email input; fill other email-like inputs
          if (f.type !== 'email' || f !== document.activeElement) {
            f.focus(); f.value = personalEmail; f.dispatchEvent(new Event('input',{bubbles:true}));
          }
        } else if ((attrs.includes('birth') || attrs.includes('dob') || attrs.includes('date') || attrs.includes('naissance')) && dob) {
          try {
            if (f.type === 'date') {
              f.value = dob;
            } else {
              f.value = dob;
            }
            f.dispatchEvent(new Event('input',{bubbles:true}));
          } catch(e){}
        }
      } catch(e){}
    }
  }

  function findEmailInput(){
    let el = document.querySelector('input[type="email"]');
    if (el) return el;
    const inputs = Array.from(document.querySelectorAll('input[type="text"], input'));
    for (let input of inputs) {
      const attrs = ((input.name||'') + ' ' + (input.id||'') + ' ' + (input.placeholder||'') + ' ' + (input.getAttribute('aria-label')||'')).toLowerCase();
      for (let kw of EMAIL_KEYWORDS) {
        if (attrs.includes(kw)) return input;
      }
    }
    return null;
  }

  function trySubmitForm(input) {
    const form = input.form;
    if (form) {
      try {
        const btn = form.querySelector('button, input[type="submit"]');
        if (btn) { btn.click(); return true; } else { form.submit(); return true; }
      } catch { return false; }
    } else {
      const container = input.closest('div, section, form') || document.body;
      const possible = Array.from(container.querySelectorAll('button, input[type="button"], input[type="submit"], a'));
      for (let p of possible) {
        const text = (p.innerText || p.value || '').toLowerCase();
        for (let kw of BUTTON_KEYWORDS) {
          if (text.includes(kw)) { p.click(); return true; }
        }
      }
      return false;
    }
  }

  function showOverlay(text, ttl=5000) {
    const id = 'ext-newsletter-overlay';
    let overlay = document.getElementById(id);
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = id;
      overlay.style.position = 'fixed';
      overlay.style.right = '12px';
      overlay.style.bottom = '12px';
      overlay.style.background = 'rgba(2,6,23,0.9)';
      overlay.style.color = 'white';
      overlay.style.padding = '10px 12px';
      overlay.style.borderRadius = '8px';
      overlay.style.zIndex = 2147483647;
      overlay.style.fontSize = '13px';
      overlay.style.maxWidth = '320px';
      overlay.style.whiteSpace = 'pre-wrap';
      overlay.style.boxShadow = '0 6px 18px rgba(0,0,0,0.6)';
      document.body.appendChild(overlay);
    }
    overlay.textContent = text;
    overlay.style.display = 'block';
    setTimeout(()=>{ overlay.style.display = 'none'; }, ttl);
  }

  // notify background we're ready to receive full payload
  chrome.runtime.sendMessage({type: 'ready_for_fill'});
})();
