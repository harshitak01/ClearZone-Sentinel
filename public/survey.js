(function () {
  'use strict';
  const q = (s) => document.querySelector(s);
  const safe = (s) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const number = (n) => (n == null ? 'Unavailable' : n.toFixed(2));
  const road = (r) => r.raw.name || `Unnamed ${r.raw.highway.replaceAll('_', ' ')} · ${r.raw.full_id}`;
  const mapped = (r) =>
    Number.isFinite(r.lat) && Number.isFinite(r.lng) && Math.abs(r.lat) <= 90 && Math.abs(r.lng) <= 180;
  // Interpolate the same continuous RESRI scale shown in the legend.
  const stops = [
    [0, 10, 168, 125],
    [0.22, 82, 186, 115],
    [0.44, 234, 197, 49],
    [0.63, 250, 154, 43],
    [0.79, 241, 106, 55],
    [1, 220, 57, 69],
  ];
  function tint(score) {
    if (score == null) return '#87958f';
    const t = Math.min(1, score / 4.2),
      i = Math.max(
        1,
        stops.findIndex((x) => x[0] >= t),
      ),
      a = stops[i - 1],
      b = stops[i];
    return (
      'rgb(' +
      a
        .slice(1)
        .map((v, j) => Math.round(v + ((b[j + 1] - v) * (t - a[0])) / (b[0] - a[0])))
        .join(',') +
      ')'
    );
  }
  const mobile = () => matchMedia('(max-width:760px)').matches;
  function padding(extra = 0) {
    const rect = q('.drive-dock').getBoundingClientRect();
    return {
      paddingTopLeft: mobile() ? [18 + extra, 100 + extra] : [rect.right + 30 + extra, 44 + extra],
      paddingBottomRight: mobile() ? [44 + extra, rect.height + 38 + extra] : [80 + extra, 42 + extra],
    };
  }
  function centerAt(coords, zoom) {
    surveyMap.invalidateSize({ pan: false });
    const { paddingTopLeft: a, paddingBottomRight: b } = padding();
    const point = surveyMap.project(coords, zoom).add([(b[0] - a[0]) / 2, (b[1] - a[1]) / 2]);
    surveyMap.setView(surveyMap.unproject(point, zoom), zoom, { animate: false });
  }
  function focusRecord(row) {
    const reveal = () => {
      const marker = markerByRow.get(row);
      if (!marker) return;
      surveyMap.invalidateSize({ pan: false });
      marker.addTo(layer);
      centerAt(marker.getLatLng(), 18);
      marker.openPopup();
    };
    if (location.hash !== '#survey') {
      location.hash = 'survey';
      window.addEventListener('hashchange', reveal, { once: true });
    } else reveal();
  }
  function popupOptions() {
    return {
      autoPanPaddingTopLeft: mobile()
        ? [10, 70]
        : [q('.drive-dock').getBoundingClientRect().right + 16, 20],
      autoPanPaddingBottomRight: mobile()
        ? [innerWidth > 370 ? 58 : 14, q('.drive-dock').offsetHeight + 25]
        : [60, 16],
      maxWidth: mobile() ? 208 : 255,
    };
  }
  function focusLine(line) {
    if (line) line.lastClick = null;
    if (!line) return;
    surveyMap.fitBounds(line.getBounds(), { ...padding(12), maxZoom: 18, animate: false });
    line.openPopup();
  }
  function scoreLabels(roads) {
    if (!q('#show-scores').checked || q('#guidance-start').hidden) return;
    const anchors = [
      [30.7086, 76.75755],
      [30.7106, 76.7634],
      [30.704, 76.756],
      [30.704, 76.763],
      [30.708, 76.754],
    ];
    const used = [];
    for (const [lat, lng] of mobile() ? anchors.slice(0, 3) : anchors) {
      const candidates = roads
        .filter((r) => r.score != null && !used.includes(r.id))
        .map((r) => {
          const c = r.feature.geometry.coordinates;
          const p = c[Math.floor((c.length - 1) / 2)],
            n = c[Math.floor(c.length / 2)];
          const pos = [(p[1] + n[1]) / 2, (p[0] + n[0]) / 2];
          return { r, pos, d: Math.hypot(pos[0] - lat, pos[1] - lng) };
        })
        .sort((a, b) => a.d - b.d);
      if (!candidates.length || candidates[0].d > 0.003) continue;
      const { r, pos } = candidates[0];
      used.push(r.id);
      const el = document.createElement('span');
      el.style.setProperty('--tone', tint(r.score));
      el.textContent = number(r.score);
      const pin = L.marker(pos, {
        title: r.name + ' · RESRI ' + number(r.score),
        icon: L.divIcon({ className: 'score-pin', html: el, iconSize: [60, 28], iconAnchor: [30, 35] }),
      });
      pin.on('click', () => roadDetail(r)).addTo(layer);
    }
  }
  function searchMap() {
    const menu = q('#matches'),
      query = q('#road-query').value.trim().toLowerCase();
    if (!query) {
      menu.hidden = true;
      menu.replaceChildren();
      return;
    }
    const matches = fullRoads.filter((r) =>
      [r.name, r.id, r.feature.properties.highway].some((k) => k.toLowerCase().includes(query)),
    );
    menu.hidden = false;
    menu.replaceChildren();
    matches.slice(0, 20).forEach((r) => {
      const b = document.createElement('button');
      b.innerHTML =
        safe(r.name.split(' · ')[0]) +
        '<small>' +
        safe(r.id) +
        ' · RESRI ' +
        number(r.score) +
        '</small>';
      b.onclick = () => {
        menu.hidden = true;
        q('#road-query').value = '';
        if (roadById.has(r.id)) focusLine(roadById.get(r.id));
        else focusRecord(r.rows[0].row);
      };
      menu.append(b);
    });
    if (!matches.length) menu.innerHTML = '<p>No matching roads. Try Sarovar Path or a road ID.</p>';
  }
  function wireControls() {
    const query = q('#road-query');
    query.oninput = query.onfocus = searchMap;
    query.onkeydown = (e) => {
      if (e.key === 'Enter') q('#matches button')?.click();
    };
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        q('#matches').hidden = true;
        toggleLayers(false);
        q('.app-menu').open = false;
      }
      if (
        e.key === '/' &&
        document.body.dataset.page === 'survey' &&
        !q('dialog[open]') &&
        e.target.tagName !== 'INPUT' &&
        !query.disabled
      ) {
        e.preventDefault();
        query.focus();
      }
    });
    const toggleLayers = (show) => {
      q('#layer-panel').hidden = !show;
      q('#layers-toggle').setAttribute('aria-expanded', show);
    };
    q('#layers-toggle').onclick = () => toggleLayers(q('#layer-panel').hidden);
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.road-search')) q('#matches').hidden = true;
      if (!e.target.closest('#layer-panel,#layers-toggle')) toggleLayers(false);
      if (!e.target.closest('.app-menu')) q('.app-menu').open = false;
    });
    for (const [id, original] of [
      ['quick-dataset', 'survey-dataset'],
      ['records-dataset', 'survey-dataset'],
      ['quick-radius', 'guidance-radius'],
      ['quick-layer', 'survey-layer'],
    ]) {
      const input = q('#' + id),
        source = q('#' + original);
      if (id.endsWith('dataset')) input.innerHTML = source.innerHTML;
      input.value = source.value;
      input.onchange = () => {
        source.value = input.value;
        source.dispatchEvent(new Event('change'));
        saveSettings();
      };
      source.addEventListener('change', () => (input.value = source.value));
    }
    q('#show-scores').onchange = () => drawMap(false);
    q('#zoom-more').onclick = () => surveyMap.zoomIn();
    q('#zoom-less').onclick = () => surveyMap.zoomOut();
    let previousWidth = innerWidth;
    window.addEventListener('resize', () => {
      if (mobile() && innerWidth === previousWidth) return;
      previousWidth = innerWidth;
      if (document.body.dataset.page === 'survey' && gpsWatch === null && !demo) drawMap(true);
    });
  }
  let datasets = [],
    geometries = [],
    active,
    filtered = [],
    page = 0,
    surveyMap,
    layer,
    markerByRow = new Map(),
    roadById = new Map();
  let gpsWatch = null,
    currentFix = null,
    userDot = null,
    accuracyCircle = null,
    fullRoads = [],
    notified = new Map(),
    demo = false,
    lastSpokenAt = 0;
  const pageSize = 20;
  let pendingStart = false,
    nativeDrive = false;
  const prefs = DrivePlatform.read();

  function initMap() {
    if (surveyMap || !window.L) return;
    surveyMap = L.map('surveymap', {
      preferCanvas: true,
      zoomControl: false,
      zoomSnap: 0.05,
      zoomDelta: 1,
      minZoom: 3,
      maxZoom: 19,
    }).setView([30.706, 76.758], 15);
    ClearZoneStreets.add(surveyMap);
    layer = L.layerGroup().addTo(surveyMap);
  }
  function drawMap(fit) {
    initMap();
    if (!surveyMap) {
      q('#surveymap').textContent =
        'Map unavailable. All coordinates are available in the register below.';
      return;
    }
    layer.clearLayers();
    markerByRow.clear();
    roadById.clear();
    const points = filtered.filter(mapped);
    const roads = RoadGuidance.roads(filtered, geometries),
      lines = q('#survey-layer').value !== 'points';
    q('.unscored').hidden = !roads.some((r) => r.score == null);
    q('#survey-map-status').textContent =
      `${roads.length} matched road shapes · ${roads.filter((r) => r.score != null).length} scored roads · ${points.length} located source records`;
    if (q('#survey').hidden) return;
    surveyMap.invalidateSize({ pan: false });
    if (lines)
      roads
        .sort((a, b) => (a.score ?? -1) - (b.score ?? -1))
        .forEach((r) => {
          const poly = L.polyline(
            r.feature.geometry.coordinates.map((c) => [c[1], c[0]]),
            {
              color: tint(r.score),
              weight: mobile() ? 3.4 : 5,
              opacity: 0.97,
              dashArray: r.score == null ? '5 7' : undefined,
              lineCap: 'round',
            },
          );
          const popup = document.createElement('div');
          popup.innerHTML = `<b>${safe(r.name)}</b><p>Survey score <strong>${number(r.score)}</strong><br>Overall roadside screening</p>`;

          const button = document.createElement('button');
          button.className = 'secondary';
          button.textContent = 'Road details';
          button.onclick = () => roadDetail(r);
          popup.append(button);
          poly.on('click', (event) => (poly.lastClick = event.latlng));
          const report = document.createElement('button');
          report.textContent = 'Report hazard';
          report.className = 'text-button';
          report.onclick = () => {
            const form = q('#form').elements;
            if (form.road.value || form.notes.value || form.lat.value || form.lng.value) {
              if (!confirm('Replace the road and coordinates in your draft?')) return;
            }
            const locationOnRoad = poly.lastClick || poly.getCenter();
            form.road.value = r.name;
            form.lat.value = locationOnRoad.lat.toFixed(6);
            form.lng.value = locationOnRoad.lng.toFixed(6);
            q('#formgps').textContent = 'Location from the survey map. Check the pin before submitting.';
            location.hash = 'report';
          };
          popup.append(report);
          poly.bindPopup(popup, popupOptions()).addTo(layer);
          roadById.set(r.id, poly);
        });
    points.forEach((r) => {
      const m = L.circleMarker([r.lat, r.lng], {
        radius: 6,
        color: '#fff',
        weight: 1.3,
        fillColor: tint(r.score),
        fillOpacity: 0.88,
      });
      const popup = document.createElement('div');
      popup.innerHTML = `<b>${safe(road(r))}</b><p>${safe(active.label)} · source row ${r.row}<br>RESRI: <strong>${number(r.score)}</strong></p>`;
      const button = document.createElement('button');
      button.className = 'secondary';
      button.textContent = 'View survey record';
      button.onclick = () => detail(r.row);
      popup.append(button);
      m.bindPopup(popup, popupOptions());
      if (q('#survey-layer').value !== 'roads') m.addTo(layer);
      markerByRow.set(r.row, m);
    });
    q('#show-scores').closest('label').hidden = !lines;
    if (lines) scoreLabels(roads);
    const bounds = lines
      ? roads.flatMap((r) => r.feature.geometry.coordinates.map((c) => [c[1], c[0]]))
      : points.map((r) => [r.lat, r.lng]);
    if (fit && bounds.length) surveyMap.fitBounds(bounds, { ...padding(), maxZoom: 17, animate: false });
    setTimeout(() => surveyMap.invalidateSize(), 50);
  }
  function metrics() {
    const scored = filtered.filter((r) => r.score != null),
      values = scored.map((r) => r.score);
    const unique = new Set(filtered.map((r) => r.raw.full_id)).size;
    const mean = values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
    q('#survey-stats').innerHTML = [
      [filtered.length, 'Source records', `${unique} distinct OSM road IDs`],
      [scored.length, 'Records with a score', `${filtered.length - scored.length} missing scores`],
      [filtered.filter(mapped).length, 'Located records', 'Using supplied feature coordinates'],
      [number(mean), 'Mean RESRI', 'Per scored row, not per road'],
    ]
      .map(
        ([value, label, note]) =>
          `<article class="stat"><label>${label}</label><strong>${value}</strong><small>${note}</small></article>`,
      )
      .join('');
    q('#score-range').textContent = values.length
      ? `Recorded range ${number(Math.min(...values))}–${number(Math.max(...values))}`
      : 'No scores in this selection';
    const frequencies = new Map();
    values.forEach((v) => frequencies.set(v, (frequencies.get(v) || 0) + 1));
    const max = Math.max(1, ...frequencies.values());
    q('#distribution').innerHTML =
      [...frequencies]
        .sort((a, b) => a[0] - b[0])
        .map(
          ([s, n]) =>
            `<div class="scorebar"><span>${number(s)}</span><div><i style="width:${(n / max) * 100}%;background:${tint(s)}"></i></div><b>${n}</b></div>`,
        )
        .join('') || '<p>No scored records match these filters.</p>';
    q('#top-scores').innerHTML =
      scored
        .slice()
        .sort((a, b) => b.score - a.score || a.row - b.row)
        .slice(0, 5)
        .map(
          (r) =>
            `<button class="survey-top" data-survey-row="${r.row}"><span>${safe(road(r))}<small>Source row ${r.row} · ${safe(r.raw.highway.replaceAll('_', ' '))}</small></span><b>${number(r.score)}</b></button>`,
        )
        .join('') || '<p>No scores available.</p>';
    q('#survey-count').textContent =
      `${filtered.length} of ${active.records.length} source records · ${unique} distinct road IDs`;
  }
  function table() {
    const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
    page = Math.min(page, pages - 1);
    q('#survey-rows').innerHTML =
      filtered
        .slice(page * pageSize, (page + 1) * pageSize)
        .map(
          (r) =>
            `<tr><td>${r.row}</td><td><strong>${safe(road(r))}</strong><small>${safe(r.raw.full_id)}</small></td><td>${safe(r.raw.highway.replaceAll('_', ' '))}</td><td><span class="survey-score" style="border-color:${tint(r.score)}">${number(r.score)}</span></td><td>${mapped(r) ? `${r.lat.toFixed(6)}<br>${r.lng.toFixed(6)}` : 'Not supplied'}</td><td><button class="secondary" data-survey-row="${r.row}">Details</button></td></tr>`,
        )
        .join('') ||
      '<tr><td colspan="6">No records match. Clear the search or change the filters.</td></tr>';
    q('#survey-page').textContent = `Page ${page + 1} of ${pages}`;
    q('#survey-prev').disabled = page === 0;
    q('#survey-next').disabled = page >= pages - 1;
  }
  function filter(fit = false) {
    const term = q('#survey-search').value.trim().toLowerCase(),
      type = q('#survey-type').value,
      presence = q('#survey-presence').value;
    filtered = active.records.filter(
      (r) =>
        (!term || `${road(r)} ${r.raw.full_id} ${r.raw.fid}`.toLowerCase().includes(term)) &&
        (!type || r.raw.highway === type) &&
        (presence !== 'scored' || r.score != null) &&
        (presence !== 'missing' || r.score == null),
    );
    const order = q('#survey-sort').value;
    filtered.sort((a, b) =>
      order === 'source'
        ? a.row - b.row
        : a.score == null
          ? b.score == null
            ? a.row - b.row
            : 1
          : b.score == null
            ? -1
            : (order === 'low' ? a.score - b.score : b.score - a.score) || a.row - b.row,
    );
    page = 0;
    metrics();
    table();
    drawMap(fit);
  }
  function select() {
    if (gpsWatch !== null || demo) stopGuidance('Guidance stopped because the dataset changed.');
    active = datasets.find((d) => d.id === q('#survey-dataset').value);
    fullRoads = RoadGuidance.roads(active.records, geometries);
    q('#survey-type').innerHTML =
      '<option value="">All road types</option>' +
      [...new Set(active.records.map((r) => r.raw.highway))]
        .sort()
        .map((t) => `<option value="${safe(t)}">${safe(t.replaceAll('_', ' '))}</option>`)
        .join('');
    q('#survey-search').value = '';
    q('#survey-presence').value = '';
    q('#survey-original').href = '/data/' + active.filename;
    q('#survey-original').download = active.filename;
    q('#survey-source').textContent = 'Original score field · ' + active.scoreField;
    filter(true);
  }
  function roadDetail(r) {
    q('#survey-detail-body').innerHTML =
      `<div class="eyebrow">${safe(active.label)} · ROAD SUMMARY</div><h2>${safe(r.name)}</h2><p class="large-score">Highest RESRI ${number(r.score)}</p><p>Road colour summarises the highest available score among these ${r.rows.length} source rows. Overall factors may include darkness, fixed objects and insufficient clear zone. Individual factor ratings and exact hazard locations are not included in the CSVs.</p><p>OpenStreetMap road reference: ${safe(r.id)}</p><button class="button" id="road-focus">Focus this road</button><h3>Associated survey records</h3>${r.rows.map((row) => `<button class="survey-top" data-detail-row="${row.row}"><span>Source row ${row.row}</span><b>${number(row.score)}</b></button>`).join('')}`;
    q('#road-focus').onclick = () => {
      q('#survey-detail').close();
      const line = roadById.get(r.id);
      focusLine(line);
    };
    q('#survey-detail-body')
      .querySelectorAll('[data-detail-row]')
      .forEach((button) => (button.onclick = () => detail(Number(button.dataset.detailRow))));
    if (!q('#survey-detail').open) q('#survey-detail').showModal();
  }
  function detail(row) {
    const r = active.records.find((r) => r.row === row);
    if (!r) return;
    q('#survey-detail-body').innerHTML =
      `<div class="eyebrow">${safe(active.label)} · SOURCE ROW ${r.row}</div><h2>${safe(road(r))}</h2><p class="large-score">RESRI ${number(r.score)}</p><p>This is the supplied survey score. Factor ratings, survey date, hazard description and repair status were not provided.</p>${mapped(r) ? '<button class="button" id="survey-focus">Locate on map</button>' : '<p>No feature coordinates were supplied for this row.</p>'}<h3>Original CSV attributes</h3><dl class="attributes">${active.fields.map((k) => `<dt>${safe(k)}</dt><dd>${r.raw[k] === '' ? 'Not supplied' : safe(r.raw[k])}</dd>`).join('')}</dl>`;
    if (mapped(r))
      q('#survey-focus').onclick = () => {
        q('#survey-detail').close();
        focusRecord(r.row);
      };
    if (!q('#survey-detail').open) q('#survey-detail').showModal();
  }
  function exportCsv() {
    const cell = (s) => '"' + String(s ?? '').replaceAll('"', '""') + '"';
    const csv = [active.fields, ...filtered.map((r) => active.fields.map((k) => r.raw[k]))]
      .map((row) => row.map(cell).join(','))
      .join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' })),
      a = document.createElement('a');
    a.href = url;
    a.download = active.id + '-filtered.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function lockGuidance(locked) {
    [
      'quick-layer',
      'show-scores',
      'quick-dataset',
      'records-dataset',
      'road-query',
      'quick-radius',
      'survey-dataset',
      'survey-search',
      'survey-type',
      'survey-presence',
      'survey-sort',
      'survey-reset',
      'survey-layer',
      'guidance-threshold',
      'guidance-radius',
    ].forEach((id) => (q('#' + id).disabled = locked));
    q('#guidance-start').hidden = locked;
    q('#guidance-stop').hidden = !locked;
    q('#guidance-stop').disabled = !locked;
    q('#guidance-demo').disabled = locked;
    q('#home-demo').disabled = locked;
    q('#drive-state').textContent = locked ? (demo ? 'Demo' : 'GPS starting') : 'GPS off';
    q('#drive-title').textContent = locked ? (demo ? 'Drive preview' : 'Drive mode') : 'Drive mode';
    q('#guidance-stop').lastChild.textContent = demo ? 'End demo' : 'Stop drive';
  }
  function stopGuidance(message = 'Live guidance stopped.') {
    if (nativeDrive) {
      window.ClearZoneAndroid.stopDrive();
      nativeDrive = false;
    } else if (gpsWatch !== null) navigator.geolocation.clearWatch(gpsWatch);
    DrivePlatform.keepAwake(false);
    const restore = demo || gpsWatch !== null;
    gpsWatch = null;
    demo = false;
    currentFix = null;
    lockGuidance(false);
    if (restore) drawMap(true);
    if (userDot) {
      surveyMap.removeLayer(userDot);
      userDot = null;
    }
    if (accuracyCircle) {
      surveyMap.removeLayer(accuracyCircle);
      accuracyCircle = null;
    }
    q('#guidance-status').textContent = message;
    q('#guidance-warning').hidden = true;
    q('#guidance-nearby').innerHTML = '';
    if ('speechSynthesis' in window) speechSynthesis.cancel();
  }
  function resetForGuidance() {
    q('#survey-search').value = '';
    q('#survey-type').value = '';
    q('#survey-presence').value = '';
    q('#survey-layer').value = 'roads';
    q('#quick-layer').value = 'roads';
    lockGuidance(true);
    filter();
    notified.clear();
    lastSpokenAt = 0;
  }
  function showFix(p) {
    if (!surveyMap) return;
    const latlng = [p.lat, p.lng];
    if (!accuracyCircle)
      accuracyCircle = L.circle(latlng, {
        radius: p.accuracy,
        color: '#246dcc',
        fillOpacity: 0.08,
        weight: 1,
        interactive: false,
      }).addTo(surveyMap);
    else accuracyCircle.setLatLng(latlng).setRadius(p.accuracy);
    if (!userDot)
      userDot = L.circleMarker(latlng, {
        radius: 8,
        fillColor: '#246dcc',
        color: 'white',
        weight: 3,
        fillOpacity: 1,
      })
        .bindTooltip(demo ? 'Demo location' : 'Your GPS location')
        .addTo(surveyMap);
    else userDot.setLatLng(latlng).setStyle({ opacity: 1, fillOpacity: 1 });
    if (q('#guidance-follow').checked) centerAt(latlng, Math.max(surveyMap.getZoom(), 17));
  }
  function refreshGuidance() {
    if (!currentFix) return;
    if (!demo && !RoadGuidance.fixUsable(currentFix, Date.now())) {
      q('#drive-state').textContent = 'GPS paused';
      q('#guidance-warning').hidden = true;
      q('#guidance-nearby').innerHTML = '';
      q('#guidance-status').textContent =
        currentFix.accuracy > 50
          ? 'GPS accuracy exceeds 50 m. Warnings paused until accuracy improves.'
          : 'GPS fix is older than 15 seconds. Warnings paused until a fresh fix arrives.';
      if (userDot) userDot.setStyle({ opacity: 0.4, fillOpacity: 0.4 });
      if ('speechSynthesis' in window) speechSynthesis.cancel();
      return;
    }
    const threshold = demo
      ? Math.max(...fullRoads.filter((r) => r.score != null).map((r) => r.score))
      : Number(q('#guidance-threshold').value);
    const radius = Number(q('#guidance-radius').value),
      nearby = RoadGuidance.nearby(fullRoads, currentFix, threshold, radius),
      warnings = nearby.filter((x) => x.warn);
    if (!demo) q('#drive-state').textContent = 'GPS on';
    q('#guidance-status').textContent = demo
      ? 'Demo location · not your live position'
      : `Location active · accuracy ±${Math.round(currentFix.accuracy)} m`;
    q('#guidance-nearby').innerHTML = nearby.length
      ? `<h3>${demo ? 'Demo: nearby scored roads' : 'Scored roads near your location'}</h3>` +
        nearby
          .slice(0, 4)
          .map(
            (x) =>
              `<button class="guidance-road" data-near-road="${safe(x.road.id)}"><span>${safe(x.road.name)}<small>About ${Math.round(x.distance)} m from the mapped road · ${x.warn ? (demo ? 'Meets the demo threshold' : 'Meets your warning threshold') : 'Below your selected threshold'}</small></span><b>${number(x.road.score)}</b></button>`,
          )
          .join('')
      : '<p>No scored road within your selected radius. This does not establish that nearby roads are safe.</p>';
    q('#guidance-nearby')
      .querySelectorAll('[data-near-road]')
      .forEach(
        (button) =>
          (button.onclick = () => roadDetail(fullRoads.find((r) => r.id === button.dataset.nearRoad))),
      );
    q('#guidance-warning').hidden = !warnings.length;
    if (!warnings.length) return;
    const { road: r, distance: d } = warnings[0];
    q('#guidance-warning').innerHTML =
      `<strong>${demo ? 'DEMO · ' : ''}Roadside concern nearby</strong><p>${safe(r.name)} · ~${Math.round(d)} m · score ${number(r.score)}</p><small>Reduce speed when safe. The alert may refer to an adjacent road.</small>`;
    if (
      !DrivePlatform.native &&
      !demo &&
      q('#guidance-voice').checked &&
      'speechSynthesis' in window &&
      Date.now() - (notified.get(r.id) || 0) > 60000 &&
      Date.now() - lastSpokenAt > 20000
    ) {
      DrivePlatform.speak(
        'Caution. A road with reported roadside hazards is nearby. Reduce speed when safe and proceed carefully.',
      );
      notified.set(r.id, Date.now());
      lastSpokenAt = Date.now();
    }
  }
  function startGuidance() {
    const raw = q('#guidance-threshold').value,
      threshold = Number(raw);
    if (
      !q('#guidance-threshold').checkValidity() ||
      !raw ||
      !Number.isFinite(threshold) ||
      threshold <= 0 ||
      threshold > 4.2
    ) {
      pendingStart = true;
      q('#setup-help').hidden = false;
      q('#settings-save').textContent = 'Save and start drive';
      q('#settings-dialog').showModal();
      q('#guidance-threshold').focus();
      return;
    }
    if (!DrivePlatform.native && !navigator.geolocation) {
      q('#guidance-status').textContent = 'GPS is not supported in this browser.';
      return;
    }
    stopGuidance();
    resetForGuidance();
    saveSettings();
    DrivePlatform.primeAudio();
    DrivePlatform.keepAwake(q('#guidance-awake').checked);
    if (q('#guidance-voice').checked && !DrivePlatform.native)
      DrivePlatform.speak('Voice alerts enabled. Keep this screen open while driving.');
    q('#guidance-status').textContent = 'Waiting for location permission…';
    if (DrivePlatform.native) {
      nativeDrive = true;
      gpsWatch = -1;
      window.ClearZoneAndroid.startDrive(
        JSON.stringify({
          threshold,
          radius: Number(q('#guidance-radius').value),
          dataset: active.id,
          voice: q('#guidance-voice').checked,
        }),
      );
      return;
    }
    gpsWatch = navigator.geolocation.watchPosition(
      (position) => {
        currentFix = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy,
          at: position.timestamp,
        };
        if (RoadGuidance.fixUsable(currentFix, Date.now())) showFix(currentFix);
        refreshGuidance();
      },
      (error) =>
        stopGuidance(
          error.code === 1
            ? 'GPS permission was denied. Enable location permission and try again.'
            : 'GPS location is unavailable. Move to a place with a clear signal and try again.',
        ),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 3000 },
    );
  }
  function previewGuidance() {
    const r = fullRoads.filter((r) => r.score != null).sort((a, b) => b.score - a.score)[0];
    if (!r) {
      q('#guidance-status').textContent = 'This dataset has no scored roads to preview.';
      return;
    }
    if (q('#survey').hidden) {
      location.hash = 'survey';
      window.addEventListener('hashchange', previewGuidance, { once: true });
      return;
    }
    stopGuidance();
    demo = true;
    resetForGuidance();
    DrivePlatform.primeAudio();
    if (q('#settings-dialog').open) q('#settings-dialog').close();
    location.hash = 'survey';
    const c = r.feature.geometry.coordinates[Math.floor(r.feature.geometry.coordinates.length / 2)];
    currentFix = { lat: c[1], lng: c[0], accuracy: 5, at: Date.now() };
    showFix(currentFix);
    refreshGuidance();
    centerAt([c[1], c[0]], 17);
    if (q('#guidance-voice').checked)
      DrivePlatform.speak(
        'Demo alert. A road with reported roadside hazards is nearby. Reduce speed when safe and proceed carefully. This is a demonstration.',
      );
  }
  function saveSettings() {
    DrivePlatform.save({
      threshold: q('#guidance-threshold').value,
      radius: Number(q('#guidance-radius').value),
      voice: q('#guidance-voice').checked,
      follow: q('#guidance-follow').checked,
      awake: q('#guidance-awake').checked,
      dataset: q('#survey-dataset').value,
    });
  }
  window.ClearZoneOnNativeStatus = function (status) {
    if (!active) return;
    if (status.active) {
      if (status.dataset !== active.id && datasets.some((d) => d.id === status.dataset)) {
        q('#survey-dataset').value = status.dataset;
        active = datasets.find((d) => d.id === status.dataset);
        fullRoads = RoadGuidance.roads(active.records, geometries);
      }
      if (!nativeDrive) {
        nativeDrive = true;
        gpsWatch = -1;
        resetForGuidance();
      }
      q('#guidance-threshold').value = status.threshold;
      q('#guidance-radius').value = status.radius;
      if (status.fix) {
        currentFix = status.fix;
        if (RoadGuidance.fixUsable(currentFix, Date.now())) showFix(currentFix);
        refreshGuidance();
      } else q('#guidance-status').textContent = status.message || 'Android service waiting for GPS…';
    } else if (nativeDrive) {
      nativeDrive = false;
      gpsWatch = null;
      stopGuidance(status.message || 'Android driving service stopped.');
    }
  };
  async function boot() {
    try {
      const responses = await Promise.all([
        fetch('/data/surveys.json'),
        fetch('/data/survey-roads.geojson'),
      ]);
      if (responses.some((r) => !r.ok)) throw Error('Could not load survey data');
      datasets = await responses[0].json();
      geometries = (await responses[1].json()).features;
      q('#survey-dataset').innerHTML = datasets
        .map((d) => `<option value="${d.id}">${safe(d.label)} · ${d.records.length} rows</option>`)
        .join('');
      q('#survey-dataset').value = datasets.some((d) => d.id === prefs.dataset)
        ? prefs.dataset
        : datasets[1]?.id || datasets[0].id;
      if (Number(prefs.threshold) > 0 && Number(prefs.threshold) <= 4.2)
        q('#guidance-threshold').value = prefs.threshold;
      if ([50, 100, 200].includes(Number(prefs.radius))) q('#guidance-radius').value = prefs.radius;
      if (typeof prefs.voice === 'boolean') q('#guidance-voice').checked = prefs.voice;
      if (typeof prefs.follow === 'boolean') q('#guidance-follow').checked = prefs.follow;
      if (typeof prefs.awake === 'boolean') q('#guidance-awake').checked = prefs.awake;
      q('#survey-dataset').onchange = () => {
        q('#road-query').value = '';
        select();
        saveSettings();
      };
      q('#survey-search').oninput = () => filter();
      ['type', 'presence', 'sort'].forEach((id) => (q('#survey-' + id).onchange = () => filter()));
      q('#survey-reset').onclick = () => {
        q('#survey-sort').value = 'high';
        select();
      };
      q('#survey-fit').onclick = () => drawMap(true);
      q('#survey-layer').onchange = () => drawMap(false);
      q('#home-demo').onclick = previewGuidance;
      q('#settings-dialog').addEventListener('close', () => {
        pendingStart = false;
        q('#settings-save').textContent = 'Save settings';
        q('#settings-message').textContent = '';
      });
      q('#settings-save').onclick = () => {
        const t = Number(q('#guidance-threshold').value);
        if (!q('#guidance-threshold').checkValidity() || (pendingStart && !t)) {
          q('#settings-message').textContent = 'Choose a score from 0.05 to 4.20 in increments of 0.05.';
          return;
        }
        saveSettings();
        q('#settings-dialog').close();
        if (pendingStart) {
          pendingStart = false;
          startGuidance();
        }
      };
      q('#locate-user').onclick = () => {
        if (currentFix && (demo || RoadGuidance.fixUsable(currentFix, Date.now()))) {
          centerAt([currentFix.lat, currentFix.lng], 17);
          return;
        }
        if (!navigator.geolocation) {
          q('#guidance-status').textContent = 'Location is unavailable in this browser.';
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (p) => {
            const fix = {
              lat: p.coords.latitude,
              lng: p.coords.longitude,
              accuracy: p.coords.accuracy,
              at: p.timestamp,
            };
            if (!RoadGuidance.fixUsable(fix, Date.now())) {
              q('#guidance-status').textContent =
                'Waiting for a more accurate location. Try again outdoors.';
              return;
            }
            showFix(fix);
            centerAt([fix.lat, fix.lng], 17);
            q('#guidance-status').textContent = 'Location found. Start drive to receive alerts.';
          },
          () =>
            (q('#guidance-status').textContent =
              'Location unavailable. Check permission and try again.'),
          { enableHighAccuracy: true, timeout: 15000 },
        );
      };
      q('#guidance-start').onclick = startGuidance;
      q('#guidance-stop').onclick = () => stopGuidance();
      q('#guidance-demo').onclick = previewGuidance;
      q('#guidance-voice').onchange = () => {
        saveSettings();
        if (nativeDrive) window.ClearZoneAndroid.setVoice(q('#guidance-voice').checked);
        if (!q('#guidance-voice').checked && 'speechSynthesis' in window) speechSynthesis.cancel();
      };
      q('#guidance-follow').onchange = () => {
        saveSettings();
        if (currentFix && (demo || RoadGuidance.fixUsable(currentFix, Date.now()))) showFix(currentFix);
      };
      q('#survey-prev').onclick = () => {
        page--;
        table();
      };
      q('#survey-next').onclick = () => {
        page++;
        table();
      };
      q('#survey-export').onclick = exportCsv;
      q('#survey-close').onclick = () => q('#survey-detail').close();
      document.addEventListener('click', (e) => {
        const button = e.target.closest('[data-survey-row]');
        if (button) detail(Number(button.dataset.surveyRow));
      });
      window.addEventListener('hashchange', () => {
        q('#matches').hidden = true;
        q('#layer-panel').hidden = true;
        q('#layers-toggle').setAttribute('aria-expanded', 'false');
        if (location.hash === '#survey' || !location.hash) {
          if (active && !nativeDrive && !demo && gpsWatch === null) {
            q('#survey-search').value = '';
            q('#survey-type').value = '';
            q('#survey-presence').value = '';
            filter(true);
          }
          setTimeout(() => surveyMap?.invalidateSize(), 50);
        } else if (!nativeDrive && (gpsWatch !== null || demo))
          stopGuidance('Guidance stopped when you left the survey map.');
      });
      document.addEventListener('visibilitychange', () => {
        if (document.hidden && !nativeDrive && (gpsWatch !== null || demo))
          stopGuidance(
            'Guidance paused because this page became inactive. Tap Start drive when you return.',
          );
      });
      window.addEventListener('pagehide', () => {
        if (gpsWatch !== null && !nativeDrive) stopGuidance();
      });
      setInterval(() => {
        if (gpsWatch !== null && currentFix) refreshGuidance();
      }, 3000);
      wireControls();
      q('#survey-loading').hidden = true;
      q('#survey-content').hidden = false;
      select();
    } catch (e) {
      console.error(e);
      q('#survey-loading').hidden = false;
      q('#survey-loading').textContent = 'Survey data could not be loaded. Refresh this page to retry.';
    }
  }
  boot();
})();
