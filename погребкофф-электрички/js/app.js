// ПОГРЕБКОФФ Электрички — клиент
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const inFrom = $("inFrom");
  const inTo = $("inTo");
  const inDate = $("inDate");
  const suggFrom = $("suggFrom");
  const suggTo = $("suggTo");
  const statusLine = $("statusLine");
  const rideList = $("rideList");
  const resultsMeta = $("resultsMeta");
  const btnGo = $("btnGo");
  const btnSwap = $("btnSwap");

  let curSuggestField = null;
  let suggestList = [];
  let suggestIndex = -1;
  let debounceTimer = null;

  // Выбранные станции (полные объекты подсказок)
  let pickedFrom = null;
  let pickedTo = null;

  // Дата по умолчанию — сегодня
  (function initDate() {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    inDate.value = d.toISOString().slice(0, 10);
  })();

  function fmtHM(iso) {
    const m = /T(\d{2}):(\d{2})/.exec(iso || "");
    return m ? m[1] + ":" + m[2] : "—";
  }

  function fmtDur(min) {
    if (!min && min !== 0) return "—";
    const h = Math.floor(min / 60);
    const m = min % 60;
    if (h === 0) return m + " мин";
    if (m === 0) return h + " ч";
    return h + " ч " + m + " мин";
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
    );
  }

  function setStatus(html, cls) {
    statusLine.innerHTML = '<span class="' + cls + '">' + html + "</span>";
  }
  function clearStatus() {
    statusLine.innerHTML = "";
  }

  // ---------- Подсказки станций ----------
  async function fetchSuggest(q) {
    try {
      const r = await fetch("/api/suggest?q=" + encodeURIComponent(q));
      const data = await r.json();
      return data.suggest || [];
    } catch (e) {
      return [];
    }
  }

  function openSuggest(field, list) {
    const box = field === "from" ? suggFrom : suggTo;
    suggestList = list;
    renderSuggest(box);
    box.classList.remove("hidden");
    curSuggestField = field;
  }

  function closeSuggest() {
    suggFrom.classList.add("hidden");
    suggTo.classList.add("hidden");
    curSuggestField = null;
    suggestList = [];
    suggestIndex = -1;
  }

  function renderSuggest(box) {
    if (!suggestList.length) {
      box.classList.add("hidden");
      return;
    }
    box.innerHTML = suggestList
      .map(
        (s, i) =>
          '<div class="suggest-item' +
          (i === suggestIndex ? " active" : "") +
          '" data-i="' +
          i +
          '"><span class="suggest-title">' +
          esc(s.title) +
          "</span>" +
          (s.code || s.demo ? '<span class="suggest-mark">' + (s.demo ? "демо" : "реальное") + "</span>" : "") +
          '<span class="suggest-region">' +
          esc(s.region || "") +
          "</span></div>"
      )
      .join("");
    box.onmousedown = (e) => {
      const item = e.target.closest(".suggest-item");
      if (item) {
        e.preventDefault();
        const s = suggestList[+item.dataset.i];
        pickSuggestion(s);
      }
    };
  }

  function pickSuggestion(s) {
    if (curSuggestField === "from") {
      inFrom.value = s.title;
      pickedFrom = s;
    } else {
      inTo.value = s.title;
      pickedTo = s;
    }
    closeSuggest();
  }

  function scheduleSuggest(field, q) {
    clearTimeout(debounceTimer);
    if (q.length < 2) {
      const box = field === "from" ? suggFrom : suggTo;
      box.classList.add("hidden");
      return;
    }
    debounceTimer = setTimeout(async () => {
      const list = await fetchSuggest(q);
      const target = field === "from" ? inFrom : inTo;
      if (document.activeElement !== target) return;
      openSuggest(field, list);
    }, 180);
  }

  inFrom.addEventListener("input", () => {
    pickedFrom = null;
    if (suggsOpen("from")) closeSuggestElse("from");
    scheduleSuggest("from", inFrom.value.trim());
  });
  inTo.addEventListener("input", () => {
    pickedTo = null;
    if (suggsOpen("to")) closeSuggestElse("to");
    scheduleSuggest("to", inTo.value.trim());
  });

  function suggsOpen(field) {
    return curSuggestField === (field === "from" ? "from" : "to");
  }
  function closeSuggestElse(field) {
    const box = field === "from" ? suggFrom : suggTo;
    // закрываем только чужую панель, но для простоты закрываем обе
    suggFrom.classList.add("hidden");
    suggTo.classList.add("hidden");
    curSuggestField = null;
  }

  document.addEventListener("keydown", (e) => {
    if (!curSuggestField) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      suggestIndex = (suggestIndex + 1) % suggestList.length;
      renderSuggest(curSuggestField === "from" ? suggFrom : suggTo);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      suggestIndex = (suggestIndex - 1 + suggestList.length) % suggestList.length;
      renderSuggest(curSuggestField === "from" ? suggFrom : suggTo);
    } else if (e.key === "Enter") {
      if (suggestIndex >= 0 && suggestList[suggestIndex]) {
        e.preventDefault();
        pickSuggestion(suggestList[suggestIndex]);
      }
    } else if (e.key === "Escape") {
      closeSuggest();
    }
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".field")) closeSuggest();
  });

  // ---------- Поиск ----------
  btnSwap.addEventListener("click", () => {
    const a = inFrom.value;
    const b = inTo.value;
    inFrom.value = b;
    inTo.value = a;
    const pf = pickedFrom;
    pickedFrom = pickedTo;
    pickedTo = pf;
  });

  btnGo.addEventListener("click", doSearch);
  inDate.addEventListener("keydown", (e) => {
    if (e.key === "Enter") doSearch();
  });

  async function doSearch() {
    closeSuggest();
    const from = inFrom.value.trim();
    const to = inTo.value.trim();
    const date = inDate.value;
    if (!from || !to) {
      setStatus("Заполни обе станции 🙂", "err");
      return;
    }
    if (from.toLowerCase() === to.toLowerCase()) {
      setStatus("Откуда и Куда не могут совпадать 🙃", "err");
      return;
    }
    btnGo.disabled = true;
    btnGo.textContent = "Ищем…";
    setStatus("Ищем электрички… ⚡", "ok");
    rideList.innerHTML = '<div class="ride-empty">Ищем расписание…</div>';

    let data;
    try {
      const r = await fetch("/api/search?from=" + encodeURIComponent(from) + "&to=" + encodeURIComponent(to) + "&date=" + encodeURIComponent(date));
      data = await r.json();
      if (!r.ok && data.error) throw new Error(data.error);
    } catch (e) {
      btnGo.disabled = false;
      btnGo.textContent = "Найти электрички ➜";
      setStatus("Не получилось: " + esc(e.message), "err");
      rideList.innerHTML = "";
      return;
    }

    btnGo.disabled = false;
    btnGo.textContent = "Найти электрички ➜";
    renderResults(data);
  }

  function renderResults(data) {
    const rides = (data.rides || []).map((r) => ({ ...r, departure: r.departure, arrival: r.arrival }));

    let metaHtml = "";
    if (data.demo) {
      metaHtml += '<span class="mode-badge">ДЕМО-РАСПИСАНИЕ</span>';
    }
    if (data.fallbackError) {
      metaHtml += '<span class="mode-badge" style="background:#b45309">РЕЗЕРВ</span>';
    }
    metaHtml +=
      '<span class="metabox">' +
      (data.stations && data.stations.fromTitle ? esc(data.stations.fromTitle) : esc(inFrom.value.trim())) +
      " ➜ " +
      (data.stations && data.stations.toTitle ? esc(data.stations.toTitle) : esc(inTo.value.trim())) +
      "</span>";
    const n = rides.length;
    metaHtml += '<span class="metabox">' + n + " " + plural(n, "электричка", "электрички", "электричек") + "</span>";
    if (data.demo) {
      metaHtml += '<span class="metabox kbd">в реальном режиме расписания настоящие — положи ключ API</span>';
    }
    resultsMeta.innerHTML = metaHtml;
    resultsMeta.classList.remove("hidden");

    if (!rides.length) {
      rideList.innerHTML =
        '<div class="ride-empty">На эту дату электричек не нашлось.<br/>Попробуй другую дату или другие станции 🙂</div>';
      return;
    }

    rideList.innerHTML = rides
      .map((r) => {
        const price = r.price
          ? '<div class="ride-price"><div class="ride-price-val">' +
            fmtPrice(r.price) +
            "</div><div class='ride-price-cur'>" +
            esc(r.currency === "RUR" ? "₽" : r.currency) +
            (r.priceClass ? " · " + esc(r.priceClass) : "") +
            "</div></div>"
          : '<div class="ride-price"><div class="ride-price-val" style="font-size:13px">цена н/д</div></div>';

        const exp = r.express ? '<span class="chip orange">⚡ экспресс</span>' : "";
        const plat = [];
        if (r.depPlatform && r.depPlatform !== "undefined") plat.push("отправление с платформы " + esc(r.depPlatform));
        if (r.arrPlatform && r.arrPlatform !== "undefined") plat.push("прибытие на платформу " + esc(r.arrPlatform));
        if (r.stops) plat.push("остановок: " + r.stops);
        const bottomCol =
          plat.join(" · ") +
          (r.comment ? " · " + esc(r.comment) : "");

        return (
          '<div class="ride">' +
          '<div class="ride-top">' +
          '<div class="ride-time">' +
          '<span class="ride-dep">' + fmtHM(r.departure) + "</span>" +
          '<span class="ride-line"></span>' +
          '<span class="ride-arr">' + fmtHM(r.arrival) + "</span>" +
          "</div>" +
          '<div class="ride-dur">' + fmtDur(r.durationMin) + "</div>" +
          '<div class="ride-train">' +
          '<div class="ride-num">' + (r.express ? '<span class="exp">⚡</span> ' : "") + esc("№" + r.number) + "</div>" +
          '<div class="ride-title">' + esc(r.from || "") + " → " + esc(r.to || "") + "</div>" +
          "</div>" +
          price +
          "</div>" +
          '<div class="ride-bottom">' + exp + (bottomCol ? '<span>' + bottomCol + "</span>" : "") + "</div>" +
          "</div>"
        );
      })
      .join("");

    if (data.demo) {
      setStatus("Это демо-расписание. Настоящее появится, если добавить ключ Яндекс.Расписаний.", "warn");
    } else {
      clearStatus();
    }
  }

  function fmtPrice(p) {
    if (Number.isInteger(p)) return p.toLocaleString("ru-RU");
    return p.toLocaleString("ru-RU", { minimumFractionDigits: 2 });
  }

  function plural(n, one, few, many) {
    const m10 = n % 10;
    const m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
  }

  // ---------- Справка ----------
  const btnInfo = $("btnInfo");
  const helpPanel = $("helpPanel");
  const helpBackdrop = $("helpBackdrop");
  const btnHelpClose = $("btnHelpClose");

  function openHelp() {
    helpPanel.classList.remove("hidden");
    helpBackdrop.classList.remove("hidden");
  }
  function closeHelp() {
    helpPanel.classList.add("hidden");
    helpBackdrop.classList.add("hidden");
  }
  btnInfo.addEventListener("click", openHelp);
  btnHelpClose.addEventListener("click", closeHelp);
  helpBackdrop.addEventListener("click", closeHelp);
})();