import { useState } from 'react';
import { Globe as GlobeIcon, AlertTriangle, X, Menu } from 'lucide-react';
import { Globe } from './components/Globe';
import { TraceInput } from './components/TraceInput';
import { TracePanel } from './components/TracePanel';
import { useTrace } from './hooks/useTrace';
import { playError } from './utils/sounds';
import './index.css';

function App() {
  const { trace, result, isTracing, error, currentStep } = useTrace();

  const handleTrace = (url: string) => {
    trace(url);
  };

  if (error) {
    playError();
  }

  return (
    <div className="h-screen w-screen bg-black flex flex-col overflow-hidden">
      {/* Header */}
      <header className="relative z-10 bg-black border-b border-yellow-500/30 px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          {/* Logo */}
          <div className="flex items-center gap-3">
            <div className="relative">
              <GlobeIcon className="w-8 h-8 text-yellow-500" />
              <div className="absolute -top-1 -right-1 w-2 h-2 bg-yellow-500 rounded-full animate-pulse" />
            </div>
            <div>
              <h1 className="text-yellow-500 text-xl font-bold tracking-wider">
                WEBTRACE
              </h1>
              <p className="text-xs text-gray-500 font-mono">
                Network Request Visualizer
              </p>
            </div>
          </div>

          {/* Tagline */}
          <div className="hidden md:block text-right">
            <p className="text-gray-400 text-sm">
              See the journey of your web requests
            </p>
            <p className="text-yellow-500/60 text-xs font-mono">
              Educational Tool
            </p>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="flex-1 flex overflow-hidden">
        {/* Globe section */}
        <div className="flex-1 relative">
          <Globe
            traceResult={result}
            isTracing={isTracing}
            currentStep={currentStep}
          />

          {/* Input overlay */}
          <div className="absolute top-6 left-6 right-6 md:right-auto md:w-[420px] z-10">
            <TraceInput onTrace={handleTrace} isTracing={isTracing} />

            {/* Error display */}
            {error && (
              <div className="mt-4 bg-red-500/10 border-2 border-red-500 p-4">
                <div className="flex items-center gap-2 mb-1">
                  <AlertTriangle className="w-4 h-4 text-red-500" />
                  <span className="text-red-500 font-bold">ERROR</span>
                </div>
                <p className="text-red-400 text-sm">{error}</p>
              </div>
            )}
          </div>

          {/* Speed lines decoration */}
          <div className="absolute inset-0 speed-lines pointer-events-none opacity-20" />
        </div>

        {/* Trace panel - desktop */}
        <div className="w-[400px] bg-black border-l border-yellow-500/30 hidden lg:block">
          <TracePanel result={result} isTracing={isTracing} />
        </div>
      </main>

      {/* Mobile trace panel */}
      {result && (
        <MobilePanel result={result} isTracing={isTracing} />
      )}

      {/* Footer */}
      <footer className="relative z-10 bg-black border-t border-yellow-500/30 px-6 py-2">
        <div className="max-w-7xl mx-auto flex items-center justify-between text-xs text-gray-600 font-mono">
          <span>Built for education</span>
          <span>webtrace.hsingh.app</span>
        </div>
      </footer>
    </div>
  );
}

function MobilePanel({ result, isTracing }: { result: any; isTracing: boolean }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="lg:hidden">
      {/* Toggle button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="fixed bottom-20 right-4 z-20 bg-yellow-500 text-black p-3 shadow-lg"
      >
        {isOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
      </button>

      {/* Slide-up panel */}
      <div
        className={`fixed inset-x-0 bottom-0 z-10 bg-black border-t-2 border-yellow-500
                    transition-transform duration-300 ${isOpen ? 'translate-y-0' : 'translate-y-full'}`}
        style={{ height: '60vh' }}
      >
        <TracePanel result={result} isTracing={isTracing} />
      </div>
    </div>
  );
}

export default App;
