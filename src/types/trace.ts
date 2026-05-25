export interface Location {
  lat: number;
  lng: number;
  city: string;
  country: string;
}

export interface TraceStep {
  step: number;
  type: 'dns' | 'tcp' | 'tls' | 'http' | 'response';
  label: string;
  description: string;
  details?: string;
  result?: string;
  location?: Location;
  duration: number;
  certificate?: {
    issuer: string;
    expires: string;
    subject: string;
  };
  statusCode?: number;
  headers?: Record<string, string>;
}

export interface ServerInfo {
  ip: string;
  location: Location;
  server?: string;
  poweredBy?: string;
}

export interface TraceResult {
  success: boolean;
  url: string;
  userLocation: Location;
  steps: TraceStep[];
  totalTime: number;
  serverInfo: ServerInfo;
  error?: string;
}

export interface TraceRequest {
  url: string;
}
