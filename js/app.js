import { buildRegionIndex, predictMagnitude } from './predictor.js';

const PRESETS = [
  { id: 'tohoku', label: 'Tohoku, Japan', lat: 38.3, lon: 142.4, depth: 29 },
  { id: 'la', label: 'Los Angeles, CA', lat: 34.0, lon: -118.2, depth: 10 },
  { id: 'santiago', label: 'Santiago, Chile', lat: -33.4, lon: -70.7, depth: 60 },
  { id: 'kathmandu', label: 'Kathmandu, Nepal', lat: 28.2, lon: 85.3, depth: 15 },
  { id: 'atlantic', label: 'Equatorial Atlantic', lat: 0, lon: -30, depth: 10 },
];

const USGS_FEED_URL =
  'https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&minmagnitude=5&limit=15';

let bundle = null;
let regionIndex = null;
let map = null;
let selectedCellRect = null;
let selectedMarker = null;
let usgsLayer = null;
let currentObserved = null;

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cellColor(meanMag, maxMag) {
  if (maxMag >= 8.0) return '#ef4444';
  if (meanMag >= 5.55) return '#f97316';
  if (meanMag >= 5.40) return '#f59e0b';
  if (meanMag >= 5.25) return '#14b8a6';
  return '#38bdf8';
}

function initMap() {
  map = L.map('seismicMap', {
    center: [20, 10],
    zoom: 2,
    minZoom: 2,
    maxZoom: 10,
    worldCopyJump: true,
  });

  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
    attribution: 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ',
    maxZoom: 16,
  }).addTo(map);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 16,
    opacity: 0.65,
  }).addTo(map);

  const gridLayer = L.layerGroup().addTo(map);
  for (const r of bundle.regions) {
    const bounds = [
      [r.lat_min, r.lon_min],
      [r.lat_min + 5, r.lon_min + 5],
    ];
    const color = cellColor(r.mean_mag, r.max_mag);
    const rect = L.rectangle(bounds, {
      color,
      weight: 0.7,
      opacity: 0.55,
      fillColor: color,
      fillOpacity: 0.24,
    });
    rect.on('click', (e) => {
      L.DomEvent.stopPropagation(e);
      selectLocation(Number(e.latlng.lat.toFixed(2)), Number(e.latlng.lng.toFixed(2)));
    });
    rect.bindTooltip(
      `<strong>Cell ${esc(r.cell)}</strong><br>Events: ${r.n.toLocaleString()}<br>Mean M${r.mean_mag.toFixed(2)} · Max M${r.max_mag.toFixed(1)}`,
      { sticky: true }
    );
    gridLayer.addLayer(rect);
  }

  usgsLayer = L.layerGroup().addTo(map);

  map.on('click', (e) => {
    const wrappedLon = ((((e.latlng.lng + 180) % 360) + 360) % 360) - 180;
    selectLocation(Number(e.latlng.lat.toFixed(2)), Number(wrappedLon.toFixed(2)));
  });
}

function renderDepthCurve(lat, lon, activeDepth) {
  const svg = document.getElementById('depthCurveSvg');
  if (!svg || !bundle) return;

  const depths = [0, 5, 10, 20, 35, 60, 100, 150, 250, 400, 550, 700];
  const pts = depths.map((d) => ({
    d,
    res: predictMagnitude(bundle, lat, lon, d, regionIndex),
  }));
  const mags = pts.map((p) => p.res.raw_prediction);
  const minM = Math.min(...mags) - 0.03;
  const maxM = Math.max(...mags) + 0.03;
  const spanM = Math.max(0.05, maxM - minM);

  const W = 520;
  const H = 135;
  const padL = 44;
  const padR = 16;
  const padT = 14;
  const padB = 26;
  const xFor = (d) => padL + (d / 700) * (W - padL - padR);
  const yFor = (m) => padT + (1 - (m - minM) / spanM) * (H - padT - padB);

  const pathD = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xFor(p.d).toFixed(1)} ${yFor(p.res.raw_prediction).toFixed(1)}`)
    .join(' ');

  const curRes = predictMagnitude(bundle, lat, lon, activeDepth, regionIndex);
  const cx = xFor(Math.min(700, Math.max(0, curRes.depth_used_km)));
  const cy = yFor(curRes.raw_prediction);

  svg.innerHTML = `
    <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="rgba(148,163,184,0.3)" />
    <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="rgba(148,163,184,0.3)" />
    <path d="${pathD}" fill="none" stroke="#f59e0b" stroke-width="2.5" />
    <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="5" fill="#fcd34d" stroke="#0f172a" stroke-width="2" />
    <text x="${padL}" y="${H - 7}" fill="#94a3b8" font-size="10">0 km</text>
    <text x="${xFor(350) - 16}" y="${H - 7}" fill="#94a3b8" font-size="10">350 km</text>
    <text x="${W - padR - 36}" y="${H - 7}" fill="#94a3b8" font-size="10">700 km</text>
    <text x="6" y="${padT + 8}" fill="#94a3b8" font-size="10">M${maxM.toFixed(2)}</text>
    <text x="6" y="${H - padB}" fill="#94a3b8" font-size="10">M${minM.toFixed(2)}</text>
  `;
}

function updateMapHighlight(lat, lon, res) {
  if (!map) return;
  if (selectedCellRect) map.removeLayer(selectedCellRect);
  if (selectedMarker) map.removeLayer(selectedMarker);

  const b = res.cell_bounds;
  selectedCellRect = L.rectangle(
    [
      [b.latMin, b.lonMin],
      [b.latMax, b.lonMax],
    ],
    {
      color: '#fcd34d',
      weight: 2.5,
      fillColor: '#f59e0b',
      fillOpacity: 0.28,
    }
  ).addTo(map);

  selectedMarker = L.circleMarker([lat, lon], {
    radius: 6,
    color: '#ffffff',
    weight: 2,
    fillColor: '#f59e0b',
    fillOpacity: 1,
  }).addTo(map);
}

function runPrediction(panMap = false) {
  const lat = document.getElementById('inLat').value;
  const lon = document.getElementById('inLon').value;
  const depth = document.getElementById('inDepth').value;
  const errEl = document.getElementById('inputError');

  const res = predictMagnitude(bundle, lat, lon, depth, regionIndex);
  if (!res.ok) {
    errEl.style.display = 'block';
    errEl.textContent = res.error;
    return;
  }
  errEl.style.display = 'none';

  document.getElementById('outMag').textContent = `M ${res.predicted_magnitude.toFixed(2)}`;
  const b = res.cell_bounds;
  document.getElementById('outCell').textContent = `Cell [${b.latMin}°, ${b.latMax}°) × [${b.lonMin}°, ${b.lonMax}°)`;
  document.getElementById('outEvents').textContent = res.known ? res.region_events.toLocaleString() : '0 (<5)';
  document.getElementById('outMaxMag').textContent = res.region_max_magnitude != null ? `M ${res.region_max_magnitude.toFixed(1)}` : '—';
  document.getElementById('outM7Share').textContent =
    res.region_share_m7_plus != null ? `${(res.region_share_m7_plus * 100).toFixed(1)}%` : '—';

  const obsEl = document.getElementById('outObservedCompare');
  if (currentObserved) {
    const delta = currentObserved.mag - res.predicted_magnitude;
    const sign = delta >= 0 ? '+' : '';
    const cls = delta >= 0 ? 'delta-pos' : 'delta-neg';
    obsEl.style.display = 'block';
    obsEl.innerHTML = `Live USGS Event: <strong>M ${currentObserved.mag.toFixed(1)}</strong> (${esc(currentObserved.place)}) · Delta vs Regional Expectation: <span class="${cls}">${sign}${delta.toFixed(2)}</span>`;
  } else {
    obsEl.style.display = 'none';
  }

  document.getElementById('outNote').textContent = res.note;

  const numLat = Number(lat);
  const numLon = Number(lon);
  updateMapHighlight(numLat, numLon, res);
  renderDepthCurve(numLat, numLon, res.depth_used_km);
  if (panMap && map) {
    map.setView([numLat, numLon], Math.max(map.getZoom(), 4), { animate: true });
  }
}

function selectLocation(lat, lon, depth = null, observed = null, panMap = false) {
  currentObserved = observed;
  document.getElementById('inLat').value = lat;
  document.getElementById('inLon').value = lon;
  if (depth !== null) {
    const safeD = Math.max(0, Number(depth));
    document.getElementById('inDepth').value = safeD.toFixed(1);
    document.getElementById('inDepthSlider').value = Math.min(700, Math.round(safeD));
  }
  document.querySelectorAll('.preset-btn').forEach((btn) => btn.classList.remove('active'));
  runPrediction(panMap);
}

function renderPresets() {
  const wrap = document.getElementById('presetButtons');
  wrap.innerHTML = '';
  PRESETS.forEach((p, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `preset-btn${idx === 0 ? ' active' : ''}`;
    btn.textContent = p.label;
    btn.addEventListener('click', () => {
      selectLocation(p.lat, p.lon, p.depth, null, true);
      btn.classList.add('active');
    });
    wrap.appendChild(btn);
  });
}

function renderModelCard() {
  const tbody = document.getElementById('coefTableBody');
  tbody.innerHTML = (bundle.coefficient_table || [])
    .map((row) => {
      const pTxt = row.p_value < 1e-4 ? row.p_value.toExponential(2) : row.p_value.toFixed(4);
      return `<tr>
        <td class="mono">${esc(row.term)}</td>
        <td class="num">${row.estimate.toFixed(6)}</td>
        <td class="num">${row.std_error.toFixed(6)}</td>
        <td class="num">${row.t_value.toFixed(2)}</td>
        <td class="num">${pTxt}</td>
      </tr>`;
    })
    .join('');
}

async function loadLiveUsgs() {
  const listEl = document.getElementById('usgsFeedList');
  const statusEl = document.getElementById('usgsFeedStatus');
  statusEl.textContent = 'Fetching USGS M5.0+ feed...';
  try {
    const resp = await fetch(USGS_FEED_URL, { cache: 'no-store' });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    const feats = data.features || [];
    statusEl.textContent = `${feats.length} recent global M5.0+ events`;
    listEl.innerHTML = '';

    if (usgsLayer) usgsLayer.clearLayers();

    feats.forEach((f) => {
      const [lon, lat, depth] = f.geometry.coordinates;
      const mag = Number(f.properties.mag);
      const place = f.properties.place || 'Unknown region';
      const when = new Date(f.properties.time).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      const pred = predictMagnitude(bundle, lat, lon, Math.max(0, depth), regionIndex);
      const delta = mag - pred.predicted_magnitude;
      const deltaStr = `${delta >= 0 ? '+' : ''}${delta.toFixed(2)}`;

      if (usgsLayer) {
        L.circleMarker([lat, lon], {
          radius: Math.max(4, Math.min(10, (mag - 4.2) * 3)),
          color: '#38bdf8',
          weight: 1.5,
          fillColor: '#38bdf8',
          fillOpacity: 0.45,
        })
          .on('click', () => selectLocation(Number(lat.toFixed(2)), Number(lon.toFixed(2)), depth, { mag, place }, true))
          .bindTooltip(`Live USGS: M${mag.toFixed(1)} · ${esc(place)}`)
          .addTo(usgsLayer);
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'usgs-item';
      btn.innerHTML = `
        <div>
          <div style="font-weight:700; font-size:0.82rem;">${esc(place)}</div>
          <div style="font-size:0.72rem; color:var(--muted);">${when} · Depth ${Math.max(0, depth).toFixed(0)} km · Exp M${pred.predicted_magnitude.toFixed(2)}</div>
        </div>
        <div style="text-align:right; white-space:nowrap;">
          <div class="tabular" style="font-weight:800; color:#7dd3fc;">M ${mag.toFixed(1)}</div>
          <div class="tabular ${delta >= 0 ? 'delta-pos' : 'delta-neg'}" style="font-size:0.72rem;">${deltaStr}</div>
        </div>
      `;
      btn.addEventListener('click', () => {
        selectLocation(Number(lat.toFixed(2)), Number(lon.toFixed(2)), depth, { mag, place }, true);
      });
      listEl.appendChild(btn);
    });
  } catch (err) {
    statusEl.textContent = 'USGS live feed unavailable offline';
    listEl.innerHTML = `<div style="font-size:0.78rem; color:var(--muted);">Could not load live USGS feed (${esc(err.message)}). All 598 regional predictions still run locally.</div>`;
  }
}

async function init() {
  const resp = await fetch('./data/model_bundle.json');
  bundle = await resp.json();
  regionIndex = buildRegionIndex(bundle);

  renderPresets();
  renderModelCard();
  initMap();

  document.getElementById('inDepthSlider').addEventListener('input', (e) => {
    document.getElementById('inDepth').value = e.target.value;
    currentObserved = null;
    runPrediction(false);
  });
  document.getElementById('inDepth').addEventListener('input', (e) => {
    const val = Math.min(700, Math.max(0, Number(e.target.value) || 0));
    document.getElementById('inDepthSlider').value = val;
    currentObserved = null;
    runPrediction(false);
  });
  ['inLat', 'inLon'].forEach((id) => {
    document.getElementById(id).addEventListener('input', () => {
      currentObserved = null;
      runPrediction(false);
    });
  });

  document.getElementById('btnRefreshUsgs').addEventListener('click', loadLiveUsgs);

  const first = PRESETS[0];
  selectLocation(first.lat, first.lon, first.depth, null, false);
  loadLiveUsgs();
}

init().catch((err) => {
  console.error('SeismoScope initialization failed:', err);
});
