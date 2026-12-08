import { normalizeAddress } from './address.js';
import {
  NormalizedLineItem,
  NormalizedTaxRequest,
  RoundingMode,
  TaxCalculationRequest,
  TaxError,
} from './types.js';

/**
 * Ensures a monetary cent value is a non-negative safe integer.
 */
export function assertSafeCents(value: number, field: string): void {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new TaxError(
      'INVALID_AMOUNT',
      `${field} must be a non-negative safe integer in cents (received ${String(value)}).`
    );
  }
}

/**
 * Rounds an exact floating-point cent value to an integer using the given rounding mode.
 */
export function roundTaxCents(exactCents: number, mode: RoundingMode = 'half-up'): number {
  if (!Number.isFinite(exactCents)) {
    throw new TaxError('INVALID_AMOUNT', `Cannot round non-finite value: ${String(exactCents)}`);
  }

  switch (mode) {
    case 'floor':
      return Math.floor(exactCents);
    case 'ceil':
      return Math.ceil(exactCents);
    case 'half-up':
      return Math.floor(exactCents + 0.5 + 1e-12);
    case 'half-even': {
      const floorVal = Math.floor(exactCents);
      const frac = exactCents - floorVal;
      if (Math.abs(frac - 0.5) < 1e-12) {
        return floorVal % 2 === 0 ? floorVal : floorVal + 1;
      }
      return Math.round(exactCents);
    }
  }
}

/**
 * Proportionally allocates an order-level discount across line subtotals using
 * the largest-remainder method so allocated cents sum to exact `min(orderDiscountCents, total)`.
 */
export function allocateOrderDiscount(
  lineSubtotals: number[],
  orderDiscountCents: number
): number[] {
  assertSafeCents(orderDiscountCents, 'orderDiscountCents');
  if (lineSubtotals.length === 0) return [];

  const total = lineSubtotals.reduce((sum, val) => sum + val, 0);
  const clampedDiscount = Math.min(orderDiscountCents, total);
  if (clampedDiscount === 0 || total === 0) {
    return lineSubtotals.map(() => 0);
  }

  const allocations = lineSubtotals.map((sub, index) => {
    const exact = (sub * clampedDiscount) / total;
    const floorVal = Math.floor(exact);
    return {
      index,
      floorVal,
      remainder: exact - floorVal,
    };
  });

  let remaining = clampedDiscount - allocations.reduce((sum, a) => sum + a.floorVal, 0);
  const byRemainder = [...allocations].sort((a, b) => {
    if (b.remainder !== a.remainder) return b.remainder - a.remainder;
    return a.index - b.index;
  });

  for (let i = 0; i < remaining && i < byRemainder.length; i++) {
    const target = byRemainder[i];
    if (target) {
      target.floorVal += 1;
    }
  }

  const result = new Array<number>(lineSubtotals.length).fill(0);
  for (const alloc of allocations) {
    result[alloc.index] = alloc.floorVal;
  }
  return result;
}

/**
 * Validates and normalizes a raw TaxCalculationRequest into cent-exact line items
 * with proportional order discount allocation.
 */
export function prepareNormalizedRequest(request: TaxCalculationRequest): NormalizedTaxRequest {
  if (!request || typeof request !== 'object') {
    throw new TaxError('INVALID_ITEM', 'Tax calculation request must be an object.');
  }

  if (!Array.isArray(request.items)) {
    throw new TaxError('INVALID_ITEM', 'Request items must be an array.');
  }

  const shippingAddress = normalizeAddress(request.shippingAddress);
  const originAddress = request.originAddress ? normalizeAddress(request.originAddress) : undefined;

  const shippingCents = request.shippingCents ?? 0;
  assertSafeCents(shippingCents, 'shippingCents');

  const rawOrderDiscount = request.orderDiscountCents ?? 0;
  assertSafeCents(rawOrderDiscount, 'orderDiscountCents');

  const currency = (request.currency ?? 'USD').trim().toUpperCase();
  if (!currency || currency.length !== 3) {
    throw new TaxError('INVALID_AMOUNT', `Invalid currency code "${String(request.currency)}".`);
  }

  const preOrderItems = request.items.map((item, idx) => {
    if (!item || typeof item !== 'object') {
      throw new TaxError('INVALID_ITEM', `Item at index ${idx} must be an object.`);
    }
    if (!item.id || typeof item.id !== 'string') {
      throw new TaxError('INVALID_ITEM', `Item at index ${idx} must have a non-empty string id.`);
    }
    if (typeof item.quantity !== 'number' || !Number.isSafeInteger(item.quantity) || item.quantity < 0) {
      throw new TaxError('INVALID_ITEM', `Item "${item.id}" quantity must be a non-negative integer.`);
    }
    assertSafeCents(item.unitPriceCents, `items[${idx}].unitPriceCents`);
    const lineDiscount = item.discountCents ?? 0;
    assertSafeCents(lineDiscount, `items[${idx}].discountCents`);

    const subtotalCents = item.quantity * item.unitPriceCents;
    const clampedLineDiscount = Math.min(lineDiscount, subtotalCents);
    const postLineDiscount = subtotalCents - clampedLineDiscount;

    return {
      item,
      subtotalCents,
      clampedLineDiscount,
      postLineDiscount,
    };
  });

  const postLineTotals = preOrderItems.map((entry) => entry.postLineDiscount);
  const allocatedOrderDiscounts = allocateOrderDiscount(postLineTotals, rawOrderDiscount);

  const items: NormalizedLineItem[] = preOrderItems.map((entry, idx) => {
    const allocatedOrderDiscountCents = allocatedOrderDiscounts[idx] ?? 0;
    const discountCents = entry.clampedLineDiscount + allocatedOrderDiscountCents;
    const taxable = entry.item.taxable !== false;
    const netAmount = entry.subtotalCents - discountCents;
    const taxableAmountCents = taxable ? netAmount : 0;

    return {
      id: entry.item.id,
      quantity: entry.item.quantity,
      unitPriceCents: entry.item.unitPriceCents,
      subtotalCents: entry.subtotalCents,
      lineDiscountCents: entry.clampedLineDiscount,
      allocatedOrderDiscountCents,
      discountCents,
      taxableAmountCents,
      taxable,
      ...(entry.item.taxCode !== undefined ? { taxCode: entry.item.taxCode } : {}),
      ...(entry.item.description !== undefined ? { description: entry.item.description } : {}),
    };
  });

  const subtotalCents = items.reduce((sum, item) => sum + item.subtotalCents, 0);
  const discountCents = items.reduce((sum, item) => sum + item.discountCents, 0);
  const taxableSubtotalCents = items.reduce((sum, item) => sum + item.taxableAmountCents, 0);

  return {
    items,
    shippingAddress,
    ...(originAddress !== undefined ? { originAddress } : {}),
    shippingCents,
    orderDiscountCents: items.reduce((sum, item) => sum + item.allocatedOrderDiscountCents, 0),
    subtotalCents,
    discountCents,
    taxableSubtotalCents,
    currency,
    customerTaxExempt: Boolean(request.customerTaxExempt),
    ...(request.exemptionCertificateId !== undefined
      ? { exemptionCertificateId: request.exemptionCertificateId }
      : {}),
    ...(request.metadata !== undefined ? { metadata: request.metadata } : {}),
  };
}
