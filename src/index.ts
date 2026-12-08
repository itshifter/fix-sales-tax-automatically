export {
  createTaxPlugin,
  withCache,
  createFallbackProvider,
  type TaxPlugin,
  type TaxPluginConfig,
  type CacheOptions,
  type CachedTaxProvider,
  type FallbackProviderOptions,
} from './engine.js';

export { normalizeAddress, normalizeStateCode, normalizePostalCode } from './address.js';
export {
  assertSafeCents,
  roundTaxCents,
  allocateOrderDiscount,
  prepareNormalizedRequest,
} from './math.js';

export {
  TaxError,
  type TaxErrorCode,
  type RoundingMode,
  type TaxAddress,
  type CartLineItem,
  type TaxCalculationRequest,
  type NormalizedLineItem,
  type NormalizedTaxRequest,
  type LineItemTaxBreakdown,
  type TaxJurisdictionBreakdown,
  type TaxExemptReason,
  type TaxCalculationResult,
  type TaxProvider,
} from './types.js';
