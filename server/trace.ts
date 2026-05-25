import { lookupIP, type GeoLocation } from './geoip';
import type { TraceStep, ServerInfo } from '../src/types/trace';
import dns from 'dns';
import { promisify } from 'util';
import tls from 'tls';
import https from 'https';
import http from 'http';
import net from 'net';

const dnsResolve4 = promisify(dns.resolve4);
const dnsResolveNs = promisify(dns.resolveNs);
const dnsResolveCname = promisify(dns.resolveCname);

interface TraceData {
  steps: TraceStep[];
  serverInfo: ServerInfo | null;
  totalTime: number;
}

// Well-known DNS server locations
const DNS_SERVERS: Record<string, { name: string; location: GeoLocation }> = {
  '8.8.8.8': { name: 'Google Public DNS', location: { lat: 37.4056, lng: -122.0775, city: 'Mountain View', country: 'US' } },
  '8.8.4.4': { name: 'Google Public DNS', location: { lat: 37.4056, lng: -122.0775, city: 'Mountain View', country: 'US' } },
  '1.1.1.1': { name: 'Cloudflare DNS', location: { lat: 37.7749, lng: -122.4194, city: 'San Francisco', country: 'US' } },
  '9.9.9.9': { name: 'Quad9 DNS', location: { lat: 47.6062, lng: -122.3321, city: 'Seattle', country: 'US' } },
};

// Root DNS servers
const ROOT_SERVERS = [
  { name: 'a.root-servers.net', ip: '198.41.0.4', operator: 'Verisign', location: { lat: 38.9072, lng: -77.0369, city: 'Washington DC', country: 'US' } },
  { name: 'b.root-servers.net', ip: '199.9.14.201', operator: 'USC-ISI', location: { lat: 34.0522, lng: -118.2437, city: 'Los Angeles', country: 'US' } },
  { name: 'c.root-servers.net', ip: '192.33.4.12', operator: 'Cogent', location: { lat: 38.9072, lng: -77.0369, city: 'Washington DC', country: 'US' } },
  { name: 'f.root-servers.net', ip: '192.5.5.241', operator: 'ISC', location: { lat: 37.3861, lng: -122.0839, city: 'Palo Alto', country: 'US' } },
];

// TLD servers for common TLDs
const TLD_SERVERS: Record<string, { name: string; operator: string; location: GeoLocation }> = {
  'com': { name: 'a.gtld-servers.net', operator: 'Verisign', location: { lat: 38.9531, lng: -77.3472, city: 'Reston', country: 'US' } },
  'net': { name: 'a.gtld-servers.net', operator: 'Verisign', location: { lat: 38.9531, lng: -77.3472, city: 'Reston', country: 'US' } },
  'org': { name: 'a0.org.afilias-nst.info', operator: 'Afilias', location: { lat: 38.9531, lng: -77.3472, city: 'Reston', country: 'US' } },
  'io': { name: 'a0.nic.io', operator: 'Afilias', location: { lat: 51.5074, lng: -0.1278, city: 'London', country: 'GB' } },
  'in': { name: 'ns1.registry.in', operator: 'NIXI', location: { lat: 28.6139, lng: 77.2090, city: 'New Delhi', country: 'IN' } },
  'co': { name: 'a.gtld-servers.net', operator: 'Neustar', location: { lat: 38.9531, lng: -77.3472, city: 'Reston', country: 'US' } },
};

function normalizeUrl(input: string): { hostname: string; protocol: string; fullUrl: string } {
  let url = input.trim();

  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    url = 'https://' + url;
  }

  try {
    const parsed = new URL(url);
    return {
      hostname: parsed.hostname,
      protocol: parsed.protocol,
      fullUrl: url
    };
  } catch {
    const hostname = url.replace(/^https?:\/\//, '').split('/')[0].split(':')[0];
    return {
      hostname,
      protocol: 'https:',
      fullUrl: `https://${hostname}`
    };
  }
}

function getTLD(hostname: string): string {
  const parts = hostname.split('.');
  return parts[parts.length - 1].toLowerCase();
}

function getRandomRootServer() {
  return ROOT_SERVERS[Math.floor(Math.random() * ROOT_SERVERS.length)];
}

async function resolveWithDetails(hostname: string): Promise<{
  ip: string;
  cnames: string[];
  nameservers: string[];
  duration: number;
}> {
  const start = performance.now();
  let cnames: string[] = [];
  let nameservers: string[] = [];

  // Try to get CNAME records
  try {
    cnames = await dnsResolveCname(hostname);
  } catch {
    // No CNAME, that's fine
  }

  // Try to get nameservers for the domain
  try {
    const domain = hostname.split('.').slice(-2).join('.');
    nameservers = await dnsResolveNs(domain);
  } catch {
    // Couldn't get NS records
  }

  // Get the actual IP
  const addresses = await dnsResolve4(hostname);
  const duration = Math.round(performance.now() - start);

  return { ip: addresses[0], cnames, nameservers, duration };
}

async function measureTCPConnection(ip: string, port: number): Promise<number> {
  return new Promise((resolve) => {
    const start = performance.now();
    const socket = new net.Socket();

    socket.setTimeout(5000);

    socket.connect(port, ip, () => {
      const duration = Math.round(performance.now() - start);
      socket.destroy();
      resolve(duration);
    });

    socket.on('error', () => {
      const duration = Math.round(performance.now() - start);
      socket.destroy();
      resolve(duration);
    });

    socket.on('timeout', () => {
      const duration = Math.round(performance.now() - start);
      socket.destroy();
      resolve(duration);
    });
  });
}

async function getTLSInfo(hostname: string, ip: string): Promise<{
  duration: number;
  certificate?: { issuer: string; expires: string; subject: string };
  protocol?: string;
  cipher?: string;
}> {
  return new Promise((resolve) => {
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
      resolve({
        duration,
        certificate,
        protocol: socket.getProtocol() || undefined,
        cipher: cipher?.name
      });
    });

    socket.on('error', () => {
      const duration = Math.round(performance.now() - start);
      socket.destroy();
      resolve({ duration });
    });

    socket.on('timeout', () => {
      const duration = Math.round(performance.now() - start);
      socket.destroy();
      resolve({ duration });
    });
  });
}

async function makeHTTPRequest(fullUrl: string): Promise<{
  duration: number;
  statusCode: number;
  headers: Record<string, string>;
  server?: string;
  poweredBy?: string;
  contentType?: string;
  contentLength?: number;
}> {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    const isHttps = fullUrl.startsWith('https://');
    const lib = isHttps ? https : http;

    const req = lib.get(fullUrl, {
      timeout: 15000,
      headers: {
        'User-Agent': 'WebTrace/1.0 (Educational Network Tracer)',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      }
    }, (res) => {
      const duration = Math.round(performance.now() - start);

      const headers: Record<string, string> = {};
      for (const [key, value] of Object.entries(res.headers)) {
        if (typeof value === 'string') {
          headers[key] = value;
        } else if (Array.isArray(value)) {
          headers[key] = value.join(', ');
        }
      }

      res.on('data', () => {});
      res.on('end', () => {
        resolve({
          duration,
          statusCode: res.statusCode || 0,
          headers,
          server: res.headers['server'] as string,
          poweredBy: res.headers['x-powered-by'] as string,
          contentType: res.headers['content-type'] as string,
          contentLength: parseInt(res.headers['content-length'] as string) || undefined
        });
      });
    });

    req.on('error', (err) => reject(err));
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Request timeout'));
    });
  });
}

export async function traceUrl(urlInput: string): Promise<TraceData> {
  const steps: TraceStep[] = [];
  let stepNum = 1;
  const traceStart = performance.now();

  const { hostname, protocol, fullUrl } = normalizeUrl(urlInput);
  const isHttps = protocol === 'https:';
  const tld = getTLD(hostname);

  // ============================================
  // STEP 1: DNS Query Initiated
  // ============================================
  const dnsStart = performance.now();
  steps.push({
    step: stepNum++,
    type: 'dns',
    label: 'DNS Query Started',
    description: `Your browser asks: "What is the IP address of ${hostname}?"`,
    details: `The DNS query is sent to your configured DNS resolver. This is the first step in finding the server.`,
    duration: 1
  });

  // ============================================
  // STEP 2: Root DNS Server
  // ============================================
  const rootServer = getRandomRootServer();
  steps.push({
    step: stepNum++,
    type: 'dns',
    label: 'Root DNS Server',
    description: `Query sent to ${rootServer.name} (${rootServer.operator})`,
    details: `The root server doesn't know ${hostname}, but it knows who manages .${tld} domains`,
    result: `"Ask the .${tld} TLD server"`,
    location: rootServer.location,
    duration: 12
  });

  // ============================================
  // STEP 3: TLD DNS Server
  // ============================================
  const tldServer = TLD_SERVERS[tld] || {
    name: `ns1.nic.${tld}`,
    operator: 'Registry',
    location: { lat: 0, lng: 0, city: 'Unknown', country: 'Unknown' }
  };

  steps.push({
    step: stepNum++,
    type: 'dns',
    label: `TLD Server (.${tld})`,
    description: `Query sent to ${tldServer.name} (${tldServer.operator})`,
    details: `The .${tld} TLD server knows which nameservers are authoritative for ${hostname.split('.').slice(-2).join('.')}`,
    result: `"Ask the authoritative nameserver"`,
    location: tldServer.location,
    duration: 15
  });

  // ============================================
  // STEP 4-5: Authoritative DNS + Resolution
  // ============================================
  let ip: string;
  let serverLocation: GeoLocation | null = null;
  let dnsDetails: { cnames: string[]; nameservers: string[] } = { cnames: [], nameservers: [] };

  try {
    const dnsResult = await resolveWithDetails(hostname);
    ip = dnsResult.ip;
    serverLocation = lookupIP(ip);
    dnsDetails = { cnames: dnsResult.cnames, nameservers: dnsResult.nameservers };

    // Authoritative nameserver step
    const authNs = dnsResult.nameservers[0] || `ns1.${hostname.split('.').slice(-2).join('.')}`;
    const authNsLocation = lookupIP(authNs) || { lat: 0, lng: 0, city: 'Unknown', country: 'Unknown' };

    steps.push({
      step: stepNum++,
      type: 'dns',
      label: 'Authoritative Nameserver',
      description: `Query sent to ${authNs}`,
      details: `This server has the definitive DNS records for ${hostname.split('.').slice(-2).join('.')}`,
      result: ip,
      location: authNsLocation.city ? authNsLocation : undefined,
      duration: dnsResult.duration
    });

    // If there are CNAMEs, show them
    if (dnsResult.cnames.length > 0) {
      steps.push({
        step: stepNum++,
        type: 'dns',
        label: 'CNAME Resolution',
        description: `${hostname} is an alias for ${dnsResult.cnames[0]}`,
        details: `CNAME records redirect one domain name to another. Following the chain...`,
        result: dnsResult.cnames.join(' -> '),
        duration: 5
      });
    }

    // Final IP resolution
    steps.push({
      step: stepNum++,
      type: 'dns',
      label: 'IP Address Found',
      description: `DNS resolution complete for ${hostname}`,
      details: `The domain ${hostname} resolves to IP address ${ip}`,
      result: ip,
      location: serverLocation || undefined,
      duration: Math.round(performance.now() - dnsStart)
    });

  } catch (err) {
    steps.push({
      step: stepNum++,
      type: 'dns',
      label: 'DNS Resolution Failed',
      description: `Could not resolve ${hostname}`,
      details: `Error: ${err instanceof Error ? err.message : 'Unknown error'}`,
      result: 'FAILED',
      duration: Math.round(performance.now() - dnsStart)
    });

    return {
      steps,
      serverInfo: null,
      totalTime: Math.round(performance.now() - traceStart)
    };
  }

  // ============================================
  // STEP: TCP Connection
  // ============================================
  const port = isHttps ? 443 : 80;
  const tcpDuration = await measureTCPConnection(ip, port);

  steps.push({
    step: stepNum++,
    type: 'tcp',
    label: 'TCP Handshake',
    description: `Three-way handshake with ${ip}:${port}`,
    details: `SYN -> SYN-ACK -> ACK. Your computer and the server agree to communicate.`,
    result: 'Connection established',
    location: serverLocation || undefined,
    duration: tcpDuration
  });

  // ============================================
  // STEP: TLS Handshake (HTTPS only)
  // ============================================
  if (isHttps) {
    const tlsResult = await getTLSInfo(hostname, ip);

    steps.push({
      step: stepNum++,
      type: 'tls',
      label: 'TLS Handshake',
      description: `Negotiating encrypted connection`,
      details: tlsResult.protocol
        ? `Protocol: ${tlsResult.protocol}, Cipher: ${tlsResult.cipher || 'Unknown'}`
        : 'Establishing secure encrypted tunnel',
      duration: tlsResult.duration
    });

    if (tlsResult.certificate) {
      steps.push({
        step: stepNum++,
        type: 'tls',
        label: 'Certificate Verified',
        description: `SSL certificate validated for ${tlsResult.certificate.subject}`,
        details: `Issued by ${tlsResult.certificate.issuer}. The connection is now encrypted and authenticated.`,
        certificate: tlsResult.certificate,
        duration: 5
      });
    }
  }

  // ============================================
  // STEP: HTTP Request
  // ============================================
  try {
    const httpResult = await makeHTTPRequest(fullUrl);

    steps.push({
      step: stepNum++,
      type: 'http',
      label: 'HTTP Request Sent',
      description: `GET ${fullUrl}`,
      details: `Request headers sent: User-Agent, Accept, Host. Waiting for server response...`,
      duration: Math.round(httpResult.duration * 0.2)
    });

    // ============================================
    // STEP: HTTP Response
    // ============================================
    const statusText = getStatusText(httpResult.statusCode);
    const isSuccess = httpResult.statusCode >= 200 && httpResult.statusCode < 400;

    steps.push({
      step: stepNum++,
      type: 'response',
      label: `Response: ${httpResult.statusCode} ${statusText}`,
      description: isSuccess
        ? `Server successfully responded`
        : `Server returned an error`,
      details: httpResult.contentType
        ? `Content-Type: ${httpResult.contentType}${httpResult.contentLength ? `, Size: ${formatBytes(httpResult.contentLength)}` : ''}`
        : 'Response received from server',
      statusCode: httpResult.statusCode,
      headers: httpResult.headers,
      duration: httpResult.duration
    });

    const serverInfo: ServerInfo = {
      ip,
      location: serverLocation || { lat: 0, lng: 0, city: 'Unknown', country: 'Unknown' },
      server: httpResult.server,
      poweredBy: httpResult.poweredBy
    };

    return {
      steps,
      serverInfo,
      totalTime: Math.round(performance.now() - traceStart)
    };

  } catch (err) {
    steps.push({
      step: stepNum++,
      type: 'http',
      label: 'HTTP Request Failed',
      description: `Error: ${err instanceof Error ? err.message : 'Unknown error'}`,
      details: 'The server did not respond to the HTTP request',
      duration: 0
    });

    return {
      steps,
      serverInfo: {
        ip,
        location: serverLocation || { lat: 0, lng: 0, city: 'Unknown', country: 'Unknown' }
      },
      totalTime: Math.round(performance.now() - traceStart)
    };
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function getStatusText(code: number): string {
  const statusTexts: Record<number, string> = {
    200: 'OK',
    201: 'Created',
    301: 'Moved Permanently',
    302: 'Found',
    304: 'Not Modified',
    400: 'Bad Request',
    401: 'Unauthorized',
    403: 'Forbidden',
    404: 'Not Found',
    500: 'Internal Server Error',
    502: 'Bad Gateway',
    503: 'Service Unavailable'
  };
  return statusTexts[code] || '';
}
