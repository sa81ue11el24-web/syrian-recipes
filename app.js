// وصفات سورية — موسوعة المطبخ السوري (PWA ثابت، يعمل دون اتصال)
"use strict";

const CAT_COLORS = {
  "المونة والمخللات": "#65a30d", "الأجبان والخلطات": "#d97706", "المقبلات": "#b91c1c",
  "السلطات": "#16a34a", "الشوربات": "#ea580c", "المعجنات والمناقيش": "#ca8a04",
  "الطبخ البيتي والشعبي": "#92400e", "المحاشي والكبب": "#7c2d12", "المشاوي واللحوم": "#991b1b",
  "الدجاج والسمك والأحشاء": "#0369a1", "الأرز والبرغل": "#a16207", "الصلصات والتتبيلات": "#be123c",
  "الحلويات الشرقية": "#9333ea", "الجاتو والبيتيفور": "#db2777", "البوظة والمشروبات": "#0891b2",
  "الفطور": "#f59e0b", "أساسيات المطبخ للمبتدئ": "#0f766e",
  "العجائن الأساسية": "#b45309", "الحشوات الأساسية": "#9a3412",
  "الصناعات الغذائية المنزلية": "#4d7c0f", "القياسات والبدائل والحفظ": "#0369a1"
};

const state = {
  view: "home", query: "", searchQuery: "", cat: "الكل", method: "الكل", selectedId: null,
  favorites: load("wsft-favorites", []),
  custom: load("wsft-custom", []),
  shopping: load("wsft-shopping", []),
  notice: "", servings: null, checkedIng: new Set(), checkedSteps: new Set(),
  timerMinutes: 10, timerRemaining: null, timerRunning: false, timerHandle: null,
  installPrompt: null, installed: false, visibleCount: 60
};

function load(key, fallback) {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; }
  catch (e) { return fallback; }
}
function save(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {} }
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
const AR = "٠١٢٣٤٥٦٧٨٩";
function arNum(n) {
  const r = Math.round(n * 100) / 100;
  const str = Number.isInteger(r) ? String(r) : String(r).replace(".", "٫");
  return str.replace(/[0-9]/g, (d) => AR[Number(d)]);
}
function scaleText(text, factor) {
  if (factor === 1) return text;
  const western = text.replace(/[٠-٩]/g, (d) => String(AR.indexOf(d)));
  const scaled = western.replace(/(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+))?/g, (m, a, b) => {
    const val = b ? Number(a) / Number(b) : Number(a);
    return isFinite(val) && val !== 0 ? arNum(val * factor) : m;
  });
  return scaled.replace(/[0-9]/g, (d) => AR[Number(d)]);
}
function normalize(s) {
  return s.replace(/[ً-ٰٟ]/g, "").replace(/[إأآ]/g, "ا").replace(/ة/g, "ه")
    .replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي").toLowerCase().trim();
}
function allRecipes() { return state.custom.concat(RECIPES); }

// مكدس تنقّل: الرجوع يرجع خطوة خطوة (وصفة ← نفس القسم بنفس موضع التمرير ← الرئيسية)
const navStack = [];
function snapshot() {
  return {
    view: state.view, cat: state.cat, method: state.method, query: state.query,
    searchQuery: state.searchQuery,
    selectedId: state.selectedId, visibleCount: state.visibleCount,
    scrollY: window.scrollY || 0
  };
}
function pushNav() {
  navStack.push(snapshot());
  try { history.pushState({ wsft: navStack.length }, ""); } catch (e) {}
}
function restoreNav(snap) {
  stopTimer();
  state.view = snap.view; state.cat = snap.cat; state.method = snap.method;
  state.query = snap.query; state.searchQuery = snap.searchQuery || "";
  state.selectedId = snap.selectedId;
  state.visibleCount = snap.visibleCount;
  render();
  requestAnimationFrame(() => window.scrollTo({ top: snap.scrollY }));
}
function goBack() {
  if (!navStack.length) return false;
  try { history.back(); } catch (e) { restoreNav(navStack.pop()); }
  return true;
}
window.__wsftBack = function () {
  if (navStack.length) { goBack(); return "handled"; }
  if (state.selectedId) { state.selectedId = null; stopTimer(); render(); return "handled"; }
  if (state.view !== "home" || state.cat !== "الكل") {
    state.view = "home"; state.cat = "الكل"; render();
    window.scrollTo({ top: 0 });
    return "handled";
  }
  return "exit";
};
try { history.replaceState({ wsft: 0 }, ""); } catch (e) {}
window.addEventListener("popstate", () => {
  if (navStack.length) restoreNav(navStack.pop());
});
function notify(msg) {
  state.notice = msg; render();
  setTimeout(() => { state.notice = ""; render(); }, 2600);
}
function toggleFav(id) {
  state.favorites = state.favorites.includes(id)
    ? state.favorites.filter((x) => x !== id) : state.favorites.concat(id);
  save("wsft-favorites", state.favorites); render();
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault(); state.installPrompt = e;
  if (state.view === "install") render();
});
window.addEventListener("appinstalled", () => { state.installed = true; state.installPrompt = null; render(); });

function filteredRecipes() {
  const q = normalize(state.query);
  return allRecipes().filter((r) => {
    if (state.cat === "المفضلة" && !state.favorites.includes(r.id)) return false;
    if (state.cat === "وصفاتي" && !r.custom) return false;
    if (!["الكل", "المفضلة", "وصفاتي"].includes(state.cat) && r.cat !== state.cat) return false;
    if (state.method !== "الكل" && r.method !== state.method) return false;
    if (!q) return true;
    const hay = normalize([r.name, r.cat, r.method, r.desc].concat(r.ing).join(" "));
    return q.split(/\s+/).every((w) => hay.includes(w));
  });
}
// بحث شاشة البحث المستقلة: يطابق الاسم والمكوّنات والقسم، مع مرادفات شائعة
const SEARCH_SYNONYMS = {
  "مطبوخ": ["مطبوخ", "شوربه"], "مطبوخه": ["مطبوخ", "شوربه"],
  "قوانص": ["قوانص", "قانصه"], "قانصه": ["قانصه", "قوانص"],
  "مجدره": ["مجدره"], "كشك": ["كشك"]
};
function searchRecipes() {
  const q = normalize(state.searchQuery);
  if (!q) return [];
  const tokens = q.split(/\s+/).filter(Boolean);
  const scored = [];
  for (const r of allRecipes()) {
    const name = normalize(r.name);
    const hay = normalize([r.name, r.cat, r.method, r.desc].concat(r.ing).join(" "));
    const matches = tokens.every((w) => {
      const bare = w.replace(/^ال/, "");
      const options = SEARCH_SYNONYMS[w] || SEARCH_SYNONYMS[bare] || [w, bare];
      return options.some((o) => o && hay.includes(o));
    });
    if (!matches) continue;
    let score = 0;
    if (name.includes(q) || name.includes(q.replace(/^ال/, ""))) score += 10;
    for (const w of tokens) if (name.includes(w) || name.includes(w.replace(/^ال/, ""))) score += 3;
    scored.push({ r, score });
  }
  return scored.sort((a, b) => b.score - a.score).map((x) => x.r);
}
function catCount(c) {
  if (c === "الكل") return allRecipes().length;
  if (c === "المفضلة") return state.favorites.length;
  if (c === "وصفاتي") return state.custom.length;
  return allRecipes().filter((r) => r.cat === c).length;
}

function cardHtml(r) {
  const color = CAT_COLORS[r.cat] || "#3f6212";
  const fav = state.favorites.includes(r.id);
  const letter = r.name.replace(/^ال/, "").charAt(0);
  return `<article style="position:relative">
    <button class="card" data-open="${esc(r.id)}" aria-label="فتح وصفة ${esc(r.name)}">
      <div class="art" style="background:linear-gradient(135deg,${color},${color}bb)"><span>${esc(letter)}</span></div>
      <div class="body">
        <span class="catname" style="color:${color}">${esc(r.cat)}</span>
        <h3>${esc(r.name)}</h3>
        <div class="meta"><span>⏱ ${esc(r.time)}</span><span>🔥 ${esc(r.method)}</span></div>
      </div>
    </button>
    <button class="fav ${fav ? "on" : ""}" data-fav="${esc(r.id)}"
      aria-label="${fav ? "إزالة" : "إضافة"} ${esc(r.name)} ${fav ? "من" : "ل"}المفضلة">${fav ? "♥" : "♡"}</button>
  </article>`;
}

function homeHtml() {
  const list = filteredRecipes();
  const cats = CATEGORIES.map((c) =>
    `<button class="cat ${state.cat === c ? "active" : ""}" data-cat="${esc(c)}">
       <b>${esc(c)}</b><span>${arNum(catCount(c))} وصفة</span></button>`).join("");
  const methods = METHODS.map((m) =>
    `<button class="chip ${state.method === m ? "active" : ""}" data-method="${esc(m)}">${esc(m)}</button>`).join("");
  const grid = list.length
    ? `<div class="grid">${list.slice(0, state.visibleCount).map(cardHtml).join("")}</div>` +
      (list.length > state.visibleCount
        ? `<button class="btn" id="show-more" style="width:100%;margin-top:20px">عرض المزيد من الوصفات (${arNum(list.length - state.visibleCount)} وصفة باقية)</button>`
        : "")
    : `<div class="empty"><div style="font-size:40px">📖</div>
         <p><b>ما لقينا وصفة بهالاسم</b></p>
         <p style="color:var(--dim)">جرّب كلمة أبسط أو مكوّناً، أو أضف وصفتك بنفسك من زر «أضف وصفة» تحت.</p>
         <button class="btn" id="reset-filters">عرض كل الوصفات</button></div>`;
  return `
  <header class="hero"><div class="wrap">
    <h1>موسوعة المطبخ السوري</h1>
    <p>${arNum(allRecipes().length)} وصفة من كل سوريا: مونة ومخللات، مقبلات وسلطات، شوربات ومعجنات،
       مشاوي وحلويات وجاتو، مع عجائن أساسية وصناعات غذائية منزلية وحشوات وأساسيات للمبتدئ — بالمقادير والخطوات المفصلة والأسرار.</p>
  </div></header>
  <div class="wrap">
    <div class="search"><span class="icon">🔍</span>
      <button id="open-search" class="search-open" type="button"
        aria-label="افتح شاشة البحث عن وصفة أو مكوّن">
        ابحث بالاسم أو المكوّن… مثال: مكدوس، قوانص، جبنة، زعتر
      </button>
    </div>
    <h2 class="display" style="font-size:27px;margin:28px 0 0">أقسام الموسوعة</h2>
    <div class="cats">${cats}</div>
    <div id="list-anchor">
      ${state.cat !== "الكل"
        ? '<button class="btn ghost" id="back-home" style="margin-top:18px">→ رجوع للرئيسية</button>' : ""}
      <div class="methods"><span class="lbl">🔥 طريقة الطبخ:</span>${methods}</div>
      <p class="status">${esc(state.cat === "الكل" ? "كل الوصفات" : state.cat)} — ${arNum(list.length)} وصفة${
        state.method !== "الكل" ? " • " + esc(state.method) : ""}${
        state.query ? " • بحث: «" + esc(state.query) + "»" : ""}</p>
      ${grid}
    </div>
    <section class="install-cta">
      <h2>📲 ثبّت التطبيق على أندرويد</h2>
      <p>افتح رابط التطبيق من متصفح Chrome على هاتفك، ثم من قائمة النقاط الثلاث اختر
         «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية». بعدها بيشتغل من أيقونته،
         وكل الوصفات محفوظة داخل التطبيق فتفتح حتى بدون إنترنت.</p>
      <button class="btn" data-nav="install">خطوات التثبيت بالتفصيل</button>
    </section>
  </div>`;
}

function searchHtml() {
  const q = state.searchQuery.trim();
  const list = searchRecipes();
  const suggestions = ["قوانص", "كشك مطبوخ", "مجدرة", "مكدوس", "فلافل", "حمص", "كبة", "شنكليش"];
  let body;
  if (!q) {
    body = `<p class="status">اكتب اسم أكلة أو مكوّن، والنتائج بتظهر هون فورًا.</p>
      <div class="methods"><span class="lbl">جرّب:</span>${suggestions.map((s) =>
        `<button class="chip" data-search-term="${esc(s)}">${esc(s)}</button>`).join("")}</div>`;
  } else if (!list.length) {
    body = `<div class="empty"><div style="font-size:40px">🔍</div>
      <p><b>ما لقينا وصفة بـ«${esc(q)}»</b></p>
      <p style="color:var(--dim)">جرّب كلمة أبسط أو اسم مكوّن، مثل: قوانص، كشك، مجدرة.</p>
      <button class="btn" id="clear-search">مسح البحث</button></div>`;
  } else {
    body = `<p class="status">نتائج «${esc(q)}» — ${arNum(list.length)} وصفة</p>
      <div class="grid">${list.slice(0, state.visibleCount).map(cardHtml).join("")}</div>` +
      (list.length > state.visibleCount
        ? `<button class="btn" id="show-more" style="width:100%;margin-top:20px">عرض المزيد من النتائج (${arNum(list.length - state.visibleCount)} وصفة باقية)</button>`
        : "");
  }
  return `<main class="wrap" style="padding-top:22px;padding-bottom:24px">
    <button class="btn ghost" id="search-back">→ رجوع</button>
    <h1 class="display" style="font-size:34px;margin:16px 0 0">🔍 بحث الوصفات</h1>
    <div class="search" style="margin-top:16px"><span class="icon">🔍</span>
      <input id="search-input" type="search" value="${esc(state.searchQuery)}"
        placeholder="ابحث بالاسم أو المكوّن… مثال: قوانص، كشك مطبوخ، مجدرة"
        aria-label="ابحث عن وصفة أو مكوّن" autocomplete="off">
    </div>
    ${body}
  </main>`;
}

function detailHtml(r) {
  const color = CAT_COLORS[r.cat] || "#3f6212";
  const fav = state.favorites.includes(r.id);
  const servings = state.servings === null ? r.servings : state.servings;
  const factor = servings / r.servings;
  const letter = r.name.replace(/^ال/, "").charAt(0);
  const ings = r.ing.map((ing, i) => `
    <li><label><input type="checkbox" data-ing="${i}" ${state.checkedIng.has(i) ? "checked" : ""}>
      <span class="${state.checkedIng.has(i) ? "done-text" : ""}">${esc(scaleText(ing, factor))}</span></label></li>`).join("");
  const steps = r.steps.map((step, i) => `
    <li><label><input type="checkbox" data-step="${i}" ${state.checkedSteps.has(i) ? "checked" : ""}
        aria-label="إنهاء الخطوة ${arNum(i + 1)}">
      <span class="num ${state.checkedSteps.has(i) ? "done" : ""}">${state.checkedSteps.has(i) ? "✓" : arNum(i + 1)}</span>
      <span class="${state.checkedSteps.has(i) ? "done-text" : ""}">${esc(step)}</span></label></li>`).join("");
  const mm = state.timerRemaining === null ? state.timerMinutes : Math.floor(state.timerRemaining / 60);
  const ss = state.timerRemaining === null ? 0 : state.timerRemaining % 60;
  const timerBtns = [5, 10, 15, 30, 45, 60].map((m) =>
    `<button class="chip" data-timer-set="${m}">${arNum(m)} د</button>`).join("");
  return `
  <div class="detail-art" style="background:linear-gradient(135deg,${color},${color}aa)">
    <span>${esc(letter)}</span>
    <button class="back" id="back">→ رجوع</button>
    <button class="detail-fav ${fav ? "on" : ""}" data-fav="${esc(r.id)}"
      aria-label="${fav ? "إزالة من المفضلة" : "إضافة للمفضلة"}">${fav ? "♥" : "♡"}</button>
  </div>
  <main class="wrap" style="max-width:768px;padding-bottom:24px">
    <span class="pill" style="background:${color}">${esc(r.cat)}</span>
    <h1 class="display" style="font-size:40px;margin:8px 0 0;line-height:1.35">${esc(r.name)}</h1>
    <p class="desc">${esc(r.desc)}</p>
    <div class="metas">
      <div class="meta-box"><span class="ic">⏱</span><small>الوقت</small><b>${esc(r.time)}</b></div>
      <div class="meta-box"><span class="ic">🔥</span><small>الطبخ</small><b>${esc(r.method)}</b></div>
      <div class="meta-box"><span class="ic">👨‍🍳</span><small>الصعوبة</small><b>${esc(r.diff)}</b></div>
      <div class="meta-box"><span class="ic">👥</span><small>تكفي</small><b>${arNum(r.servings)} أشخاص</b></div>
    </div>
    <section class="panel">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px">
        <h2>المقادير</h2>
        <div class="servings">
          <button id="serv-minus" aria-label="تقليل عدد الأشخاص">−</button>
          <b style="min-width:80px;text-align:center">${arNum(servings)} أشخاص</b>
          <button id="serv-plus" aria-label="زيادة عدد الأشخاص">+</button>
        </div>
      </div>
      <p class="hint">غيّر عدد الأشخاص وبتتعدل الكميات لحالها. علّم على كل مكوّن جهزته.</p>
      <ul class="ing-list">${ings}</ul>
      <button class="wide" id="add-shopping">🧺 أضف المقادير لقائمة التسوق</button>
    </section>
    <section class="panel">
      <h2>طريقة التحضير خطوة بخطوة</h2>
      <ol class="steps">${steps}</ol>
    </section>
    <section class="panel tip">
      <h2>✨ سر النجاح والحفظ</h2>
      <p>${esc(r.tip)}</p>
    </section>
    <section class="panel">
      <h2>⏲ مؤقّت المطبخ</h2>
      <div class="timer-row">
        <span class="timer-display">${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}</span>
        ${timerBtns}
      </div>
      <div style="display:flex;gap:8px;margin-top:14px">
        <button class="wide" id="timer-toggle" style="margin-top:0;flex:1">${
          state.timerRunning ? "إيقاف مؤقت" : "ابدأ المؤقت"}</button>
        <button class="btn ghost" id="timer-reset">تصفير</button>
      </div>
      ${state.timerRemaining === 0 ? '<p style="color:var(--accent2);font-weight:800">خلص الوقت! شيّك على الطبخة.</p>' : ""}
    </section>
    ${r.custom ? '<button class="btn ghost" id="delete-custom" style="margin-top:22px;color:var(--accent2)">🗑 حذف وصفتي</button>' : ""}
    <button class="wide" id="back-bottom" style="margin-top:26px">→ رجوع</button>
  </main>`;
}

function shoppingHtml() {
  const rows = state.shopping.map((item) => `
    <div class="shop-row">
      <label><input type="checkbox" data-shop="${esc(item.id)}" ${item.done ? "checked" : ""}>
        <span class="${item.done ? "done-text" : ""}">${esc(item.text)}</span></label>
      <button class="del" data-shop-del="${esc(item.id)}" aria-label="حذف ${esc(item.text)}">🗑</button>
    </div>`).join("");
  return `<main class="page">
    <h1>قائمة التسوق</h1>
    <p style="color:var(--dim)">مقادير الوصفات اللي أضفتها، وأغراضك الخاصة. محفوظة على هاتفك.</p>
    <div class="add-row">
      <input id="shop-text" placeholder="أضف غرضاً… مثال: جوز، سماق، فليفلة حمرا" aria-label="غرض جديد">
      <button class="btn" id="shop-add">أضف</button>
    </div>
    <p class="error" id="shop-error"></p>
    ${state.shopping.length ? rows +
      '<button class="btn ghost" id="shop-clear" style="margin-top:16px">حذف اللي اشتريته</button>'
      : `<div class="empty"><div style="font-size:40px">🧺</div><p><b>القائمة فاضية</b></p>
         <p style="color:var(--dim)">افتح أي وصفة واضغط «أضف المقادير لقائمة التسوق».</p></div>`}
  </main>`;
}

function addHtml() {
  const cats = CATEGORIES.filter((c) => !["الكل", "المفضلة", "وصفاتي"].includes(c))
    .map((c) => `<option value="${esc(c)}" ${c === "الطبخ البيتي والشعبي" ? "selected" : ""}>${esc(c)}</option>`).join("");
  const methods = METHODS.filter((m) => m !== "الكل")
    .map((m) => `<option value="${esc(m)}" ${m === "على النار" ? "selected" : ""}>${esc(m)}</option>`).join("");
  return `<main class="page">
    <h1>أضف وصفتك</h1>
    <p style="color:var(--dim)">وصفة من عندك أو من عند الوالدة؟ احفظها هون وبتبقى بقسم «وصفاتي» على هاتفك.</p>
    <div class="field"><label for="f-name">اسم الوصفة *</label>
      <input id="f-name" placeholder="مثال: كبة حيلة على طريقة أمي"></div>
    <div class="two">
      <div class="field"><label for="f-cat">القسم</label><select id="f-cat">${cats}</select></div>
      <div class="field"><label for="f-method">طريقة الطبخ</label><select id="f-method">${methods}</select></div>
      <div class="field"><label for="f-time">الوقت</label>
        <input id="f-time" placeholder="مثال: ساعة ونصف"></div>
      <div class="field"><label for="f-servings">تكفي كم شخص؟</label>
        <input id="f-servings" type="number" min="1" max="50" value="4"></div>
    </div>
    <div class="field"><label for="f-ing">المقادير * <span style="color:var(--dim);font-weight:400">(كل مكوّن بسطر، مع الكمية)</span></label>
      <textarea id="f-ing" rows="6" placeholder="٢ كوب برغل ناعم&#10;٥٠٠ غ لحم مفروم&#10;١ بصلة"></textarea></div>
    <div class="field"><label for="f-steps">خطوات التحضير * <span style="color:var(--dim);font-weight:400">(كل خطوة بسطر)</span></label>
      <textarea id="f-steps" rows="6" placeholder="انقع البرغل واعصره&#10;اعجن مع اللحم والبصل&#10;شكّل واقْلِ حتى يذهب"></textarea></div>
    <div class="field"><label for="f-tip">سر النجاح أو ملاحظة</label>
      <textarea id="f-tip" rows="2" placeholder="مثال: العجينة الباردة ما بتتفكك بالقلي"></textarea></div>
    <p class="error" id="add-error"></p>
    <button class="wide" id="add-save">حفظ الوصفة</button>
  </main>`;
}

function installHtml() {
  const steps = [
    "افتح رابط التطبيق من متصفح Chrome على هاتف الأندرويد (مو من داخل تطبيق ثاني).",
    "استنى الصفحة تحمّل كاملة أول مرة وأنت متصل بالإنترنت، حتى تنحفظ الوصفات على هاتفك.",
    "اضغط زر «ثبّت التطبيق الآن» إذا ظهر تحت، أو من قائمة النقاط الثلاث ⋮ بأعلى Chrome اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».",
    "أكّد التثبيت، وبتظهر أيقونة «وصفات سورية» على شاشتك الرئيسية متل أي تطبيق.",
    "بعد التثبيت بيشتغل التطبيق من الأيقونة مباشرة، وكل الوصفات والمفضلة وقائمة التسوق بتفتح حتى بدون إنترنت."
  ];
  return `<main class="page">
    <h1>📲 تثبيت التطبيق على أندرويد</h1>
    <p style="color:var(--dim);line-height:1.95">هاد تطبيق ويب تقدّمي (PWA) منشور على GitHub Pages:
      بيُفتح رابطه من Chrome، ومن Chrome نفسه بتثبّته على هاتفك بدون متجر تطبيقات.</p>
    ${state.installed
      ? '<p style="background:var(--accent);color:var(--on-accent);border-radius:16px;padding:16px 20px;font-weight:800">تم تثبيت التطبيق على هاتفك. بالهنا والشفا!</p>'
      : state.installPrompt
        ? '<button class="wide" id="install-now">ثبّت التطبيق الآن</button>'
        : `<p style="border:1px solid var(--border);background:var(--surface);border-radius:16px;padding:16px 20px;line-height:1.9">
             زر التثبيت المباشر بيظهر بس لما تفتح رابط التطبيق المنشور من Chrome على الأندرويد.
             إذا ما ظهر، اتبع الخطوات اليدوية تحت من قائمة Chrome.</p>`}
    ${steps.map((s, i) => `<div class="step-card"><span class="num">${arNum(i + 1)}</span><span>${esc(s)}</span></div>`).join("")}
  </main>`;
}

function navHtml() {
  const pending = state.shopping.filter((i) => !i.done).length;
  const item = (view, icon, label, active, badge) => `
    <button data-nav="${view}" class="${active ? "active" : ""}">
      <span class="ic">${icon}</span>${label}
      ${badge ? `<span class="badge">${arNum(badge)}</span>` : ""}
    </button>`;
  return `<nav class="bottom" aria-label="التنقل الرئيسي"><div class="row">
    ${item("home", "🏠", "الرئيسية", state.view === "home" && state.cat !== "المفضلة")}
    ${item("favorites", "♥", "المفضلة", state.view === "home" && state.cat === "المفضلة")}
    ${item("shopping", "🧺", "التسوق", state.view === "shopping", pending)}
    ${item("add", "＋", "أضف وصفة", state.view === "add")}
    ${item("install", "📲", "التثبيت", state.view === "install")}
  </div></nav>`;
}

function render() {
  const app = document.getElementById("app");
  const selected = state.selectedId
    ? allRecipes().find((r) => r.id === state.selectedId) : null;
  let html;
  if (selected) html = detailHtml(selected);
  else if (state.view === "search") html = searchHtml();
  else if (state.view === "shopping") html = shoppingHtml();
  else if (state.view === "add") html = addHtml();
  else if (state.view === "install") html = installHtml();
  else html = homeHtml();
  app.innerHTML = html + navHtml() +
    (state.notice ? `<div class="notice" role="status">${esc(state.notice)}</div>` : "");
  bind(selected);
}

function openRecipe(id) {
  pushNav();
  state.selectedId = id; state.servings = null;
  state.checkedIng = new Set(); state.checkedSteps = new Set();
  stopTimer(); state.timerRemaining = null;
  render(); window.scrollTo({ top: 0 });
}
function stopTimer() {
  state.timerRunning = false;
  if (state.timerHandle) { clearInterval(state.timerHandle); state.timerHandle = null; }
}

function bind(selected) {
  document.querySelectorAll("[data-nav]").forEach((el) => {
    el.addEventListener("click", () => {
      const v = el.getAttribute("data-nav");
      const targetView = v === "favorites" ? "home" : v;
      const targetCat = v === "favorites" ? "المفضلة" : (v === "home" ? "الكل" : state.cat);
      if (state.selectedId || state.view !== targetView || state.cat !== targetCat) pushNav();
      state.selectedId = null;
      if (v === "favorites") { state.view = "home"; state.cat = "المفضلة"; }
      else { state.view = v; if (v === "home") state.cat = "الكل"; }
      render(); window.scrollTo({ top: 0 });
    });
  });
  document.querySelectorAll("[data-fav]").forEach((el) => {
    el.addEventListener("click", (e) => { e.stopPropagation(); toggleFav(el.getAttribute("data-fav")); });
  });
  document.querySelectorAll("[data-open]").forEach((el) => {
    el.addEventListener("click", () => openRecipe(el.getAttribute("data-open")));
  });
  document.querySelectorAll("[data-cat]").forEach((el) => {
    el.addEventListener("click", () => {
      const c = el.getAttribute("data-cat");
      if (c !== state.cat) pushNav();
      state.cat = c; state.visibleCount = 60; render();
      const anchor = document.getElementById("list-anchor");
      if (anchor) anchor.scrollIntoView({ behavior: "smooth" });
    });
  });
  document.querySelectorAll("[data-method]").forEach((el) => {
    el.addEventListener("click", () => { state.method = el.getAttribute("data-method"); state.visibleCount = 60; render(); });
  });
  const openSearch = document.getElementById("open-search");
  if (openSearch) openSearch.addEventListener("click", () => {
    pushNav();
    state.view = "search"; state.visibleCount = 60;
    render(); window.scrollTo({ top: 0 });
    const input = document.getElementById("search-input");
    if (input) input.focus();
  });
  const searchBack = document.getElementById("search-back");
  if (searchBack) searchBack.addEventListener("click", () => {
    if (!goBack()) { state.view = "home"; render(); window.scrollTo({ top: 0 }); }
  });
  const searchInput = document.getElementById("search-input");
  if (searchInput) {
    searchInput.addEventListener("input", () => {
      state.searchQuery = searchInput.value; state.visibleCount = 60;
      const pos = searchInput.selectionStart;
      render();
      const again = document.getElementById("search-input");
      if (again) { again.focus(); again.setSelectionRange(pos, pos); }
    });
  }
  document.querySelectorAll("[data-search-term]").forEach((el) => {
    el.addEventListener("click", () => {
      state.searchQuery = el.getAttribute("data-search-term");
      state.visibleCount = 60; render();
      const input = document.getElementById("search-input");
      if (input) input.focus();
    });
  });
  const clearSearch = document.getElementById("clear-search");
  if (clearSearch) clearSearch.addEventListener("click", () => {
    state.searchQuery = ""; state.visibleCount = 60; render();
    const input = document.getElementById("search-input");
    if (input) input.focus();
  });
  const backHome = document.getElementById("back-home");
  if (backHome) backHome.addEventListener("click", () => {
    if (!goBack()) {
      state.cat = "الكل"; state.visibleCount = 60; render();
      window.scrollTo({ top: 0 });
    }
  });
  const showMore = document.getElementById("show-more");
  if (showMore) showMore.addEventListener("click", () => { state.visibleCount += 60; render(); });
  const reset = document.getElementById("reset-filters");
  if (reset) reset.addEventListener("click", () => {
    state.query = ""; state.cat = "الكل"; state.method = "الكل"; state.visibleCount = 60; render();
  });

  if (selected) {
    document.querySelectorAll("#back, #back-bottom").forEach((back) => {
      back.addEventListener("click", () => {
        if (!goBack()) { state.selectedId = null; stopTimer(); render(); }
      });
    });
    const servings = state.servings === null ? selected.servings : state.servings;
    const minus = document.getElementById("serv-minus");
    const plus = document.getElementById("serv-plus");
    if (minus) minus.addEventListener("click", () => { state.servings = Math.max(1, servings - 1); render(); });
    if (plus) plus.addEventListener("click", () => { state.servings = Math.min(50, servings + 1); render(); });
    document.querySelectorAll("[data-ing]").forEach((el) => {
      el.addEventListener("change", () => {
        const i = Number(el.getAttribute("data-ing"));
        state.checkedIng.has(i) ? state.checkedIng.delete(i) : state.checkedIng.add(i);
        render();
      });
    });
    document.querySelectorAll("[data-step]").forEach((el) => {
      el.addEventListener("change", () => {
        const i = Number(el.getAttribute("data-step"));
        state.checkedSteps.has(i) ? state.checkedSteps.delete(i) : state.checkedSteps.add(i);
        render();
      });
    });
    const addShop = document.getElementById("add-shopping");
    if (addShop) addShop.addEventListener("click", () => {
      const factor = servings / selected.servings;
      const items = selected.ing.map((ing) => ({
        id: Date.now() + "-" + Math.random(),
        text: scaleText(ing, factor) + " — " + selected.name, done: false
      }));
      state.shopping = items.concat(state.shopping);
      save("wsft-shopping", state.shopping);
      notify("انضافت المقادير لقائمة التسوق");
    });
    document.querySelectorAll("[data-timer-set]").forEach((el) => {
      el.addEventListener("click", () => {
        stopTimer();
        state.timerMinutes = Number(el.getAttribute("data-timer-set"));
        state.timerRemaining = state.timerMinutes * 60;
        render();
      });
    });
    const tToggle = document.getElementById("timer-toggle");
    if (tToggle) tToggle.addEventListener("click", () => {
      if (state.timerRunning) { stopTimer(); render(); return; }
      if (state.timerRemaining === null || state.timerRemaining <= 0) {
        state.timerRemaining = state.timerMinutes * 60;
      }
      state.timerRunning = true;
      state.timerHandle = setInterval(() => {
        state.timerRemaining -= 1;
        if (state.timerRemaining <= 0) {
          state.timerRemaining = 0; stopTimer();
          try { navigator.vibrate && navigator.vibrate([300, 150, 300]); } catch (e) {}
        }
        render();
      }, 1000);
      render();
    });
    const tReset = document.getElementById("timer-reset");
    if (tReset) tReset.addEventListener("click", () => {
      stopTimer(); state.timerRemaining = null; render();
    });
    const del = document.getElementById("delete-custom");
    if (del) del.addEventListener("click", () => {
      state.custom = state.custom.filter((r) => r.id !== selected.id);
      save("wsft-custom", state.custom);
      state.selectedId = null; notify("انحذفت الوصفة");
    });
  }

  const shopAdd = document.getElementById("shop-add");
  if (shopAdd) {
    const doAdd = () => {
      const input = document.getElementById("shop-text");
      const err = document.getElementById("shop-error");
      if (!input.value.trim()) { err.textContent = "اكتب اسم الغرض أولاً"; return; }
      state.shopping.unshift({ id: String(Date.now()), text: input.value.trim(), done: false });
      save("wsft-shopping", state.shopping); render();
    };
    shopAdd.addEventListener("click", doAdd);
    document.getElementById("shop-text").addEventListener("keydown", (e) => {
      if (e.key === "Enter") doAdd();
    });
  }
  document.querySelectorAll("[data-shop]").forEach((el) => {
    el.addEventListener("change", () => {
      const id = el.getAttribute("data-shop");
      state.shopping = state.shopping.map((x) => x.id === id ? { ...x, done: !x.done } : x);
      save("wsft-shopping", state.shopping); render();
    });
  });
  document.querySelectorAll("[data-shop-del]").forEach((el) => {
    el.addEventListener("click", () => {
      const id = el.getAttribute("data-shop-del");
      state.shopping = state.shopping.filter((x) => x.id !== id);
      save("wsft-shopping", state.shopping); render();
    });
  });
  const shopClear = document.getElementById("shop-clear");
  if (shopClear) shopClear.addEventListener("click", () => {
    state.shopping = state.shopping.filter((x) => !x.done);
    save("wsft-shopping", state.shopping); render();
  });

  const addSave = document.getElementById("add-save");
  if (addSave) addSave.addEventListener("click", () => {
    const val = (id) => document.getElementById(id).value;
    const err = document.getElementById("add-error");
    if (!val("f-name").trim()) { err.textContent = "اكتب اسم الوصفة"; return; }
    if (!val("f-ing").trim()) { err.textContent = "اكتب المقادير، كل مكوّن بسطر"; return; }
    if (!val("f-steps").trim()) { err.textContent = "اكتب خطوات التحضير، كل خطوة بسطر"; return; }
    state.custom.unshift({
      id: "custom-" + Date.now(), name: val("f-name").trim(), cat: val("f-cat"),
      method: val("f-method"), time: val("f-time").trim() || "حسب الوصفة",
      servings: Math.max(1, Number(val("f-servings")) || 4), diff: "بيتية",
      desc: "وصفة من مطبخك، أضفتها بنفسك.",
      ing: val("f-ing").split("\n").map((s) => s.trim()).filter(Boolean),
      steps: val("f-steps").split("\n").map((s) => s.trim()).filter(Boolean),
      tip: val("f-tip").trim() || "بالهنا والشفا!", custom: true
    });
    save("wsft-custom", state.custom);
    state.view = "home"; state.cat = "وصفاتي";
    notify("انحفظت وصفتك بقسم وصفاتي");
  });

  const installNow = document.getElementById("install-now");
  if (installNow) installNow.addEventListener("click", async () => {
    if (state.installPrompt) await state.installPrompt.prompt();
  });
}

render();
