import { describe, expect, it } from 'vitest';
import { TaxError, TaxProvider, createTaxPlugin } from '../src/index.js';
import { createTaxRouteHandler } from '../src/next/index.js';
import { createLocalRateProvider } from '../src/providers/index.js';

describe('createTaxRouteHandler', () => {
  it('returns 200 with calculated tax on valid request', async () => {
    const plugin = createTaxPlugin({ provider: createLocalRateProvider() });
    const handler = createTaxRouteHandler(plugin);

    const req = new Request('http://localhost/api/tax/calculate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ id: 'sku-1', quantity: 1, unitPriceCents: 1000 }],
        shippingAddress: { country: 'US', state: 'CA' },
      }),
    });

    const res = await handler(req);
    expect(res.status).toBe(200);
    const data = (await res.json()) as { taxCents: number; totalCents: number };
    expect(data.taxCents).toBe(73);
    expect(data.totalCents).toBe(1073);
  });

  it('returns 400 on malformed JSON or validation error', async () => {
    const plugin = createTaxPlugin({ provider: createLocalRateProvider() });
    const handler = createTaxRouteHandler(plugin);

    const badJson = await handler(
      new Request('http://localhost/api/tax/calculate', {
        method: 'POST',
        body: '{bad',
      })
    );
    expect(badJson.status).toBe(400);

    const invalidReq = await handler(
      new Request('http://localhost/api/tax/calculate', {
        method: 'POST',
        body: JSON.stringify({ items: [], shippingAddress: { country: '' } }),
      })
    );
    expect(invalidReq.status).toBe(400);
  });

  it('returns 502 when upstream provider fails', async () => {
    const brokenProvider: TaxProvider = {
      name: 'broken',
      async calculateTax() {
        throw new TaxError('PROVIDER_ERROR', 'Upstream timeout');
      },
    };
    const plugin = createTaxPlugin({ provider: brokenProvider });
    const handler = createTaxRouteHandler(plugin);

    const res = await handler(
      new Request('http://localhost/api/tax/calculate', {
        method: 'POST',
        body: JSON.stringify({
          items: [{ id: 'sku-1', quantity: 1, unitPriceCents: 1000 }],
          shippingAddress: { country: 'US', state: 'CA' },
        }),
      })
    );
    expect(res.status).toBe(502);
  });
});
