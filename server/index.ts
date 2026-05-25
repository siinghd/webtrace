import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { serveStatic } from 'hono/bun';
import { streamSSE } from 'hono/streaming';
import { initGeoIP, getUserLocation } from './geoip';
import { traceUrl } from './trace';
import { traceUrlStream } from './trace-stream';
import type { TraceResult, TraceRequest } from '../src/types/trace';

const app = new Hono();

// Enable CORS for development
app.use('/api/*', cors({
  origin: '*',
  allowMethods: ['GET', 'POST', 'OPTIONS'],
  allowHeaders: ['Content-Type']
}));

// Health check
app.get('/api/health', (c) => {
  return c.json({ status: 'ok', service: 'webtrace' });
});

// Main trace endpoint
app.post('/api/trace', async (c) => {
  try {
    const body = await c.req.json<TraceRequest>();
    const url = body.url;

    if (!url || typeof url !== 'string') {
      return c.json<TraceResult>({
        success: false,
        url: '',
        userLocation: { lat: 0, lng: 0, city: '', country: '' },
        steps: [],
        totalTime: 0,
        serverInfo: { ip: '', location: { lat: 0, lng: 0, city: '', country: '' } },
        error: 'URL is required'
      }, 400);
    }

    // Get user's location from request headers
    const userLocation = getUserLocation(c.req.raw);

    // Trace the URL
    const traceResult = await traceUrl(url);

    // Normalize the URL for response
    let normalizedUrl = url.trim();
    if (!normalizedUrl.startsWith('http://') && !normalizedUrl.startsWith('https://')) {
      normalizedUrl = 'https://' + normalizedUrl;
    }

    const response: TraceResult = {
      success: traceResult.serverInfo !== null,
      url: normalizedUrl,
      userLocation,
      steps: traceResult.steps,
      totalTime: traceResult.totalTime,
      serverInfo: traceResult.serverInfo || {
        ip: '',
        location: { lat: 0, lng: 0, city: 'Unknown', country: 'Unknown' }
      }
    };

    return c.json(response);

  } catch (err) {
    console.error('[Trace] Error:', err);
    return c.json<TraceResult>({
      success: false,
      url: '',
      userLocation: { lat: 0, lng: 0, city: '', country: '' },
      steps: [],
      totalTime: 0,
      serverInfo: { ip: '', location: { lat: 0, lng: 0, city: '', country: '' } },
      error: err instanceof Error ? err.message : 'Unknown error'
    }, 500);
  }
});

// Streaming trace endpoint using SSE
app.get('/api/trace/stream', async (c) => {
  const url = c.req.query('url');

  if (!url) {
    return c.json({ error: 'URL is required' }, 400);
  }

  const userLocation = getUserLocation(c.req.raw);
  const startTime = performance.now();

  return streamSSE(c, async (stream) => {
    // Send user location first
    await stream.writeSSE({
      event: 'init',
      data: JSON.stringify({ userLocation, url })
    });

    let lastStep: any = null;

    // Stream each step as it happens
    for await (const step of traceUrlStream(url)) {
      lastStep = step;
      await stream.writeSSE({
        event: 'step',
        data: JSON.stringify(step)
      });
    }

    // Send completion with final info
    const totalTime = Math.round(performance.now() - startTime);
    await stream.writeSSE({
      event: 'complete',
      data: JSON.stringify({
        totalTime,
        serverInfo: lastStep?.location ? {
          ip: lastStep.result || '',
          location: lastStep.location
        } : null
      })
    });
  });
});

// Serve static files in production
app.use('/*', serveStatic({ root: './dist' }));

// SPA fallback
app.get('*', serveStatic({ path: './dist/index.html' }));

// Initialize and start server
const PORT = parseInt(process.env.PORT || '3040');

async function start() {
  await initGeoIP();

  console.log(`
╔═══════════════════════════════════════════════════╗
║                                                   ║
║   ⚡ WEBTRACE SERVER ⚡                            ║
║                                                   ║
║   Educational Network Request Visualizer         ║
║   Running on http://localhost:${PORT}               ║
║                                                   ║
╚═══════════════════════════════════════════════════╝
  `);

  Bun.serve({
    port: PORT,
    fetch: app.fetch
  });
}

start().catch(console.error);
