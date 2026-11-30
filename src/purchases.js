/* Domino Path — the no-ads subscription (MONETISATION_PLAN.md §5).
   -----------------------------------------------------------------------------
   Three auto-renewing products (monetisation.js PRODUCTS) unlock one
   entitlement: no interstitials, and a daily gift of one of each assist.
   Rewarded ads stay, as in Meowdoku.

   Three stores, picked once per load:
     store    inside the Android app, once REVENUECAT_ANDROID_KEY is filled in:
              Google Play Billing through RevenueCat, which checks receipts on
              its own server (we have none) and handles renewals and refunds.
     pretend  developer mode with no real store: buying takes no money and
              lasts the product's period, so the whole flow can be played.
     none     players with no real store (the web, or the app before the
              account exists): the offer is never shown.

   The answer is cached here (dominopath.vip.v1) with its expiry, so a
   subscriber stays ad-free offline. Online, it is re-checked at launch and
   whenever the app comes back to the front. */

import { NATIVE } from './native.js';
import { DEV_MODE } from './devmode.js';
import { REVENUECAT_ANDROID_KEY, ENTITLEMENT, PRODUCTS } from './monetisation.js';
import { track } from './analytics.js';

const KEY = 'dominopath.vip.v1';
const PERIOD_MS = { week: 7, month: 30, year: 365 };
const DAY_MS = 24 * 60 * 60 * 1000;

const MODE = NATIVE && REVENUECAT_ANDROID_KEY ? 'store' : DEV_MODE ? 'pretend' : 'none';
export const storeMode = () => MODE;

const BLANK = { active: false, expires: null, product: null, checkedAt: 0, manage: null, pretend: false };
let cache = (() => {
  try { return { ...BLANK, ...(JSON.parse(localStorage.getItem(KEY)) || {}) }; } catch { return { ...BLANK }; }
})();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* private mode */ }
}

const subs = new Set();
function emit() { subs.forEach((fn) => { try { fn(); } catch { /* a dead listener */ } }); }
/** Hear about the subscription changing (a purchase, a renewal, an expiry). */
export function subscribe(fn) { subs.add(fn); return () => subs.delete(fn); }

/** Is the player ad-free right now? Synchronous: the cached answer decides. */
export function isAdFree(now = Date.now()) {
  // a pretend subscription is a developer-mode thing and dies with it
  if (cache.pretend && !DEV_MODE) return false;
  return !!cache.active && (!cache.expires || cache.expires > now);
}

/** Can the offer be shown at all? */
export function storeOpen() {
  return MODE === 'pretend' || (MODE === 'store' && configured);
}

/* ------------------------------------------------------------- RevenueCat */

let Purchases = null;
let configured = false;
let initP = null;

function apply(info) {
  const e = info?.entitlements?.active?.[ENTITLEMENT];
  const was = isAdFree();
  cache = {
    ...BLANK,
    active: !!e,
    expires: e?.expirationDate ? Date.parse(e.expirationDate) : null,
    product: e?.productIdentifier || null,
    checkedAt: Date.now(),
    manage: info?.managementURL || null,
  };
  save();
  if (was !== isAdFree()) emit();
}

async function refresh() {
  if (!configured) return;
  try {
    const { customerInfo } = await Purchases.getCustomerInfo();
    apply(customerInfo);
  } catch { /* offline: the cached answer stands */ }
}

export function initPurchases() {
  if (initP) return initP;
  initP = (async () => {
    if (MODE !== 'store') return;
    try {
      ({ Purchases } = await import('@revenuecat/purchases-capacitor'));
      await Purchases.configure({ apiKey: REVENUECAT_ANDROID_KEY });
      configured = true;
      Purchases.addCustomerInfoUpdateListener((info) => apply(info)).catch(() => {});
      await refresh();
      if (typeof document !== 'undefined') {
        document.addEventListener('resume', refresh);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
      }
    } catch (e) {
      configured = false;
      track('store_init_failed', { error: String(e?.message || e).slice(0, 80) });
    }
  })();
  return initP;
}

/* ---------------------------------------------------------------- products */

const PERIOD_OF = { P1W: 'week', P7D: 'week', P1M: 'month', P4W: 'month', P1Y: 'year', P12M: 'year' };
const TYPE_OF = { WEEKLY: 'week', MONTHLY: 'month', ANNUAL: 'year' };

/**
 * What can be bought, in week / month / year order:
 * [{ id, period, label, priceString, price, currency, pkg }]. Empty when
 * nothing can be (offline, no store, nothing set up in the console yet).
 */
export async function loadProducts() {
  if (MODE === 'pretend') {
    return PRODUCTS.map((p) => ({
      id: p.id, period: p.period, label: p.label,
      priceString: `$${p.fallbackPrice.toFixed(2)}`, price: p.fallbackPrice, currency: 'USD', pkg: null,
    }));
  }
  if (MODE !== 'store') return [];
  await initPurchases();
  if (!configured) return [];
  try {
    const offerings = await Purchases.getOfferings();
    const pkgs = offerings?.current?.availablePackages || [];
    const out = [];
    for (const pkg of pkgs) {
      const prod = pkg.product || {};
      const period = TYPE_OF[pkg.packageType] || PERIOD_OF[prod.subscriptionPeriod] || null;
      if (!period) continue;
      const known = PRODUCTS.find((p) => p.period === period);
      out.push({
        id: prod.identifier, period, label: known?.label || prod.title || period,
        priceString: prod.priceString, price: prod.price, currency: prod.currencyCode, pkg,
      });
    }
    const order = ['week', 'month', 'year'];
    return out.sort((a, b) => order.indexOf(a.period) - order.indexOf(b.period));
  } catch {
    return [];
  }
}

/**
 * The yearly plan's honest saving against twelve months at the real monthly
 * price, rounded DOWN to a whole percent; null when the two cannot be compared.
 */
export function yearlySaving(products) {
  const m = products.find((p) => p.period === 'month');
  const y = products.find((p) => p.period === 'year');
  if (!m || !y || m.currency !== y.currency || !(m.price > 0) || !(y.price > 0)) return null;
  const pct = Math.floor((1 - y.price / (12 * m.price)) * 100);
  return pct > 0 ? pct : null;
}

/** Buy one. Returns 'bought' | 'cancelled' | 'pending' | 'failed' | 'unavailable'. */
export async function buy(product) {
  track('sub_buy_tap', { period: product?.period, mode: MODE });
  if (MODE === 'pretend') {
    cache = {
      ...BLANK, active: true, pretend: true, product: product.id, checkedAt: Date.now(),
      expires: Date.now() + (PERIOD_MS[product.period] || 7) * DAY_MS,
    };
    save();
    emit();
    track('sub_bought', { period: product.period, mode: MODE });
    return 'bought';
  }
  if (MODE !== 'store' || !configured || !product?.pkg) return 'unavailable';
  try {
    const { customerInfo } = await Purchases.purchasePackage({ aPackage: product.pkg });
    apply(customerInfo);
    const ok = isAdFree();
    track(ok ? 'sub_bought' : 'sub_pending', { period: product.period, mode: MODE });
    return ok ? 'bought' : 'pending';
  } catch (e) {
    const cancelled = !!(e?.userCancelled || e?.data?.userCancelled);
    track(cancelled ? 'sub_cancelled' : 'sub_failed', { period: product.period, code: e?.code ?? null });
    return cancelled ? 'cancelled' : 'failed';
  }
}

/** Restore purchases. Returns 'restored' | 'nothing' | 'failed' | 'unavailable'. */
export async function restore() {
  if (MODE === 'pretend') return isAdFree() ? 'restored' : 'nothing';
  if (MODE !== 'store' || !configured) return 'unavailable';
  try {
    const { customerInfo } = await Purchases.restorePurchases();
    apply(customerInfo);
    const ok = isAdFree();
    track('sub_restore', { found: ok });
    return ok ? 'restored' : 'nothing';
  } catch {
    return 'failed';
  }
}

/** Where the player manages or cancels it. */
export function manageUrl() {
  return cache.manage || 'https://play.google.com/store/account/subscriptions';
}

/** Developer mode: end a pretend subscription. */
export function endPretend() {
  if (!cache.pretend) return;
  cache = { ...BLANK };
  save();
  emit();
}
