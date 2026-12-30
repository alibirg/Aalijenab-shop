// Aalijenab Decor Telegram shop bot — Cloudflare Workers (webhook) version.
//
// Port of the Python polling bot (shop-bot-prototype/fadehost-deploy/main.py).
// State lives in Workers KV (binding SHOP_KV), seeded from src/seed.js on
// first run. Secrets come from env: BOT_TOKEN, WEBHOOK_SECRET and the
// optional MINI_APP_URL / ADMIN_IDS. Never hard-code a real token here.
//
// Endpoints:
//   GET  /            health check
//   POST /webhook     Telegram updates (secret-token header required)
//   GET  /photo/<product_id>                   -> Telegram photo proxy (catalog file_ids only)
//   GET  /setup?key=<WEBHOOK_SECRET>            -> setWebhook to this origin
//   GET  /setup?key=<WEBHOOK_SECRET>&action=info   -> getWebhookInfo
//   GET  /setup?key=<WEBHOOK_SECRET>&action=delete -> deleteWebhook

import { SEED_CATALOG, SEED_ANNOUNCEMENT } from "./seed.js";

export const DEFAULT_MINI_APP_URL = "https://aalijenab-shop.ali-birg.workers.dev/";
export const DEFAULT_ADMIN_IDS = [8627142645, 966948939]; // Ali + Majid Bavarsad
const CHANNEL_ID = -1005816471108; // @AalijenabDecor
const TRACKING_URL = "https://tracking.post.ir";

const SETTING_FIELDS = {
  card_number: "💳 شماره کارت",
  card_holder: "👤 نام صاحب کارت",
  support_phone: "📞 تلفن پشتیبانی",
  whatsapp: "💬 واتساپ",
  shipping_cost: "🚚 هزینه ارسال (تومان)",
  free_shipping_threshold: "🎁 ارسال رایگان از (تومان)",
};
const NUMERIC_SETTING_FIELDS = ["shipping_cost", "free_shipping_threshold"];
const DEFAULT_SHIPPING_COST = 150000;
const DEFAULT_FREE_SHIPPING_THRESHOLD = 5000000;
const PAYMENT_METHODS = {
  card: "💳 کارت‌به‌کارت",
  cod: "💵 پرداخت هنگام تحویل",
};
const ORDER_STATUSES = {
  registered: "ثبت شد",
  confirmed: "تأیید شد",
  shipped: "ارسال شد",
  delivered: "تحویل شد",
  cancelled: "لغو شد",
};
const ORDER_STATUS_BUTTONS = [
  ["✅ تأیید", "confirmed"],
  ["🚚 ارسال شد", "shipped"],
  ["📦 تحویل شد", "delivered"],
  ["❌ لغو", "cancelled"],
];
const CATEGORY_ICONS = {
  chandelier: "💡", lamp: "🛋", painting: "🖼", clock: "🕰", statue: "🏺",
};
const DEFAULT_DISCOUNT_CODES = { WELCOME10: 10, AALI20: 20 };

const SUPPORT_TEXT =
  "📞 پشتیبانی عالی‌جناب دکور\n\n" +
  "راه‌های ارتباط:\n" +
  "📢 کانال تلگرام: @AalijenabDecor\n" +
  "🤖 ربات فروشگاه: @AalijenabDecorbot\n" +
  "برای پرسش درباره محصول یا سفارش، همین‌جا در ربات پیام بفرستید.\n\n" +
  "🕘 ساعات پاسخگویی: هر روز از ساعت ۹ تا ۲۱\n\n" +
  "🚚 قوانین ارسال و بازگشت:\n" +
  "• سفارش‌ها پس از ثبت و هماهنگی پرداخت، در سریع‌ترین زمان ممکن ارسال می‌شوند.\n" +
  "• هزینه و زمان ارسال پیش از پرداخت با مشتری هماهنگ می‌شود.\n" +
  "• در صورت آسیب‌دیدگی کالا هنگام تحویل، حداکثر تا ۴۸ ساعت با پشتیبانی در تماس باشید تا تعویض یا بازگشت انجام شود.\n" +
  "• کالای بازگشتی باید سالم و بدون استفاده باشد.\n\n" +
  "❓ سوالات متداول:\n" +
  "• چطور سفارش بدهم؟ محصول را به سبد اضافه کنید و ثبت سفارش را بزنید؛ برای هماهنگی با شما تماس می‌گیریم.\n" +
  "• پرداخت چطور است؟ پس از ثبت سفارش، کارت‌به‌کارت یا پرداخت هنگام تحویل با شما هماهنگ می‌شود.\n" +
  "• ارسال چقدر طول می‌کشد؟ به شهر مقصد بستگی دارد و پیش از پرداخت اعلام می‌شود.\n" +
  "• بازگشت کالا؟ اگر هنگام تحویل آسیب دیده باشد، تا ۴۸ ساعت اطلاع دهید تا تعویض یا بازگشت انجام شود.";

// Preset support auto-replies: [keywords, answer]. First match wins.
const AUTO_REPLIES = [
  [["ارسال", "پست", "تحویل"],
   "🚚 سفارش‌ها پس از ثبت و هماهنگی پرداخت در سریع‌ترین زمان ممکن ارسال می‌شوند. هزینه و زمان ارسال به شهر مقصد بستگی دارد و پیش از پرداخت با شما هماهنگ می‌شود."],
  [["پرداخت", "کارت", "حساب"],
   "💳 پرداخت کارت‌به‌کارت است و بعد از ثبت سفارش با شما هماهنگ می‌شود؛ پرداخت هنگام تحویل هم با هماهنگی قبلی ممکن است."],
  [["تخفیف", "کد"],
   "🎟 با کد تخفیف WELCOME10 می‌توانید ۱۰٪ تخفیف بگیرید؛ کد را در سبد خرید فروشگاه وارد و «اعمال» کنید."],
  [["پاسخگویی", "ساعت کاری"],
   "🕘 ساعات پاسخگویی پشتیبانی: هر روز از ساعت ۹ تا ۲۱."],
  [["قیمت", "چنده", "چند است"],
   "🏷 قیمت هر محصول در فروشگاه کنار عکسش نوشته شده است. از دکمه «ورود به فروشگاه» وارد شوید و دسته موردنظرتان را انتخاب کنید."],
  [["آدرس", "کجاست", "کجایید"],
   "📍 فروشگاه ما آنلاین و تلگرامی است؛ سفارش از همین ربات و کانال @AalijenabDecor انجام می‌شود."],
  [["ساعت", "باز"],
   "🕘 ساعات پاسخگویی پشتیبانی: هر روز از ساعت ۹ تا ۲۱."],
];

// ---------- small helpers ----------
const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
export function faNum(value) {
  return String(Math.trunc(Number(value) || 0))
    .replace(/\B(?=(\d{3})+(?!\d))/g, "٬")
    .replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)]);
}
export function toEnDigits(text) {
  return String(text ?? "")
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}
export function normalizeFa(text) {
  return String(text ?? "").toLowerCase()
    .replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/ة/g, "ه")
    .replace(/[آأإ]/g, "ا").replace(/ؤ/g, "و").replace(/ئ/g, "ی")
    .replace(/‌/g, " ")
    .replace(/[ً-ٰٟ]/g, "");
}
export function autoReply(text) {
  const norm = normalizeFa(text);
  const tokens = norm.match(/[^\s؟?.,!،؛:()«»]+/g) || [];
  for (const [keywords, answer] of AUTO_REPLIES) {
    for (const kw of keywords) {
      if (kw === "باز") {
        if (tokens.some((t) => ["باز", "بازه", "بازید", "بازین"].includes(t)
            || t.startsWith("بازید"))) return answer;
      } else if (norm.includes(normalizeFa(kw))) return answer;
    }
  }
  return null;
}
export function parseIntFa(text) {
  const digits = toEnDigits(text).replace(/[\s,٬]/g, "").replace("تومان", "");
  return /^\d+$/.test(digits) ? parseInt(digits, 10) : null;
}
export function normalizePhone(raw) {
  if (typeof raw !== "string") return null;
  let digits = toEnDigits(raw.trim()).replace(/[\s\-()]/g, "");
  if (digits.startsWith("+98")) digits = "0" + digits.slice(3);
  else if (digits.startsWith("0098")) digits = "0" + digits.slice(4);
  else if (digits.startsWith("98") && digits.length === 12) digits = "0" + digits.slice(2);
  return /^09\d{9}$/.test(digits) ? digits : null;
}
function priceText(p) { return `${faNum(p.price_toman)} تومان`; }
function oldPriceText(p) {
  const old = p.old_price, price = p.price_toman;
  if (typeof old === "number" && typeof price === "number" && old > price && price > 0) {
    const pct = Math.round((1 - price / old) * 100);
    return `قیمت قبل: ${faNum(old)} تومان (٪${faNum(pct)} تخفیف)`;
  }
  return "";
}
function stockOf(p) {
  const s = p?.stock;
  return typeof s === "number" && Number.isFinite(s) ? Math.max(0, Math.trunc(s)) : null;
}
function stockText(p) {
  const s = stockOf(p);
  if (s === null) return "";
  if (s <= 0) return "ناموجود";
  if (s <= 3) return `فقط ${faNum(s)} عدد مانده`;
  return "موجود";
}
export function orderStatusLabel(order) {
  const s = order?.status;
  if (Object.values(ORDER_STATUSES).includes(s)) return s;
  return ORDER_STATUSES[s] || ORDER_STATUSES.registered;
}
function formatCardNumber(card) {
  const digits = toEnDigits(card || "").replace(/\D/g, "");
  return digits.replace(/(.{4})/g, "$1 ").trim();
}
function tehranDateString(now = new Date()) {
  // en-CA gives YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
}
function clone(x) { return JSON.parse(JSON.stringify(x)); }

// ----- scheduling windows (announcement + discount codes) -----
// starts_at/ends_at are ISO UTC strings or null (= no bound). Legacy
// records without a window are always active.
export function inWindow(startsAt, endsAt, nowMs = Date.now()) {
  const start = startsAt ? Date.parse(startsAt) : null;
  const end = endsAt ? Date.parse(endsAt) : null;
  if (Number.isFinite(start) && nowMs < start) return false;
  if (Number.isFinite(end) && nowMs >= end) return false;
  return true;
}
export function windowStatus(startsAt, endsAt, nowMs = Date.now()) {
  const start = startsAt ? Date.parse(startsAt) : null;
  const end = endsAt ? Date.parse(endsAt) : null;
  if (Number.isFinite(start) && nowMs < start) return "scheduled";
  if (Number.isFinite(end) && nowMs >= end) return "expired";
  return "active";
}
export function formatTehran(iso) {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("fa-IR", {
      timeZone: "Asia/Tehran", dateStyle: "medium", timeStyle: "short",
    }).format(new Date(iso));
  } catch { return String(iso); }
}
export function windowText(startsAt, endsAt, nowMs = Date.now()) {
  const status = windowStatus(startsAt, endsAt, nowMs);
  const label = status === "scheduled" ? "⏳ زمان‌بندی‌شده"
    : status === "expired" ? "⌛ منقضی‌شده" : "✅ فعال";
  const parts = [label];
  if (startsAt) parts.push(`از ${formatTehran(startsAt)}`);
  if (endsAt) parts.push(`تا ${formatTehran(endsAt)}`);
  if (!startsAt && !endsAt) parts.push("بدون محدودیت زمانی");
  return parts.join(" | ");
}
// Parse "YYYY-MM-DD HH:mm" (or date only) as Asia/Tehran wall time.
// Iran has no DST (fixed UTC+3:30), so conversion is exact.
export function parseTehranDateTime(text) {
  const t = toEnDigits(String(text || "")).trim()
    .replace(/\//g, "-").replace("T", " ");
  const m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?$/);
  if (!m) return null;
  const [y, mo, d, h, mi] = [m[1], m[2], m[3], m[4] || 0, m[5] || 0]
    .map((x) => parseInt(x, 10));
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const utc = Date.UTC(y, mo - 1, d, h, mi) - (3 * 60 + 30) * 60 * 1000;
  // Reject overflow dates like 2026-02-31.
  const back = new Date(utc + (3 * 60 + 30) * 60 * 1000);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1
      || back.getUTCDate() !== d) return null;
  return new Date(utc).toISOString();
}
export function tomorrowTehranStartIso(nowMs = Date.now()) {
  const today = tehranDateString(new Date(nowMs)); // YYYY-MM-DD in Tehran
  const [y, mo, d] = today.split("-").map((x) => parseInt(x, 10));
  const tomorrowUtc = Date.UTC(y, mo - 1, d + 1) - (3 * 60 + 30) * 60 * 1000;
  return new Date(tomorrowUtc).toISOString();
}

// ---------- KV store ----------
// Keys: catalog, settings, announcement, reviews, orders, state.
// Everything is loaded once per request and dirty keys are written back
// at the end, mirroring the Python bot's JSON files.
const KV_KEYS = ["catalog", "settings", "announcement", "reviews", "orders", "state"];

export class Store {
  constructor(kv) {
    this.kv = kv;
    this.data = {};
    this.dirty = new Set();
  }
  async load() {
    const values = await Promise.all(
      KV_KEYS.map((k) => this.kv.get(k, "json").catch(() => null)));
    KV_KEYS.forEach((k, i) => { this.data[k] = values[i]; });
    if (!this.data.catalog || !Array.isArray(this.data.catalog.products)) {
      this.data.catalog = clone(SEED_CATALOG);
      this.dirty.add("catalog");
    }
    if (!this.data.announcement || typeof this.data.announcement !== "object") {
      this.data.announcement = clone(SEED_ANNOUNCEMENT);
      this.dirty.add("announcement");
    }
    if (!this.data.settings || typeof this.data.settings !== "object") this.data.settings = {};
    if (!Array.isArray(this.data.reviews)) this.data.reviews = [];
    if (!Array.isArray(this.data.orders)) this.data.orders = [];
    if (!this.data.state || typeof this.data.state !== "object") {
      this.data.state = { chats: {}, outbox: [], support_map: {}, seen_updates: [] };
    }
    const st = this.data.state;
    st.chats ||= {}; st.outbox ||= []; st.support_map ||= {}; st.seen_updates ||= [];
    st.channel_posts ||= []; // timed channel posts awaiting auto-delete
    return this;
  }
  get catalog() { return this.data.catalog; }
  get settings() { return this.data.settings; }
  get orders() { return this.data.orders; }
  get reviews() { return this.data.reviews; }
  get state() { return this.data.state; }
  touch(key) { this.dirty.add(key); }
  async persist() {
    const writes = [...this.dirty].map((k) =>
      this.kv.put(k, JSON.stringify(this.data[k])));
    this.dirty.clear();
    await Promise.all(writes);
  }
}

// ---------- bot ----------
export class ShopBot {
  constructor(env, store, fetchImpl = (...args) => fetch(...args)) {
    this.env = env;
    this.store = store;
    this.fetch = fetchImpl;
    this.token = (env.BOT_TOKEN || "").trim();
    this.miniAppUrl = (env.MINI_APP_URL || DEFAULT_MINI_APP_URL).trim();
    const fromEnv = String(env.ADMIN_IDS || "")
      .split(",").map((s) => parseInt(s.trim(), 10)).filter((n) => n > 0);
    this.adminIds = fromEnv.length ? [...new Set(fromEnv)] : [...DEFAULT_ADMIN_IDS];
  }
  isAdmin(chatId) { return this.adminIds.includes(chatId); }

  async api(method, payload = null, retries = 1) {
    let lastErr;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const res = await this.fetch(
          `https://api.telegram.org/bot${this.token}/${method}`,
          payload === null ? { method: "GET" } : {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
        const body = await res.json().catch(() => ({}));
        if (body.ok) return body.result;
        throw new Error(`${method} not ok: ${JSON.stringify(body).slice(0, 300)}`);
      } catch (err) {
        lastErr = err;
        if (attempt < retries && !String(err.message).includes("not ok")) continue;
        throw err;
      }
    }
    throw lastErr;
  }
  send(chatId, text, keyboard = null) {
    const payload = { chat_id: chatId, text };
    if (keyboard) payload.reply_markup = { inline_keyboard: keyboard };
    return this.api("sendMessage", payload);
  }
  async answerCallback(id, text = null) {
    const payload = { callback_query_id: id };
    if (text) payload.text = text;
    try { await this.api("answerCallbackQuery", payload, 0); } catch { /* stale */ }
  }
  async notifyAdmins(text, keyboard = null) {
    for (const aid of this.adminIds) await this.send(aid, text, keyboard);
  }

  // ----- state helpers -----
  chatState(chatId) {
    const chats = this.store.state.chats;
    if (!chats[String(chatId)]) {
      chats[String(chatId)] = {
        cart: {}, checkout: null, first_seen: null, last_seen: null,
        visit_count: 0, interaction_count: 0, active_days: [],
        last_update_id: null,
      };
    }
    const chat = chats[String(chatId)];
    chat.cart ||= {};
    this.store.touch("state");
    return chat;
  }
  trackVisit(chatId, updateId = null) {
    if (!Number.isInteger(chatId) || chatId <= 0) return;
    const chat = this.chatState(chatId);
    if (updateId !== null) {
      if (Number.isInteger(chat.last_update_id) && updateId <= chat.last_update_id) return;
      chat.last_update_id = updateId;
    }
    const today = tehranDateString();
    if (!chat.first_seen && !chat.legacy_user) chat.first_seen = new Date().toISOString();
    chat.last_seen = new Date().toISOString();
    chat.interaction_count = (chat.interaction_count || 0) + 1;
    const days = Array.isArray(chat.active_days) ? chat.active_days : [];
    if (!days.includes(today)) {
      days.push(today);
      chat.visit_count = (chat.visit_count || 0) + 1;
    }
    chat.active_days = [...new Set(days)].sort().slice(-366);
  }
  visitorStats() {
    const today = tehranDateString();
    const weekStart = tehranDateString(new Date(Date.now() - 6 * 864e5));
    const userIds = new Set();
    let newToday = 0, activeToday = 0, activeWeek = 0, visits = 0, interactions = 0;
    for (const [raw, chat] of Object.entries(this.store.state.chats)) {
      const cid = parseInt(raw, 10);
      if (!(cid > 0) || this.isAdmin(cid) || !chat || typeof chat !== "object") continue;
      userIds.add(cid);
      if (String(chat.first_seen || "").slice(0, 10) === today) newToday++;
      const days = (chat.active_days || []).filter((d) => typeof d === "string");
      if (days.includes(today)) activeToday++;
      if (days.some((d) => d >= weekStart && d <= today)) activeWeek++;
      visits += chat.visit_count || 0;
      interactions += chat.interaction_count || 0;
    }
    for (const order of this.store.orders) {
      const cid = order.chat_id;
      if (Number.isInteger(cid) && cid > 0 && !this.isAdmin(cid)) userIds.add(cid);
    }
    return { total_users: userIds.size, new_today: newToday,
             active_today: activeToday, active_week: activeWeek,
             visits, interactions };
  }

  // ----- catalog / settings -----
  category(id) { return (this.store.catalog.categories || []).find((c) => c.id === id) || null; }
  mainCategories() {
    const cats = this.store.catalog.categories || [];
    const ids = new Set(cats.map((c) => c.id));
    return cats.filter((c) => !c.parent_id || !ids.has(c.parent_id));
  }
  subcategories(parentId) {
    return (this.store.catalog.categories || []).filter((c) => c.parent_id === parentId);
  }
  categoryProductIds(categoryId, includeSubs = true) {
    const ids = new Set([categoryId]);
    if (includeSubs) for (const c of this.subcategories(categoryId)) ids.add(c.id);
    return ids;
  }
  product(id) { return (this.store.catalog.products || []).find((p) => p.id === id) || null; }
  announcementRaw() {
    const a = this.store.data.announcement;
    return a && a.text ? a : null;
  }
  announcement(nowMs = Date.now()) {
    const a = this.announcementRaw();
    if (!a || !a.active) return null;
    return inWindow(a.starts_at, a.ends_at, nowMs) ? String(a.text) : null;
  }
  saveAnnouncement(text, startsAt = null, endsAt = null) {
    this.store.data.announcement = { text, active: Boolean(text),
      starts_at: startsAt || null, ends_at: endsAt || null };
    this.store.touch("announcement");
  }
  cleanSettings() {
    const out = {};
    for (const k of Object.keys(SETTING_FIELDS)) {
      const v = this.store.settings[k];
      if (v === undefined) continue;
      if (NUMERIC_SETTING_FIELDS.includes(k)) {
        if (typeof v === "number" && v >= 0) out[k] = Math.trunc(v);
        else if (typeof v === "string" && parseIntFa(v) !== null) out[k] = parseIntFa(v);
      } else if (v && String(v).trim()) out[k] = String(v).trim();
    }
    return out;
  }
  saveSettings(data) {
    const clean = {};
    for (const [k, v] of Object.entries(data)) {
      if (!(k in SETTING_FIELDS) || v === null || v === "") continue;
      if (!NUMERIC_SETTING_FIELDS.includes(k) && !v) continue;
      clean[k] = v;
    }
    this.store.data.settings = clean;
    this.store.touch("settings");
  }
  shippingSettings() {
    const s = this.cleanSettings();
    return [s.shipping_cost ?? DEFAULT_SHIPPING_COST,
            s.free_shipping_threshold ?? DEFAULT_FREE_SHIPPING_THRESHOLD];
  }
  shippingFor(total) {
    const [cost, threshold] = this.shippingSettings();
    return cost <= 0 || threshold <= 0 || total >= threshold ? 0 : cost;
  }
  // All codes incl. scheduled/expired, normalized:
  // legacy number value -> {percent, starts_at:null, ends_at:null}.
  discountEntries() {
    const entries = {};
    for (const [code, pct] of Object.entries(DEFAULT_DISCOUNT_CODES)) {
      entries[code] = { percent: pct, starts_at: null, ends_at: null };
    }
    for (const [code, value] of Object.entries(this.store.catalog.discount_codes || {})) {
      const key = String(code).trim().toUpperCase();
      if (typeof value === "number" && value > 0 && value <= 90) {
        entries[key] = { percent: value, starts_at: null, ends_at: null };
      } else if (value && typeof value === "object"
          && typeof value.percent === "number"
          && value.percent > 0 && value.percent <= 90) {
        entries[key] = { percent: value.percent,
          starts_at: value.starts_at || null,
          ends_at: value.ends_at || null };
      }
    }
    return entries;
  }
  // Only codes valid right now (checkout enforcement).
  discountCodes(nowMs = Date.now()) {
    const codes = {};
    for (const [code, e] of Object.entries(this.discountEntries())) {
      if (inWindow(e.starts_at, e.ends_at, nowMs)) codes[code] = e.percent;
    }
    return codes;
  }
  async askScheduleStart(chatId, flow) {
    flow.step = "schedule_start";
    await this.send(chatId,
      "🗓 از کی فعال شود؟",
      [[{ text: "▶️ از الان", callback_data: "adm:sched:start:now" },
        { text: "🌅 از فردا", callback_data: "adm:sched:start:tomorrow" }],
       [{ text: "📅 تاریخ و ساعت دلخواه", callback_data: "adm:sched:start:custom" }],
       ShopBot.CANCEL_ROW]);
  }
  async askScheduleDuration(chatId, flow) {
    flow.step = "schedule_duration";
    await this.send(chatId,
      "🗓 تا کی فعال بماند؟",
      [[{ text: "۱ روز", callback_data: "adm:sched:dur:1" },
        { text: "۲ روز", callback_data: "adm:sched:dur:2" },
        { text: "۷ روز", callback_data: "adm:sched:dur:7" }],
       [{ text: "♾ بدون پایان", callback_data: "adm:sched:dur:0" },
        { text: "📅 تاریخ پایان دلخواه", callback_data: "adm:sched:dur:custom" }],
       ShopBot.CANCEL_ROW]);
  }
  async finishScheduled(chatId, flow, endsAt) {
    const data = flow.data;
    const startsAt = data.starts_at || null;
    this.setFlow(chatId, null);
    if (flow.type === "announce") {
      this.saveAnnouncement(data.text, startsAt, endsAt);
      await this.send(chatId,
        `📣 اعلان ثبت شد:\n${data.text}\n🗓 ${windowText(startsAt, endsAt)}\n` +
        "در بازه فعال، بالای پیام خوش‌آمد و در فروشگاه دیده می‌شود و بعدش خودکار برداشته می‌شود.",
        [[{ text: "📢 انتشار در کانال", callback_data: "adm:ann_post" }],
         [{ text: "🛠 پنل مدیریت", callback_data: "adm:menu" }]]);
    } else if (flow.type === "discount") {
      const catalog = this.store.catalog;
      catalog.discount_codes ||= {};
      catalog.discount_codes[data.code] = { percent: data.percent,
        starts_at: startsAt, ends_at: endsAt };
      this.store.touch("catalog");
      await this.send(chatId,
        `🎟 کد تخفیف ${data.code} با ٪${faNum(data.percent)} تخفیف ساخته شد ✅\n` +
        `🗓 ${windowText(startsAt, endsAt)}\n` +
        "اعتبارسنجی سمت ربات در همین بازه انجام می‌شود؛ کد جدید در صفحه فروشگاه پس از به‌روزرسانی بعدی مینی‌اپ هم قابل اعمال است.",
        [[{ text: "🛠 پنل مدیریت", callback_data: "adm:menu" }]]);
    }
  }
  productReviews(product) {
    const all = [...(product.reviews || []).filter((r) => r && typeof r === "object"),
                 ...this.store.reviews.filter((r) => r.product_id === product.id)];
    return all.filter((r) => typeof r.stars === "number" && r.stars >= 1 && r.stars <= 5);
  }
  starsText(product) {
    const reviews = this.productReviews(product);
    if (!reviews.length) return "";
    const avg = reviews.reduce((a, r) => a + r.stars, 0) / reviews.length;
    const full = Math.round(avg);
    const glyphs = "★".repeat(full) + "☆".repeat(5 - full);
    const avgFa = avg.toFixed(1).replace(".", "٫").replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)]);
    return `⭐ ${glyphs} ${avgFa} (${faNum(reviews.length)} نظر)`;
  }
  supportText() {
    let text = SUPPORT_TEXT;
    const s = this.cleanSettings();
    const extra = [];
    if (s.support_phone) extra.push(`📞 تلفن پشتیبانی: ${s.support_phone}`);
    if (s.whatsapp) extra.push(`💬 واتساپ: ${s.whatsapp}`);
    const [cost, threshold] = this.shippingSettings();
    if (cost > 0 && threshold > 0) {
      extra.push(`🚚 هزینه ارسال: ${faNum(cost)} تومان (برای سفارش‌های ${faNum(threshold)} تومان به بالا رایگان)`);
    } else if (cost > 0) extra.push(`🚚 هزینه ارسال: ${faNum(cost)} تومان`);
    else extra.push("🚚 ارسال رایگان است.");
    if (extra.length) text += "\n\n" + extra.join("\n");
    return text;
  }

  // ----- keyboards / views -----
  homeKeyboard(includeWebApp = false, chatId = null) {
    const rows = [];
    if (includeWebApp && this.miniAppUrl.startsWith("https://")) {
      rows.push([{ text: "🛍 ورود به فروشگاه", web_app: { url: this.miniAppUrl } }]);
    }
    let row = [];
    for (const cat of this.mainCategories()) {
      row.push({ text: `${CATEGORY_ICONS[cat.id] || "🛍"} ${cat.name}`,
                 callback_data: `cat:${cat.id}` });
      if (row.length === 2) { rows.push(row); row = []; }
    }
    if (row.length) rows.push(row);
    rows.push([{ text: "🛒 سبد خرید", callback_data: "cart" },
               { text: "📦 سفارش‌های من", callback_data: "myorders" }]);
    rows.push([{ text: "📞 پشتیبانی", callback_data: "support" }]);
    if (chatId !== null && this.isAdmin(chatId)) {
      rows.push([{ text: "🛠 پنل مدیریت", callback_data: "adm:menu" }]);
    }
    return rows;
  }
  static adminOrderKeyboard(orderId) {
    const buttons = ORDER_STATUS_BUTTONS.map(([label, code]) =>
      ({ text: label, callback_data: `ord:${orderId}:${code}` }));
    return [buttons.slice(0, 2), buttons.slice(2)];
  }
  async sendHome(chatId) {
    const shop = this.store.catalog.shop_name || "عالی‌جناب دکور";
    const ann = this.announcement();
    const prefix = ann ? `📣 ${ann}\n\n` : "";
    await this.send(chatId,
      prefix + `به فروشگاه ${shop} خوش آمدید ✨\n\nیک دسته را انتخاب کنید:`,
      this.homeKeyboard(true, chatId));
  }
  async sendSupport(chatId) {
    this.chatState(chatId).awaiting_support = true;
    await this.send(chatId, this.supportText() +
      "\n\n✍️ پیام‌تان را همین‌جا بنویسید، پشتیبانی جواب می‌دهد.", [
      [{ text: "📢 کانال تلگرام", url: "https://t.me/AalijenabDecor" }],
      [{ text: "🤖 ربات فروشگاه", url: "https://t.me/AalijenabDecorbot" }],
      [{ text: "⬅️ بازگشت", callback_data: "home" }],
    ]);
  }
  async sendCategory(chatId, categoryId, all = false) {
    const cat = this.category(categoryId);
    if (!cat) { await this.send(chatId, "این دسته پیدا نشد.", this.homeKeyboard()); return; }
    const subs = this.subcategories(categoryId);
    const back = cat.parent_id && this.category(cat.parent_id)
      ? { text: "⬅️ بازگشت", callback_data: `cat:${cat.parent_id}` }
      : { text: "⬅️ دسته‌ها", callback_data: "home" };
    if (subs.length && !all) {
      const rows = [[{ text: `✨ همه محصولات ${cat.name}`, callback_data: `catall:${categoryId}` }]];
      for (const sub of subs) {
        const count = (this.store.catalog.products || [])
          .filter((p) => p.category === sub.id).length;
        rows.push([{ text: `🛍 ${sub.name} (${faNum(count)})`,
                     callback_data: `cat:${sub.id}` }]);
      }
      rows.push([{ text: "🛒 سبد خرید", callback_data: "cart" }, back]);
      await this.send(chatId,
        `${CATEGORY_ICONS[categoryId] || "🛍"} ${cat.name}\n\nیک زیر‌دسته را انتخاب کنید:`, rows);
      return;
    }
    const ids = this.categoryProductIds(categoryId, all);
    const products = (this.store.catalog.products || []).filter((p) => ids.has(p.category));
    if (!products.length) {
      await this.send(chatId, `فعلاً محصولی در دسته «${cat.name}» نیست.`, [[back]]);
      return;
    }
    const rows = products.map((p) => [{
      text: `${p.name} — ${priceText(p)}${stockOf(p) === 0 ? " — ناموجود" : ""}`,
      callback_data: `prod:${p.id}`,
    }]);
    rows.push([{ text: "🛒 سبد خرید", callback_data: "cart" }, back]);
    await this.send(chatId,
      `${CATEGORY_ICONS[categoryId] || "🛍"} ${cat.name}\n\nیک محصول را انتخاب کنید:`, rows);
  }
  async sendProduct(chatId, productId) {
    const prod = this.product(productId);
    if (!prod) { await this.send(chatId, "این محصول پیدا نشد.", this.homeKeyboard()); return; }
    const lines = [`🛍 ${prod.name}`];
    if (prod.description) lines.push(prod.description);
    lines.push(`\n💰 قیمت: ${priceText(prod)}`);
    if (oldPriceText(prod)) lines.push(`🏷 ${oldPriceText(prod)}`);
    if (stockText(prod)) lines.push(`📦 وضعیت: ${stockText(prod)}`);
    if (this.starsText(prod)) lines.push(this.starsText(prod));
    const keyboard = [];
    if (stockOf(prod) !== 0) {
      keyboard.push([{ text: "➕ افزودن به سبد خرید", callback_data: `add:${prod.id}` }]);
    }
    keyboard.push([{ text: "🛒 سبد خرید", callback_data: "cart" },
                   { text: "⬅️ بازگشت", callback_data: `cat:${prod.category}` }]);
    const text = lines.join("\n");
    if (prod.telegram_video_file_id) {
      try {
        await this.api("sendVideo", { chat_id: chatId,
          video: prod.telegram_video_file_id, caption: text,
          supports_streaming: true,
          reply_markup: { inline_keyboard: keyboard } });
        return;
      } catch { /* fall through to photo */ }
    }
    if (prod.telegram_file_id) {
      try {
        await this.api("sendPhoto", { chat_id: chatId, photo: prod.telegram_file_id,
          caption: text, reply_markup: { inline_keyboard: keyboard } });
        return;
      } catch { /* fall through to URL photos */ }
    }
    let photos = (prod.photo_urls || []).filter(Boolean);
    if (!photos.length && prod.photo_url) photos = [prod.photo_url];
    if (photos.length > 1) {
      const media = photos.slice(0, 10).map((url) => ({ type: "photo", media: url }));
      media[0].caption = text;
      try {
        await this.api("sendMediaGroup", { chat_id: chatId, media });
        await this.send(chatId, "برای سفارش 👇", keyboard);
        return;
      } catch { photos = photos.slice(0, 1); }
    }
    if (photos.length) {
      try {
        await this.api("sendPhoto", { chat_id: chatId, photo: photos[0],
          caption: text, reply_markup: { inline_keyboard: keyboard } });
        return;
      } catch { /* text fallback */ }
    }
    await this.send(chatId, text, keyboard);
  }

  // ----- cart / checkout -----
  cartItems(chatId) {
    const cart = this.chatState(chatId).cart;
    const items = [];
    let total = 0;
    for (const [pid, qty] of Object.entries(cart)) {
      const prod = this.product(pid);
      if (!prod) continue;
      items.push([prod, qty]);
      total += prod.price_toman * qty;
    }
    return [items, total];
  }
  async sendCart(chatId) {
    const [items, total] = this.cartItems(chatId);
    if (!items.length) {
      await this.send(chatId, "🛒 سبد خرید شما خالی است.",
        [[{ text: "🛍 مشاهده دسته‌ها", callback_data: "home" }]]);
      return;
    }
    const lines = ["🛒 سبد خرید شما:\n"];
    for (const [prod, qty] of items) {
      lines.push(`• ${prod.name} × ${faNum(qty)} — ${faNum(prod.price_toman * qty)} تومان`);
    }
    const shipping = this.shippingFor(total);
    const [, threshold] = this.shippingSettings();
    lines.push(`\n💰 جمع کالاها: ${faNum(total)} تومان`);
    if (shipping) {
      lines.push(`🚚 هزینه ارسال: ${faNum(shipping)} تومان`);
      if (threshold > total) {
        lines.push(`🎁 ${faNum(threshold - total)} تومان دیگر خرید کنید تا ارسال رایگان شود.`);
      }
    } else lines.push("🚚 هزینه ارسال: رایگان 🎁");
    lines.push(`💰 مبلغ قابل پرداخت: ${faNum(total + shipping)} تومان`);
    await this.send(chatId, lines.join("\n"), [
      [{ text: "✅ ثبت سفارش", callback_data: "checkout" }],
      [{ text: "🛍 ادامه خرید", callback_data: "home" },
       { text: "🗑 خالی کردن سبد", callback_data: "clear" }],
    ]);
  }
  cartStockError(chatId) {
    for (const [prod, qty] of this.cartItems(chatId)[0]) {
      const stock = stockOf(prod);
      if (stock === null) continue;
      if (stock <= 0) return `محصول «${prod.name}» ناموجود است.`;
      if (qty > stock) return `موجودی «${prod.name}» کافی نیست؛ فقط ${faNum(stock)} عدد مانده است.`;
    }
    return null;
  }
  // Ledger-guarded stock change, same semantics as the Python bot:
  // decrement/restore happen at most once per order.
  adjustStock(orderId, items, direction) {
    const catalog = this.store.catalog;
    if (!catalog._stock_ledger || typeof catalog._stock_ledger !== "object") {
      catalog._stock_ledger = {};
    }
    const ledger = catalog._stock_ledger;
    const entry = ledger[orderId] && typeof ledger[orderId] === "object" ? ledger[orderId] : {};
    if (direction < 0 && entry.decremented && !entry.restored) return [true, null];
    if (direction > 0 && (entry.restored || !entry.decremented)) return [true, null];
    const products = Object.fromEntries(
      (catalog.products || []).map((p) => [p.id, p]));
    if (direction < 0) {
      for (const item of items) {
        const prod = products[item.id];
        if (!prod) return [false, "یکی از کالاها پیدا نشد."];
        const stock = stockOf(prod);
        if (stock !== null && (item.qty || 0) > stock) {
          return [false, `موجودی «${prod.name || ""}» کافی نیست؛ فقط ${faNum(stock)} عدد مانده است.`];
        }
      }
    }
    for (const item of items) {
      const prod = products[item.id];
      if (!prod || stockOf(prod) === null) continue;
      prod.stock = Math.max(0, stockOf(prod) + direction * (item.qty || 0));
    }
    if (direction < 0) { entry.decremented = true; delete entry.restored; }
    else entry.restored = true;
    ledger[orderId] = entry;
    while (Object.keys(ledger).length > 2000) delete ledger[Object.keys(ledger)[0]];
    this.store.touch("catalog");
    return [true, null];
  }
  async startCheckout(chatId) {
    if (!this.cartItems(chatId)[0].length) { await this.sendCart(chatId); return; }
    const error = this.cartStockError(chatId);
    if (error) {
      await this.send(chatId, `⚠️ ${error}`,
        [[{ text: "🛒 سبد خرید", callback_data: "cart" }]]);
      return;
    }
    const existing = this.chatState(chatId).checkout;
    if (existing && existing.step && existing.step !== "name") {
      // Resume an abandoned checkout where it left off (reminder button).
      existing.updated_at = new Date().toISOString();
      existing.reminder_sent = false;
      const prompts = {
        phone: "ادامه ثبت سفارش 🌹 شماره موبایل‌تان را بفرستید (مثلاً ۰۹۱۲…).\nبرای لغو: /cancel",
        address: "ادامه ثبت سفارش 🌹 آدرس کامل برای ارسال را بفرستید.\nبرای لغو: /cancel",
      };
      if (existing.step === "payment") await this.sendPaymentPrompt(chatId);
      else await this.send(chatId, prompts[existing.step]
        || "برای ثبت سفارش، نام و نام خانوادگی‌تان را بفرستید.\nبرای لغو: /cancel");
      return;
    }
    const nowIso = new Date().toISOString();
    this.chatState(chatId).checkout = { step: "name", data: {},
      started_at: nowIso, updated_at: nowIso, reminder_sent: false };
    await this.send(chatId,
      "برای ثبت سفارش، نام و نام خانوادگی‌تان را بفرستید.\nبرای لغو: /cancel");
  }
  async handleCheckoutText(chatId, text) {
    const checkout = this.chatState(chatId).checkout;
    checkout.updated_at = new Date().toISOString();
    checkout.reminder_sent = false; // active again: a later abandon may remind once
    const { step, data } = checkout;
    if (step === "name") {
      if (text.length < 2) { await this.send(chatId, "نام را کامل بفرستید."); return; }
      data.name = text; checkout.step = "phone";
      await this.send(chatId, "شماره موبایل‌تان را بفرستید (مثلاً ۰۹۱۲…).");
    } else if (step === "phone") {
      const digits = toEnDigits(text).replace(/[\s\-()]/g, "");
      if (!/^\+?\d{10,15}$/.test(digits)) {
        await this.send(chatId, "شماره معتبر نیست؛ دوباره بفرستید."); return;
      }
      data.phone = digits; checkout.step = "address";
      await this.send(chatId, "آدرس کامل برای ارسال را بفرستید.");
    } else if (step === "address") {
      if (text.length < 8) { await this.send(chatId, "آدرس را کامل‌تر بفرستید."); return; }
      data.address = text; checkout.step = "payment";
      await this.sendPaymentPrompt(chatId);
    } else if (step === "payment") {
      await this.sendPaymentPrompt(chatId);
    }
  }
  sendPaymentPrompt(chatId) {
    return this.send(chatId, "روش پرداخت را انتخاب کنید:", [
      [{ text: PAYMENT_METHODS.card, callback_data: "pay:card" }],
      [{ text: PAYMENT_METHODS.cod, callback_data: "pay:cod" }],
    ]);
  }
  async finishOrder(chatId, updateId) {
    const chat = this.chatState(chatId);
    const [items, total] = this.cartItems(chatId);
    if (!items.length) { chat.checkout = null; await this.sendCart(chatId); return; }
    const error = this.cartStockError(chatId);
    if (error) {
      chat.checkout = null;
      await this.send(chatId, `⚠️ سفارش ثبت نشد: ${error}`,
        [[{ text: "🛒 سبد خرید", callback_data: "cart" }]]);
      return;
    }
    const customer = { ...chat.checkout.data };
    let paymentMethod = customer.payment_method || "card";
    delete customer.payment_method;
    if (!(paymentMethod in PAYMENT_METHODS)) paymentMethod = "card";
    const order = {
      order_id: `ord-${chatId}-${updateId}`,
      created_at: new Date().toISOString(),
      chat_id: chatId,
      customer,
      payment_method: paymentMethod,
      items: items.map(([p, qty]) => ({ id: p.id, name: p.name, qty, price_toman: p.price_toman })),
      subtotal_toman: total,
      discount_code: null, discount_percent: null, discount_amount_toman: 0,
      shipping_toman: this.shippingFor(total),
      total_toman: total + this.shippingFor(total),
      status: ORDER_STATUSES.registered,
      source: "bot",
    };
    if (await this.recordOrder(chatId, order)) {
      chat.cart = {}; chat.checkout = null;
    } else {
      chat.checkout = null;
      await this.send(chatId, "⚠️ سفارش ثبت نشد: موجودی یکی از کالاها کافی نیست.",
        [[{ text: "🛒 سبد خرید", callback_data: "cart" }]]);
    }
  }

  // ----- abandoned checkout reminder (called by Cron Trigger) -----
  // One gentle reminder per abandoned in-bot checkout: checkout started,
  // cart still has items, no activity for ABANDONED_AFTER_MS, not older
  // than a week, never to admins. Completed/cancelled checkouts have
  // checkout=null, so they are naturally excluded.
  async sendAbandonedReminders(nowMs = Date.now()) {
    const ABANDONED_AFTER_MS = 3 * 3600 * 1000;
    const MAX_AGE_MS = 7 * 24 * 3600 * 1000;
    let sent = 0;
    for (const [raw, chat] of Object.entries(this.store.state.chats)) {
      const chatId = parseInt(raw, 10);
      if (!(chatId > 0) || this.isAdmin(chatId) || !chat?.checkout) continue;
      if (chat.checkout.reminder_sent) continue;
      const stamp = Date.parse(chat.checkout.updated_at
        || chat.checkout.started_at || "");
      if (!Number.isFinite(stamp)) {
        // Legacy checkout without timestamps: start the clock now instead
        // of reminding immediately.
        chat.checkout.started_at = new Date(nowMs).toISOString();
        chat.checkout.updated_at = chat.checkout.started_at;
        this.store.touch("state");
        continue;
      }
      const idle = nowMs - stamp;
      if (idle < ABANDONED_AFTER_MS || idle > MAX_AGE_MS) continue;
      const [items, total] = this.cartItems(chatId);
      if (!items.length) continue;
      const lines = items.map(([prod, qty]) =>
        `• ${prod.name} × ${faNum(qty)}`).join("\n");
      try {
        await this.send(chatId,
          `🛒 سبد خریدتان منتظر شماست!\n${lines}\n💰 جمع کالاها: ${faNum(total)} تومان\n` +
          "ثبت سفارش نیمه‌کاره مانده؛ هر وقت آماده بودید ادامه دهید. 🌹",
          [[{ text: "✅ ادامه ثبت سفارش", callback_data: "checkout" }],
           [{ text: "🛍 مشاهده فروشگاه", web_app: { url: this.miniAppUrl } }],
           [{ text: "🗑 خالی کردن سبد", callback_data: "clear" }]]);
        chat.checkout.reminder_sent = true;
        chat.checkout.reminder_at = new Date(nowMs).toISOString();
        this.store.touch("state");
        sent++;
      } catch (err) {
        console.error("abandoned reminder failed for", chatId, err);
      }
    }
    return sent;
  }

  // ----- orders -----
  async recordOrder(chatId, order) {
    const orderId = order.order_id;
    const total = order.total_toman;
    order.status = orderStatusLabel(order);
    if (!this.store.orders.some((o) => o.order_id === orderId)) {
      const [ok] = this.adjustStock(orderId, order.items, -1);
      if (!ok) return false;
      order.stock_decremented = true;
      order.stock_restored = false;
      this.store.orders.push(order);
      this.store.touch("orders");
    }
    const itemLines = order.items.map((i) =>
      `• ${i.name} × ${faNum(i.qty)} — ${faNum(i.price_toman * i.qty)} تومان`).join("\n");
    const discountAmount = order.discount_amount_toman || 0;
    const shipping = order.shipping_toman || 0;
    const money = [`💰 جمع کالاها: ${faNum(order.subtotal_toman ?? total)} تومان`];
    if (discountAmount && order.discount_code) {
      money.push(`🎟 تخفیف (${order.discount_code}، ٪${faNum(order.discount_percent || 0)}): −${faNum(discountAmount)} تومان`);
    }
    money.push("🚚 هزینه ارسال: " + (shipping ? `${faNum(shipping)} تومان` : "رایگان 🎁"));
    money.push(`💰 مبلغ قابل پرداخت: ${faNum(total)} تومان`);
    const moneyLines = money.join("\n");
    let paymentMethod = order.payment_method;
    if (!(paymentMethod in PAYMENT_METHODS)) paymentMethod = "card";
    const paymentLabel = PAYMENT_METHODS[paymentMethod];
    let paymentNote;
    if (paymentMethod === "card") {
      const s = this.cleanSettings();
      if (s.card_number) {
        paymentNote = `💳 شماره کارت: ${formatCardNumber(s.card_number)}`;
        if (s.card_holder) paymentNote += ` به نام ${s.card_holder}`;
        paymentNote += "\n📷 پس از پرداخت، عکس رسید را همین‌جا بفرستید.";
      } else {
        paymentNote = "شماره کارت بعد از تأیید سفارش ارسال می‌شود.\n📷 پس از پرداخت، عکس رسید را همین‌جا بفرستید.";
      }
    } else paymentNote = "مبلغ هنگام تحویل پرداخت می‌شود.";
    const customerText =
      "✅ سفارش شما ثبت شد. ممنون از خریدتان!\n\n" +
      `${itemLines}\n\n${moneyLines}\n` +
      `روش پرداخت: ${paymentLabel}\n${paymentNote}\n` +
      `🆔 شماره سفارش: ${orderId}\n` +
      "به‌زودی برای هماهنگی ارسال با شما تماس می‌گیریم.";
    const c = order.customer || {};
    let extra = "";
    if (c.postal_code) extra += `\n📮 کد پستی: ${c.postal_code}`;
    if (c.lat !== null && c.lat !== undefined && c.lng !== null && c.lng !== undefined) {
      extra += `\n🗺 مکان: https://maps.google.com/?q=${c.lat},${c.lng}`;
    }
    const adminText =
      "🛎 سفارش جدید — عالی‌جناب دکور\n\n" +
      `${itemLines}\n\n${moneyLines}\n` +
      `روش پرداخت: ${paymentLabel}\n\n` +
      `👤 ${c.name || ""}\n📱 ${c.phone || ""}\n📍 ${c.address || ""}${extra}\n🆔 ${orderId}`;
    // Outbox persisted in KV state; flushed now and retried on later updates.
    const outbox = this.store.state.outbox;
    outbox.push({ chat_id: chatId, text: customerText, kind: "customer", order_id: orderId });
    for (const aid of this.adminIds) {
      outbox.push({ chat_id: aid, text: adminText, kind: "admin", order_id: orderId,
                    keyboard: ShopBot.adminOrderKeyboard(orderId) });
    }
    if (paymentMethod === "card") {
      this.chatState(chatId).awaiting_receipt_order_id = orderId;
    }
    this.store.touch("state");
    await this.flushOutbox();
    return true;
  }
  async flushOutbox() {
    const outbox = this.store.state.outbox;
    while (outbox.length) {
      const entry = outbox[0];
      const keyboard = entry.keyboard ||
        (entry.kind === "customer"
          ? [[{ text: "🛍 ادامه خرید", callback_data: "home" }]] : null);
      try {
        await this.send(entry.chat_id, entry.text, keyboard);
      } catch {
        break; // keep queued; retried on the next update
      }
      outbox.shift();
      this.store.touch("state");
    }
  }

  // ----- mini-app (web_app_data) orders -----
  async handleWebAppData(chatId, rawData, updateId) {
    const fail = async (message) => {
      await this.send(chatId, `⚠️ سفارش ثبت نشد: ${message}\nلطفاً دوباره از فروشگاه تلاش کنید.`,
        [[{ text: "🛍 مشاهده دسته‌ها", callback_data: "home" }]]);
    };
    let data;
    try { data = typeof rawData === "string" ? JSON.parse(rawData) : rawData; }
    catch { return fail("اطلاعات سفارش خوانا نیست."); }
    if (!data || typeof data !== "object" || data.type !== "order") {
      return fail("نوع سفارش معتبر نیست.");
    }
    if (!Array.isArray(data.items) || !data.items.length) return fail("سبد خرید خالی است.");
    const quantities = {};
    for (const entry of data.items) {
      if (!entry || typeof entry !== "object") return fail("اطلاعات کالا معتبر نیست.");
      const { id: pid, qty } = entry;
      if (typeof pid !== "string" || !Number.isInteger(qty) || qty < 1 || qty > 99) {
        return fail("تعداد کالا معتبر نیست.");
      }
      if (!this.product(pid)) return fail("یکی از کالاها پیدا نشد.");
      quantities[pid] = (quantities[pid] || 0) + qty;
      if (quantities[pid] > 99) return fail("تعداد کالا معتبر نیست.");
    }
    for (const [pid, qty] of Object.entries(quantities)) {
      const prod = this.product(pid);
      const stock = stockOf(prod);
      if (stock === null) continue;
      if (stock <= 0) return fail(`محصول «${prod.name}» ناموجود است.`);
      if (qty > stock) {
        return fail(`موجودی «${prod.name}» کافی نیست؛ فقط ${faNum(stock)} عدد مانده است.`);
      }
    }
    if (typeof data.name !== "string" || data.name.trim().length < 2) {
      return fail("نام را کامل وارد کنید.");
    }
    const phone = normalizePhone(data.phone);
    if (!phone) return fail("شماره موبایل معتبر نیست.");
    if (typeof data.address !== "string" || !data.address.trim()) {
      return fail("آدرس را وارد کنید.");
    }
    let postal = data.postal_code;
    if (postal === null || postal === undefined
        || (typeof postal === "string" && !postal.trim())) postal = null;
    else if (typeof postal === "string" || typeof postal === "number") {
      postal = toEnDigits(String(postal).trim()).replace(/[\s\-]/g, "");
      if (!/^\d{10}$/.test(postal)) return fail("کد پستی باید ۱۰ رقم باشد.");
    } else return fail("کد پستی باید ۱۰ رقم باشد.");
    let { lat, lng } = data;
    if (lat === null || lat === undefined) { lat = null; lng = null; }
    else if (typeof lat !== "number" || typeof lng !== "number"
             || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return fail("مکان روی نقشه معتبر نیست.");
    } else {
      lat = Math.round(lat * 1e6) / 1e6;
      lng = Math.round(lng * 1e6) / 1e6;
    }
    let discountCode = null, discountPct = 0;
    const rawCode = data.discount_code;
    if (rawCode === null || rawCode === undefined
        || (typeof rawCode === "string" && !rawCode.trim())) { /* none */ }
    else if (typeof rawCode === "string"
             && rawCode.trim().toUpperCase() in this.discountCodes()) {
      discountCode = rawCode.trim().toUpperCase();
      discountPct = this.discountCodes()[discountCode];
    } else if (typeof rawCode === "string"
        && this.discountEntries()[rawCode.trim().toUpperCase()]) {
      const e = this.discountEntries()[rawCode.trim().toUpperCase()];
      return fail(windowStatus(e.starts_at, e.ends_at) === "scheduled"
        ? "این کد تخفیف هنوز فعال نشده است؛ بدون کد یا با کد دیگری سفارش دهید."
        : "این کد تخفیف منقضی شده است؛ بدون کد یا با کد دیگری سفارش دهید.");
    } else return fail("کد تخفیف معتبر نیست.");
    let paymentMethod = "card";
    const rawPayment = data.payment_method;
    if (rawPayment === null || rawPayment === undefined
        || (typeof rawPayment === "string" && !rawPayment.trim())) { /* default */ }
    else if (typeof rawPayment === "string"
             && rawPayment.trim().toLowerCase() in PAYMENT_METHODS) {
      paymentMethod = rawPayment.trim().toLowerCase();
    } else return fail("روش پرداخت معتبر نیست.");

    const items = [];
    let subtotal = 0;
    for (const [pid, qty] of Object.entries(quantities)) {
      const prod = this.product(pid);
      items.push({ id: prod.id, name: prod.name, qty, price_toman: prod.price_toman });
      subtotal += prod.price_toman * qty;
    }
    // Totals always recomputed server-side; client total is ignored.
    const discountAmount = discountCode ? Math.round(subtotal * discountPct / 100) : 0;
    const merchandise = subtotal - discountAmount;
    const shipping = this.shippingFor(merchandise);
    const order = {
      order_id: `ord-${chatId}-${updateId}`,
      created_at: new Date().toISOString(),
      chat_id: chatId,
      customer: { name: data.name.trim(), phone, address: data.address.trim(),
                  postal_code: postal, lat, lng },
      items,
      payment_method: paymentMethod,
      subtotal_toman: subtotal,
      discount_code: discountCode,
      discount_percent: discountPct || null,
      discount_amount_toman: discountAmount,
      shipping_toman: shipping,
      total_toman: merchandise + shipping,
      status: ORDER_STATUSES.registered,
      source: "mini_app",
    };
    if (!(await this.recordOrder(chatId, order))) {
      return fail("موجودی یکی از کالاها کافی نیست.");
    }
  }

  // ----- order tracking / status -----
  updateOrderStatus(orderId, statusCode = null, fields = null) {
    const order = this.store.orders.find((o) => o.order_id === orderId);
    if (!order) return null;
    const label = statusCode ? ORDER_STATUSES[statusCode] : null;
    if (label) {
      const previous = orderStatusLabel(order);
      const cancelled = ORDER_STATUSES.cancelled;
      if (label === cancelled && previous !== cancelled
          && order.stock_decremented && !order.stock_restored) {
        this.adjustStock(orderId, order.items || [], +1);
        order.stock_restored = true;
      } else if (previous === cancelled && label !== cancelled && order.stock_restored) {
        const [ok] = this.adjustStock(orderId, order.items || [], -1);
        if (!ok) return null;
        order.stock_restored = false;
      }
      order.status = label;
    }
    if (fields) Object.assign(order, fields);
    this.store.touch("orders");
    return order;
  }
  async sendMyOrders(chatId) {
    const mine = this.store.orders
      .filter((o) => String(o.chat_id) === String(chatId)).slice(-5);
    if (!mine.length) {
      await this.send(chatId, "📦 هنوز سفارشی ثبت نکرده‌اید.",
        [[{ text: "⬅️ بازگشت", callback_data: "home" }]]);
      return;
    }
    const blocks = [...mine].reverse().map((order) => {
      const items = (order.items || [])
        .map((i) => `${i.name || ""} × ${faNum(i.qty || 0)}`).join("، ");
      const ship = order.shipping_toman;
      const shipLine = typeof ship === "number"
        ? `\n🚚 هزینه ارسال: ${ship ? `${faNum(ship)} تومان` : "رایگان"}` : "";
      const payLine = order.payment_confirmed ? "\n✅ پرداخت تأیید شده است." : "";
      const trackLine = order.tracking_code
        ? `\n📮 کد رهگیری پستی: ${order.tracking_code}\n🔗 پیگیری: ${TRACKING_URL}` : "";
      return `🆔 ${order.order_id || ""}\n🛍 ${items}\n` +
        `💰 مبلغ کل: ${faNum(order.total_toman || 0)} تومان${shipLine}\n` +
        `📌 وضعیت: ${orderStatusLabel(order)}${payLine}${trackLine}`;
    });
    await this.send(chatId, "📦 سفارش‌های من\n\n" + blocks.join("\n\n"),
      [[{ text: "⬅️ بازگشت", callback_data: "home" }]]);
  }
  async handleOrderStatusCallback(callback, chatId, data) {
    if (!this.isAdmin(chatId)) {
      await this.answerCallback(callback.id,
        "فقط مدیر فروشگاه می‌تواند وضعیت سفارش را تغییر دهد.");
      return;
    }
    const parts = data.split(":");
    if (parts.length !== 3 || !(parts[2] in ORDER_STATUSES)) {
      await this.answerCallback(callback.id, "وضعیت معتبر نیست.");
      return;
    }
    const [, orderId, statusCode] = parts;
    const existing = this.store.orders.find((o) => o.order_id === orderId);
    if (!existing) { await this.answerCallback(callback.id, "سفارش پیدا نشد."); return; }
    if (statusCode === "shipped") {
      await this.answerCallback(callback.id, "کد رهگیری را بفرستید");
      this.setFlow(chatId, { type: "tracking", step: "code", data: { order_id: orderId } });
      await this.send(chatId,
        `🚚 سفارش ${orderId}\nکد رهگیری پستی را بفرستید تا برای مشتری ارسال شود.\nاگر کد رهگیری ندارد، «-» بفرستید.`,
        [ShopBot.CANCEL_ROW]);
      return;
    }
    const previous = orderStatusLabel(existing);
    const order = this.updateOrderStatus(orderId, statusCode);
    if (!order) { await this.answerCallback(callback.id, "سفارش پیدا نشد."); return; }
    const label = ORDER_STATUSES[statusCode];
    await this.answerCallback(callback.id, `وضعیت: ${label}`);
    if (order.chat_id !== null && order.chat_id !== undefined) {
      await this.send(order.chat_id, `وضعیت سفارش ${orderId}: ${label}`);
      if (statusCode === "delivered" && previous !== ORDER_STATUSES.delivered) {
        await this.askReview(order.chat_id, order);
      }
    }
    await this.send(chatId, `وضعیت سفارش ${orderId} به «${label}» تغییر کرد ✅`,
      ShopBot.adminOrderKeyboard(orderId));
  }

  // ----- reviews after delivery -----
  async askReview(chatId, order) {
    const reviewed = new Set(this.store.reviews.map((r) => `${r.order_id}|${r.product_id}`));
    const items = [];
    for (const item of order.items || []) {
      if (item.id && !items.includes(item.id)
          && !reviewed.has(`${order.order_id}|${item.id}`)) items.push(item.id);
    }
    if (!items.length) return;
    this.chatState(chatId).pending_review = { order_id: order.order_id, items, index: 0 };
    await this.sendReviewPrompt(chatId);
  }
  async sendReviewPrompt(chatId) {
    const chat = this.chatState(chatId);
    const pending = chat.pending_review;
    if (!pending || (pending.index || 0) >= pending.items.length) {
      chat.pending_review = null;
      return;
    }
    const productId = pending.items[pending.index];
    const prod = this.product(productId);
    const name = prod ? prod.name : productId;
    const starsRow = [1, 2, 3, 4, 5].map((n) => ({
      text: `${faNum(n)} ⭐`,
      callback_data: `rate:${pending.order_id}:${productId}:${n}`,
    }));
    await this.send(chatId,
      `🙏 سفارش‌تان تحویل شد. از «${name}» چقدر راضی بودید؟\nبا ستاره‌ها امتیاز بدهید:`,
      [starsRow,
       [{ text: "⏭ رد کردن", callback_data: `revskip:${pending.order_id}:${productId}` }]]);
  }
  async finishReview(chatId, text) {
    const chat = this.chatState(chatId);
    const pending = chat.pending_review || {};
    const rating = pending.rating;
    if (!rating) return false;
    delete pending.rating;
    const orderId = pending.order_id;
    const productId = pending.items[pending.index];
    const order = this.store.orders.find((o) => o.order_id === orderId);
    const name = order?.customer?.name || "مشتری";
    const review = {
      product_id: productId, order_id: orderId, chat_id: chatId, name,
      stars: rating, text: String(text || "").trim().slice(0, 500),
      created_at: new Date().toISOString(), source: "customer",
    };
    this.store.reviews.push(review);
    this.store.touch("reviews");
    const prod = this.product(productId);
    const pname = prod ? prod.name : productId;
    await this.notifyAdmins(
      `⭐ نظر جدید مشتری\n🛍 ${pname}\n${"★".repeat(rating)}${"☆".repeat(5 - rating)} ` +
      `(${faNum(rating)} از ۵) — ${name}` +
      (review.text ? `\n💬 ${review.text}` : "") +
      "\nدر فروشگاه (مینی‌اپ) پس از به‌روزرسانی بعدی دیده می‌شود.");
    pending.index = (pending.index || 0) + 1;
    chat.pending_review = pending;
    if (pending.index < pending.items.length) {
      await this.send(chatId, "ممنون از نظرتان 🙏");
      await this.sendReviewPrompt(chatId);
    } else {
      chat.pending_review = null;
      await this.send(chatId, "ممنون از نظرتان 🙏⭐");
    }
    return true;
  }
  async handleReviewCallback(callback, chatId, data) {
    const parts = data.split(":");
    const chat = this.chatState(chatId);
    const pending = chat.pending_review || {};
    if (parts.length < 3 || pending.order_id !== parts[1] || !pending.items?.length
        || pending.items[pending.index || 0] !== parts[2]) {
      await this.answerCallback(callback.id, "این نظر قبلاً ثبت شده است.");
      return;
    }
    if (parts[0] === "revskip") {
      await this.answerCallback(callback.id, "رد شد");
      delete pending.rating;
      pending.index = (pending.index || 0) + 1;
      chat.pending_review = pending;
      await this.sendReviewPrompt(chatId);
      return;
    }
    if (parts[0] === "revtextskip") {
      await this.answerCallback(callback.id, "ثبت شد ⭐");
      await this.finishReview(chatId, "");
      return;
    }
    const stars = parseInt(parts[3], 10);
    if (!(stars >= 1 && stars <= 5)) {
      await this.answerCallback(callback.id, "امتیاز معتبر نیست.");
      return;
    }
    pending.rating = stars;
    chat.pending_review = pending;
    await this.answerCallback(callback.id, `${faNum(stars)} ستاره ثبت شد ⭐`);
    await this.send(chatId,
      "اگر دوست دارید، نظرتان را همین‌جا بنویسید ✍️\nیا «ثبت بدون متن» را بزنید.",
      [[{ text: "✅ ثبت بدون متن", callback_data: `revtextskip:${parts[1]}:${parts[2]}` }]]);
  }

  // ----- payment receipt -----
  recentCardOrder(chatId) {
    const awaiting = this.chatState(chatId).awaiting_receipt_order_id;
    const orders = this.store.orders.filter((o) =>
      String(o.chat_id) === String(chatId)
      && (o.payment_method || "card") === "card"
      && !o.payment_confirmed
      && orderStatusLabel(o) !== ORDER_STATUSES.cancelled);
    if (awaiting) {
      const found = orders.find((o) => o.order_id === awaiting);
      if (found) return found;
    }
    return orders.length ? orders[orders.length - 1] : null;
  }
  async handleReceiptPhoto(message, chatId, fileId) {
    const order = this.recentCardOrder(chatId);
    const caption = (message.caption || "").trim();
    const sender = message.from || {};
    const name = [sender.first_name, sender.last_name].filter(Boolean).join(" ") || "مشتری";
    const who = sender.username ? `${name} (@${sender.username}, ${chatId})`
                                 : `${name} (${chatId})`;
    if (!order) {
      for (const aid of this.adminIds) {
        await this.api("sendPhoto", { chat_id: aid, photo: fileId,
          caption: `📷 عکس از ${who}` + (caption ? `\n${caption}` : "") });
      }
      await this.send(chatId, "عکس‌تان رسید، به‌زودی جواب می‌دهیم ✅");
      return;
    }
    const orderId = order.order_id;
    this.updateOrderStatus(orderId, null, {
      receipt_file_id: fileId, receipt_received_at: new Date().toISOString(),
    });
    const customer = order.customer || {};
    for (const aid of this.adminIds) {
      await this.api("sendPhoto", { chat_id: aid, photo: fileId,
        caption: `🧾 رسید پرداخت — سفارش ${orderId}\n` +
          `👤 ${customer.name || name} (${chatId})\n` +
          `💰 مبلغ سفارش: ${faNum(order.total_toman || 0)} تومان` +
          (caption ? `\n${caption}` : ""),
        reply_markup: { inline_keyboard: [
          [{ text: "✅ تأیید پرداخت", callback_data: `payok:${orderId}` }],
          [{ text: "❌ لغو سفارش", callback_data: `ord:${orderId}:cancelled` }],
        ] } });
    }
    this.chatState(chatId).awaiting_receipt_order_id = null;
    await this.send(chatId,
      `🧾 رسید پرداخت سفارش ${orderId} رسید ✅\nپس از بررسی، تأیید پرداخت برای‌تان ارسال می‌شود.`);
  }
  async handlePaymentConfirmCallback(callback, chatId, data) {
    if (!this.isAdmin(chatId)) {
      await this.answerCallback(callback.id,
        "فقط مدیر فروشگاه می‌تواند پرداخت را تأیید کند.");
      return;
    }
    const orderId = data.slice("payok:".length);
    const order = this.store.orders.find((o) => o.order_id === orderId);
    if (!order) { await this.answerCallback(callback.id, "سفارش پیدا نشد."); return; }
    if (order.payment_confirmed) {
      await this.answerCallback(callback.id, "پرداخت این سفارش قبلاً تأیید شده است.");
      return;
    }
    if (orderStatusLabel(order) === ORDER_STATUSES.cancelled) {
      await this.answerCallback(callback.id, "این سفارش لغو شده است.");
      return;
    }
    const statusCode = orderStatusLabel(order) === ORDER_STATUSES.registered
      ? "confirmed" : null;
    const updated = this.updateOrderStatus(orderId, statusCode, {
      payment_confirmed: true, payment_confirmed_at: new Date().toISOString(),
    });
    if (!updated) { await this.answerCallback(callback.id, "سفارش پیدا نشد."); return; }
    await this.answerCallback(callback.id, "پرداخت تأیید شد ✅");
    if (updated.chat_id !== null && updated.chat_id !== undefined) {
      await this.send(updated.chat_id,
        `✅ پرداخت سفارش ${orderId} تأیید شد. ممنون!\n📌 وضعیت سفارش: ${orderStatusLabel(updated)}`);
    }
    await this.send(chatId, `✅ پرداخت سفارش ${orderId} تأیید شد.`,
      ShopBot.adminOrderKeyboard(orderId));
  }

  // ----- admin panel -----
  static CANCEL_ROW = [{ text: "❌ لغو", callback_data: "adm:cancel" }];
  adminFlow(chatId) { return this.chatState(chatId).admin_flow; }
  setFlow(chatId, flow) {
    const chat = this.chatState(chatId);
    chat.admin_flow = flow;
    chat.awaiting_support = false;
  }
  async sendAdminMenu(chatId) {
    const ann = this.announcement();
    let text = "🛠 پنل مدیریت عالی‌جناب دکور";
    if (ann) text += `\n\n📣 اعلان فعال: ${ann}`;
    await this.send(chatId, text, [
      [{ text: "➕ افزودن محصول", callback_data: "adm:add" }],
      [{ text: "✏️ ویرایش محصول", callback_data: "adm:edit" }],
      [{ text: "🗂 مدیریت دسته‌ها", callback_data: "adm:cats" }],
      [{ text: "📊 آمار", callback_data: "adm:stats" }],
      [{ text: "🎟 کد تخفیف جدید", callback_data: "adm:discount" }],
      [{ text: "📣 اعلان/جشنواره", callback_data: "adm:announce" }],
      [{ text: "📢 پیام همگانی", callback_data: "adm:broadcast" }],
      [{ text: "🗑 پست‌های زمان‌دار کانال", callback_data: "adm:timedposts" }],
      [{ text: "⚙️ تنظیمات فروشگاه", callback_data: "adm:settings" }],
      [{ text: "📦 سفارش‌ها", callback_data: "adm:orders" }],
      [{ text: "🧹 شروع تازه (پاک‌سازی نمونه‌ها)", callback_data: "adm:reset" }],
      [{ text: "⬅️ بازگشت", callback_data: "home" }],
    ]);
  }
  async sendEditList(chatId, page = 0) {
    const PAGE = 10;
    const products = this.store.catalog.products || [];
    if (!products.length) {
      await this.send(chatId, "✏️ محصولی برای ویرایش نیست.",
        [[{ text: "⬅️ پنل مدیریت", callback_data: "adm:menu" }]]);
      return;
    }
    const pages = Math.ceil(products.length / PAGE);
    page = Math.max(0, Math.min(page, pages - 1));
    const rows = [[{ text: "🔍 جستجوی محصول", callback_data: "adm:search" }]];
    rows.push(...products.slice(page * PAGE, (page + 1) * PAGE).map((p) => [{
      text: `✏️ ${String(p.name || "").slice(0, 50)}`,
      callback_data: `adm:ep:${p.id}`,
    }]));
    const nav = [];
    if (page > 0) nav.push({ text: "⬅️ قبلی", callback_data: `adm:edit:${page - 1}` });
    if (page < pages - 1) nav.push({ text: "بعدی ➡️", callback_data: `adm:edit:${page + 1}` });
    if (nav.length) rows.push(nav);
    rows.push([{ text: "⬅️ پنل مدیریت", callback_data: "adm:menu" }]);
    await this.send(chatId,
      `✏️ ویرایش محصول\nمحصول را انتخاب کنید (صفحه ${faNum(page + 1)} از ${faNum(pages)}):`,
      rows);
  }
  searchProducts(query) {
    const tokens = normalizeFa(query).split(/\s+/).filter(Boolean);
    if (!tokens.length) return [];
    return (this.store.catalog.products || []).filter((p) => {
      const cat = this.category(p.category);
      const parent = cat?.parent_id ? this.category(cat.parent_id) : null;
      const haystack = normalizeFa(
        `${p.name || ""} ${cat?.name || ""} ${parent?.name || ""}`);
      return tokens.every((t) => haystack.includes(t));
    });
  }
  async sendEditProduct(chatId, productId) {
    const prod = this.product(productId);
    if (!prod) {
      await this.send(chatId, "محصول پیدا نشد.", [
        [{ text: "✏️ ویرایش محصول", callback_data: "adm:edit" }],
        [{ text: "⬅️ پنل مدیریت", callback_data: "adm:menu" }],
      ]);
      return;
    }
    const stock = stockOf(prod);
    await this.send(chatId,
      `✏️ ${prod.name || ""}\n💰 قیمت: ${priceText(prod)}\n📦 موجودی: ${stock === null ? "نامحدود" : faNum(stock)}` +
      (prod.telegram_video_file_id ? "\n🎬 ویدیو دارد" : ""),
      [[{ text: "💰 تغییر قیمت", callback_data: `adm:ef:price:${productId}` }],
       [{ text: "📦 تغییر موجودی", callback_data: `adm:ef:stock:${productId}` }],
       [{ text: "🏷 تغییر نام", callback_data: `adm:ef:name:${productId}` }],
       [{ text: prod.telegram_video_file_id ? "🎬 تغییر ویدیو" : "🎬 افزودن ویدیو",
          callback_data: `adm:ef:video:${productId}` }],
       ...(prod.telegram_video_file_id
         ? [[{ text: "🗑 حذف ویدیو", callback_data: `adm:ef:delvideo:${productId}` }]]
         : []),
       [{ text: "🗑 حذف محصول", callback_data: `adm:ef:del:${productId}` }],
       [{ text: "📢 انتشار در کانال", callback_data: `adm:postprod:${productId}` }],
       [{ text: "🔍 جستجوی محصول", callback_data: "adm:search" }],
       [{ text: "⬅️ فهرست محصولات", callback_data: "adm:edit" }],
       [{ text: "⬅️ پنل مدیریت", callback_data: "adm:menu" }]]);
  }
  async sendAdminCategories(chatId) {
    const counts = {};
    for (const p of this.store.catalog.products || []) {
      counts[p.category] = (counts[p.category] || 0) + 1;
    }
    const rows = [];
    for (const c of this.mainCategories()) {
      const subs = this.subcategories(c.id);
      const total = (counts[c.id] || 0)
        + subs.reduce((a, sub) => a + (counts[sub.id] || 0), 0);
      rows.push([{ text: `${CATEGORY_ICONS[c.id] || "🛍"} ${c.name} (${faNum(total)} محصول)`,
                   callback_data: `adm:catm:${c.id}` }]);
      for (const sub of subs) {
        rows.push([{ text: `↳ ${sub.name} (${faNum(counts[sub.id] || 0)} محصول)`,
                     callback_data: `adm:catm:${sub.id}` }]);
      }
    }
    rows.push([{ text: "➕ افزودن دسته اصلی جدید", callback_data: "adm:catadd" }]);
    rows.push([{ text: "⬅️ پنل مدیریت", callback_data: "adm:menu" }]);
    await this.send(chatId,
      "🗂 مدیریت دسته‌ها\nبرای افزودن زیر‌دسته، تغییر نام یا حذف، یک دسته را انتخاب کنید:", rows);
  }
  async sendAdminCategory(chatId, categoryId) {
    const cat = this.category(categoryId);
    if (!cat) {
      await this.send(chatId, "دسته پیدا نشد.", [
        [{ text: "🗂 مدیریت دسته‌ها", callback_data: "adm:cats" }],
        [{ text: "⬅️ پنل مدیریت", callback_data: "adm:menu" }],
      ]);
      return;
    }
    const count = (this.store.catalog.products || [])
      .filter((p) => p.category === categoryId).length;
    const subs = this.subcategories(categoryId);
    const parent = cat.parent_id ? this.category(cat.parent_id) : null;
    const rows = [[{ text: "➕ افزودن محصول در این دسته", callback_data: `adm:addcat:${categoryId}` }]];
    if (!parent) rows.push([{ text: "➕ افزودن زیر‌دسته", callback_data: `adm:subadd:${categoryId}` }]);
    rows.push([{ text: "🏷 تغییر نام دسته", callback_data: `adm:catren:${categoryId}` }]);
    rows.push([{ text: "🗑 حذف دسته", callback_data: `adm:catdel:${categoryId}` }]);
    rows.push([{ text: "⬅️ مدیریت دسته‌ها", callback_data: "adm:cats" }]);
    rows.push([{ text: "⬅️ پنل مدیریت", callback_data: "adm:menu" }]);
    await this.send(chatId,
      `${CATEGORY_ICONS[categoryId] || "🛍"} دسته «${cat.name}»` +
      (parent ? `\n🗂 زیر‌دسته «${parent.name}»` : `\n🗂 زیر‌دسته‌ها: ${faNum(subs.length)}`) +
      `\n🛍 تعداد محصول مستقیم: ${faNum(count)}`, rows);
  }
  async sendAdminStats(chatId) {
    const orders = this.store.orders;
    const byStatus = Object.fromEntries(Object.values(ORDER_STATUSES).map((l) => [l, 0]));
    let sales = 0;
    for (const order of orders) {
      const label = orderStatusLabel(order);
      byStatus[label] = (byStatus[label] || 0) + 1;
      if (label !== ORDER_STATUSES.cancelled && typeof order.total_toman === "number") {
        sales += order.total_toman;
      }
    }
    const products = this.store.catalog.products || [];
    const low = products.filter((p) => stockOf(p) !== null && stockOf(p) <= 3);
    const codes = this.discountEntries();
    const vs = this.visitorStats();
    const lines = ["📊 آمار فروشگاه", "",
      "👥 بازدیدکننده‌ها و کاربران ربات:",
      `• کل کاربران: ${faNum(vs.total_users)} نفر`,
      `• کاربر جدید امروز: ${faNum(vs.new_today)} نفر`,
      `• فعال امروز: ${faNum(vs.active_today)} نفر`,
      `• فعال ۷ روز اخیر: ${faNum(vs.active_week)} نفر`,
      `• مجموع بازدیدها (روز-کاربر): ${faNum(vs.visits)}`,
      `• مجموع تعامل‌ها (پیام و دکمه): ${faNum(vs.interactions)}`,
      "ℹ️ باز شدن مینی‌اپ بدون سفارش قابل شمارش نیست؛ این آمار مربوط به کاربران ربات است.",
      "", `🧾 تعداد سفارش‌ها: ${faNum(orders.length)}`];
    for (const label of Object.values(ORDER_STATUSES)) {
      lines.push(`• ${label}: ${faNum(byStatus[label] || 0)}`);
    }
    lines.push("", `💰 مجموع فروش (بدون لغوشده‌ها): ${faNum(sales)} تومان`,
      `🛍 تعداد محصولات: ${faNum(products.length)}`, "",
      "⚠️ موجودی کم (۳ یا کمتر):");
    if (low.length) lines.push(...low.map((p) => `• ${p.name || ""}: ${faNum(stockOf(p))} عدد`));
    else lines.push("• ندارد");
    lines.push("", "🎟 کدهای تخفیف:");
    const codeEntries = Object.entries(codes).sort();
    if (codeEntries.length) lines.push(...codeEntries.map(([c, e]) =>
      `• ${c}: ٪${faNum(e.percent)} — ${windowText(e.starts_at, e.ends_at)}`));
    else lines.push("• ندارد");
    await this.send(chatId, lines.join("\n"),
      [[{ text: "⬅️ پنل مدیریت", callback_data: "adm:menu" }]]);
  }
  async sendAdminSettings(chatId) {
    const settings = this.cleanSettings();
    const lines = ["⚙️ تنظیمات فروشگاه", ""];
    const rows = [];
    for (const [field, label] of Object.entries(SETTING_FIELDS)) {
      const value = settings[field];
      let shown;
      if (NUMERIC_SETTING_FIELDS.includes(field)) {
        const shownValue = value ?? (field === "shipping_cost"
          ? DEFAULT_SHIPPING_COST : DEFAULT_FREE_SHIPPING_THRESHOLD);
        shown = `${faNum(shownValue)} تومان` + (value === undefined ? " (پیش‌فرض)" : "");
      } else {
        shown = field === "card_number" && value ? formatCardNumber(value) : value;
      }
      lines.push(`${label}: ${shown || "— تنظیم نشده"}`);
      rows.push([{ text: `${label} — ${value !== undefined ? "تغییر" : "تنظیم"}`,
                   callback_data: `adm:set:${field}` }]);
      if (value !== undefined) {
        rows.push([{ text: `🗑 حذف ${label}`, callback_data: `adm:setclear:${field}` }]);
      }
    }
    rows.push([{ text: "⬅️ پنل مدیریت", callback_data: "adm:menu" }]);
    await this.send(chatId, lines.join("\n"), rows);
  }
  broadcastRecipients() {
    const ids = new Set();
    for (const raw of Object.keys(this.store.state.chats)) {
      const cid = parseInt(raw, 10);
      if (cid > 0) ids.add(cid);
    }
    for (const order of this.store.orders) {
      if (Number.isInteger(order.chat_id)) ids.add(order.chat_id);
    }
    for (const aid of this.adminIds) ids.delete(aid);
    return [...ids].filter((cid) => cid > 0).sort((a, b) => a - b);
  }
  async sendBroadcast(chatId, text) {
    // NOTE: Workers free plan allows ~50 subrequests per invocation, so a
    // broadcast to many customers can hit that ceiling; failures are
    // counted and reported rather than hidden.
    let sentOk = 0, failed = 0;
    for (const cid of this.broadcastRecipients()) {
      try { await this.send(cid, text); sentOk++; }
      catch { failed++; }
    }
    try { await this.send(chatId, `📢 نسخه پیام همگانی:\n\n${text}`); } catch { /* ignore */ }
    await this.send(chatId,
      `📢 پیام همگانی ارسال شد ✅\n✅ موفق: ${faNum(sentOk)} نفر\n❌ ناموفق: ${faNum(failed)} نفر`,
      [[{ text: "🛠 پنل مدیریت", callback_data: "adm:menu" }]]);
  }

  // Clean handover: wipe sample products/orders/stats/etc, keep
  // categories (+subcategories), shop settings and admins.
  resetShop() {
    const catalog = this.store.catalog;
    const counts = {
      products: (catalog.products || []).length,
      orders: this.store.orders.length,
      categories: (catalog.categories || []).length,
    };
    catalog.products = [];
    catalog.discount_codes = {};
    delete catalog._stock_ledger;
    this.store.data.orders = [];
    this.store.data.reviews = [];
    this.store.data.announcement = { text: "", active: false };
    const st = this.store.state;
    st.chats = {};
    st.outbox = [];
    st.support_map = {};
    st.channel_posts = [];
    // seen_updates kept so old updates are not replayed.
    for (const k of ["catalog", "orders", "reviews", "announcement", "state"])
      this.store.touch(k);
    return counts;
  }
  // ----- timed channel posts (auto-delete) -----
  channelPosts() {
    const st = this.store.state;
    if (!Array.isArray(st.channel_posts)) st.channel_posts = [];
    return st.channel_posts;
  }
  async askPostDuration(chatId, prod) {
    const btn = (label, days) => ({ text: label,
      callback_data: `adm:postdur:${prod.id}:${days}` });
    await this.send(chatId,
      `📢 انتشار «${prod.name || ""}» در کانال\n🗑 پست بعد از چند روز خودکار پاک شود؟\n` +
      "با حذف خودکار، کانال شلوغ نمی‌شود و محصول‌های جدید جای قدیمی‌ها را می‌گیرند.",
      [[btn("۲ روز", 2), btn("۳ روز", 3), btn("۴ روز", 4), btn("۷ روز", 7)],
       [btn("♾ بدون حذف", 0)],
       ShopBot.CANCEL_ROW]);
  }
  async publishProductToChannel(chatId, prod, days) {
    const caption = `${CATEGORY_ICONS[prod.category] || "🛍"} ${prod.name}\n` +
      (prod.description ? prod.description + "\n" : "") +
      `💰 قیمت: ${priceText(prod)}`;
    const kb = [[{ text: "🛒 سفارش در ربات",
                   url: `https://t.me/AalijenabDecorbot?start=prod_${prod.id}` }]];
    let result;
    if (prod.telegram_video_file_id) {
      result = await this.api("sendVideo", { chat_id: CHANNEL_ID,
        video: prod.telegram_video_file_id, caption,
        supports_streaming: true, reply_markup: { inline_keyboard: kb } });
    } else if (prod.telegram_file_id || prod.photo_url) {
      const photo = prod.telegram_file_id || prod.photo_url;
      result = await this.api("sendPhoto", { chat_id: CHANNEL_ID, photo, caption,
        reply_markup: { inline_keyboard: kb } });
    } else result = await this.send(CHANNEL_ID, caption, kb);
    if (days > 0 && result?.message_id) {
      const now = Date.now();
      this.channelPosts().push({
        message_id: result.message_id, chat_id: CHANNEL_ID,
        product_id: prod.id, product_name: prod.name || "",
        created_at: new Date(now).toISOString(),
        delete_at: new Date(now + days * 24 * 3600 * 1000).toISOString(),
      });
      this.store.touch("state");
      await this.send(chatId,
        `محصول در کانال منتشر شد ✅\n🗑 ${faNum(days)} روز دیگر ` +
        `(${formatTehran(new Date(now + days * 24 * 3600 * 1000).toISOString())}) خودکار پاک می‌شود.`,
        [[{ text: "🗑 پست‌های زمان‌دار کانال", callback_data: "adm:timedposts" }],
         [{ text: "🛠 پنل مدیریت", callback_data: "adm:menu" }]]);
    } else {
      await this.send(chatId, "محصول در کانال منتشر شد ✅ (بدون حذف خودکار)");
    }
  }
  async sendTimedPosts(chatId) {
    const posts = [...this.channelPosts()]
      .filter((r) => r && r.message_id && r.delete_at)
      .sort((a, b) => String(a.delete_at).localeCompare(String(b.delete_at)));
    if (!posts.length) {
      await this.send(chatId,
        "🗑 پست زمان‌داری در کانال نیست.\n" +
        "هنگام «انتشار در کانال» می‌توانید مدت ماندن پست (۲ تا ۷ روز) را انتخاب کنید تا بعدش خودکار پاک شود.",
        [[{ text: "⬅️ پنل مدیریت", callback_data: "adm:menu" }]]);
      return;
    }
    const lines = ["🗑 پست‌های زمان‌دار کانال", ""];
    const rows = [];
    for (const r of posts) {
      const name = r.product_name || this.product(r.product_id)?.name || r.product_id || "";
      lines.push(`• ${name} — حذف: ${formatTehran(r.delete_at)}`);
      rows.push([{ text: `❌ لغو حذف «${String(name).slice(0, 35)}»`,
                   callback_data: `adm:postcancel:${r.message_id}` }]);
    }
    rows.push([{ text: "⬅️ پنل مدیریت", callback_data: "adm:menu" }]);
    await this.send(chatId, lines.join("\n"), rows);
  }
  // Hourly cron: delete expired timed posts. Already-deleted posts are
  // dropped quietly; transient failures stay queued for the next run.
  async deleteExpiredChannelPosts(nowMs = Date.now()) {
    const posts = this.channelPosts();
    if (!posts.length) return 0;
    const keep = [];
    let deleted = 0;
    for (const r of posts) {
      const at = Date.parse(r?.delete_at || "");
      if (!r?.message_id || !Number.isFinite(at)) continue; // invalid: prune
      if (at > nowMs) { keep.push(r); continue; }
      try {
        await this.api("deleteMessage",
          { chat_id: r.chat_id || CHANNEL_ID, message_id: r.message_id }, 0);
        deleted++;
      } catch (err) {
        if (/not found|message to delete|MESSAGE_ID_INVALID|can't be deleted|cannot be deleted/i
            .test(String(err.message || err))) {
          deleted++; // already gone: record cleaned
        } else {
          console.error("timed post delete failed:", r.message_id, err);
          keep.push(r);
        }
      }
    }
    if (keep.length !== posts.length) {
      this.store.state.channel_posts = keep;
      this.store.touch("state");
    }
    return deleted;
  }
  async handleAdminCallback(callback, chatId, data) {
    if (!this.isAdmin(chatId)) {
      await this.answerCallback(callback.id, "فقط مدیر فروشگاه به پنل دسترسی دارد.");
      return;
    }
    const action = data.slice(4);
    await this.answerCallback(callback.id);
    const catalog = this.store.catalog;
    if (action === "menu") {
      this.setFlow(chatId, null); await this.sendAdminMenu(chatId);
    } else if (action === "cancel") {
      this.setFlow(chatId, null);
      await this.send(chatId, "لغو شد.",
        [[{ text: "🛠 پنل مدیریت", callback_data: "adm:menu" }]]);
    } else if (action === "add") {
      // Step-by-step add-product: pick a category first (or create one).
      const rows = this.mainCategories().map((c) => [{
        text: `${CATEGORY_ICONS[c.id] || "🛍"} ${c.name}`,
        callback_data: `adm:cat:${c.id}`,
      }]);
      rows.push([{ text: "➕ دسته جدید بساز", callback_data: "adm:catadd" }]);
      rows.push(ShopBot.CANCEL_ROW);
      this.setFlow(chatId, { type: "add_product", step: "category", data: {} });
      await this.send(chatId,
        "➕ افزودن محصول — قدم ۱ از ۷\nدسته محصول را انتخاب کنید:", rows);
    } else if (action.startsWith("addcat:")) {
      const categoryId = action.slice(7);
      const cat = this.category(categoryId);
      if (!cat) { await this.send(chatId, "دسته پیدا نشد."); return; }
      this.setFlow(chatId, { type: "add_product", step: "name",
                             data: { category: categoryId } });
      await this.send(chatId,
        `➕ افزودن محصول در دسته «${cat.name}» — قدم ۲ از ۷\nنام محصول را بفرستید:`,
        [ShopBot.CANCEL_ROW]);
    } else if (action === "search") {
      this.setFlow(chatId, { type: "product_search", step: "query", data: {} });
      await this.send(chatId,
        "🔍 جستجوی محصول\nبخشی از نام محصول یا دسته را بفرستید (مثلاً: آینه یا لوستر کریستالی):",
        [[{ text: "⬅️ فهرست محصولات", callback_data: "adm:edit" }],
         ShopBot.CANCEL_ROW]);
    } else if (action === "edit" || action.startsWith("edit:")) {
      this.setFlow(chatId, null);
      const page = action.startsWith("edit:")
        ? parseInt(action.slice(5), 10) || 0 : 0;
      await this.sendEditList(chatId, page);
    } else if (action.startsWith("ep:")) {
      this.setFlow(chatId, null);
      await this.sendEditProduct(chatId, action.slice(3));
    } else if (action.startsWith("ef:")) {
      const parts = action.split(":");
      const field = parts[1] || "";
      const productId = parts.slice(2).join(":");
      const prod = this.product(productId);
      if (!["price", "stock", "name", "del", "video", "delvideo"].includes(field) || !prod) {
        await this.send(chatId, "محصول پیدا نشد."); return;
      }
      if (field === "delvideo") {
        delete prod.telegram_video_file_id;
        this.store.touch("catalog");
        this.setFlow(chatId, null);
        await this.send(chatId, `🎬 ویدیوی «${prod.name || ""}» حذف شد ✅`);
        await this.sendEditProduct(chatId, productId);
        return;
      }
      if (field === "video") {
        this.setFlow(chatId, { type: "edit_product", step: "video",
                               data: { product_id: productId } });
        await this.send(chatId,
          `🎬 ویدیوی کوتاه «${prod.name || ""}» را بفرستید (حداکثر ۲۰ مگابایت):`,
          [ShopBot.CANCEL_ROW]);
        return;
      }
      if (field === "del") {
        this.setFlow(chatId, null);
        await this.send(chatId,
          `🗑 محصول «${prod.name || ""}» حذف شود؟\nاین کار قابل برگشت نیست.`,
          [[{ text: "✅ بله، حذف کن", callback_data: `adm:delok:${productId}` },
            { text: "❌ نه، برگرد", callback_data: `adm:delno:${productId}` }]]);
        return;
      }
      const prompts = {
        price: `💰 قیمت جدید «${prod.name || ""}» به تومان را بفرستید (قیمت فعلی: ${priceText(prod)}):`,
        stock: `📦 موجودی جدید «${prod.name || ""}» را بفرستید:`,
        name: `🏷 نام جدید محصول را بفرستید (نام فعلی: ${prod.name || ""}):`,
      };
      this.setFlow(chatId, { type: "edit_product", step: field,
                             data: { product_id: productId } });
      await this.send(chatId, prompts[field], [ShopBot.CANCEL_ROW]);
    } else if (action.startsWith("delno:")) {
      await this.sendEditProduct(chatId, action.slice(6));
    } else if (action.startsWith("delok:")) {
      const productId = action.slice(6);
      const prod = this.product(productId);
      if (!prod) { await this.send(chatId, "محصول پیدا نشد."); return; }
      catalog.products = (catalog.products || []).filter((p) => p.id !== productId);
      this.store.touch("catalog");
      this.setFlow(chatId, null);
      await this.send(chatId,
        `🗑 محصول «${prod.name || ""}» حذف شد ✅\nهمین حالا در ربات دیده نمی‌شود؛ در فروشگاه (مینی‌اپ) پس از به‌روزرسانی بعدی حذف می‌شود.`,
        [[{ text: "✏️ ویرایش محصول", callback_data: "adm:edit" }],
         [{ text: "🛠 پنل مدیریت", callback_data: "adm:menu" }]]);
    } else if (action === "cats") {
      this.setFlow(chatId, null);
      await this.sendAdminCategories(chatId);
    } else if (action === "catadd") {
      this.setFlow(chatId, { type: "category", step: "add", data: { parent_id: null } });
      await this.send(chatId,
        "🗂 افزودن دسته اصلی جدید\nنام دسته را بفرستید (مثلاً: آینه):",
        [ShopBot.CANCEL_ROW]);
    } else if (action.startsWith("subadd:")) {
      const parent = this.category(action.slice(7));
      if (!parent || parent.parent_id) { await this.send(chatId, "دسته اصلی پیدا نشد."); return; }
      this.setFlow(chatId, { type: "category", step: "add", data: { parent_id: parent.id } });
      await this.send(chatId,
        `🗂 افزودن زیر‌دسته برای «${parent.name}»\nنام زیر‌دسته را بفرستید (مثلاً: آینه قدی):`,
        [ShopBot.CANCEL_ROW]);
    } else if (action.startsWith("catm:")) {
      this.setFlow(chatId, null);
      await this.sendAdminCategory(chatId, action.slice(5));
    } else if (action.startsWith("catren:")) {
      const cat = this.category(action.slice(7));
      if (!cat) { await this.send(chatId, "دسته پیدا نشد."); return; }
      this.setFlow(chatId, { type: "category", step: "rename",
                             data: { category_id: cat.id } });
      await this.send(chatId,
        `🏷 نام جدید دسته را بفرستید (نام فعلی: ${cat.name}):`, [ShopBot.CANCEL_ROW]);
    } else if (action.startsWith("catdelno:")) {
      await this.sendAdminCategory(chatId, action.slice(9));
    } else if (action.startsWith("catdelok:")) {
      const categoryId = action.slice(9);
      const cat = this.category(categoryId);
      if (!cat) { await this.send(chatId, "دسته پیدا نشد."); return; }
      if ((catalog.products || []).some((p) => p.category === categoryId)
          || this.subcategories(categoryId).length) {
        await this.send(chatId,
          `⚠️ دسته «${cat.name}» محصول یا زیر‌دسته دارد و حذف نمی‌شود.\nاول محصولات و زیر‌دسته‌هایش را حذف کنید.`,
          [[{ text: "🗂 مدیریت دسته‌ها", callback_data: "adm:cats" }]]);
        return;
      }
      catalog.categories = (catalog.categories || []).filter((c) => c.id !== categoryId);
      this.store.touch("catalog");
      this.setFlow(chatId, null);
      await this.send(chatId,
        `🗑 دسته «${cat.name}» حذف شد ✅\nهمین حالا در ربات دیده نمی‌شود؛ در فروشگاه (مینی‌اپ) پس از به‌روزرسانی بعدی حذف می‌شود.`,
        [[{ text: "🗂 مدیریت دسته‌ها", callback_data: "adm:cats" }],
         [{ text: "🛠 پنل مدیریت", callback_data: "adm:menu" }]]);
    } else if (action.startsWith("catdel:")) {
      const categoryId = action.slice(7);
      const cat = this.category(categoryId);
      if (!cat) { await this.send(chatId, "دسته پیدا نشد."); return; }
      const count = (catalog.products || []).filter((p) => p.category === categoryId).length;
      const subCount = this.subcategories(categoryId).length;
      if (count || subCount) {
        await this.send(chatId,
          `⚠️ دسته «${cat.name}» ${faNum(count)} محصول و ${faNum(subCount)} زیر‌دسته دارد و حذف نمی‌شود.\nاول محصولات و زیر‌دسته‌هایش را حذف کنید.`,
          [[{ text: "⬅️ برگشت به دسته", callback_data: `adm:catm:${categoryId}` }],
           [{ text: "🗂 مدیریت دسته‌ها", callback_data: "adm:cats" }]]);
        return;
      }
      this.setFlow(chatId, null);
      await this.send(chatId,
        `🗑 دسته «${cat.name}» حذف شود؟\nاین کار قابل برگشت نیست.`,
        [[{ text: "✅ بله، حذف کن", callback_data: `adm:catdelok:${categoryId}` },
          { text: "❌ نه، برگرد", callback_data: `adm:catdelno:${categoryId}` }]]);
    } else if (action === "stats") {
      this.setFlow(chatId, null);
      await this.sendAdminStats(chatId);
    } else if (action.startsWith("subcat:") || action.startsWith("catdirect:")) {
      const flow = this.adminFlow(chatId);
      const categoryId = action.slice(action.indexOf(":") + 1);
      if (!flow || flow.step !== "subcategory" || !this.category(categoryId)) {
        await this.sendAdminMenu(chatId); return;
      }
      flow.data.category = categoryId;
      flow.step = "name";
      await this.send(chatId,
        "➕ افزودن محصول — قدم ۲ از ۷\nنام محصول را بفرستید:", [ShopBot.CANCEL_ROW]);
    } else if (action.startsWith("cat:")) {
      const flow = this.adminFlow(chatId);
      const categoryId = action.slice(4);
      if (!flow || flow.step !== "category" || !this.category(categoryId)) {
        await this.sendAdminMenu(chatId); return;
      }
      const subs = this.subcategories(categoryId);
      if (subs.length) {
        flow.step = "subcategory";
        const rows = subs.map((sub) => [{
          text: `🛍 ${sub.name}`, callback_data: `adm:subcat:${sub.id}` }]);
        rows.push([{ text: "📦 محصول مستقیم در همین دسته اصلی",
                     callback_data: `adm:catdirect:${categoryId}` }]);
        rows.push(ShopBot.CANCEL_ROW);
        await this.send(chatId,
          "➕ افزودن محصول — زیر‌دسته را انتخاب کنید:", rows);
        return;
      }
      flow.data.category = categoryId;
      flow.step = "name";
      await this.send(chatId,
        "➕ افزودن محصول — قدم ۲ از ۷\nنام محصول را بفرستید:", [ShopBot.CANCEL_ROW]);
    } else if (action === "nophoto") {
      const flow = this.adminFlow(chatId);
      if (flow && flow.step === "photo") await this.askProductVideo(chatId, flow, null);
    } else if (action === "novideo") {
      const flow = this.adminFlow(chatId);
      if (flow && flow.step === "video") {
        await this.finishAddProduct(chatId, flow, flow.data.photo_file_id || null, null);
      }
    } else if (action.startsWith("sched:")) {
      const flow = this.adminFlow(chatId);
      if (!flow || !["announce", "discount"].includes(flow.type)) {
        await this.sendAdminMenu(chatId); return;
      }
      const [, kind, value] = action.split(":");
      if (kind === "start" && flow.step === "schedule_start") {
        if (value === "custom") {
          flow.step = "schedule_start_custom";
          await this.send(chatId,
            "📅 تاریخ و ساعت شروع را به وقت تهران بفرستید، مثلاً:\n2026-12-31 09:00",
            [ShopBot.CANCEL_ROW]);
        } else {
          flow.data.starts_at = value === "tomorrow"
            ? tomorrowTehranStartIso() : null;
          await this.askScheduleDuration(chatId, flow);
        }
      } else if (kind === "dur" && flow.step === "schedule_duration") {
        if (value === "custom") {
          flow.step = "schedule_end_custom";
          await this.send(chatId,
            "📅 تاریخ و ساعت پایان را به وقت تهران بفرستید، مثلاً:\n2027-01-02 23:59",
            [ShopBot.CANCEL_ROW]);
        } else {
          const days = parseInt(value, 10) || 0;
          const base = flow.data.starts_at
            ? Date.parse(flow.data.starts_at) : Date.now();
          const endsAt = days > 0
            ? new Date(base + days * 24 * 3600 * 1000).toISOString() : null;
          await this.finishScheduled(chatId, flow, endsAt);
        }
      }
    } else if (action === "discount") {
      this.setFlow(chatId, { type: "discount", step: "code", data: {} });
      const existing = Object.entries(this.discountEntries()).sort()
        .map(([c, e]) => `• ${c}: ٪${faNum(e.percent)} — ${windowText(e.starts_at, e.ends_at)}`)
        .join("\n");
      await this.send(chatId,
        "🎟 کدهای تخفیف فعلی:\n" + (existing || "• ندارد") +
        "\n\nکد تخفیف جدید را بفرستید (مثلاً FEST15):",
        [ShopBot.CANCEL_ROW]);
    } else if (action === "announce") {
      const raw = this.announcementRaw();
      const rows = [[{ text: "✍️ اعلان جدید", callback_data: "adm:ann_new" }]];
      if (raw) {
        if (this.announcement()) {
          rows.push([{ text: "📢 انتشار در کانال", callback_data: "adm:ann_post" }]);
        }
        rows.push([{ text: "🗑 حذف اعلان", callback_data: "adm:ann_clear" }]);
      }
      rows.push([{ text: "⬅️ پنل مدیریت", callback_data: "adm:menu" }]);
      await this.send(chatId,
        "📣 اعلان/جشنواره\n" + (raw
          ? `اعلان: ${raw.text}\n🗓 ${windowText(raw.starts_at, raw.ends_at)}`
          : "اعلانی ثبت نشده است."), rows);
    } else if (action === "ann_new") {
      this.setFlow(chatId, { type: "announce", step: "text", data: {} });
      await this.send(chatId,
        "متن اعلان را بفرستید (مثلاً: 🎉 جشنواره فروش، تا جمعه ۲۰٪ تخفیف با کد FEST20):",
        [ShopBot.CANCEL_ROW]);
    } else if (action === "ann_clear") {
      this.saveAnnouncement("");
      await this.send(chatId, "اعلان حذف شد ✅");
      await this.sendAdminMenu(chatId);
    } else if (action === "ann_post") {
      const ann = this.announcement();
      if (!ann) { await this.send(chatId, "اعلان فعالی نیست."); return; }
      await this.send(CHANNEL_ID, `📣 ${ann}`,
        [[{ text: "🛍 ورود به فروشگاه", url: "https://t.me/AalijenabDecorbot" }]]);
      await this.send(chatId, "اعلان در کانال منتشر شد ✅");
    } else if (action === "settings") {
      this.setFlow(chatId, null);
      await this.sendAdminSettings(chatId);
    } else if (action.startsWith("setclear:")) {
      const field = action.slice("setclear:".length);
      if (!(field in SETTING_FIELDS)) { await this.send(chatId, "تنظیم پیدا نشد."); return; }
      const settings = this.cleanSettings();
      delete settings[field];
      this.saveSettings(settings);
      this.setFlow(chatId, null);
      await this.send(chatId, `${SETTING_FIELDS[field]} حذف شد ✅`);
      await this.sendAdminSettings(chatId);
    } else if (action.startsWith("set:")) {
      const field = action.slice(4);
      if (!(field in SETTING_FIELDS)) { await this.send(chatId, "تنظیم پیدا نشد."); return; }
      const prompts = {
        card_number: "💳 شماره کارت ۱۶ رقمی را بفرستید:",
        card_holder: "👤 نام صاحب کارت را بفرستید:",
        support_phone: "📞 شماره تلفن پشتیبانی را بفرستید:",
        whatsapp: "💬 شماره واتساپ را بفرستید:",
        shipping_cost: "🚚 هزینه ارسال به تومان را بفرستید (۰ یعنی ارسال رایگان):",
        free_shipping_threshold: "🎁 ارسال برای سفارش‌های چند تومان به بالا رایگان باشد؟ (۰ یعنی همیشه رایگان):",
      };
      this.setFlow(chatId, { type: "settings", step: field, data: {} });
      await this.send(chatId, prompts[field] + "\nبرای حذف این تنظیم «-» بفرستید.",
        [ShopBot.CANCEL_ROW]);
    } else if (action === "broadcast") {
      this.setFlow(chatId, { type: "broadcast", step: "text", data: {} });
      await this.send(chatId,
        "📢 متن پیام همگانی را بفرستید.\nقبل از ارسال، پیش‌نمایش و تعداد گیرنده‌ها نشان داده می‌شود.",
        [ShopBot.CANCEL_ROW]);
    } else if (action === "bc_send") {
      const flow = this.adminFlow(chatId);
      if (!flow || flow.type !== "broadcast" || flow.step !== "confirm"
          || !flow.data?.text) {
        await this.send(chatId, "پیام همگانی فعالی نیست."); return;
      }
      const text = flow.data.text;
      this.setFlow(chatId, null); // clear first: no double-send
      await this.sendBroadcast(chatId, text);
    } else if (action === "orders") {
      const orders = this.store.orders.slice(-10);
      if (!orders.length) { await this.send(chatId, "📦 هنوز سفارشی نیست."); return; }
      const blocks = [...orders].reverse().map((o) => {
        const items = (o.items || [])
          .map((i) => `${i.name || ""} × ${faNum(i.qty || 0)}`).join("، ");
        return `🆔 ${o.order_id || ""}\n🛍 ${items}\n💰 ${faNum(o.total_toman || 0)} تومان\n📌 ${orderStatusLabel(o)}`;
      });
      await this.send(chatId, "📦 آخرین سفارش‌ها\n\n" + blocks.join("\n\n"),
        [[{ text: "⬅️ پنل مدیریت", callback_data: "adm:menu" }]]);
    } else if (action === "reset") {
      this.setFlow(chatId, { type: "reset", step: "confirm1", data: {} });
      await this.send(chatId,
        "🧹 شروع تازه — پاک‌سازی نمونه‌ها\n\n" +
        `حذف می‌شوند: ${faNum((catalog.products || []).length)} محصول، ` +
        `${faNum(this.store.orders.length)} سفارش، آمار و کاربران، نظرات، ` +
        "کدهای تخفیف، اعلان و سبدهای رهاشده.\n" +
        `می‌مانند: دسته‌ها و زیر‌دسته‌ها (${faNum((catalog.categories || []).length)} دسته)، ` +
        "تنظیمات فروشگاه و مدیرها.\n\nاین کار قابل برگشت نیست. ادامه می‌دهید؟",
        [[{ text: "⚠️ بله، ادامه بده", callback_data: "adm:reset1" }],
         [{ text: "❌ نه، برگرد", callback_data: "adm:menu" }]]);
    } else if (action === "reset1") {
      const flow = this.adminFlow(chatId);
      if (!flow || flow.type !== "reset" || flow.step !== "confirm1") {
        await this.send(chatId, "پاک‌سازی فعالی نیست؛ از پنل مدیریت شروع کنید.");
        return;
      }
      this.setFlow(chatId, { type: "reset", step: "confirm2", data: {} });
      await this.send(chatId,
        "⚠️ تأیید نهایی\nهمه محصولات، سفارش‌ها و آمار برای همیشه پاک می‌شوند " +
        "و فروشگاه خام تحویل داده می‌شود. مطمئنید؟",
        [[{ text: "🧹 بله، همه را پاک کن", callback_data: "adm:resetok" }],
         [{ text: "❌ نه، برگرد", callback_data: "adm:menu" }]]);
    } else if (action === "resetok") {
      const flow = this.adminFlow(chatId);
      if (!flow || flow.type !== "reset" || flow.step !== "confirm2") {
        await this.send(chatId, "پاک‌سازی فعالی نیست؛ از پنل مدیریت شروع کنید.");
        return;
      }
      this.setFlow(chatId, null); // clear first: no double reset
      const counts = this.resetShop();
      await this.send(chatId,
        "🧹 فروشگاه خام شد ✅\n" +
        `${faNum(counts.products)} محصول و ${faNum(counts.orders)} سفارش پاک شد؛ ` +
        `آمار، نظرات، کدهای تخفیف و اعلان هم پاک شدند.\n` +
        `${faNum(counts.categories)} دسته و زیر‌دسته ماند تا محصول‌های واقعی اضافه شوند.`,
        [[{ text: "➕ افزودن محصول", callback_data: "adm:add" }],
         [{ text: "🛠 پنل مدیریت", callback_data: "adm:menu" }]]);
    } else if (action.startsWith("postprod:")) {
      const prod = this.product(action.slice(9));
      if (!prod) { await this.send(chatId, "محصول پیدا نشد."); return; }
      await this.askPostDuration(chatId, prod);
    } else if (action.startsWith("postdur:")) {
      const parts = action.split(":");
      const days = parseInt(parts[parts.length - 1], 10);
      const prod = this.product(parts.slice(1, -1).join(":"));
      if (!prod || ![0, 2, 3, 4, 7].includes(days)) {
        await this.send(chatId, "محصول پیدا نشد."); return;
      }
      await this.publishProductToChannel(chatId, prod, days);
    } else if (action === "timedposts") {
      this.setFlow(chatId, null);
      await this.sendTimedPosts(chatId);
    } else if (action.startsWith("postcancel:")) {
      const mid = parseInt(action.slice("postcancel:".length), 10);
      const posts = this.channelPosts();
      const idx = posts.findIndex((r) => r.message_id === mid);
      if (idx < 0) { await this.send(chatId, "این پست زمان‌دار پیدا نشد."); return; }
      const [removed] = posts.splice(idx, 1);
      this.store.touch("state");
      await this.send(chatId,
        `حذف خودکار «${removed.product_name || ""}» لغو شد؛ پست در کانال می‌ماند ✅`);
      await this.sendTimedPosts(chatId);
    }
  }

  // Returns true if consumed by an admin flow.
  async handleAdminText(chatId, text) {
    const flow = this.adminFlow(chatId);
    if (!flow) return false;
    if (text === "لغو" || text === "/cancel") {
      this.setFlow(chatId, null);
      await this.send(chatId, "لغو شد.");
      return true;
    }
    const step = flow.step;
    flow.data ||= {};
    const data = flow.data;
    const catalog = this.store.catalog;

    if (flow.type === "tracking" && step === "code") {
      const orderId = data.order_id;
      let code = toEnDigits(text).replace(/\s+/g, "");
      if (code === "-") code = null;
      else if (!/^[A-Za-z0-9-]{4,40}$/.test(code)) {
        await this.send(chatId,
          "کد رهگیری معتبر نیست؛ کد را دوباره بفرستید یا برای رد کردن «-» بفرستید:",
          [ShopBot.CANCEL_ROW]);
        return true;
      }
      this.setFlow(chatId, null);
      const order = this.updateOrderStatus(orderId, "shipped",
        code ? { tracking_code: code } : null);
      if (!order) { await this.send(chatId, "سفارش پیدا نشد."); return true; }
      if (order.chat_id !== null && order.chat_id !== undefined) {
        const note = code
          ? `\n📮 کد رهگیری پستی: ${code}\n🔗 پیگیری مرسوله: ${TRACKING_URL}` : "";
        await this.send(order.chat_id, `🚚 سفارش ${orderId} ارسال شد.${note}`);
      }
      await this.send(chatId,
        `وضعیت سفارش ${orderId} به «ارسال شد» تغییر کرد ✅` +
        (code ? `\n📮 کد رهگیری: ${code}` : ""),
        ShopBot.adminOrderKeyboard(orderId));
      return true;
    }
    if (flow.type === "product_search" && step === "query") {
      const query = text.trim();
      if (!query) {
        await this.send(chatId, "بخشی از نام محصول را بفرستید:",
          [[{ text: "⬅️ فهرست محصولات", callback_data: "adm:edit" }],
           ShopBot.CANCEL_ROW]);
        return true;
      }
      const results = this.searchProducts(query);
      if (!results.length) {
        // Keep the flow so the admin can simply type another query.
        await this.send(chatId,
          `🔍 محصولی با «${query}» پیدا نشد.\nنام دیگری بفرستید، یا برگردید:`,
          [[{ text: "⬅️ فهرست محصولات", callback_data: "adm:edit" }],
           [{ text: "⬅️ پنل مدیریت", callback_data: "adm:menu" }]]);
        return true;
      }
      this.setFlow(chatId, null);
      const shown = results.slice(0, 20);
      const rows = shown.map((p) => {
        const cat = this.category(p.category);
        return [{ text: `✏️ ${String(p.name || "").slice(0, 45)}${cat ? ` — ${cat.name}` : ""}`,
                  callback_data: `adm:ep:${p.id}` }];
      });
      rows.push([{ text: "🔍 جستجوی دوباره", callback_data: "adm:search" }]);
      rows.push([{ text: "⬅️ فهرست محصولات", callback_data: "adm:edit" }]);
      rows.push([{ text: "⬅️ پنل مدیریت", callback_data: "adm:menu" }]);
      await this.send(chatId,
        `🔍 ${faNum(results.length)} محصول برای «${query}» پیدا شد` +
        (results.length > shown.length
          ? ` (فقط ${faNum(shown.length)} تای اول؛ جستجو را دقیق‌تر کنید)` : "") +
        ":\nبرای ویرایش یا حذف، یکی را انتخاب کنید:", rows);
      return true;
    }
    if (flow.type === "announce" && step === "text") {
      data.text = text;
      await this.askScheduleStart(chatId, flow);
      return true;
    }
    if ((flow.type === "announce" || flow.type === "discount")
        && (step === "schedule_start_custom" || step === "schedule_end_custom")) {
      const iso = parseTehranDateTime(text);
      if (!iso) {
        await this.send(chatId,
          "📅 قالب تاریخ درست نیست؛ مثلاً بفرستید:\n2026-12-31 09:00",
          [ShopBot.CANCEL_ROW]);
        return true;
      }
      if (step === "schedule_start_custom") {
        data.starts_at = iso;
        await this.askScheduleDuration(chatId, flow);
      } else {
        const startMs = data.starts_at ? Date.parse(data.starts_at) : Date.now();
        if (Date.parse(iso) <= startMs) {
          await this.send(chatId,
            "⚠️ تاریخ پایان باید بعد از شروع باشد؛ دوباره بفرستید:",
            [ShopBot.CANCEL_ROW]);
          return true;
        }
        await this.finishScheduled(chatId, flow, iso);
      }
      return true;
    }
    if ((flow.type === "announce" || flow.type === "discount")
        && (step === "schedule_start" || step === "schedule_duration")) {
      await this.send(chatId, "🗓 زمان‌بندی را با دکمه‌ها انتخاب کنید.");
      return true;
    }
    if (flow.type === "settings") {
      const field = step;
      if (!(field in SETTING_FIELDS)) { this.setFlow(chatId, null); return true; }
      const settings = this.cleanSettings();
      if (text === "-") {
        delete settings[field];
        this.saveSettings(settings);
        this.setFlow(chatId, null);
        await this.send(chatId, `${SETTING_FIELDS[field]} حذف شد ✅`);
        await this.sendAdminSettings(chatId);
        return true;
      }
      let value = text.trim();
      if (field === "card_number") {
        const digits = toEnDigits(value).replace(/[\s\-]/g, "");
        if (!/^\d{16}$/.test(digits)) {
          await this.send(chatId, "شماره کارت باید ۱۶ رقم باشد؛ دوباره بفرستید:",
            [ShopBot.CANCEL_ROW]);
          return true;
        }
        value = digits;
      } else if (NUMERIC_SETTING_FIELDS.includes(field)) {
        const parsed = parseIntFa(value);
        if (parsed === null) {
          await this.send(chatId, "مبلغ باید عدد (تومان) باشد؛ دوباره بفرستید:",
            [ShopBot.CANCEL_ROW]);
          return true;
        }
        value = parsed;
      } else if (field === "support_phone" || field === "whatsapp") {
        const digits = toEnDigits(value).replace(/[\s\-()]/g, "");
        if (!/^\+?\d{10,15}$/.test(digits)) {
          await this.send(chatId, "شماره معتبر نیست؛ دوباره بفرستید:",
            [ShopBot.CANCEL_ROW]);
          return true;
        }
        value = digits;
      } else if (value.length < 2) {
        await this.send(chatId, "مقدار را کامل بفرستید:", [ShopBot.CANCEL_ROW]);
        return true;
      }
      settings[field] = value;
      this.saveSettings(settings);
      this.setFlow(chatId, null);
      const shown = field === "card_number" ? formatCardNumber(value)
        : NUMERIC_SETTING_FIELDS.includes(field) ? `${faNum(value)} تومان` : value;
      const note = NUMERIC_SETTING_FIELDS.includes(field)
        ? "\nدر ربات همین حالا اعمال می‌شود؛ در فروشگاه (مینی‌اپ) پس از به‌روزرسانی بعدی دیده می‌شود."
        : "";
      await this.send(chatId, `${SETTING_FIELDS[field]} تنظیم شد ✅\n${shown}${note}`);
      await this.sendAdminSettings(chatId);
      return true;
    }
    if (flow.type === "broadcast" && step === "text") {
      if (text.length < 2) {
        await this.send(chatId, "متن پیام را کامل بفرستید:", [ShopBot.CANCEL_ROW]);
        return true;
      }
      data.text = text;
      flow.step = "confirm";
      const count = this.broadcastRecipients().length;
      await this.send(chatId,
        `📢 پیش‌نمایش پیام همگانی:\n\n${text}\n\n👥 گیرنده‌ها: ${faNum(count)} نفر مشتری\n📢 یک نسخه هم برای شما ارسال می‌شود.\nارسال شود؟`,
        [[{ text: "✅ بله، ارسال کن", callback_data: "adm:bc_send" }],
         ShopBot.CANCEL_ROW]);
      return true;
    }
    if (flow.type === "broadcast" && step === "confirm") {
      await this.send(chatId, "برای ارسال «✅ بله، ارسال کن» را بزنید، یا لغو کنید.",
        [ShopBot.CANCEL_ROW]);
      return true;
    }
    if (flow.type === "discount") {
      if (step === "code") {
        const code = text.trim().toUpperCase();
        if (!/^[A-Z0-9_-]{3,20}$/.test(code)) {
          await this.send(chatId,
            "کد باید ۳ تا ۲۰ حرف انگلیسی/عدد باشد؛ دوباره بفرستید:", [ShopBot.CANCEL_ROW]);
          return true;
        }
        data.code = code;
        flow.step = "percent";
        await this.send(chatId, "درصد تخفیف را بفرستید (۱ تا ۹۰):", [ShopBot.CANCEL_ROW]);
        return true;
      }
      if (step === "percent") {
        const pct = parseIntFa(text.replace(/٪/g, "").replace(/%/g, ""));
        if (pct === null || pct < 1 || pct > 90) {
          await this.send(chatId, "درصد باید عددی بین ۱ تا ۹۰ باشد؛ دوباره بفرستید:",
            [ShopBot.CANCEL_ROW]);
          return true;
        }
        data.percent = pct;
        await this.askScheduleStart(chatId, flow);
        return true;
      }
    }
    if (flow.type === "category") {
      const name = text.trim();
      if (name.length < 2 || name.length > 40) {
        await this.send(chatId, "نام دسته باید بین ۲ تا ۴۰ حرف باشد؛ دوباره بفرستید:",
          [ShopBot.CANCEL_ROW]);
        return true;
      }
      catalog.categories ||= [];
      const categories = catalog.categories;
      const categoryId = step === "rename" ? data.category_id : null;
      const parentId = step === "add" ? (data.parent_id || null) : null;
      if (categories.some((c) => String(c.name || "").trim() === name
          && c.id !== categoryId
          && (step === "rename" || (c.parent_id || null) === parentId))) {
        await this.send(chatId, `⚠️ دسته‌ای با نام «${name}» از قبل هست؛ نام دیگری بفرستید:`,
          [ShopBot.CANCEL_ROW]);
        return true;
      }
      let cid, done;
      if (step === "add") {
        const existing = new Set(categories.map((c) => c.id));
        cid = `c${Math.floor(Date.now() / 1000)}`;
        let n = 1;
        while (existing.has(cid)) { n++; cid = `c${Math.floor(Date.now() / 1000)}_${n}`; }
        categories.push({ id: cid, name, parent_id: parentId });
        done = parentId
          ? `🗂 زیر‌دسته «${name}» اضافه شد ✅`
          : `🗂 دسته «${name}» اضافه شد ✅`;
      } else if (step === "rename") {
        const cat = categories.find((c) => c.id === categoryId);
        if (!cat) {
          this.setFlow(chatId, null);
          await this.send(chatId, "دسته پیدا نشد.");
          return true;
        }
        const oldName = cat.name || "";
        cat.name = name;
        cid = categoryId;
        done = `🏷 نام دسته از «${oldName}» به «${name}» تغییر کرد ✅`;
      } else return false;
      this.store.touch("catalog");
      this.setFlow(chatId, null);
      await this.send(chatId,
        done + "\nهمین حالا در منوی مشتری و افزودن محصول در ربات دیده می‌شود؛ در فروشگاه (مینی‌اپ) پس از به‌روزرسانی بعدی دیده می‌شود.",
        [[{ text: "➕ افزودن محصول در این دسته", callback_data: `adm:addcat:${cid}` }],
         [{ text: "🗂 مدیریت دسته‌ها", callback_data: "adm:cats" }],
         [{ text: "🛠 پنل مدیریت", callback_data: "adm:menu" }]]);
      return true;
    }
    if (flow.type === "edit_product") {
      const productId = data.product_id;
      const prod = this.product(productId);
      if (!prod) {
        this.setFlow(chatId, null);
        await this.send(chatId, "محصول پیدا نشد.");
        return true;
      }
      let done;
      if (step === "video") {
        await this.send(chatId,
          "🎬 ویدیوی کوتاه محصول را بفرستید (حداکثر ۲۰ مگابایت).",
          [ShopBot.CANCEL_ROW]);
        return true;
      } else if (step === "price") {
        const price = parseIntFa(text);
        if (!price || price <= 0) {
          await this.send(chatId, "قیمت معتبر نیست؛ فقط عدد بفرستید:", [ShopBot.CANCEL_ROW]);
          return true;
        }
        prod.price_toman = price;
        done = `💰 قیمت «${prod.name || ""}» به ${priceText(prod)} تغییر کرد ✅`;
      } else if (step === "stock") {
        const stock = parseIntFa(text);
        if (stock === null) {
          await this.send(chatId, "موجودی باید عدد باشد؛ دوباره بفرستید:", [ShopBot.CANCEL_ROW]);
          return true;
        }
        prod.stock = stock;
        done = `📦 موجودی «${prod.name || ""}» به ${faNum(stock)} عدد تغییر کرد ✅`;
      } else if (step === "name") {
        if (text.length < 2) {
          await this.send(chatId, "نام را کامل بفرستید:", [ShopBot.CANCEL_ROW]);
          return true;
        }
        prod.name = text;
        done = `🏷 نام محصول به «${text}» تغییر کرد ✅`;
      } else return false;
      this.store.touch("catalog");
      this.setFlow(chatId, null);
      await this.send(chatId,
        done + "\nهمین حالا در ربات اعمال می‌شود؛ در فروشگاه (مینی‌اپ) پس از به‌روزرسانی بعدی دیده می‌شود.",
        [[{ text: "✏️ ویرایش همین محصول", callback_data: `adm:ep:${productId}` }],
         [{ text: "🛠 پنل مدیریت", callback_data: "adm:menu" }]]);
      return true;
    }
    if (flow.type === "add_product") {
      if (step === "name") {
        if (text.length < 2) {
          await this.send(chatId, "نام را کامل بفرستید:", [ShopBot.CANCEL_ROW]);
          return true;
        }
        data.name = text;
        flow.step = "price";
        await this.send(chatId,
          "➕ افزودن محصول — قدم ۳ از ۷\nقیمت به تومان را بفرستید (مثلاً ۵۰۰۰۰۰۰):",
          [ShopBot.CANCEL_ROW]);
        return true;
      }
      if (step === "price") {
        const price = parseIntFa(text);
        if (!price || price <= 0) {
          await this.send(chatId, "قیمت معتبر نیست؛ فقط عدد بفرستید:", [ShopBot.CANCEL_ROW]);
          return true;
        }
        data.price_toman = price;
        flow.step = "stock";
        await this.send(chatId,
          "➕ افزودن محصول — قدم ۴ از ۷\nموجودی (تعداد) را بفرستید:", [ShopBot.CANCEL_ROW]);
        return true;
      }
      if (step === "stock") {
        const stock = parseIntFa(text);
        if (stock === null) {
          await this.send(chatId, "موجودی باید عدد باشد؛ دوباره بفرستید:", [ShopBot.CANCEL_ROW]);
          return true;
        }
        data.stock = stock;
        flow.step = "description";
        await this.send(chatId,
          "➕ افزودن محصول — قدم ۵ از ۷\nتوضیح محصول را بفرستید (یا «-» برای رد کردن):",
          [ShopBot.CANCEL_ROW]);
        return true;
      }
      if (step === "description") {
        data.description = text === "-" ? "" : text;
        flow.step = "photo";
        await this.send(chatId,
          "➕ افزودن محصول — قدم ۶ از ۷\nحالا عکس محصول را بفرستید 📷",
          [[{ text: "بدون عکس", callback_data: "adm:nophoto" }], ShopBot.CANCEL_ROW]);
        return true;
      }
      if (step === "photo") {
        await this.send(chatId, "عکس محصول را بفرستید 📷 (یا «بدون عکس» را بزنید)",
          [[{ text: "بدون عکس", callback_data: "adm:nophoto" }], ShopBot.CANCEL_ROW]);
        return true;
      }
      if (step === "video") {
        await this.send(chatId,
          "🎬 ویدیوی کوتاه محصول را بفرستید (حداکثر ۲۰ مگابایت) یا «بدون ویدیو» را بزنید.",
          [[{ text: "بدون ویدیو", callback_data: "adm:novideo" }], ShopBot.CANCEL_ROW]);
        return true;
      }
      if (step === "category" || step === "subcategory") {
        await this.send(chatId, "دسته را با دکمه‌ها انتخاب کنید.");
        return true;
      }
    }
    return false;
  }

  async askProductVideo(chatId, flow, photoFileId) {
    flow.data.photo_file_id = photoFileId || null;
    flow.step = "video";
    await this.send(chatId,
      "➕ افزودن محصول — قدم ۷ از ۷\n🎬 اگر کلیپ/ویدیوی کوتاهی از محصول دارید بفرستید (حداکثر ۲۰ مگابایت)، وگرنه «بدون ویدیو» را بزنید.",
      [[{ text: "بدون ویدیو", callback_data: "adm:novideo" }], ShopBot.CANCEL_ROW]);
  }
  async finishAddProduct(chatId, flow, fileId, videoFileId = null) {
    const data = flow.data;
    const catalog = this.store.catalog;
    catalog.products ||= [];
    const existing = new Set(catalog.products.map((p) => p.id));
    let pid = `p${Math.floor(Date.now() / 1000)}`;
    let n = 1;
    while (existing.has(pid)) { n++; pid = `p${Math.floor(Date.now() / 1000)}_${n}`; }
    const placeholder = fileId ? "" : (catalog.products.find(
      (p) => p.category === data.category && p.photo_url) || {}).photo_url || "";
    const product = {
      id: pid, category: data.category, name: data.name,
      description: data.description || "",
      price_toman: data.price_toman, stock: data.stock,
      photo_url: placeholder, photo_urls: placeholder ? [placeholder] : [],
    };
    if (fileId) product.telegram_file_id = fileId;
    if (videoFileId) product.telegram_video_file_id = videoFileId;
    catalog.products.push(product);
    this.store.touch("catalog");
    this.setFlow(chatId, null);
    const cat = this.category(data.category);
    await this.send(chatId,
      `✅ محصول «${product.name}» اضافه شد.\n` +
      `🗂 دسته: ${cat ? cat.name : data.category}\n` +
      `💰 ${priceText(product)} | 📦 موجودی: ${faNum(product.stock)}` +
      (videoFileId ? "\n🎬 ویدیوی محصول هم اضافه شد." : "") + "\n" +
      "همین حالا در ربات دیده می‌شود؛ در فروشگاه (مینی‌اپ) بعد از به‌روزرسانی بعدی دیده می‌شود.",
      [[{ text: "📢 انتشار در کانال", callback_data: `adm:postprod:${pid}` }],
       [{ text: "➕ افزودن محصول دیگر", callback_data: "adm:add" }],
       [{ text: "🛠 پنل مدیریت", callback_data: "adm:menu" }]]);
    return product;
  }

  // ----- support relay -----
  async forwardSupportMessage(message, chatId, text) {
    const sender = message.from || {};
    const name = [sender.first_name, sender.last_name].filter(Boolean).join(" ") || "مشتری";
    const who = sender.username ? `${name} (@${sender.username}, ${chatId})`
                                 : `${name} (${chatId})`;
    const auto = autoReply(text);
    const marker = auto ? " (پاسخ خودکار داده شد)" : "";
    const supportMap = this.store.state.support_map;
    for (const aid of this.adminIds) {
      const result = await this.send(aid,
        `💬 پیام پشتیبانی از ${who}${marker}:\n${text}\n\nبرای پاسخ، روی همین پیام ریپلای بزنید.`);
      if (result?.message_id !== undefined && result?.message_id !== null) {
        supportMap[String(result.message_id)] = chatId;
      }
    }
    while (Object.keys(supportMap).length > 200) {
      delete supportMap[Object.keys(supportMap)[0]];
    }
    this.chatState(chatId).awaiting_support = true;
    this.store.touch("state");
    if (auto) {
      await this.send(chatId,
        `🤖 پاسخ خودکار پشتیبانی:\n${auto}\n\nاگه جواب‌تون رو نگرفتید، همین‌جا بنویسید تا صاحب فروشگاه جواب بده.`);
    } else {
      await this.send(chatId, "پیام‌تان رسید، به‌زودی جواب می‌دهیم ✅");
    }
  }
  async relayAdminReply(chatId, text, replyTo) {
    const customerChatId = this.store.state.support_map[String(replyTo.message_id)];
    if (customerChatId === undefined || customerChatId === null) return false;
    await this.send(customerChatId, `💬 پاسخ پشتیبانی:\n${text}`);
    await this.send(chatId, "ارسال شد ✅");
    return true;
  }

  // ----- update dispatch -----
  async handleCallback(callback, updateId = null) {
    const chat = callback.message?.chat || {};
    const chatId = chat.id;
    const data = callback.data || "";
    if (chatId === undefined || chatId === null || chat.type !== "private") {
      await this.answerCallback(callback.id);
      return;
    }
    if (data === "home") {
      await this.answerCallback(callback.id); await this.sendHome(chatId);
    } else if (data.startsWith("catall:")) {
      await this.answerCallback(callback.id);
      await this.sendCategory(chatId, data.slice(7), true);
    } else if (data.startsWith("cat:")) {
      await this.answerCallback(callback.id);
      await this.sendCategory(chatId, data.slice(4));
    } else if (data.startsWith("prod:")) {
      await this.answerCallback(callback.id);
      await this.sendProduct(chatId, data.slice(5));
    } else if (data.startsWith("add:")) {
      const productId = data.slice(4);
      const prod = this.product(productId);
      if (!prod) { await this.answerCallback(callback.id, "محصول پیدا نشد."); return; }
      const stock = stockOf(prod);
      if (stock !== null && stock <= 0) {
        await this.answerCallback(callback.id, "این محصول ناموجود است."); return;
      }
      const cart = this.chatState(chatId).cart;
      if (stock !== null && (cart[productId] || 0) >= stock) {
        await this.answerCallback(callback.id,
          `موجودی کافی نیست؛ فقط ${faNum(stock)} عدد مانده است.`);
        return;
      }
      cart[productId] = (cart[productId] || 0) + 1;
      await this.answerCallback(callback.id, "به سبد خرید اضافه شد ✅");
      await this.sendCart(chatId);
    } else if (data === "support") {
      await this.answerCallback(callback.id); await this.sendSupport(chatId);
    } else if (data === "myorders") {
      await this.answerCallback(callback.id); await this.sendMyOrders(chatId);
    } else if (data.startsWith("adm:")) {
      await this.handleAdminCallback(callback, chatId, data);
    } else if (data.startsWith("ord:")) {
      await this.handleOrderStatusCallback(callback, chatId, data);
    } else if (/^(rate|revskip|revtextskip):/.test(data)) {
      await this.handleReviewCallback(callback, chatId, data);
    } else if (data.startsWith("payok:")) {
      await this.handlePaymentConfirmCallback(callback, chatId, data);
    } else if (data === "cart") {
      await this.answerCallback(callback.id); await this.sendCart(chatId);
    } else if (data === "clear") {
      this.chatState(chatId).cart = {};
      this.chatState(chatId).checkout = null;
      await this.answerCallback(callback.id, "سبد خالی شد.");
      await this.sendCart(chatId);
    } else if (data === "checkout") {
      await this.answerCallback(callback.id); await this.startCheckout(chatId);
    } else if (data.startsWith("pay:")) {
      const method = data.slice(4);
      const checkout = this.chatState(chatId).checkout;
      if (!(method in PAYMENT_METHODS) || !checkout || checkout.step !== "payment") {
        await this.answerCallback(callback.id, "ابتدا ثبت سفارش را کامل کنید.");
        return;
      }
      checkout.data.payment_method = method;
      await this.answerCallback(callback.id, `روش پرداخت: ${PAYMENT_METHODS[method]}`);
      await this.finishOrder(chatId, updateId);
    } else {
      await this.answerCallback(callback.id);
    }
  }

  async handleMessage(message, updateId) {
    const chat = message.chat || {};
    const chatId = chat.id;
    if (chatId === undefined || chatId === null || chat.type !== "private") return;
    const webAppData = message.web_app_data;
    if (webAppData && typeof webAppData === "object" && "data" in webAppData) {
      await this.handleWebAppData(chatId, webAppData.data, updateId);
      return;
    }
    const text = (message.text || "").trim();
    if (!text) {
      const video = message.video || message.animation || null;
      if (video && video.file_id && this.isAdmin(chatId)) {
        const flow = this.adminFlow(chatId);
        if (flow && flow.step === "video") {
          if (video.file_size && video.file_size > 20 * 1024 * 1024) {
            await this.send(chatId,
              "⚠️ ویدیو بزرگ‌تر از ۲۰ مگابایت است و در فروشگاه پخش نمی‌شود؛ کلیپ کوتاه‌تری بفرستید" +
              (flow.type === "add_product" ? " یا «بدون ویدیو» را بزنید." : "."),
              flow.type === "add_product"
                ? [[{ text: "بدون ویدیو", callback_data: "adm:novideo" }],
                   ShopBot.CANCEL_ROW]
                : [ShopBot.CANCEL_ROW]);
            return;
          }
          if (flow.type === "add_product") {
            await this.finishAddProduct(chatId, flow,
              flow.data.photo_file_id || null, video.file_id);
          } else if (flow.type === "edit_product") {
            const prod = this.product(flow.data.product_id);
            if (prod) {
              prod.telegram_video_file_id = video.file_id;
              this.store.touch("catalog");
              this.setFlow(chatId, null);
              await this.send(chatId,
                `🎬 ویدیوی «${prod.name || ""}» اضافه شد ✅ در ربات و فروشگاه (مینی‌اپ) دیده می‌شود.`);
              await this.sendEditProduct(chatId, prod.id);
            }
          }
          return;
        }
      }
      const photos = message.photo || [];
      if (photos.length) {
        const largest = photos.reduce((a, b) =>
          ((b.file_size || 0) > (a.file_size || 0) ? b : a));
        const fileId = largest.file_id;
        const flow = this.isAdmin(chatId) ? this.adminFlow(chatId) : null;
        if (fileId && flow && flow.step === "photo") {
          await this.askProductVideo(chatId, flow, fileId);
        } else if (fileId) {
          await this.handleReceiptPhoto(message, chatId, fileId);
        }
      }
      return;
    }
    const parts = text.split(/\s+/);
    const command = parts[0].split("@")[0].toLowerCase();
    if (command === "/start") {
      const chatState = this.chatState(chatId);
      chatState.checkout = null;
      chatState.admin_flow = null;
      chatState.awaiting_support = false;
      chatState.pending_review = null;
      const payload = parts[1] || "";
      if (payload.startsWith("cat_") && this.category(payload.slice(4))) {
        await this.sendCategory(chatId, payload.slice(4));
      } else if (payload.startsWith("prod_") && this.product(payload.slice(5))) {
        await this.sendProduct(chatId, payload.slice(5));
      } else await this.sendHome(chatId);
    } else if (command === "/cart") {
      await this.sendCart(chatId);
    } else if (command === "/orders" || command === "/myorders") {
      await this.sendMyOrders(chatId);
    } else if (command === "/cancel") {
      const chatState = this.chatState(chatId);
      chatState.checkout = null;
      chatState.admin_flow = null;
      await this.send(chatId, "لغو شد.",
        [[{ text: "🛍 مشاهده دسته‌ها", callback_data: "home" }]]);
    } else if (this.isAdmin(chatId) && await this.handleAdminText(chatId, text)) {
      // consumed
    } else if (this.chatState(chatId).pending_review?.rating
               && await this.finishReview(chatId, text)) {
      // consumed
    } else if (this.chatState(chatId).checkout) {
      await this.handleCheckoutText(chatId, text);
    } else if (this.isAdmin(chatId)) {
      const replyTo = message.reply_to_message || {};
      if (replyTo.message_id !== undefined && replyTo.message_id !== null) {
        await this.relayAdminReply(chatId, text, replyTo);
      } else if (this.chatState(chatId).awaiting_support) {
        await this.forwardSupportMessage(message, chatId, text);
      } else {
        await this.send(chatId, "برای دیدن محصولات از دکمه‌ها استفاده کنید 👇",
          this.homeKeyboard(false, chatId));
      }
    } else {
      await this.forwardSupportMessage(message, chatId, text);
    }
  }

  async handleUpdate(update) {
    const updateId = update.update_id;
    const seen = this.store.state.seen_updates;
    if (Number.isInteger(updateId)) {
      if (seen.includes(updateId)) return; // webhook redelivery: dedupe
      seen.push(updateId);
      while (seen.length > 500) seen.shift();
      this.store.touch("state");
    }
    const chat = update.callback_query
      ? (update.callback_query.message?.chat || {})
      : (update.message?.chat || {});
    if (chat.type === "private") this.trackVisit(chat.id, updateId);
    await this.flushOutbox().catch(() => {});
    if (update.callback_query) await this.handleCallback(update.callback_query, updateId);
    else if (update.message) await this.handleMessage(update.message, updateId);
  }
}

// ---------- Worker entry ----------
function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...extraHeaders },
  });
}
function secretEquals(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || !a || !b) return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Public live catalog for the mini-app: categories + products exactly as
// stored in KV (admin add/edit/category changes appear immediately, no
// static rebuild). Internal fields (stock ledger, telegram file ids,
// discount codes) are not exposed.
export function publicCatalog(store, origin = "") {
  const catalog = store.catalog;
  return {
    shop_name: catalog.shop_name || "عالی‌جناب دکور",
    categories: (catalog.categories || []).map((c) => ({
      id: c.id, name: c.name, parent_id: c.parent_id || null })),
    products: (catalog.products || []).map((p) => {
      const proxy = p.telegram_file_id && origin
        ? `${origin}/photo/${encodeURIComponent(p.id)}` : "";
      return {
      id: p.id,
      category: p.category,
      name: p.name,
      description: p.description || "",
      price_toman: p.price_toman,
      old_price: p.old_price ?? null,
      stock: stockOf(p),
      photo_url: proxy || p.photo_url || "",
      photo_urls: proxy ? [proxy]
        : (p.photo_urls || (p.photo_url ? [p.photo_url] : [])),
      video_url: (p.telegram_video_file_id && origin)
        ? `${origin}/video/${encodeURIComponent(p.id)}`
        : (p.video_url || ""),
      reviews: [
        ...(p.reviews || []),
        ...store.reviews.filter((r) => r.product_id === p.id),
      ].filter((r) => r && typeof r.stars === "number")
       .map((r) => ({ name: r.name || "مشتری", stars: r.stars, text: r.text || "" })),
      };
    }),
    announcement: (store.data.announcement?.active
        && inWindow(store.data.announcement.starts_at,
                    store.data.announcement.ends_at))
      ? store.data.announcement.text || null : null,
    updated_at: new Date().toISOString(),
  };
}

export async function handleRequest(request, env, fetchImpl = (...args) => fetch(...args)) {
  const url = new URL(request.url);

  if (url.pathname === "/" && request.method === "GET") {
    return new Response("Aalijenab Decor shop bot (Cloudflare Workers) ✅\n",
      { headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }

  if (url.pathname === "/api/catalog") {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      } });
    }
    if (request.method !== "GET") return jsonResponse({ ok: false }, 405);
    const store = await new Store(env.SHOP_KV).load();
    await store.persist(); // write seed on first run
    return jsonResponse(publicCatalog(store, url.origin), 200, {
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=60",
    });
  }

  if (url.pathname.startsWith("/photo/")) {
    if (request.method !== "GET") return jsonResponse({ ok: false }, 405);
    if (!env.BOT_TOKEN) return jsonResponse({ ok: false, error: "bot not configured" }, 500);
    const productId = decodeURIComponent(url.pathname.slice("/photo/".length));
    const store = await new Store(env.SHOP_KV).load();
    // Only file_ids stored on catalog products are served (no open proxy).
    const prod = (store.catalog.products || []).find((p) => p.id === productId);
    if (!prod || !prod.telegram_file_id) {
      return jsonResponse({ ok: false, error: "photo not found" }, 404);
    }
    try {
      const metaRes = await fetchImpl(
        `https://api.telegram.org/bot${env.BOT_TOKEN}/getFile?file_id=${
          encodeURIComponent(prod.telegram_file_id)}`);
      const meta = await metaRes.json();
      const filePath = meta?.result?.file_path || "";
      if (!meta?.ok || !filePath || filePath.includes("..")) {
        return jsonResponse({ ok: false, error: "photo unavailable" }, 502);
      }
      const fileRes = await fetchImpl(
        `https://api.telegram.org/file/bot${env.BOT_TOKEN}/${filePath}`);
      if (!fileRes || (fileRes.ok === false)) {
        return jsonResponse({ ok: false, error: "photo unavailable" }, 502);
      }
      const upstreamType = fileRes.headers?.get?.("content-type") || "";
      const headers = {
        "Content-Type": upstreamType.startsWith("image/") ? upstreamType
          : (/\.png$/i.test(filePath) ? "image/png"
             : /\.webp$/i.test(filePath) ? "image/webp" : "image/jpeg"),
        "Cache-Control": "public, max-age=86400",
        "Access-Control-Allow-Origin": "*",
      };
      const body = fileRes.body
        || (fileRes.arrayBuffer ? await fileRes.arrayBuffer() : null);
      return new Response(body, { status: 200, headers });
    } catch (err) {
      console.error("photo proxy failed:", err);
      return jsonResponse({ ok: false, error: "photo unavailable" }, 502);
    }
  }

  if (url.pathname.startsWith("/video/")) {
    if (request.method !== "GET") return jsonResponse({ ok: false }, 405);
    if (!env.BOT_TOKEN) return jsonResponse({ ok: false, error: "bot not configured" }, 500);
    const productId = decodeURIComponent(url.pathname.slice("/video/".length));
    const store = await new Store(env.SHOP_KV).load();
    // Only video file_ids stored on catalog products are served.
    const prod = (store.catalog.products || []).find((p) => p.id === productId);
    if (!prod || !prod.telegram_video_file_id) {
      return jsonResponse({ ok: false, error: "video not found" }, 404);
    }
    try {
      const metaRes = await fetchImpl(
        `https://api.telegram.org/bot${env.BOT_TOKEN}/getFile?file_id=${
          encodeURIComponent(prod.telegram_video_file_id)}`);
      const meta = await metaRes.json();
      const filePath = meta?.result?.file_path || "";
      if (!meta?.ok || !filePath || filePath.includes("..")) {
        return jsonResponse({ ok: false, error: "video unavailable" }, 502);
      }
      const range = request.headers.get("Range");
      const fileRes = await fetchImpl(
        `https://api.telegram.org/file/bot${env.BOT_TOKEN}/${filePath}`,
        range ? { headers: { Range: range } } : undefined);
      if (!fileRes || (fileRes.ok === false && fileRes.status !== 206)) {
        return jsonResponse({ ok: false, error: "video unavailable" }, 502);
      }
      const headers = {
        "Content-Type": /\.webm$/i.test(filePath) ? "video/webm"
          : /\.mov$/i.test(filePath) ? "video/quicktime" : "video/mp4",
        "Cache-Control": "public, max-age=86400",
        "Access-Control-Allow-Origin": "*",
        "Accept-Ranges": "bytes",
      };
      for (const h of ["content-length", "content-range"]) {
        const v = fileRes.headers?.get?.(h);
        if (v) headers[h === "content-length" ? "Content-Length" : "Content-Range"] = v;
      }
      const body = fileRes.body
        || (fileRes.arrayBuffer ? await fileRes.arrayBuffer() : null);
      return new Response(body,
        { status: fileRes.status === 206 ? 206 : 200, headers });
    } catch (err) {
      console.error("video proxy failed:", err);
      return jsonResponse({ ok: false, error: "video unavailable" }, 502);
    }
  }

  if (url.pathname === "/setup") {
    if (!secretEquals(url.searchParams.get("key") || "", env.WEBHOOK_SECRET || "")) {
      return jsonResponse({ ok: false, error: "unauthorized" }, 401);
    }
    if (!env.BOT_TOKEN) return jsonResponse({ ok: false, error: "BOT_TOKEN not set" }, 500);
    const bot = new ShopBot(env, await new Store(env.SHOP_KV).load(), fetchImpl);
    const action = url.searchParams.get("action") || "set";
    try {
      if (action === "info") {
        return jsonResponse({ ok: true, result: await bot.api("getWebhookInfo", null, 0) });
      }
      if (action === "delete") {
        return jsonResponse({ ok: true,
          result: await bot.api("deleteWebhook", { drop_pending_updates: false }, 0) });
      }
      const webhookUrl = `${url.origin}/webhook`;
      const result = await bot.api("setWebhook", {
        url: webhookUrl,
        secret_token: env.WEBHOOK_SECRET,
        allowed_updates: ["message", "callback_query"],
        drop_pending_updates: false,
      }, 0);
      return jsonResponse({ ok: true, webhook_url: webhookUrl, result });
    } catch (err) {
      return jsonResponse({ ok: false, error: String(err.message || err) }, 502);
    }
  }

  if (url.pathname === "/webhook") {
    if (request.method !== "POST") return jsonResponse({ ok: false }, 405);
    if (!env.WEBHOOK_SECRET || !env.BOT_TOKEN) {
      return jsonResponse({ ok: false, error: "bot not configured" }, 500);
    }
    const header = request.headers.get("X-Telegram-Bot-Api-Secret-Token") || "";
    if (!secretEquals(header, env.WEBHOOK_SECRET)) {
      return jsonResponse({ ok: false, error: "unauthorized" }, 401);
    }
    let update;
    try { update = await request.json(); }
    catch { return jsonResponse({ ok: false, error: "bad json" }, 400); }
    const store = await new Store(env.SHOP_KV).load();
    const bot = new ShopBot(env, store, fetchImpl);
    try {
      await bot.handleUpdate(update);
    } catch (err) {
      // Persist whatever state changed, then still answer 200 so Telegram
      // does not retry-storm; the error is visible in Workers logs.
      console.error("handleUpdate failed:", err);
      await store.persist().catch(() => {});
      return jsonResponse({ ok: true, handled: false });
    }
    await store.persist();
    return jsonResponse({ ok: true });
  }

  return jsonResponse({ ok: false, error: "not found" }, 404);
}

export async function handleScheduled(env, fetchImpl = (...args) => fetch(...args),
                                      nowMs = Date.now()) {
  if (!env.BOT_TOKEN) return 0;
  const store = await new Store(env.SHOP_KV).load();
  const bot = new ShopBot(env, store, fetchImpl);
  const sent = await bot.sendAbandonedReminders(nowMs);
  await bot.deleteExpiredChannelPosts(nowMs);
  await store.persist();
  return sent;
}

export default {
  fetch(request, env) {
    return handleRequest(request, env);
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(handleScheduled(env).catch((err) =>
      console.error("scheduled failed:", err)));
  },
};
