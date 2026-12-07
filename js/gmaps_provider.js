/**
 * Google Maps Platform integration for SeismoScope M5+.
 * Uses the official dynamic library import bootstrap with `gmp_git_agentskills_v1` attribution.
 */

export function loadGoogleMapsApi(apiKey) {
  if (window.google?.maps?.importLibrary) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    ((g) => {
      let h, a, k;
      const p = 'The Google Maps JavaScript API';
      const c = 'google';
      const l = 'importLibrary';
      const q = '__ib__';
      const m = document;
      const b = window;
      b[c] = b[c] || {};
      const d = b[c].maps || (b[c].maps = {});
      const r = new Set();
      const e = new URLSearchParams();
      const u = () =>
        h ||
        (h = new Promise(async (f, n) => {
          a = m.createElement('script');
          e.set('libraries', [...r] + '');
          for (k in g) {
            e.set(
              k.replace(/[A-Z]/g, (t) => '_' + t[0].toLowerCase()),
              g[k]
            );
          }
          e.set('callback', c + '.maps.' + q);
          a.src = `https://maps.${c}apis.com/maps/api/js?` + e;
          d[q] = f;
          a.onerror = () => {
            h = null;
            n(new Error(p + ' could not load.'));
          };
          a.nonce = m.querySelector('script[nonce]')?.nonce || '';
          m.head.append(a);
        }));
      if (d[l]) {
        d[l]('maps').then(resolve, reject);
      } else {
        d[l] = (f, ...n) => r.add(f) && u().then(() => d[l](f, ...n));
        d[l]('maps').then(resolve, reject);
      }
    })({
      key: apiKey,
      v: 'weekly',
    });
  });
}

export async function createGoogleSeismicMap(containerEl, bundle, cellColorFn, onSelectPoint) {
  const { Map, ColorScheme } = await google.maps.importLibrary('maps');
  const { AdvancedMarkerElement, PinElement } = await google.maps.importLibrary('marker');
  const { Geocoder } = await google.maps.importLibrary('geocoding');

  const gmap = new Map(containerEl, {
    center: { lat: 20, lng: 10 },
    zoom: 2,
    minZoom: 2,
    maxZoom: 12,
    renderingType: 'VECTOR',
    mapId: 'DEMO_MAP_ID',
    colorScheme: ColorScheme ? ColorScheme.DARK : undefined,
    mapTypeControl: true,
    streetViewControl: false,
    fullscreenControl: true,
    internalUsageAttributionIds: ['gmp_git_agentskills_v1'],
  });

  const geocoder = new Geocoder();

  for (const r of bundle.regions) {
    const color = cellColorFn(r.mean_mag, r.max_mag);
    const rect = new google.maps.Rectangle({
      map: gmap,
      bounds: {
        south: r.lat_min,
        north: r.lat_min + 5,
        west: r.lon_min,
        east: r.lon_min + 5,
      },
      strokeColor: color,
      strokeOpacity: 0.55,
      strokeWeight: 0.7,
      fillColor: color,
      fillOpacity: 0.24,
      clickable: true,
    });
    rect.addListener('click', (ev) => {
      if (ev.latLng) {
        onSelectPoint(Number(ev.latLng.lat().toFixed(2)), Number(ev.latLng.lng().toFixed(2)));
      }
    });
  }

  gmap.addListener('click', (ev) => {
    if (ev.latLng) {
      const wrappedLon = ((((ev.latLng.lng() + 180) % 360) + 360) % 360) - 180;
      onSelectPoint(Number(ev.latLng.lat().toFixed(2)), Number(wrappedLon.toFixed(2)));
    }
  });

  let selectedRect = null;
  let selectedPin = null;
  const usgsPins = [];

  return {
    type: 'google',
    setHighlight(lat, lon, res) {
      if (selectedRect) selectedRect.setMap(null);
      if (selectedPin) selectedPin.map = null;
      const b = res.cell_bounds;
      selectedRect = new google.maps.Rectangle({
        map: gmap,
        bounds: { south: b.latMin, north: b.latMax, west: b.lonMin, east: b.lonMax },
        strokeColor: '#fcd34d',
        strokeWeight: 2.5,
        fillColor: '#f59e0b',
        fillOpacity: 0.28,
        clickable: false,
      });
      const pin = new PinElement({
        background: '#f59e0b',
        borderColor: '#ffffff',
        glyphColor: '#0f172a',
        scale: 0.9,
      });
      selectedPin = new AdvancedMarkerElement({
        map: gmap,
        position: { lat, lng: lon },
        content: pin.element,
        title: `Expected M ${res.predicted_magnitude.toFixed(2)}`,
      });
    },
    panTo(lat, lon) {
      gmap.panTo({ lat, lng: lon });
      if ((gmap.getZoom() || 2) < 4) gmap.setZoom(4);
    },
    clearUsgsMarkers() {
      while (usgsPins.length) {
        const m = usgsPins.pop();
        m.map = null;
      }
    },
    addUsgsMarker(lat, lon, mag, place, onClick) {
      const dot = document.createElement('div');
      dot.style.width = `${Math.max(8, Math.min(18, (mag - 4.2) * 5))}px`;
      dot.style.height = dot.style.width;
      dot.style.borderRadius = '999px';
      dot.style.background = 'rgba(56, 189, 248, 0.55)';
      dot.style.border = '1.5px solid #38bdf8';
      dot.style.cursor = 'pointer';
      const marker = new AdvancedMarkerElement({
        map: gmap,
        position: { lat, lng: lon },
        content: dot,
        title: `Live USGS: M${mag.toFixed(1)} · ${place}`,
      });
      marker.addListener('click', onClick);
      usgsPins.push(marker);
    },
    async geocode(query) {
      const resp = await geocoder.geocode({ address: query });
      const hit = resp?.results?.[0];
      if (!hit) throw new Error('Location not found');
      const loc = hit.geometry.location;
      return {
        lat: Number(loc.lat().toFixed(2)),
        lon: Number(loc.lng().toFixed(2)),
        label: hit.formatted_address,
      };
    },
  };
}
