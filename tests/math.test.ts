import { describe, expect, it } from 'vitest';
import {
  TaxError,
  allocateOrderDiscount,
  normalizeAddress,
  prepareNormalizedRequest,
  roundTaxCents,
} from '../src/index.js';

describe('roundTaxCents', () => {
  it('supports half-up, half-even, floor, and ceil', () => {
    expect(roundTaxCents(10.5, 'half-up')).toBe(11);
    expect(roundTaxCents(11.5, 'half-up')).toBe(12);
    expect(roundTaxCents(10.5, 'half-even')).toBe(10);
    expect(roundTaxCents(11.5, 'half-even')).toBe(12);
    expect(roundTaxCents(10.9, 'floor')).toBe(10);
    expect(roundTaxCents(10.1, 'ceil')).toBe(11);
  });
});

describe('allocateOrderDiscount', () => {
  it('distributes remainder cents without losing a penny', () => {
    // 3 equal items of 1000 cents each, 100 cents order discount -> 34, 33, 33
    const alloc = allocateOrderDiscount([1000, 1000, 1000], 100);
    expect(alloc).toEqual([34, 33, 33]);
    expect(alloc.reduce((a, b) => a + b, 0)).toBe(100);
  });

  it('clamps order discount when larger than total subtotal', () => {
    const alloc = allocateOrderDiscount([500, 300], 2000);
    expect(alloc).toEqual([500, 300]);
  });
});

describe('normalizeAddress & prepareNormalizedRequest', () => {
  it('normalizes country names, US state names, and ZIP+4', () => {
    const addr = normalizeAddress({
      country: 'United States',
      state: 'California',
      postalCode: '90210-1234',
      city: '  Beverly Hills ',
    });
    expect(addr).toEqual({
      country: 'US',
      state: 'CA',
      postalCode: '90210',
      city: 'Beverly Hills',
    });
  });

  it('throws TaxError on invalid amounts or addresses', () => {
    expect(() => normalizeAddress({ country: '' })).toThrowError(TaxError);
    expect(() =>
      prepareNormalizedRequest({
        items: [{ id: 'a', quantity: 1, unitPriceCents: -100 }],
        shippingAddress: { country: 'US', state: 'CA' },
      })
    ).toThrowError(TaxError);
  });
});
