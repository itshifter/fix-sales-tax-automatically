import { normalizePostalCode, normalizeStateCode } from '../address.js';
import { US_STATE_TAX_RULES } from '../data/us-rates.js';
import { roundTaxCents } from '../math.js';
import {
  LineItemTaxBreakdown,
  NormalizedTaxRequest,
  RoundingMode,
  TaxCalculationResult,
  TaxExemptReason,
  TaxJurisdictionBreakdown,
  TaxProvider,
} from '../types.js';

export interface LocalRateProviderOptions {
  /** Fallback rate if country/state/ZIP is not matched. Defaults to 0. */
  defaultRate?: number;
  /** Override or add state-level rates (e.g. `{ CA: 0.0825 }`). */
  stateRates?: Record<string, number>;
  /** Override rates by 5-digit ZIP/postal code (e.g. `{ '90210': 0.095 }`). */
  zipRates?: Record<string, number>;
  /** Override shipping taxability by state code (e.g. `{ CA: true }`). */
  shippingTaxableOverrides?: Record<string, boolean>;
  /** Optional list of US state codes where seller has tax nexus. */
  nexusStates?: string[];
  /** Rounding mode for cent calculations. Defaults to `'half-up'`. */
  roundingMode?: RoundingMode;
}

function zeroResult(
  request: NormalizedTaxRequest,
  providerName: string,
  exemptReason?: TaxExemptReason
): TaxCalculationResult {
  return {
    currency: request.currency,
    subtotalCents: request.subtotalCents,
    discountCents: request.discountCents,
    taxableSubtotalCents: request.taxableSubtotalCents,
    shippingCents: request.shippingCents,
    shippingTaxCents: 0,
    taxCents: 0,
    totalCents: request.subtotalCents - request.discountCents + request.shippingCents,
    effectiveRate: 0,
    lineItems: request.items.map((item) => ({
      id: item.id,
      subtotalCents: item.subtotalCents,
      discountCents: item.discountCents,
      taxableAmountCents: item.taxableAmountCents,
      taxCents: 0,
      effectiveRate: 0,
      taxable: item.taxable,
    })),
    jurisdictions: [],
    provider: providerName,
    ...(exemptReason !== undefined ? { exemptReason } : {}),
  };
}

/**
 * Creates a zero-dependency local sales tax rate provider using built-in US state
 * rates, optional ZIP overrides, nexus filtering, and shipping taxability rules.
 */
export function createLocalRateProvider(options: LocalRateProviderOptions = {}): TaxProvider {
  const providerName = 'local';
  const roundingMode = options.roundingMode ?? 'half-up';
  const defaultRate = options.defaultRate ?? 0;

  const normalizedStateRates: Record<string, number> = {};
  if (options.stateRates) {
    for (const [key, val] of Object.entries(options.stateRates)) {
      const code = normalizeStateCode(key);
      if (code) normalizedStateRates[code] = val;
    }
  }

  const normalizedZipRates: Record<string, number> = {};
  if (options.zipRates) {
    for (const [key, val] of Object.entries(options.zipRates)) {
      const zip = normalizePostalCode(key);
      if (zip) normalizedZipRates[zip] = val;
    }
  }

  const normalizedShippingOverrides: Record<string, boolean> = {};
  if (options.shippingTaxableOverrides) {
    for (const [key, val] of Object.entries(options.shippingTaxableOverrides)) {
      const code = normalizeStateCode(key);
      if (code) normalizedShippingOverrides[code] = val;
    }
  }

  const nexusSet = options.nexusStates
    ? new Set(
        options.nexusStates
          .map((s) => normalizeStateCode(s))
          .filter((s): s is string => Boolean(s))
      )
    : undefined;

  return {
    name: providerName,

    async calculateTax(request: NormalizedTaxRequest): Promise<TaxCalculationResult> {
      if (request.customerTaxExempt) {
        return zeroResult(request, providerName, 'customer_exempt');
      }

      const state = request.shippingAddress.state;
      const zip = request.shippingAddress.postalCode;

      if (nexusSet && request.shippingAddress.country === 'US') {
        if (!state || !nexusSet.has(state)) {
          return zeroResult(request, providerName, 'no_nexus');
        }
      }

      const stateRule = state ? US_STATE_TAX_RULES[state] : undefined;
      let rate = defaultRate;
      let jurisdictionName = request.shippingAddress.country;
      let jurisdictionType: TaxJurisdictionBreakdown['type'] = 'country';

      if (request.shippingAddress.country === 'US') {
        if (zip && normalizedZipRates[zip] !== undefined) {
          rate = normalizedZipRates[zip]!;
          jurisdictionName = state ? `${state} (${zip})` : zip;
          jurisdictionType = 'city';
        } else if (state && normalizedStateRates[state] !== undefined) {
          rate = normalizedStateRates[state]!;
          jurisdictionName = stateRule?.name ?? state;
          jurisdictionType = 'state';
        } else if (stateRule) {
          rate = stateRule.rate;
          jurisdictionName = stateRule.name;
          jurisdictionType = 'state';
        }
      }

      if (rate <= 0) {
        return zeroResult(request, providerName, 'zero_rate_jurisdiction');
      }

      const hasAnyTaxableItem = request.items.some((item) => item.taxable && item.taxableAmountCents > 0);
      const shippingTaxable =
        request.shippingAddress.country === 'US' && state
          ? (normalizedShippingOverrides[state] ?? stateRule?.shippingTaxable ?? false)
          : false;

      if (!hasAnyTaxableItem && !(shippingTaxable && request.shippingCents > 0)) {
        return zeroResult(request, providerName, 'all_items_exempt');
      }

      const lineItems: LineItemTaxBreakdown[] = request.items.map((item) => {
        const taxCents =
          item.taxable && item.taxableAmountCents > 0
            ? roundTaxCents(item.taxableAmountCents * rate, roundingMode)
            : 0;
        return {
          id: item.id,
          subtotalCents: item.subtotalCents,
          discountCents: item.discountCents,
          taxableAmountCents: item.taxableAmountCents,
          taxCents,
          effectiveRate: item.taxable && item.taxableAmountCents > 0 ? rate : 0,
          taxable: item.taxable,
        };
      });

      const lineTaxTotal = lineItems.reduce((sum, item) => sum + item.taxCents, 0);
      const shippingTaxCents =
        shippingTaxable && request.shippingCents > 0
          ? roundTaxCents(request.shippingCents * rate, roundingMode)
          : 0;

      const taxCents = lineTaxTotal + shippingTaxCents;
      const netMerchandiseCents = request.subtotalCents - request.discountCents;
      const totalCents = netMerchandiseCents + request.shippingCents + taxCents;
      const taxableBaseCents =
        request.taxableSubtotalCents + (shippingTaxable ? request.shippingCents : 0);
      const effectiveRate = taxableBaseCents > 0 ? taxCents / taxableBaseCents : 0;

      const jurisdictions: TaxJurisdictionBreakdown[] =
        taxCents > 0
          ? [
              {
                name: jurisdictionName,
                type: jurisdictionType,
                rate,
                taxCents,
              },
            ]
          : [];

      return {
        currency: request.currency,
        subtotalCents: request.subtotalCents,
        discountCents: request.discountCents,
        taxableSubtotalCents: request.taxableSubtotalCents,
        shippingCents: request.shippingCents,
        shippingTaxCents,
        taxCents,
        totalCents,
        effectiveRate,
        lineItems,
        jurisdictions,
        provider: providerName,
      };
    },
  };
}
