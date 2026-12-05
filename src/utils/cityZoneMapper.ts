import type { IndiaZone } from '@/src/types/instamart';

interface CityMapping {
  city: string;
  state: string;
  zone: IndiaZone;
}

const CITY_CANONICAL_ALIASES: Record<string, string> = {
  bangalore: 'Bangalore',
  bengaluru: 'Bangalore',
  blr: 'Bangalore',
  delhi: 'Delhi',
  'new delhi': 'Delhi',
  'delhi ncr': 'Delhi',
  gurgaon: 'Gurgaon',
  gurugram: 'Gurgaon',
  noida: 'Noida',
  'greater noida': 'Greater Noida',
  'central goa': 'Central Goa',
  goa: 'Central Goa',
  vizag: 'Vizag',
  visakhapatnam: 'Vizag',
  mysore: 'Mysore',
  mysuru: 'Mysore',
  mangalore: 'Mangaluru',
  mangaluru: 'Mangaluru',
  trivandrum: 'Thiruvananthapuram',
  thiruvananthapuram: 'Thiruvananthapuram',
  cochin: 'Kochi',
  kochi: 'Kochi',
  puducherry: 'Pondicherry',
  pondicherry: 'Pondicherry',
  prayagraj: 'Allahabad',
  allahabad: 'Allahabad',
  tiruchirappalli: 'Trichy',
  trichy: 'Trichy',
  tiruppur: 'Tirupur',
  tirupur: 'Tirupur',
  tuticorin: 'Thoothukudi',
  thoothukudi: 'Thoothukudi',
  hubballi: 'Hubli',
  hubli: 'Hubli',
  belagavi: 'Belgaum',
  belgaum: 'Belgaum',
  calicut: 'Kozhikode',
  kozhikode: 'Kozhikode',
  baroda: 'Vadodara',
  vadodara: 'Vadodara',
  calcutta: 'Kolkata',
  kolkata: 'Kolkata',
  bombay: 'Mumbai',
  mumbai: 'Mumbai',
};

function toTitleCase(input: string): string {
  return input
    .trim()
    .split(/\s+/)
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
    .join(' ');
}

/**
 * Normalizes city names across Swiggy Instamart Ads ("Noida 1", "Bangalore", "Central Goa"),
 * Overall Sales ("chennai", "noida", "rajahmundry"), and Inventory ("BANGALORE_2", "HYDERABAD").
 */
export function normalizeCityDisplayName(rawCity: string, fallback = 'All Cities'): string {
  const trimmed = rawCity.trim();
  if (!trimmed) return fallback;

  // Remove Instamart cluster/zone suffixes like "_2", " 1", "-2" (e.g. "BANGALORE_2", "Noida 1")
  const withoutSuffix = trimmed
    .replace(/[_-]+\d+$/g, '')
    .replace(/\s+\d+$/g, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!withoutSuffix) return fallback;
  const lower = withoutSuffix.toLowerCase();
  if (CITY_CANONICAL_ALIASES[lower]) {
    return CITY_CANONICAL_ALIASES[lower];
  }
  return toTitleCase(withoutSuffix);
}

const CITY_STATE_ZONE_EXACT: Record<string, { state: string; zone: IndiaZone }> = {
  // South
  hyderabad: { state: 'Telangana', zone: 'South' },
  secunderabad: { state: 'Telangana', zone: 'South' },
  warangal: { state: 'Telangana', zone: 'South' },
  karimnagar: { state: 'Telangana', zone: 'South' },
  nizamabad: { state: 'Telangana', zone: 'South' },
  khammam: { state: 'Telangana', zone: 'South' },
  bangalore: { state: 'Karnataka', zone: 'South' },
  mysore: { state: 'Karnataka', zone: 'South' },
  mangaluru: { state: 'Karnataka', zone: 'South' },
  hubli: { state: 'Karnataka', zone: 'South' },
  belgaum: { state: 'Karnataka', zone: 'South' },
  davanagere: { state: 'Karnataka', zone: 'South' },
  shivamogga: { state: 'Karnataka', zone: 'South' },
  tumakuru: { state: 'Karnataka', zone: 'South' },
  manipal: { state: 'Karnataka', zone: 'South' },
  mandya: { state: 'Karnataka', zone: 'South' },
  chennai: { state: 'Tamil Nadu', zone: 'South' },
  coimbatore: { state: 'Tamil Nadu', zone: 'South' },
  madurai: { state: 'Tamil Nadu', zone: 'South' },
  trichy: { state: 'Tamil Nadu', zone: 'South' },
  salem: { state: 'Tamil Nadu', zone: 'South' },
  erode: { state: 'Tamil Nadu', zone: 'South' },
  vellore: { state: 'Tamil Nadu', zone: 'South' },
  tirupur: { state: 'Tamil Nadu', zone: 'South' },
  tirunelveli: { state: 'Tamil Nadu', zone: 'South' },
  thoothukudi: { state: 'Tamil Nadu', zone: 'South' },
  thanjavur: { state: 'Tamil Nadu', zone: 'South' },
  dindigul: { state: 'Tamil Nadu', zone: 'South' },
  karur: { state: 'Tamil Nadu', zone: 'South' },
  hosur: { state: 'Tamil Nadu', zone: 'South' },
  cuddalore: { state: 'Tamil Nadu', zone: 'South' },
  kanchipuram: { state: 'Tamil Nadu', zone: 'South' },
  karaikkudi: { state: 'Tamil Nadu', zone: 'South' },
  thiruvallur: { state: 'Tamil Nadu', zone: 'South' },
  pondicherry: { state: 'Puducherry', zone: 'South' },
  kochi: { state: 'Kerala', zone: 'South' },
  thiruvananthapuram: { state: 'Kerala', zone: 'South' },
  kozhikode: { state: 'Kerala', zone: 'South' },
  thrissur: { state: 'Kerala', zone: 'South' },
  kollam: { state: 'Kerala', zone: 'South' },
  kottayam: { state: 'Kerala', zone: 'South' },
  alappuzha: { state: 'Kerala', zone: 'South' },
  palakkad: { state: 'Kerala', zone: 'South' },
  thiruvalla: { state: 'Kerala', zone: 'South' },
  vizag: { state: 'Andhra Pradesh', zone: 'South' },
  vijayawada: { state: 'Andhra Pradesh', zone: 'South' },
  guntur: { state: 'Andhra Pradesh', zone: 'South' },
  tirupati: { state: 'Andhra Pradesh', zone: 'South' },
  rajahmundry: { state: 'Andhra Pradesh', zone: 'South' },
  kakinada: { state: 'Andhra Pradesh', zone: 'South' },
  nellore: { state: 'Andhra Pradesh', zone: 'South' },
  kurnool: { state: 'Andhra Pradesh', zone: 'South' },
  anantapur: { state: 'Andhra Pradesh', zone: 'South' },
  eluru: { state: 'Andhra Pradesh', zone: 'South' },
  ongole: { state: 'Andhra Pradesh', zone: 'South' },
  bhimavaram: { state: 'Andhra Pradesh', zone: 'South' },
  vizianagaram: { state: 'Andhra Pradesh', zone: 'South' },

  // West
  mumbai: { state: 'Maharashtra', zone: 'West' },
  'navi mumbai': { state: 'Maharashtra', zone: 'West' },
  thane: { state: 'Maharashtra', zone: 'West' },
  pune: { state: 'Maharashtra', zone: 'West' },
  nashik: { state: 'Maharashtra', zone: 'West' },
  aurangabad: { state: 'Maharashtra', zone: 'West' },
  kolhapur: { state: 'Maharashtra', zone: 'West' },
  latur: { state: 'Maharashtra', zone: 'West' },
  nanded: { state: 'Maharashtra', zone: 'West' },
  ahmedabad: { state: 'Gujarat', zone: 'West' },
  surat: { state: 'Gujarat', zone: 'West' },
  vadodara: { state: 'Gujarat', zone: 'West' },
  rajkot: { state: 'Gujarat', zone: 'West' },
  anand: { state: 'Gujarat', zone: 'West' },
  vapi: { state: 'Gujarat', zone: 'West' },
  'central goa': { state: 'Goa', zone: 'West' },

  // North
  delhi: { state: 'Delhi', zone: 'North' },
  noida: { state: 'Uttar Pradesh', zone: 'North' },
  'greater noida': { state: 'Uttar Pradesh', zone: 'North' },
  ghaziabad: { state: 'Uttar Pradesh', zone: 'North' },
  gurgaon: { state: 'Haryana', zone: 'North' },
  faridabad: { state: 'Haryana', zone: 'North' },
  sonipat: { state: 'Haryana', zone: 'North' },
  panipat: { state: 'Haryana', zone: 'North' },
  karnal: { state: 'Haryana', zone: 'North' },
  rohtak: { state: 'Haryana', zone: 'North' },
  ambala: { state: 'Haryana', zone: 'North' },
  chandigarh: { state: 'Chandigarh', zone: 'North' },
  jaipur: { state: 'Rajasthan', zone: 'North' },
  jodhpur: { state: 'Rajasthan', zone: 'North' },
  udaipur: { state: 'Rajasthan', zone: 'North' },
  kota: { state: 'Rajasthan', zone: 'North' },
  ajmer: { state: 'Rajasthan', zone: 'North' },
  'sri ganganagar': { state: 'Rajasthan', zone: 'North' },
  lucknow: { state: 'Uttar Pradesh', zone: 'North' },
  kanpur: { state: 'Uttar Pradesh', zone: 'North' },
  agra: { state: 'Uttar Pradesh', zone: 'North' },
  varanasi: { state: 'Uttar Pradesh', zone: 'North' },
  meerut: { state: 'Uttar Pradesh', zone: 'North' },
  moradabad: { state: 'Uttar Pradesh', zone: 'North' },
  aligarh: { state: 'Uttar Pradesh', zone: 'North' },
  allahabad: { state: 'Uttar Pradesh', zone: 'North' },
  bareilly: { state: 'Uttar Pradesh', zone: 'North' },
  mathura: { state: 'Uttar Pradesh', zone: 'North' },
  saharanpur: { state: 'Uttar Pradesh', zone: 'North' },
  dehradun: { state: 'Uttarakhand', zone: 'North' },
  roorkee: { state: 'Uttarakhand', zone: 'North' },
  rudrapur: { state: 'Uttarakhand', zone: 'North' },
  ludhiana: { state: 'Punjab', zone: 'North' },
  amritsar: { state: 'Punjab', zone: 'North' },
  jalandhar: { state: 'Punjab', zone: 'North' },
  patiala: { state: 'Punjab', zone: 'North' },
  bathinda: { state: 'Punjab', zone: 'North' },

  // East
  kolkata: { state: 'West Bengal', zone: 'East' },
  siliguri: { state: 'West Bengal', zone: 'East' },
  patna: { state: 'Bihar', zone: 'East' },
  muzaffarpur: { state: 'Bihar', zone: 'East' },
  bhubaneswar: { state: 'Odisha', zone: 'East' },
  berhampur: { state: 'Odisha', zone: 'East' },
  guwahati: { state: 'Assam', zone: 'East' },
  dibrugarh: { state: 'Assam', zone: 'East' },
  ranchi: { state: 'Jharkhand', zone: 'East' },
  jamshedpur: { state: 'Jharkhand', zone: 'East' },

  // Central
  indore: { state: 'Madhya Pradesh', zone: 'Central' },
  bhopal: { state: 'Madhya Pradesh', zone: 'Central' },
  gwalior: { state: 'Madhya Pradesh', zone: 'Central' },
  jabalpur: { state: 'Madhya Pradesh', zone: 'Central' },
  ujjain: { state: 'Madhya Pradesh', zone: 'Central' },
  nagpur: { state: 'Maharashtra', zone: 'Central' },
  raipur: { state: 'Chhattisgarh', zone: 'Central' },
  bhilai: { state: 'Chhattisgarh', zone: 'Central' },
  bilaspur: { state: 'Chhattisgarh', zone: 'Central' },
};

const FACILITY_PREFIX_MAP: Array<{ prefix: string; mapping: CityMapping }> = [
  { prefix: 'HYD', mapping: { city: 'Hyderabad', state: 'Telangana', zone: 'South' } },
  { prefix: 'BLR', mapping: { city: 'Bangalore', state: 'Karnataka', zone: 'South' } },
  { prefix: 'MUM', mapping: { city: 'Mumbai', state: 'Maharashtra', zone: 'West' } },
  { prefix: 'NOI', mapping: { city: 'Noida', state: 'Uttar Pradesh', zone: 'North' } },
  { prefix: 'GGN', mapping: { city: 'Gurgaon', state: 'Haryana', zone: 'North' } },
  { prefix: 'DEL', mapping: { city: 'Delhi', state: 'Delhi', zone: 'North' } },
  { prefix: 'CHE', mapping: { city: 'Chennai', state: 'Tamil Nadu', zone: 'South' } },
  { prefix: 'CHN', mapping: { city: 'Chennai', state: 'Tamil Nadu', zone: 'South' } },
  { prefix: 'KOL', mapping: { city: 'Kolkata', state: 'West Bengal', zone: 'East' } },
  { prefix: 'KOC', mapping: { city: 'Kochi', state: 'Kerala', zone: 'South' } },
  { prefix: 'CBE', mapping: { city: 'Coimbatore', state: 'Tamil Nadu', zone: 'South' } },
  { prefix: 'PUN', mapping: { city: 'Pune', state: 'Maharashtra', zone: 'West' } },
  { prefix: 'AHM', mapping: { city: 'Ahmedabad', state: 'Gujarat', zone: 'West' } },
  { prefix: 'AMD', mapping: { city: 'Ahmedabad', state: 'Gujarat', zone: 'West' } },
  { prefix: 'GOA', mapping: { city: 'Central Goa', state: 'Goa', zone: 'West' } },
  { prefix: 'GAU', mapping: { city: 'Guwahati', state: 'Assam', zone: 'East' } },
  { prefix: 'JAI', mapping: { city: 'Jaipur', state: 'Rajasthan', zone: 'North' } },
  { prefix: 'LKO', mapping: { city: 'Lucknow', state: 'Uttar Pradesh', zone: 'North' } },
  { prefix: 'CHD', mapping: { city: 'Chandigarh', state: 'Chandigarh', zone: 'North' } },
  { prefix: 'VIZ', mapping: { city: 'Vizag', state: 'Andhra Pradesh', zone: 'South' } },
  { prefix: 'NAG', mapping: { city: 'Nagpur', state: 'Maharashtra', zone: 'Central' } },
  { prefix: 'IND', mapping: { city: 'Indore', state: 'Madhya Pradesh', zone: 'Central' } },
  { prefix: 'BHO', mapping: { city: 'Bhopal', state: 'Madhya Pradesh', zone: 'Central' } },
  { prefix: 'PAT', mapping: { city: 'Patna', state: 'Bihar', zone: 'East' } },
  { prefix: 'BBI', mapping: { city: 'Bhubaneswar', state: 'Odisha', zone: 'East' } },
];

export function resolveCityStateZone(rawCity: string, rawFacility: string): CityMapping {
  const normalizedCity = normalizeCityDisplayName(rawCity, '');
  if (normalizedCity) {
    const exact = CITY_STATE_ZONE_EXACT[normalizedCity.toLowerCase()];
    if (exact) {
      return { city: normalizedCity, state: exact.state, zone: exact.zone };
    }
    // Check substring match in case city contains extra hub text
    const lower = normalizedCity.toLowerCase();
    for (const [k, v] of Object.entries(CITY_STATE_ZONE_EXACT)) {
      if (lower.includes(k)) {
        return { city: normalizedCity, state: v.state, zone: v.zone };
      }
    }
    return { city: normalizedCity, state: 'Other', zone: 'Other' };
  }

  const upperFacility = rawFacility.toUpperCase();
  for (const entry of FACILITY_PREFIX_MAP) {
    if (upperFacility.includes(entry.prefix)) {
      return entry.mapping;
    }
  }

  return {
    city: normalizeCityDisplayName(rawFacility, 'Unknown'),
    state: 'Other',
    zone: 'Other',
  };
}
