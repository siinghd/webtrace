import { lookupIP, type GeoLocation } from './geoip';
import type { TraceStep } from '../src/types/trace';
import dns from 'dns';
import { promisify } from 'util';
import tls from 'tls';
import https from 'https';
import http from 'http';
import net from 'net';

const dnsResolve4 = promisify(dns.resolve4);
const dnsResolveNs = promisify(dns.resolveNs);
const dnsResolveCname = promisify(dns.resolveCname);

// Root DNS servers with real locations (Anycast - using primary locations)
const ROOT_SERVERS = [
  { name: 'a.root-servers.net', ip: '198.41.0.4', operator: 'Verisign', location: { lat: 38.9531, lng: -77.3472, city: 'Reston, VA', country: 'US' } },
  { name: 'b.root-servers.net', ip: '199.9.14.201', operator: 'USC-ISI', location: { lat: 33.9802, lng: -118.4518, city: 'Marina del Rey', country: 'US' } },
  { name: 'f.root-servers.net', ip: '192.5.5.241', operator: 'ISC', location: { lat: 37.3861, lng: -122.0839, city: 'Palo Alto', country: 'US' } },
  { name: 'j.root-servers.net', ip: '192.58.128.30', operator: 'Verisign', location: { lat: 38.9531, lng: -77.3472, city: 'Reston, VA', country: 'US' } },
];

// Derive operator name from nameserver hostname
function getOperatorFromNs(nsHostname: string): string {
  const ns = nsHostname.toLowerCase();

  // Known patterns
  if (ns.includes('gtld-servers.net')) return 'Verisign';
  if (ns.includes('verisign')) return 'Verisign';
  if (ns.includes('google')) return 'Google';
  if (ns.includes('cloudflare')) return 'Cloudflare';
  if (ns.includes('afilias')) return 'Afilias';
  if (ns.includes('ultradns')) return 'UltraDNS';
  if (ns.includes('neustar')) return 'Neustar';
  if (ns.includes('amazon') || ns.includes('awsdns')) return 'AWS';
  if (ns.includes('azure') || ns.includes('microsoft')) return 'Microsoft';
  if (ns.includes('denic')) return 'DENIC';
  if (ns.includes('afnic')) return 'AFNIC';
  if (ns.includes('jprs') || ns.includes('dns.jp')) return 'JPRS';
  if (ns.includes('cnnic')) return 'CNNIC';
  if (ns.includes('nominet') || ns.includes('nic.uk')) return 'Nominet';
  if (ns.includes('sidn') || ns.includes('nic.nl')) return 'SIDN';
  if (ns.includes('eurid')) return 'EURid';
  if (ns.includes('cira') || ns.includes('ca-servers')) return 'CIRA';
  if (ns.includes('aunic') || ns.includes('.au')) return 'auDA';
  if (ns.includes('registro.br') || ns.includes('nic.br')) return 'NIC.br';
  if (ns.includes('tcinet') || ns.includes('nic.ru')) return 'RIPN';

  // Extract from nic.XX pattern
  const nicMatch = ns.match(/nic\.([a-z]{2})/);
  if (nicMatch) return `NIC.${nicMatch[1].toUpperCase()}`;

  // Extract domain name as fallback
  const parts = ns.split('.');
  if (parts.length >= 2) {
    return parts[parts.length - 2].toUpperCase();
  }

  return 'Registry';
}

// Cache for TLD nameserver lookups
const tldNsCache: Map<string, { ns: string; location: GeoLocation | null }> = new Map();

// Dynamically resolve TLD nameserver and its location
async function getTldServer(tld: string): Promise<{ name: string; operator: string; location: GeoLocation | null }> {
  // Check cache first
  const cached = tldNsCache.get(tld);
  if (cached) {
    return {
      name: cached.ns,
      operator: getOperatorFromNs(cached.ns),
      location: cached.location
    };
  }

  try {
    // Query nameservers for the TLD itself
    const nsRecords = await dnsResolveNs(tld);
    if (nsRecords && nsRecords.length > 0) {
      const nsName = nsRecords[0];

      // Try to get the IP and location of the nameserver
      let location: GeoLocation | null = null;
      try {
        const nsIps = await dnsResolve4(nsName);
        if (nsIps && nsIps[0]) {
          location = lookupIP(nsIps[0]);
        }
      } catch {
        // Can't resolve NS IP, that's okay
      }

      // Cache the result
      tldNsCache.set(tld, { ns: nsName, location });

      return {
        name: nsName,
        operator: getOperatorFromNs(nsName),
        location
      };
    }
  } catch {
    // TLD NS lookup failed
  }

  // Fallback
  const fallbackNs = `ns1.nic.${tld}`;
  return {
    name: fallbackNs,
    operator: getOperatorFromNs(fallbackNs),
    location: null
  };
}

// Location lookup is now fully dynamic via GeoIP + ASN database

function normalizeUrl(input: string): { hostname: string; protocol: string; fullUrl: string } {
  let url = input.trim();
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    url = 'https://' + url;
  }
  try {
    const parsed = new URL(url);
    return { hostname: parsed.hostname, protocol: parsed.protocol, fullUrl: url };
  } catch {
    const hostname = url.replace(/^https?:\/\//, '').split('/')[0].split(':')[0];
    return { hostname, protocol: 'https:', fullUrl: `https://${hostname}` };
  }
}

function getTLD(hostname: string): string {
  const parts = hostname.split('.');
  return parts[parts.length - 1].toLowerCase();
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export async function* traceUrlStream(urlInput: string): AsyncGenerator<TraceStep> {
  let stepNum = 1;
  const { hostname, protocol, fullUrl } = normalizeUrl(urlInput);
  const isHttps = protocol === 'https:';
  const tld = getTLD(hostname);

  // ============================================
  // STEP 1: DNS Query Started
  // ============================================
  yield {
    step: stepNum++,
    type: 'dns',
    label: 'DNS Query Started',
    description: `Your browser asks: "What is the IP address of ${hostname}?"`,
    details: 'The DNS resolver begins the recursive lookup process...',
    duration: 1
  };
  await delay(300);

  // ============================================
  // STEP 2: Root DNS Server
  // ============================================
  const rootServer = ROOT_SERVERS[Math.floor(Math.random() * ROOT_SERVERS.length)];
  yield {
    step: stepNum++,
    type: 'dns',
    label: 'Root DNS Server',
    description: `Querying ${rootServer.name} (${rootServer.operator})`,
    details: `Root server says: "I don't know ${hostname}, but ask the .${tld} TLD server"`,
    result: `Referral to .${tld} TLD`,
    location: rootServer.location,
    duration: 15
  };
  await delay(400);

  // ============================================
  // STEP 3: TLD Server (dynamically resolved)
  // ============================================
  const baseDomain = hostname.split('.').slice(-2).join('.');
  const tldServer = await getTldServer(tld);

  yield {
    step: stepNum++,
    type: 'dns',
    label: `TLD Server (.${tld})`,
    description: `Querying ${tldServer.name} (${tldServer.operator})`,
    details: `TLD server says: "Ask the nameserver for ${baseDomain}"`,
    result: `Referral to ${baseDomain} NS`,
    location: tldServer.location || undefined,
    duration: 18
  };
  await delay(400);

  // ============================================
  // STEP 4: Authoritative Nameserver
  // ============================================
  let ip: string;
  let serverLocation: GeoLocation | null = null;
  let nameservers: string[] = [];

  try {
    // Get nameservers
    try {
      nameservers = await dnsResolveNs(baseDomain);
    } catch { /* ignore */ }

    const authNs = nameservers[0] || `ns1.${baseDomain}`;

    // Try to get location of authoritative NS
    let authNsLocation: GeoLocation | undefined;
    try {
      const nsIps = await dnsResolve4(authNs);
      if (nsIps[0]) {
        authNsLocation = lookupIP(nsIps[0]) || undefined;
      }
    } catch { /* ignore */ }

    // Resolve the actual hostname
    const start = performance.now();
    const addresses = await dnsResolve4(hostname);
    const duration = Math.round(performance.now() - start);
    ip = addresses[0];
    // Get location and organization from GeoIP + ASN database
    serverLocation = lookupIP(ip);

    yield {
      step: stepNum++,
      type: 'dns',
      label: 'Authoritative Nameserver',
      description: `Querying ${authNs}`,
      details: `This server has the definitive A record for ${hostname}`,
      result: ip,
      location: authNsLocation || serverLocation || undefined,
      duration
    };
    await delay(300);

    // ============================================
    // STEP 5: DNS Resolution Complete
    // ============================================
    yield {
      step: stepNum++,
      type: 'dns',
      label: 'IP Address Resolved',
      description: `${hostname} -> ${ip}`,
      details: serverLocation
        ? `${serverLocation.org ? `Hosted by ${serverLocation.org}. ` : ''}Located in ${serverLocation.city}, ${serverLocation.country}`
        : 'Server location found',
      result: ip,
      location: serverLocation || undefined,
      duration: 2
    };
    await delay(300);

  } catch (err) {
    yield {
      step: stepNum++,
      type: 'dns',
      label: 'DNS Resolution Failed',
      description: `Could not resolve ${hostname}`,
      details: `Error: ${err instanceof Error ? err.message : 'Unknown error'}`,
      result: 'FAILED',
      duration: 0
    };
    return;
  }

  // ============================================
  // STEP 6: TCP Connection
  // ============================================
  const port = isHttps ? 443 : 80;
  const tcpStart = performance.now();

  yield {
    step: stepNum++,
    type: 'tcp',
    label: 'TCP SYN Sent',
    description: `Initiating connection to ${ip}:${port}`,
    details: 'Sending SYN packet to establish connection...',
    location: serverLocation || undefined,
    duration: 0
  };
  await delay(200);

  // Measure actual TCP connection
  const tcpDuration = await new Promise<number>((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(5000);
    socket.connect(port, ip, () => {
      const duration = Math.round(performance.now() - tcpStart);
      socket.destroy();
      resolve(duration);
    });
    socket.on('error', () => {
      socket.destroy();
      resolve(Math.round(performance.now() - tcpStart));
    });
    socket.on('timeout', () => {
      socket.destroy();
      resolve(Math.round(performance.now() - tcpStart));
    });
  });

  yield {
    step: stepNum++,
    type: 'tcp',
    label: 'TCP Handshake Complete',
    description: 'SYN -> SYN-ACK -> ACK',
    details: 'Three-way handshake successful. Connection established.',
    result: 'Connected',
    location: serverLocation || undefined,
    duration: tcpDuration
  };
  await delay(300);

  // ============================================
  // STEP 7-8: TLS Handshake (HTTPS only)
  // ============================================
  if (isHttps) {
    yield {
      step: stepNum++,
      type: 'tls',
      label: 'TLS ClientHello',
      description: 'Initiating secure handshake',
      details: 'Sending supported cipher suites and TLS version...',
      duration: 0
    };
    await delay(200);

    const tlsResult = await new Promise<{
      duration: number;
      certificate?: { issuer: string; expires: string; subject: string };
      protocol?: string;
      cipher?: string;
    }>((resolve) => {
      const start = performance.now();
      const socket = tls.connect({
        host: ip,
        port: 443,
        servername: hostname,
        timeout: 10000,
        rejectUnauthorized: false
      }, () => {
        const duration = Math.round(performance.now() - start);
        const cert = socket.getPeerCertificate();
        const cipher = socket.getCipher();
        let certificate;
        if (cert && Object.keys(cert).length > 0) {
          certificate = {
            issuer: cert.issuer?.O || cert.issuer?.CN || 'Unknown',
            expires: cert.valid_to || 'Unknown',
            subject: cert.subject?.CN || hostname
          };
        }
        socket.destroy();
        resolve({ duration, certificate, protocol: socket.getProtocol() || undefined, cipher: cipher?.name });
      });
      socket.on('error', () => {
        socket.destroy();
        resolve({ duration: Math.round(performance.now() - start) });
      });
      socket.on('timeout', () => {
        socket.destroy();
        resolve({ duration: Math.round(performance.now() - start) });
      });
    });

    yield {
      step: stepNum++,
      type: 'tls',
      label: 'TLS Handshake Complete',
      description: tlsResult.protocol ? `${tlsResult.protocol} negotiated` : 'Secure connection established',
      details: tlsResult.cipher ? `Cipher: ${tlsResult.cipher}` : 'Encryption active',
      certificate: tlsResult.certificate,
      duration: tlsResult.duration
    };
    await delay(300);
  }

  // ============================================
  // STEP 9: HTTP Request
  // ============================================
  yield {
    step: stepNum++,
    type: 'http',
    label: 'HTTP Request Sent',
    description: `GET ${hostname}`,
    details: 'Sending request headers to server...',
    duration: 0
  };
  await delay(200);

  // Make actual HTTP request
  try {
    const httpResult = await new Promise<{
      duration: number;
      statusCode: number;
      headers: Record<string, string>;
      server?: string;
      contentType?: string;
      contentLength?: number;
    }>((resolve, reject) => {
      const start = performance.now();
      const lib = isHttps ? https : http;
      const req = lib.get(fullUrl, {
        timeout: 15000,
        headers: {
          'User-Agent': 'WebTrace/1.0 (Educational Network Tracer)',
          'Accept': 'text/html,application/xhtml+xml,*/*'
        }
      }, (res) => {
        const duration = Math.round(performance.now() - start);
        const headers: Record<string, string> = {};
        for (const [key, value] of Object.entries(res.headers)) {
          if (typeof value === 'string') headers[key] = value;
          else if (Array.isArray(value)) headers[key] = value.join(', ');
        }
        res.on('data', () => {});
        res.on('end', () => {
          resolve({
            duration,
            statusCode: res.statusCode || 0,
            headers,
            server: res.headers['server'] as string,
            contentType: res.headers['content-type'] as string,
            contentLength: parseInt(res.headers['content-length'] as string) || undefined
          });
        });
      });
      req.on('error', reject);
      req.on('timeout', () => { req.destroy(); reject(new Error('Timeout')); });
    });

    // ============================================
    // STEP 10: Response
    // ============================================
    const statusText = getStatusText(httpResult.statusCode);
    yield {
      step: stepNum++,
      type: 'response',
      label: `Response: ${httpResult.statusCode} ${statusText}`,
      description: httpResult.server ? `Server: ${httpResult.server}` : 'Response received',
      details: httpResult.contentType ? `Content-Type: ${httpResult.contentType}` : undefined,
      statusCode: httpResult.statusCode,
      headers: httpResult.headers,
      location: serverLocation || undefined,
      duration: httpResult.duration
    };

  } catch (err) {
    yield {
      step: stepNum++,
      type: 'http',
      label: 'Request Failed',
      description: `Error: ${err instanceof Error ? err.message : 'Unknown'}`,
      details: 'The server did not respond',
      duration: 0
    };
  }
}

function getStatusText(code: number): string {
  const texts: Record<number, string> = {
    200: 'OK', 201: 'Created', 301: 'Moved', 302: 'Found', 304: 'Not Modified',
    400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found',
    500: 'Server Error', 502: 'Bad Gateway', 503: 'Unavailable'
  };
  return texts[code] || '';
}
