// ПОГРЕБКОФФ Электрички — сервер
// Отдаёт статику, ищет станции и расписания через открытое API Яндекс.Расписания.
// Ключ: https://yandex.ru/dev/raspisanie/ — положи его в config.json (см. config.example.json).
// Без ключа работает в демо-режиме с выдуманными электричками.
const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const root = __dirname;
const port = process.env.PORT || 5566;

let config = {};
try {
  config = JSON.parse(fs.readFileSync(path.join(root, "config.json"), "utf8"));
} catch (e) {}
const API_KEY = process.env.YANDEX_RASP_KEY || config.yandexRaspKey || "";
const LIVE = !!API_KEY && API_KEY !== "ЗДЕСЬ_ВСТАВЬ_ТОКЕН";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

// ---------- База популярных станций (демо + подсказки без ключа) ----------
const STATIONS = [
  { t: "Москва (Казанский вокзал)", r: "Москва" },
  { t: "Москва (Ярославский вокзал)", r: "Москва" },
  { t: "Москва (Ленинградский вокзал)", r: "Москва" },
  { t: "Москва (Курский вокзал)", r: "Москва" },
  { t: "Москва (Павелецкий вокзал)", r: "Москва" },
  { t: "Москва (Киевский вокзал)", r: "Москва" },
  { t: "Москва (Белорусский вокзал)", r: "Москва" },
  { t: "Москва (Рижский вокзал)", r: "Москва" },
  { t: "Москва (Савеловский вокзал)", r: "Москва" },
  { t: "Москва (Восточный вокзал)", r: "Москва" },
  { t: "Санкт-Петербург (Московский вокзал)", r: "Санкт-Петербург" },
  { t: "Санкт-Петербург (Финляндский вокзал)", r: "Санкт-Петербург" },
  { t: "Санкт-Петербург (Балтийский вокзал)", r: "Санкт-Петербург" },
  { t: "Санкт-Петербург (Витебский вокзал)", r: "Санкт-Петербург" },
  { t: "Нижний Новгород (Московский вокзал)", r: "Нижний Новгород" },
  { t: "Екатеринбург (вокзал)", r: "Екатеринбург" },
  { t: "Новосибирск-Главный", r: "Новосибирск" },
  { t: "Челябинск-Главный", r: "Челябинск" },
  { t: "Казань-Пассажирская", r: "Казань" },
  { t: "Самара (вокзал)", r: "Самара" },
  { t: "Ростов-Главный", r: "Ростов-на-Дону" },
  { t: "Уфа (вокзал)", r: "Уфа" },
  { t: "Краснодар-1", r: "Краснодар" },
  { t: "Сочи (вокзал)", r: "Сочи" },
  { t: "Адлер (вокзал)", r: "Сочи" },
  { t: "Волгоград-1", r: "Волгоград" },
  { t: "Воронеж-1", r: "Воронеж" },
  { t: "Пермь-2", r: "Пермь" },
  { t: "Саратов-1", r: "Саратов" },
  { t: "Тула-1 (Курский вокзал)", r: "Тула" },
  { t: "Тула-2", r: "Тула" },
  { t: "Серпухов", r: "Московская область" },
  { t: "Подольск", r: "Московская область" },
  { t: "Щёлково", r: "Московская область" },
  { t: "Мытищи", r: "Московская область" },
  { t: "Пушкино", r: "Московская область" },
  { t: "Софрино", r: "Московская область" },
  { t: "Сергиев Посад", r: "Московская область" },
  { t: "Александров", r: "Владимирская область" },
  { t: "Одинцово", r: "Московская область" },
  { t: "Голицыно", r: "Московская область" },
  { t: "Кубинка-1", r: "Московская область" },
  { t: "Можайск", r: "Московская область" },
  { t: "Бородино", r: "Московская область" },
  { t: "Домодедово", r: "Московская область" },
  { t: "Столбовая", r: "Московская область" },
  { t: "Чехов", r: "Московская область" },
  { t: "Раменское", r: "Московская область" },
  { t: "Орехово-Зуево", r: "Московская область" },
  { t: "Куровская", r: "Московская область" },
  { t: "Подосинки", r: "Московская область" },
  { t: "Люберцы-1", r: "Московская область" },
  { t: "Казанский", r: "Москва" },
  { t: "Тверь (вокзал)", r: "Тверская область" },
  { t: "Клин", r: "Московская область" },
  { t: "Завод имени Моссовета", r: "Москва" },
  { t: "Коломна", r: "Московская область" },
  { t: "Рязань-1", r: "Рязанская область" },
  { t: "Рязань-2", r: "Рязанская область" },
  { t: "Тамбов-1", r: "Тамбовская область" },
  { t: "Калуга-1", r: "Калужская область" },
  { t: "Калуга-2", r: "Калужская область" },
  { t: "Обнинское", r: "Калужская область" },
  { t: "Владимир (вокзал)", r: "Владимирская область" },
  { t: "Ковров-1", r: "Владимирская область" },
  { t: "Дзержинск (платформа)", r: "Нижегородская область" },
  { t: "Ярославль-Главный", r: "Ярославль" },
  { t: "Ростокino", r: "Ярославль" },
  { t: "Выборг (вокзал)", r: "Ленинградская область" },
  { t: "Гатчина-Балтийская", r: "Ленинградская область" },
  { t: "Луга-1", r: "Ленинградская область" },
  { t: "Псков-Пассажирский", r: "Псков" },
  { t: "Зеленоград-Крюково", r: "Москва" },
  { t: "Истра", r: "Московская область" },
  { t: "Новоиерусалимская", r: "Московская область" },
  { t: "Дедовск", r: "Московская область" },
  { t: "Нахабино", r: "Московская область" },
  { t: "Манихино-1", r: "Московская область" },
  { t: "Волоколамск", r: "Московская область" },
  { t: "Шаховская", r: "Московская область" },
  { t: "Руза (тупик)", r: "Московская область" },
  { t: "Катуар", r: "Московская область" },
  { t: "Лобня", r: "Московская область" },
  { t: "Сходня", r: "Московская область" },
  { t: "Химки", r: "Московская область" },
  { t: "Фирсановска", r: "Московская область" },
  { t: "Бескудниково", r: "Москва" },
  { t: "Марк", r: "Москва" },
  { t: "Лосиноостровская", r: "Москва" },
  { t: "Королёв", r: "Московская область" },
  { t: "Фрязино (пасс.)", r: "Московская область" },
  { t: "Ивантеевка", r: "Московская область" },
  { t: "Монино", r: "Московская область" },
  { t: "Загорянская", r: "Московская область" },
  { t: "Болшево", r: "Московская область" },
  { t: "Электрогорск", r: "Московская область" },
  { t: "Павловский Посад", r: "Московская область" },
  { t: "Егорьевск-2", r: "Московская область" },
  { t: "Воскресенск", r: "Московская область" },
  { t: "Востряково", r: "Московская область" },
  { t: "Тупик Победы", r: "Московская область" },
];

function norm(s) {
  return (s || "").toString().toLowerCase().replace(/ё/g, "е").trim();
}
function demoSuggest(q) {
  const nq = norm(q);
  if (!nq) return [];
  return STATIONS.filter((s) => norm(s.t).includes(nq) || norm(s.r).includes(nq)).slice(0, 8).map((s) => ({
    title: s.t,
    region: s.r,
    type: "станция",
    code: "",
    demo: true,
  }));
}

// ---------- Запросы к Яндекс.Расписанию ----------
function yandexGet(apiPath, query) {
  return new Promise((resolve, reject) => {
    const qs = new URLSearchParams({ apikey: API_KEY, ...query });
    const req = https.get("https://api.rasp.yandex.net" + apiPath + "?" + qs.toString(), (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => {
        try {
          resolve(JSON.parse(body));
        } catch (e) {
          reject(new Error("Кривой ответ от Яндекса"));
        }
      });
    });
    req.on("error", reject);
    req.setTimeout(12000, () => req.destroy(new Error("Таймаут Яндекса")));
  });
}

async function resolveCode(name) {
  const n = name.trim();
  if (/^s\d+$/.test(n)) return n;
  const data = await yandexGet("/v3.0/suggest_station/", { query: n, lang: "ru_RU" });
  const st = (data.stations || []).find((s) => s.transport_type === "train") || (data.stations || [])[0];
  if (!st) throw new Error("Станция не найдена: " + n);
  return st.code;
}

async function liveSearch(from, to, date) {
  const fromCode = await resolveCode(from);
  const toCode = await resolveCode(to);
  const data = await yandexGet("/v3.0/search/", {
    from: fromCode,
    to: toCode,
    date,
    transport_types: "suburban",
  });
  if (data.error) throw new Error(data.error.text || "Ошибка Яндекса");
  const segments = data.segments || [];
  return {
    demo: false,
    live: true,
    caught: true,
    date,
    stations: {
      fromTitle: data.search && data.search.from ? data.search.from.title : from,
      toTitle: data.search && data.search.to ? data.search.to.title : to,
    },
    rides: segments.map((sg) => ({
      number: sg.thread ? sg.thread.number : "—",
      title: sg.thread ? sg.thread.title : "",
      express: !!(sg.thread && sg.thread.express),
      departure: sg.departure,
      arrival: sg.arrival,
      durationMin: Math.round((sg.duration || 0) / 60),
      depPlatform: sg.departure_platform || undefined,
      arrPlatform: sg.arrival_platform || undefined,
      stops: sg.stops || 0,
      price: sg.prices && sg.prices[0] ? sg.prices[0].price.whole + sg.prices[0].price.cents / 100 : null,
      currency: sg.prices && sg.prices[0] ? sg.prices[0].currency : "RUR",
      from: sg.from ? sg.from.title : from,
      to: sg.to ? sg.to.title : to,
    })),
  };
}

// ---------- Демо-режим ----------
function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function pad(n) {
  return (n < 10 ? "0" : "") + n;
}
function minToTime(min) {
  return pad(Math.floor(min / 60) + "").slice(-2) + ":" + pad(min % 60);
}
function isoAt(date, min) {
  return date + "T" + minToTime(min) + ":00+03:00";
}

function demoSearch(from, to, date) {
  const seed = hashStr(norm(from) + "|" + norm(to) + "|" + date);
  const rnd = mulberry32(seed);
  const count = 10 + Math.floor(rnd() * 9);
  const rides = [];
  const base = Math.abs(hashStr(norm(from) + norm(to))) % 5000 + 6000;
  for (let i = 0; i < count; i++) {
    const departMin = 5 * 60 + Math.floor(rnd() * (19 * 60));
    const durationMin = 25 + Math.floor(rnd() * 210);
    const express = rnd() < 0.35;
    const number = String(base + Math.floor(rnd() * 40)) + (express ? "Л" : "");
    const price = express ? 200 + Math.floor(rnd() * 350) : 80 + Math.floor(rnd() * 180);
    rides.push({
      number,
      title: norm(from) + " — " + norm(to) + (express ? " (экспресс)" : ""),
      express,
      departure: isoAt(date, departMin),
      arrival: isoAt(date, departMin + durationMin),
      durationMin,
      depPlatform: 1 + Math.floor(rnd() * 12),
      arrPlatform: 1 + Math.floor(rnd() * 8),
      stops: Math.max(0, Math.round(durationMin / 11) - (express ? 4 : 0)),
      price,
      currency: "RUR",
      from,
      to,
    });
  }
  rides.sort((a, b) => a.departure.localeCompare(b.departure));
  return {
    demo: true,
    live: false,
    caught: false,
    date,
    stations: { fromTitle: from, toTitle: to },
    rides,
  };
}

// ---------- HTTP ----------
function sendJson(res, code, obj) {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
}

async function handleSuggest(query, res) {
  const q = (query.get("q") || "").slice(0, 80);
  try {
    if (!LIVE) return sendJson(res, 200, { suggest: demoSuggest(q), demo: true });
    const data = await yandexGet("/v3.0/suggest_station/", { query: q, lang: "ru_RU" });
    const suggest = (data.stations || []).map((s) => ({
      title: s.title,
      region: s.region ? s.region.title : "",
      type: s.type || s.station_type_name || "станция",
      code: s.code,
      demo: false,
    })).slice(0, 8);
    sendJson(res, 200, { suggest, demo: false });
  } catch (e) {
    sendJson(res, 200, { suggest: demoSuggest(q), demo: true });
  }
}

async function handleSearch(query, res) {
  const from = (query.get("from") || "").slice(0, 120);
  const to = (query.get("to") || "").slice(0, 120);
  const date = (query.get("date") || new Date().toISOString().slice(0, 10)).slice(0, 10);
  if (!from || !to || norm(from) === norm(to)) {
    return sendJson(res, 400, { error: "Укажи «Откуда» и «Куда», они должны отличаться." });
  }
  try {
    if (!LIVE) return sendJson(res, 200, demoSearch(from, to, date));
    sendJson(res, 200, await liveSearch(from, to, date));
  } catch (e) {
    sendJson(res, 200, { ...demoSearch(from, to, date), demo: true, live: true, fallbackError: e.message });
  }
}

http
  .createServer((req, res) => {
    const u = new URL(req.url, "http://localhost");
    let p;
    try {
      p = decodeURIComponent(u.pathname);
    } catch (e) {
      p = u.pathname;
    }

    if (p === "/api/suggest" || p === "/api/suggest/") return handleSuggest(u.searchParams, res);
    if (p === "/api/search" || p === "/api/search/") return handleSearch(u.searchParams, res);

    if (p === "/") p = "/index.html";
    const file = path.normalize(path.join(root, p));
    if (!file.startsWith(root)) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }
    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("404 — электрички тут не курсируют");
        return;
      }
      const ext = path.extname(file).toLowerCase();
      res.writeHead(200, { "Content-Type": TYPES[ext] || "application/octet-stream" });
      res.end(data);
    });
  })
  .listen(port, () => {
    console.log("ПОГРЕБКОФФ Электрички: http://localhost:" + port);
    console.log("Режим: " + (LIVE ? "живые данные Яндекс.Расписания" : "ДЕМО (без ключа API)"));
    console.log("Жми Ctrl+C, чтобы остановить.");
  });