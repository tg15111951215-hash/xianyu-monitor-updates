var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// src/app.mjs
var import_node_fs3 = __toESM(require("node:fs"), 1);
var import_node_os = __toESM(require("node:os"), 1);
var import_node_path3 = __toESM(require("node:path"), 1);
var import_node_http2 = __toESM(require("node:http"), 1);
var import_node_crypto2 = __toESM(require("node:crypto"), 1);
var import_node_child_process2 = require("node:child_process");
var import_node_vm = __toESM(require("node:vm"), 1);

// src/monitor-core.mjs
var import_node_fs = __toESM(require("node:fs"), 1);
var import_node_path = __toESM(require("node:path"), 1);
var import_node_crypto = __toESM(require("node:crypto"), 1);
var ROOT = process.cwd();
var config = {};
var STATE_DIR;
var STATE_FILE;
var LOG_FILE;
var dryRun = false;
var noNotify = false;
var logFn = null;
var APPKEY = "34839810";
function initMonitor(root, log2) {
  ROOT = root;
  logFn = log2 || null;
  config = JSON.parse(import_node_fs.default.readFileSync(import_node_path.default.join(ROOT, "config.json"), "utf8"));
  STATE_DIR = import_node_path.default.join(ROOT, "state");
  import_node_fs.default.mkdirSync(STATE_DIR, { recursive: true });
  STATE_FILE = import_node_path.default.join(STATE_DIR, "state.json");
  LOG_FILE = import_node_path.default.join(ROOT, "monitor.log");
  cookieJar = /* @__PURE__ */ new Map();
  dingtalkFallbackLogged = false;
}
function log(...a) {
  const line = `${(/* @__PURE__ */ new Date()).toISOString()} ${a.join(" ")}`;
  if (logFn) logFn(line);
  else console.log(line);
  try {
    import_node_fs.default.appendFileSync(LOG_FILE, line + "\n");
  } catch {
  }
}
function friendlyError(raw, cooldownUntil = 0) {
  const t = String(raw || "");
  const until = cooldownUntil ? new Date(cooldownUntil).toLocaleTimeString("zh-CN", { hour12: false }) : "";
  const wait = until ? `预计 ${until} 自动恢复，` : "";
  if (/TOKEN_EXPIRED|TOKEN_EXOIRED|TOKEN_EMPTY|令牌过期/.test(t))
    return { kind: "token-expired", message: `闲鱼令牌过期了，这是正常现象，不用操作。${wait}等约 10 分钟程序会自动恢复，别反复点「立即检查」。如果半小时后还不行，再点重新扫码登录。` };
  if (/RGV587|被挤爆|FAIL_SYS_USER_VALIDATE|punish|captcha/i.test(t))
    return { kind: "rate-limited", message: `闲鱼限流了（被挤爆），不是程序坏了，不用操作。${wait}冷却结束后自动恢复，这段时间的新车恢复后会补推，别反复点「立即检查」。` };
  if (/SESSION_EXPIRED|Session过期|登录已过期|未登录/.test(t))
    return { kind: "login-expired", message: `闲鱼登录到期了，点重新扫码登录，用闲鱼 App 扫一下就好，设置和卡密都不受影响。` };
  return { kind: "other", message: `刚才查的时候出了点小问题，不用操作，${wait}程序下一轮会自动再试。如果一直这样，把日志发给发你程序的人看看。` };
}
function loadState() {
  try {
    return JSON.parse(import_node_fs.default.readFileSync(STATE_FILE, "utf8"));
  } catch {
    return { seenIds: [], baselineDone: false, errorCount: 0, cooldownUntil: 0, lastRun: null, lastSuccess: null, lastError: null, alertedForErrorStreak: false };
  }
}
function saveState(s) {
  s.seenIds = [...new Set(s.seenIds)].slice(-5e3);
  if (Array.isArray(s.seenDropKeys)) s.seenDropKeys = [...new Set(s.seenDropKeys)].slice(-5e3);
  import_node_fs.default.writeFileSync(STATE_FILE, JSON.stringify(s, null, 2));
}
var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
var jitter = ([a, b]) => a + Math.random() * (b - a);
var cookieJar = /* @__PURE__ */ new Map();
function loadCookies() {
  const f = import_node_path.default.join(ROOT, config.cookieFile || "state/cookies.txt");
  try {
    const raw = import_node_fs.default.readFileSync(f, "utf8").trim();
    if (!raw) return false;
    for (const part of raw.split(";")) {
      const i = part.indexOf("=");
      if (i > 0) cookieJar.set(part.slice(0, i).trim(), part.slice(i + 1).trim());
    }
    return cookieJar.size > 0;
  } catch {
    return false;
  }
}
function cookieHeader() {
  return [...cookieJar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}
function absorbSetCookie(headers) {
  const sc = headers.getSetCookie ? headers.getSetCookie() : [];
  let changed = false;
  for (const line of sc) {
    const first = line.split(";")[0];
    const i = first.indexOf("=");
    if (i > 0) {
      cookieJar.set(first.slice(0, i).trim(), first.slice(i + 1).trim());
      changed = true;
    }
  }
  if (changed && cookieJar.size) {
    try {
      const f = import_node_path.default.join(ROOT, config.cookieFile || "state/cookies.txt");
      import_node_fs.default.writeFileSync(f, cookieHeader() + "\n", { mode: 384 });
      import_node_fs.default.chmodSync(f, 384);
    } catch {
    }
  }
}
var MUNICIPALITIES = ["重庆", "北京", "上海", "天津"];
var CITY_PROVINCE = {
  成都: "四川",
  绵阳: "四川",
  德阳: "四川",
  乐山: "四川",
  宜宾: "四川",
  南充: "四川",
  广州: "广东",
  深圳: "广东",
  东莞: "广东",
  佛山: "广东",
  珠海: "广东",
  中山: "广东",
  惠州: "广东",
  汕头: "广东",
  杭州: "浙江",
  宁波: "浙江",
  温州: "浙江",
  嘉兴: "浙江",
  绍兴: "浙江",
  金华: "浙江",
  台州: "浙江",
  南京: "江苏",
  苏州: "江苏",
  无锡: "江苏",
  常州: "江苏",
  徐州: "江苏",
  南通: "江苏",
  扬州: "江苏",
  武汉: "湖北",
  宜昌: "湖北",
  襄阳: "湖北",
  西安: "陕西",
  咸阳: "陕西",
  宝鸡: "陕西",
  长沙: "湖南",
  株洲: "湖南",
  湘潭: "湖南",
  衡阳: "湖南",
  郑州: "河南",
  洛阳: "河南",
  开封: "河南",
  新乡: "河南",
  济南: "山东",
  青岛: "山东",
  烟台: "山东",
  潍坊: "山东",
  临沂: "山东",
  济宁: "山东",
  沈阳: "辽宁",
  大连: "辽宁",
  鞍山: "辽宁",
  福州: "福建",
  厦门: "福建",
  泉州: "福建",
  漳州: "福建",
  昆明: "云南",
  大理: "云南",
  曲靖: "云南",
  贵阳: "贵州",
  遵义: "贵州",
  南宁: "广西",
  柳州: "广西",
  桂林: "广西",
  哈尔滨: "黑龙江",
  大庆: "黑龙江",
  齐齐哈尔: "黑龙江",
  长春: "吉林",
  吉林: "吉林",
  石家庄: "河北",
  唐山: "河北",
  保定: "河北",
  邯郸: "河北",
  廊坊: "河北",
  太原: "山西",
  大同: "山西",
  合肥: "安徽",
  芜湖: "安徽",
  蚌埠: "安徽",
  南昌: "江西",
  赣州: "江西",
  九江: "江西",
  兰州: "甘肃",
  天水: "甘肃",
  乌鲁木齐: "新疆",
  昌吉: "新疆",
  呼和浩特: "内蒙古",
  包头: "内蒙古",
  鄂尔多斯: "内蒙古",
  银川: "宁夏",
  西宁: "青海",
  拉萨: "西藏",
  海口: "海南",
  三亚: "海南"
};
var PROVINCES = [
  "四川",
  "广东",
  "浙江",
  "江苏",
  "湖北",
  "陕西",
  "湖南",
  "河南",
  "山东",
  "辽宁",
  "福建",
  "云南",
  "贵州",
  "广西",
  "黑龙江",
  "吉林",
  "河北",
  "山西",
  "安徽",
  "江西",
  "甘肃",
  "新疆",
  "内蒙古",
  "宁夏",
  "青海",
  "西藏",
  "海南"
];
var KNOWN_PLACES = [...MUNICIPALITIES, ...PROVINCES, ...Object.keys(CITY_PROVINCE)];
function regionTarget(region = config.region) {
  const raw = String(region || "").trim().replace(/[\s/、,，]+/g, "");
  if (!raw || raw === "全国" || raw === "全国各地") return null;
  const name = raw.replace(/^全/, "").replace(/省/g, "").replace(/市$/, "");
  if (MUNICIPALITIES.includes(name)) return { province: name, city: name, label: name };
  if (CITY_PROVINCE[name]) return { province: CITY_PROVINCE[name], city: name, label: name };
  if (PROVINCES.includes(name)) return { province: name, city: "", label: name };
  for (const p of PROVINCES) {
    if (name.startsWith(p) && name.length > p.length) {
      const city = name.slice(p.length).replace(/市$/, "");
      return { province: p, city, label: city };
    }
  }
  return { province: name, city: name, label: name };
}
async function mtopSearch(keyword, sortField) {
  const target = regionTarget();
  const divisionList = target ? [{ province: target.province, city: target.city }] : [];
  const dataObj = {
    pageNumber: 1,
    keyword,
    fromFilter: divisionList.length > 0,
    rowsPerPage: 60,
    sortValue: "desc",
    sortField: sortField || config.sortField || "publishTime",
    customDistance: "",
    gps: "",
    propValueStr: {},
    customGps: "",
    searchReqFromPage: "pcSearch",
    extraFilterValue: divisionList.length ? JSON.stringify({ divisionList }) : "{}",
    userPositionJson: target ? JSON.stringify({ city: target.city || target.province, province: target.province }) : "{}"
  };
  const data = JSON.stringify(dataObj);
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = (cookieJar.get("_m_h5_tk") || "").split("_")[0];
    const t = String(Date.now());
    const sign = import_node_crypto.default.createHash("md5").update(`${token}&${t}&${APPKEY}&${data}`).digest("hex");
    const params = new URLSearchParams({
      jsv: "2.7.2",
      appKey: APPKEY,
      t,
      sign,
      v: "1.0",
      type: "originaljson",
      accountSite: "xianyu",
      dataType: "json",
      timeout: "20000",
      api: "mtop.taobao.idlemtopsearch.pc.search",
      sessionOption: "AutoLoginOnly",
      spm_cnt: "a21ybx.search.0.0",
      data
    });
    const url = `https://h5api.m.goofish.com/h5/mtop.taobao.idlemtopsearch.pc.search/1.0/?${params}`;
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Referer": "https://www.goofish.com/",
        "Origin": "https://www.goofish.com",
        "Accept": "application/json",
        ...cookieJar.size ? { Cookie: cookieHeader() } : {}
      },
      signal: AbortSignal.timeout(25e3)
    });
    absorbSetCookie(res.headers);
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(`non-JSON response HTTP ${res.status}: ${text.slice(0, 120)}`);
    }
    const ret = (json.ret || []).join(" ");
    if (/SUCCESS/.test(ret)) return json;
    if (/TOKEN_EXPIRED|TOKEN_EMPTY|SESSION_EXPIRED/.test(ret) && attempt === 0) continue;
    const err = new Error(ret || `HTTP ${res.status}`);
    err.ret = ret;
    err.blocked = /RGV587|FAIL_SYS_USER_VALIDATE|punish|captcha/i.test(ret + text.slice(0, 500));
    throw err;
  }
}
function deepFind(obj, keys, depth = 0) {
  if (!obj || typeof obj !== "object" || depth > 8) return void 0;
  for (const k of keys) if (obj[k] !== void 0 && obj[k] !== null && obj[k] !== "") return obj[k];
  for (const v of Object.values(obj)) {
    const r = deepFind(v, keys, depth + 1);
    if (r !== void 0) return r;
  }
  return void 0;
}
function parsePrice(v) {
  if (v == null) return null;
  if (Array.isArray(v)) v = v.map((x) => typeof x === "object" ? x.text ?? "" : x).join("");
  const s = String(v).replace(/,/g, "");
  const wan = s.match(/([\d.]+)\s*万/);
  if (wan) return Math.round(parseFloat(wan[1]) * 1e4);
  const m = s.match(/[\d.]+/);
  return m ? Math.round(parseFloat(m[0])) : null;
}
function extractItems(json) {
  const list = json?.data?.resultList || [];
  const items = [];
  for (const entry of list) {
    const main2 = entry?.data?.item?.main || entry?.data?.item || entry;
    let ex = main2?.exContent || main2;
    if (typeof ex === "string") {
      try {
        ex = JSON.parse(ex);
      } catch {
        ex = main2;
      }
    }
    const id = String(deepFind(main2, ["itemId", "id", "item_id"]) || "");
    if (!id || !/^\d+$/.test(id)) continue;
    const title = String(ex?.title || deepFind(main2, ["title"]) || "").trim();
    const price = parsePrice(ex?.price ?? deepFind(main2, ["price", "soldPrice", "priceText"]));
    const area = String(ex?.area || deepFind(main2, ["area", "location", "city"]) || "").trim();
    let publishTime = deepFind(main2, ["publishTime", "gmtCreate", "createTime", "publish_time"]);
    if (typeof publishTime === "number" && publishTime > 1e12) publishTime = new Date(publishTime).toISOString();
    else if (typeof publishTime === "number" && publishTime > 1e9) publishTime = new Date(publishTime * 1e3).toISOString();
    const sellerId = deepFind(main2, ["sellerId", "seller_id", "userId", "ownerId", "publishUserId", "accountId"]);
    const sellerNick = deepFind(main2, ["userNickName", "sellerNick", "sellerName", "nickName", "nick", "userName", "accountNick"]);
    const sellerType = deepFind(main2, ["sellerType", "userType", "accountType", "identityType", "sellerIdentity", "userIdentityShow"]);
    const merchantFlag = deepFind(main2, ["isMerchant", "isShop", "merchantFlag", "isEnterprise", "isProSeller", "shopFlag"]);
    const fishShop = deepFind(main2, ["userIsUseFishShopCard"]);
    const sellerItemCount = deepFind(main2, ["userItemCount", "sellerItemCount", "onSaleCount", "itemCount", "publishCount", "sellingCount"]);
    const sellerTag = deepFind(main2, ["sellerTag", "userTag", "identityTag", "badgeText", "creditTag", "sellerCreditTag"]);
    const oriPrice = parsePrice(deepFind(main2, ["oriPrice", "originalPrice", "originPrice", "beforePrice"]));
    const reducePrice = parsePrice(deepFind(main2, ["reducePrice", "priceDrop", "dropPrice", "reduceAmount"]));
    let dropTime = deepFind(main2, ["reduceTime", "priceReduceTime", "dropTime", "priceDropTime", "reducePriceTime"]);
    if (typeof dropTime === "number" && dropTime > 1e12) dropTime = new Date(dropTime).toISOString();
    else if (typeof dropTime === "number" && dropTime > 1e9) dropTime = new Date(dropTime * 1e3).toISOString();
    let dropPercent = null, dropText = null;
    {
      const texts = [];
      const collectText = (o, d) => {
        if (!o || d > 6) return;
        if (typeof o === "string") {
          if (/降价/.test(o) && o.length < 60) texts.push(o);
          return;
        }
        if (typeof o === "object") for (const v of Object.values(o)) collectText(v, d + 1);
      };
      collectText(main2, 0);
      for (const t of texts) {
        const pm = t.match(/累计降价\s*(\d+(?:\.\d+)?)\s*%/);
        if (pm && dropPercent == null) dropPercent = Number(pm[1]);
        const tm = t.match(/(刚刚|\d+\s*(?:分钟|小时|天)前)降价/);
        if (tm && !dropTime) dropTime = tm[1];
        if (!dropText && /降价/.test(t)) dropText = t.trim();
      }
    }
    if (dropPercent == null && oriPrice && price && oriPrice > price)
      dropPercent = Math.round((oriPrice - price) / oriPrice * 100);
    items.push({
      id,
      title,
      price,
      area,
      publishTime: publishTime ? String(publishTime) : null,
      sellerId: sellerId != null ? String(sellerId) : null,
      sellerNick: sellerNick != null ? String(sellerNick).trim() : null,
      sellerType: sellerType != null ? String(sellerType) : null,
      merchantFlag: merchantFlag != null ? String(merchantFlag) : null,
      sellerItemCount: sellerItemCount != null && Number.isFinite(Number(sellerItemCount)) ? Number(sellerItemCount) : null,
      sellerTag: sellerTag != null ? String(sellerTag) : null,
      fishShop: fishShop === true || fishShop === "true",
      oriPrice: oriPrice && price && oriPrice > price ? oriPrice : null,
      reducePrice: reducePrice || (oriPrice && price && oriPrice > price ? oriPrice - price : null),
      dropPercent,
      dropTime: dropTime ? String(dropTime) : null,
      dropText,
      url: `https://www.goofish.com/item?id=${id}`
    });
  }
  return items;
}
function classifySeller(it, sellerCounts) {
  if (!config.preferPersonalSellers) return { verdict: "personal", score: 0, reasons: [] };
  const reasons = [];
  let score = 0;
  const blacklist = (config.sellerBlacklist || []).map(String);
  const whitelist = (config.sellerWhitelist || []).map(String);
  if (it.sellerId && whitelist.includes(it.sellerId) || it.sellerNick && whitelist.includes(it.sellerNick))
    return { verdict: "personal", score: -99, reasons: ["白名单卖家"] };
  if (it.sellerId && blacklist.includes(it.sellerId) || it.sellerNick && blacklist.includes(it.sellerNick))
    return { verdict: "merchant", score: 99, reasons: ["黑名单卖家"] };
  if (it.merchantFlag && /^(true|1|yes|merchant|shop|enterprise)$/i.test(it.merchantFlag)) {
    score += 5;
    reasons.push(`商家标记=${it.merchantFlag}`);
  }
  if (it.sellerType && /商家|店铺|企业|merchant|shop|enterprise/i.test(it.sellerType)) {
    score += 5;
    reasons.push(`卖家类型=${it.sellerType}`);
  }
  if (it.sellerTag && /商家|店铺|企业|严选|pro/i.test(it.sellerTag)) {
    score += 3;
    reasons.push(`卖家标签=${it.sellerTag}`);
  }
  if (it.fishShop) {
    score += 2;
    reasons.push("闲鱼小铺/店铺卡");
  }
  if (it.sellerNick && (config.merchantNickWords || []).some((w) => it.sellerNick.includes(w))) {
    score += 3;
    reasons.push(`昵称像商家:${it.sellerNick}`);
  }
  if (it.sellerItemCount != null && it.sellerItemCount >= (config.merchantSellerItemCountThreshold || 20)) {
    score += 3;
    reasons.push(`在售${it.sellerItemCount}件`);
  }
  const sellerKey = it.sellerId || it.sellerNick;
  const sameSeller = sellerKey ? sellerCounts.get(sellerKey) || 0 : 0;
  if (sameSeller >= (config.merchantSameSellerThreshold || 3)) {
    score += 3;
    reasons.push(`同卖家本轮${sameSeller}条`);
  } else if (sameSeller === 2) {
    score += 1;
    reasons.push("同卖家本轮2条");
  }
  const text = it.title || "";
  const countedWords = [];
  const wordHit = (w) => {
    let i = text.indexOf(w);
    while (i >= 0) {
      const after = text.slice(i + w.length, i + w.length + 6);
      const before = text.slice(Math.max(0, i - 4), i);
      if (!/勿扰|不要|不包|不发|不寄/.test(after) && !/(不|别|勿|无需|拒绝)$/.test(before)) return true;
      i = text.indexOf(w, i + 1);
    }
    return false;
  };
  const scoreWords = (words, points, label) => {
    for (const w of [...words || []].sort((a, b) => b.length - a.length)) {
      if (countedWords.some((c) => c.includes(w) || w.includes(c))) continue;
      if (wordHit(w)) {
        score += points;
        reasons.push(`${label}:${w}`);
        countedWords.push(w);
      }
    }
  };
  scoreWords(config.merchantExcludeWords, 2, "商家词");
  scoreWords(config.merchantSuspectWords, 1, "疑似词");
  for (const w of config.personalSignalWords || []) if (text.includes(w)) {
    score -= 2;
    reasons.push(`个人信号:${w}`);
  }
  const excludeAt = config.merchantExcludeScore ?? 4;
  const verdict = score >= excludeAt ? "merchant" : score >= 1 ? "suspected" : "personal";
  return { verdict, score, reasons };
}
function parsePublishTimeMs(v, now = Date.now()) {
  if (v == null || v === "") return null;
  if (typeof v === "number") return v > 1e12 ? v : v > 1e9 ? v * 1e3 : null;
  const s = String(v).trim();
  if (/^\d+$/.test(s)) {
    const n = Number(s);
    return n > 1e12 ? n : n > 1e9 ? n * 1e3 : null;
  }
  const rel = s.match(/(\d+)\s*(分钟|小时|天|周|个月|月|年)前/);
  if (rel) {
    const unitMs = { "分钟": 6e4, "小时": 36e5, "天": 864e5, "周": 6048e5, "个月": 2592e6, "月": 2592e6, "年": 31536e6 }[rel[2]];
    return now - Number(rel[1]) * unitMs;
  }
  if (/刚刚|刚才/.test(s)) return now;
  const t = Date.parse(s.replace(" ", "T"));
  return Number.isFinite(t) ? t : null;
}
function publishAgeVerdict(it, now = Date.now()) {
  const maxAgeMs = (config.maxPublishAgeHours ?? 6) * 36e5;
  const t = parsePublishTimeMs(it.publishTime, now);
  if (t == null) return { ok: false, reason: "missing-publishTime" };
  const ageMs = now - t;
  if (ageMs > maxAgeMs) return { ok: false, reason: `old-publishTime age=${(ageMs / 36e5).toFixed(1)}h` };
  return { ok: true, reason: `age=${Math.max(0, ageMs / 6e4).toFixed(0)}min` };
}
function passesFilters(it) {
  if (config.priceMin != null && (it.price == null || it.price < config.priceMin)) return false;
  if (config.priceMax != null && (it.price == null || it.price > config.priceMax)) return false;
  if ((config.excludeWords || []).some((w) => it.title.includes(w))) return false;
  const target = regionTarget();
  if (target) {
    const area = it.area || "";
    if (area.includes(target.label) || area.includes(target.province) || it.title.includes(target.label)) {
    } else if (!area || /(区|县|新区|自治州|地区|盟)$/.test(area)) {
    } else if (KNOWN_PLACES.some((p) => p !== target.label && p !== target.province && area.includes(p))) {
      return false;
    }
  }
  return true;
}
function notifyWeChat(text) {
  throw new Error("未配置钉钉 webhook，请先在客户端设置里填写钉钉机器人地址。");
}
function dropInfoText(it) {
  if (it._source !== "drop") return "";
  const bits = [];
  if (it.oriPrice) bits.push(`原价¥${it.oriPrice}`);
  if (it.reducePrice) bits.push(`降了¥${it.reducePrice}`);
  if (it.dropPercent != null) bits.push(`累计降价${it.dropPercent}%`);
  if (it.dropTime) bits.push(`降价时间：${String(it.dropTime).replace("T", " ").slice(0, 16)}`);
  else if (it.dropText) bits.push(it.dropText);
  return bits.length ? `（${bits.join("，")}）` : "（刚降价）";
}
function formatBatch(items) {
  const lines = [`🏍️ 闲鱼新上架/新降价摩托（${config.region || ""} · ¥${config.priceMin}–${config.priceMax}）`];
  for (const it of items) {
    lines.push(
      "",
      (it._source === "drop" ? "【新降价】" : "") + (it.title || "(无标题)"),
      `价格：¥${it.price ?? "?"}${dropInfoText(it)}${it.area ? `｜地点：${it.area}` : ""}${it.sellerNick ? `｜卖家：${it.sellerNick}` : ""}${it.sellerVerdict === "suspected" ? "｜⚠️疑似商家" : ""}${it.publishTime ? `｜发布：${it.publishTime}` : ""}`,
      `点这里看商品：${it.url}`
    );
  }
  return lines.join("\n");
}
function loadDingtalkWebhook() {
  const f = import_node_path.default.join(ROOT, config.dingtalkWebhookFile || "state/dingtalk-webhook.txt");
  try {
    const url = import_node_fs.default.readFileSync(f, "utf8").trim();
    if (/^https:\/\/oapi\.dingtalk\.com\/robot\/send\?/.test(url)) return url;
    if (url) log("WARN dingtalk webhook file present but URL format unexpected, ignoring");
    return null;
  } catch {
    return null;
  }
}
var mdEscape = (s) => String(s || "").replace(/([\\`*_{}[\]()#+\-.!|<>])/g, "\\$1");
function formatDingtalkMarkdown(items) {
  const keyword = config.dingtalkKeyword || "闲鱼";
  let title = `闲鱼 xianyu 新上架/新降价摩托（${config.region || ""} · ¥${config.priceMin}–${config.priceMax}）`;
  if (!title.includes(keyword)) title = `${keyword} ${title}`;
  const parts = [`## 🏍️ ${mdEscape(title)}`];
  for (const it of items) {
    parts.push(
      `**${it._source === "drop" ? "【新降价】" : ""}${mdEscape(it.title || "(无标题)")}**`,
      `价格：**¥${it.price ?? "?"}**${dropInfoText(it)}${it.area ? `｜地点：${it.area}` : ""}${it.sellerNick ? `｜卖家：${mdEscape(it.sellerNick)}` : ""}${it.sellerVerdict === "suspected" ? "｜⚠️疑似商家" : ""}${it.publishTime ? `｜发布：${String(it.publishTime).replace("T", " ").slice(0, 16)}` : ""}`,
      `[👉 点我打开闲鱼商品](${it.url})`,
      `[👉 APP直达点我](fleamarket://item?id=${it.id})`,
      `APP直达（长按复制）：fleamarket://item?id=${it.id}`,
      `---`
    );
  }
  return { title, text: parts.join("\n\n") };
}
async function notifyDingtalk(items, webhook) {
  const { title, text } = formatDingtalkMarkdown(items);
  const res = await fetch(webhook, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ msgtype: "markdown", markdown: { title, text }, at: { isAtAll: false } }),
    signal: AbortSignal.timeout(2e4)
  });
  const json = await res.json().catch(() => ({}));
  if (json.errcode !== 0) throw new Error(`dingtalk errcode=${json.errcode} ${json.errmsg || `HTTP ${res.status}`}`);
}
var dingtalkFallbackLogged = false;
async function notifyBatch(items) {
  const channel = (config.notifyChannel || "dingtalk").toLowerCase();
  if (channel === "dingtalk" || channel === "both") {
    const webhook = loadDingtalkWebhook();
    if (webhook) {
      await notifyDingtalk(items, webhook);
      log(`NOTIFIED ${items.length} listing(s) via DingTalk`);
      if (channel !== "both") return;
    } else if (!dingtalkFallbackLogged) {
      log("WARN no DingTalk webhook (state/dingtalk-webhook.txt missing)");
      dingtalkFallbackLogged = true;
    }
  }
  notifyWeChat(formatBatch(items));
  log(`NOTIFIED ${items.length} listing(s) via WeChat`);
}
async function runMain(opts = {}) {
  if (opts.printSample) {
    const sample = [{ id: "123456789", title: "示例：奔达灰石250巡航", price: 9800, area: "重庆", publishTime: (/* @__PURE__ */ new Date()).toISOString(), url: "https://www.goofish.com/item?id=123456789" }];
    const channel = (config.notifyChannel || "dingtalk").toLowerCase();
    console.log(`notifyChannel=${channel} dingtalkWebhook=${loadDingtalkWebhook() ? "present" : "MISSING (would fall back to WeChat)"}`);
    console.log("--- DingTalk markdown payload ---");
    console.log(JSON.stringify({ msgtype: "markdown", markdown: formatDingtalkMarkdown(sample) }, null, 2));
    console.log("--- WeChat fallback text ---");
    console.log(formatBatch(sample));
    return;
  }
  if (opts.inspectSeller) {
    loadCookies();
    const json = await mtopSearch(config.keywords[0]);
    const list = json?.data?.resultList || [];
    console.log(`resultList=${list.length}`);
    const paths = /* @__PURE__ */ new Map();
    const collect = (obj, p, depth) => {
      if (!obj || typeof obj !== "object" || depth > 8) return;
      for (const [k, v] of Object.entries(obj)) {
        const np = p ? `${p}.${k}` : k;
        if (/seller|user|nick|shop|merchant|credit|member|account|owner|itemCount|follow|fans|identity|badge/i.test(k)) {
          if (!paths.has(np)) paths.set(np, /* @__PURE__ */ new Set());
          paths.get(np).add(v == null || typeof v !== "object" ? String(v).slice(0, 40) : Array.isArray(v) ? `array[${v.length}]` : "object");
        }
        collect(v, np, depth + 1);
      }
    };
    for (const e of list) collect(e, "", 0);
    for (const [p, vals] of [...paths.entries()].sort()) console.log(p, "=>", [...vals].slice(0, 6).join(" | "));
    for (const it of extractItems(json).slice(0, 10))
      console.log(`item ${it.id} sellerId=${it.sellerId} nick=${it.sellerNick} type=${it.sellerType} flag=${it.merchantFlag} count=${it.sellerItemCount} tag=${it.sellerTag} ¥${it.price} ${it.area} ${it.title.slice(0, 40)}`);
    return;
  }
  const state = loadState();
  state.lastRun = (/* @__PURE__ */ new Date()).toISOString();
  const hasCookies2 = loadCookies();
  if (hasCookies2 && state.cooldownUntil && state.lastError) {
    try {
      const mtime = import_node_fs.default.statSync(import_node_path.default.join(STATE_DIR, "login-ok.txt")).mtimeMs;
      if (mtime > Date.parse(state.lastError.split(" ")[0])) {
        log("Fresh QR login detected, clearing cooldown");
        state.cooldownUntil = 0;
        state.errorCount = 0;
      }
    } catch {
    }
  }
  if (Date.now() < (state.cooldownUntil || 0) && !dryRun) {
    log(`COOLDOWN 冷却中，还剩约 ${Math.max(1, Math.ceil((state.cooldownUntil - Date.now()) / 6e4))} 分钟自动恢复，不用操作（until ${new Date(state.cooldownUntil).toISOString()} errorCount=${state.errorCount}）`);
    saveState(state);
    return { code: 2, cooldownUntil: state.cooldownUntil, state };
  }
  const seen = new Set(state.seenIds);
  const all = /* @__PURE__ */ new Map();
  const keywords = config.keywords?.length ? config.keywords : [""];
  const kwIndex = ((state.keywordIndex || 0) % keywords.length + keywords.length) % keywords.length;
  const runKeywords = config.keywordsPerRun > 1 ? keywords.slice(kwIndex, kwIndex + config.keywordsPerRun) : [keywords[kwIndex]];
  let searchError = null;
  const succeededKeywords = [];
  const succeededDropKeywords = [];
  const watchDrop = config.watchPriceDrop !== false;
  state.roundCounter = (state.roundCounter || 0) + 1;
  const doDropThisRound = watchDrop && state.roundCounter % 2 === 1;
  if (watchDrop) log(`本轮查新发布${doDropThisRound ? " + 新降价" : "（新降价隔一轮查，下一轮查）"}`);
  if (!dryRun) await sleep(jitter(config.startJitterMs || [0, 3e4]));
  for (let i = 0; i < runKeywords.length; i++) {
    if (i > 0) await sleep(jitter(config.requestDelayMs || [6e3, 12e3]));
    const kw = runKeywords[i];
    try {
      const json = await mtopSearch(kw);
      const items = extractItems(json);
      log(`SEARCH[新发布] "${kw}" -> ${items.length} items (cookies=${hasCookies2 ? "yes" : "no"})`);
      for (const it of items) {
        const k = "pub|" + it.id;
        if (!all.has(k)) {
          it._kw = kw;
          it._source = "publish";
          all.set(k, it);
        }
      }
      succeededKeywords.push(kw);
      state.keywordIndex = (kwIndex + i + 1) % keywords.length;
      state.errorCount = 0;
    } catch (e) {
      searchError = e;
      break;
    }
    if (doDropThisRound) {
      try {
        if (!dryRun) await sleep(jitter(config.requestDelayMs || [6e3, 12e3]));
        const json = await mtopSearch(kw, "reduce");
        const items = extractItems(json);
        log(`SEARCH[新降价] "${kw}" -> ${items.length} items`);
        for (const it of items) {
          const k = "drop|" + it.id;
          if (!all.has(k)) {
            it._kw = kw;
            it._source = "drop";
            all.set(k, it);
          }
        }
        succeededDropKeywords.push(kw);
      } catch (e) {
        if (e.blocked) {
          searchError = e;
          break;
        }
        log(`WARN 新降价这轮没查成，不用操作，下一轮自动再试（原始错误：${e.message}）`);
      }
    }
  }
  if (searchError && all.size === 0) {
    state.errorCount = (state.errorCount || 0) + 1;
    state.lastError = `${(/* @__PURE__ */ new Date()).toISOString()} ${searchError.message}`;
    const backoffMin = searchError.blocked ? config.blockedCooldownMinutes || 60 : config.errorCooldownMinutes || 10;
    state.cooldownUntil = Date.now() + backoffMin * 6e4;
    state.lastErrorFriendly = friendlyError(searchError.message, state.cooldownUntil).message;
    log(`ERROR${searchError.blocked ? " BLOCKED" : ""} count=${state.errorCount} cooldown=${backoffMin}m:: ${state.lastErrorFriendly}（原始错误：${searchError.message}）`);
    saveState(state);
    return { code: searchError.blocked ? 2 : 1, error: searchError.message, blocked: !!searchError.blocked, cooldownUntil: state.cooldownUntil, state };
  }
  if (searchError) {
    state.errorCount = (state.errorCount || 0) + 1;
    state.lastError = `${(/* @__PURE__ */ new Date()).toISOString()} ${searchError.message}`;
    const backoffMin = searchError.blocked ? config.blockedCooldownMinutes || 60 : config.errorCooldownMinutes || 10;
    state.cooldownUntil = Date.now() + backoffMin * 6e4;
    state.lastErrorFriendly = friendlyError(searchError.message, state.cooldownUntil).message;
    log(`PARTIAL ERROR${searchError.blocked ? " BLOCKED" : ""} after ${all.size} items, cooldown=${backoffMin}m:: ${state.lastErrorFriendly}（原始错误：${searchError.message}）`);
  }
  const sellerCounts = /* @__PURE__ */ new Map();
  for (const it of all.values()) {
    const k = it.sellerId || it.sellerNick;
    if (k) sellerCounts.set(k, (sellerCounts.get(k) || 0) + 1);
  }
  const baseMatched = [...all.values()].filter(passesFilters);
  const matched = [];
  const merchantExcluded = [];
  for (const it of baseMatched) {
    const c = classifySeller(it, sellerCounts);
    it.sellerVerdict = c.verdict;
    it.sellerScore = c.score;
    it.sellerReasons = c.reasons;
    if (c.verdict === "merchant") merchantExcluded.push(it);
    else matched.push(it);
  }
  log(`MATCHED ${matched.length}/${all.size} after filters (region=${config.region} price=${config.priceMin}-${config.priceMax} preferPersonal=${!!config.preferPersonalSellers} merchantExcluded=${merchantExcluded.length})`);
  for (const it of matched.slice(0, 10)) log(` KEEP[${it._source === "drop" ? "新降价 " : ""}${it.sellerVerdict} score=${it.sellerScore}${it.sellerReasons.length ? " " + it.sellerReasons.join(",") : ""}] ¥${it.price} ${it.area || "?"} 卖家=${it.sellerNick || "?"} 发布=${it.publishTime || "无"} ${it.title} ${it.url}`);
  for (const it of merchantExcluded.slice(0, 10)) log(` EXCLUDE[merchant score=${it.sellerScore} ${it.sellerReasons.join(",")}] ¥${it.price} ${it.area || "?"} 卖家=${it.sellerNick || "?"} ${it.title} ${it.url}`);
  const seenDrop = new Set(state.seenDropKeys || []);
  const dropKey = (it) => `${it.id}:${it.price ?? "?"}`;
  for (const it of merchantExcluded) {
    if (it._source === "drop") seenDrop.add(dropKey(it));
    else seen.add(it.id);
  }
  const fresh = matched.filter((it) => it._source === "drop" ? !seenDrop.has(dropKey(it)) : !seen.has(it.id));
  let toNotify = fresh;
  const regionKey = regionTarget()?.label || "全国";
  const baseKey = (kw) => `${regionKey}|${kw}`;
  const baselined = new Set(state.baselinedKeywords || []);
  if (config.baselineOnFirstRun) {
    const cutoff = Date.now() - (config.recentBaselineMinutes || 30) * 6e4;
    const newKws = succeededKeywords.filter((kw) => !baselined.has(baseKey(kw)));
    const dropBaselined = new Set(state.baselinedDropKeywords || []);
    const newDropKws = succeededDropKeywords.filter((kw) => !dropBaselined.has(baseKey(kw)));
    if (newKws.length || newDropKws.length) {
      toNotify = fresh.filter((it) => {
        if (it._source === "drop") {
          if (dropBaselined.has(baseKey(it._kw))) return true;
          const t = parsePublishTimeMs(it.dropTime);
          return t != null && t > cutoff;
        }
        return baselined.has(baseKey(it._kw)) || it.publishTime && Date.parse(it.publishTime) > cutoff;
      });
      log(`BASELINE region=${regionKey} 新发布[${newKws.join(",")}] 新降价[${newDropKws.join(",")}]: ${fresh.length} existing matched, ${toNotify.length} very recent -> notify`);
    }
    for (const kw of succeededKeywords) baselined.add(baseKey(kw));
    state.baselinedKeywords = [...baselined].slice(-200);
    for (const kw of succeededDropKeywords) dropBaselined.add(baseKey(kw));
    state.baselinedDropKeywords = [...dropBaselined].slice(-200);
  }
  state.baselineDone = true;
  {
    const now = Date.now();
    const kept = [];
    const skipped = [];
    for (const it of toNotify) {
      if (it._source === "drop") {
        const t = parsePublishTimeMs(it.dropTime, now);
        if (t != null && now - t > (config.maxPublishAgeHours ?? 6) * 36e5)
          skipped.push({ it, reason: `old-dropTime age=${((now - t) / 36e5).toFixed(1)}h` });
        else kept.push(it);
        continue;
      }
      const v = publishAgeVerdict(it, now);
      if (v.ok) kept.push(it);
      else skipped.push({ it, reason: v.reason });
    }
    if (skipped.length) {
      const byReason = {};
      for (const sk of skipped) {
        const k = sk.reason.split(" ")[0];
        byReason[k] = (byReason[k] || 0) + 1;
      }
      log(`SKIPPED_OLD ${skipped.length} listing(s) not notified (maxPublishAgeHours=${config.maxPublishAgeHours ?? 6}): ${Object.entries(byReason).map(([k, n]) => `${k}=${n}`).join(" ")}`);
      for (const sk of skipped.slice(0, 10)) log(` SKIP_OLD[${sk.reason}] ¥${sk.it.price} ${sk.it.area || "?"} 发布=${sk.it.publishTime || "无"} ${sk.it.title} ${sk.it.url}`);
    }
    toNotify = kept;
  }
  for (const it of matched) {
    if (it._source === "drop") seenDrop.add(dropKey(it));
    else seen.add(it.id);
  }
  state.seenIds = [...seen];
  state.seenDropKeys = [...seenDrop];
  {
    const byId = /* @__PURE__ */ new Map();
    for (const it of toNotify) {
      const prev = byId.get(it.id);
      if (!prev || it._source === "drop") byId.set(it.id, it);
    }
    toNotify = [...byId.values()];
  }
  if (!searchError) {
    state.errorCount = 0;
    state.cooldownUntil = 0;
    state.lastError = null;
    state.lastErrorFriendly = null;
  }
  state.alertedForErrorStreak = false;
  state.lastSuccess = (/* @__PURE__ */ new Date()).toISOString();
  if (toNotify.length && !noNotify) {
    const batch = Math.min(config.notifyBatchSize || 5, 5);
    for (let i = 0; i < toNotify.length; i += batch) {
      await notifyBatch(toNotify.slice(i, i + batch));
    }
  } else if (toNotify.length) {
    log(`WOULD_NOTIFY ${toNotify.length} (dry-run/no-notify)`);
  } else {
    log("NO_NEW matched listings");
  }
  saveState(state);
  return { code: 0, matched, merchantExcluded, notified: noNotify ? [] : toNotify, fresh, state };
}
async function runMonitorOnce({ root, dryRun: dr = false, noNotify: nn = false, log: log2 } = {}) {
  initMonitor(root, log2);
  dryRun = dr;
  noNotify = dr || nn;
  return runMain({});
}
function readMonitorState(root) {
  try {
    return JSON.parse(import_node_fs.default.readFileSync(import_node_path.default.join(root, "state", "state.json"), "utf8"));
  } catch {
    return null;
  }
}

// src/login-core.mjs
var import_node_fs2 = __toESM(require("node:fs"), 1);
var import_node_path2 = __toESM(require("node:path"), 1);
var import_node_child_process = require("node:child_process");
var ROOT2 = process.cwd();
var STATE;
var PROFILE;
var QR_PNG;
var COOKIE_FILE;
var META_FILE;
var CHROME;
var logFn2 = null;
var clog = (...a) => {
  const line = a.join(" ");
  if (logFn2) logFn2(line);
  else console.log(line);
};
function initLogin(root, log2) {
  ROOT2 = root;
  logFn2 = log2 || null;
  STATE = import_node_path2.default.join(ROOT2, "state");
  PROFILE = import_node_path2.default.join(STATE, "browser-profile");
  QR_PNG = import_node_path2.default.join(STATE, "login-qr.png");
  COOKIE_FILE = import_node_path2.default.join(STATE, "cookies.txt");
  META_FILE = import_node_path2.default.join(STATE, "login-browser.json");
  CHROME = findChrome();
  import_node_fs2.default.mkdirSync(PROFILE, { recursive: true, mode: 448 });
}
function findChrome() {
  if (process.env.CHROME_BIN) return process.env.CHROME_BIN;
  const base = import_node_path2.default.join(ROOT2, ".browsers");
  const exeNames = ["chrome-headless-shell", "chrome-headless-shell.exe", "chrome", "chrome.exe", "Chromium", "Google Chrome for Testing"];
  const walk = (dir, depth) => {
    if (depth < 0) return null;
    let entries = [];
    try {
      entries = import_node_fs2.default.readdirSync(dir, { withFileTypes: true });
    } catch {
      return null;
    }
    for (const e of entries) {
      const full = import_node_path2.default.join(dir, e.name);
      if (e.isFile() && exeNames.includes(e.name)) return full;
      if (e.isDirectory()) {
        const r = walk(full, depth - 1);
        if (r) return r;
      }
    }
    return null;
  };
  const local = walk(base, 5);
  if (local) return local;
  const candidates = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser"
  ];
  for (const c of candidates) if (import_node_fs2.default.existsSync(c)) return c;
  return "chrome";
}
var PORT = 9333;
var LOGIN_URL = "https://passport.goofish.com/mini_login.htm?appName=xianyu&appEntrance=web&redirectType=redirect&isMobile=false&returnUrl=" + encodeURIComponent("https://www.goofish.com/");
var sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
async function cdpTargets() {
  const res = await fetch(`http://127.0.0.1:${PORT}/json/list`, {
    signal: AbortSignal.timeout(3e3)
  });
  return res.json();
}
async function browserAlive() {
  try {
    const t = await cdpTargets();
    return t.some((x) => x.type === "page");
  } catch {
    return false;
  }
}
function launch() {
  const args = [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    `--remote-debugging-address=127.0.0.1`,
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${PROFILE}`,
    "--window-size=1280,900",
    "--lang=zh-CN",
    "--user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "about:blank"
  ];
  if (process.env.https_proxy || process.env.HTTPS_PROXY) {
    args.splice(args.length - 1, 0, "--proxy-server=http://127.0.0.1:9334", "--ignore-certificate-errors");
  }
  const child = (0, import_node_child_process.spawn)(CHROME, args, { detached: true, stdio: "ignore" });
  child.unref();
  import_node_fs2.default.writeFileSync(META_FILE, JSON.stringify({ pid: child.pid, port: PORT, startedAt: (/* @__PURE__ */ new Date()).toISOString() }, null, 2));
  return child.pid;
}
async function connectPage() {
  for (let i = 0; i < 30; i++) {
    try {
      const targets = await cdpTargets();
      const page = targets.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((res, rej) => {
          ws.onopen = res;
          ws.onerror = rej;
        });
        let id = 0;
        const pending = /* @__PURE__ */ new Map();
        ws.onmessage = (ev) => {
          const msg = JSON.parse(ev.data);
          if (msg.id && pending.has(msg.id)) {
            pending.get(msg.id)(msg);
            pending.delete(msg.id);
          }
        };
        const send = (method, params = {}) => new Promise((resolve) => {
          const mid = ++id;
          pending.set(mid, resolve);
          ws.send(JSON.stringify({ id: mid, method, params }));
        });
        return { ws, send };
      }
    } catch {
    }
    await sleep2(500);
  }
  throw new Error("could not connect to Chromium CDP");
}
async function screenshot(send) {
  const r = await send("Page.captureScreenshot", { format: "png" });
  const data = r?.result?.data;
  if (data) import_node_fs2.default.writeFileSync(QR_PNG, Buffer.from(data, "base64"));
  const c = await send("Page.captureScreenshot", {
    format: "png",
    clip: { x: 750, y: 80, width: 300, height: 380, scale: 2 },
    captureBeyondViewport: true
  });
  if (c?.result?.data)
    import_node_fs2.default.writeFileSync(import_node_path2.default.join(STATE, "login-qr-crop.png"), Buffer.from(c.result.data, "base64"));
  return !!data;
}
async function currentUrl(send) {
  const r = await send("Runtime.evaluate", { expression: "location.href", returnByValue: true });
  return r?.result?.result?.value || "";
}
async function getCookies(send) {
  const r = await send("Storage.getCookies");
  return r?.result?.cookies || [];
}
var LOGIN_COOKIE_NAMES = ["unb", "cookie2", "_nk_", "tracknick", "lgc"];
function loggedIn(cookies, url) {
  const names = new Set(cookies.map((c) => c.name));
  const hasLogin = LOGIN_COOKIE_NAMES.some((n) => names.has(n));
  const onLoginPage = /passport\.goofish\.com|mini_login/.test(url);
  return hasLogin && !onLoginPage;
}
async function ensureProxy() {
  if (!(process.env.https_proxy || process.env.HTTPS_PROXY)) return;
  try {
    await fetch("http://127.0.0.1:9334/", { signal: AbortSignal.timeout(1500) });
  } catch (e) {
    if (e?.cause?.code !== "ECONNREFUSED" && !/fetch failed/.test(e.message)) return;
    const selfArgs = process.pkg ? ["--child-proxy"] : [process.argv[1], "--child-proxy"];
    const child = (0, import_node_child_process.spawn)(process.execPath, selfArgs, { detached: true, stdio: "ignore", env: process.env });
    child.unref();
    clog(`launched forward proxy pid=${child.pid}`);
    await sleep2(800);
  }
}
async function ensureBrowser() {
  await ensureProxy();
  if (!await browserAlive()) {
    const pid = launch();
    clog(`launched chromium pid=${pid} port=${PORT}`);
    await sleep2(1500);
  } else {
    clog("chromium already running");
  }
  const { ws, send } = await connectPage();
  await send("Page.enable");
  await send("Runtime.enable");
  return { ws, send };
}
async function pageText(send) {
  const r = await send("Runtime.evaluate", {
    expression: "document.body ? document.body.innerText.slice(0,2000) : ''",
    returnByValue: true
  });
  return r?.result?.result?.value || "";
}
async function verifySession(send) {
  await send("Page.navigate", { url: "https://www.goofish.com/search?q=" + encodeURIComponent("巡航摩托车") });
  await sleep2(9e3);
  const text = await pageText(send);
  const cookies = await getCookies(send);
  const names = new Set(cookies.map((c) => c.name));
  const ok = !text.includes("小闲鱼没有找到") && names.has("cookie2") && names.has("_tb_token_");
  clog(`verifySession: ok=${ok} cookie2=${names.has("cookie2")} _tb_token_=${names.has("_tb_token_")}`);
  return ok;
}
async function waitLogin(onStatus) {
  const { ws, send } = await ensureBrowser();
  const deadline = Date.now() + 10 * 60 * 1e3;
  let lastShot = 0;
  while (Date.now() < deadline) {
    const cookies = await getCookies(send);
    const url = await currentUrl(send);
    if (loggedIn(cookies, url)) {
      clog("login cookies seen, letting redirect/token exchange settle...");
      await sleep2(12e3);
      await send("Page.navigate", { url: "https://www.goofish.com/" });
      await sleep2(8e3);
      if (await verifySession(send)) {
        const all = await getCookies(send);
        const wanted = all.filter((c) => /(goofish|taobao|tmall|alibaba|mmstat|aliapp)/.test(c.domain));
        const byName = /* @__PURE__ */ new Map();
        for (const c of wanted) {
          const prev = byName.get(c.name);
          if (!prev || c.domain.endsWith("goofish.com")) byName.set(c.name, c);
        }
        const header = [...byName.values()].map((c) => `${c.name}=${c.value}`).join("; ");
        import_node_fs2.default.writeFileSync(COOKIE_FILE, header + "\n", { mode: 384 });
        import_node_fs2.default.chmodSync(COOKIE_FILE, 384);
        try {
          import_node_fs2.default.writeFileSync(import_node_path2.default.join(STATE, "login-ok.txt"), (/* @__PURE__ */ new Date()).toISOString());
        } catch {
        }
        clog(`cookies saved: ${byName.size} entries -> state/cookies.txt (600)`);
        clog("cookie names:", [...byName.keys()].sort().join(","));
        ws.close();
        if (onStatus) onStatus("success");
        return true;
      }
      clog("session not accepted by server, back to login QR for re-scan...");
      await send("Page.navigate", { url: LOGIN_URL });
      await sleep2(1e4);
      await screenshot(send);
      lastShot = Date.now();
    }
    if (Date.now() - lastShot > 2e4) {
      await screenshot(send);
      lastShot = Date.now();
      clog(`waiting for scan... url=${url.split("?")[0]} qr refreshed ${(/* @__PURE__ */ new Date()).toISOString()}`);
    }
    await sleep2(3e3);
  }
  ws.close();
  clog("timed out waiting for login (10 min); browser left running");
  if (onStatus) onStatus("timeout");
  return false;
}
async function startLogin({ root, log: log2, onStatus } = {}) {
  initLogin(root, log2);
  const { ws, send } = await ensureBrowser();
  await send("Page.navigate", { url: LOGIN_URL });
  await sleep2(6e3);
  await screenshot(send);
  ws.close();
  if (onStatus) onStatus("waiting-scan");
  return waitLogin(onStatus);
}
function qrPngPath(root) {
  return import_node_path2.default.join(root, "state", "login-qr.png");
}
function hasCookies(root) {
  try {
    return import_node_fs2.default.readFileSync(import_node_path2.default.join(root, "state", "cookies.txt"), "utf8").trim().length > 0;
  } catch {
    return false;
  }
}

// src/proxy-core.mjs
var import_node_net = __toESM(require("node:net"), 1);
var import_node_http = __toESM(require("node:http"), 1);
function startProxy() {
  const upstream = new URL(process.env.https_proxy || process.env.HTTPS_PROXY || "");
  const auth = upstream.username ? "Basic " + Buffer.from(`${decodeURIComponent(upstream.username)}:${decodeURIComponent(upstream.password)}`).toString("base64") : null;
  const PORT2 = 9334;
  const server = import_node_http.default.createServer((req, res) => {
    const opts = {
      host: upstream.hostname,
      port: upstream.port || 3128,
      path: req.url,
      method: req.method,
      headers: { ...req.headers, ...auth ? { "Proxy-Authorization": auth } : {} }
    };
    const up = import_node_http.default.request(opts, (upRes) => {
      res.writeHead(upRes.statusCode, upRes.headers);
      upRes.pipe(res);
    });
    up.on("error", () => {
      res.writeHead(502);
      res.end();
    });
    req.pipe(up);
  });
  server.on("connect", (req, clientSocket, head) => {
    const upstreamSocket = import_node_net.default.connect(upstream.port || 3128, upstream.hostname, () => {
      const lines = [
        `CONNECT ${req.url} HTTP/1.1`,
        `Host: ${req.url}`,
        ...auth ? [`Proxy-Authorization: ${auth}`] : [],
        "Proxy-Connection: keep-alive",
        "",
        ""
      ];
      upstreamSocket.write(lines.join("\r\n"));
    });
    let buf = Buffer.alloc(0);
    const onData = (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      const idx = buf.indexOf("\r\n\r\n");
      if (idx === -1) return;
      upstreamSocket.off("data", onData);
      const statusLine = buf.slice(0, idx).toString().split("\r\n")[0];
      if (/ 200 /.test(statusLine)) {
        clientSocket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        const rest = buf.slice(idx + 4);
        if (rest.length) clientSocket.write(rest);
        if (head?.length) upstreamSocket.write(head);
        upstreamSocket.pipe(clientSocket);
        clientSocket.pipe(upstreamSocket);
      } else {
        clientSocket.end("HTTP/1.1 502 Bad Gateway\r\n\r\n");
        upstreamSocket.destroy();
      }
    };
    upstreamSocket.on("data", onData);
    upstreamSocket.on("error", () => clientSocket.destroy());
    clientSocket.on("error", () => upstreamSocket.destroy());
  });
  server.listen(PORT2, "127.0.0.1", () => console.log(`forward proxy on 127.0.0.1:${PORT2}`));
}

// src/gui.html
var gui_default = '<!DOCTYPE html>\n<html lang="zh-CN">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>闲鱼监控客户端</title>\n<style>\n  * { box-sizing: border-box; }\n  body { font-family: "Microsoft YaHei", "PingFang SC", sans-serif; margin: 0; background: #f4f6f8; color: #222; }\n  header { background: #ff6a00; color: #fff; padding: 14px 20px; display: flex; align-items: center; gap: 12px; }\n  header h1 { font-size: 20px; margin: 0; }\n  header .sub { font-size: 13px; opacity: .9; }\n  main { max-width: 880px; margin: 16px auto; padding: 0 14px 40px; }\n  .card { background: #fff; border-radius: 10px; padding: 16px 18px; margin-bottom: 14px; box-shadow: 0 1px 4px rgba(0,0,0,.08); }\n  .card h2 { font-size: 16px; margin: 0 0 12px; }\n  .row { display: flex; gap: 12px; flex-wrap: wrap; align-items: end; }\n  .field { display: flex; flex-direction: column; gap: 4px; }\n  .field label { font-size: 13px; color: #555; }\n  input[type=text], input[type=number] { padding: 8px 10px; border: 1px solid #ccc; border-radius: 6px; font-size: 14px; }\n  input.wide { width: 100%; }\n  button { background: #ff6a00; color: #fff; border: 0; border-radius: 6px; padding: 9px 18px; font-size: 14px; cursor: pointer; }\n  button.secondary { background: #eef1f4; color: #333; }\n  button:disabled { opacity: .5; cursor: default; }\n  .status { font-size: 14px; line-height: 1.9; }\n  .dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: #bbb; margin-right: 6px; }\n  .dot.on { background: #22b573; }\n  .dot.warn { background: #f5a623; }\n  #qrBox { display: none; text-align: center; padding: 10px 0; }\n  #qrImg { max-width: 420px; width: 100%; border: 1px solid #eee; border-radius: 8px; }\n  #log { background: #1e1e1e; color: #d6d6d6; font-family: Consolas, monospace; font-size: 12px;\n         height: 220px; overflow-y: auto; padding: 10px; border-radius: 8px; white-space: pre-wrap; word-break: break-all; }\n  .item { border-bottom: 1px solid #eee; padding: 10px 0; }\n  .item:last-child { border-bottom: 0; }\n  .item .t { font-weight: 600; }\n  .item .meta { color: #666; font-size: 13px; margin: 3px 0; }\n  .item a { color: #ff6a00; text-decoration: none; margin-right: 14px; font-size: 14px; }\n  .hint { color: #888; font-size: 13px; line-height: 1.7; }\n  .switch { display: flex; align-items: center; gap: 8px; font-size: 14px; padding-bottom: 8px; }\n</style>\n</head>\n<body>\n<header>\n  <h1>🏍️ 闲鱼监控客户端</h1>\n  <span class="sub">新上架自动推送到钉钉 · 优先个人卖家</span>\n</header>\n<main>\n  <div class="card" id="activateCard" style="display:none">\n    <h2>🔑 输入卡密激活</h2>\n    <p class="hint">这个程序需要卡密才能使用。把发你程序的人给的 10 位字母卡密复制粘贴到下面，点「激活」。大小写不用管，粘贴进来就行。</p>\n    <div class="field">\n      <label>卡密</label>\n      <input type="text" id="licenseKey" class="wide" placeholder="10 位字母卡密，如 KQXWMRTBZP" maxlength="20" autocomplete="off">\n    </div>\n    <div class="row" style="margin-top:12px">\n      <button id="btnActivate">激活</button>\n      <span id="activateState" class="hint"></span>\n    </div>\n  </div>\n\n  <div class="card" id="updateCard" style="display:none;background:#fff7e6;border:1px solid #ffd591">\n    <h2 id="updateTitle">⬆️ 有新版已下载好</h2>\n    <p class="hint" id="updateMsg" style="font-size:15px;color:#7a4a00"></p>\n  </div>\n\n  <div id="appMain">\n  <div class="card">\n    <h2>状态</h2>\n    <div class="status" id="statusBox">加载中…</div>\n    <div class="row" style="margin-top:10px">\n      <button id="btnStart">▶ 开始监控</button>\n      <button id="btnStop" class="secondary">⏸ 停止</button>\n      <button id="btnOnce" class="secondary">立即查一次</button>\n      <button id="btnUpdate" class="secondary">检查更新</button>\n      <span id="updateState" class="hint"></span>\n    </div>\n  </div>\n\n  <div class="card">\n    <h2>① 闲鱼扫码登录</h2>\n    <p class="hint">点下面按钮，二维码会显示在这里，用手机闲鱼 APP「扫一扫」扫码并确认（建议用小号）。如果再弹出脸部验证二维码，扫新图即可。二维码失效快，过期了点「重新生成二维码」马上扫。登录态约 7 天过期，过期后重新扫一次。</p>\n    <div class="row">\n      <button id="btnLogin">扫码登录</button>\n      <button id="btnQr" class="secondary">重新生成二维码</button>\n      <span id="loginState" class="hint"></span>\n    </div>\n    <div id="qrBox"><img id="qrImg" alt="闲鱼登录二维码"></div>\n  </div>\n\n  <div class="card">\n    <h2>② 监控设置</h2>\n    <div class="row">\n      <div class="field" style="flex:2;min-width:220px"><label>关键词（多个用逗号分隔；留空=不限制关键词，按地区+价格看最新，填什么搜什么）</label><input type="text" id="keywords" placeholder="留空也可以"></div>\n      <div class="field"><label>地区（填城市如重庆、北京、成都=搜全市所有区县，如全重庆；填全国=全国搜）</label><input type="text" id="region" style="width:90px" placeholder="重庆"></div>\n      <div class="field"><label>最低价（元）</label><input type="number" id="priceMin" style="width:110px"></div>\n      <div class="field"><label>最高价（元）</label><input type="number" id="priceMax" style="width:110px"></div>\n      <label class="switch"><input type="checkbox" id="preferPersonal"> 只看个人卖家（过滤商家）</label>\n      <label class="switch"><input type="checkbox" id="watchPriceDrop"> 同时盯新降价（刚降价的车也推，隔一轮查一次，不容易被挤爆）</label>\n    </div>\n    <div class="field" style="margin-top:12px">\n      <label>钉钉机器人 Webhook 地址（钉钉电脑端：群设置 → 智能群助手 → 添加机器人 → 自定义 → 安全设置关键词填「闲鱼」→ 复制 Webhook）</label>\n      <input type="text" id="webhook" class="wide" placeholder="https://oapi.dingtalk.com/robot/send?access_token=...">\n    </div>\n    <div class="row" style="margin-top:12px">\n      <button id="btnSave">保存设置</button>\n      <button id="btnTest" class="secondary">发一条测试推送到钉钉</button>\n      <span id="saveState" class="hint"></span>\n    </div>\n  </div>\n\n  <div class="card">\n    <h2>最近匹配的商品</h2>\n    <div id="recent"><p class="hint">还没有数据。开始监控后，匹配到的商品会显示在这里。</p></div>\n  </div>\n\n  <div class="card">\n    <h2>运行日志</h2>\n    <div id="log"></div>\n  </div>\n\n  <p class="hint">说明：监控每 5 分钟查一次新发布、隔一轮查一次新降价，把新上架和刚降价的商品推送到钉钉，消息里带 APP 直达链接，点开直接进闲鱼商品页。程序只做搜索，不发消息、不下单。关闭这个窗口不会停止监控；要彻底退出，请关掉启动程序的黑色窗口。</p>\n  </div>\n</main>\n<script>\nconst $ = (id) => document.getElementById(id);\nlet qrTimer = null;\n\nasync function api(path, opts) {\n  const r = await fetch(path, opts);\n  return r.json().catch(() => ({}));\n}\nfunction fmtTime(iso) {\n  if (!iso) return "—";\n  const d = new Date(iso);\n  return isNaN(d) ? iso : d.toLocaleString("zh-CN", { hour12: false });\n}\nasync function refresh() {\n  const s = await api("/api/status");\n  const lic = s.license || { valid: true };\n  const upd = s.update || {};\n  $("updateCard").style.display = (upd.needsRestart || upd.forced) ? "block" : "none";\n  if (upd.forced && !upd.needsRestart) {\n    $("updateTitle").textContent = "⛔ 旧版本已停用，请更新";\n    $("updateMsg").innerHTML = "当前版本太旧，已停止监控。点下面按钮下载新版，然后关闭黑窗口重新双击「点我启动.bat」。" +\n      \'<div class="row" style="margin-top:10px"><button id="btnForceUpdate">立即更新</button><span id="forceUpdateState" class="hint"></span></div>\';\n    const bf = $("btnForceUpdate");\n    if (bf && !bf.onclick) bf.onclick = async () => {\n      $("forceUpdateState").textContent = "正在下载新版…";\n      const r = await api("/api/check-update", { method: "POST" });\n      $("forceUpdateState").textContent = r.ok ? ("✅ " + (r.message || "")) : ("❌ " + (r.error || "更新失败"));\n      refresh();\n    };\n  } else if (upd.needsRestart) {\n    $("updateTitle").textContent = "⬆️ 有新版已下载好";\n    $("updateMsg").textContent = upd.message || "请关闭黑窗口重新双击「点我启动.bat」生效";\n  }\n  if (s.version) document.querySelector("header .sub").textContent =\n    "新上架自动推送到钉钉 · 优先个人卖家 · v" + s.version;\n  $("activateCard").style.display = lic.valid ? "none" : "block";\n  $("appMain").style.display = lic.valid ? "block" : "none";\n  if (!lic.valid) {\n    if (lic.error && lic.activated) $("activateState").textContent = "❌ " + lic.error;\n    return;\n  }\n  const cool = s.cooldownUntil && s.cooldownUntil > Date.now();\n  const lines = [\n    `<span class="dot on"></span>卡密：已激活，有效期到 ${fmtTime(new Date(lic.exp).toISOString())}（剩余约 ${lic.daysLeft} 天）`,\n    `<span class="dot ${s.running ? "on" : ""}"></span>监控：${s.running ? "运行中（每 5 分钟查一次）" : "未运行"}`,\n    `<span class="dot ${s.loggedIn ? "on" : "warn"}"></span>闲鱼登录：${s.loggedIn ? "已登录" : "未登录，点下面扫码登录，用闲鱼 App 扫一下就好"}`,\n    `<span class="dot ${s.webhookSet ? "on" : "warn"}"></span>钉钉推送：${s.webhookSet ? "已配置" : "未配置 Webhook"}`,\n    `上次检查：${fmtTime(s.lastRun)}　上次成功：${fmtTime(s.lastSuccess)}`,\n  ];\n  if (cool) {\n    const mins = Math.max(1, Math.ceil((s.cooldownUntil - Date.now()) / 60000));\n    lines.push(`<span class="dot warn"></span>冷却中，还剩约 ${mins} 分钟（到 ${fmtTime(new Date(s.cooldownUntil).toISOString())}）自动恢复，不用操作，也别反复点「立即检查」，这段时间的新车恢复后会补推`);\n  }\n  if (s.lastErrorFriendly) lines.push(`<span class="dot warn"></span>${escapeHtml(s.lastErrorFriendly)}`);\n  else if (s.lastError && !cool) lines.push(`最近错误：${escapeHtml(s.lastError)}`);\n  if (s.loginState) lines.push(`登录进度：${s.loginState}`);\n  if (s.root) lines.push(`数据目录：${escapeHtml(s.root)}`);\n  if (upd.message) lines.push(`更新：${escapeHtml(upd.message)}`);\n  $("statusBox").innerHTML = lines.join("<br>");\n  $("btnStart").disabled = s.running;\n  $("btnStop").disabled = !s.running;\n  if (s.config && document.activeElement.tagName !== "INPUT") {\n    $("keywords").value = (s.config.keywords || []).join("，");\n    $("region").value = s.config.region || "";\n    $("priceMin").value = s.config.priceMin ?? "";\n    $("priceMax").value = s.config.priceMax ?? "";\n    $("preferPersonal").checked = !!s.config.preferPersonalSellers;\n    $("watchPriceDrop").checked = s.config.watchPriceDrop !== false;\n    if (s.webhookMasked && !$("webhook").value) $("webhook").placeholder = "已保存：" + s.webhookMasked + "（留空不修改）";\n  }\n  if (s.recent && s.recent.length) {\n    $("recent").innerHTML = s.recent.map(it => `\n      <div class="item">\n        <div class="t">${it.source === "drop" ? "【新降价】" : ""}${escapeHtml(it.title || "(无标题)")}</div>\n        <div class="meta">¥${it.price ?? "?"}｜${escapeHtml(it.area || "")}｜卖家：${escapeHtml(it.sellerNick || "?")}${it.sellerVerdict === "suspected" ? "｜⚠️疑似商家" : ""}｜发布：${fmtTime(it.publishTime)}</div>\n        <a href="fleamarket://item?id=${it.id}">👉 APP直达</a>\n        <a href="${it.url}" target="_blank">网页版打开</a>\n      </div>`).join("");\n  }\n  const logEl = $("log");\n  const atBottom = logEl.scrollTop + logEl.clientHeight >= logEl.scrollHeight - 30;\n  logEl.textContent = (s.logs || []).join("\\n");\n  if (atBottom) logEl.scrollTop = logEl.scrollHeight;\n  if (s.loginState === "waiting-scan" || s.loginState === "verifying") showQr();\n  if (s.loginState === "success") { hideQr(); $("loginState").textContent = "✅ 登录成功"; }\n}\nfunction escapeHtml(s) { return String(s).replace(/[&<>"\']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",\'"\':"&quot;","\'":"&#39;"}[c])); }\nfunction showQr() {\n  $("qrBox").style.display = "block";\n  if (!qrTimer) {\n    const upd = () => { $("qrImg").src = "/api/qr.png?t=" + Date.now(); };\n    upd(); qrTimer = setInterval(upd, 4000);\n  }\n}\nfunction hideQr() { $("qrBox").style.display = "none"; if (qrTimer) { clearInterval(qrTimer); qrTimer = null; } }\n\n$("btnStart").onclick = async () => { await api("/api/start", { method: "POST" }); refresh(); };\n$("btnStop").onclick = async () => { await api("/api/stop", { method: "POST" }); refresh(); };\n$("btnOnce").onclick = async () => { await api("/api/run-once", { method: "POST" }); refresh(); };\n$("btnLogin").onclick = async () => {\n  $("loginState").textContent = "正在生成二维码，请稍等…";\n  showQr();\n  await api("/api/login", { method: "POST" });\n  refresh();\n};\n$("btnQr").onclick = async () => {\n  $("loginState").textContent = "正在重新生成二维码…";\n  await api("/api/login", { method: "POST" });\n  showQr(); refresh();\n};\n$("btnSave").onclick = async () => {\n  const body = {\n    keywords: $("keywords").value.split(/[,，]/).map(x => x.trim()).filter(Boolean),\n    region: $("region").value.trim(),\n    priceMin: Number($("priceMin").value) || null,\n    priceMax: Number($("priceMax").value) || null,\n    preferPersonalSellers: $("preferPersonal").checked,\n    watchPriceDrop: $("watchPriceDrop").checked,\n    webhook: $("webhook").value.trim(),\n  };\n  const r = await api("/api/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });\n  $("saveState").textContent = r.ok ? "✅ 已保存" : ("❌ " + (r.error || "保存失败"));\n  if (r.ok) $("webhook").value = "";\n  refresh();\n};\n$("btnTest").onclick = async () => {\n  const r = await api("/api/test-dingtalk", { method: "POST" });\n  $("saveState").textContent = r.ok ? "✅ 测试推送已发送，看钉钉群" : ("❌ " + (r.error || "发送失败"));\n};\n$("btnUpdate").onclick = async () => {\n  $("updateState").textContent = "正在检查更新…";\n  const r = await api("/api/check-update", { method: "POST" });\n  $("updateState").textContent = r.ok ? ("✅ " + (r.message || "")) : ("❌ " + (r.error || "检查失败"));\n  refresh();\n};\n$("btnActivate").onclick = async () => {\n  const key = $("licenseKey").value.trim();\n  if (!key) { $("activateState").textContent = "❌ 先把卡密粘贴进来"; return; }\n  $("activateState").textContent = "正在验证…";\n  const r = await api("/api/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }) });\n  if (r.ok) {\n    $("activateState").textContent = "✅ 激活成功";\n    $("licenseKey").value = "";\n    refresh();\n  } else {\n    $("activateState").textContent = "❌ " + (r.error || "激活失败");\n  }\n};\n$("licenseKey").addEventListener("keydown", (e) => { if (e.key === "Enter") $("btnActivate").click(); });\nrefresh();\nsetInterval(refresh, 3000);\n</script>\n</body>\n</html>\n';

// src/default-config.json
var default_config_default = {
  baselineOnFirstRun: true,
  cookieFile: "state/cookies.txt",
  dingtalkKeyword: "闲鱼",
  dingtalkWebhookFile: "state/dingtalk-webhook.txt",
  excludeWords: [
    "配件",
    "头盔",
    "模型",
    "玩具",
    "贴纸",
    "靠背",
    "边包",
    "边箱",
    "排气管",
    "坐垫",
    "挡风",
    "手机支架",
    "车模"
  ],
  keywords: [
    "摩托车"
  ],
  notifyBatchSize: 5,
  notifyChannel: "dingtalk",
  priceMax: 2e4,
  priceMin: 5e3,
  recentBaselineMinutes: 30,
  region: "重庆",
  requestDelayMs: [
    6e3,
    12e3
  ],
  requireRegionMatch: true,
  rowsPerPage: 60,
  sortField: "publishTime",
  sortValue: "desc",
  wechatBridgeDir: "../wechat-bridge",
  preferPersonalSellers: true,
  merchantExcludeScore: 4,
  merchantSameSellerThreshold: 3,
  merchantSellerItemCountThreshold: 20,
  sellerBlacklist: [],
  sellerWhitelist: [],
  merchantNickWords: [
    "车行",
    "机车行",
    "摩托车行",
    "二手车",
    "收车",
    "卖车",
    "车业",
    "汽贸",
    "商贸",
    "专卖",
    "旗舰店",
    "车队",
    "租赁"
  ],
  merchantExcludeWords: [
    "清仓",
    "批发",
    "厂家直销",
    "工厂直销",
    "专卖",
    "车行",
    "库存车",
    "全国可上牌",
    "全国上牌",
    "包上牌",
    "零首付",
    "分期付款",
    "可分期",
    "支持分期",
    "4S店",
    "官方质保",
    "全国联保",
    "支持物流",
    "全国物流",
    "可以物流",
    "可物流",
    "物流发货",
    "全国过户",
    "全国包邮",
    "多台可选",
    "各种车型",
    "大量现货",
    "现货充足",
    "商家",
    "店铺"
  ],
  merchantSuspectWords: [
    "全新",
    "官方",
    "质保",
    "包邮",
    "现货",
    "多台",
    "欢迎咨询",
    "喜欢直接拍",
    "直接拍",
    "价格好说",
    "支持验货",
    "验货宝",
    "全国",
    "物流",
    "分期",
    "上牌",
    "国补",
    "标准版",
    "版本可选",
    "到店",
    "门店",
    "试驾"
  ],
  personalSignalWords: [
    "个人一手",
    "个人闲置",
    "个人出售",
    "自用",
    "只出个人",
    "本地当面",
    "当面自取",
    "上下班通勤",
    "骑得少",
    "个人车",
    "一手车",
    "自用一手",
    "真实私人",
    "私人车",
    "个人日常",
    "本人"
  ],
  keywordsPerRun: 1,
  startJitterMs: [
    0,
    3e4
  ],
  blockedCooldownMinutes: 60,
  errorCooldownMinutes: 10,
  maxPublishAgeHours: 6,
  watchPriceDrop: true
};

// src/app.mjs
var APP_VERSION = "1.2.3";
var UPDATE_BASES = process.env.XY_UPDATE_BASE ? [process.env.XY_UPDATE_BASE.replace(/\/$/, "")] : [
  "https://cdn.jsdelivr.net/gh/tg15111951215-hash/xianyu-monitor-updates@main",
  "https://raw.githubusercontent.com/tg15111951215-hash/xianyu-monitor-updates/main"
];
var APP_DIR = (() => {
  try {
    return import_node_path3.default.dirname(import_node_path3.default.resolve(process.argv[1]));
  } catch {
    return process.cwd();
  }
})();
var LOG_FILE2 = import_node_path3.default.join(APP_DIR, "启动日志.txt");
try {
  import_node_fs3.default.appendFileSync(
    LOG_FILE2,
    `\r
[${(/* @__PURE__ */ new Date()).toLocaleString("zh-CN", { hour12: false })}] === 闲鱼监控客户端启动 === node=${process.version} platform=${process.platform} argv=${JSON.stringify(process.argv)}\r
`
  );
} catch {
  try {
    LOG_FILE2 = import_node_path3.default.join(import_node_os.default.homedir(), "启动日志.txt");
    import_node_fs3.default.appendFileSync(LOG_FILE2, "app dir not writable, log fallback\r\n");
  } catch {
    LOG_FILE2 = null;
  }
}
function bootLog(line) {
  const s = `[${(/* @__PURE__ */ new Date()).toLocaleString("zh-CN", { hour12: false })}] ${line}`;
  console.log(s);
  if (LOG_FILE2) {
    try {
      import_node_fs3.default.appendFileSync(LOG_FILE2, s + "\r\n");
    } catch {
    }
  }
}
function pauseAndExit(code) {
  if (process.env.XY_NO_PAUSE || !process.stdin.isTTY) process.exit(code);
  console.log("");
  console.log("==================================================");
  console.log("按回车键关闭这个窗口（出错的话先截图发给发你程序的人）");
  console.log("Press Enter to close this window.");
  process.stdin.resume();
  process.stdin.once("data", () => process.exit(code));
  setTimeout(() => process.exit(code), 10 * 60 * 1e3).unref?.();
}
function fatal(err) {
  if (!LOG_FILE2) {
    for (const dir of [APP_DIR, import_node_os.default.homedir()]) {
      try {
        const f = import_node_path3.default.join(dir, "启动日志.txt");
        import_node_fs3.default.appendFileSync(f, "");
        LOG_FILE2 = f;
        break;
      } catch {
      }
    }
  }
  console.log("");
  console.log("==================================================");
  console.log("❌ 闲鱼监控客户端启动失败 / START FAILED");
  console.log("错误信息：" + (err && err.stack ? err.stack : String(err)));
  if (LOG_FILE2) console.log("详细日志已写入：" + LOG_FILE2);
  console.log("常见原因：直接在压缩包里双击（请先解压到文件夹）、杀毒软件拦截、");
  console.log("文件夹没有写入权限。请把这个窗口截图发给发你程序的人。");
  if (LOG_FILE2) {
    try {
      import_node_fs3.default.appendFileSync(LOG_FILE2, `启动失败：${err && err.stack ? err.stack : err}\r
`);
    } catch {
    }
  }
  pauseAndExit(1);
}
process.on("uncaughtException", fatal);
process.on("unhandledRejection", (e) => bootLog("⚠️ 未处理的异步错误（程序继续运行）：" + (e && e.message ? e.message : e)));
function tryWritableDir(dir) {
  try {
    import_node_fs3.default.mkdirSync(dir, { recursive: true });
    const probe = import_node_path3.default.join(dir, ".xy-write-test");
    import_node_fs3.default.writeFileSync(probe, "ok");
    import_node_fs3.default.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}
function pickRoot() {
  if (process.env.XY_ROOT) return { root: process.env.XY_ROOT, note: "" };
  const exeDir = APP_DIR;
  const fallback = import_node_path3.default.join(import_node_os.default.homedir(), "闲鱼监控数据");
  const inTemp = process.platform === "win32" && (/[\\/]Temp[\\/]/i.test(exeDir) || exeDir.toLowerCase().startsWith(import_node_os.default.tmpdir().toLowerCase()));
  if (inTemp) {
    if (tryWritableDir(fallback)) {
      return { root: fallback, note: "⚠️ 你好像是直接在压缩包里双击打开的！请先把压缩包解压到一个文件夹，再双击里面的「点我启动.bat」。本次数据暂存到：" + fallback };
    }
  }
  if (tryWritableDir(exeDir)) return { root: exeDir, note: "" };
  if (tryWritableDir(fallback)) {
    return { root: fallback, note: `⚠️ 程序所在文件夹不能写入数据（${exeDir}），数据改存到：${fallback}。建议把程序解压到桌面等普通文件夹。` };
  }
  const tmp = import_node_path3.default.join(import_node_os.default.tmpdir(), "xianyu-monitor-data");
  if (tryWritableDir(tmp)) return { root: tmp, note: "⚠️ 数据临时存到：" + tmp };
  throw new Error("找不到可以写入数据的文件夹（exe 目录、用户文件夹、临时目录都不可写）");
}
function openBrowser(addr) {
  if (process.env.XY_NO_OPEN) return;
  const attempts = process.platform === "win32" ? [
    ["rundll32", ["url.dll,FileProtocolHandler", addr]],
    ["cmd", ["/c", "start", "", addr]],
    ["explorer.exe", [addr]]
  ] : process.platform === "darwin" ? [["open", [addr]]] : [["xdg-open", [addr]]];
  const tryNext = (i) => {
    if (i >= attempts.length) {
      bootLog("浏览器没能自动打开，请手动复制上面的界面地址到浏览器。");
      return;
    }
    try {
      const child = (0, import_node_child_process2.spawn)(attempts[i][0], attempts[i][1], { detached: true, stdio: "ignore", windowsHide: true });
      child.on("error", () => tryNext(i + 1));
      child.unref();
    } catch {
      tryNext(i + 1);
    }
  };
  tryNext(0);
}
if (process.argv.includes("--child-proxy")) {
  startProxy();
} else {
  boot();
}
function boot() {
  console.log("==================================================");
  console.log("  闲鱼监控客户端 正在启动… / Xianyu Monitor starting…");
  console.log("  这个黑色窗口不要关，关掉监控就停了。");
  console.log("==================================================");
  try {
    main();
  } catch (e) {
    fatal(e);
  }
}
function main() {
  const { root: ROOT3, note: rootNote } = pickRoot();
  const STATE2 = import_node_path3.default.join(ROOT3, "state");
  LOG_FILE2 = import_node_path3.default.join(ROOT3, "启动日志.txt");
  try {
    if (import_node_fs3.default.statSync(LOG_FILE2).size > 1024 * 1024) import_node_fs3.default.renameSync(LOG_FILE2, LOG_FILE2 + ".old");
  } catch {
  }
  bootLog("闲鱼监控客户端启动，数据目录：" + ROOT3);
  import_node_fs3.default.mkdirSync(STATE2, { recursive: true });
  if (rootNote) bootLog(rootNote);
  const configPath = import_node_path3.default.join(ROOT3, "config.json");
  if (!import_node_fs3.default.existsSync(configPath)) {
    import_node_fs3.default.writeFileSync(configPath, JSON.stringify(default_config_default, null, 2));
  }
  try {
    const cfg = JSON.parse(import_node_fs3.default.readFileSync(configPath, "utf8"));
    let changed = false;
    if (cfg.maxPublishAgeHours === void 0) {
      cfg.maxPublishAgeHours = 6;
      changed = true;
    }
    if (cfg.watchPriceDrop === void 0) {
      cfg.watchPriceDrop = true;
      changed = true;
    }
    if (cfg.merchantExcludeScore === 3) {
      cfg.merchantExcludeScore = 4;
      changed = true;
    }
    if (Array.isArray(cfg.personalSignalWords)) {
      for (const w of ["真实私人", "私人车", "个人日常", "本人"]) {
        if (!cfg.personalSignalWords.includes(w)) {
          cfg.personalSignalWords.push(w);
          changed = true;
        }
      }
    }
    if (changed) import_node_fs3.default.writeFileSync(configPath, JSON.stringify(cfg, null, 2));
  } catch {
  }
  const readConfig = () => JSON.parse(import_node_fs3.default.readFileSync(configPath, "utf8"));
  const webhookFile = () => import_node_path3.default.join(ROOT3, readConfig().dingtalkWebhookFile || "state/dingtalk-webhook.txt");
  const readWebhook = () => {
    try {
      return import_node_fs3.default.readFileSync(webhookFile(), "utf8").trim();
    } catch {
      return "";
    }
  };
  const _lk = ["c7ebe1fcd7c4fc9f", "cdb4c4542c80aa50", "5c073e488f80bcf2", "ce4ac22e038b3f54"].map((p) => p.split("").reverse().join("")).join("");
  const licenseFile = import_node_path3.default.join(STATE2, "license.txt");
  const attemptFile = import_node_path3.default.join(STATE2, "activate-attempts.json");
  function licenseMacLetters(payload4) {
    const mac = import_node_crypto2.default.createHmac("sha256", Buffer.from(_lk, "hex")).update("XY10:" + payload4).digest();
    return [...mac.subarray(0, 6)].map((b) => String.fromCharCode(65 + b % 26)).join("");
  }
  function verifyLicenseKey(rawKey) {
    const bad = { valid: false, error: "卡密无效，请检查有没有输错" };
    try {
      const s = String(rawKey || "").toUpperCase().replace(/[^A-Z]/g, "");
      if (s.length !== 10) return bad;
      const payload = s.slice(0, 4);
      if (licenseMacLetters(payload) !== s.slice(4)) return bad;
      const monthOffset = (payload.charCodeAt(0) - 65) * 26 + (payload.charCodeAt(1) - 65);
      const exp = Math.floor((Date.UTC(2026, monthOffset + 1, 1) - 1e3) / 1e3);
      const id = payload.slice(2);
      if (exp * 1e3 <= Date.now()) {
        return {
          valid: false,
          expired: true,
          exp,
          id,
          error: "卡密已过期，请联系发你程序的人续期"
        };
      }
      return { valid: true, exp, id, days: null };
    } catch {
      return bad;
    }
  }
  function readLicense() {
    let saved = "";
    try {
      saved = import_node_fs3.default.readFileSync(licenseFile, "utf8").trim();
    } catch {
    }
    if (!saved) return { valid: false, activated: false, error: "尚未激活" };
    const r = verifyLicenseKey(saved);
    return { ...r, activated: true };
  }
  const licenseInfo = () => {
    const lic = readLicense();
    return {
      valid: !!lic.valid,
      activated: !!lic.activated,
      expired: !!lic.expired,
      exp: lic.exp ? lic.exp * 1e3 : null,
      daysLeft: lic.valid ? Math.ceil((lic.exp * 1e3 - Date.now()) / 864e5) : null,
      error: lic.valid ? null : lic.error || "尚未激活"
    };
  };
  function readAttempts() {
    try {
      return JSON.parse(import_node_fs3.default.readFileSync(attemptFile, "utf8"));
    } catch {
      return { fails: 0, lockedUntil: 0 };
    }
  }
  function writeAttempts(a) {
    try {
      import_node_fs3.default.writeFileSync(attemptFile, JSON.stringify(a), { mode: 384 });
    } catch {
    }
  }
  const logs = [];
  const pushLog = (line) => {
    logs.push(line);
    if (logs.length > 400) logs.splice(0, logs.length - 400);
    console.log(line);
    if (LOG_FILE2) {
      try {
        import_node_fs3.default.appendFileSync(LOG_FILE2, line + "\r\n");
      } catch {
      }
    }
  };
  const stamp = () => (/* @__PURE__ */ new Date()).toLocaleString("zh-CN", { hour12: false });
  let running = false;
  let timer = null;
  let checking = false;
  let loginState = "";
  let loginBusy = false;
  let recent = [];
  try {
    recent = JSON.parse(import_node_fs3.default.readFileSync(import_node_path3.default.join(STATE2, "recent.json"), "utf8"));
  } catch {
  }
  async function checkOnce() {
    if (updateState.forced) {
      if (running) {
        stopLoop();
        pushLog(`${stamp()} ⛔ 旧版本已停用，请更新到新版后重启程序`);
      }
      return;
    }
    if (!readLicense().valid) {
      if (running) {
        stopLoop();
        pushLog(`${stamp()} ⛔ 卡密已过期或未激活，监控已停止，请重新输入卡密激活`);
      }
      return;
    }
    if (checking) {
      pushLog(`${stamp()} 上一轮还在查，跳过`);
      return;
    }
    checking = true;
    try {
      const r = await runMonitorOnce({ root: ROOT3, log: pushLog });
      if (r.matched && r.matched.length) {
        const fresh = r.matched.map((it) => ({
          id: it.id,
          title: it.title,
          price: it.price,
          area: it.area,
          sellerNick: it.sellerNick,
          sellerVerdict: it.sellerVerdict,
          publishTime: it.publishTime,
          url: it.url,
          source: it._source || "publish",
          dropPercent: it.dropPercent ?? null,
          oriPrice: it.oriPrice ?? null
        }));
        const byId = new Map([...fresh, ...recent].map((x) => [x.id, x]));
        recent = [...byId.values()].slice(0, 30);
        try {
          import_node_fs3.default.writeFileSync(import_node_path3.default.join(STATE2, "recent.json"), JSON.stringify(recent, null, 2));
        } catch {
        }
      }
      if (r.error) {
        pushLog(`${stamp()} ℹ️ ${friendlyError(r.error, r.cooldownUntil).message}`);
      }
    } catch (e) {
      pushLog(`${stamp()} ℹ️ ${friendlyError(e.message).message}（原始错误：${e.message}）`);
    } finally {
      checking = false;
    }
  }
  function startLoop() {
    if (running) return;
    if (updateState.forced) {
      pushLog(`${stamp()} ⛔ 旧版本已停用，请更新到新版后重启程序`);
      return;
    }
    running = true;
    pushLog(`${stamp()} ▶ 开始监控，每 5 分钟查一次`);
    checkOnce();
    timer = setInterval(checkOnce, 5 * 60 * 1e3);
  }
  function stopLoop() {
    running = false;
    if (timer) clearInterval(timer);
    timer = null;
    pushLog(`${stamp()} ⏸ 已停止监控`);
  }
  setInterval(() => {
    if (running && !readLicense().valid) {
      stopLoop();
      pushLog(`${stamp()} ⛔ 卡密已过期，监控已停止，请重新输入卡密激活`);
    }
  }, 60 * 60 * 1e3);
  {
    const lic = licenseInfo();
    bootLog(lic.valid ? `卡密已激活，有效期到 ${new Date(lic.exp).toLocaleString("zh-CN", { hour12: false })}（剩余约 ${lic.daysLeft} 天）` : `卡密状态：${lic.error}，打开界面输入卡密激活后才能使用`);
  }
  async function doLogin() {
    if (loginBusy) return;
    loginBusy = true;
    loginState = "waiting-scan";
    pushLog(`${stamp()} 正在打开闲鱼登录页生成二维码…`);
    try {
      const ok = await startLogin({
        root: ROOT3,
        log: pushLog,
        onStatus: (s) => {
          loginState = s;
        }
      });
      loginState = ok ? "success" : "timeout";
      pushLog(ok ? `${stamp()} ✅ 闲鱼登录成功` : `${stamp()} 登录超时，请点「重新生成二维码」再扫`);
    } catch (e) {
      loginState = "error";
      pushLog(`${stamp()} 登录出错：${e.message}（电脑上需要装 Chrome 或 Edge 浏览器）`);
    } finally {
      loginBusy = false;
    }
  }
  async function testDingtalk() {
    const url = readWebhook();
    if (!/^https:\/\/oapi\.dingtalk\.com\/robot\/send\?/.test(url)) {
      return { ok: false, error: "还没填钉钉 Webhook 地址，先在设置里填写并保存" };
    }
    const text = "## 🏍️ 闲鱼 xianyu 监控客户端测试\n\n皇叔，钉钉推送通了！以后有新上架的摩托车，会推到这个群，点 APP直达 就能进闲鱼商品页。";
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ msgtype: "markdown", markdown: { title: "闲鱼 xianyu 监控客户端测试", text } }),
      signal: AbortSignal.timeout(2e4)
    });
    const json = await res.json().catch(() => ({}));
    if (json.errcode !== 0) return { ok: false, error: `钉钉返回 errcode=${json.errcode} ${json.errmsg || ""}（检查机器人安全设置关键词是否为「闲鱼」）` };
    pushLog(`${stamp()} 测试推送已发送到钉钉`);
    return { ok: true };
  }
  let updateState = {
    version: APP_VERSION,
    checking: false,
    lastCheck: null,
    latest: null,
    updatedTo: null,
    needsRestart: false,
    message: "",
    forced: false,
    minVersion: null
  };
  const cmpVer = (a, b) => {
    const pa = String(a).split(".").map(Number), pb = String(b).split(".").map(Number);
    for (let i = 0; i < 3; i++) {
      if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
    }
    return 0;
  };
  async function fetchUpdateFile(name, asBuffer) {
    let lastErr;
    for (const base of UPDATE_BASES) {
      try {
        const r = await fetch(base + "/" + name, {
          signal: AbortSignal.timeout(2e4),
          headers: { "Cache-Control": "no-cache" }
        });
        if (!r.ok) throw new Error("HTTP " + r.status);
        return asBuffer ? Buffer.from(await r.arrayBuffer()) : await r.json();
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error("更新服务器连不上");
  }
  async function checkForUpdate(manual) {
    if (updateState.checking) return { ok: false, error: "正在检查更新，请稍等" };
    if (updateState.needsRestart) return { ok: true, message: `新版 ${updateState.updatedTo} 已下载好，请关闭黑窗口重新双击「点我启动.bat」生效` };
    updateState.checking = true;
    try {
      const meta = await fetchUpdateFile("version.json", false);
      updateState.lastCheck = (/* @__PURE__ */ new Date()).toISOString();
      updateState.latest = meta.version || null;
      updateState.minVersion = meta.minVersion || null;
      if (meta.minVersion && cmpVer(APP_VERSION, meta.minVersion) < 0) {
        updateState.forced = true;
        if (running) stopLoop();
        pushLog(`${stamp()} ⛔ 当前版本 v${APP_VERSION} 已停用（最低可用 v${meta.minVersion}），监控已停止，正在自动下载新版…`);
      }
      if (!meta.version || cmpVer(meta.version, APP_VERSION) <= 0) {
        updateState.message = updateState.forced ? `旧版本 v${APP_VERSION} 已停用，请联系发你程序的人获取新版` : `已是最新版（v${APP_VERSION}）`;
        if (manual) pushLog(`${stamp()} 检查更新：已是最新版 v${APP_VERSION}`);
        return { ok: true, message: updateState.message };
      }
      pushLog(`${stamp()} ⬆️ 发现新版 v${meta.version}（当前 v${APP_VERSION}），正在下载…`);
      const buf = await fetchUpdateFile(meta.file || "app.cjs", true);
      const sha = import_node_crypto2.default.createHash("sha256").update(buf).digest("hex");
      if (meta.sha256 && sha !== String(meta.sha256).toLowerCase()) {
        throw new Error("下载文件校验不通过，已放弃更新（旧版不受影响）");
      }
      new import_node_vm.default.Script(buf.toString("utf8"), { filename: "app.cjs" });
      const selfPath = import_node_path3.default.resolve(process.argv[1]);
      try {
        import_node_fs3.default.copyFileSync(selfPath, selfPath + ".bak");
      } catch {
      }
      const tmpPath = selfPath + ".new";
      import_node_fs3.default.writeFileSync(tmpPath, buf);
      import_node_fs3.default.renameSync(tmpPath, selfPath);
      updateState.updatedTo = meta.version;
      updateState.needsRestart = true;
      updateState.message = `新版 v${meta.version} 已下载好，请关闭黑窗口重新双击「点我启动.bat」生效（卡密和设置都保留）`;
      pushLog(`${stamp()} ✅ ${updateState.message}`);
      console.log("");
      console.log("==================================================");
      console.log("  ⬆️ " + updateState.message);
      console.log("==================================================");
      return { ok: true, message: updateState.message, updated: true };
    } catch (e) {
      updateState.message = "检查更新失败：" + e.message;
      if (manual) pushLog(`${stamp()} ⚠️ ${updateState.message}（不影响正常使用）`);
      return { ok: false, error: updateState.message };
    } finally {
      updateState.checking = false;
    }
  }
  setTimeout(() => {
    checkForUpdate(false);
  }, 5e3);
  setInterval(() => {
    checkForUpdate(false);
  }, 24 * 60 * 60 * 1e3);
  let currentPort = null;
  const server = import_node_http2.default.createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    const json = (obj, code = 200) => {
      res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(obj));
    };
    try {
      if (url.pathname === "/" || url.pathname === "/index.html") {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        return res.end(gui_default);
      }
      if (url.pathname === "/api/status") {
        const st = readMonitorState(ROOT3) || {};
        const webhook = readWebhook();
        return json({
          app: "xianyu-monitor-client",
          root: ROOT3,
          logFile: LOG_FILE2,
          port: currentPort,
          running,
          checking,
          loginState,
          loggedIn: hasCookies(ROOT3),
          webhookSet: !!webhook,
          webhookMasked: webhook ? webhook.replace(/access_token=(.{4}).*/, "access_token=$1****") : "",
          config: readConfig(),
          lastRun: st.lastRun || null,
          lastSuccess: st.lastSuccess || null,
          lastError: st.lastError || null,
          lastErrorFriendly: st.lastErrorFriendly || (st.lastError ? friendlyError(st.lastError, st.cooldownUntil).message : null),
          cooldownUntil: st.cooldownUntil || 0,
          recent,
          logs: logs.slice(-120),
          license: licenseInfo(),
          version: APP_VERSION,
          update: updateState
        });
      }
      if (req.method === "POST" && url.pathname === "/api/activate") {
        let body = "";
        for await (const chunk of req) body += chunk;
        let key = "";
        try {
          key = JSON.parse(body || "{}").key || "";
        } catch {
        }
        const att = readAttempts();
        if (att.lockedUntil && att.lockedUntil > Date.now()) {
          const mins = Math.max(1, Math.ceil((att.lockedUntil - Date.now()) / 6e4));
          return json({ ok: false, error: `输错次数太多，已锁定，请 ${mins} 分钟后再试` });
        }
        const r = verifyLicenseKey(key);
        if (!r.valid) {
          if (!r.expired) {
            att.fails = (att.fails || 0) + 1;
            if (att.fails >= 5) {
              att.lockedUntil = Date.now() + 10 * 6e4;
              att.fails = 0;
              writeAttempts(att);
              return json({ ok: false, error: "输错次数太多，已锁定，请 10 分钟后再试" });
            }
            writeAttempts(att);
          }
          return json({ ok: false, error: r.error });
        }
        writeAttempts({ fails: 0, lockedUntil: 0 });
        import_node_fs3.default.writeFileSync(licenseFile, String(key).trim().toUpperCase().replace(/[^A-Z]/g, "") + "\n", { mode: 384 });
        try {
          import_node_fs3.default.chmodSync(licenseFile, 384);
        } catch {
        }
        pushLog(`${stamp()} ✅ 卡密激活成功，有效期到 ${new Date(r.exp * 1e3).toLocaleString("zh-CN", { hour12: false })}`);
        return json({ ok: true, license: licenseInfo() });
      }
      if (req.method === "POST" && url.pathname === "/api/check-update") {
        return json(await checkForUpdate(true));
      }
      if (!readLicense().valid) {
        return json({ ok: false, error: licenseInfo().error + "，请先输入卡密激活" }, 403);
      }
      if (url.pathname === "/api/qr.png") {
        const f = qrPngPath(ROOT3);
        if (!import_node_fs3.default.existsSync(f)) {
          res.writeHead(404);
          return res.end();
        }
        res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "no-store" });
        return res.end(import_node_fs3.default.readFileSync(f));
      }
      if (updateState.forced && req.method === "POST" && ["/api/start", "/api/run-once", "/api/login"].includes(url.pathname)) {
        return json({
          ok: false,
          forced: true,
          error: `旧版本 v${APP_VERSION} 已停用，请点「检查更新」下载新版，然后关闭黑窗口重新双击「点我启动.bat」`
        }, 403);
      }
      if (req.method === "POST" && url.pathname === "/api/start") {
        startLoop();
        return json({ ok: true });
      }
      if (req.method === "POST" && url.pathname === "/api/stop") {
        stopLoop();
        return json({ ok: true });
      }
      if (req.method === "POST" && url.pathname === "/api/run-once") {
        checkOnce();
        return json({ ok: true });
      }
      if (req.method === "POST" && url.pathname === "/api/login") {
        doLogin();
        return json({ ok: true });
      }
      if (req.method === "POST" && url.pathname === "/api/test-dingtalk") return json(await testDingtalk());
      if (req.method === "POST" && url.pathname === "/api/config") {
        let body = "";
        for await (const chunk of req) body += chunk;
        const data = JSON.parse(body || "{}");
        const cfg = readConfig();
        if (Array.isArray(data.keywords)) cfg.keywords = data.keywords.map((x) => String(x).trim()).filter(Boolean);
        if (typeof data.region === "string") {
          cfg.region = data.region;
          cfg.requireRegionMatch = !!data.region && data.region !== "全国";
        }
        if (data.priceMin !== void 0) cfg.priceMin = data.priceMin;
        if (data.priceMax !== void 0) cfg.priceMax = data.priceMax;
        if (typeof data.preferPersonalSellers === "boolean") cfg.preferPersonalSellers = data.preferPersonalSellers;
        if (typeof data.watchPriceDrop === "boolean") cfg.watchPriceDrop = data.watchPriceDrop;
        import_node_fs3.default.writeFileSync(configPath, JSON.stringify(cfg, null, 2));
        if (data.webhook) {
          if (!/^https:\/\/oapi\.dingtalk\.com\/robot\/send\?/.test(data.webhook)) {
            return json({ ok: false, error: "Webhook 地址格式不对，应以 https://oapi.dingtalk.com/robot/send? 开头" });
          }
          import_node_fs3.default.writeFileSync(webhookFile(), data.webhook + "\n", { mode: 384 });
          try {
            import_node_fs3.default.chmodSync(webhookFile(), 384);
          } catch {
          }
        }
        pushLog(`${stamp()} 设置已保存`);
        return json({ ok: true });
      }
      res.writeHead(404);
      res.end("not found");
    } catch (e) {
      json({ ok: false, error: e.message }, 500);
    }
  });
  const BASE_PORT = Number(process.env.XY_PORT) || 17890;
  async function probeExisting(port) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/status`, { signal: AbortSignal.timeout(1e3) });
      const j = await r.json().catch(() => null);
      return !!(j && j.app === "xianyu-monitor-client");
    } catch {
      return false;
    }
  }
  function listen(port, triesLeft) {
    const onError = async (e) => {
      if (e.code === "EADDRINUSE") {
        if (await probeExisting(port)) {
          const addr = `http://127.0.0.1:${port}/`;
          bootLog("闲鱼监控客户端已经在运行了（不要重复双击），正在打开已有界面：" + addr);
          bootLog("如果浏览器没弹出来，手动复制上面的地址到浏览器打开。");
          openBrowser(addr);
          pauseAndExit(0);
          return;
        }
        if (triesLeft > 0) {
          bootLog(`端口 ${port} 被其他程序占用，自动换端口 ${port + 1}…`);
          listen(port + 1, triesLeft - 1);
          return;
        }
        bootLog("常用端口都被占用，改用系统随机端口…");
        listen(0, 0);
        return;
      }
      fatal(e);
    };
    server.once("error", onError);
    server.listen(port, "127.0.0.1", () => {
      server.removeListener("error", onError);
      server.on("error", (e) => bootLog("⚠️ 界面服务出错（程序继续运行）：" + e.message));
      currentPort = server.address().port;
      const addr = `http://127.0.0.1:${currentPort}/`;
      console.log("");
      console.log("==================================================");
      console.log("  ✅ 闲鱼监控客户端已启动！");
      console.log("  界面地址：" + addr);
      console.log("  浏览器应该会自动打开；没弹出来就手动复制上面地址到浏览器。");
      console.log("  数据目录：" + ROOT3);
      console.log("  这个黑色窗口不要关，关掉监控就停了。");
      console.log("==================================================");
      bootLog("界面已启动：" + addr);
      openBrowser(addr);
    });
  }
  listen(BASE_PORT, 10);
}
