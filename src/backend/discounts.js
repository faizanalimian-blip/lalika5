// Automatic discounts. Caroline creates them in the Wix dashboard (Marketing > Automatic Discounts), there is no code
// to type. Wix applies these rules only in its own cart, so the booking form reads them here and applies them itself.
//
// Which rules count for the trips: the ones that apply to ALL products (or all services). A rule made for one product
// or one category of the shop never touches a trip.
// What is understood: a percentage or an amount off (per participant), start and end dates, a minimum or maximum number
// of participants, a minimum or maximum price. Anything else (members only, custom requirement, fixed price, 3 for
// the price of 2) is left out: a rule that is not fully understood gives no discount.
// When several rules fit, only the best one for the customer is used. They are never added up.
import { discountRules } from 'wix-ecom-backend';
import { elevate } from 'wix-auth';
import { debugLog } from 'backend/debugLog';

const CACHE_MS = 60 * 1000;
let cache = null;

const round2 = (amount) => Math.round((amount + Number.EPSILON) * 100) / 100;

export function clearDiscountCache() {
  cache = null;
}

/** The automatic discounts of the site, kept for one minute. Never throws: if Wix cannot answer, no discount. */
export async function loadDiscountRules(now = Date.now()) {
  if (cache && now >= cache.at && now - cache.at < CACHE_MS) {
    return cache.rules;
  }
  try {
    // Reading the rules needs the owner's rights. Only the calculated discount ever reaches the browser.
    const query = await elevate(discountRules.queryDiscountRules)();
    const result = typeof query.find === 'function' ? await query.find() : query;
    const rules = result.items || result.discountRules || [];
    cache = { at: now, rules };
    debugLog('discounts', 'rules read', { count: rules.length, usable: rules.filter((rule) => isRunning(rule, now) && readValue(rule)).length });
    return rules;
  } catch (error) {
    debugLog('discounts', 'the rules could not be read, no discount', { reason: String((error && error.message) || error).slice(0, 160) });
    return [];
  }
}

const coversEverything = (scopes) => Array.isArray(scopes) && scopes.some((scope) => scope && /^all_/i.test(String(scope.id || '')));

function isRunning(rule, now) {
  if (!rule || rule.active !== true || (rule.status && rule.status !== 'LIVE')) {
    return false;
  }
  const { start, end } = rule.activeTimeInfo || {};
  return !(start && new Date(start).getTime() > now) && !(end && new Date(end).getTime() <= now);
}

// { percent } or { perPerson }, or null when the rule is not one we can use for a trip.
function readValue(rule) {
  const values = (rule.discounts && rule.discounts.values) || [];
  const discount = values[0];
  if (values.length !== 1 || !coversEverything(discount.specificItemsInfo && discount.specificItemsInfo.scopes)) {
    return null;
  }
  const percent = Number(discount.percentage);
  const perPerson = Number(discount.fixedAmount);
  if (discount.discountType === 'PERCENTAGE' && percent > 0 && percent < 100) {
    return { percent };
  }
  return discount.discountType === 'FIXED_AMOUNT' && perPerson > 0 ? { perPerson } : null;
}

const isSet = (value) => value !== undefined && value !== null && value !== '';

function inRange(range, value) {
  if (!range || (Array.isArray(range.scopes) && range.scopes.length > 0 && !coversEverything(range.scopes))) {
    return false;
  }
  return !(isSet(range.from) && !(value >= Number(range.from))) && !(isSet(range.to) && !(value <= Number(range.to)));
}

function triggerFits(trigger, booking) {
  if (!trigger || Object.keys(trigger).length === 0) {
    return true;
  }
  const list = (group) => (group && Array.isArray(group.triggers) ? group.triggers : []);
  switch (trigger.triggerType) {
    case 'ITEM_QUANTITY_RANGE':
      return inRange(trigger.itemQuantityRange, booking.participants);
    case 'SUBTOTAL_RANGE':
      return inRange(trigger.subtotalRange, booking.tripTotal);
    case 'AND':
      return list(trigger.and).length > 0 && list(trigger.and).every((item) => triggerFits(item, booking));
    case 'OR':
      return list(trigger.or).some((item) => triggerFits(item, booking));
    default:
      return false;
  }
}

/** The best discount for a booking: { amount, name }. amount is 0 when no rule fits. It never makes a trip free. */
export function findDiscount(rules, { tripTotal, participants, now = Date.now() }) {
  let best = { amount: 0, name: '' };
  (rules || []).forEach((rule) => {
    const value = isRunning(rule, now) ? readValue(rule) : null;
    if (!value || !triggerFits(rule.trigger, { tripTotal, participants })) {
      return;
    }
    const amount = round2(value.percent ? (tripTotal * value.percent) / 100 : value.perPerson * participants);
    if (amount > best.amount && amount < tripTotal) {
      best = { amount, name: String(rule.name || '').trim() };
    }
  });
  return best;
}
