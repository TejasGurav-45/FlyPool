export interface AirportInfo {
  code: string;
  name: string;
  shortName: string;
  city: string;
  terminals: string[];
  pickupZoneDefault: string;
  lat: number;
  lng: number;
}

export interface CorridorPreset {
  id: string;
  airportCode: string;
  area: string;
  label: string;
  address: string;
  lat: number;
  lng: number;
  typicalKm: number;
  typicalMins: number;
}

export const INDIAN_AIRPORTS: AirportInfo[] = [
  {
    code: 'BOM',
    name: 'Chhatrapati Shivaji Maharaj International Airport',
    shortName: 'Mumbai Airport (BOM)',
    city: 'Mumbai',
    terminals: ['T2', 'T1'],
    pickupZoneDefault: 'CSMIA Terminal 2 · Level P4 Pickup Bay 12',
    lat: 19.0896,
    lng: 72.8656,
  },
  {
    code: 'DEL',
    name: 'Indira Gandhi International Airport',
    shortName: 'Delhi Airport (DEL)',
    city: 'New Delhi',
    terminals: ['T3', 'T2', 'T1'],
    pickupZoneDefault: 'IGI Terminal 3 · Arrivals Lane 4 Pillar 18',
    lat: 28.5562,
    lng: 77.1,
  },
  {
    code: 'BLR',
    name: 'Kempegowda International Airport',
    shortName: 'Bengaluru Airport (BLR)',
    city: 'Bengaluru',
    terminals: ['T2', 'T1'],
    pickupZoneDefault: 'KIA Terminal 2 · Rideshare Zone B',
    lat: 13.1986,
    lng: 77.7066,
  },
  {
    code: 'HYD',
    name: 'Rajiv Gandhi International Airport',
    shortName: 'Hyderabad Airport (HYD)',
    city: 'Hyderabad',
    terminals: ['Main Terminal'],
    pickupZoneDefault: 'RGIA Arrivals · Car Park Lane C',
    lat: 17.2403,
    lng: 78.4294,
  },
];

export const MUMBAI_CORRIDOR_PRESETS: CorridorPreset[] = [
  {
    id: 'thane',
    airportCode: 'BOM',
    area: 'Thane',
    label: 'Thane West (Viviana / Ghodbunder)',
    address: 'Viviana Mall, Eastern Express Hwy, Thane West, Maharashtra',
    lat: 19.2089,
    lng: 72.9718,
    typicalKm: 24.5,
    typicalMins: 48,
  },
  {
    id: 'mulund',
    airportCode: 'BOM',
    area: 'Mulund',
    label: 'Mulund West (LBS Marg / Check Naka)',
    address: 'R Mall, LBS Marg, Mulund West, Mumbai, Maharashtra',
    lat: 19.1726,
    lng: 72.9425,
    typicalKm: 19.2,
    typicalMins: 38,
  },
  {
    id: 'powai',
    airportCode: 'BOM',
    area: 'Powai',
    label: 'Powai (Hiranandani Gardens)',
    address: 'Hiranandani Gardens, Powai, Mumbai, Maharashtra',
    lat: 19.1197,
    lng: 72.9051,
    typicalKm: 9.8,
    typicalMins: 24,
  },
  {
    id: 'navi-mumbai',
    airportCode: 'BOM',
    area: 'Navi Mumbai',
    label: 'Navi Mumbai (Vashi / Nerul)',
    address: 'Inorbit Mall, Sector 30A, Vashi, Navi Mumbai, Maharashtra',
    lat: 19.0658,
    lng: 73.001,
    typicalKm: 25.4,
    typicalMins: 52,
  },
  {
    id: 'bandra',
    airportCode: 'BOM',
    area: 'Bandra',
    label: 'Bandra West (Pali Hill / BKC)',
    address: 'Pali Hill, Bandra West, Mumbai, Maharashtra',
    lat: 19.0607,
    lng: 72.8266,
    typicalKm: 10.6,
    typicalMins: 26,
  },
  {
    id: 'andheri',
    airportCode: 'BOM',
    area: 'Andheri',
    label: 'Andheri West (Lokhandwala / Veera Desai)',
    address: 'Lokhandwala Complex, Andheri West, Mumbai, Maharashtra',
    lat: 19.1411,
    lng: 72.8263,
    typicalKm: 8.4,
    typicalMins: 22,
  },
];

export function getAirportByCode(code: string): AirportInfo {
  return (
    INDIAN_AIRPORTS.find((a) => a.code.toUpperCase() === code.toUpperCase()) ||
    INDIAN_AIRPORTS[0]
  );
}
