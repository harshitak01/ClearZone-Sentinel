'use strict';
const factors = [
    ['Pavement distress', 0.25],
    ['Recovery-space deficit', 0.2],
    ['Fixed-object proximity', 0.15],
    ['Operating speed concern', 0.15],
    ['Lighting / visibility deficit', 0.1],
    ['Object severity', 0.1],
    ['Drain / edge condition', 0.05],
  ],
  $ = (s) => document.querySelector(s),
  esc = (s) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
const score = (a) =>
  a ? Math.round(a.reduce((s, v, i) => s + v * factors[i][1], 0) * 100) / 100 : null;
const band = (s) => (s == null ? 'Unscored' : s >= 4 ? 'High' : s >= 2.5 ? 'Moderate' : 'Lower'),
  color = (s) => (s == null ? '#7c8982' : s >= 4 ? '#bb403a' : s >= 2.5 ? '#b27d23' : '#287d63');
let state = { records: [], official: false, admin: false, user: null },
  map,
  markers,
  positionMarker,
  watch = null,
  lastPosition = null,
  lastSync = 0,
  announced = {},
  demoTimer;
function toast(t) {
  $('#toast').textContent = t;
  $('#toast').style.display = 'block';
  setTimeout(() => ($('#toast').style.display = 'none'), 4000);
}
async function api(body) {
  const res = await fetch(
    '/api/workspace',
    body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : { cache: 'no-store' },
  );
  const d = await res.json();
  if (!res.ok) throw Error(d.error || 'Request failed');
  return d;
}

async function changeAccount(role) {
  try {
    const res = await fetch('/local/account?role=' + role, { method: 'POST' });
    if (!res.ok) throw Error('Could not change local account.');
    $('#accounts').close();
    await load();
    toast(state.user ? 'Signed in locally as ' + state.user.displayName : 'Signed out');
  } catch (e) {
    toast(e.message);
  }
}
document
  .querySelectorAll('[data-role]')
  .forEach((b) => (b.onclick = () => changeAccount(b.dataset.role)));
function accountAction(e) {
  e?.preventDefault();
  $('.app-menu').open = false;
  if (!state.local && !state.signIn) {
    toast('Community sign-in unavailable. Please reconnect.');
    return;
  }
  if (state.local) {
    if (state.user) changeAccount('logout');
    else $('#accounts').showModal();
  } else window.top.location.href = state.user ? state.signOut : state.signIn;
}
function renderAccount() {
  $('#signin').hidden = false;
  const action = state.user ? 'Sign out' : 'Sign in';
  $('#menu-account').hidden = false;
  $('#menu-account span').textContent = action;
  $('#menu-account').onclick = accountAction;
  $('#signin').onclick = accountAction;
  $('#report-account').innerHTML =
    '<span>' +
    (state.user
      ? esc(state.user.displayName) + (state.local ? ' · Local account' : '')
      : 'Sign in to submit a report.') +
    '</span><a href="' +
    esc(state.user ? state.signOut : state.signIn) +
    '">' +
    action +
    '</a>';
  $('#report-account a').onclick = accountAction;
  $('#form button[type=submit]').textContent = state.user
    ? 'Submit for verification'
    : 'Sign in to submit';
  $('#notice').textContent =
    (state.local ? 'Local workspace · ' : '') +
    'Reports refresh every 20 seconds. Only approved officials can publish assessments.';
}
async function load() {
  try {
    state = await api();
    lastSync = Date.now();
    $('#account').textContent = state.user
      ? `${state.user.displayName} · ${state.admin ? 'Administrator' : state.official ? 'Approved official' : 'Road user'}`
      : 'Road user · Sign in to report or review';
    $('#signin').textContent = state.user ? 'Sign out' : 'Sign in';
    $('#signin').href = state.user ? state.signOut : state.signIn;
    $('#sync').textContent = 'Updated ' + new Date().toLocaleTimeString();
    renderAccount();
    render();
    if (lastPosition && watch !== null) checkAlerts(lastPosition);
  } catch (e) {
    if (!state.user) {
      $('#account').textContent = 'Community connection unavailable';
      $('#report-account').textContent =
        'Community server unavailable. Reconnect before submitting a report.';
      $('#signin').hidden = true;
    }
    $('#notice').textContent =
      'Community reports unavailable: ' + e.message + ' The uploaded survey is loaded separately.';
    $('#sync').textContent = 'Updates unavailable';
    if (watch !== null) {
      $('#warning').hidden = false;
      $('#warning').textContent = 'Road information could not be refreshed. Alerts may be incomplete.';
    }
  }
}
function renderMap() {
  if (!map) return;
  markers.clearLayers();
  state.records.forEach((r) => {
    const s = r.status === 'Reported' ? null : score(r.ratings),
      m = L.marker([r.lat, r.lng], {
        icon: L.divIcon({
          className: '',
          html: `<div class="risklabel" style="background:${color(s)}">${s == null ? '?' : s.toFixed(2)}</div>`,
          iconSize: [48, 31],
          iconAnchor: [24, 15],
        }),
      });
    const el = document.createElement('div');
    el.innerHTML = `<b>${esc(r.road)}</b><p>${band(s)} · ${s == null ? 'Awaiting verification' : s.toFixed(2) + '/5'}<br>${esc(r.status)}</p>`;
    const b = document.createElement('button');
    b.className = 'secondary';
    b.textContent = 'View condition';
    b.onclick = () => detail(r.id);
    el.append(b);
    m.bindPopup(el).addTo(markers);
  });
}
function row(r) {
  const s = r.status === 'Reported' ? null : score(r.ratings);
  return `<article class="row"><div><h2>${esc(r.road)}</h2><p>${esc(r.type)} · ${s == null ? 'Awaiting official assessment' : band(s) + ' · ' + s.toFixed(2) + '/5'}</p>${r.assignee ? `<small>Team: ${esc(r.assignee)} · Due ${esc(r.due)}</small>` : ''}</div><span class="status">${esc(r.status)}</span><button class="secondary" data-id="${esc(r.id)}">${state.official ? 'Review' : 'Details'}</button></article>`;
}
function register() {
  const term = $('#search').value.toLowerCase(),
    f = $('#filter').value;
  $('#register').innerHTML =
    state.records
      .filter((r) => (!f || r.status === f) && `${r.road} ${r.type}`.toLowerCase().includes(term))
      .map(row)
      .join('') || '<p class="empty">No matching reports. <a href="#report">Report a hazard</a></p>';
}
function render() {
  renderMap();
  register();
  if (state.admin && document.activeElement?.closest('#admin form')) return;
  $('#access').innerHTML = state.official
    ? '<p class="success">Approved access. Your actions are recorded in the shared history.</p>'
    : `<article class="card padded"><h2>Approved official access required</h2><p>${state.user ? 'You are signed in as a road user. Ask the project administrator to approve your account email.' : 'Sign in using your own account, then request official approval from the project administrator.'}</p>${state.user ? '' : '<button class="button" id="official-login">Sign in for official access</button>'}<p>Government department credentials are not integrated.</p></article>`;
  if ($('#official-login')) $('#official-login').onclick = accountAction;
  $('#officerqueue').innerHTML = state.official
    ? state.records
        .slice()
        .sort((a, b) => (score(b.ratings) || 0) - (score(a.ratings) || 0))
        .map(row)
        .join('') || '<p>No reports awaiting review.</p>'
    : '';
  $('#admin').innerHTML = state.admin
    ? `<article class="card padded"><h2>Approve official accounts</h2><p>Only approve people whose authority you have checked. This grants app permissions; it does not verify their government employment.</p><form id="officerform"><div class="fields"><label>Official name<input name="name" required maxlength="100"></label><label>Account email<input name="email" type="email" required></label></div><button class="button">Approve account</button></form>${state.officers.map((o) => `<div class="row"><span>${esc(o.name)} · ${esc(o.email)}</span><button class="secondary" data-remove="${esc(o.email)}" data-name="${esc(o.name)}">Revoke</button></div>`).join('')}</article>`
    : '';
  if (state.admin)
    $('#officerform').onsubmit = async (e) => {
      e.preventDefault();
      const d = new FormData(e.target);
      try {
        await api({ action: 'officer', email: d.get('email'), name: d.get('name') });
        e.target.reset();
        document.activeElement.blur();
        await load();
        toast('Official account approved');
      } catch (e) {
        toast(e.message);
      }
    };
}
function ratingFields(a) {
  return factors
    .map(
      (f, i) =>
        `<label>${f[0]} (${f[1] * 100}%)<select id="rating${i}" required><option value="">Select rating</option>${[1, 2, 3, 4, 5].map((v) => `<option value="${v}" ${a?.[i] === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>`,
    )
    .join('');
}
function detail(id) {
  const r = state.records.find((r) => r.id === id);
  if (!r) return;
  const s = score(r.ratings);
  $('#detailbody').innerHTML =
    `<div class="eyebrow">${esc(r.status)}</div><h1 style="font-size:30px">${esc(r.road)}</h1><p>${esc(r.type)} · ${r.lat.toFixed(5)}, ${r.lng.toFixed(5)}</p><p>${esc(r.notes)}</p>${r.photo ? `<img class="photo" src="${esc(r.photo)}" alt="Reported road condition">` : ''}<h2>${s == null ? 'Awaiting official assessment' : band(s) + ' · ' + s.toFixed(2) + ' / 5'}</h2>${r.reviewedAt ? `<p>Last assessed ${new Date(r.reviewedAt).toLocaleString()}</p>` : ''}${state.official ? `<form id="review"><label>Action<select id="action">${r.status === 'Reported' ? '<option value="verify">Verify conditions and publish score</option>' : `${['Verified', 'Repair assigned'].includes(r.status) ? '<option value="assign">Assign / update repair work</option>' : ''}<option value="reassess">Reassess road conditions</option>`}</select></label><div id="assessment"><p>Assess all seven factors. Do not lower ratings solely because a repair was marked done.</p><div class="fields">${ratingFields(r.ratings)}</div><label class="check"><input id="complete" type="checkbox">Confirm repair completed after inspection</label></div><div id="assignment"><label>Assigned team / officer<input id="assignee" value="${esc(r.assignee || '')}" maxlength="120"></label><label>Target completion date<input id="due" type="date" value="${esc(r.due || '')}"></label></div><label>Inspection evidence / work instructions<textarea id="note" required maxlength="1500"></textarea></label><button class="button">Save verified update</button><p id="reviewmsg" role="status"></p></form>` : '<p>Only approved officials can change conditions, assignments and scores.</p>'}<h2 style="margin-top:22px">Assessment & repair history</h2>${r.history.map((h) => `<div class="history"><b>${esc(h.action)} · ${new Date(h.at).toLocaleString()}</b><p>${esc(h.note)}</p><span>${h.before == null ? 'Unscored' : h.before.toFixed(2)} → ${h.after.toFixed(2)} · ${esc(h.status)}</span></div>`).join('') || '<p>No verified updates yet.</p>'}`;
  if (state.official) {
    const switchAction = () => {
      const assign = $('#action').value === 'assign';
      $('#assignment').hidden = !assign;
      $('#assessment').hidden = assign;
      factors.forEach((_, i) => ($('#rating' + i).required = !assign));
      $('#complete').parentElement.hidden = $('#action').value !== 'reassess';
    };
    $('#action').onchange = switchAction;
    switchAction();
    $('#review').onsubmit = async (e) => {
      e.preventDefault();
      const button = e.target.querySelector('button');
      button.disabled = true;
      try {
        await api({
          action: $('#action').value,
          id: r.id,
          version: r.version,
          ratings: factors.map((_, i) => Number($('#rating' + i).value)),
          note: $('#note').value,
          assignee: $('#assignee').value,
          due: $('#due').value,
          complete: $('#complete').checked,
        });
        await load();
        detail(id);
        toast('Verified update saved to shared map');
      } catch (e) {
        $('#reviewmsg').textContent = e.message;
      } finally {
        button.disabled = false;
      }
    };
  }
  if (!$('#detail').open) $('#detail').showModal();
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-id]');
  if (b) detail(b.dataset.id);
  const r = e.target.closest('[data-remove]');
  if (r && confirm('Revoke official access for ' + r.dataset.remove + '?')) {
    try {
      await api({ action: 'officer', email: r.dataset.remove, name: r.dataset.name, remove: true });
      await load();
    } catch (e) {
      toast(e.message);
    }
  }
});
$('#close').onclick = () => $('#detail').close();
$('#search').oninput = register;
$('#filter').onchange = register;
$('#refresh').onclick = load;
function route() {
  let id = location.hash.slice(1) || 'survey';
  if (!['survey', 'records', 'drive', 'reports', 'report', 'official', 'method'].includes(id))
    id = 'survey';
  if (id !== 'drive' && watch !== null) stop();
  document.body.dataset.page = id;
  window.scrollTo(0, 0);
  document.querySelectorAll('.page').forEach((p) => (p.hidden = p.id !== id));
  document.querySelector('.app-menu').open = false;
  document.querySelectorAll('nav a').forEach((a) => a.classList.toggle('active', a.hash === '#' + id));
  if (id === 'drive' && !map) initCommunityMap();
  if (map && id === 'drive') setTimeout(() => map.invalidateSize(), 30);
}
window.onhashchange = route;

let picker;
$('#pick-location').onclick = () => {
  $('#location-dialog').showModal();
  const { lat, lng } = $('#form').elements;
  const hasCoordinates = lat.value && lng.value && lat.checkValidity() && lng.checkValidity();
  const start = hasCoordinates ? [lat.valueAsNumber, lng.valueAsNumber] : [30.7068, 76.759];
  if (!picker) {
    picker = L.map('pickmap', { maxZoom: 19, minZoom: 3 });
    picker.on('click', (e) => picker.panTo(e.latlng));
    picker.on('move', () => {
      const point = picker.getCenter();
      $('#pin-coordinates').textContent = point.lat.toFixed(6) + ', ' + point.lng.toFixed(6);
    });
    picker.setView(start, 16);
    ClearZoneStreets.add(picker);
  }
  picker.invalidateSize({ pan: false });
  picker.setView(start, hasCoordinates ? 18 : 16, { animate: false });
};
$('#confirm-location').onclick = () => {
  const point = picker.getCenter().wrap();
  const { lat, lng } = $('#form').elements;
  lat.value = point.lat.toFixed(6);
  lng.value = point.lng.toFixed(6);
  $('#formgps').textContent = 'Location selected on the map.';
  $('#location-dialog').close();
};
function gps(success, error) {
  if (!navigator.geolocation) return error('GPS is not supported by this browser.');
  navigator.geolocation.getCurrentPosition(
    success,
    () => error('Unable to get location. Check permission or enter coordinates.'),
    { enableHighAccuracy: true, timeout: 15000 },
  );
}
$('#locate').onclick = () => {
  $('#formgps').textContent = 'Getting location…';
  gps(
    (p) => {
      $('#form').elements.lat.value = p.coords.latitude;
      $('#form').elements.lng.value = p.coords.longitude;
      $('#formgps').textContent = 'Estimated accuracy: ' + Math.round(p.coords.accuracy) + ' metres';
    },
    (m) => ($('#formgps').textContent = m),
  );
};
$('#form').onsubmit = async (e) => {
  e.preventDefault();
  if (!state.user) return accountAction();
  $('#formmsg').textContent = '';
  const b =
    e.target.querySelector('button[type="submit"]') || e.target.querySelector('button:last-of-type');
  b.disabled = true;
  try {
    const d = new FormData(e.target),
      f = d.get('photo');
    let photo = null;
    if (f.size) {
      if (f.size > 1000000 || !['image/jpeg', 'image/png', 'image/webp'].includes(f.type))
        throw Error('Use a JPG, PNG or WebP photo under 1 MB');
      photo = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = reject;
        r.readAsDataURL(f);
      });
    }
    await api({
      action: 'create',
      record: {
        road: d.get('road'),
        type: d.get('type'),
        notes: d.get('notes'),
        lat: Number(d.get('lat')),
        lng: Number(d.get('lng')),
        photo,
      },
    });
    e.target.reset();
    $('#formgps').textContent = '';
    await load();
    location.hash = 'reports';
    toast('Shared report submitted for verification');
  } catch (e) {
    $('#formmsg').textContent = e.message;
  } finally {
    b.disabled = false;
  }
};
function distance(a, b) {
  const rad = (x) => (x * Math.PI) / 180,
    x = rad(b.lat - a.lat),
    y = rad(b.lng - a.lng),
    v = Math.sin(x / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(y / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(v), Math.sqrt(1 - v));
}
function say(t) {
  if ($('#voice').checked && 'speechSynthesis' in window) {
    speechSynthesis.cancel();
    speechSynthesis.speak(new SpeechSynthesisUtterance(t));
  }
}
function checkAlerts(p) {
  if (p.accuracy > 100 || Date.now() - p.at > 20000) {
    $('#warning').hidden = false;
    $('#warning').textContent = 'Waiting for a recent, accurate GPS fix. Proximity warnings are paused.';
    return;
  }
  const age = Date.now() - lastSync;
  if (age > 60000) {
    $('#warning').hidden = false;
    $('#warning').textContent = 'Road data is outdated. Reconnect to refresh warnings.';
    return;
  }
  const list = state.records
    .filter((r) => r.status !== 'Reported' && r.ratings)
    .map((r) => ({ r, d: distance(p, r), s: score(r.ratings) }))
    .filter((x) => x.d <= Number($('#radius').value))
    .sort((a, b) => a.d - b.d);
  $('#nearby').innerHTML = list.length
    ? '<h2>Assessed locations nearby</h2>' +
      list
        .map((x) => `<p>${esc(x.r.road)} · ${Math.round(x.d)} m · ${band(x.s)} ${x.s.toFixed(2)}/5</p>`)
        .join('')
    : '<p>No assessed locations within the selected radius. Road risk may still be unknown.</p>';
  const high = list.filter((x) => x.s >= 4);
  $('#warning').hidden = !high.length;
  if (high.length) {
    const x = high[0],
      t = `High-risk road location nearby. Slow down and proceed with caution.`;
    $('#warning').innerHTML =
      esc(t) +
      `<small>${esc(x.r.road)} · ${Math.round(x.d)} m · index ${x.s.toFixed(2)}/5. May be on an adjacent road.</small>`;
    if (Date.now() - (announced[x.r.id] || 0) > 60000) {
      say(t);
      announced[x.r.id] = Date.now();
    }
  }
}
function stop() {
  lastPosition = null;
  if (positionMarker) {
    positionMarker.remove();
    positionMarker = null;
  }
  $('#nearby').replaceChildren();
  if (watch !== null) navigator.geolocation.clearWatch(watch);
  watch = null;
  $('#start').disabled = false;
  $('#stop').disabled = true;
  $('#gpsstatus').textContent = 'GPS alerts stopped.';
  $('#warning').hidden = true;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}
$('#form button[type=submit]').onclick = (e) => {
  if (!state.user) accountAction(e);
};
$('#start').onclick = () => {
  if (!navigator.geolocation) {
    toast('GPS is unavailable');
    return;
  }
  clearTimeout(demoTimer);
  $('#start').disabled = true;
  $('#stop').disabled = false;
  $('#gpsstatus').textContent = 'Waiting for GPS permission and a location fix…';
  announced = {};
  watch = navigator.geolocation.watchPosition(
    (p) => {
      lastPosition = {
        lat: p.coords.latitude,
        lng: p.coords.longitude,
        accuracy: p.coords.accuracy,
        at: Date.now(),
      };
      $('#gpsstatus').textContent =
        `GPS active · accuracy ±${Math.round(p.coords.accuracy)} m · keep this page open`;
      if (map) {
        if (!positionMarker) {
          positionMarker = L.circleMarker([lastPosition.lat, lastPosition.lng], {
            radius: 8,
            color: '#265dbc',
            fillOpacity: 1,
          }).addTo(map);
          map.setView([lastPosition.lat, lastPosition.lng], 16);
        } else positionMarker.setLatLng([lastPosition.lat, lastPosition.lng]);
      }
      if (p.coords.accuracy > 100) {
        $('#warning').hidden = false;
        $('#warning').textContent = 'GPS accuracy is poor. Precise proximity warnings are unavailable.';
        return;
      }
      checkAlerts(lastPosition);
    },
    () => {
      stop();
      $('#gpsstatus').textContent =
        'GPS unavailable or permission denied. Check your browser settings and retry.';
    },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 },
  );
};
$('#stop').onclick = stop;
$('#radius').onchange = () => {
  if (lastPosition && watch !== null) checkAlerts(lastPosition);
};
$('#demo').onclick = () => {
  stop();
  $('#warning').hidden = false;
  $('#warning').innerHTML =
    'SAMPLE: High-risk road nearby. Slow down.<small>Illustrative index 4.35/5 · This is a demonstration, not a live road warning.</small>';
  say('Sample warning. High-risk road nearby. Slow down. This is a demonstration.');
  clearTimeout(demoTimer);
  demoTimer = setTimeout(() => ($('#warning').hidden = true), 10000);
};
$('#export').onclick = () => {
  const a = document.createElement('a'),
    u = URL.createObjectURL(
      new Blob(
        [JSON.stringify({ exportedAt: new Date().toISOString(), records: state.records }, null, 2)],
        { type: 'application/json' },
      ),
    );
  a.href = u;
  a.download = 'clearzone-shared-records.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
};
$('#weights').innerHTML = factors
  .map((f) => `<div class="weight"><span>${f[0]}</span><b>${f[1] * 100}%</b></div>`)
  .join('');
function initCommunityMap() {
  if (window.L) {
    map = L.map('riskmap').setView([30.706, 76.757], 15);
    ClearZoneStreets.add(map);
    markers = L.layerGroup().addTo(map);
    renderMap();
  } else
    $('#riskmap').textContent =
      'Map library could not load. Road conditions remain available in the register.';
}
route();
load();
setInterval(load, 20000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && watch !== null) {
    stop();
    $('#gpsstatus').textContent =
      'Alerts paused because the page became inactive. Return and tap Start GPS alerts.';
  }
});
