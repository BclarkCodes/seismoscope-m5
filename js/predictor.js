/**
 * SeismoScope M5+ — Client-side inference engine matching r-reference/predict_function.R.
 * Works in both ES module browsers and Node.js test environments.
 */

export function validateInputs(latitude, longitude, depth) {
  const lat = Number(latitude);
  const lon = Number(longitude);
  const dep = Number(depth);

  if (!Number.isFinite(lat) || latitude === '' || latitude === null || latitude === undefined) {
    return { valid: false, error: 'Latitude must be a finite number between -90 and 90.' };
  }
  if (!Number.isFinite(lon) || longitude === '' || longitude === null || longitude === undefined) {
    return { valid: false, error: 'Longitude must be a finite number between -180 and 180.' };
  }
  if (!Number.isFinite(dep) || depth === '' || depth === null || depth === undefined) {
    return { valid: false, error: 'Depth must be a finite number (km).' };
  }
  if (lat < -90 || lat > 90) {
    return { valid: false, error: 'Latitude must be between -90 and 90 degrees.' };
  }
  if (lon < -180 || lon > 180) {
    return { valid: false, error: 'Longitude must be between -180 and 180 degrees.' };
  }
  return { valid: true, latitude: lat, longitude: lon, depth: Math.max(dep, 0) };
}

export function getCellKey(latitude, longitude) {
  return `${Math.floor(latitude / 5)} ${Math.floor(longitude / 5)}`;
}

export function buildRegionIndex(bundle) {
  const index = new Map();
  for (const r of bundle.regions || []) {
    index.set(r.cell, r);
  }
  return index;
}

export function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function findNearestActiveRegion(bundle, latitude, longitude) {
  const checked = validateInputs(latitude, longitude, 10);
  if (!checked.valid) return null;
  let best = null;
  let bestDist = Infinity;
  for (const r of bundle.regions || []) {
    if (!Number.isFinite(r.n) || r.n < 5) continue;
    const cLat = r.lat_min + 2.5;
    const cLon = r.lon_min + 2.5;
    const dist = haversineKm(checked.latitude, checked.longitude, cLat, cLon);
    if (dist < bestDist) {
      bestDist = dist;
      best = { region: r, centerLat: cLat, centerLon: cLon, distanceKm: Math.round(dist) };
    }
  }
  return best;
}

export function predictMagnitude(bundle, latitude, longitude, depth, regionIndex = null) {
  const checked = validateInputs(latitude, longitude, depth);
  if (!checked.valid) {
    return { ok: false, error: checked.error };
  }

  const { latitude: lat, longitude: lon, depth: safeDepth } = checked;
  const latBin = Math.floor(lat / 5);
  const lonBin = Math.floor(lon / 5);
  const cell = `${latBin} ${lonBin}`;
  const idx = regionIndex || buildRegionIndex(bundle);
  const r = idx.get(cell);
  const known = Boolean(r && Number.isFinite(r.n) && r.n >= 5);

  const cellBounds = {
    latMin: latBin * 5,
    latMax: latBin * 5 + 5,
    lonMin: lonBin * 5,
    lonMax: lonBin * 5 + 5,
  };

  if (!known) {
    return {
      ok: true,
      cell,
      cell_bounds: cellBounds,
      known: false,
      predicted_magnitude: Number(bundle.global_mean.toFixed(2)),
      raw_prediction: bundle.global_mean,
      region_events: r ? r.n : 0,
      region_mean_magnitude: r ? r.mean_mag : null,
      region_max_magnitude: r ? r.max_mag : null,
      region_share_m7_plus: r && r.n > 0 ? Number((r.n_major / r.n).toFixed(3)) : null,
      depth_used_km: safeDepth,
      note: 'No seismic history for this region; returning global average magnitude.',
    };
  }

  const c = bundle.coefficients;
  const rawPred =
    c.intercept +
    c.log1p_prior_n * Math.log1p(r.n) +
    c.prior_mean * r.mean_mag +
    c.prior_max * r.max_mag +
    c.log1p_prior_major * Math.log1p(r.n_major) +
    c.log1p_depth * Math.log1p(safeDepth);

  return {
    ok: true,
    cell,
    cell_bounds: cellBounds,
    known: true,
    predicted_magnitude: Number(rawPred.toFixed(2)),
    raw_prediction: rawPred,
    region_events: r.n,
    region_mean_magnitude: Number(r.mean_mag.toFixed(2)),
    region_max_magnitude: Number(r.max_mag.toFixed(1)),
    region_major_events: r.n_major,
    region_share_m7_plus: Number((r.n_major / r.n).toFixed(3)),
    depth_used_km: safeDepth,
    note: 'Expected magnitude of the next M5+ quake in this 5-degree region.',
  };
}
