import { useEffect, useState } from 'react';
import {
  Search, Link, Lock, Send, CheckCircle, Globe, Server,
  MapPin, Clock, Zap, Loader2, Shield
} from 'lucide-react';
import type { TraceStep, TraceResult } from '../types/trace';
import { playSoundForStep } from '../utils/sounds';

interface TracePanelProps {
  result: TraceResult | null;
  isTracing: boolean;
}

const stepIcons: Record<string, React.ReactNode> = {
  dns: <Search className="w-5 h-5" />,
  tcp: <Link className="w-5 h-5" />,
  tls: <Lock className="w-5 h-5" />,
  http: <Send className="w-5 h-5" />,
  response: <CheckCircle className="w-5 h-5" />
};

function StepCard({ step, index }: { step: TraceStep; index: number }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setVisible(true);
      playSoundForStep(step.type);
    }, index * 300);
    return () => clearTimeout(timer);
  }, [index, step.type]);

  if (!visible) return null;

  const isSuccess = step.type === 'response' && step.statusCode && step.statusCode >= 200 && step.statusCode < 400;
  const isRedirect = step.type === 'response' && step.statusCode && step.statusCode >= 300 && step.statusCode < 400;

  return (
    <div
      className="step-reveal bg-zinc-900 border-l-4 border-yellow-500 p-4"
      style={{ animationDelay: `${index * 100}ms` }}
    >
      {/* Step header */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-3">
          <div className="text-yellow-500">
            {stepIcons[step.type]}
          </div>
          <div>
            <span className="text-yellow-500 text-xs font-mono">STEP {step.step}</span>
            <h4 className="text-white font-semibold">{step.label}</h4>
          </div>
        </div>
        <div className="flex items-center gap-1 text-gray-400 text-xs font-mono">
          <Clock className="w-3 h-3" />
          <span>{step.duration}ms</span>
        </div>
      </div>

      {/* Description */}
      <p className="text-gray-400 text-sm mb-1 ml-8">{step.description}</p>

      {/* Details - educational explanation */}
      {step.details && (
        <p className="text-gray-500 text-xs mb-2 ml-8 italic">{step.details}</p>
      )}

      {/* Result */}
      {step.result && (
        <div className="flex items-center gap-2 ml-8 mt-2">
          <Zap className="w-4 h-4 text-yellow-500" />
          <span className="text-yellow-500 font-semibold text-sm">FOUND</span>
          <code className="text-white bg-black px-2 py-1 text-sm font-mono">
            {step.result}
          </code>
        </div>
      )}

      {/* Location */}
      {step.location && (
        <div className="flex items-center gap-2 ml-8 mt-2 text-gray-400 text-sm">
          <MapPin className="w-4 h-4" />
          <span>{step.location.city}, {step.location.country}</span>
        </div>
      )}

      {/* Certificate */}
      {step.certificate && (
        <div className="ml-8 mt-3 bg-black p-3 text-sm font-mono">
          <div className="flex items-center gap-2 text-yellow-500 mb-2">
            <Shield className="w-4 h-4" />
            <span className="font-semibold">SSL Certificate</span>
          </div>
          <div className="space-y-1 text-gray-300">
            <div>Issuer: <span className="text-white">{step.certificate.issuer}</span></div>
            <div>Subject: <span className="text-white">{step.certificate.subject}</span></div>
            <div className="text-gray-500">Expires: {step.certificate.expires}</div>
          </div>
        </div>
      )}

      {/* Status code */}
      {step.statusCode && (
        <div className="flex items-center gap-2 ml-8 mt-2">
          <span
            className={`font-mono px-2 py-1 text-sm font-semibold ${
              isSuccess ? 'bg-green-500/20 text-green-400' :
              isRedirect ? 'bg-yellow-500/20 text-yellow-400' :
              'bg-red-500/20 text-red-400'
            }`}
          >
            {step.statusCode}
          </span>
        </div>
      )}
    </div>
  );
}

function ServerInfoCard({ result }: { result: TraceResult }) {
  if (!result.serverInfo) return null;

  return (
    <div className="bg-zinc-900 border-2 border-yellow-500 p-4 mt-4">
      {/* Header */}
      <div className="flex items-center gap-2 mb-4">
        <Server className="w-5 h-5 text-yellow-500" />
        <span className="text-yellow-500 font-bold tracking-wider">SERVER INFO</span>
      </div>

      {/* Info grid */}
      <div className="grid grid-cols-2 gap-4 text-sm">
        <div>
          <span className="text-gray-500">IP Address</span>
          <div className="font-mono text-white">{result.serverInfo.ip}</div>
        </div>
        <div>
          <span className="text-gray-500">Location</span>
          <div className="flex items-center gap-1 text-white">
            <MapPin className="w-3 h-3" />
            {result.serverInfo.location.city}, {result.serverInfo.location.country}
          </div>
        </div>
        {result.serverInfo.server && (
          <div>
            <span className="text-gray-500">Server</span>
            <div className="font-mono text-white">{result.serverInfo.server}</div>
          </div>
        )}
        {result.serverInfo.poweredBy && (
          <div>
            <span className="text-gray-500">Powered By</span>
            <div className="font-mono text-white">{result.serverInfo.poweredBy}</div>
          </div>
        )}
      </div>

      {/* Total time */}
      <div className="mt-4 pt-4 border-t border-yellow-500/30 flex justify-between items-center">
        <span className="text-gray-500 text-sm">Total Time</span>
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-yellow-500" />
          <span className="text-yellow-500 text-xl font-bold font-mono">{result.totalTime}ms</span>
        </div>
      </div>
    </div>
  );
}

export function TracePanel({ result, isTracing }: TracePanelProps) {
  if (!result && !isTracing) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center p-8">
        <Globe className="w-16 h-16 text-yellow-500/30 mb-4" />
        <h3 className="text-yellow-500 text-lg font-bold mb-2">
          READY TO TRACE
        </h3>
        <p className="text-gray-500 text-sm max-w-xs mb-6">
          Enter a URL to visualize the journey of your web request across the globe
        </p>
        <div className="space-y-3 text-sm text-gray-500">
          <div className="flex items-center gap-3">
            <Search className="w-4 h-4 text-yellow-500/50" />
            <span>DNS Resolution</span>
          </div>
          <div className="flex items-center gap-3">
            <Link className="w-4 h-4 text-yellow-500/50" />
            <span>TCP Connection</span>
          </div>
          <div className="flex items-center gap-3">
            <Lock className="w-4 h-4 text-yellow-500/50" />
            <span>TLS Handshake</span>
          </div>
          <div className="flex items-center gap-3">
            <Send className="w-4 h-4 text-yellow-500/50" />
            <span>HTTP Request</span>
          </div>
        </div>
      </div>
    );
  }

  if (isTracing && !result) {
    return (
      <div className="h-full flex flex-col items-center justify-center">
        <Loader2 className="w-12 h-12 text-yellow-500 animate-spin mb-4" />
        <p className="text-yellow-500 font-bold tracking-wider animate-pulse">
          TRACING...
        </p>
      </div>
    );
  }

  if (!result) return null;

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="bg-zinc-900 border-b border-yellow-500/30 p-4">
        <div className="flex items-center gap-2 mb-2">
          <CheckCircle className="w-5 h-5 text-yellow-500" />
          <span className="text-white font-bold">TRACE COMPLETE</span>
        </div>
        <div className="font-mono text-gray-400 text-sm truncate">
          {result.url}
        </div>
      </div>

      {/* Steps list */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {result.steps.map((step, index) => (
          <StepCard key={step.step} step={step} index={index} />
        ))}

        <ServerInfoCard result={result} />
      </div>

      {/* Footer */}
      <div className="bg-zinc-900 border-t border-yellow-500/30 p-3">
        <div className="text-xs text-gray-500 flex items-center gap-2">
          <MapPin className="w-3 h-3" />
          <span>Your location: {result.userLocation.city}, {result.userLocation.country}</span>
        </div>
      </div>
    </div>
  );
}
