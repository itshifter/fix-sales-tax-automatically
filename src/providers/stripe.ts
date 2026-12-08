import {
  LineItemTaxBreakdown,
  NormalizedTaxRequest,
  TaxCalculationResult,
  TaxError,
  TaxJurisdictionBreakdown,
  TaxProvider,
} from '../types.js';

export interface StripeTaxProviderOptions {
  apiKey: string;
  apiBaseUrl?: string;
  fetch?: typeof globalThis.fetch;
  defaultTaxCode?: string;
  shippingTaxCode?: string;
}

interface StripeTaxCalculationResponse {
  amount_total: number;
  tax_amount_exclusive: number;
  shipping_cost?: {
    amount: number;
    amount_tax: number;
  } | null;
  line_items?: {
    data: Array<{
      reference?: string;
      amount: number;
      amount_tax: number;
    }>;
  };
  tax_breakdown?: Array<{
    amount: number;
    tax_rate_details?: {
      percentage_decimal?: string;
      tax_type?: string;
      country?: string;
      state?: string;
    };
  }>;
}

/**
 * Creates a Stripe Tax Calculation API adapter.
 */
export function createStripeTaxProvider(options: StripeTaxProviderOptions): TaxProvider {
  if (!options.apiKey) {
    throw new TaxError('CONFIG_ERROR', 'Stripe Tax provider requires an apiKey.');
  }

  const baseUrl = (options.apiBaseUrl ?? 'https://api.stripe.com').replace(/\/+$/, '');
  const fetchFn = options.fetch ?? globalThis.fetch;

  return {
    name: 'stripe',

    async calculateTax(request: NormalizedTaxRequest): Promise<TaxCalculationResult> {
      const params = new URLSearchParams();
      params.set('currency', request.currency.toLowerCase());
      params.set('customer_details[address][country]', request.shippingAddress.country);
      if (request.shippingAddress.state) {
        params.set('customer_details[address][state]', request.shippingAddress.state);
      }
      if (request.shippingAddress.city) {
        params.set('customer_details[address][city]', request.shippingAddress.city);
      }
      if (request.shippingAddress.postalCode) {
        params.set('customer_details[address][postal_code]', request.shippingAddress.postalCode);
      }
      if (request.shippingAddress.line1) {
        params.set('customer_details[address][line1]', request.shippingAddress.line1);
      }
      params.set('customer_details[address_source]', 'shipping');
      params.append('expand[]', 'line_items');

      request.items.forEach((item, idx) => {
        const netAmount = Math.max(0, item.subtotalCents - item.discountCents);
        params.set(`line_items[${idx}][amount]`, String(netAmount));
        params.set(`line_items[${idx}][quantity]`, String(item.quantity));
        params.set(`line_items[${idx}][reference]`, item.id);
        params.set(`line_items[${idx}][tax_behavior]`, 'exclusive');
        const taxCode = !item.taxable ? 'txcd_00000000' : (item.taxCode ?? options.defaultTaxCode);
        if (taxCode) {
          params.set(`line_items[${idx}][tax_code]`, taxCode);
        }
      });

      if (request.shippingCents > 0) {
        params.set('shipping_cost[amount]', String(request.shippingCents));
        params.set('shipping_cost[tax_behavior]', 'exclusive');
        if (options.shippingTaxCode) {
          params.set('shipping_cost[tax_code]', options.shippingTaxCode);
        }
      }

      let response: Response;
      try {
        response = await fetchFn(`${baseUrl}/v1/tax/calculations`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${options.apiKey}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: params.toString(),
        });
      } catch (err) {
        throw new TaxError('PROVIDER_ERROR', 'Failed to reach Stripe Tax API.', err);
      }

      if (!response.ok) {
        const bodyText = await response.text().catch(() => '');
        throw new TaxError(
          'PROVIDER_ERROR',
          `Stripe Tax API returned HTTP ${response.status}: ${bodyText}`
        );
      }

      const data = (await response.json()) as StripeTaxCalculationResponse;
      const stripeLines = data.line_items?.data ?? [];

      const lineItems: LineItemTaxBreakdown[] = request.items.map((item, idx) => {
        const matched =
          stripeLines.find((l) => l.reference === item.id) ?? stripeLines[idx];
        const lineTaxCents = matched?.amount_tax ?? 0;
        return {
          id: item.id,
          subtotalCents: item.subtotalCents,
          discountCents: item.discountCents,
          taxableAmountCents: item.taxableAmountCents,
          taxCents: lineTaxCents,
          effectiveRate:
            item.taxableAmountCents > 0 ? lineTaxCents / item.taxableAmountCents : 0,
          taxable: item.taxable,
        };
      });

      const shippingTaxCents = data.shipping_cost?.amount_tax ?? 0;
      const taxCents = data.tax_amount_exclusive;
      const netMerchandise = request.subtotalCents - request.discountCents;
      const totalCents = netMerchandise + request.shippingCents + taxCents;
      const taxableBase = request.taxableSubtotalCents + (shippingTaxCents > 0 ? request.shippingCents : 0);

      const jurisdictions: TaxJurisdictionBreakdown[] = (data.tax_breakdown ?? []).map((entry) => {
        const pct = Number(entry.tax_rate_details?.percentage_decimal ?? '0');
        const state = entry.tax_rate_details?.state;
        const country = entry.tax_rate_details?.country ?? request.shippingAddress.country;
        return {
          name: state ? `${state} (${country})` : country,
          type: state ? 'state' : 'country',
          rate: Number.isFinite(pct) ? pct / 100 : 0,
          taxCents: entry.amount,
        };
      });

      return {
        currency: request.currency,
        subtotalCents: request.subtotalCents,
        discountCents: request.discountCents,
        taxableSubtotalCents: request.taxableSubtotalCents,
        shippingCents: request.shippingCents,
        shippingTaxCents,
        taxCents,
        totalCents,
        effectiveRate: taxableBase > 0 ? taxCents / taxableBase : 0,
        lineItems,
        jurisdictions,
        provider: 'stripe',
      };
    },
  };
}
