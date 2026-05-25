import { Reader } from '@maxmind/geoip2-node';
import path from 'path';

let cityReader: Reader | null = null;
let asnReader: Reader | null = null;

export async function initGeoIP() {
  const cityDbPath = path.join(import.meta.dir, 'GeoLite2-City.mmdb');
  const asnDbPath = path.join(import.meta.dir, 'GeoLite2-ASN.mmdb');

  cityReader = await Reader.open(cityDbPath);
  console.log('[GeoIP] City database loaded');

  try {
    asnReader = await Reader.open(asnDbPath);
    console.log('[GeoIP] ASN database loaded');
  } catch (err) {
    console.log('[GeoIP] ASN database not available');
  }
}

export interface GeoLocation {
  lat: number;
  lng: number;
  city: string;
  country: string;
  org?: string;
  asn?: number;
}

// Check if string is a valid IPv4 or IPv6 address
function isValidIP(str: string): boolean {
  // IPv4 pattern
  const ipv4Pattern = /^(\d{1,3}\.){3}\d{1,3}$/;
  // IPv6 pattern (simplified)
  const ipv6Pattern = /^([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}$|^::$|^([0-9a-fA-F]{1,4}:)*:([0-9a-fA-F]{1,4}:)*[0-9a-fA-F]{1,4}$/;

  if (ipv4Pattern.test(str)) {
    // Validate each octet is 0-255
    const parts = str.split('.');
    return parts.every(part => {
      const num = parseInt(part, 10);
      return num >= 0 && num <= 255;
    });
  }

  return ipv6Pattern.test(str);
}

export function lookupIP(ip: string): GeoLocation | null {
  if (!cityReader) {
    console.error('[GeoIP] Reader not initialized');
    return null;
  }

  // Skip if not a valid IP address (could be a hostname)
  if (!isValidIP(ip)) {
    return null;
  }

  // Skip private/local IPs
  if (ip === '127.0.0.1' || ip === 'localhost' || ip.startsWith('192.168.') ||
      ip.startsWith('10.') || ip.startsWith('172.')) {
    return null;
  }

  try {
    const cityResponse = cityReader.city(ip);

    // Get ASN/org info if available
    let org: string | undefined;
    let asn: number | undefined;
    if (asnReader) {
      try {
        const asnResponse = asnReader.asn(ip);
        org = asnResponse.autonomousSystemOrganization;
        asn = asnResponse.autonomousSystemNumber;
      } catch {
        // ASN lookup failed, that's okay
      }
    }

    return {
      lat: cityResponse.location?.latitude ?? 0,
      lng: cityResponse.location?.longitude ?? 0,
      city: cityResponse.city?.names?.en ?? 'Unknown',
      country: cityResponse.country?.isoCode ?? 'Unknown',
      org,
      asn
    };
  } catch {
    return null;
  }
}

export function getUserLocation(req: Request): GeoLocation {
  // Try Cloudflare headers first
  const cfLat = req.headers.get('cf-iplatitude');
  const cfLng = req.headers.get('cf-iplongitude');
  const cfCity = req.headers.get('cf-ipcity');
  const cfCountry = req.headers.get('cf-ipcountry');

  if (cfLat && cfLng) {
    return {
      lat: parseFloat(cfLat),
      lng: parseFloat(cfLng),
      city: cfCity ?? 'Unknown',
      country: cfCountry ?? 'Unknown'
    };
  }

  // Try X-Forwarded-For
  const forwarded = req.headers.get('x-forwarded-for');
  const realIp = req.headers.get('x-real-ip');
  const ip = forwarded?.split(',')[0]?.trim() || realIp || '127.0.0.1';

  const location = lookupIP(ip);
  if (location) {
    return location;
  }

  // Default fallback (roughly center of world)
  return {
    lat: 40.7128,
    lng: -74.0060,
    city: 'New York',
    country: 'US'
  };
}
