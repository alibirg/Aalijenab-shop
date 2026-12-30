// Smoke/unit tests with mocked KV + Telegram fetch. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { handleRequest, Store, ShopBot } from "../src/index.js";

const ADMIN = 8627142645;
const CUSTOMER = 111;

function mockKV() {
  const map = new Map();
  return {
    map,
    async get(key, type) {
      const v = map.get(key);
      if (v === undefined) return null;
      return type === "json" ? JSON.parse(v) : v;
    },
    async put(key, value) { map.set(key, value); },
  };
}

function harness() {
  const kv = mockKV();
  const calls = [];
  let msgId = 0;
  const fetchImpl = async (url, opts = {}) => {
    const method = String(url).split("/").pop();
    const payload = opts.body ? JSON.parse(opts.body) : null;
    calls.push({ method, payload });
    const result = method === "getMe"
      ? { username: "AalijenabDecorbot" }
      : { message_id: ++msgId };
    return { json: async () => ({ ok: true, result }) };
  };
  const env = {
    SHOP_KV: kv,
    BOT_TOKEN: "test-token-not-real",
    WEBHOOK_SECRET: "test-secret",
    MINI_APP_URL: "https://aalijenab-shop.ali-birg.workers.dev/",
  };
  let uid = 1000;
  const send = (update) => handleRequest(new Request("https://bot.example/webhook", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Telegram-Bot-Api-Secret-Token": "test-secret",
    },
    body: JSON.stringify({ update_id: ++uid, ...update }),
  }), env, fetchImpl);
  const msg = (chatId, text, extra = {}) => send({
    message: { chat: { id: chatId, type: "private" }, text,
               from: { first_name: "تست" }, ...extra },
  });
  const cb = (chatId, data) => send({
    callback_query: { id: String(uid), data,
                      message: { chat: { id: chatId, type: "private" } } },
  });
  const textsTo = (chatId) => calls
    .filter((c) => c.method === "sendMessage" && c.payload.chat_id === chatId)
    .map((c) => c.payload.text);
  const lastKeyboard = (chatId) => {
    const sent = calls.filter((c) => c.method === "sendMessage"
      && c.payload.chat_id === chatId && c.payload.reply_markup);
    return sent[sent.length - 1]?.payload.reply_markup.inline_keyboard;
  };
  return { kv, calls, env, fetchImpl, send, msg, cb, textsTo, lastKeyboard };
}

test("webhook rejects wrong secret, health and catalog endpoints work", async () => {
  const h = harness();
  const bad = await handleRequest(new Request("https://bot.example/webhook", {
    method: "POST", body: "{}",
    headers: { "X-Telegram-Bot-Api-Secret-Token": "wrong" },
  }), h.env, h.fetchImpl);
  assert.equal(bad.status, 401);

  const health = await handleRequest(
    new Request("https://bot.example/"), h.env, h.fetchImpl);
  assert.equal(health.status, 200);

  const res = await handleRequest(
    new Request("https://bot.example/api/catalog"), h.env, h.fetchImpl);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), "*");
  const catalog = await res.json();
  assert.equal(catalog.categories.length, 5);
  assert.equal(catalog.products.length, 20);
  assert.ok(catalog.products[0].price_toman > 0);
  assert.equal(catalog.discount_codes, undefined); // not exposed
  assert.ok(h.kv.map.has("catalog")); // seeded into KV
});

test("/start home: web-app button, categories, admin button only for admin", async () => {
  const h = harness();
  await h.msg(CUSTOMER, "/start");
  let kb = h.lastKeyboard(CUSTOMER);
  assert.equal(kb[0][0].web_app.url, "https://aalijenab-shop.ali-birg.workers.dev/");
  assert.ok(kb.flat().some((b) => b.callback_data === "cat:chandelier"));
  assert.ok(!kb.flat().some((b) => b.callback_data === "adm:menu"));
  assert.ok(h.textsTo(CUSTOMER).some((t) => t.includes("خوش آمدید")));

  await h.msg(ADMIN, "/start");
  kb = h.lastKeyboard(ADMIN);
  assert.ok(kb.flat().some((b) => b.callback_data === "adm:menu"));
});

test("deep links cat_ and prod_", async () => {
  const h = harness();
  await h.msg(CUSTOMER, "/start cat_painting");
  assert.ok(h.textsTo(CUSTOMER).some((t) => t.includes("تابلو")));
  await h.msg(CUSTOMER, "/start prod_pa1");
  assert.ok(h.calls.some((c) => ["sendPhoto", "sendMediaGroup"].includes(c.method)));
});

test("in-bot checkout: order saved, stock decremented, admins notified, dedupe", async () => {
  const h = harness();
  await h.cb(CUSTOMER, "add:la1"); // stock 12
  await h.cb(CUSTOMER, "checkout");
  await h.msg(CUSTOMER, "علی تست");
  await h.msg(CUSTOMER, "09123456789");
  await h.msg(CUSTOMER, "مسجد سلیمان، خیابان نمونه، پلاک ۱");
  await h.cb(CUSTOMER, "pay:cod");
  assert.ok(h.textsTo(CUSTOMER).some((t) => t.includes("سفارش شما ثبت شد")));
  assert.ok(h.textsTo(ADMIN).some((t) => t.includes("سفارش جدید")));
  const orders = JSON.parse(h.kv.map.get("orders"));
  assert.equal(orders.length, 1);
  assert.equal(orders[0].total_toman, 2400000 + 150000);
  const catalog = JSON.parse(h.kv.map.get("catalog"));
  assert.equal(catalog.products.find((p) => p.id === "la1").stock, 11);

  // Redelivered update_id is ignored.
  const before = h.calls.length;
  const dup = { update_id: 1001, message: {
    chat: { id: CUSTOMER, type: "private" }, text: "/start" } };
  await handleRequest(new Request("https://bot.example/webhook", {
    method: "POST",
    headers: { "X-Telegram-Bot-Api-Secret-Token": "test-secret" },
    body: JSON.stringify(dup),
  }), h.env, h.fetchImpl);
  assert.equal(h.calls.length, before);
});

test("mini-app order: totals recomputed, discount validated server-side", async () => {
  const h = harness();
  const order = {
    type: "order", items: [{ id: "la1", qty: 2 }],
    name: "مشتری نمونه", phone: "+989123456789",
    address: "اهواز، کیان‌آباد", total: 1, // client total must be ignored
    discount_code: "welcome10", payment_method: "card",
    postal_code: "۶۱۳۳۹۱۲۳۴۵",
  };
  await h.send({ message: { chat: { id: CUSTOMER, type: "private" },
    web_app_data: { data: JSON.stringify(order) } } });
  const orders = JSON.parse(h.kv.map.get("orders"));
  assert.equal(orders.length, 1);
  assert.equal(orders[0].subtotal_toman, 4800000);
  assert.equal(orders[0].discount_amount_toman, 480000);
  assert.equal(orders[0].shipping_toman, 150000);
  assert.equal(orders[0].total_toman, 4800000 - 480000 + 150000);
  assert.equal(orders[0].customer.phone, "09123456789");
  assert.equal(orders[0].customer.postal_code, "6133912345");

  await h.send({ message: { chat: { id: CUSTOMER, type: "private" },
    web_app_data: { data: JSON.stringify({ ...order, discount_code: "NOPE" }) } } });
  assert.equal(JSON.parse(h.kv.map.get("orders")).length, 1);
  assert.ok(h.textsTo(CUSTOMER).some((t) => t.includes("کد تخفیف معتبر نیست")));
});

test("admin guard: customer cannot open panel or change order status", async () => {
  const h = harness();
  await h.cb(CUSTOMER, "adm:menu");
  assert.ok(h.calls.some((c) => c.method === "answerCallbackQuery"
    && c.payload.text?.includes("فقط مدیر")));
  await h.cb(CUSTOMER, "adm:catadd");
  await h.msg(CUSTOMER, "دسته تستی"); // treated as support, not a category
  const catalog = JSON.parse(h.kv.map.get("catalog"));
  assert.equal(catalog.categories.length, 5);
});

test("category management: add, duplicate rejected, rename, delete rules", async () => {
  const h = harness();
  await h.cb(ADMIN, "adm:cats");
  await h.cb(ADMIN, "adm:catadd");
  await h.msg(ADMIN, "آینه دکوراتیو");
  assert.ok(h.textsTo(ADMIN).some((t) => t.includes("دسته «آینه دکوراتیو» اضافه شد")));
  let catalog = JSON.parse(h.kv.map.get("catalog"));
  const added = catalog.categories.find((c) => c.name === "آینه دکوراتیو");
  assert.ok(added);
  // visible in customer menu at once
  await h.msg(CUSTOMER, "/start");
  assert.ok(h.lastKeyboard(CUSTOMER).flat()
    .some((b) => b.callback_data === `cat:${added.id}`));

  // duplicate name rejected
  await h.cb(ADMIN, "adm:catadd");
  await h.msg(ADMIN, "آینه دکوراتیو");
  assert.ok(h.textsTo(ADMIN).some((t) => t.includes("از قبل هست")));
  await h.cb(ADMIN, "adm:cancel");

  // rename
  await h.cb(ADMIN, `adm:catren:${added.id}`);
  await h.msg(ADMIN, "آینه");
  catalog = JSON.parse(h.kv.map.get("catalog"));
  assert.equal(catalog.categories.find((c) => c.id === added.id).name, "آینه");

  // delete non-empty category blocked with count
  await h.cb(ADMIN, "adm:catdel:chandelier");
  assert.ok(h.textsTo(ADMIN).some((t) => t.includes("حذف نمی‌شود")));

  // delete empty category with confirmation
  await h.cb(ADMIN, `adm:catdel:${added.id}`);
  await h.cb(ADMIN, `adm:catdelok:${added.id}`);
  catalog = JSON.parse(h.kv.map.get("catalog"));
  assert.ok(!catalog.categories.some((c) => c.id === added.id));
});

test("add product step-by-step incl. new category shortcut and photo", async () => {
  const h = harness();
  await h.cb(ADMIN, "adm:add");
  assert.ok(h.textsTo(ADMIN).some((t) => t.includes("قدم ۱ از ۷")));
  assert.ok(h.lastKeyboard(ADMIN).flat()
    .some((b) => b.callback_data === "adm:catadd")); // create category inline
  await h.cb(ADMIN, "adm:cat:clock");
  await h.msg(ADMIN, "ساعت دیواری تست");
  await h.msg(ADMIN, "۳۵۰۰۰۰۰");
  await h.msg(ADMIN, "7");
  await h.msg(ADMIN, "بدنه چوبی");
  await h.send({ message: { chat: { id: ADMIN, type: "private" },
    photo: [{ file_id: "photo-file-id", file_size: 100 }] } });
  assert.ok(h.textsTo(ADMIN).some((t) => t.includes("قدم ۷ از ۷")));
  await h.cb(ADMIN, "adm:novideo");
  assert.ok(h.textsTo(ADMIN).some((t) => t.includes("محصول «ساعت دیواری تست» اضافه شد")));
  const catalog = JSON.parse(h.kv.map.get("catalog"));
  const prod = catalog.products.find((p) => p.name === "ساعت دیواری تست");
  assert.equal(prod.price_toman, 3500000);
  assert.equal(prod.stock, 7);
  assert.equal(prod.telegram_file_id, "photo-file-id");
  // live catalog API reflects it immediately
  const res = await handleRequest(
    new Request("https://bot.example/api/catalog"), h.env, h.fetchImpl);
  const pub = await res.json();
  assert.ok(pub.products.some((p) => p.id === prod.id));
  assert.equal(pub.products.find((p) => p.id === prod.id).telegram_file_id, undefined);
});

test("order lifecycle: receipt, payok, shipped+tracking, delivered+review, cancel restores stock", async () => {
  const h = harness();
  await h.cb(CUSTOMER, "add:la1");
  await h.cb(CUSTOMER, "checkout");
  await h.msg(CUSTOMER, "مشتری نمونه");
  await h.msg(CUSTOMER, "09123456789");
  await h.msg(CUSTOMER, "آدرس کامل نمونه برای ارسال");
  await h.cb(CUSTOMER, "pay:card");
  const orderId = JSON.parse(h.kv.map.get("orders"))[0].order_id;

  // receipt photo -> admins get payok button
  await h.send({ message: { chat: { id: CUSTOMER, type: "private" },
    photo: [{ file_id: "receipt-id", file_size: 10 }],
    from: { first_name: "مشتری" } } });
  assert.ok(h.calls.some((c) => c.method === "sendPhoto"
    && c.payload.caption?.includes("رسید پرداخت")));
  await h.cb(ADMIN, `payok:${orderId}`);
  let order = JSON.parse(h.kv.map.get("orders"))[0];
  assert.equal(order.payment_confirmed, true);
  assert.equal(order.status, "تأیید شد");
  assert.ok(h.textsTo(CUSTOMER).some((t) => t.includes("پرداخت سفارش")));

  // shipped asks tracking code
  await h.cb(ADMIN, `ord:${orderId}:shipped`);
  await h.msg(ADMIN, "1234567890");
  order = JSON.parse(h.kv.map.get("orders"))[0];
  assert.equal(order.status, "ارسال شد");
  assert.equal(order.tracking_code, "1234567890");
  assert.ok(h.textsTo(CUSTOMER).some((t) => t.includes("کد رهگیری پستی")));

  // delivered -> review prompt -> rate -> text
  await h.cb(ADMIN, `ord:${orderId}:delivered`);
  assert.ok(h.textsTo(CUSTOMER).some((t) => t.includes("چقدر راضی بودید")));
  await h.cb(CUSTOMER, `rate:${orderId}:la1:5`);
  await h.msg(CUSTOMER, "عالی بود");
  const reviews = JSON.parse(h.kv.map.get("reviews"));
  assert.equal(reviews.length, 1);
  assert.equal(reviews[0].stars, 5);

  // cancel restores stock once
  const stockBefore = JSON.parse(h.kv.map.get("catalog"))
    .products.find((p) => p.id === "la1").stock;
  await h.cb(ADMIN, `ord:${orderId}:cancelled`);
  await h.cb(ADMIN, `ord:${orderId}:cancelled`);
  const stockAfter = JSON.parse(h.kv.map.get("catalog"))
    .products.find((p) => p.id === "la1").stock;
  assert.equal(stockAfter, stockBefore + 1);
});

test("support relay with auto-reply and admin reply", async () => {
  const h = harness();
  await h.msg(CUSTOMER, "هزینه ارسال چقدره؟");
  assert.ok(h.textsTo(CUSTOMER).some((t) => t.includes("پاسخ خودکار")));
  const forwarded = h.calls.find((c) => c.method === "sendMessage"
    && c.payload.chat_id === ADMIN && c.payload.text.includes("پیام پشتیبانی"));
  assert.ok(forwarded);
  // admin replies to the forwarded message (message_id assigned by mock)
  const state = JSON.parse(h.kv.map.get("state"));
  const adminMsgId = Object.keys(state.support_map)[0];
  await h.send({ message: { chat: { id: ADMIN, type: "private" },
    text: "سلام، ارسال ۱۵۰ هزار تومان است.",
    reply_to_message: { message_id: Number(adminMsgId) } } });
  assert.ok(h.textsTo(CUSTOMER).some((t) => t.includes("پاسخ پشتیبانی")));
});

test("admin: discount code, settings card, announcement, stats, broadcast", async () => {
  const h = harness();
  await h.msg(CUSTOMER, "/start"); // known customer for broadcast/stats
  await h.cb(ADMIN, "adm:discount");
  await h.msg(ADMIN, "fest15");
  await h.msg(ADMIN, "۱۵");
  await h.cb(ADMIN, "adm:sched:start:now");
  await h.cb(ADMIN, "adm:sched:dur:0");
  let catalog = JSON.parse(h.kv.map.get("catalog"));
  assert.equal(catalog.discount_codes.FEST15.percent, 15);
  assert.equal(catalog.discount_codes.FEST15.ends_at, null);

  await h.cb(ADMIN, "adm:set:card_number");
  await h.msg(ADMIN, "6037991234567890");
  const settings = JSON.parse(h.kv.map.get("settings"));
  assert.equal(settings.card_number, "6037991234567890");

  await h.cb(ADMIN, "adm:ann_new");
  await h.msg(ADMIN, "🎉 جشنواره تست");
  await h.cb(ADMIN, "adm:sched:start:now");
  await h.cb(ADMIN, "adm:sched:dur:0");
  assert.equal(JSON.parse(h.kv.map.get("announcement")).text, "🎉 جشنواره تست");

  await h.cb(ADMIN, "adm:stats");
  assert.ok(h.textsTo(ADMIN).some((t) => t.includes("آمار فروشگاه")
    && t.includes("FEST15")));

  await h.cb(ADMIN, "adm:broadcast");
  await h.msg(ADMIN, "سلام به همه مشتری‌ها");
  assert.ok(h.textsTo(ADMIN).some((t) => t.includes("پیش‌نمایش پیام همگانی")));
  await h.cb(ADMIN, "adm:bc_send");
  assert.ok(h.textsTo(CUSTOMER).includes("سلام به همه مشتری‌ها"));
  assert.ok(h.textsTo(ADMIN).some((t) => t.includes("پیام همگانی ارسال شد")));
});

test("edit product price/stock/name and delete", async () => {
  const h = harness();
  await h.cb(ADMIN, "adm:ef:price:la1");
  await h.msg(ADMIN, "۲۶۰۰۰۰۰");
  await h.cb(ADMIN, "adm:ef:stock:la1");
  await h.msg(ADMIN, "3");
  let catalog = JSON.parse(h.kv.map.get("catalog"));
  let prod = catalog.products.find((p) => p.id === "la1");
  assert.equal(prod.price_toman, 2600000);
  assert.equal(prod.stock, 3);
  await h.cb(ADMIN, "adm:ef:del:la1");
  await h.cb(ADMIN, "adm:delok:la1");
  catalog = JSON.parse(h.kv.map.get("catalog"));
  assert.ok(!catalog.products.some((p) => p.id === "la1"));
});

test("/setup requires secret and calls setWebhook with secret_token", async () => {
  const h = harness();
  const denied = await handleRequest(
    new Request("https://bot.example/setup?key=nope"), h.env, h.fetchImpl);
  assert.equal(denied.status, 401);
  const ok = await handleRequest(
    new Request("https://bot.example/setup?key=test-secret"), h.env, h.fetchImpl);
  assert.equal(ok.status, 200);
  const call = h.calls.find((c) => c.method === "setWebhook");
  assert.equal(call.payload.url, "https://bot.example/webhook");
  assert.equal(call.payload.secret_token, "test-secret");
  assert.deepEqual(call.payload.allowed_updates, ["message", "callback_query"]);
});

test("Store seeds catalog/announcement only when KV empty", async () => {
  const kv = mockKV();
  const store = await new Store(kv).load();
  assert.equal(store.catalog.products.length, 20);
  await store.persist();
  // second load keeps admin edits
  const edited = JSON.parse(kv.map.get("catalog"));
  edited.products = [];
  kv.map.set("catalog", JSON.stringify(edited));
  const store2 = await new Store(kv).load();
  assert.equal(store2.catalog.products.length, 0);
  const bot = new ShopBot({ BOT_TOKEN: "x" }, store2, async () => {
    throw new Error("unused");
  });
  assert.equal(bot.miniAppUrl, "https://aalijenab-shop.ali-birg.workers.dev/");
  assert.deepEqual(bot.adminIds, [8627142645, 966948939]);
});

test("subcategories: add under main, browse, add product, delete guard", async () => {
  const h = harness();
  // create main «آینه» then subcategory «آینه قدی»
  await h.cb(ADMIN, "adm:catadd");
  await h.msg(ADMIN, "آینه");
  let catalog = JSON.parse(h.kv.map.get("catalog"));
  const main = catalog.categories.find((c) => c.name === "آینه");
  assert.equal(main.parent_id, null);
  await h.cb(ADMIN, `adm:subadd:${main.id}`);
  await h.msg(ADMIN, "آینه قدی");
  catalog = JSON.parse(h.kv.map.get("catalog"));
  const sub = catalog.categories.find((c) => c.name === "آینه قدی");
  assert.equal(sub.parent_id, main.id);

  // customer home shows main only, not subcategory
  await h.msg(CUSTOMER, "/start");
  const home = h.lastKeyboard(CUSTOMER).flat().map((b) => b.callback_data);
  assert.ok(home.includes(`cat:${main.id}`));
  assert.ok(!home.includes(`cat:${sub.id}`));
  // main -> subcategory menu with «همه»
  await h.cb(CUSTOMER, `cat:${main.id}`);
  const menu = h.lastKeyboard(CUSTOMER).flat().map((b) => b.callback_data);
  assert.ok(menu.includes(`cat:${sub.id}`));
  assert.ok(menu.includes(`catall:${main.id}`));
  // deep link to main also works
  await h.msg(CUSTOMER, `/start cat_${main.id}`);
  assert.ok(h.textsTo(CUSTOMER).some((t) => t.includes("زیر‌دسته")));

  // add product: pick main, then subcategory
  await h.cb(ADMIN, "adm:add");
  await h.cb(ADMIN, `adm:cat:${main.id}`);
  assert.ok(h.lastKeyboard(ADMIN).flat()
    .some((b) => b.callback_data === `adm:subcat:${sub.id}`));
  await h.cb(ADMIN, `adm:subcat:${sub.id}`);
  await h.msg(ADMIN, "آینه قدی طلایی");
  await h.msg(ADMIN, "5000000");
  await h.msg(ADMIN, "2");
  await h.msg(ADMIN, "شیک و مدرن");
  await h.cb(ADMIN, "adm:nophoto");
  await h.cb(ADMIN, "adm:novideo");
  catalog = JSON.parse(h.kv.map.get("catalog"));
  const prod = catalog.products.find((p) => p.name === "آینه قدی طلایی");
  assert.equal(prod.category, sub.id);

  // customer sees it under subcategory and under «همه»
  await h.cb(CUSTOMER, `cat:${sub.id}`);
  assert.ok(h.lastKeyboard(CUSTOMER).flat()
    .some((b) => b.callback_data === `prod:${prod.id}`));
  await h.cb(CUSTOMER, `catall:${main.id}`);
  assert.ok(h.lastKeyboard(CUSTOMER).flat()
    .some((b) => b.callback_data === `prod:${prod.id}`));

  // catalog API exposes parent_id
  const res = await handleRequest(
    new Request("https://bot.example/api/catalog"), h.env, h.fetchImpl);
  const pub = await res.json();
  assert.equal(pub.categories.find((c) => c.id === sub.id).parent_id, main.id);
  assert.equal(pub.categories.find((c) => c.id === "lamp").parent_id, null);

  // main with subcategory cannot be deleted
  await h.cb(ADMIN, `adm:catdel:${main.id}`);
  assert.ok(h.textsTo(ADMIN).some((t) => t.includes("حذف نمی‌شود")));
  catalog = JSON.parse(h.kv.map.get("catalog"));
  assert.ok(catalog.categories.some((c) => c.id === main.id));
});

test("photo proxy: catalog photo_url and /photo/<id> serve telegram photo only", async () => {
  const h = harness();
  await h.cb(ADMIN, "adm:addcat:clock");
  await h.msg(ADMIN, "ساعت عکس‌دار");
  await h.msg(ADMIN, "1000000");
  await h.msg(ADMIN, "3");
  await h.msg(ADMIN, "-");
  await h.send({ message: { chat: { id: ADMIN, type: "private" },
    photo: [{ file_id: "real-file-id", file_size: 100 }] } });
  await h.cb(ADMIN, "adm:novideo");
  const catalog = JSON.parse(h.kv.map.get("catalog"));
  const prod = catalog.products.find((p) => p.name === "ساعت عکس‌دار");
  assert.equal(prod.photo_url, ""); // no borrowed placeholder

  const res = await handleRequest(
    new Request("https://bot.example/api/catalog"), h.env, h.fetchImpl);
  const pub = await res.json();
  assert.equal(pub.products.find((p) => p.id === prod.id).photo_url,
    `https://bot.example/photo/${prod.id}`);

  const photoFetch = async (url) => {
    if (String(url).includes("/getFile")) {
      return { ok: true, json: async () => (
        { ok: true, result: { file_path: "photos/file_1.jpg" } }) };
    }
    return { ok: true, body: "JPEGDATA",
             headers: { get: () => "image/jpeg" } };
  };
  const img = await handleRequest(
    new Request(`https://bot.example/photo/${prod.id}`), h.env, photoFetch);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get("Content-Type"), "image/jpeg");
  assert.match(img.headers.get("Cache-Control"), /max-age=86400/);
  assert.equal(await img.text(), "JPEGDATA");

  // unknown product / product without telegram photo -> 404 (no open proxy)
  const missing = await handleRequest(
    new Request("https://bot.example/photo/nope"), h.env, photoFetch);
  assert.equal(missing.status, 404);
  const noPhoto = await handleRequest(
    new Request("https://bot.example/photo/ch1"), h.env, photoFetch);
  assert.equal(noPhoto.status, 404);
});

test("admin product search: button, Persian-normalized match, no results, admin-only", async () => {
  const h = harness();
  // edit list carries the search button; existing list still works
  await h.cb(ADMIN, "adm:edit");
  let kb = h.lastKeyboard(ADMIN);
  assert.ok(kb.flat().some((b) => b.callback_data === "adm:search"));
  assert.ok(kb.flat().some((b) => b.callback_data.startsWith("adm:ep:")));

  // non-admin cannot open search
  await h.cb(CUSTOMER, "adm:search");
  assert.ok(!h.textsTo(CUSTOMER).some((t) => t.includes("جستجوی محصول\n")));

  // search with Arabic ي/ك and plain ا for آ: «كريستالي» matches لوستر کریستالی نمونه
  await h.cb(ADMIN, "adm:search");
  assert.ok(h.textsTo(ADMIN).some((t) => t.includes("بخشی از نام محصول")));
  await h.msg(ADMIN, "كريستالي");
  kb = h.lastKeyboard(ADMIN);
  const hits = kb.flat().filter((b) => b.callback_data.startsWith("adm:ep:"));
  assert.equal(hits.length, 1);
  assert.ok(hits[0].text.includes("کریستالی"));
  // result leads to the existing edit page (price/stock/name/delete/publish)
  await h.cb(ADMIN, hits[0].callback_data);
  kb = h.lastKeyboard(ADMIN);
  for (const prefix of ["adm:ef:price:", "adm:ef:stock:", "adm:ef:name:",
                        "adm:ef:del:", "adm:postprod:"]) {
    assert.ok(kb.flat().some((b) => b.callback_data.startsWith(prefix)), prefix);
  }

  // category-name search: «ساعت» finds clock products
  await h.cb(ADMIN, "adm:search");
  await h.msg(ADMIN, "ساعت دیواری");
  kb = h.lastKeyboard(ADMIN);
  assert.ok(kb.flat().filter((b) => b.callback_data.startsWith("adm:ep:")).length >= 2);

  // no results: message + can retry by typing again in same flow
  await h.cb(ADMIN, "adm:search");
  await h.msg(ADMIN, "چیزناموجودxyz");
  assert.ok(h.textsTo(ADMIN).some((t) => t.includes("پیدا نشد")));
  await h.msg(ADMIN, "اباژور"); // plain ا matches آباژور products
  kb = h.lastKeyboard(ADMIN);
  assert.ok(kb.flat().some((b) => b.callback_data.startsWith("adm:ep:")));

  // cancel/back from search prompt
  await h.cb(ADMIN, "adm:search");
  await h.cb(ADMIN, "adm:edit");
  assert.ok(h.textsTo(ADMIN).some((t) => t.includes("ویرایش محصول")));
});

test("abandoned checkout reminder: once after delay, resume, no spam", async () => {
  const { handleScheduled } = await import("../src/index.js");
  const h = harness();
  await h.cb(CUSTOMER, "add:la1");
  await h.cb(CUSTOMER, "checkout");
  await h.msg(CUSTOMER, "علی تست"); // now at phone step
  const state = () => JSON.parse(h.kv.map.get("state"));
  assert.ok(state().chats[String(CUSTOMER)].checkout.updated_at);
  // Too soon: no reminder.
  let sent = await handleScheduled(h.env, h.fetchImpl, Date.now() + 3600e3);
  assert.equal(sent, 0);
  // After 4 idle hours: exactly one reminder with resume button.
  sent = await handleScheduled(h.env, h.fetchImpl, Date.now() + 4 * 3600e3);
  assert.equal(sent, 1);
  assert.ok(h.textsTo(CUSTOMER).some((t) => t.includes("سبد خریدتان منتظر شماست")));
  assert.ok(h.lastKeyboard(CUSTOMER).flat()
    .some((b) => b.callback_data === "checkout"));
  // Second cron run: no spam.
  sent = await handleScheduled(h.env, h.fetchImpl, Date.now() + 5 * 3600e3);
  assert.equal(sent, 0);
  // Resume keeps progress (asks phone, not name) and completes.
  await h.cb(CUSTOMER, "checkout");
  assert.ok(h.textsTo(CUSTOMER).at(-1).includes("شماره موبایل"));
  await h.msg(CUSTOMER, "09123456789");
  await h.msg(CUSTOMER, "مسجد سلیمان، خیابان نمونه، پلاک ۱");
  await h.cb(CUSTOMER, "pay:cod");
  assert.ok(h.textsTo(CUSTOMER).some((t) => t.includes("سفارش شما ثبت شد")));
  sent = await handleScheduled(h.env, h.fetchImpl, Date.now() + 30 * 3600e3);
  assert.equal(sent, 0); // completed order: never reminded
});

test("product video: add with clip, catalog video_url, proxy range, bot+channel sendVideo, edit/delete", async () => {
  const h = harness();
  await h.cb(ADMIN, "adm:addcat:lamp");
  await h.msg(ADMIN, "آباژور کلیپ‌دار");
  await h.msg(ADMIN, "2000000");
  await h.msg(ADMIN, "4");
  await h.msg(ADMIN, "با کلیپ");
  await h.send({ message: { chat: { id: ADMIN, type: "private" },
    photo: [{ file_id: "vid-photo-id", file_size: 100 }] } });
  // oversize rejected, flow stays
  await h.send({ message: { chat: { id: ADMIN, type: "private" },
    video: { file_id: "big-id", file_size: 30 * 1024 * 1024 } } });
  assert.ok(h.textsTo(ADMIN).some((t) => t.includes("۲۰ مگابایت")));
  await h.send({ message: { chat: { id: ADMIN, type: "private" },
    video: { file_id: "clip-id", file_size: 5 * 1024 * 1024 } } });
  let catalog = JSON.parse(h.kv.map.get("catalog"));
  const prod = catalog.products.find((p) => p.name === "آباژور کلیپ‌دار");
  assert.equal(prod.telegram_video_file_id, "clip-id");
  assert.equal(prod.telegram_file_id, "vid-photo-id");

  const res = await handleRequest(
    new Request("https://bot.example/api/catalog"), h.env, h.fetchImpl);
  const pub = await res.json();
  const pubProd = pub.products.find((p) => p.id === prod.id);
  assert.equal(pubProd.video_url, `https://bot.example/video/${prod.id}`);
  assert.equal(pubProd.telegram_video_file_id, undefined);

  // customer product view sends video; channel publish sends video
  await h.cb(CUSTOMER, `prod:${prod.id}`);
  assert.ok(h.calls.some((c) => c.method === "sendVideo"
    && c.payload.chat_id === CUSTOMER && c.payload.video === "clip-id"));
  await h.cb(ADMIN, `adm:postprod:${prod.id}`);
  assert.ok(h.calls.some((c) => c.method === "sendVideo"
    && c.payload.chat_id === -1005816471108));

  // /video proxy forwards Range and passes 206 through
  const seen = [];
  const rangeFetch = async (url, opts = {}) => {
    seen.push({ url: String(url), opts });
    if (String(url).includes("/getFile")) {
      return { ok: true, status: 200, json: async () => (
        { ok: true, result: { file_path: "videos/clip.mp4" } }) };
    }
    return { ok: false, status: 206,
      headers: new Headers({ "content-length": "100",
                             "content-range": "bytes 0-99/1000" }),
      body: "x".repeat(100) };
  };
  const vres = await handleRequest(new Request(
    `https://bot.example/video/${prod.id}`,
    { headers: { Range: "bytes=0-99" } }), h.env, rangeFetch);
  assert.equal(vres.status, 206);
  assert.equal(vres.headers.get("Content-Type"), "video/mp4");
  assert.equal(vres.headers.get("Content-Range"), "bytes 0-99/1000");
  assert.equal(seen[1].opts.headers.Range, "bytes=0-99");
  const missing = await handleRequest(
    new Request("https://bot.example/video/nope"), h.env, rangeFetch);
  assert.equal(missing.status, 404);

  // edit: delete video, then re-add via edit flow
  await h.cb(ADMIN, `adm:ep:${prod.id}`);
  assert.ok(h.lastKeyboard(ADMIN).flat()
    .some((b) => b.callback_data === `adm:ef:delvideo:${prod.id}`));
  await h.cb(ADMIN, `adm:ef:delvideo:${prod.id}`);
  catalog = JSON.parse(h.kv.map.get("catalog"));
  assert.equal(catalog.products.find((p) => p.id === prod.id)
    .telegram_video_file_id, undefined);
  await h.cb(ADMIN, `adm:ef:video:${prod.id}`);
  await h.send({ message: { chat: { id: ADMIN, type: "private" },
    video: { file_id: "clip2-id", file_size: 1024 } } });
  catalog = JSON.parse(h.kv.map.get("catalog"));
  assert.equal(catalog.products.find((p) => p.id === prod.id)
    .telegram_video_file_id, "clip2-id");
});

test("scheduling: announcement tomorrow+2d, discount custom window, enforcement", async () => {
  const { parseTehranDateTime, inWindow, tomorrowTehranStartIso } =
    await import("../src/index.js");
  assert.equal(parseTehranDateTime("2026-12-31 09:00"), "2026-12-31T05:30:00.000Z");
  assert.equal(parseTehranDateTime("۲۰۲۶-۱۲-۳۱ ۰۹:۰۰"), "2026-12-31T05:30:00.000Z");
  assert.equal(parseTehranDateTime("2026-02-31 09:00"), null);
  assert.equal(inWindow(null, null), true); // legacy always
  assert.ok(Date.parse(tomorrowTehranStartIso()) > Date.now());

  const h = harness();
  // Announcement: from tomorrow, 2 days -> not shown yet anywhere
  await h.cb(ADMIN, "adm:ann_new");
  await h.msg(ADMIN, "🎉 جشنواره فردا");
  await h.cb(ADMIN, "adm:sched:start:tomorrow");
  await h.cb(ADMIN, "adm:sched:dur:2");
  const ann = JSON.parse(h.kv.map.get("announcement"));
  assert.ok(Date.parse(ann.starts_at) > Date.now());
  assert.equal(Date.parse(ann.ends_at) - Date.parse(ann.starts_at),
    2 * 24 * 3600 * 1000);
  assert.ok(h.textsTo(ADMIN).some((t) => t.includes("زمان‌بندی‌شده")));
  let res = await handleRequest(
    new Request("https://bot.example/api/catalog"), h.env, h.fetchImpl);
  assert.equal((await res.json()).announcement, null); // not yet active
  await h.msg(CUSTOMER, "/start");
  assert.ok(!h.textsTo(CUSTOMER).some((t) => t.includes("جشنواره فردا")));
  // admin announce screen shows status
  await h.cb(ADMIN, "adm:announce");
  assert.ok(h.textsTo(ADMIN).some((t) => t.includes("جشنواره فردا")
    && t.includes("زمان‌بندی‌شده")));

  // Discount: custom start in past, custom end in past -> expired, not applied
  await h.cb(ADMIN, "adm:discount");
  await h.msg(ADMIN, "OLD10");
  await h.msg(ADMIN, "10");
  await h.cb(ADMIN, "adm:sched:start:custom");
  await h.msg(ADMIN, "2020-01-01 09:00");
  await h.cb(ADMIN, "adm:sched:dur:custom");
  await h.msg(ADMIN, "2019-01-01 09:00"); // end before start rejected
  assert.ok(h.textsTo(ADMIN).some((t) => t.includes("بعد از شروع")));
  await h.msg(ADMIN, "2020-01-03 09:00");
  const catalog = JSON.parse(h.kv.map.get("catalog"));
  assert.equal(catalog.discount_codes.OLD10.percent, 10);
  // checkout with expired code: no discount
  const order = { type: "order", items: [{ id: "la1", qty: 1 }],
    name: "مشتری نمونه", phone: "09123456789", address: "اهواز، کیان‌آباد",
    total: 1, discount_code: "OLD10", payment_method: "cod" };
  await h.send({ message: { chat: { id: CUSTOMER, type: "private" },
    web_app_data: { data: JSON.stringify(order) } } });
  assert.ok(h.textsTo(CUSTOMER).some((t) => t.includes("منقضی شده")));
  let orders = JSON.parse(h.kv.map.get("orders") || "[]");
  assert.equal(orders.length, 0); // expired code: order rejected, no discount

  // Discount active now for 1 day -> applied
  await h.cb(ADMIN, "adm:discount");
  assert.ok(h.textsTo(ADMIN).some((t) => t.includes("OLD10")
    && t.includes("منقضی‌شده"))); // list shows status
  await h.msg(ADMIN, "NOW20");
  await h.msg(ADMIN, "20");
  await h.cb(ADMIN, "adm:sched:start:now");
  await h.cb(ADMIN, "adm:sched:dur:1");
  await h.send({ message: { chat: { id: CUSTOMER, type: "private" },
    web_app_data: { data: JSON.stringify({ ...order, discount_code: "NOW20" }) } } });
  orders = JSON.parse(h.kv.map.get("orders"));
  assert.equal(orders.at(-1).discount_code, "NOW20");
  assert.ok(orders.at(-1).discount_amount_toman > 0);

  // Legacy numeric code still works (seed WELCOME10)
  await h.send({ message: { chat: { id: CUSTOMER, type: "private" },
    web_app_data: { data: JSON.stringify({ ...order, discount_code: "WELCOME10" }) } } });
  orders = JSON.parse(h.kv.map.get("orders"));
  assert.equal(orders.at(-1).discount_code, "WELCOME10");
});

test("admin reset wipes samples/orders/stats, keeps categories+settings", async () => {
  const h = harness();
  await h.msg(CUSTOMER, "/start");
  await h.cb(ADMIN, "adm:menu");
  assert.ok(h.lastKeyboard(ADMIN).flat()
    .some((b) => b.callback_data === "adm:reset"));
  // non-admin cannot reset
  await h.cb(CUSTOMER, "adm:reset");
  await h.cb(CUSTOMER, "adm:resetok");
  let catalog = JSON.parse(h.kv.map.get("catalog"));
  assert.ok(catalog.products.length > 0);
  // stale confirm without the flow does nothing
  await h.cb(ADMIN, "adm:resetok");
  catalog = JSON.parse(h.kv.map.get("catalog"));
  assert.ok(catalog.products.length > 0);
  const catsBefore = catalog.categories.map((c) => c.id);
  // double confirmation
  await h.cb(ADMIN, "adm:reset");
  assert.ok(h.textsTo(ADMIN).some((t) => t.includes("شروع تازه")));
  await h.cb(ADMIN, "adm:reset1");
  assert.ok(h.textsTo(ADMIN).some((t) => t.includes("تأیید نهایی")));
  catalog = JSON.parse(h.kv.map.get("catalog"));
  assert.ok(catalog.products.length > 0); // not yet
  await h.cb(ADMIN, "adm:resetok");
  assert.ok(h.textsTo(ADMIN).some((t) => t.includes("فروشگاه خام شد")));
  catalog = JSON.parse(h.kv.map.get("catalog"));
  assert.deepEqual(catalog.products, []);
  assert.deepEqual(catalog.discount_codes, {});
  assert.deepEqual(catalog.categories.map((c) => c.id), catsBefore);
  assert.deepEqual(JSON.parse(h.kv.map.get("orders")), []);
  assert.deepEqual(JSON.parse(h.kv.map.get("reviews")), []);
  assert.equal(JSON.parse(h.kv.map.get("announcement")).active, false);
  const state = JSON.parse(h.kv.map.get("state"));
  assert.deepEqual(state.chats, {});
  assert.deepEqual(state.support_map, {});
  assert.ok(state.seen_updates.length > 0); // dedupe kept
  // public catalog: 0 products, categories intact, no announcement
  const res = await handleRequest(
    new Request("https://bot.example/api/catalog"), h.env, h.fetchImpl);
  const pub = await res.json();
  assert.equal(pub.products.length, 0);
  assert.equal(pub.categories.length, catsBefore.length);
  assert.equal(pub.announcement, null);
  // empty catalog is not reseeded on later requests
  await h.msg(CUSTOMER, "/start");
  catalog = JSON.parse(h.kv.map.get("catalog"));
  assert.deepEqual(catalog.products, []);
});
