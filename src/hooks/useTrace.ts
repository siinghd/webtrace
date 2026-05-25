import { useState, useCallback, useRef } from 'react';
import type { TraceResult, TraceStep, Location } from '../types/trace';

interface UseTraceReturn {
  trace: (url: string) => void;
  result: TraceResult | null;
  isTracing: boolean;
  error: string | null;
  clear: () => void;
  currentStep: TraceStep | null;
}

export function useTrace(): UseTraceReturn {
  const [result, setResult] = useState<TraceResult | null>(null);
  const [isTracing, setIsTracing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentStep, setCurrentStep] = useState<TraceStep | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);

  const trace = useCallback((url: string) => {
    // Close any existing connection
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
    }

    setIsTracing(true);
    setError(null);
    setResult(null);
    setCurrentStep(null);

    const steps: TraceStep[] = [];
    let userLocation: Location = { lat: 0, lng: 0, city: '', country: '' };

    // Create SSE connection
    const encodedUrl = encodeURIComponent(url);
    const eventSource = new EventSource(`/api/trace/stream?url=${encodedUrl}`);
    eventSourceRef.current = eventSource;

    eventSource.addEventListener('init', (event) => {
      const data = JSON.parse(event.data);
      userLocation = data.userLocation;

      // Initialize result with user location
      setResult({
        success: true,
        url: data.url,
        userLocation,
        steps: [],
        totalTime: 0,
        serverInfo: { ip: '', location: { lat: 0, lng: 0, city: '', country: '' } }
      });
    });

    eventSource.addEventListener('step', (event) => {
      const step: TraceStep = JSON.parse(event.data);
      steps.push(step);
      setCurrentStep(step);

      // Update result with new step
      setResult(prev => {
        if (!prev) return null;
        return {
          ...prev,
          steps: [...steps],
          // Update serverInfo if step has location
          serverInfo: step.location ? {
            ip: step.result || prev.serverInfo.ip,
            location: step.location
          } : prev.serverInfo
        };
      });
    });

    eventSource.addEventListener('complete', (event) => {
      const data = JSON.parse(event.data);

      setResult(prev => {
        if (!prev) return null;
        return {
          ...prev,
          totalTime: data.totalTime,
          serverInfo: data.serverInfo || prev.serverInfo
        };
      });

      setIsTracing(false);
      setCurrentStep(null);
      eventSource.close();
    });

    eventSource.addEventListener('error', () => {
      setError('Connection lost');
      setIsTracing(false);
      eventSource.close();
    });

  }, []);

  const clear = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
    }
    setResult(null);
    setError(null);
    setCurrentStep(null);
    setIsTracing(false);
  }, []);

  return {
    trace,
    result,
    isTracing,
    error,
    clear,
    currentStep
  };
}
