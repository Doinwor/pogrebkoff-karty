(function () {
  "use strict";

  // =========================================================
  //  БАЗОВЫЕ СЛОИ
  // =========================================================
  const TILES = {
    standard: L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }),
    dark: L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>',
      subdomains: "abcd", maxZoom: 19,
    }),
    light: L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>',
      subdomains: "abcd", maxZoom: 19,
    }),
    satellite: L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
      attribution: "Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics", maxZoom: 19,
    }),
  };
  let currentLayer = "standard";

  // =========================================================
  //  КАРТА
  // =========================================================
  const DEFAULT = [55.7570, 37.6180];
  const map = L.map("map", { zoomControl: false, layers: [TILES.standard], center: DEFAULT, zoom: 14 });

  // =========================================================
  //  DOM
  // =========================================================
  const $ = (id) => document.getElementById(id);
  const searchInput = $("searchInput");
  const searchResults = $("searchResults");
  const placesList = $("placesList");
  const favsList = $("favsList");
  const placeCard = $("placeCard");
  const layersPanel = $("layersPanel");
  const helpPanel = $("helpPanel");
  const routePanel = $("routePanel");
  const poiPanel = $("poiPanel");

  // =========================================================
  //  УТИЛИТЫ
  // =========================================================
  let toastTimer = null;
  const toast = (msg) => {
    const s = $("status");
    s.textContent = msg;
    s.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => s.classList.add("hidden"), 3200);
  };

  const fmtDist = (m) => (m >= 1000 ? (m / 1000).toFixed(1) + " км" : Math.round(m) + " м");
  const fmtTime = (sec) => {
    const m = Math.round(sec / 60);
    if (m < 60) return m + " мин";
    return Math.floor(m / 60) + " ч " + (m % 60) + " мин";
  };

  const reverseGeocode = async (lat, lon) => {
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&accept-language=ru&lat=${lat}&lon=${lon}`);
      const d = await res.json();
      return d.display_name || "точка на карте";
    } catch (e) {
      return "точка на карте";
    }
  };

  // =========================================================
  //  МАРКЕРЫ МЕСТ
  // =========================================================
  const markerIcon = (emoji, cls) =>
    L.divIcon({
      className: "",
      html: `<div class="pg-marker ${cls || ""}"><span>${emoji}</span></div>`,
      iconSize: [34, 34], iconAnchor: [17, 34], popupAnchor: [0, -30],
    });

  let markers = [];
  let visiblePlaces = POG_PLACES.slice();

  const renderMarkers = (highlightId) => {
    markers.forEach((m) => m.remove());
    markers = [];
    visiblePlaces.forEach((p) => {
      const emoji = p.emoji || POG_CATEGORIES[p.cat]?.icon || "📍";
      const cls = highlightId && p.poid ? "active" : highlightId && p.id === highlightId ? "active" : "";
      const m = L.marker([p.lat, p.lon], { icon: markerIcon(emoji, cls), title: p.name });
      m.on("click", () => selectPlace(p, true));
      m.addTo(map);
      markers.push(m);
    });
  };

  // =========================================================
  //  САЙДБАР: МЕСТА / ИЗБРАННОЕ
  // =========================================================
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      const isFavs = tab.dataset.tab === "favs";
      placesList.classList.toggle("hidden", isFavs);
      favsList.classList.toggle("hidden", !isFavs);
      if (isFavs) renderFavs();
    });
  });

  const catOf = (p) => POG_CATEGORIES[p.cat] || { label: (RUBRICS[p.cat] || {}).label || "Место", icon: p.emoji || "📍" };

  const renderPlacesList = () => {
    placesList.innerHTML = "";
    if (!visiblePlaces.length) {
      placesList.innerHTML = '<div style="color:#8b95a7;text-align:center;padding:20px">Тут пусто. Как погреб после дачи соседа.</div>';
      return;
    }
    visiblePlaces.forEach((p) => {
      const cat = catOf(p);
      const el = document.createElement("div");
      el.className = "place-item" + (p.id === selectedPlaceId ? " selected" : "");
      el.innerHTML = `
        <div class="pi-emoji">${p.emoji || cat.icon}</div>
        <div>
          <div class="pi-name">${p.name}</div>
          <div class="pi-cat">${cat.label}${p.distanceText ? " · " + p.distanceText : ""}</div>
        </div>
        <div class="pi-rate">${p.rating ? "⭐ " + p.rating : ""}</div>`;
      el.onclick = () => selectPlace(p, true);
      placesList.appendChild(el);
    });
  };

  // ---------- Избранное (localStorage) ----------
  const FAV_KEY = "pogreb_favs";
  let favMemory = null;
  const getFavs = () => {
    if (favMemory) return favMemory;
    try { const raw = localStorage.getItem(FAV_KEY); return raw ? JSON.parse(raw) : []; } catch (e) { return []; }
  };
  const saveFavs = (list) => {
    try { localStorage.setItem(FAV_KEY, JSON.stringify(list)); } catch (e) { favMemory = list; }
  };
  const favKeyOf = (p) => (p.poid ? "poi:" + p.poid : "d:" + p.id);
  const isFav = (p) => getFavs().some((f) => f.key === favKeyOf(p));
  const toggleFav = (p) => {
    const list = getFavs();
    const key = favKeyOf(p);
    if (list.some((f) => f.key === key)) {
      saveFavs(list.filter((f) => f.key !== key));
      toast("💔 Убрано из избранного");
      return false;
    }
    list.push({
      key,
      name: p.name,
      cat: p.cat,
      lat: p.lat,
      lon: p.lon,
      rating: p.rating || null,
      desc: p.desc || "",
      emoji: p.emoji || POG_CATEGORIES[p.cat]?.icon || "📍",
      poid: p.poid || null,
      id: p.id || null,
    });
    saveFavs(list);
    toast("⭐ Добавлено в избранное!");
    return true;
  };

  const renderFavs = () => {
    const favs = getFavs();
    favsList.innerHTML = "";
    if (!favs.length) {
      favsList.innerHTML = '<div style="color:#8b95a7;text-align:center;padding:20px">Избранного нет. Жмите ⭐ на карточке места.</div>';
      return;
    }
    favs.forEach((p) => {
      const el = document.createElement("div");
      el.className = "place-item";
      el.innerHTML = `
        <div class="pi-emoji">${p.emoji}</div>
        <div>
          <div class="pi-name">${p.name}</div>
          <div class="pi-cat">${POG_CATEGORIES[p.cat]?.label || "Избранное"}</div>
        </div>
        <div class="pi-rate" style="cursor:pointer" title="Убрать">💔</div>`;
      el.onclick = (e) => {
        if (e.target.closest(".pi-rate")) { toggleFav(p); renderFavs(); renderMarkers(); return; }
        selectPlace({ id: p.id, poid: p.poid, name: p.name, cat: p.cat, lat: p.lat, lon: p.lon, rating: p.rating, desc: p.desc, emoji: p.emoji }, true);
      };
      favsList.appendChild(el);
    });
  };

  // =========================================================
  //  КАРТОЧКА МЕСТА
  // =========================================================
  let selectedPlaceId = null;
  let selectedPoiId = null;
  let myPos = null;
  let myPosCircle = null;

  const selectPlace = (p, flyTo) => {
    selectedPlaceId = p.id ?? null;
    selectedPoiId = p.poid ?? null;
    const cat = catOf(p);
    $("cardEmoji").textContent = p.emoji || cat.icon;
    $("cardName").textContent = p.name;
    $("cardCat").textContent = cat.label;
    $("cardDesc").textContent = p.desc || "Данные из открытой карты мира.";
    $("cardRating").textContent = p.rating ?? "—";
    $("cardAddr").textContent = `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`;
    $("btnFav").textContent = isFav(p) ? "💔 Убрать" : "⭐ В избранное";
    placeCard.classList.remove("hidden");
    renderMarkers(p.id ?? p.poid);
    renderPlacesList();
    if (flyTo) {
      map.flyTo([p.lat, p.lon], Math.max(map.getZoom(), 16), { duration: 0.6 });
      addCenterPin(p);
    }
  };

  let centerPin = null;
  const addCenterPin = (p) => {
    if (centerPin) centerPin.remove();
    centerPin = L.marker([p.lat, p.lon], {
      icon: L.divIcon({
        className: "",
        html: `<div class="pg-search-marker"><span>${p.emoji || POG_CATEGORIES[p.cat]?.icon || "📍"}</span></div>`,
        iconSize: [30, 30], iconAnchor: [15, 30],
      }),
      interactive: false,
    }).addTo(map);
  };

  $("btnCloseCard").onclick = () => {
    placeCard.classList.add("hidden");
    if (centerPin) centerPin.remove();
    selectedPlaceId = null;
    selectedPoiId = null;
    renderMarkers();
    renderPlacesList();
  };

  $("btnFav").onclick = () => {
    const p = findCurrentPlace();
    if (!p) return;
    toggleFav(p);
    $("btnFav").textContent = isFav(p) ? "💔 Убрать" : "⭐ В избранное";
    if (!$("favsList").classList.contains("hidden")) renderFavs();
  };

  $("btnShare").onclick = async () => {
    const p = findCurrentPlace();
    if (!p) return;
    const url = `https://www.openstreetmap.org/?mlat=${p.lat.toFixed(5)}&mlon=${p.lon.toFixed(5)}#map=17/${p.lat.toFixed(5)}/${p.lon.toFixed(5)}`;
    try {
      await navigator.clipboard.writeText(`${p.name} — ${url}`);
      toast("🔗 Ссылка скопирована в буфер!");
    } catch (e) {
      toast("⚠️ Не удалось скопировать: " + url);
    }
  };

  const findCurrentPlace = () => {
    if (selectedPoiId) return visiblePlaces.find((p) => p.poid === selectedPoiId);
    if (selectedPlaceId) return visiblePlaces.find((p) => p.id === selectedPlaceId) || POG_PLACES.find((p) => p.id === selectedPlaceId);
    return null;
  };

  $("btnRoute").onclick = () => {
    const p = findCurrentPlace();
    openRoutePanel();
    if (p) {
      setRoutePoint("to", p.lat, p.lon, p.name);
      if (!routeFrom) {
        if (myPos) setRoutePoint("from", myPos[0], myPos[1], "Моё местоположение");
      }
    }
  };

  // =========================================================
  //  КАТЕГОРИИ (демо-места)
  // =========================================================
  let activeCat = "all";
  document.querySelectorAll(".chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      document.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      activeCat = chip.dataset.cat;
      resetPoi();
      visiblePlaces = POG_PLACES.filter((p) => activeCat === "all" || p.cat === activeCat);
      renderMarkers();
      renderPlacesList();
    });
  });

  const resetPoi = () => {
    poiPlaces = [];
    poiPanel.classList.add("hidden");
    $("btnPoiToggle").classList.remove("active");
    $("poiList").innerHTML = "";
  };

  // =========================================================
  //  РУБРИКИ «ЧТО РЯДОМ» (2ГИС-стиль) через Overpass API
  // =========================================================
  const RUBRICS = {
    food:     { label: "Еда",     icon: "🍔", query: '["amenity"~"restaurant|fast_food|cafe|bar"]' },
    coffee:   { label: "Кофе",    icon: "☕", query: '["amenity"="cafe"]' },
    pharmacy: { label: "Аптеки",  icon: "💊", query: '["amenity"="pharmacy"]' },
    atm:      { label: "Банкоматы", icon: "🏧", query: '["amenity"="atm"]' },
    fuel:     { label: "АЗС",     icon: "⛽", query: '["amenity"="fuel"]' },
    shop:     { label: "Магазины", icon: "🛍️", query: '["shop"]["shop"!="vacant"]' },
    park:     { label: "Парки",   icon: "🌳", query: '["leisure"="park"]' },
    metro:    { label: "Метро",   icon: "🚇", query: '["railway"="station"]["station"="subway"]' },
  };
  let poiPlaces = [];

  const overpass = async (query) => {
    const res = await fetch("https://overpass-api.de/api/interpreter", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "data=" + encodeURIComponent(query),
    });
    if (!res.ok) throw new Error("Overpass error " + res.status);
    return res.json();
  };

  const loadPoi = async (rubricKey, lat, lon) => {
    const r = RUBRICS[rubricKey];
    const radius = 2500;
    const query = `[out:json][timeout:25];(node${r.query}["name"](around:${radius},${lat},${lon});way${r.query}["name"](around:${radius},${lat},${lon}););out body ${40};`;
    $("poiStatus").innerHTML = "⏳ Ищем " + r.label.toLowerCase() + " рядом…";
    try {
      const data = await overpass(query);
      poiPlaces = data.elements
        .filter((e) => e.tags && e.tags.name)
        .map((e) => {
          const tags = e.tags;
          let clat, clon;
          if (e.type === "node") { clat = e.lat; clon = e.lon; }
          else if (e.center) { clat = e.center.lat; clon = e.center.lon; }
          if (clat == null) return null;
          const d = L.latLng(lat, lon).distanceTo(L.latLng(clat, clon));
          return {
            poid: `r${e.type}-${e.id}`,
            name: tags.name,
            cat: rubricKey,
            emoji: r.icon,
            lat: clat,
            lon: clon,
            rating: null,
            desc: tags["addr:street"]
              ? "Находится: " + (tags["addr:street"] || "") + (tags["addr:housenumber"] ? ", " + tags["addr:housenumber"] : "")
              : (tags.opening_hours ? "Часы работы: " + tags.opening_hours : "Данные OpenStreetMap"),
            distanceText: fmtDist(d),
          };
        })
        .filter(Boolean)
        .sort((a, b) => (a.distanceText > b.distanceText ? 1 : -1));

      if (!poiPlaces.length) {
        $("poiStatus").innerHTML = "Ничего не нашли в радиусе 2,5 км. Сосед всё разобрал.";
        return;
      }
      $("poiStatus").innerHTML = `Нашли <span class="poi-count">${poiPlaces.length}</span> ${r.label.toLowerCase()} рядом`;
      renderPoiList();
      visiblePlaces = poiPlaces;
      renderMarkers();
      map.fitBounds(L.latLngBounds(poiPlaces.map((p) => [p.lat, p.lon])).pad(0.2), { maxZoom: 16 });
    } catch (e) {
      $("poiStatus").innerHTML = "⚠️ Ошибка загрузки. Проверьте интернет.";
    }
  };

  const renderPoiList = () => {
    const listEl = $("poiList");
    listEl.innerHTML = "";
    poiPlaces.forEach((p) => {
      const el = document.createElement("div");
      el.className = "place-item";
      el.innerHTML = `
        <div class="pi-emoji">${p.emoji}</div>
        <div>
          <div class="pi-name">${p.name}</div>
          <div class="pi-cat">${RUBRICS[p.cat].label} · ${p.distanceText}</div>
        </div>
        <div class="pi-rate"></div>`;
      el.onclick = () => selectPlace(p, true);
      listEl.appendChild(el);
    });
  };

  let activeRubric = "food";
  document.querySelectorAll(".poi-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      document.querySelectorAll(".poi-chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      activeRubric = chip.dataset.rubric;
      loadPoi(activeRubric, (myPos ? myPos[0] : map.getCenter().lat), (myPos ? myPos[1] : map.getCenter().lng));
    });
  });

  $("btnPoiToggle").onclick = () => {
    const opening = poiPanel.classList.contains("hidden");
    poiPanel.classList.toggle("hidden", !opening);
    $("btnPoiToggle").classList.toggle("active", opening);
    if (opening) {
      loadPoi(activeRubric, (myPos ? myPos[0] : map.getCenter().lat), (myPos ? myPos[1] : map.getCenter().lng));
    }
  };

  // =========================================================
  //  ГЕОЛОКАЦИЯ + АДРЕС
  // =========================================================
  const accuracy = (pos) => {
    if (myPosCircle) myPosCircle.remove();
    myPosCircle = L.circle(pos, {
      radius: pos.accuracy || 300,
      color: "#22d3ee", opacity: 0.35, fillColor: "#22d3ee", fillOpacity: 0.08,
    }).addTo(map);
  };

  const myLocMarker = L.circleMarker(DEFAULT, {
    radius: 7, color: "#22d3ee", weight: 3, fillColor: "#fff", fillOpacity: 1,
  }).addTo(map).setOpacity(0);

  const setMyPos = (lat, lon, accuracyM, approx) => {
    myPos = [lat, lon];
    myLocMarker.setLatLng(myPos).setOpacity(1);
    accuracy({ lat, lng: lon, accuracy: accuracyM || (approx ? 50000 : 300) });
    map.flyTo(myPos, approx ? 13 : 16, { duration: 0.8 });
  };

  const ipGeolocate = async () => {
    const providers = [
      { url: "https://ipapi.co/json/", parse: (d) => ({ lat: parseFloat(d.latitude), lon: parseFloat(d.longitude), city: d.city }) },
      { url: "https://ipinfo.io/json", parse: (d) => { const [lat, lon] = (d.loc || "").split(","); return { lat: parseFloat(lat), lon: parseFloat(lon), city: d.city }; } },
    ];
    for (const p of providers) {
      try {
        toast("🌐 Геолокация по IP (примерно)…");
        const res = await fetch(p.url);
        if (!res.ok) throw new Error("status " + res.status);
        const d = await res.json();
        if (isNaN(d.lat) || isNaN(d.lon)) throw new Error("no coords");
        setMyPos(d.lat, d.lon, 50000, true);
        const addr = await reverseGeocode(d.lat, d.lon);
        $("locChipText").textContent = "🌐 Примерно: " + addr + (d.city ? " · " + d.city : "");
        $("locChip").classList.remove("hidden");
        toast("🌐 Приблизительное местоположение по IP. Для точного — разрешите геолокацию в браузере.");
        return;
      } catch (e) { /* следующий провайдер */ }
    }
    toast("⚠️ Не удалось определить местоположение. Проверьте интернет. Пока что можно просто кликать по карте для маршрутов.");
  };

  $("btnMyLoc").addEventListener("click", () => {
    if (!navigator.geolocation) {
      toast("⚠️ Геолокация недоступна. Открой сайт через http://localhost:5544 (не файлом!). Пробую по IP…");
      ipGeolocate();
      return;
    }
    toast("🛰️ Определяем местоположение…");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude, accuracy: acc } = pos.coords;
        setMyPos(latitude, longitude, acc, false);
        const addr = await reverseGeocode(latitude, longitude);
        $("locChipText").textContent = "📍 Вы: " + addr;
        $("locChip").classList.remove("hidden");
        toast("📍 Ты здесь: " + addr);
      },
      (err) => {
        if (err && err.code === 1) {
          toast("🔒 Браузер не дал доступ к геолокации. Разреши сайту доступ и попробуй снова. Пока — покажу по IP.");
        } else {
          toast("⚠️ Не получилось. Проверь, что сайт открыт через http://localhost:5544, а не файлом. Пробую по IP…");
        }
        ipGeolocate();
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  });
  $("btnLocChipClose").onclick = () => $("locChip").classList.add("hidden");

  // =========================================================
  //  МАРШРУТЫ (OSRM: самый быстрый + альтернативы + шаги)
  // =========================================================
  const OSRM_MODES = { driving: "driving", walking: "walking", cycling: "cycling" };
  let routeMode = "driving";
  let routeFrom = null;
  let routeTo = null;
  let pickFrom = false;
  let pickTo = false;
  let routePointsMarkers = {};
  let routePolylines = [];
  let selectedAlt = 0;

  document.querySelectorAll(".mode-btn").forEach((btn) => {
    if (btn.dataset.mode) {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".mode-btn[data-mode]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        routeMode = btn.dataset.mode;
        if (routeFrom && routeTo) buildRoute();
      });
    }
  });

  const openRoutePanel = () => {
    routePanel.classList.remove("hidden");
    $("btnRouteToggle").classList.add("active");
    poiPanel.classList.add("hidden");
    $("btnPoiToggle").classList.remove("active");
    placeCard.classList.add("hidden");
    document.querySelectorAll(".mode-btn[data-mode]").forEach((b) => b.classList.remove("active"));
    document.querySelector(`.mode-btn[data-mode="${routeMode}"]`).classList.add("active");
    if (!routeFrom && myPos) setRoutePoint("from", myPos[0], myPos[1], "Моё местоположение");
  };

  const setRoutePoint = (which, lat, lon, name) => {
    const pt = { lat, lon, name: name || `${lat.toFixed(5)}, ${lon.toFixed(5)}` };
    if (which === "from") { routeFrom = pt; $("routeFrom").value = pt.name; }
    else { routeTo = pt; $("routeTo").value = pt.name; }
    updateRouteMarkers();
    if (routeFrom && routeTo) buildRoute();
  };

  const updateRouteMarkers = () => {
    Object.values(routePointsMarkers).forEach((m) => m.remove());
    routePointsMarkers = {};
    const add = (pt, cls, label) => {
      if (!pt) return;
      const m = L.marker([pt.lat, pt.lon], {
        icon: L.divIcon({
          className: "",
          html: `<div class="rp-marker-${label}">${label}</div>`,
          iconSize: [26, 26], iconAnchor: [13, 13],
        }),
      }).addTo(map);
      routePointsMarkers[cls] = m;
    };
    add(routeFrom, "from", "a");
    add(routeTo, "to", "b");
  };

  const MANEUVER_ICONS = {
    depart: "🏁", arrive: "📍", "turn left": "⬅️", "turn right": "➡️",
    "turn sharp left": "↰", "turn sharp right": "↱", "slight left": "↖️", "slight right": "↗️",
    straight: "⬆️", "continue": "⬆️", roundabout: "🔃", "roundabout left": "🔃", "roundabout right": "🔃",
    merge: "🔀", "new name": "↔️", "end of road": "↗️", "fork": "🔀", onramp: "↗️", offramp: "↘️",
    uturn: "🔁", "rotary": "🔄",
  };
  const stepIcon = (man) => MANEUVER_ICONS[man.type] || "⬆️";

  const renderSteps = (route) => {
    const wrap = $("routeSteps");
    wrap.classList.remove("hidden");
    const steps = route.legs[0].steps || [];
    wrap.innerHTML = `<div class="steps-title">Повороты</div>` +
      steps.map((s) => {
        const name = s.name || s.ref || "";
        return `<div class="step-item">
          <span class="step-ico">${stepIcon(s.maneuver)}</span>
          <span class="step-name">${name || "двигайтесь дальше"}</span>
          <span class="step-dist">${fmtDist(s.distance)}</span>
        </div>`;
      }).join("");
  };

  const renderAlts = (routes) => {
    const wrap = $("routeAlts");
    wrap.classList.remove("hidden");
    const fastestIdx = routes.indexOf(routes.reduce((a, b) => (b.duration < a.duration ? b : a)));
    wrap.innerHTML = `<div class="alt-title">Альтернативные маршруты</div>` +
      routes.map((r, i) => {
        const isF = i === fastestIdx;
        const isA = i === selectedAlt;
        return `<button class="alt-item ${isF ? "fastest" : ""} ${isA ? "active-alt" : ""}" data-alt="${i}">
          <span>${isF ? '<span class="alt-badge">⚡</span>' : ""}${isA ? "✓ " : ""}${fmtTime(r.duration)} · ${fmtDist(r.distance)}</span>
          <span>${r.legs[0] ? r.legs[0].summary : ""}</span>
        </button>`;
      }).join("");
    wrap.querySelectorAll(".alt-item").forEach((el) => {
      el.addEventListener("click", () => {
        selectedAlt = parseInt(el.dataset.alt, 10);
        highlightAlt(routes);
        renderSteps(routes[selectedAlt]);
      });
    });
  };

  const highlightAlt = (routes) => {
    routePolylines.forEach((pl, i) => {
      pl.setStyle({
        color: i === selectedAlt ? "#22d3ee" : "#22d3ee",
        opacity: i === selectedAlt ? 0.95 : 0.25,
        weight: i === selectedAlt ? 6 : 3,
      });
      pl.bringToFront();
    });
    map.fitBounds(routePolylines[selectedAlt].getBounds(), { padding: [50, 50] });
  };

  // Провайдеры маршрутов (пробуем по очереди)
  const routeProviders = () => {
    const q = "?overview=full&steps=true&alternatives=3&geometries=geojson";
    const pair = `${routeFrom.lon},${routeFrom.lat};${routeTo.lon},${routeTo.lat}`;
    return [
      { name: "OSRM", url: `https://router.project-osrm.org/route/v1/${OSRM_MODES[routeMode]}/${pair}${q}` },
      { name: "OpenStreetMap.de", url: `https://routing.openstreetmap.de/routed-${OSRM_MODES[routeMode]}/route/v1/${OSRM_MODES[routeMode]}/${pair}${q}` },
    ];
  };

  const fetchRoute = async () => {
    let lastErr = null;
    for (const p of routeProviders()) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 10000);
        const res = await fetch(p.url, { signal: ctrl.signal });
        clearTimeout(timer);
        if (!res.ok) throw new Error(p.name + ": HTTP " + res.status);
        const data = await res.json();
        if (!data.routes || !data.routes.length) throw new Error(p.name + ": нет маршрута");
        return data;
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error("no providers");
  };

  const fallbackDirectRoute = async () => {
    const distM = L.latLng(routeFrom.lat, routeFrom.lon).distanceTo(L.latLng(routeTo.lat, routeTo.lon));
    const kmh = routeMode === "driving" ? 40 : routeMode === "walking" ? 5 : 15;
    const sec = distM / (kmh * 1000 / 3600);
    routePolylines = [L.polyline([[routeFrom.lat, routeFrom.lon], [routeTo.lat, routeTo.lon]], {
      color: "#22d3ee", weight: 5, opacity: 0.85, dashArray: "8 8", className: "route-line",
    }).addTo(map)];
    $("routeInfo").classList.remove("hidden");
    $("routeInfo").innerHTML = `
      <div class="ri-fast">📏 По прямой: ~${fmtDist(distM)} · ~${fmtTime(sec)}</div>
      <div class="ri-sub">Сервис маршрутов не ответил (нет сети?), примерный маршрут по прямой.</div>`;
    $("routeAlts").classList.add("hidden");
    $("routeSteps").classList.add("hidden");
    map.fitBounds(routePolylines[0].getBounds(), { padding: [50, 50] });
  };

  const buildRoute = async () => {
    if (!routeFrom || !routeTo) { toast("Укажите точки А и Б: вбейте адрес или кликните по карте."); return; }
    clearRoute();
    const btn = $("btnRouteBuild");
    btn.disabled = true;
    btn.textContent = "⏳ Ищем самый быстрый…";
    let data = null;
    try {
      data = await fetchRoute();
    } catch (e) {
      await fallbackDirectRoute();
    }
    if (data) {
      const fastestIdx = data.routes.indexOf(data.routes.reduce((a, b) => (b.duration < a.duration ? b : a)));
      selectedAlt = fastestIdx;
      routePolylines = data.routes.map((r) =>
        L.polyline(r.geometry.coordinates.map((c) => [c[1], c[0]]), {
          color: "#22d3ee", weight: 6, opacity: 0.95, className: "route-line",
        }).addTo(map)
      );

      const f = data.routes[fastestIdx];
      $("routeInfo").classList.remove("hidden");
      $("routeInfo").innerHTML = `
        <div class="ri-fast">⚡ Самый быстрый: ${fmtTime(f.duration)} · ${fmtDist(f.distance)}</div>
        <div class="ri-sub">${OSRM_MODES[routeMode] === "driving" ? "🚗 Авто" : OSRM_MODES[routeMode] === "walking" ? "🚶 Пешком" : "🚴 Вело"} · выбран кратчайший по времени</div>`;

      renderAlts(data.routes);
      renderSteps(f);
      highlightAlt(data.routes);
    }
    btn.disabled = false;
    btn.textContent = "⚡ Самый быстрый";
  };

  const clearRoute = () => {
    routePolylines.forEach((p) => p.remove());
    routePolylines = [];
    $("routeInfo").classList.add("hidden");
    $("routeAlts").classList.add("hidden");
    $("routeSteps").classList.add("hidden");
  };

  $("btnRouteBuild").onclick = buildRoute;
  $("btnRouteSwap").onclick = () => {
    const t = routeFrom; routeFrom = routeTo; routeTo = t;
    $("routeFrom").value = routeFrom ? routeFrom.name : "";
    $("routeTo").value = routeTo ? routeTo.name : "";
    updateRouteMarkers();
    if (routeFrom && routeTo) buildRoute();
  };
  $("btnRouteClose").onclick = () => {
    routePanel.classList.add("hidden");
    $("btnRouteToggle").classList.remove("active");
    clearRoute();
    Object.values(routePointsMarkers).forEach((m) => m.remove());
    routePointsMarkers = {};
  };
  $("btnRouteToggle").onclick = () => {
    if (routePanel.classList.contains("hidden")) openRoutePanel();
    else $("btnRouteClose").click();
  };
  $("btnFromMyLoc").onclick = () => {
    if (!myPos) { toast("Сначала определите своё местоположение — кнопка ◎ слева от зума."); return; }
    setRoutePoint("from", myPos[0], myPos[1], "Моё местоположение");
  };

  // ---------- Подсказки адресов в маршруте ----------
  const routeSugg = { from: { el: $("suggFrom") }, to: { el: $("suggTo") } };
  let suggTimer = null;

  const geocodeQuery = async (q, limit) => {
    const local = POG_PLACES
      .filter((p) => p.name.toLowerCase().includes(q.toLowerCase()))
      .map((p) => ({ name: p.name, sub: POG_CATEGORIES[p.cat].label + " · ⭐ " + p.rating, lat: p.lat, lon: p.lon, placeId: p.id }));
    let geo = [];
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=${limit || 6}&accept-language=ru&q=${encodeURIComponent(q)}`);
      const data = await res.json();
      geo = data.map((d) => ({
        name: d.display_name.split(",")[0] || d.display_name,
        sub: d.display_name.replace(/^[^,]+,\s*/, ""),
        lat: parseFloat(d.lat),
        lon: parseFloat(d.lon),
        placeId: null,
      }));
    } catch (e) { /* оффлайн — только локальные */ }
    return local.concat(geo);
  };

  const showRouteSuggest = (which, items) => {
    const box = routeSugg[which].el;
    box.innerHTML = "";
    if (!items.length) {
      box.classList.add("hidden");
      return;
    }
    items.forEach((it) => {
      const el = document.createElement("div");
      el.className = "search-item";
      el.innerHTML = `<span>${it.placeId ? "⭐" : "🏠"}</span>
        <div><span class="si-name">${it.name}</span><span class="si-sub">${it.sub}</span></div>`;
      el.onclick = () => {
        const p = it.placeId ? POG_PLACES.find((x) => x.id === it.placeId) : null;
        setRoutePoint(which, it.lat, it.lon, p ? p.name : it.name);
        box.classList.add("hidden");
        if (which === "from") $("routeFrom").blur();
        else $("routeTo").blur();
      };
      box.appendChild(el);
    });
    box.classList.remove("hidden");
  };

  $("routeFrom").addEventListener("input", () => {
    clearTimeout(suggTimer);
    const q = $("routeFrom").value.trim();
    if (!q) { routeSugg.from.el.classList.add("hidden"); return; }
    suggTimer = setTimeout(async () => showRouteSuggest("from", await geocodeQuery(q)), 300);
  });
  $("routeTo").addEventListener("input", () => {
    clearTimeout(suggTimer);
    const q = $("routeTo").value.trim();
    if (!q) { routeSugg.to.el.classList.add("hidden"); return; }
    suggTimer = setTimeout(async () => showRouteSuggest("to", await geocodeQuery(q)), 300);
  });

  $("btnPickA").addEventListener("click", () => {
    pickFrom = !pickFrom; pickTo = false;
    $("btnPickA").classList.toggle("active", pickFrom);
    $("btnPickB").classList.remove("active");
    toast(pickFrom ? "👆 Кликни по карте — поставится точка А" : "Клик по карте выключен");
  });
  $("btnPickB").addEventListener("click", () => {
    pickTo = !pickTo; pickFrom = false;
    $("btnPickB").classList.toggle("active", pickTo);
    $("btnPickA").classList.remove("active");
    toast(pickTo ? "👆 Кликни по карте — поставится точка Б" : "Клик по карте выключен");
  });

  $("routeFrom").addEventListener("keydown", (e) => {
    if (e.key === "Escape") routeSugg.from.el.classList.add("hidden");
    if (e.key === "Enter") {
      e.preventDefault();
      const first = routeSugg.from.el.querySelector(".search-item");
      if (first) first.click();
      else if ($("routeFrom").value.trim()) { toast("Введи адрес точнее (ул., дом) и выбери из списка"); }
    }
  });
  $("routeTo").addEventListener("keydown", (e) => {
    if (e.key === "Escape") routeSugg.to.el.classList.add("hidden");
    if (e.key === "Enter") {
      e.preventDefault();
      const first = routeSugg.to.el.querySelector(".search-item");
      if (first) first.click();
      else if ($("routeTo").value.trim()) { toast("Введи адрес точнее (ул., дом) и выбери из списка"); }
    }
  });

  // =========================================================
  //  ЛИНЕЙКА
  // =========================================================
  let rulerOn = false;
  let rulerPoints = [];
  let rulerLine = null;
  const rulerBtn = $("btnRulerToggle");
  const rulerBox = $("rulerBox");

  rulerBtn.addEventListener("click", () => {
    rulerOn = !rulerOn;
    rulerBtn.classList.toggle("active", rulerOn);
    rulerBox.classList.toggle("hidden", !rulerOn);
    if (!rulerOn) resetRuler();
  });

  map.on("click", (e) => {
    if (rulerOn) {
      rulerPoints.push([e.latlng.lat, e.latlng.lng]);
      L.circleMarker([e.latlng.lat, e.latlng.lng], {
        radius: 6, color: "#ff5c5c", weight: 2, fillColor: "#ff5c5c", fillOpacity: 0.8,
      }).addTo(map);
      if (rulerLine) rulerLine.remove();
      if (rulerPoints.length > 1) rulerLine = L.polyline(rulerPoints, { color: "#ff5c5c", weight: 3, dashArray: "6 6" }).addTo(map);
      updateRulerInfo();
      return;
    }
    if (pickFrom || pickTo) {
      const which = pickFrom ? "from" : "to";
      pickFrom = false;
      pickTo = false;
      $("btnPickA").classList.remove("active");
      $("btnPickB").classList.remove("active");
      const name = "Точка на карте";
      setRoutePoint(which, e.latlng.lat, e.latlng.lng, name);
      toast("📍 Точка " + (which === "from" ? "А" : "Б") + " установлена");
      return;
    }
  });

  const updateRulerInfo = () => {
    if (rulerPoints.length < 2) { $("rulerInfo").textContent = "Кликните по карте, чтобы поставить точку (нужно 2+)"; return; }
    let total = 0;
    for (let i = 1; i < rulerPoints.length; i++) {
      total += L.latLng(rulerPoints[i - 1]).distanceTo(L.latLng(rulerPoints[i]));
    }
    $("rulerInfo").textContent = "📏 Длина: " + fmtDist(total);
  };
  const resetRuler = () => { rulerPoints = []; if (rulerLine) rulerLine.remove(); rulerLine = null; $("rulerInfo").textContent = "Кликните по карте, чтобы начать измерение"; };
  $("btnRulerClear").onclick = resetRuler;
  $("btnRulerDone").onclick = () => {
    rulerOn = false;
    rulerBtn.classList.remove("active");
    rulerBox.classList.add("hidden");
    if (rulerPoints.length >= 2) toast("📏 " + $("rulerInfo").textContent);
    resetRuler();
  };

  // =========================================================
  //  ПОИСК
  // =========================================================
  let searchTimer = null;
  let searchResultsCache = [];

  const searchLocal = (q) => {
    const s = q.toLowerCase();
    return POG_PLACES
      .filter((p) => p.name.toLowerCase().includes(s) || POG_CATEGORIES[p.cat].label.toLowerCase().includes(s))
      .map((p) => ({ name: p.name, sub: `${POG_CATEGORIES[p.cat].label} · ⭐ ${p.rating}`, lat: p.lat, lon: p.lon, placeId: p.id }));
  };

  const geocodeNominatim = async (q) => {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&accept-language=ru&q=${encodeURIComponent(q)}`);
    const data = await res.json();
    return data.map((d) => ({
      name: d.display_name.split(",")[0] || d.display_name,
      sub: d.display_name.replace(/^[^,]+,\s*/, ""),
      lat: parseFloat(d.lat),
      lon: parseFloat(d.lon),
      placeId: null,
    }));
  };

  const renderSearch = (items) => {
    searchResultsCache = items;
    searchResults.innerHTML = "";
    if (items.length === 0) {
      searchResults.innerHTML = '<div class="search-item" style="color:#8b95a7">Ничего не нашли. Проверьте, не упало ли в погреб.</div>';
      return;
    }
    items.forEach((it) => {
      const el = document.createElement("div");
      el.className = "search-item";
      el.innerHTML = `<span>${it.placeId ? "⭐" : "📍"}</span>
        <div><span class="si-name">${it.name}</span><span class="si-sub">${it.sub}</span></div>`;
      el.onclick = () => onSearchPick(it);
      searchResults.appendChild(el);
    });
  };

  const onSearchPick = (it) => {
    searchInput.value = it.name;
    searchResults.classList.add("hidden");
    if (it.placeId) {
      const p = POG_PLACES.find((x) => x.id === it.placeId);
      if (p) selectPlace(p, true);
    } else {
      if (centerPin) centerPin.remove();
      map.flyTo([it.lat, it.lon], 15, { duration: 0.7 });
      const mtmp = L.marker([it.lat, it.lon], {
        icon: L.divIcon({ className: "", html: '<div class="pg-search-marker"><span>📍</span></div>', iconSize: [30, 30], iconAnchor: [15, 30] }),
      }).addTo(map);
      setTimeout(() => mtmp.remove(), 6000);
    }
    toast(`📍 ${it.name}`);
  };

  const runSearch = async () => {
    const q = searchInput.value.trim();
    if (!q) return;
    renderSearch(searchLocal(q));
    try {
      const geo = await geocodeNominatim(q);
      if (!searchInput.value.trim()) return;
      renderSearch([...searchResultsCache, ...geo.filter((g) => !searchResultsCache.some((s) => s.lat === g.lat && s.lon === g.lon))]);
    } catch (e) { /* оффлайн — локальный поиск */ }
  };

  searchInput.addEventListener("input", () => {
    clearTimeout(searchTimer);
    const q = searchInput.value.trim();
    if (!q) { searchResults.classList.add("hidden"); return; }
    searchTimer = setTimeout(runSearch, 350);
  });
  searchInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); if (searchResultsCache.length) onSearchPick(searchResultsCache[0]); }
    if (e.key === "Escape") searchResults.classList.add("hidden");
  });
  $("btnSearch").addEventListener("click", runSearch);

  // =========================================================
  //  ПАНЕЛИ / ЗУМ
  // =========================================================
  $("btnLayers").onclick = () => {
    layersPanel.classList.toggle("hidden");
    helpPanel.classList.add("hidden");
  };
  $("btnHelp").onclick = () => {
    helpPanel.classList.toggle("hidden");
    layersPanel.classList.add("hidden");
  };
  $("btnHelpClose").onclick = () => helpPanel.classList.add("hidden");

  document.querySelectorAll(".layer-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".layer-item").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currentLayer = btn.dataset.layer;
      map.eachLayer((l) => { if (l instanceof L.TileLayer) map.removeLayer(l); });
      TILES[currentLayer].addTo(map);
      layersPanel.classList.add("hidden");
      toast("🗺️ Слой: " + btn.textContent.trim());
    });
  });

  // =========================================================
  //  АККАУНТ (рабочий логин через localStorage)
  // =========================================================
  const USER_KEY = "pogreb_user";
  const getUser = () => {
    try { return JSON.parse(localStorage.getItem(USER_KEY)); } catch (e) { return null; }
  };
  let user = getUser();

  const accPanel = $("accPanel");
  const setAccView = () => {
    const loggedIn = !!user;
    $("accLoggedOut").classList.toggle("hidden", loggedIn);
    $("accLoggedIn").classList.toggle("hidden", !loggedIn);
    $("btnUser").textContent = user ? user.avatar : "👤";
    $("btnUser").classList.toggle("active", !!user);
    $("btnUser").title = user ? user.name : "Войти";
    if (user) {
      $("accAvatarBig").textContent = user.avatar;
      $("accName").textContent = user.name;
      $("accStats").textContent = "⭐ В избранном: " + getFavs().length + " мест";
    }
  };

  const openAcc = () => {
    accPanel.classList.remove("hidden");
    menuPanel.classList.add("hidden");
    helpPanel.classList.add("hidden");
  };

  $("btnUser").onclick = () => {
    if (accPanel.classList.contains("hidden")) openAcc();
    else accPanel.classList.add("hidden");
  };

  let chosenAvatar = "🙂";
  document.querySelectorAll(".acc-a").forEach((b) => {
    b.addEventListener("click", () => {
      document.querySelectorAll(".acc-a").forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      chosenAvatar = b.textContent;
      $("accAvatarPick").textContent = chosenAvatar;
    });
  });

  $("btnAccLogin").onclick = () => {
    const name = $("accNameInput").value.trim();
    if (!name) { toast("Введи имя — аккаунт должен быть настоящим!"); return; }
    user = { name, avatar: chosenAvatar, created: Date.now() };
    try { localStorage.setItem(USER_KEY, JSON.stringify(user)); } catch (e) { /* сессия в памяти */ }
    setAccView();
    toast("👋 Привет, " + name + "! Аккаунт сохранён в этом браузере.");
  };

  $("btnAccLogout").onclick = () => {
    user = null;
    try { localStorage.removeItem(USER_KEY); } catch (e) { /* ок */ }
    setAccView();
    toast("Выход выполнен. Погреб без присмотра.");
  };

  $("btnAccClose").onclick = () => accPanel.classList.add("hidden");
  $("btnAccFavs").onclick = () => {
    accPanel.classList.add("hidden");
    const sb = $("sidebar");
    sb.classList.remove("closed");
    placesList.classList.add("hidden");
    favsList.classList.remove("hidden");
    document.querySelectorAll(".tab").forEach((t) => {
      t.classList.toggle("active", t.dataset.tab === "favs");
    });
    renderFavs();
  };
  $("btnAccLoc").onclick = () => { accPanel.classList.add("hidden"); $("btnMyLoc").click(); };

  setAccView();

  // =========================================================
  //  МЕНЮ (☰) — все страницы приложения
  // =========================================================
  const menuPanel = $("menuPanel");
  const closeAllPanels = () => {
    [layersPanel, helpPanel, accPanel, routePanel, poiPanel, menuPanel].forEach((p) => p.classList.add("hidden"));
    $("btnRouteToggle").classList.remove("active");
    $("btnPoiToggle").classList.remove("active");
  };

  $("btnMenu").onclick = () => {
    if (menuPanel.classList.contains("hidden")) {
      closeAllPanels();
      menuPanel.classList.remove("hidden");
      accPanel.classList.add("hidden");
    } else {
      menuPanel.classList.add("hidden");
    }
  };

  document.querySelectorAll(".menu-item").forEach((item) => {
    item.addEventListener("click", () => {
      const a = item.dataset.action;
      menuPanel.classList.add("hidden");
      if (a === "account") { accPanel.classList.remove("hidden"); return; }
      if (a === "places") {
        closeAllPanels();
        const sb = $("sidebar");
        sb.classList.remove("closed");
        document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === "places"));
        placesList.classList.remove("hidden");
        favsList.classList.add("hidden");
        return;
      }
      if (a === "favs") { $("btnAccFavs").click(); return; }
      if (a === "route") { openRoutePanel(); return; }
      if (a === "poi") { $("btnPoiToggle").click(); return; }
      if (a === "ruler") { closeAllPanels(); $("btnRulerToggle").click(); return; }
      if (a === "layers") { layersPanel.classList.remove("hidden"); return; }
      if (a === "share") {
        const c = map.getCenter();
        const url = `https://www.openstreetmap.org/?mlat=${c.lat.toFixed(5)}&mlon=${c.lng.toFixed(5)}#map=${map.getZoom()}/${c.lat.toFixed(5)}/${c.lng.toFixed(5)}`;
        navigator.clipboard.writeText("ПОГРЕБКОФФ Карты: " + url).then(
          () => toast("🔗 Ссылка на карту скопирована!"),
          () => { location.href = url; }
        );
        return;
      }
      if (a === "help") { helpPanel.classList.remove("hidden"); return; }
    });
  });

  $("btnCloseSidebar").onclick = () => $("sidebar").classList.add("closed");
  $("btnZoomIn").onclick = () => map.zoomIn();
  $("btnZoomOut").onclick = () => map.zoomOut();

  document.addEventListener("click", (e) => {
    if (!e.target.closest("#layersPanel") && !e.target.closest("#btnLayers")) layersPanel.classList.add("hidden");
    if (!e.target.closest("#search") && !e.target.closest("#searchResults")) searchResults.classList.add("hidden");
    if (!e.target.closest("#routePanel") && !e.target.closest("#btnRouteToggle") && !e.target.closest("#btnRoute") && !e.target.closest(".rp-pick")) {
      pickFrom = false;
      pickTo = false;
      $("btnPickA").classList.remove("active");
      $("btnPickB").classList.remove("active");
    }
    if (!e.target.closest("#menuPanel") && !e.target.closest("#btnMenu")) menuPanel.classList.add("hidden");
    if (!e.target.closest("#accPanel") && !e.target.closest("#btnUser")) accPanel.classList.add("hidden");
  });

  // =========================================================
  //  СТАРТ
  // =========================================================
  renderMarkers();
  renderPlacesList();

  // Показываем все организации мира сразу
  try {
    const worldBounds = L.latLngBounds(visiblePlaces.map((p) => [p.lat, p.lon]));
    map.fitBounds(worldBounds, { padding: [30, 30], maxZoom: 4 });
  } catch (e) { /* не критично */ }

  // Приветствие: показываем при первом запуске и всегда при открытии файлом
  const welcome = $("welcomeModal");
  const proto = location.protocol;
  let seenWelcome = false;
  try { seenWelcome = localStorage.getItem("pogreb_welcome") === "1"; } catch (e) { /* ок */ }
  if (proto === "file:" || !seenWelcome) {
    welcome.classList.remove("hidden");
  }
  $("btnWelcomeOk").addEventListener("click", () => {
    welcome.classList.add("hidden");
    if (proto === "file:") {
      toast("Настоятельно рекомендую запустить start.bat — тогда геолокация и маршруты заработают на 100%.");
    } else {
      try { localStorage.setItem("pogreb_welcome", "1"); } catch (e) { /* ок */ }
    }
  });

  if (proto !== "http:" && proto !== "https:") {
    setTimeout(() => toast("⚠️ Сайт открыт файлом. Запусти start.bat → http://localhost:5544"), 1500);
  } else {
    setTimeout(() => toast("👋 Добро пожаловать в ПОГРЕБКОФФ Карты! Всё лучше, чем у Яндекса."), 400);
  }
})();