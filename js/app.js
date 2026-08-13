'use strict';

const $ = (s, c) => (c || document).querySelector(s);
const $$ = (s, c) => Array.from((c || document).querySelectorAll(s));

const STORE_KEY = 'mfa_shield_profiles_v1';
const MOSCOW = { lat: 55.7558, lng: 37.6173 };

const QUESTIONS = [
  'Любимый цвет?',
  'Кличка первого питомца?',
  'Город рождения?',
  'Имя лучшего друга из детства?',
  'Название первой школы?',
  'Любимое блюдо?'
];
const EMOJIS = ['🐶', '🐱', '🐭', '🐹', '🐰', '🦊', '🐻', '🐼', '🐨'];
const IMG_COLORS = ['#00e5ff', '#ff2d95', '#39ff14', '#ffb300'];
const DAY_LABELS = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const TIMEZONES = [
  'Europe/Moscow', 'Europe/Kyiv', 'Europe/London', 'Europe/Berlin',
  'Europe/Paris', 'Europe/Helsinki', 'Europe/Istanbul',
  'Asia/Yekaterinburg', 'Asia/Almaty', 'Asia/Tashkent', 'Asia/Baku',
  'Asia/Dubai', 'Asia/Kolkata', 'Asia/Shanghai', 'Asia/Tokyo',
  'Australia/Sydney', 'America/New_York', 'America/Los_Angeles',
  'America/Sao_Paulo', 'UTC'
];

const CATS = {
  'Идентификация': '#00e5ff',
  'Знание': '#7c4dff',
  'Капча': '#ffb300',
  'Секрет': '#39ff14',
  'Среда': '#ff2d95',
  'Расписание': '#ff7043'
};

const FACTORS = [
  { id: 'login', title: 'Логин (идентификатор)', cat: 'Идентификация', icon: '🆔', short: 'Идентификатор пользователя — ключ к профилю в localStorage.' },
  { id: 'password', title: 'Пароль', cat: 'Знание', icon: '🔑', short: 'Хешируется через Web Crypto (SHA-256) с индивидуальной солью.' },
  { id: 'pin', title: 'PIN-код', cat: 'Знание', icon: '#️⃣', short: '4–6 цифр, хеш сравнивается с эталоном.' },
  { id: 'secretQuestion', title: 'Секретный вопрос', cat: 'Знание', icon: '❓', short: 'Выбор вопроса из списка + ответ (хранится только хеш).' },
  { id: 'mathCaptcha', title: 'Капча · математика', cat: 'Капча', icon: '➕', short: 'Генерируется случайный пример "a + b", нужно решить.' },
  { id: 'textCaptcha', title: 'Капча · текст', cat: 'Капча', icon: '🔤', short: 'Искажённый текст на canvas — прочитать и ввести.' },
  { id: 'imageCaptcha', title: 'Капча · изображение', cat: 'Капча', icon: '🖼️', short: 'Выбор того же изображения из 4, что и при регистрации.' },
  { id: 'timezone', title: 'Часовой пояс + время', cat: 'Среда', icon: '🌐', short: 'Ввод текущего времени в вашем поясе (допуск ±2 минуты).' },
  { id: 'slider', title: 'Ползунок-позиция', cat: 'Секрет', icon: '🎚️', short: 'Восстановить сохранённую позицию (допуск ±3).' },
  { id: 'emoji', title: 'Секретное слово · эмодзи', cat: 'Секрет', icon: '🐾', short: 'Выбор того же эмодзи из 9.' },
  { id: 'geo', title: 'Геолокация', cat: 'Среда', icon: '📍', short: 'Расстояние от точки регистрации не более 2 км.' },
  { id: 'fingerprint', title: 'Fingerprint устройства', cat: 'Среда', icon: '🛡️', short: 'Уникальный идентификатор браузера через FingerprintJS.' },
  { id: 'resolution', title: 'Разрешение экрана', cat: 'Среда', icon: '🖥️', short: 'Автоматическая проверка экрана устройства.' },
  { id: 'language', title: 'Язык браузера', cat: 'Среда', icon: '🌍', short: 'Автоматическая проверка navigator.language.' },
  { id: 'days', title: 'Разрешённые дни', cat: 'Расписание', icon: '📅', short: 'Вход только в выбранные дни недели.' },
  { id: 'timewindow', title: 'Временное окно', cat: 'Расписание', icon: '⏰', short: 'Вход только в заданный интервал часов.' },
  { id: 'secretCell', title: 'Секретный клик', cat: 'Секрет', icon: '🎯', short: 'Клик по той же ячейке сетки 3×3.' }
];
FACTORS.forEach((f, i) => { f.no = i + 1; });

const state = {
  mode: null,
  step: 0,
  draft: {},
  profile: null,
  geo: null,
  fp: null,
  tmp: null,
  currentMath: null,
  currentCaptchaText: ''
};

/* ---------------- helpers ---------------- */

const pad = n => String(n).padStart(2, '0');

function rndSalt() {
  let s = '1';
  while (s.length < 10) s += Math.floor(Math.random() * 16).toString(16);
  return s;
}

function simpleHash(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
  return 'fp_' + h.toString(16);
}

async function sha256(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function hashSecret(secret, salt) {
  try { return await sha256(salt + ':' + secret); }
  catch (e) { return simpleHash(salt + ':' + secret); }
}

function loadAll() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; }
  catch (e) { return {}; }
}

function saveAll(obj) { localStorage.setItem(STORE_KEY, JSON.stringify(obj)); }

function getProfile(login) { return loadAll()[String(login).toLowerCase().trim()] || null; }

function saveProfile(p) {
  const all = loadAll();
  all[String(p.login).toLowerCase().trim()] = p;
  saveAll(all);
}

function haversine(a, b) {
  const R = 6371, d = Math.PI / 180;
  const dLat = (b.lat - a.lat) * d, dLng = (b.lng - a.lng) * d;
  const h = Math.pow(Math.sin(dLat / 2), 2) + Math.cos(a.lat * d) * Math.cos(b.lat * d) * Math.pow(Math.sin(dLng / 2), 2);
  return 2 * R * Math.asin(Math.sqrt(h));
}

function timeNowIn(tz) {
  try {
    const f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    let hh = '', mm = '';
    f.formatToParts(new Date()).forEach(p => {
      if (p.type === 'hour') hh = p.value;
      if (p.type === 'minute') mm = p.value;
    });
    const s = hh + ':' + mm;
    return { m: (+hh) * 60 + (+mm), s };
  } catch (e) {
    const d = new Date();
    const s = d.getHours() + ':' + pad(d.getMinutes());
    return { m: d.getHours() * 60 + d.getMinutes(), s };
  }
}

const circDiff = (a, b) => { const d = Math.abs(a - b); return Math.min(d, 1440 - d); };

function inTimeWindow(h, s, e) {
  if (s <= e) return h >= s && h <= e;
  return h >= s || h <= e;
}

function genMath() {
  const a = 1 + Math.floor(Math.random() * 20);
  const b = 1 + Math.floor(Math.random() * 20);
  return { a, b, sum: a + b };
}

function genCaptchaText() {
  const chars = 'abcdefhjkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < 5; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

function drawCaptcha(t) {
  const cv = $('#capTxt');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#0a1020';
  ctx.fillRect(0, 0, cv.width, cv.height);
  for (let i = 0; i < 9; i++) {
    ctx.strokeStyle = 'rgba(0,229,255,' + (Math.random() * .4 + .08) + ')';
    ctx.lineWidth = Math.random() * 1.5 + .4;
    ctx.beginPath();
    ctx.moveTo(Math.random() * cv.width, Math.random() * cv.height);
    ctx.lineTo(Math.random() * cv.width, Math.random() * cv.height);
    ctx.stroke();
  }
  for (let i = 0; i < t.length; i++) {
    ctx.save();
    ctx.translate(26 + i * 32, 42 + (Math.random() * 8 - 4));
    ctx.rotate(Math.random() * .6 - .3);
    ctx.font = 'bold 30px "Courier New", monospace';
    ctx.fillStyle = i % 2 ? '#39ff14' : '#00e5ff';
    ctx.fillText(t[i], 0, 0);
    ctx.restore();
  }
}

async function getFingerprint() {
  if (window.FingerprintJS) {
    try {
      const fp = await FingerprintJS.load();
      const r = await fp.get();
      return r.visitorId;
    } catch (e) { /* fallthrough */ }
  }
  return simpleHash([
    navigator.userAgent, navigator.platform, screen.width + 'x' + screen.height,
    navigator.language, new Date().getTimezoneOffset(), navigator.hardwareConcurrency || 0
  ].join('|'));
}

function hourOptions() {
  let s = '';
  for (let i = 0; i < 24; i++) s += '<option value="' + i + '">' + pad(i) + ':00</option>';
  return s;
}

/* ---------------- level / screens / toast ---------------- */

const SCREENS = ['screen-welcome', 'screen-step', 'screen-success', 'screen-secret'];
function show(id) {
  SCREENS.forEach(s => $('#' + s).classList.toggle('hidden', s !== id));
  window.scrollTo(0, 0);
}
function setLevel(n) {
  const c = Math.max(0, Math.min(17, n));
  $('#levelCount').textContent = c + '/17';
  $$('#levelDots .dot').forEach((d, i) => d.classList.toggle('on', i < c));
}

function buildLevelDots() {
  const box = $('#levelDots');
  if (!box) return;
  box.innerHTML = '';
  for (let i = 0; i < 17; i++) {
    const s = document.createElement('i');
    s.className = 'dot';
    box.appendChild(s);
  }
}

function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add('hidden'), 1700);
}

function goHome() {
  state.mode = null; state.profile = null; state.step = 0;
  setLevel(0);
  show('screen-welcome');
}

/* ---------------- step rendering ---------------- */

function showError(msg) {
  const box = $('#errorBox');
  box.classList.remove('hidden');
  $('#errorText').textContent = msg;
}

function clearError() { $('#errorBox').classList.add('hidden'); }

function renderStep() {
  const f = FACTORS[state.step];
  const isReg = state.mode === 'register';

  $('#stepBadge').textContent = isReg ? 'Регистрация' : 'Вход';
  const pct = Math.round(state.step / FACTORS.length * 100);
  $('#stepLabel').textContent = 'шаг ' + (state.step + 1) + '/' + FACTORS.length + ' · ' + pct + '%';
  $('#ghostNo').textContent = String(state.step + 1).padStart(2, '0');
  $('#stepCat').textContent = f.cat;
  $('#stepTitle').textContent = f.no + '. ' + f.title;
  $('#stepDesc').textContent = f.short;

  $('#barFill').style.width = Math.round(state.step / FACTORS.length * 100) + '%';
  setLevel(state.step);

  const body = $('#stepBody');
  body.innerHTML = IMPL[f.id].html(isReg);
  clearError();

  const back = $('#btnBack');
  back.classList.toggle('hidden', state.step === 0);
  $('#btnNext').textContent = state.step === FACTORS.length - 1
    ? (isReg ? 'Завершить 🛡️' : 'Войти 🛡️')
    : 'Далее →';

  const card = $('#stepCard');
  card.classList.remove('replay');
  void card.offsetWidth;
  card.classList.add('replay');

  IMPL[f.id].bind(isReg);
}

/* ---------------- factor implementations ---------------- */

const IMPL = {

  login: {
    html(isReg) {
      return '<label class="lbl">Логин</label>' +
        '<input class="inp" id="f-login" autocomplete="username" maxlength="24" placeholder="например: triton_77">' +
        '<p class="hint">Идентификатор — ключ для поиска вашего профиля в localStorage.</p>';
    },
    bind(isReg) {
      const i = $('#f-login');
      if (!isReg) i.placeholder = 'Введите логин для поиска профиля';
      setTimeout(() => i.focus(), 60);
    }
  },

  password: {
    html(isReg) {
      if (isReg) {
        return '<div class="inp-line">' +
          '<label class="lbl">Пароль</label>' +
          '<input class="inp" type="password" id="f-pass" autocomplete="new-password" placeholder="минимум 6 символов">' +
          '<div class="strength" data-lv="0">Слабый</div>' +
          '<label class="lbl">Повторите пароль</label>' +
          '<input class="inp" type="password" id="f-pass2" autocomplete="new-password" placeholder="ещё раз">' +
          '</div>';
      }
      return '<label class="lbl">Пароль</label>' +
        '<input class="inp" type="password" id="f-pass" autocomplete="current-password" placeholder="Введите пароль">';
    },
    bind(isReg) {
      const p1 = $('#f-pass');
      if (isReg && p1) {
        p1.addEventListener('input', () => {
          const v = p1.value;
          const st = $$('.strength')[0];
          const lv = v.length < 6 ? 0 : (v.length < 10 ? 1 : (/[0-9]/.test(v) && /[A-ZА-ЯЁ]/.test(v) ? 2 : 1));
          st.dataset.lv = lv;
          st.textContent = ['Слабый', 'Средний', 'Сильный'][lv];
        });
        setTimeout(() => p1.focus(), 60);
      }
    }
  },

  pin: {
    html(isReg) {
      if (isReg) {
        return '<div class="inp-line">' +
          '<label class="lbl">PIN-код (4–6 цифр)</label>' +
          '<input class="inp" type="password" id="f-pin" inputmode="numeric" maxlength="6" placeholder="например: 4821">' +
          '<label class="lbl">Повторите PIN</label>' +
          '<input class="inp" type="password" id="f-pin2" inputmode="numeric" maxlength="6" placeholder="ещё раз">' +
          '</div>';
      }
      return '<label class="lbl">PIN-код</label>' +
        '<input class="inp" type="password" id="f-pin" inputmode="numeric" maxlength="6" placeholder="4–6 цифр">';
    },
    bind(isReg) {
      const i = $('#f-pin');
      if (i) setTimeout(() => i.focus(), 60);
    }
  },

  secretQuestion: {
    html(isReg) {
      const opts = QUESTIONS.map(q => '<option value="' + q + '">' + q + '</option>').join('');
      if (isReg) {
        return '<label class="lbl">Выберите вопрос</label>' +
          '<select class="inp" id="f-question">' + opts + '</select>' +
          '<label class="lbl">Ответ</label>' +
          '<input class="inp" id="f-answer" autocomplete="off" placeholder="ваш ответ">';
      }
      return '<p class="hint">Ваш вопрос: <b>' + state.profile.secretQuestion + '</b></p>' +
        '<label class="lbl">Ответ</label>' +
        '<input class="inp" id="f-answer" autocomplete="off" placeholder="ваш ответ">';
    },
    bind(isReg) {
      const i = $('#f-answer');
      if (i) setTimeout(() => i.focus(), 60);
    }
  },

  mathCaptcha: {
    html() {
      state.currentMath = genMath();
      const m = state.currentMath;
      return '<div class="captcha-math">' +
        '<span>' + m.a + '</span><span>+</span><span>' + m.b + '</span><span>=</span>' +
        '<input class="inp" id="f-math" inputmode="numeric" placeholder="?">' +
        '</div>' +
        '<div><button class="btn btn-ghost btn-sm" id="reMath">🔄 Новый пример</button></div>';
    },
    bind() {
      $('#reMath').addEventListener('click', () => {
        state.currentMath = genMath();
        const m = state.currentMath;
        $('#f-math').value = '';
        $('.captcha-math span:nth-child(1)').textContent = m.a;
        $('.captcha-math span:nth-child(3)').textContent = m.b;
        $('#f-math').focus();
      });
      setTimeout(() => $('#f-math').focus(), 60);
    }
  },

  textCaptcha: {
    html() {
      state.currentCaptchaText = genCaptchaText();
      return '<div class="captcha-line">' +
        '<canvas id="capTxt" width="200" height="64"></canvas>' +
        '<div class="captcha-in">' +
          '<input class="inp" id="f-captcha" autocomplete="off" placeholder="текст с картинки">' +
        '</div>' +
        '<button class="btn btn-ghost btn-sm" id="reText">🔄</button>' +
        '</div>';
    },
    bind() {
      drawCaptcha(state.currentCaptchaText);
      $('#reText').addEventListener('click', () => {
        state.currentCaptchaText = genCaptchaText();
        drawCaptcha(state.currentCaptchaText);
        $('#f-captcha').value = '';
        $('#f-captcha').focus();
      });
      setTimeout(() => $('#f-captcha').focus(), 60);
    }
  },

  imageCaptcha: {
    html() {
      return '<p class="hint">Выберите изображение, которое вы загадали при регистрации.</p>' +
        '<div class="img-grid">' +
        IMG_COLORS.map((c, i) => '<button class="img-opt" data-i="' + i + '" style="--c:' + c + '"></button>').join('') +
        '</div>';
    },
    bind() {
      state.tmp = null;
      $$('.img-opt').forEach(b => b.addEventListener('click', () => {
        $$('.img-opt').forEach(x => x.classList.remove('sel'));
        b.classList.add('sel');
        state.tmp = +b.dataset.i;
      }));
    }
  },

  timezone: {
    html(isReg) {
      if (isReg) {
        const opts = TIMEZONES.map(t =>
          '<option value="' + t + '"' + (t === 'Europe/Moscow' ? ' selected' : '') + '>' + t.replace('_', ' ') + '</option>'
        ).join('');
        return '<label class="lbl">Ваш часовой пояс</label>' +
          '<select class="inp" id="f-tz">' + opts + '</select>' +
          '<p class="hint">При входе нужно будет ввести текущее время именно в этом поясе.</p>';
      }
      return '<div class="tz-box"><div>Ваш часовой пояс:</div><b>' + state.profile.timezone + '</b></div>' +
        '<label class="lbl">Сейчас за окном (в вашем поясе)</label>' +
        '<input class="inp" id="f-clock" inputmode="numeric" placeholder="ЧЧ:ММ">' +
        '<p class="hint"><button class="link" id="tzHint">Показать точное время (демо)</button><span id="tzReal" class="hidden"></span></p>';
    },
    bind(isReg) {
      if (isReg) { setTimeout(() => $('#f-tz').focus(), 60); return; }
      $('#tzHint').addEventListener('click', () => {
        const r = timeNowIn(state.profile.timezone);
        const el = $('#tzReal');
        el.textContent = 'сейчас ' + r.s;
        el.classList.remove('hidden');
      });
      setTimeout(() => $('#f-clock').focus(), 60);
    }
  },

  slider: {
    html() {
      return '<input type="range" id="f-slider" min="0" max="100" value="50">' +
        '<div class="slv"><span>позиция ползунка</span><b id="slv">50</b></div>' +
        '<p class="hint">Установите позицию. При входе она должна совпасть с сохранённой (±3).</p>';
    },
    bind() {
      const s = $('#f-slider'), t = $('#slv');
      s.oninput = () => t.textContent = s.value;
    }
  },

  emoji: {
    html() {
      return '<p class="hint">Выберите ваше секретное "слово" — один из эмодзи.</p>' +
        '<div class="emoji-grid">' +
        EMOJIS.map((e, i) => '<button class="emoji-opt" data-i="' + i + '">' + e + '</button>').join('') +
        '</div>';
    },
    bind() {
      state.tmp = null;
      $$('.emoji-opt').forEach(b => b.addEventListener('click', () => {
        $$('.emoji-opt').forEach(x => x.classList.remove('sel'));
        b.classList.add('sel');
        state.tmp = +b.dataset.i;
      }));
    }
  },

  geo: {
    html(isReg) {
      return '<p class="hint">' + (isReg
        ? 'Запишите эталонную точку. При входе мы сравним расстояние (не более 2 км).'
        : 'Сравним ваше текущее местоположение с точкой регистрации (не более 2 км).') + '</p>' +
        '<div class="mini-gap">' +
        '<button class="btn btn-primary" id="geoBtn">📍 Получить координаты</button>' +
        '<button class="btn btn-ghost btn-sm" id="geoDemo">Демо-координаты</button>' +
        '</div>' +
        '<div class="status-line" id="geoStatus">статус не получен</div>';
    },
    bind(isReg) {
      state.geo = null;
      const st = $('#geoStatus');
      $('#geoBtn').addEventListener('click', () => {
        st.classList.remove('ok');
        st.innerHTML = '<span class="spinner"></span> запрос…';
        if (!navigator.geolocation) {
          st.textContent = 'Геолокация недоступна в этом браузере — используйте демо-кнопку.';
          return;
        }
        navigator.geolocation.getCurrentPosition(pos => {
          state.geo = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          st.classList.add('ok');
          st.textContent = 'координаты: ' + state.geo.lat.toFixed(4) + ', ' + state.geo.lng.toFixed(4) + ' ✔';
        }, () => {
          st.textContent = 'Доступ к геолокации запрещён — используйте демо-кнопку.';
        }, { enableHighAccuracy: false, timeout: 10000 });
      });
      $('#geoDemo').addEventListener('click', () => {
        state.geo = isReg
          ? { ...MOSCOW }
          : (state.profile && state.profile.geo ? { ...state.profile.geo } : { ...MOSCOW });
        st.classList.add('ok');
        st.textContent = isReg
          ? 'демо-эталон: Москва (55.7558, 37.6173) ✔'
          : 'демо: текущая позиция = эталон ✔';
      });
    }
  },

  fingerprint: {
    html() {
      return '<p class="hint">Вычисляем уникальный fingerprint браузера через FingerprintJS. Ничего вводить не нужно.</p>' +
        '<div class="status-line" id="fpStatus"><span class="spinner"></span><span>получение fingerprint…</span></div>';
    },
    bind() {
      const line = $('#fpStatus');
      if (state.fp === 'pending') return;
      state.fp = 'pending';
      getFingerprint().then(fp => {
        state.fp = fp;
        if ($('#fpStatus')) {
          $('#fpStatus').classList.add('ok');
          $('#fpStatus').innerHTML = 'fingerprint получен: <b>' + fp.slice(0, 16) + '…</b>';
        }
      }).catch(() => {
        state.fp = null;
        if ($('#fpStatus')) {
          $('#fpStatus').innerHTML = 'Не удалось вычислить fingerprint. Нажмите «Далее» ещё раз.';
        }
      });
    }
  },

  resolution: {
    html(isReg) {
      const r = screen.width + '×' + screen.height;
      return '<p class="hint">Разрешение экрана устройства: <b>' + r + '</b>. ' +
        (isReg ? 'Сохранено как эталон.' : 'Сверяем с эталоном.') + '</p>' +
        '<p class="hint">Проверка выполняется автоматически — просто нажмите «Далее».</p>';
    },
    bind() {}
  },

  language: {
    html(isReg) {
      const l = navigator.language || '—';
      return '<p class="hint">Язык браузера: <b>' + l + '</b>. ' +
        (isReg ? 'Сохранён как эталон.' : 'Сверяем с эталоном.') + '</p>' +
        '<p class="hint">Проверка выполняется автоматически — просто нажмите «Далее».</p>';
    },
    bind() {}
  },

  days: {
    html(isReg) {
      const rows = DAY_LABELS.map((d, i) =>
        '<label class="day-opt"><input type="checkbox" data-i="' + i + '">' + d + '</label>'
      ).join('');
      return '<p class="hint">' + (isReg
        ? 'Выберите дни, в которые разрешён вход.'
        : 'Сегодня: <b>' + DAY_LABELS[new Date().getDay()] + '</b> — проверяем, разрешён ли вход.') + '</p>' +
        '<div class="day-grid" id="daysWrap">' + rows + '</div>';
    },
    bind() {}
  },

  timewindow: {
    html(isReg) {
      if (isReg) {
        return '<p class="hint">Задайте временное окно, когда разрешён вход.</p>' +
          '<div class="mini-gap">' +
          '<label class="lbl" style="margin:0">С</label>' +
          '<select class="inp" id="twStart">' + hourOptions() + '</select>' +
          '<label class="lbl" style="margin:0">до</label>' +
          '<select class="inp" id="twEnd">' + hourOptions() + '</select>' +
          '</div>' +
          '<p class="hint">Пример: с 08:00 до 22:00. Сейчас: <b>' + pad(new Date().getHours()) + ':00</b></p>';
      }
      const s = pad(state.profile.timeWindowStart), e = pad(state.profile.timeWindowEnd);
      return '<p class="hint">Ваше окно входа: <b>' + s + ':00 — ' + e + ':00</b> (в вашем часовом поясе).</p>' +
        '<p class="hint">Сейчас: <b>' + pad(new Date().getHours()) + ':00</b>. Проверяем автоматически.</p>';
    },
    bind(isReg) {
      if (!isReg) return;
      $('#twStart').value = 8;
      $('#twEnd').value = 22;
    }
  },

  secretCell: {
    html() {
      return '<p class="hint">Кликните по той же ячейке сетки 3×3, что и при регистрации.</p>' +
        '<div class="cell-grid">' +
        Array.from({ length: 9 }, (_, i) => '<button class="cell" data-i="' + i + '"></button>').join('') +
        '</div>';
    },
    bind() {
      state.tmp = null;
      $$('.cell').forEach(c => c.addEventListener('click', () => {
        $$('.cell').forEach(x => x.classList.remove('sel'));
        c.classList.add('sel');
        state.tmp = +c.dataset.i;
      }));
    }
  }

};

/* ---------------- validators ---------------- */

const VALIDATORS = {

  async login() {
    const v = ($('#f-login').value || '').trim();
    if (!v) return { ok: false, err: 'Введите логин.' };
    if (state.mode === 'register') {
      if (getProfile(v)) return { ok: false, err: 'Логин «' + v + '» уже занят.' };
      state.draft.login = v;
      return { ok: true };
    }
    const p = getProfile(v);
    if (!p) return { ok: false, err: 'Пользователь «' + v + '» не найден. Сначала зарегистрируйтесь.' };
    state.profile = p;
    return { ok: true };
  },

  async password() {
    if (state.mode === 'register') {
      const a = $('#f-pass').value, b = $('#f-pass2').value;
      if (a.length < 6) return { ok: false, err: 'Пароль должен быть не короче 6 символов.' };
      if (a !== b) return { ok: false, err: 'Пароли не совпадают.' };
      state.draft.salt = rndSalt();
      state.draft.passwordHash = await hashSecret(a, state.draft.salt);
      return { ok: true };
    }
    const a = $('#f-pass').value;
    if (!a) return { ok: false, err: 'Введите пароль.' };
    const h = await hashSecret(a, state.profile.salt);
    return h === state.profile.passwordHash ? { ok: true } : { ok: false, err: 'Неверный пароль.' };
  },

  async pin() {
    if (!/^\d{4,6}$/.test($('#f-pin').value)) return { ok: false, err: 'PIN должен содержать 4–6 цифр.' };
    if (state.mode === 'register') {
      if ($('#f-pin').value !== $('#f-pin2').value) return { ok: false, err: 'PIN-коды не совпадают.' };
      state.draft.pinHash = await hashSecret($('#f-pin').value, state.draft.salt);
      return { ok: true };
    }
    const h = await hashSecret($('#f-pin').value, state.profile.salt);
    return h === state.profile.pinHash ? { ok: true } : { ok: false, err: 'Неверный PIN-код.' };
  },

  async secretQuestion() {
    const a = ($('#f-answer').value || '').trim().toLowerCase();
    if (!a) return { ok: false, err: 'Введите ответ на секретный вопрос.' };
    if (state.mode === 'register') {
      state.draft.secretQuestion = $('#f-question').value;
      state.draft.secretAnswerHash = await hashSecret(a, state.draft.salt);
      return { ok: true };
    }
    const h = await hashSecret(a, state.profile.salt);
    return h === state.profile.secretAnswerHash ? { ok: true } : { ok: false, err: 'Неверный ответ.' };
  },

  async mathCaptcha() {
    const v = parseInt($('#f-math').value, 10);
    const m = state.currentMath;
    if (isNaN(v)) return { ok: false, err: 'Введите число.' };
    if (v !== m.sum) return { ok: false, err: 'Неверно: ' + m.a + ' + ' + m.b + ' = ' + m.sum };
    if (state.mode === 'register') state.draft.captchaMathAnswer = m.sum;
    return { ok: true };
  },

  async textCaptcha() {
    const v = ($('#f-captcha').value || '').trim().toLowerCase();
    if (!v) return { ok: false, err: 'Введите текст с картинки.' };
    if (v !== state.currentCaptchaText) return { ok: false, err: 'Текст не совпадает с картинкой.' };
    if (state.mode === 'register') state.draft.captchaTextAnswer = v;
    return { ok: true };
  },

  async imageCaptcha() {
    if (state.tmp === null) return { ok: false, err: 'Выберите изображение.' };
    if (state.mode === 'register') {
      state.draft.captchaImageIndex = state.tmp;
      return { ok: true };
    }
    return state.profile.captchaImageIndex === state.tmp
      ? { ok: true }
      : { ok: false, err: 'Не то изображение.' };
  },

  async timezone() {
    if (state.mode === 'register') {
      state.draft.timezone = $('#f-tz').value;
      return { ok: true };
    }
    const inp = $('#f-clock').value.trim();
    if (!/^\d{1,2}:\d{2}$/.test(inp)) return { ok: false, err: 'Введите время в формате ЧЧ:ММ.' };
    const [uh, um] = inp.split(':').map(Number);
    const real = timeNowIn(state.profile.timezone);
    if (circDiff(uh * 60 + um, real.m) <= 2) return { ok: true };
    return { ok: false, err: 'Показываемое время не совпадает с реальным. Сейчас в ' + state.profile.timezone + ' — ' + real.s };
  },

  async slider() {
    const v = +$('#f-slider').value;
    if (state.mode === 'register') {
      state.draft.sliderPosition = v;
      return { ok: true };
    }
    return Math.abs(v - state.profile.sliderPosition) <= 3
      ? { ok: true }
      : { ok: false, err: 'Позиция вне допуска ±3. Нужно попасть вблизи сохранённого значения.' };
  },

  async emoji() {
    if (state.tmp === null) return { ok: false, err: 'Выберите эмодзи.' };
    if (state.mode === 'register') {
      state.draft.emojiIndex = state.tmp;
      return { ok: true };
    }
    return state.profile.emojiIndex === state.tmp ? { ok: true } : { ok: false, err: 'Не тот эмодзи.' };
  },

  async geo() {
    if (!state.geo) return { ok: false, err: 'Сначала получите координаты или используйте демо-кнопку.' };
    if (state.mode === 'register') {
      state.draft.geo = state.geo;
      return { ok: true };
    }
    const d = haversine(state.geo, state.profile.geo);
    return d <= 2
      ? { ok: true }
      : { ok: false, err: 'Вы находитесь дальше 2 км от точки регистрации (дистанция ' + d.toFixed(1) + ' км).' };
  },

  async fingerprint() {
    if (!state.fp) return { ok: false, err: 'Fingerprint ещё не вычислен — подождите и нажмите «Далее».' };
    if (state.mode === 'register') {
      state.draft.fingerprint = state.fp;
      return { ok: true };
    }
    return state.profile.fingerprint === state.fp
      ? { ok: true }
      : { ok: false, err: 'Fingerprint устройства изменился — вход с этого устройства не подтверждён.' };
  },

  async resolution() {
    const r = screen.width + 'x' + screen.height;
    if (state.mode === 'register') {
      state.draft.screenResolution = r;
      return { ok: true };
    }
    return state.profile.screenResolution === r
      ? { ok: true }
      : { ok: false, err: 'Разрешение экрана изменилось: ' + screen.width + '×' + screen.height };
  },

  async language() {
    const l = navigator.language || '';
    if (state.mode === 'register') {
      state.draft.language = l;
      return { ok: true };
    }
    return state.profile.language === l
      ? { ok: true }
      : { ok: false, err: 'Язык браузера изменился: ' + l + ' (эталон: ' + state.profile.language + ').' };
  },

  async days() {
    if (state.mode === 'register') {
      const picked = $$('#daysWrap input:checked').map(x => +x.dataset.i);
      if (!picked.length) return { ok: false, err: 'Выберите хотя бы один день недели.' };
      state.draft.allowedDays = picked;
      return { ok: true };
    }
    const today = new Date().getDay();
    const ok = state.profile.allowedDays.includes(today);
    return ok
      ? { ok: true }
      : { ok: false, err: 'Сегодня ' + DAY_LABELS[today] + ' — вход в этот день запрещён.' };
  },

  async timewindow() {
    if (state.mode === 'register') {
      state.draft.timeWindowStart = +$('#twStart').value;
      state.draft.timeWindowEnd = +$('#twEnd').value;
      return { ok: true };
    }
    const h = new Date().getHours();
    const s = state.profile.timeWindowStart, e = state.profile.timeWindowEnd;
    return inTimeWindow(h, s, e)
      ? { ok: true }
      : { ok: false, err: 'Сейчас ' + pad(h) + ':00 — вне вашего окна (' + pad(s) + ':00 — ' + pad(e) + ':00).' };
  },

  async secretCell() {
    if (state.tmp === null) return { ok: false, err: 'Кликните по ячейке.' };
    if (state.mode === 'register') {
      state.draft.secretCell = state.tmp;
      return { ok: true };
    }
    return state.profile.secretCell === state.tmp
      ? { ok: true }
      : { ok: false, err: 'Не та ячейка.' };
  }

};

/* ---------------- navigation ---------------- */

let busy = false;

async function handleNext() {
  if (busy) return;
  busy = true;
  try {
    clearError();
    const f = FACTORS[state.step];
    const res = await VALIDATORS[f.id]();
    if (!res.ok) { showError(res.err); return; }
    if (state.step === FACTORS.length - 1) { finish(); return; }
    state.step++;
    renderStep();
    toast('Фактор пройден ✔');
  } finally {
    busy = false;
  }
}

function goBack() {
  if (state.step > 0) { state.step--; renderStep(); toast('Возврат ↩'); }
  else goHome();
}

function finish() {
  if (state.mode === 'register') {
    const p = Object.assign({}, state.draft, { createdAt: Date.now() });
    saveProfile(p);
    $('#okLogin').textContent = p.login;
    setLevel(17);
    show('screen-success');
    toast('Профиль сохранён');
  } else {
    $('#secretUser').textContent = state.profile.login;
    $('#checkedList').innerHTML = FACTORS.map(f => '<li>' + f.icon + ' ' + f.title + '</li>').join('');
    setLevel(17);
    show('screen-secret');
    toast('Доступ подтверждён 🔓');
  }
}

function startRegister() {
  state.mode = 'register';
  state.draft = {};
  state.step = 0;
  state.profile = null; state.geo = null; state.fp = null; state.tmp = null;
  setLevel(0);
  show('screen-step');
  renderStep();
}

function startLogin() {
  state.mode = 'login';
  state.profile = null;
  state.step = 0;
  state.geo = null; state.fp = null; state.tmp = null;
  setLevel(0);
  show('screen-step');
  renderStep();
}

/* ---------------- welcome: factor chips ---------------- */

function renderFactors() {
  const grid = $('#factorList');
  grid.innerHTML = FACTORS.map(f =>
    '<div class="service-card">' +
      '<div class="service-card__name"><span class="no">' + String(f.no).padStart(2, '0') + '</span>' + f.title + '</div>' +
      '<div class="service-card__desc">' + f.short + '</div>' +
    '</div>'
  ).join('');
}

/* ---------------- particles ---------------- */

function startParticles() {
  const cv = $('#bgfx');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  let W, H;
  const parts = [];
  function resize() { W = cv.width = innerWidth; H = cv.height = innerHeight; }
  addEventListener('resize', resize);
  resize();
  const N = 60;
  for (let i = 0; i < N; i++) {
    parts.push({
      x: Math.random() * W, y: Math.random() * H,
      vx: (Math.random() - .5) * .35, vy: (Math.random() - .5) * .35,
      r: 1 + Math.random() * 1.8,
      c: Math.random() < .5 ? '#00e5ff' : '#ff2d95'
    });
  }
  (function tick() {
    ctx.clearRect(0, 0, W, H);
    for (const p of parts) {
      p.x += p.vx; p.y += p.vy;
      if (p.x < 0 || p.x > W) p.vx *= -1;
      if (p.y < 0 || p.y > H) p.vy *= -1;
      ctx.globalAlpha = .45;
      ctx.fillStyle = p.c;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
    }
    for (let i = 0; i < N; i++) {
      for (let j = i + 1; j < N; j++) {
        const a = parts[i], b = parts[j];
        const dx = a.x - b.x, dy = a.y - b.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 14400) {
          ctx.globalAlpha = (1 - d2 / 14400) * .22;
          ctx.strokeStyle = '#00e5ff';
          ctx.lineWidth = .6;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;
    requestAnimationFrame(tick);
  })();
}

/* ---------------- init ---------------- */

function init() {
  renderFactors();
  buildLevelDots();
  $('#btnRegister').addEventListener('click', startRegister);
  $('#btnLogin').addEventListener('click', startLogin);
  $('#btnBack').addEventListener('click', goBack);
  $('#btnNext').addEventListener('click', handleNext);
  $('#btnHome').addEventListener('click', goHome);
  $('#btnHome2').addEventListener('click', goHome);
  $('#btnHome3').addEventListener('click', goHome);
  $('#btnGotoLogin').addEventListener('click', startLogin);

  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    const step = $('#screen-step');
    if (step.classList.contains('hidden')) return;
    const el = document.activeElement;
    if (el && el.tagName === 'INPUT') handleNext();
  });

  initTheme();
  initReveal();
}

function initTheme() {
  const t = $('#themeToggle');
  if (!t) return;
  const stored = localStorage.getItem('i-theme');
  if (stored) document.documentElement.setAttribute('data-theme', stored);
  t.addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme');
    const next = cur === 'dark' ? '' : 'dark';
    document.documentElement.setAttribute('data-theme', next || '');
    localStorage.setItem('i-theme', next || '');
  });
}

function initReveal() {
  const els = $$('.reveal');
  if (!('IntersectionObserver' in window)) {
    els.forEach(e => e.classList.add('visible'));
    return;
  }
  const obs = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (e.isIntersecting) {
        e.target.classList.add('visible');
        obs.unobserve(e.target);
      }
    });
  }, { threshold: 0.15 });
  els.forEach(el => obs.observe(el));
}

document.addEventListener('DOMContentLoaded', init);