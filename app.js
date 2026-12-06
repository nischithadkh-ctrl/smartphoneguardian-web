(() => {
  const STORAGE_KEY = 'smartphone-guardian-web-v1';
  const blankState = { contacts: [], history: [], location: null, profile: null, signedIn: false };
  let state = loadState();
  let monitoring = false;
  let monitorTimer = null;
  let sosTimer = null;
  let editingContactId = null;
  let toastTimer = null;
  let sosSending = false;
  let activeAlertType = 'practice';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      return {
        contacts: Array.isArray(saved.contacts) ? saved.contacts : [],
        history: Array.isArray(saved.history) ? saved.history : [],
        location: saved.location && Number.isFinite(saved.location.latitude) ? saved.location : null,
        profile: saved.profile && typeof saved.profile.name === 'string' && typeof saved.profile.email === 'string' ? saved.profile : null,
        signedIn: typeof saved.signedIn === 'boolean' ? saved.signedIn : Boolean(saved.profile)
      };
    } catch {
      return { ...blankState };
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      showToast('Could not save in this browser.');
    }
  }

  function initials(name) {
    return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
  }

  function renderProfile() {
    const profile = state.signedIn ? state.profile : null;
    $('#profile-name').textContent = profile?.name || 'Guest profile';
    $('#profile-email').textContent = profile?.email || 'Signed out';
    $('#profile-avatar').textContent = profile ? initials(profile.name) : 'SG';
    $('#profile-button').setAttribute('aria-label', profile ? `Profile for ${profile.name}` : 'Profile, register or sign in');
    $('#profile-action').textContent = 'Sign out';
    $('#profile-action').hidden = !profile;
  }

  function formatDate(value, options = { month: 'short', day: 'numeric', year: 'numeric' }) {
    return new Intl.DateTimeFormat(undefined, options).format(new Date(value));
  }

  function showToast(message) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2400);
  }

  function normalizePhone(value) {
    const phone = String(value || '').trim().replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '');
    return /^\+?\d{5,20}$/.test(phone) ? phone : '';
  }

  function isFast2SmsNumber(phone) {
    return /^\+91[6-9]\d{9}$/.test(phone);
  }

  function buildAlertMessage(alertType) {
    const name = state.profile?.name?.trim();
    const location = state.location
      ? `https://maps.google.com/?q=${encodeURIComponent(`${state.location.latitude},${state.location.longitude}`)}`
      : '';
    if (alertType === 'emergency') {
      return [
        'SMARTPHONE GUARDIAN EMERGENCY SOS',
        `Emergency: ${name || 'the user'} may need urgent help.`,
        location ? `Current location: ${location}` : 'Current location is unavailable.',
        'Please contact the user or local emergency services if needed.'
      ].join('\n');
    }
    return [
      'SMARTPHONE GUARDIAN PRACTICE SOS — TEST MESSAGE',
      `This is a practice alert from ${name || 'your trusted contact'}. This is only a test; no emergency assistance is needed.`,
      location ? `Current location: ${location}` : 'Current location is unavailable.'
    ].join('\n');
  }

  function goTo(page) {
    const valid = ['overview', 'contacts', 'location', 'history'].includes(page) ? page : 'overview';
    $$('.page').forEach((item) => item.classList.toggle('active', item.id === `page-${valid}`));
    $$('.nav-item').forEach((item) => item.classList.toggle('active', item.dataset.page === valid));
    const titles = { overview: 'Overview', contacts: 'Trusted contacts', location: 'Location', history: 'Alert history' };
    $('#page-title').textContent = titles[valid];
    history.replaceState(null, '', `#${valid}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderContacts() {
    $('#contact-count').textContent = state.contacts.length;
    const dashboard = $('#dashboard-contacts');
    if (state.contacts.length) {
      dashboard.innerHTML = state.contacts.slice(0, 3).map((contact) => `
        <div class="contact-row"><span class="contact-avatar">${escapeHtml(initials(contact.name))}</span>
          <span><span class="contact-name">${escapeHtml(contact.name)}</span><span class="contact-phone">${escapeHtml(contact.phone)}</span></span></div>`).join('');
    } else {
      dashboard.innerHTML = '<div class="contact-empty">No trusted contacts added yet.</div>';
    }

    const list = $('#contacts-list');
    $('#empty-contacts').hidden = state.contacts.length > 0;
    list.innerHTML = state.contacts.map((contact) => `
      <div class="contact-table-row" data-id="${escapeHtml(contact.id)}">
        <span class="contact-ident"><span class="contact-avatar">${escapeHtml(initials(contact.name))}</span><strong>${escapeHtml(contact.name)}</strong></span>
        <span>${escapeHtml(contact.phone)}</span><span class="added-date">${escapeHtml(formatDate(contact.addedAt))}</span>
        <span class="row-actions"><button class="small-action edit-contact" aria-label="Edit ${escapeHtml(contact.name)}" title="Edit"><svg class="control-icon"><use href="#i-edit"></use></svg></button><button class="small-action delete delete-contact" aria-label="Delete ${escapeHtml(contact.name)}" title="Delete"><svg class="control-icon"><use href="#i-close"></use></svg></button></span>
      </div>`).join('');
  }

  function renderHistory() {
    const list = $('#history-list');
    $('#empty-history').hidden = state.history.length > 0;
    list.innerHTML = state.history.map((event) => `
      <div class="history-row"><span class="event-name"><span class="event-icon">✳</span>${escapeHtml(event.type)}</span>
        <span class="event-date">${escapeHtml(formatDate(event.createdAt, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}</span>
        <span class="event-location">${escapeHtml(event.location || 'Not shared')}</span><span class="event-status">${event.type === 'Emergency SOS' ? 'EMERGENCY' : 'PRACTICE'}</span></div>`).join('');
  }

  function renderLocation() {
    const loc = state.location;
    if (!loc) return;
    $('#location-value').textContent = 'Available';
    $('#location-foot').textContent = 'Captured with your permission';
    $('#coords-title').textContent = 'Position captured';
    $('#coords-copy').textContent = `Updated ${formatDate(loc.capturedAt, { hour: 'numeric', minute: '2-digit' })}. Coordinates are stored in this browser.`;
    $('#latitude').textContent = Number(loc.latitude).toFixed(5);
    $('#longitude').textContent = Number(loc.longitude).toFixed(5);
    $('#loc-status').textContent = 'Location captured in this browser';
    $('.map-foot .status-dot').classList.add('on');
    $('#map-label').textContent = `${Number(loc.latitude).toFixed(3)}, ${Number(loc.longitude).toFixed(3)}`;
    $('.map-pin').classList.add('visible');
    const maps = $('#maps-link');
    maps.href = `https://maps.google.com/?q=${encodeURIComponent(`${loc.latitude},${loc.longitude}`)}`;
    maps.classList.remove('disabled');
  }

  function addContact() {
    editingContactId = null;
    $('#contact-form').reset();
    $('#contact-dialog-title').textContent = 'Add a contact';
    $('#contact-dialog').showModal();
    setTimeout(() => $('#contact-name').focus(), 40);
  }

  function openRegistration() {
    $('#register-form').hidden = false;
    $('#signin-form').hidden = true;
    $('#auth-title').textContent = 'Create your profile';
    $('#register-name').value = state.profile?.name || '';
    $('#register-email').value = state.profile?.email || '';
    $('#register-dialog').showModal();
    setTimeout(() => $('#register-name').focus(), 40);
  }

  function openSignIn() {
    $('#register-form').hidden = true;
    $('#signin-form').hidden = false;
    $('#auth-title').textContent = 'Sign in';
    $('#signin-email').value = '';
    $('#register-dialog').showModal();
    setTimeout(() => $('#signin-email').focus(), 40);
  }

  function openProfile() {
    if (!state.signedIn || !state.profile) return openRegistration();
    $('#profile-dialog-name').textContent = state.profile.name;
    $('#profile-dialog-email').textContent = state.profile.email;
    $('#profile-dialog').showModal();
  }

  function editContact(contact) {
    editingContactId = contact.id;
    $('#contact-dialog-title').textContent = 'Edit contact';
    $('#contact-name').value = contact.name;
    $('#contact-phone').value = contact.phone;
    $('#contact-dialog').showModal();
    setTimeout(() => $('#contact-name').focus(), 40);
  }

  function openSOS(alertType = 'practice') {
    clearInterval(sosTimer);
    sosSending = false;
    activeAlertType = alertType;
    const isEmergency = alertType === 'emergency';
    let seconds = 10;
    $('#sos-countdown').textContent = seconds;
    $('#sos-countdown').hidden = false;
    $('#sos-title').textContent = isEmergency ? 'Emergency SOS' : 'Practice SOS';
    $('#sos-copy').textContent = isEmergency
      ? 'Emergency alert is ready. It will text your trusted contacts when the countdown ends. Cancel if this is not an emergency, or send now.'
      : 'Confirm to send a clearly labeled practice text to your trusted contacts. If automatic SMS is unavailable, text drafts will be offered instead.';
    $('#sos-result').hidden = true;
    $('#cancel-sos').hidden = false;
    $('#confirm-sos').hidden = false;
    $('#confirm-sos').disabled = false;
    $('#confirm-sos').textContent = isEmergency ? 'Send emergency now' : 'Confirm practice';
    $('#cancel-sos').textContent = isEmergency ? 'Cancel emergency' : 'Cancel practice';
    $('.sos-dialog .eyebrow').textContent = isEmergency ? 'EMERGENCY MODE' : 'PRACTICE MODE';
    $('.sos-close').hidden = false;
    $('#sos-dialog').showModal();
    sosTimer = setInterval(() => {
      seconds -= 1;
      $('#sos-countdown').textContent = Math.max(seconds, 0);
      if (seconds <= 0) {
        clearInterval(sosTimer);
        if (isEmergency) {
          finishSOS(true);
        } else {
          $('#sos-countdown').textContent = 'Ready';
        }
      }
    }, 1000);
  }

  async function finishSOS(confirmed) {
    clearInterval(sosTimer);
    if (!confirmed) {
      $('#sos-dialog').close();
      showToast(activeAlertType === 'emergency' ? 'Emergency cancelled. No alert was sent.' : 'Practice cancelled. No alert was sent.');
      return;
    }
    if (sosSending) return;
    sosSending = true;
    $('#confirm-sos').disabled = true;
    $('#cancel-sos').hidden = true;
    $('#confirm-sos').hidden = true;
    $('.sos-close').hidden = true;
    $('#sos-countdown').hidden = true;
    const isEmergency = activeAlertType === 'emergency';
    $('#sos-copy').textContent = isEmergency
      ? 'Recording the emergency and sending an alert to your trusted contacts…'
      : 'Saving your practice alert and sending a test text to your trusted contacts…';
    const place = state.location ? `${state.location.latitude.toFixed(5)}, ${state.location.longitude.toFixed(5)}` : '';
    state.history.unshift({ id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()), type: isEmergency ? 'Emergency SOS' : 'Practice SOS', createdAt: new Date().toISOString(), location: place });
    saveState();
    renderHistory();
    $('#sos-title').textContent = isEmergency ? 'Emergency recorded' : 'Practice recorded';
    const contacts = state.contacts
      .map((contact) => ({ ...contact, smsPhone: normalizePhone(contact.phone) }))
      .filter((contact) => contact.smsPhone);
    const sendableContacts = contacts.filter((contact) => isFast2SmsNumber(contact.smsPhone));
    let sendResults = null;
    let sendError = '';
    if (sendableContacts.length) {
      const requestId = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const requestBody = {
        confirmed: true,
        alertType: activeAlertType,
        requestId,
        senderName: state.profile?.name || '',
        contacts: sendableContacts.map(({ id, name, smsPhone }) => ({ id, name, phone: smsPhone })),
        location: state.location ? { latitude: state.location.latitude, longitude: state.location.longitude } : null
      };
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 20000);
      try {
        const response = await fetch('/api/send-practice-sos', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody),
          signal: controller.signal
        });
        const data = await response.json().catch(() => null);
        if (Array.isArray(data?.results)) sendResults = data.results;
        else sendError = data?.error || 'Automatic SMS sending is not available on this preview.';
      } catch {
        sendError = 'Automatic SMS sending is not available on this preview.';
      } finally {
        clearTimeout(timeoutId);
      }
    } else if (state.contacts.length) {
      sendError = 'Fast2SMS Quick SMS needs Indian mobile numbers in +91 format.';
    }

    const message = buildAlertMessage(activeAlertType);
    const acceptedIds = new Set((sendResults || []).filter((result) => result.accepted).map((result) => result.id));
    const acceptedCount = acceptedIds.size;
    const fallbackContacts = contacts.filter((contact) => !acceptedIds.has(contact.id));
    const invalidCount = state.contacts.length - contacts.length;
    const links = fallbackContacts.map((contact) =>
      `<a class="button button-outline sms-contact-link" href="sms:${contact.smsPhone}?body=${encodeURIComponent(message)}" target="_blank" rel="noopener noreferrer">Text ${escapeHtml(contact.name)}</a>`
    ).join('');
    let contactStatus;
    if (!state.contacts.length) {
      contactStatus = '<p class="sms-status">No trusted contacts are saved. Add contacts before sending an alert.</p>';
    } else if (acceptedCount === sendableContacts.length && acceptedCount > 0 && !fallbackContacts.length && !invalidCount) {
      contactStatus = `<p class="sms-status">The SMS provider accepted messages for ${acceptedCount} contact${acceptedCount === 1 ? '' : 's'}. Carrier delivery may take time and is not confirmed here.</p>`;
    } else {
      const acceptedLine = acceptedCount
        ? `<p class="sms-status">The SMS provider accepted ${acceptedCount} message${acceptedCount === 1 ? '' : 's'}. Carrier delivery is not confirmed here.</p>`
        : '';
      const fallbackLine = sendError
        || (invalidCount ? 'Some saved contacts have invalid phone numbers and were skipped.' : '')
        || (contacts.length > sendableContacts.length ? 'Automatic Fast2SMS delivery needs Indian mobile numbers in +91 format.' : '')
        || (sendResults ? 'Some texts were not accepted by the SMS provider.' : 'Automatic SMS is not configured on this preview.');
      contactStatus = `${acceptedLine}<p class="sms-status">${escapeHtml(fallbackLine)}${invalidCount ? ` ${invalidCount} contact${invalidCount === 1 ? '' : 's'} with invalid phone numbers skipped.` : ''}</p>${links ? `<div class="sms-contact-actions">${links}</div>` : ''}`;
    }
    $('#sos-result').innerHTML = `<strong>✓ ${isEmergency ? 'Emergency' : 'Practice'} event added to Alert history</strong>${contactStatus}<pre class="sms-message-preview">${escapeHtml(message)}</pre><button type="button" class="button button-outline sms-copy-button" id="copy-sos-message">Copy message</button>`;
    $('#sos-result').hidden = false;
    $('.sos-close').hidden = false;
    $('#copy-sos-message').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(message);
        showToast(`${isEmergency ? 'Emergency' : 'Practice'} message copied.`);
      } catch {
        showToast('Clipboard access is unavailable in this browser.');
      }
    }, { once: true });
    showToast(acceptedCount ? `${isEmergency ? 'Emergency' : 'Practice'} text accepted for ${acceptedCount} contact${acceptedCount === 1 ? '' : 's'}.` : `${isEmergency ? 'Emergency' : 'Practice'} SOS added to local history.`);
    sosSending = false;
  }

  function setMonitoring(active) {
    monitoring = active;
    clearInterval(monitorTimer);
    $('#monitor-dot').style.background = active ? 'var(--green)' : 'var(--amber)';
    $('#monitor-dot').style.boxShadow = active ? '0 0 9px #6fe0ad88' : '0 0 9px #f1c77866';
    $('#monitor-label').textContent = active ? 'PREVIEW RUNNING' : 'MONITORING PAUSED';
    $('#hero-title').textContent = active ? 'Preview is running.' : 'You\'re in control.';
    $('#hero-copy').textContent = active
      ? 'The readings below are sample data for this browser preview.'
      : 'Start a preview session to see how the dashboard responds to sample movement.';
    $('#monitor-button-label').textContent = active ? 'Stop preview' : 'Start preview';
    $('#monitor-button-icon').innerHTML = `<svg><use href="#i-${active ? 'pause' : 'play'}"></use></svg>`;
    if (active) {
      updateSampleReadings();
      monitorTimer = setInterval(updateSampleReadings, 1250);
      showToast('Preview started. Readings are simulated.');
    } else {
      $('#activity-value').textContent = 'At rest';
      $('#confidence-value').textContent = '96%';
      $('#confidence-bar').style.width = '96%';
      $('#accel-value').innerHTML = '0.98 <small>g</small>';
      $('#gyro-value').innerHTML = '0.04 <small>rad/s</small>';
      updateBars([5, 7, 6, 8, 5, 7, 6, 5]);
      updateBars([3, 5, 4, 3, 6, 4, 3, 5], true);
    }
  }

  function updateBars(values, violet = false) {
    const target = violet ? $('#gyro-bars') : $('#accel-bars');
    target.innerHTML = values.map((height) => `<i style="height:${height * 3}px"></i>`).join('');
  }

  function updateSampleReadings() {
    const activities = ['At rest', 'Walking', 'Walking', 'Running', 'At rest'];
    const activity = activities[Math.floor(Math.random() * activities.length)];
    const accel = activity === 'Running' ? 1.65 + Math.random() * .4 : activity === 'Walking' ? 1.08 + Math.random() * .22 : .94 + Math.random() * .12;
    const gyro = activity === 'Running' ? .25 + Math.random() * .4 : activity === 'Walking' ? .1 + Math.random() * .13 : .02 + Math.random() * .06;
    const confidence = 91 + Math.floor(Math.random() * 9);
    $('#activity-value').textContent = activity;
    $('#accel-value').innerHTML = `${accel.toFixed(2)} <small>g</small>`;
    $('#gyro-value').innerHTML = `${gyro.toFixed(2)} <small>rad/s</small>`;
    $('#confidence-value').textContent = `${confidence}%`;
    $('#confidence-bar').style.width = `${confidence}%`;
    const accelBars = Array.from({ length: 8 }, () => 3 + Math.floor(Math.random() * 7));
    const gyroBars = Array.from({ length: 8 }, () => 2 + Math.floor(Math.random() * 6));
    updateBars(accelBars);
    updateBars(gyroBars, true);
    const points = Array.from({ length: 32 }, (_, i) => {
      const value = 92 + Math.random() * 15 + (activity === 'Running' && i % 8 === 4 ? 23 : 0);
      return [i * (640 / 31), value];
    });
    const line = points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
    $('#chart-line').setAttribute('d', line);
    $('#chart-area').setAttribute('d', `${line} L640 150 L0 150 Z`);
  }

  function requestLocation() {
    if (!navigator.geolocation) {
      showToast('This browser does not support location.');
      return;
    }
    const button = $('#locate-button');
    button.disabled = true;
    button.textContent = '⌖ Finding location…';
    navigator.geolocation.getCurrentPosition((position) => {
      state.location = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        capturedAt: new Date().toISOString()
      };
      saveState();
      renderLocation();
      button.disabled = false;
      button.textContent = '⌖ Refresh location';
      showToast('Location captured and saved in this browser.');
    }, (error) => {
      const messages = {
        1: 'Location permission was not granted.',
        2: 'Your location could not be determined.',
        3: 'Location request timed out.'
      };
      button.disabled = false;
      button.textContent = '⌖ Get my location';
      showToast(messages[error.code] || 'Could not get your location.');
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 15000 });
  }

  function bindEvents() {
    $$('.nav-item').forEach((button) => button.addEventListener('click', () => {
      if (button.id === 'profile-button') {
        openProfile();
        return;
      }
      goTo(button.dataset.page);
    }));
    $('#profile-action').addEventListener('click', () => {
      if (!state.signedIn) return openSignIn();
      state.signedIn = false;
      saveState();
      renderProfile();
      showToast('Signed out on this device.');
    });
    $('#show-signin').addEventListener('click', openSignIn);
    $('#show-register').addEventListener('click', openRegistration);
    $$('[data-go]').forEach((button) => button.addEventListener('click', () => goTo(button.dataset.go)));
    $('#monitor-button').addEventListener('click', () => setMonitoring(!monitoring));
    $('#sos-button').addEventListener('click', openSOS);
    $('#emergency-sos-button').addEventListener('click', () => openSOS('emergency'));
    $('#cancel-sos').addEventListener('click', () => finishSOS(false));
    $('#confirm-sos').addEventListener('click', () => finishSOS(true));
    $('#add-contact-button').addEventListener('click', addContact);
    $('#empty-add-button').addEventListener('click', addContact);
    $('#dashboard-contacts').addEventListener('click', (event) => {
      if (event.target.closest('button')) goTo('contacts');
    });
    $('#contact-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const name = $('#contact-name').value.trim();
      const phone = $('#contact-phone').value.trim();
      if (!name || !isFast2SmsNumber(normalizePhone(phone))) {
        showToast('Enter an Indian mobile number in +91 format, such as +919876543210.');
        return;
      }
      if (editingContactId) {
        const contact = state.contacts.find((item) => item.id === editingContactId);
        if (contact) Object.assign(contact, { name, phone });
        showToast('Contact updated.');
      } else {
        state.contacts.push({ id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()), name, phone, addedAt: new Date().toISOString() });
        showToast('Contact saved in this browser.');
      }
      saveState();
      renderContacts();
      $('#contact-dialog').close();
    });
    $('#register-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const name = $('#register-name').value.trim();
      const email = $('#register-email').value.trim();
      if (!name || !email) return;
      state.profile = { name, email };
      state.signedIn = true;
      saveState();
      renderProfile();
      $('#register-dialog').close();
      showToast('Profile saved in this browser.');
    });
    $('#signin-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const email = $('#signin-email').value.trim().toLowerCase();
      if (!state.profile || state.profile.email.toLowerCase() !== email) {
        showToast('No matching profile saved in this browser.');
        return;
      }
      state.signedIn = true;
      saveState();
      renderProfile();
      $('#register-dialog').close();
      showToast('Signed in on this device.');
    });
    $('#contacts-list').addEventListener('click', (event) => {
      const row = event.target.closest('.contact-table-row');
      if (!row) return;
      const contact = state.contacts.find((item) => item.id === row.dataset.id);
      if (!contact) return;
      if (event.target.closest('.edit-contact')) editContact(contact);
      if (event.target.closest('.delete-contact') && confirm(`Remove ${contact.name} from your trusted contacts?`)) {
        state.contacts = state.contacts.filter((item) => item.id !== contact.id);
        saveState();
        renderContacts();
        showToast('Contact removed.');
      }
    });
    $('#locate-button').addEventListener('click', requestLocation);
    $('#clear-history-button').addEventListener('click', () => {
      if (!state.history.length) return showToast('There is no history to clear.');
      if (confirm('Clear all practice events saved in this browser?')) {
        state.history = [];
        saveState();
        renderHistory();
        showToast('Local history cleared.');
      }
    });
    $('#help-button').addEventListener('click', () => $('#info-dialog').showModal());
    $$('[data-close]').forEach((button) => button.addEventListener('click', () => {
      const dialog = document.getElementById(button.dataset.close);
      if (dialog?.open) dialog.close();
    }));
    $('#sos-dialog').addEventListener('close', () => clearInterval(sosTimer));
    window.addEventListener('hashchange', () => {
      const destination = location.hash.slice(1);
      if (destination === 'register') openRegistration();
      else goTo(destination);
    });
  }

  function init() {
    const now = new Date();
    $('#today-label').textContent = new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(now).toUpperCase() + ' · PERSONAL SAFETY';
    $('#date-chip').textContent = formatDate(now, { weekday: 'short', month: 'short', day: 'numeric' });
    renderContacts();
    renderHistory();
    renderLocation();
    renderProfile();
    bindEvents();
    const destination = location.hash.slice(1) || 'overview';
    goTo(destination === 'register' ? 'overview' : destination);
    if (destination === 'register') openRegistration();
  }

  init();
})();

