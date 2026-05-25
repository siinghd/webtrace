import { useEffect, useRef, useState, useCallback } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Loader2 } from 'lucide-react';
import type { Location, TraceResult, TraceStep } from '../types/trace';

interface GlobeProps {
  traceResult: TraceResult | null;
  isTracing: boolean;
  currentStep?: TraceStep | null;
}

interface MarkerData {
  location: Location;
  label: string;
  type: 'user' | 'dns' | 'server';
}

export function Globe({ traceResult, isTracing, currentStep }: GlobeProps) {
  const mapContainer = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const [mapLoaded, setMapLoaded] = useState(false);
  const rotateInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  const animationFrame = useRef<number | null>(null);
  const processedSteps = useRef<Set<number>>(new Set());
  const allLocations = useRef<Array<MarkerData>>([]);
  const currentTraceUrl = useRef<string | null>(null);

  // Initialize map
  useEffect(() => {
    if (!mapContainer.current || map.current) return;

    map.current = new maplibregl.Map({
      container: mapContainer.current,
      style: {
        version: 8,
        sources: {
          'carto': {
            type: 'raster',
            tiles: [
              'https://a.basemaps.cartocdn.com/light_nolabels/{z}/{x}/{y}@2x.png',
              'https://b.basemaps.cartocdn.com/light_nolabels/{z}/{x}/{y}@2x.png'
            ],
            tileSize: 256
          }
        },
        layers: [
          {
            id: 'background',
            type: 'background',
            paint: { 'background-color': '#000' }
          },
          {
            id: 'carto-tiles',
            type: 'raster',
            source: 'carto',
            minzoom: 0,
            maxzoom: 19,
            paint: {
              'raster-brightness-min': 0.35,
              'raster-brightness-max': 0.65,
              'raster-saturation': -0.7,
              'raster-contrast': 0.4
            }
          }
        ]
      },
      center: [20, 20],
      zoom: 1.5,
      minZoom: 1,
      maxZoom: 6,
      attributionControl: false,
      dragRotate: true,
      touchZoomRotate: true,
      dragPan: true,
      scrollZoom: true
    });

    map.current.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');

    map.current.on('load', () => {
      if (!map.current) return;

      (map.current as any).setProjection({ type: 'globe' });

      map.current.setSky({
        'sky-color': '#000000',
        'horizon-color': '#FFD700',
        'fog-color': '#0a0a0a',
        'fog-ground-blend': 0.3,
        'horizon-fog-blend': 0.05
      });

      // Multi-hop trace lines
      map.current.addSource('trace-lines', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });

      // Animated particles
      map.current.addSource('particles', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });

      // Markers source (using GeoJSON for proper globe projection)
      map.current.addSource('markers', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });

      // Arrows source for direction indicators
      map.current.addSource('arrows', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });

      // Step numbers source
      map.current.addSource('step-numbers', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });

      // Line glow
      map.current.addLayer({
        id: 'trace-glow',
        type: 'line',
        source: 'trace-lines',
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 10,
          'line-blur': 6,
          'line-opacity': 0.4
        }
      });

      // Main line
      map.current.addLayer({
        id: 'trace-main',
        type: 'line',
        source: 'trace-lines',
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 3,
          'line-opacity': 0.9
        }
      });

      // Arrows at line endpoints
      map.current.addLayer({
        id: 'arrows',
        type: 'symbol',
        source: 'arrows',
        layout: {
          'text-field': '▶',
          'text-size': 14,
          'text-rotate': ['get', 'rotation'],
          'text-rotation-alignment': 'map',
          'text-allow-overlap': true,
          'text-ignore-placement': true
        },
        paint: {
          'text-color': ['get', 'color'],
          'text-halo-color': '#000000',
          'text-halo-width': 1
        }
      });

      // Step numbers on lines - using circles with text overlay
      map.current.addLayer({
        id: 'step-number-bg',
        type: 'circle',
        source: 'step-numbers',
        paint: {
          'circle-radius': 12,
          'circle-color': ['get', 'color'],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#000000'
        }
      });

      map.current.addLayer({
        id: 'step-number-text',
        type: 'symbol',
        source: 'step-numbers',
        layout: {
          'text-field': ['get', 'number'],
          'text-size': 14,
          'text-allow-overlap': true,
          'text-ignore-placement': true
        },
        paint: {
          'text-color': '#000000'
        }
      });

      // Particles
      map.current.addLayer({
        id: 'particles',
        type: 'circle',
        source: 'particles',
        paint: {
          'circle-radius': ['get', 'size'],
          'circle-color': ['get', 'color'],
          'circle-opacity': 0.9,
          'circle-blur': 0.3
        }
      });

      // Marker glow (outer ring)
      map.current.addLayer({
        id: 'markers-glow',
        type: 'circle',
        source: 'markers',
        paint: {
          'circle-radius': [
            'match', ['get', 'type'],
            'server', 18,
            'user', 16,
            14
          ],
          'circle-color': [
            'match', ['get', 'type'],
            'user', '#FFFFFF',
            'dns', '#4ECDC4',
            'server', '#FFD700',
            '#FFD700'
          ],
          'circle-opacity': 0.3,
          'circle-blur': 1
        }
      });

      // Marker outer ring
      map.current.addLayer({
        id: 'markers-ring',
        type: 'circle',
        source: 'markers',
        paint: {
          'circle-radius': [
            'match', ['get', 'type'],
            'server', 12,
            'user', 10,
            8
          ],
          'circle-color': 'transparent',
          'circle-stroke-width': 2,
          'circle-stroke-color': [
            'match', ['get', 'type'],
            'user', '#FFFFFF',
            'dns', '#4ECDC4',
            'server', '#FFD700',
            '#FFD700'
          ],
          'circle-stroke-opacity': 0.6
        }
      });

      // Marker center dot
      map.current.addLayer({
        id: 'markers-center',
        type: 'circle',
        source: 'markers',
        paint: {
          'circle-radius': [
            'match', ['get', 'type'],
            'server', 8,
            'user', 7,
            6
          ],
          'circle-color': [
            'match', ['get', 'type'],
            'user', '#FFFFFF',
            'dns', '#4ECDC4',
            'server', '#FFD700',
            '#FFD700'
          ],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#000000'
        }
      });

      // Marker labels
      map.current.addLayer({
        id: 'markers-labels',
        type: 'symbol',
        source: 'markers',
        layout: {
          'text-field': ['get', 'label'],
          'text-font': ['Open Sans Regular'],
          'text-size': 11,
          'text-offset': [0, 1.8],
          'text-anchor': 'top',
          'text-max-width': 10
        },
        paint: {
          'text-color': [
            'match', ['get', 'type'],
            'user', '#FFFFFF',
            'dns', '#4ECDC4',
            'server', '#FFD700',
            '#FFD700'
          ],
          'text-halo-color': '#000000',
          'text-halo-width': 2
        }
      });

      setMapLoaded(true);
      startRotation();
    });

    map.current.on('mousedown', stopRotation);
    map.current.on('touchstart', stopRotation);
    map.current.on('wheel', stopRotation);

    return () => {
      stopRotation();
      if (animationFrame.current) cancelAnimationFrame(animationFrame.current);
      map.current?.remove();
      map.current = null;
    };
  }, []);

  const startRotation = () => {
    if (rotateInterval.current || traceResult) return;
    rotateInterval.current = setInterval(() => {
      if (map.current && !traceResult) {
        const center = map.current.getCenter();
        center.lng += 0.03;
        map.current.setCenter(center);
      }
    }, 50);
  };

  const stopRotation = () => {
    if (rotateInterval.current) {
      clearInterval(rotateInterval.current);
      rotateInterval.current = null;
    }
  };

  // Update markers GeoJSON source
  const updateMarkers = useCallback(() => {
    if (!map.current || !mapLoaded) return;

    const markerSource = map.current.getSource('markers') as maplibregl.GeoJSONSource;
    if (!markerSource) return;

    const features: GeoJSON.Feature[] = allLocations.current.map((m, idx) => ({
      type: 'Feature',
      properties: {
        type: m.type,
        label: m.label,
        index: idx
      },
      geometry: {
        type: 'Point',
        coordinates: [m.location.lng, m.location.lat]
      }
    }));

    markerSource.setData({
      type: 'FeatureCollection',
      features
    });
  }, [mapLoaded]);

  // Clear all markers
  const clearMarkers = useCallback(() => {
    if (!map.current || !mapLoaded) return;

    const markerSource = map.current.getSource('markers') as maplibregl.GeoJSONSource;
    if (markerSource) {
      markerSource.setData({ type: 'FeatureCollection', features: [] });
    }
  }, [mapLoaded]);

  // Generate arc between two points (offset allows parallel lines)
  const generateArc = (from: Location, to: Location, numPoints: number = 50, offset: number = 0): [number, number][] => {
    const points: [number, number][] = [];

    // Calculate perpendicular offset direction
    const dx = to.lng - from.lng;
    const dy = to.lat - from.lat;
    const len = Math.sqrt(dx * dx + dy * dy);
    const perpX = len > 0 ? -dy / len * offset : 0;
    const perpY = len > 0 ? dx / len * offset : 0;

    for (let i = 0; i <= numPoints; i++) {
      const t = i / numPoints;
      const lng = from.lng + dx * t + perpX;
      const lat = from.lat + dy * t + perpY;
      const distance = Math.sqrt(dx * dx + dy * dy);
      const arcHeight = Math.min(distance * 0.1, 12);
      const arc = Math.sin(t * Math.PI) * arcHeight;
      points.push([lng, lat + arc]);
    }
    return points;
  };

  // Update lines - ALL queries go from USER to each server and back (realistic DNS)
  const updateLines = useCallback(() => {
    if (!map.current || !mapLoaded || allLocations.current.length < 2) return;

    const lineSource = map.current.getSource('trace-lines') as maplibregl.GeoJSONSource;
    const arrowSource = map.current.getSource('arrows') as maplibregl.GeoJSONSource;
    const stepNumberSource = map.current.getSource('step-numbers') as maplibregl.GeoJSONSource;
    if (!lineSource) return;

    const lineFeatures: GeoJSON.Feature[] = [];
    const arrowFeatures: GeoJSON.Feature[] = [];
    const stepNumberFeatures: GeoJSON.Feature[] = [];
    const locs = allLocations.current;

    // Find the user location (first one)
    const userLoc = locs[0];
    if (userLoc.type !== 'user') return;

    // All other locations are servers we query FROM the user
    for (let i = 1; i < locs.length; i++) {
      const server = locs[i];

      // Determine colors based on server type
      const isDns = server.type === 'dns';
      const requestColor = isDns ? '#4ECDC4' : '#FFD700'; // Teal for DNS, gold for HTTP
      const responseColor = isDns ? '#FFFFFF' : '#FFD700'; // White for DNS response, gold for HTTP

      // Offset each line pair slightly so they don't overlap with other hops
      const baseOffset = 0.2 + (i * 0.15);

      // Request line: USER → SERVER
      const requestArc = generateArc(userLoc.location, server.location, 50, baseOffset);
      lineFeatures.push({
        type: 'Feature',
        properties: { color: requestColor, index: i, direction: 'request' },
        geometry: {
          type: 'LineString',
          coordinates: requestArc
        }
      });

      // Step number at midpoint of request line
      const midIdx = Math.floor(requestArc.length / 2);
      stepNumberFeatures.push({
        type: 'Feature',
        properties: { number: String(i), color: requestColor },
        geometry: { type: 'Point', coordinates: requestArc[midIdx] }
      });

      // Arrow at end of request line
      if (requestArc.length >= 2) {
        const endPoint = requestArc[requestArc.length - 1];
        const prevPoint = requestArc[requestArc.length - 5] || requestArc[requestArc.length - 2];
        const angle = Math.atan2(endPoint[1] - prevPoint[1], endPoint[0] - prevPoint[0]) * 180 / Math.PI;
        arrowFeatures.push({
          type: 'Feature',
          properties: { color: requestColor, rotation: angle },
          geometry: { type: 'Point', coordinates: endPoint }
        });
      }

      // Response line: SERVER → USER
      const responseArc = generateArc(server.location, userLoc.location, 50, baseOffset);
      lineFeatures.push({
        type: 'Feature',
        properties: { color: responseColor, index: i, direction: 'response' },
        geometry: {
          type: 'LineString',
          coordinates: responseArc
        }
      });

      // Arrow at end of response line
      if (responseArc.length >= 2) {
        const endPoint = responseArc[responseArc.length - 1];
        const prevPoint = responseArc[responseArc.length - 5] || responseArc[responseArc.length - 2];
        const angle = Math.atan2(endPoint[1] - prevPoint[1], endPoint[0] - prevPoint[0]) * 180 / Math.PI;
        arrowFeatures.push({
          type: 'Feature',
          properties: { color: responseColor, rotation: angle },
          geometry: { type: 'Point', coordinates: endPoint }
        });
      }
    }

    lineSource.setData({
      type: 'FeatureCollection',
      features: lineFeatures
    });

    if (arrowSource) {
      arrowSource.setData({
        type: 'FeatureCollection',
        features: arrowFeatures
      });
    }

    if (stepNumberSource) {
      stepNumberSource.setData({
        type: 'FeatureCollection',
        features: stepNumberFeatures
      });
    }
  }, [mapLoaded]);

  // Animate particles - all go from USER to each server and back
  const animateParticles = useCallback(() => {
    if (!map.current || !mapLoaded) return;

    const particleSource = map.current.getSource('particles') as maplibregl.GeoJSONSource;
    if (!particleSource || allLocations.current.length < 2) return;

    let phase = 0;

    const animate = () => {
      if (!map.current) return;

      phase += 0.012;
      const particles: GeoJSON.Feature[] = [];
      const locs = allLocations.current;

      // User is always first
      const userLoc = locs[0];
      if (userLoc.type !== 'user') return;

      // Animate particles from user to each server and back
      for (let i = 1; i < locs.length; i++) {
        const server = locs[i];

        const isDns = server.type === 'dns';
        const requestColor = isDns ? '#4ECDC4' : '#FFD700';
        const responseColor = isDns ? '#FFFFFF' : '#FFD700';

        const baseOffset = 0.2 + (i * 0.15);

        // Request particles: USER → SERVER
        const requestArc = generateArc(userLoc.location, server.location, 50, baseOffset);
        for (let j = 0; j < 2; j++) {
          const t = ((phase + j * 0.5 + i * 0.1) % 1);
          const idx = Math.floor(t * (requestArc.length - 1));
          if (idx < requestArc.length) {
            particles.push({
              type: 'Feature',
              properties: { color: requestColor, size: 5 },
              geometry: { type: 'Point', coordinates: requestArc[idx] }
            });
          }
        }

        // Response particles: SERVER → USER (offset phase)
        const responseArc = generateArc(server.location, userLoc.location, 50, baseOffset);
        for (let j = 0; j < 2; j++) {
          const t = ((phase + 0.3 + j * 0.5 + i * 0.1) % 1);
          const idx = Math.floor(t * (responseArc.length - 1));
          if (idx < responseArc.length) {
            particles.push({
              type: 'Feature',
              properties: { color: responseColor, size: 4 },
              geometry: { type: 'Point', coordinates: responseArc[idx] }
            });
          }
        }
      }

      particleSource.setData({ type: 'FeatureCollection', features: particles });
      animationFrame.current = requestAnimationFrame(animate);
    };

    animate();
  }, [mapLoaded]);

  // Reset when trace starts or changes
  useEffect(() => {
    if (!traceResult) {
      // Clear everything when no trace
      clearMarkers();
      processedSteps.current.clear();
      allLocations.current = [];
      currentTraceUrl.current = null;
      if (animationFrame.current) {
        cancelAnimationFrame(animationFrame.current);
        animationFrame.current = null;
      }

      if (map.current && mapLoaded) {
        const lineSource = map.current.getSource('trace-lines') as maplibregl.GeoJSONSource;
        const particleSource = map.current.getSource('particles') as maplibregl.GeoJSONSource;
        const arrowSource = map.current.getSource('arrows') as maplibregl.GeoJSONSource;
        const stepNumberSource = map.current.getSource('step-numbers') as maplibregl.GeoJSONSource;
        if (lineSource) lineSource.setData({ type: 'FeatureCollection', features: [] });
        if (particleSource) particleSource.setData({ type: 'FeatureCollection', features: [] });
        if (arrowSource) arrowSource.setData({ type: 'FeatureCollection', features: [] });
        if (stepNumberSource) stepNumberSource.setData({ type: 'FeatureCollection', features: [] });
      }

      startRotation();
      return;
    }

    // Check if this is a new trace (different URL)
    if (currentTraceUrl.current !== traceResult.url) {
      // New trace - clear everything first
      clearMarkers();
      processedSteps.current.clear();
      allLocations.current = [];
      if (animationFrame.current) {
        cancelAnimationFrame(animationFrame.current);
        animationFrame.current = null;
      }

      if (map.current && mapLoaded) {
        const lineSource = map.current.getSource('trace-lines') as maplibregl.GeoJSONSource;
        const particleSource = map.current.getSource('particles') as maplibregl.GeoJSONSource;
        const arrowSource = map.current.getSource('arrows') as maplibregl.GeoJSONSource;
        const stepNumberSource = map.current.getSource('step-numbers') as maplibregl.GeoJSONSource;
        if (lineSource) lineSource.setData({ type: 'FeatureCollection', features: [] });
        if (particleSource) particleSource.setData({ type: 'FeatureCollection', features: [] });
        if (arrowSource) arrowSource.setData({ type: 'FeatureCollection', features: [] });
        if (stepNumberSource) stepNumberSource.setData({ type: 'FeatureCollection', features: [] });
      }

      currentTraceUrl.current = traceResult.url;
    }

    stopRotation();

    // Add user location first if not already added
    if (traceResult.userLocation && traceResult.userLocation.lat !== 0 && allLocations.current.length === 0) {
      allLocations.current.push({
        location: traceResult.userLocation,
        label: 'YOU',
        type: 'user'
      });
      updateMarkers();
    }

  }, [traceResult, mapLoaded, updateMarkers, clearMarkers]);

  // Process new steps as they come in (live)
  useEffect(() => {
    if (!currentStep || !map.current || !mapLoaded) return;
    if (processedSteps.current.has(currentStep.step)) return;

    processedSteps.current.add(currentStep.step);

    // If step has a valid location, add it as a hop
    const loc = currentStep.location;
    if (loc && (loc.lat !== 0 || loc.lng !== 0)) {
      const isDns = currentStep.type === 'dns';
      const isServer = currentStep.type === 'response' || currentStep.type === 'http' || currentStep.type === 'tcp';

      // Create label - use city if available, otherwise just the step label
      let label = currentStep.label;
      if (loc.city && loc.city !== 'Unknown') {
        label = `${loc.city}, ${loc.country}`;
      } else if (loc.country && loc.country !== 'Unknown') {
        label = loc.country;
      }

      // Determine marker type
      const markerType: 'user' | 'dns' | 'server' = isDns ? 'dns' : isServer ? 'server' : 'dns';

      allLocations.current.push({
        location: loc,
        label,
        type: markerType
      });

      // Update markers (GeoJSON layer)
      updateMarkers();

      // Update lines connecting all locations
      updateLines();

      // Fit bounds to show all markers
      if (allLocations.current.length >= 2 && map.current) {
        const bounds = new maplibregl.LngLatBounds();
        allLocations.current.forEach(l => {
          bounds.extend([l.location.lng, l.location.lat]);
        });

        map.current.fitBounds(bounds, {
          padding: { top: 150, bottom: 100, left: 100, right: 400 },
          duration: 800,
          maxZoom: 4
        });
      }

      // Start particle animation if not already running
      if (!animationFrame.current && allLocations.current.length >= 2) {
        animateParticles();
      }
    }

  }, [currentStep, mapLoaded, updateLines, animateParticles, updateMarkers]);

  return (
    <div className="absolute inset-0 overflow-hidden bg-black">
      {/* Starfield background */}
      <div className="absolute inset-0 starfield" />

      {/* Globe glow */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: 'radial-gradient(circle at 50% 50%, rgba(255,215,0,0.12) 0%, rgba(255,215,0,0.05) 25%, transparent 50%)'
        }}
      />

      {/* Map container */}
      <div ref={mapContainer} className="w-full h-full relative z-10" />

      {/* Corner label */}
      <div className="absolute top-4 left-4 pointer-events-none z-30">
        <div className="text-xs font-mono text-yellow-500/60 tracking-widest uppercase">
          Network Trace Map
        </div>
      </div>

      {/* Current step indicator */}
      {isTracing && currentStep && (
        <div className="absolute bottom-20 right-4 z-30 flex items-center gap-3 bg-black/90 px-4 py-3 border-2 border-yellow-500 max-w-xs">
          <Loader2 className="w-4 h-4 text-yellow-500 animate-spin flex-shrink-0" />
          <div className="overflow-hidden">
            <div className="text-yellow-500 text-xs font-mono font-semibold tracking-wider truncate">
              {currentStep.label}
            </div>
            <div className="text-gray-400 text-xs font-mono truncate">
              {currentStep.description.slice(0, 40)}...
            </div>
          </div>
        </div>
      )}

      {/* Legend */}
      <div className="absolute bottom-4 left-4 z-30 text-xs font-mono space-y-2 bg-black/80 p-3 border border-gray-700">
        <div className="text-gray-500 uppercase tracking-wider text-[10px] mb-1">Markers</div>
        <div className="flex items-center gap-3">
          <div className="w-3 h-3 bg-white rounded-full shadow-[0_0_6px_white]" />
          <span className="text-gray-300">Your Location</span>
        </div>
        <div className="flex items-center gap-3">
          <div className="w-3 h-3 bg-[#4ECDC4] rounded-full shadow-[0_0_6px_#4ECDC4]" />
          <span className="text-gray-300">DNS Server</span>
        </div>
        <div className="flex items-center gap-3">
          <div className="w-3 h-3 bg-yellow-500 rounded-full shadow-[0_0_6px_#FFD700]" />
          <span className="text-gray-300">Target Server</span>
        </div>
        <div className="border-t border-gray-700 my-2" />
        <div className="text-gray-500 uppercase tracking-wider text-[10px] mb-1">Lines</div>
        <div className="flex items-center gap-3">
          <div className="w-6 h-0.5 bg-[#4ECDC4]" />
          <span className="text-gray-300">DNS Request</span>
        </div>
        <div className="flex items-center gap-3">
          <div className="w-6 h-0.5 bg-white" />
          <span className="text-gray-300">DNS Response</span>
        </div>
        <div className="flex items-center gap-3">
          <div className="w-6 h-0.5 bg-yellow-500" />
          <span className="text-gray-300">HTTP Request</span>
        </div>
      </div>
    </div>
  );
}
