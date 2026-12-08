import { TaxAddress, TaxError } from './types.js';

const US_STATE_NAME_TO_CODE: Record<string, string> = {
  ALABAMA: 'AL',
  ALASKA: 'AK',
  ARIZONA: 'AZ',
  ARKANSAS: 'AR',
  CALIFORNIA: 'CA',
  COLORADO: 'CO',
  CONNECTICUT: 'CT',
  DELAWARE: 'DE',
  'DISTRICT OF COLUMBIA': 'DC',
  'WASHINGTON DC': 'DC',
  'WASHINGTON, DC': 'DC',
  FLORIDA: 'FL',
  GEORGIA: 'GA',
  HAWAII: 'HI',
  IDAHO: 'ID',
  ILLINOIS: 'IL',
  INDIANA: 'IN',
  IOWA: 'IA',
  KANSAS: 'KS',
  KENTUCKY: 'KY',
  LOUISIANA: 'LA',
  MAINE: 'ME',
  MARYLAND: 'MD',
  MASSACHUSETTS: 'MA',
  MICHIGAN: 'MI',
  MINNESOTA: 'MN',
  MISSISSIPPI: 'MS',
  MISSOURI: 'MO',
  MONTANA: 'MT',
  NEBRASKA: 'NE',
  NEVADA: 'NV',
  'NEW HAMPSHIRE': 'NH',
  'NEW JERSEY': 'NJ',
  'NEW MEXICO': 'NM',
  'NEW YORK': 'NY',
  'NORTH CAROLINA': 'NC',
  'NORTH DAKOTA': 'ND',
  OHIO: 'OH',
  OKLAHOMA: 'OK',
  OREGON: 'OR',
  PENNSYLVANIA: 'PA',
  'RHODE ISLAND': 'RI',
  'SOUTH CAROLINA': 'SC',
  'SOUTH DAKOTA': 'SD',
  TENNESSEE: 'TN',
  TEXAS: 'TX',
  UTAH: 'UT',
  VERMONT: 'VT',
  VIRGINIA: 'VA',
  WASHINGTON: 'WA',
  'WEST VIRGINIA': 'WV',
  WISCONSIN: 'WI',
  WYOMING: 'WY',
};

const VALID_US_CODES = new Set(Object.values(US_STATE_NAME_TO_CODE));

const COUNTRY_ALIASES: Record<string, string> = {
  US: 'US',
  USA: 'US',
  'UNITED STATES': 'US',
  'UNITED STATES OF AMERICA': 'US',
  CA: 'CA',
  CAN: 'CA',
  CANADA: 'CA',
  GB: 'GB',
  UK: 'GB',
  'UNITED KINGDOM': 'GB',
};

/**
 * Normalizes a US state name or 2-letter code into an uppercase 2-letter code.
 * Non-US or unrecognized values are returned trimmed and uppercased.
 */
export function normalizeStateCode(state?: string): string | undefined {
  if (state === undefined) return undefined;
  const trimmed = state.trim();
  if (!trimmed) return undefined;

  const upper = trimmed.toUpperCase().replace(/\s+/g, ' ');
  if (VALID_US_CODES.has(upper)) {
    return upper;
  }

  const mapped = US_STATE_NAME_TO_CODE[upper];
  if (mapped) {
    return mapped;
  }

  return upper;
}

/**
 * Normalizes a postal/ZIP code. For US 9-digit ZIP+4 values, extracts the 5-digit ZIP.
 */
export function normalizePostalCode(postalCode?: string): string | undefined {
  if (postalCode === undefined) return undefined;
  const trimmed = postalCode.trim();
  if (!trimmed) return undefined;

  const zipPlus4 = /^(\d{5})-\d{4}$/.exec(trimmed);
  if (zipPlus4 && zipPlus4[1]) {
    return zipPlus4[1];
  }

  return trimmed.toUpperCase();
}

/**
 * Normalizes and validates a shipping or origin address.
 */
export function normalizeAddress(address: TaxAddress): TaxAddress {
  if (!address || typeof address !== 'object') {
    throw new TaxError('INVALID_ADDRESS', 'Address must be an object.');
  }

  const rawCountry = typeof address.country === 'string' ? address.country.trim() : '';
  if (!rawCountry) {
    throw new TaxError('INVALID_ADDRESS', 'Address country is required.');
  }

  const countryUpper = rawCountry.toUpperCase();
  const country = COUNTRY_ALIASES[countryUpper] ?? countryUpper;

  if (country.length !== 2) {
    throw new TaxError(
      'INVALID_ADDRESS',
      `Invalid country "${address.country}". Expected a 2-letter ISO country code or recognized country name.`
    );
  }

  const state = normalizeStateCode(address.state);
  const postalCode = normalizePostalCode(address.postalCode);
  const city = address.city?.trim() || undefined;
  const line1 = address.line1?.trim() || undefined;

  if (country === 'US' && state && !VALID_US_CODES.has(state)) {
    throw new TaxError('INVALID_ADDRESS', `Unrecognized US state "${address.state}".`);
  }

  return {
    country,
    ...(state !== undefined ? { state } : {}),
    ...(city !== undefined ? { city } : {}),
    ...(postalCode !== undefined ? { postalCode } : {}),
    ...(line1 !== undefined ? { line1 } : {}),
  };
}
