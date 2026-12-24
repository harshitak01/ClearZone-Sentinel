(function () {
  'use strict';
  const q = s => document.querySelector(s);
  const safe = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const number = n => n == null ? 'Unavailable' : n.toFixed(2);
  const road = r => r.raw.name || `Unnamed ${r.raw.highway.replaceAll('_', ' ')} · ${r.raw.full_id}`;
  const mapped = r => Number.isFinite(r.lat) && Number.isFinite(r.lng) && Math.abs(r.lat) <= 90 && Math.abs(r.lng) <= 180;
  const tint = s => s == null ? '#8a9790' : `hsl(${158 - Math.min(s / 4.2, 1) * 154}, ${s<2?48:64}%, ${s<2?40:47}%)`;
  let datasets = [], geometries = [], active, filtered = [], page = 0, surveyMap, layer, markerByRow = new Map(), roadById = new Map();
  let gpsWatch=null, currentFix=null, userDot=null, accuracyCircle=null, fullRoads=[], notified=new Map(), demo=false, lastSpokenAt=0;
  const pageSize = 20;
  let pendingStart=false, nativeDrive=false;
  const prefs=DrivePlatform.read();

  function initMap() {
    if (surveyMap || !window.L) return;
    surveyMap = L.map('surveymap', {preferCanvas:true}).setView([30.706, 76.758], 15);
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom:19, attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(surveyMap);
    tiles.on('tileerror', () => {q('#survey-map-status').textContent = 'Basemap tiles are unavailable. Downloaded road lines and survey records remain available.';});
    layer = L.layerGroup().addTo(surveyMap);
  }
  function drawMap(fit) {
    initMap();
    if (!surveyMap) {q('#surveymap').textContent = 'Map unavailable. All coordinates are available in the register below.'; return;}
    layer.clearLayers(); markerByRow.clear();roadById.clear();
    const points = filtered.filter(mapped);
    const roads=RoadGuidance.roads(filtered,geometries),lines=q('#survey-layer').value!=='points';
    q('#survey-legend').innerHTML='<div><b>Road score</b><span>0</span><i style="background:linear-gradient(90deg,hsl(158,48%,40%),hsl(81,64%,47%),hsl(4,64%,47%))"></i><span>4.2</span></div><small>Grey = unknown · Tap a road for details</small>';
    q('#survey-map-status').textContent = `${roads.length} matched road shapes · ${roads.filter(r=>r.score!=null).length} scored roads · ${points.length} located source records`;
    if(lines)roads.sort((a,b)=>(a.score??-1)-(b.score??-1)).forEach(r=>{
      const poly=L.polyline(r.feature.geometry.coordinates.map(c=>[c[1],c[0]]),{color:tint(r.score),weight:5,opacity:.9,dashArray:r.score==null?'5 7':undefined,lineCap:'round'});
      const popup=document.createElement('div');
      popup.innerHTML=`<b>${safe(r.name)}</b><p>Survey score <strong>${number(r.score)}</strong><br>Overall roadside screening</p>`;
      const button=document.createElement('button');button.className='secondary';button.textContent='Road details';button.onclick=()=>roadDetail(r);popup.append(button);
      poly.bindPopup(popup).addTo(layer);roadById.set(r.id,poly);
    });
    points.forEach(r => {
      const m = L.circleMarker([r.lat, r.lng], {radius:6, color:'#fff', weight:1.3, fillColor:tint(r.score), fillOpacity:.88});
      const popup = document.createElement('div');
      popup.innerHTML = `<b>${safe(road(r))}</b><p>${safe(active.label)} · source row ${r.row}<br>RESRI: <strong>${number(r.score)}</strong></p>`;
      const button = document.createElement('button'); button.className = 'secondary'; button.textContent = 'View survey record'; button.onclick = () => detail(r.row); popup.append(button);
      m.bindPopup(popup); if(q('#survey-layer').value!=='roads')m.addTo(layer); markerByRow.set(r.row, m);
    });
    const bounds=lines?roads.flatMap(r=>r.feature.geometry.coordinates.map(c=>[c[1],c[0]])):points.map(r=>[r.lat,r.lng]);
    if (fit && bounds.length) surveyMap.fitBounds(bounds, {paddingTopLeft:[35,45],paddingBottomRight:[35,window.innerWidth<580?190:35],maxZoom:17});
    setTimeout(() => surveyMap.invalidateSize(), 50);
  }
  function metrics() {
    const scored = filtered.filter(r => r.score != null), values = scored.map(r => r.score);
    const unique = new Set(filtered.map(r => r.raw.full_id)).size;
    const mean = values.length ? values.reduce((a,b) => a+b,0)/values.length : null;
    q('#survey-stats').innerHTML = [
      [filtered.length, 'Source records', `${unique} distinct OSM road IDs`],
      [scored.length, 'Records with a score', `${filtered.length-scored.length} missing scores`],
      [filtered.filter(mapped).length, 'Located records', 'Using supplied feature coordinates'],
      [number(mean), 'Mean RESRI', 'Per scored row, not per road']
    ].map(([value,label,note]) => `<article class="stat"><label>${label}</label><strong>${value}</strong><small>${note}</small></article>`).join('');
    q('#score-range').textContent = values.length ? `Recorded range ${number(Math.min(...values))}–${number(Math.max(...values))}` : 'No scores in this selection';
    const frequencies = new Map(); values.forEach(v => frequencies.set(v,(frequencies.get(v)||0)+1));
    const max = Math.max(1,...frequencies.values());
    q('#distribution').innerHTML = [...frequencies].sort((a,b)=>a[0]-b[0]).map(([s,n]) => `<div class="scorebar"><span>${number(s)}</span><div><i style="width:${n/max*100}%;background:${tint(s)}"></i></div><b>${n}</b></div>`).join('') || '<p>No scored records match these filters.</p>';
    q('#top-scores').innerHTML = scored.slice().sort((a,b)=>b.score-a.score||a.row-b.row).slice(0,5).map(r=>`<button class="survey-top" data-survey-row="${r.row}"><span>${safe(road(r))}<small>Source row ${r.row} · ${safe(r.raw.highway.replaceAll('_',' '))}</small></span><b>${number(r.score)}</b></button>`).join('') || '<p>No scores available.</p>';
    q('#survey-count').textContent = `${filtered.length} of ${active.records.length} source records · ${unique} distinct road IDs`;
  }
  function table() {
    const pages = Math.max(1,Math.ceil(filtered.length/pageSize)); page = Math.min(page,pages-1);
    q('#survey-rows').innerHTML = filtered.slice(page*pageSize,(page+1)*pageSize).map(r => `<tr><td>${r.row}</td><td><strong>${safe(road(r))}</strong><small>${safe(r.raw.full_id)}</small></td><td>${safe(r.raw.highway.replaceAll('_',' '))}</td><td><span class="survey-score" style="border-color:${tint(r.score)}">${number(r.score)}</span></td><td>${mapped(r)?`${r.lat.toFixed(6)}<br>${r.lng.toFixed(6)}`:'Not supplied'}</td><td><button class="secondary" data-survey-row="${r.row}">Details</button></td></tr>`).join('') || '<tr><td colspan="6">No records match. Clear the search or change the filters.</td></tr>';
    q('#survey-page').textContent = `Page ${page+1} of ${pages}`;
    q('#survey-prev').disabled = page===0; q('#survey-next').disabled = page>=pages-1;
  }
  function filter(fit = false) {
    const term=q('#survey-search').value.trim().toLowerCase(), type=q('#survey-type').value, presence=q('#survey-presence').value;
    filtered=active.records.filter(r=>(!term||`${road(r)} ${r.raw.full_id} ${r.raw.fid}`.toLowerCase().includes(term))&&(!type||r.raw.highway===type)&&(presence!=='scored'||r.score!=null)&&(presence!=='missing'||r.score==null));
    const order=q('#survey-sort').value;
    filtered.sort((a,b)=>order==='source'?a.row-b.row:a.score==null?(b.score==null?a.row-b.row:1):b.score==null?-1:(order==='low'?a.score-b.score:b.score-a.score)||a.row-b.row);
    page=0;metrics();table();drawMap(fit);
  }
  function select() {
    if(gpsWatch!==null||demo)stopGuidance('Guidance stopped because the dataset changed.');
    active=datasets.find(d=>d.id===q('#survey-dataset').value);
    fullRoads=RoadGuidance.roads(active.records,geometries);
    q('#survey-type').innerHTML='<option value="">All road types</option>'+[...new Set(active.records.map(r=>r.raw.highway))].sort().map(t=>`<option value="${safe(t)}">${safe(t.replaceAll('_',' '))}</option>`).join('');
    q('#survey-search').value=''; q('#survey-presence').value='';
    q('#survey-original').href='/data/'+active.filename; q('#survey-original').download=active.filename;
    q('#survey-source').textContent=`${active.label} · ${active.records.length} rows · original score field: ${active.scoreField}`;
    filter(true);
  }
  function roadDetail(r){
    q('#survey-detail-body').innerHTML=`<div class="eyebrow">${safe(active.label)} · ROAD SUMMARY</div><h2>${safe(r.name)}</h2><p class="large-score">Highest RESRI ${number(r.score)}</p><p>Road colour summarises the highest available score among these ${r.rows.length} source rows. Overall factors may include darkness, fixed objects and insufficient clear zone. Individual factor ratings and exact hazard locations are not included in the CSVs.</p><p>OpenStreetMap road reference: ${safe(r.id)}</p><button class="button" id="road-focus">Focus this road</button><h3>Associated survey records</h3>${r.rows.map(row=>`<button class="survey-top" data-detail-row="${row.row}"><span>Source row ${row.row}</span><b>${number(row.score)}</b></button>`).join('')}`;
    q('#road-focus').onclick=()=>{q('#survey-detail').close();const line=roadById.get(r.id);if(line){surveyMap.fitBounds(line.getBounds(),{padding:[60,60],maxZoom:18});line.openPopup();q('#surveymap').scrollIntoView({behavior:'smooth',block:'center'});}};
    q('#survey-detail-body').querySelectorAll('[data-detail-row]').forEach(button=>button.onclick=()=>detail(Number(button.dataset.detailRow)));
    if(!q('#survey-detail').open)q('#survey-detail').showModal();
  }
  function detail(row) {
    const r=active.records.find(r=>r.row===row); if(!r)return;
    q('#survey-detail-body').innerHTML=`<div class="eyebrow">${safe(active.label)} · SOURCE ROW ${r.row}</div><h2>${safe(road(r))}</h2><p class="large-score">RESRI ${number(r.score)}</p><p>This is the supplied survey score. Factor ratings, survey date, hazard description and repair status were not provided.</p>${mapped(r)?'<button class="button" id="survey-focus">Locate on map</button>':'<p>No feature coordinates were supplied for this row.</p>'}<h3>Original CSV attributes</h3><dl class="attributes">${active.fields.map(k=>`<dt>${safe(k)}</dt><dd>${r.raw[k]===''?'Not supplied':safe(r.raw[k])}</dd>`).join('')}</dl>`;
    if(mapped(r))q('#survey-focus').onclick=()=>{q('#survey-detail').close();const m=markerByRow.get(r.row);if(m){m.addTo(layer);surveyMap.setView([r.lat,r.lng],18);m.openPopup();q('#surveymap').scrollIntoView({behavior:'smooth',block:'center'});}};
    if(!q('#survey-detail').open)q('#survey-detail').showModal();
  }
  function exportCsv() {
    const cell=s=>'"'+String(s??'').replaceAll('"','""')+'"';
    const csv=[active.fields,...filtered.map(r=>active.fields.map(k=>r.raw[k]))].map(row=>row.map(cell).join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'})), a=document.createElement('a');a.href=url;a.download=active.id+'-filtered.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function lockGuidance(locked){
    ['survey-dataset','survey-search','survey-type','survey-presence','survey-sort','survey-reset','survey-layer','guidance-threshold','guidance-radius'].forEach(id=>q('#'+id).disabled=locked);
    q('#guidance-start').hidden=locked;q('#guidance-stop').hidden=!locked;q('#guidance-stop').disabled=!locked;q('#guidance-demo').disabled=locked;q('#home-demo').disabled=locked;
    q('#drive-state').textContent=locked?(demo?'DEMO MODE':'DRIVE MODE'):'READY WHEN YOU ARE';q('#drive-title').textContent=locked?'Road awareness is on.':'Your drive, with awareness.';
  }
  function stopGuidance(message='Live guidance stopped.'){
    if(nativeDrive){window.ClearZoneAndroid.stopDrive();nativeDrive=false;}else if(gpsWatch!==null)navigator.geolocation.clearWatch(gpsWatch);
    DrivePlatform.keepAwake(false);
    gpsWatch=null;demo=false;currentFix=null;lockGuidance(false);
    if(userDot){surveyMap.removeLayer(userDot);userDot=null;}
    if(accuracyCircle){surveyMap.removeLayer(accuracyCircle);accuracyCircle=null;}
    q('#guidance-status').textContent=message;q('#guidance-warning').hidden=true;q('#guidance-nearby').innerHTML='';
    if('speechSynthesis'in window)speechSynthesis.cancel();
  }
  function resetForGuidance(){
    q('#survey-search').value='';q('#survey-type').value='';q('#survey-presence').value='';q('#survey-layer').value='roads';
    filter();notified.clear();lastSpokenAt=0;lockGuidance(true);
  }
  function showFix(p){
    if(!surveyMap)return;
    const latlng=[p.lat,p.lng];
    if(!accuracyCircle)accuracyCircle=L.circle(latlng,{radius:p.accuracy,color:'#246dcc',fillOpacity:.08,weight:1,interactive:false}).addTo(surveyMap);
    else accuracyCircle.setLatLng(latlng).setRadius(p.accuracy);
    if(!userDot)userDot=L.circleMarker(latlng,{radius:8,fillColor:'#246dcc',color:'white',weight:3,fillOpacity:1}).bindTooltip(demo?'Demo location':'Your GPS location').addTo(surveyMap);
    else userDot.setLatLng(latlng).setStyle({opacity:1,fillOpacity:1});
    if(q('#guidance-follow').checked)surveyMap.setView(latlng,Math.max(surveyMap.getZoom(),17),{animate:false});
  }
  function refreshGuidance(){
    if(!currentFix)return;
    if(!demo&&!RoadGuidance.fixUsable(currentFix,Date.now())){
      q('#guidance-warning').hidden=true;q('#guidance-nearby').innerHTML='';
      q('#guidance-status').textContent=currentFix.accuracy>50?'GPS accuracy exceeds 50 m. Warnings paused until accuracy improves.':'GPS fix is older than 15 seconds. Warnings paused until a fresh fix arrives.';
      if(userDot)userDot.setStyle({opacity:.4,fillOpacity:.4});
      if('speechSynthesis'in window)speechSynthesis.cancel();return;
    }
    const threshold=demo?Math.max(...fullRoads.filter(r=>r.score!=null).map(r=>r.score)):Number(q('#guidance-threshold').value);
    const radius=Number(q('#guidance-radius').value),nearby=RoadGuidance.nearby(fullRoads,currentFix,threshold,radius),warnings=nearby.filter(x=>x.warn);
    q('#guidance-status').textContent=demo?'Demo location · not your live position':`Location active · accuracy ±${Math.round(currentFix.accuracy)} m`;
    q('#guidance-nearby').innerHTML=nearby.length?`<h3>${demo?'Demo: nearby scored roads':'Scored roads near your location'}</h3>`+nearby.slice(0,4).map(x=>`<button class="guidance-road" data-near-road="${safe(x.road.id)}"><span>${safe(x.road.name)}<small>About ${Math.round(x.distance)} m from the mapped road · ${x.warn?(demo?'Meets the demo threshold':'Meets your warning threshold'):'Below your selected threshold'}</small></span><b>${number(x.road.score)}</b></button>`).join(''):'<p>No scored road within your selected radius. This does not establish that nearby roads are safe.</p>';
    q('#guidance-nearby').querySelectorAll('[data-near-road]').forEach(button=>button.onclick=()=>roadDetail(fullRoads.find(r=>r.id===button.dataset.nearRoad)));
    q('#guidance-warning').hidden=!warnings.length;
    if(!warnings.length)return;
    const {road:r,distance:d}=warnings[0];
    q('#guidance-warning').innerHTML=`<strong>${demo?'DEMO · ':''}Roadside concern nearby</strong><p>${safe(r.name)} · ~${Math.round(d)} m · score ${number(r.score)}</p><small>Reduce speed when safe. The alert may refer to an adjacent road.</small>`;
    if(!DrivePlatform.native&&!demo&&q('#guidance-voice').checked&&'speechSynthesis'in window&&Date.now()-(notified.get(r.id)||0)>60000&&Date.now()-lastSpokenAt>20000){
      DrivePlatform.speak('Caution. A road with reported roadside hazards is nearby. Reduce speed when safe and proceed carefully.');
      notified.set(r.id,Date.now());lastSpokenAt=Date.now();
    }
  }
  function startGuidance(){
    const raw=q('#guidance-threshold').value,threshold=Number(raw);
    if(!raw||!Number.isFinite(threshold)||threshold<=0||threshold>4.2){pendingStart=true;q('#setup-help').hidden=false;q('#settings-dialog').showModal();q('#guidance-threshold').focus();return;}
    if(!DrivePlatform.native&&!navigator.geolocation){q('#guidance-status').textContent='GPS is not supported in this browser.';return;}
    stopGuidance();resetForGuidance();saveSettings();DrivePlatform.primeAudio();DrivePlatform.keepAwake(q('#guidance-awake').checked);
    if(q('#guidance-voice').checked&&!DrivePlatform.native)DrivePlatform.speak('Voice alerts enabled. Keep this screen open while driving.');
    q('#guidance-status').textContent='Waiting for location permission…';
    if(DrivePlatform.native){nativeDrive=true;gpsWatch=-1;window.ClearZoneAndroid.startDrive(JSON.stringify({threshold,radius:Number(q('#guidance-radius').value),dataset:active.id,voice:q('#guidance-voice').checked}));return;}
    gpsWatch=navigator.geolocation.watchPosition(position=>{
      currentFix={lat:position.coords.latitude,lng:position.coords.longitude,accuracy:position.coords.accuracy,at:position.timestamp};
      if(RoadGuidance.fixUsable(currentFix,Date.now()))showFix(currentFix);
      refreshGuidance();
    },error=>stopGuidance(error.code===1?'GPS permission was denied. Enable location permission and try again.':'GPS location is unavailable. Move to a place with a clear signal and try again.'),{enableHighAccuracy:true,timeout:15000,maximumAge:3000});
  }
  function previewGuidance(){
    const r=fullRoads.filter(r=>r.score!=null).sort((a,b)=>b.score-a.score)[0];
    if(!r){q('#guidance-status').textContent='This dataset has no scored roads to preview.';return;}
    stopGuidance();demo=true;resetForGuidance();DrivePlatform.primeAudio();if(q('#settings-dialog').open)q('#settings-dialog').close();location.hash='survey';
    const c=r.feature.geometry.coordinates[Math.floor(r.feature.geometry.coordinates.length/2)];
    currentFix={lat:c[1],lng:c[0],accuracy:5,at:Date.now()};showFix(currentFix);refreshGuidance();
    if(q('#guidance-voice').checked)DrivePlatform.speak('Demo alert. A road with reported roadside hazards is nearby. Reduce speed when safe and proceed carefully. This is a demonstration.');
  }
  function saveSettings(){DrivePlatform.save({threshold:q('#guidance-threshold').value,radius:Number(q('#guidance-radius').value),voice:q('#guidance-voice').checked,follow:q('#guidance-follow').checked,awake:q('#guidance-awake').checked,dataset:q('#survey-dataset').value});}
  window.ClearZoneOnNativeStatus=function(status){
    if(!active)return;
    if(status.active){
      if(status.dataset!==active.id&&datasets.some(d=>d.id===status.dataset)){q('#survey-dataset').value=status.dataset;active=datasets.find(d=>d.id===status.dataset);fullRoads=RoadGuidance.roads(active.records,geometries);}
      if(!nativeDrive){nativeDrive=true;gpsWatch=-1;resetForGuidance();}
      q('#guidance-threshold').value=status.threshold;q('#guidance-radius').value=status.radius;
      if(status.fix){currentFix=status.fix;if(RoadGuidance.fixUsable(currentFix,Date.now()))showFix(currentFix);refreshGuidance();}
      else q('#guidance-status').textContent=status.message||'Android service waiting for GPS…';
    }else if(nativeDrive){nativeDrive=false;gpsWatch=null;stopGuidance(status.message||'Android driving service stopped.');}
  };
  async function boot() {
    try {
      const responses=await Promise.all([fetch('/data/surveys.json'),fetch('/data/survey-roads.geojson')]);if(responses.some(r=>!r.ok))throw Error('Could not load survey data');
      datasets=await responses[0].json();geometries=(await responses[1].json()).features;
      q('#survey-dataset').innerHTML=datasets.map(d=>`<option value="${d.id}">${safe(d.label)} · ${d.records.length} rows</option>`).join('');
      q('#survey-dataset').value=datasets.some(d=>d.id===prefs.dataset)?prefs.dataset:(datasets[1]?.id||datasets[0].id);
      if(Number(prefs.threshold)>0&&Number(prefs.threshold)<=4.2)q('#guidance-threshold').value=prefs.threshold;
      if([50,100,200].includes(Number(prefs.radius)))q('#guidance-radius').value=prefs.radius;
      if(typeof prefs.voice==='boolean')q('#guidance-voice').checked=prefs.voice;
      if(typeof prefs.follow==='boolean')q('#guidance-follow').checked=prefs.follow;
      if(typeof prefs.awake==='boolean')q('#guidance-awake').checked=prefs.awake;
      q('#survey-dataset').onchange=()=>{select();saveSettings();};
      q('#survey-search').oninput=()=>filter();
      ['type','presence','sort'].forEach(id=>q('#survey-'+id).onchange=()=>filter());
      q('#survey-reset').onclick=()=>{q('#survey-sort').value='high';select();};
      q('#survey-fit').onclick=()=>drawMap(true);
      q('#survey-layer').onchange=()=>drawMap(false);
      q('#home-demo').onclick=previewGuidance;q('#settings-dialog').addEventListener('close',()=>{pendingStart=false;});q('#settings-save').onclick=()=>{const t=Number(q('#guidance-threshold').value);if(pendingStart&&(!t||t>4.2)){q('#settings-message').textContent='Choose a warning score greater than 0 and no more than 4.2.';return;}saveSettings();q('#settings-dialog').close();if(pendingStart){pendingStart=false;startGuidance();}};
      q('#locate-user').onclick=()=>{if(currentFix&&(demo||RoadGuidance.fixUsable(currentFix,Date.now()))){surveyMap.setView([currentFix.lat,currentFix.lng],17);return;}if(!navigator.geolocation){q('#guidance-status').textContent='Location is unavailable in this browser.';return;}navigator.geolocation.getCurrentPosition(p=>{const fix={lat:p.coords.latitude,lng:p.coords.longitude,accuracy:p.coords.accuracy,at:p.timestamp};if(!RoadGuidance.fixUsable(fix,Date.now())){q('#guidance-status').textContent='Waiting for a more accurate location. Try again outdoors.';return;}showFix(fix);surveyMap.setView([fix.lat,fix.lng],17);q('#guidance-status').textContent='Location found. Start drive to receive alerts.';},()=>q('#guidance-status').textContent='Location unavailable. Check permission and try again.',{enableHighAccuracy:true,timeout:15000});};
      q('#guidance-start').onclick=startGuidance;q('#guidance-stop').onclick=()=>stopGuidance();q('#guidance-demo').onclick=previewGuidance;
      q('#guidance-voice').onchange=()=>{saveSettings();if(nativeDrive)window.ClearZoneAndroid.setVoice(q('#guidance-voice').checked);if(!q('#guidance-voice').checked&&'speechSynthesis'in window)speechSynthesis.cancel();};
      q('#guidance-follow').onchange=()=>{saveSettings();if(currentFix&&(demo||RoadGuidance.fixUsable(currentFix,Date.now())))showFix(currentFix);};
      q('#survey-prev').onclick=()=>{page--;table();};q('#survey-next').onclick=()=>{page++;table();};
      q('#survey-export').onclick=exportCsv;
      q('#survey-close').onclick=()=>q('#survey-detail').close();
      document.addEventListener('click',e=>{const button=e.target.closest('[data-survey-row]');if(button)detail(Number(button.dataset.surveyRow));});
      window.addEventListener('hashchange',()=>{if(location.hash==='#survey'||!location.hash){if(active&&!nativeDrive&&!demo&&gpsWatch===null){q('#survey-search').value='';q('#survey-type').value='';q('#survey-presence').value='';filter(true);}setTimeout(()=>surveyMap?.invalidateSize(),50);}else if(!nativeDrive&&(gpsWatch!==null||demo))stopGuidance('Guidance stopped when you left the survey map.');});
      document.addEventListener('visibilitychange',()=>{if(document.hidden&&!nativeDrive&&(gpsWatch!==null||demo))stopGuidance('Guidance paused because this page became inactive. Tap Start live guidance when you return.');});
      window.addEventListener('pagehide',()=>{if(gpsWatch!==null&&!nativeDrive)stopGuidance();});
      setInterval(()=>{if(gpsWatch!==null&&currentFix)refreshGuidance();},3000);
      q('#survey-loading').hidden=true;q('#survey-content').hidden=false;select();
    } catch(e) {q('#survey-loading').textContent='Survey data could not be loaded. Refresh this page to retry.';}
  }
  boot();
})();
