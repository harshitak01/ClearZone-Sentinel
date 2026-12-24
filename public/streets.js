/* Local cartography from OpenStreetMap. Coordinates are microdegrees relative
   to 76.75 E, 30.7 N. Outside this area the standard OSM tiles take over. */
window.ClearZoneStreets = (() => {
  const data = fetch('/data/streets.json')
    .then((r) => r.json())
    .then(({ labels, layers }) => {
      for (const [key, ways] of Object.entries(layers)) {
        layers[key] = ways.map((coords) => {
          let points = [],
            minX = Infinity,
            minY = Infinity,
            maxX = -Infinity,
            maxY = -Infinity;
          for (let i = 0; i < coords.length; i += 2) {
            const { x, y } = L.CRS.EPSG3857.latLngToPoint(
              L.latLng(30.7 + coords[i + 1] / 1e6, 76.75 + coords[i] / 1e6),
              19,
            );
            points.push(x, y);
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
            minY = Math.min(minY, y);
            maxY = Math.max(maxY, y);
          }
          return { points, minX, maxX, minY, maxY };
        });
      }
      return { labels, layers };
    })
    .catch(() => null);

  const city = L.latLngBounds([30.689, 76.72], [30.725, 76.787]);
  const attribution =
    '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';
  const streetNames = [
    ['Sarovar Path', 30.70975, 76.75538, -35],
    ['Sukhna Path', 30.70312, 76.76093, -35],
    ['Sarovar Path', 30.71403, 76.76318, -35],
    ['Sukhna Path', 30.70974, 76.7705, -35],
    ['Himalaya Marg', 30.7139, 76.74838, -35],
    ['Chandi Path', 30.70181, 76.77204, -35],
  ];
  const sights = [
    ['Chaitanya Hospital', 30.71075, 76.75419, 'hospital'],
    ['The British School', 30.71156, 76.75696, 'school'],
    ['Sector 46 Stadium', 30.70467, 76.76575, 'park'],
    ['St. Joseph’s School', 30.7114, 76.75053, 'school'],
    ['St. Stephen’s School', 30.70732, 76.76634, 'school'],
    ['Land Mark Hospital', 30.71227, 76.77027, 'hospital'],
    ['Indian Oil', 30.69868, 76.75861, 'fuel'],
    ['Dabur Dhanwantry Hospital', 30.69994, 76.76714, 'hospital'],
    ['St. Mary’s School', 30.70294, 76.76722, 'school'],
    ['Government High School', 30.70081, 76.74984, 'school'],
  ];
  const draw = (coords, layers) => {
    const tile = document.createElement('canvas'),
      dpr = Math.min(2, window.devicePixelRatio || 1);
    const size = 512,
      scale = 2 ** (coords.z - 19),
      unit = Math.max(0.52, Math.min(3, scale * 8));
    tile.width = tile.height = size * dpr;
    const ctx = tile.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#eeefe9';
    ctx.fillRect(0, 0, size, size);
    const dx = coords.x * size,
      dy = coords.y * size;
    ctx.lineJoin = ctx.lineCap = 'round';
    function paths(key, fill, stroke, width) {
      ctx.beginPath();
      for (const { points: p, minX, maxX, minY, maxY } of layers[key] || []) {
        if (
          minX * scale > dx + size + 35 ||
          maxX * scale < dx - 35 ||
          minY * scale > dy + size + 35 ||
          maxY * scale < dy - 35
        )
          continue;
        ctx.moveTo(p[0] * scale - dx, p[1] * scale - dy);
        for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i] * scale - dx, p[i + 1] * scale - dy);
        if (fill) ctx.closePath();
      }
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = width * unit;
        ctx.stroke();
      }
    }
    paths('grounds', '#e7e6de');
    paths('park', '#c9e4c2');
    paths('pitch', '#b6dbae');
    paths('water', '#b7dce8');
    paths('building', '#e2e2dc', coords.z >= 17 ? '#d7d8d2' : null, 0.5);
    paths('walk', null, '#fcfcf8', 1.6);
    paths('lane', null, '#fff', 3.4);
    paths('road', null, '#fff', 5.2);
    paths('street', null, '#deded6', 10);
    paths('major', null, '#d9dad1', 15);
    paths('street', null, '#fff', 8);
    paths('major', null, '#fffef9', 12);
    return tile;
  };
  async function add(map) {
    map.attributionControl.setPrefix(false);
    const model = await data;
    const remote = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution,
    });
    let unavailable = false;
    remote.on('tileerror', () => {
      if (unavailable) return;
      unavailable = true;
      if (model && city.contains(map.getCenter())) {
        map.removeLayer(remote);
        local.addTo(map);
      }
      if (typeof toast === 'function')
        toast('Street tiles unavailable outside the local map. Survey data is still available.');
    });
    if (!model) {
      remote.addTo(map);
      return;
    }
    const streetLayer = L.GridLayer.extend({
      createTile(coords) {
        return draw(coords, model.layers);
      },
    });
    const local = new streetLayer({ tileSize: 512, attribution, maxZoom: 19 });
    const labels = L.layerGroup();
    const pane = map.createPane('names');
    pane.style.cssText = 'pointer-events:none;z-index:405';
    const label = (lat, lng, markup) =>
      L.marker([lat, lng], {
        pane: 'names',
        keyboard: false,
        interactive: false,
        icon: L.divIcon({ className: 'place', iconSize: [0, 0], html: markup }),
      }).addTo(labels);
    let lastZoom;
    function refresh() {
      if ((!unavailable && map.getZoom() < 13.5) || !city.contains(map.getCenter())) {
        map.removeLayer(local);
        map.removeLayer(labels);
        remote.addTo(map);
        return;
      }
      map.removeLayer(remote);
      local.addTo(map);
      labels.addTo(map);
      const z = map.getZoom();
      if (z === lastZoom) return;
      lastZoom = z;
      labels.clearLayers();
      if (z > 14.2) for (const [name, lat, lng] of model.labels) label(lat, lng, '<b>' + name + '</b>');
      if (z >= 15.05)
        for (const [name, lat, lng, angle] of streetNames)
          label(lat, lng, '<span style="--angle:' + angle + 'deg">' + name + '</span>');
      if (z >= 15.2)
        for (const [name, lat, lng, type] of sights)
          label(lat, lng, '<em class="' + type + '"><i></i>' + name + '</em>');
    }
    refresh();
    map.on('moveend', refresh);
  }
  return { add };
})();
