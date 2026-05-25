import { useState, type FormEvent } from 'react';
import { Search, Zap, Loader2 } from 'lucide-react';
import { playTraceStart, resumeAudio } from '../utils/sounds';

interface TraceInputProps {
  onTrace: (url: string) => void;
  isTracing: boolean;
}

export function TraceInput({ onTrace, isTracing }: TraceInputProps) {
  const [url, setUrl] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (url.trim() && !isTracing) {
      resumeAudio();
      playTraceStart();
      onTrace(url.trim());
    }
  };

  return (
    <div className="relative">
      {/* Speed lines background */}
      <div className="absolute inset-0 speed-lines rounded opacity-30" />

      {/* Main container */}
      <div className="relative bg-black/90 backdrop-blur border-2 border-yellow-500 p-5">
        {/* Title */}
        <div className="flex items-center gap-2 mb-4">
          <Zap className="w-5 h-5 text-yellow-500" />
          <h2 className="text-yellow-500 text-lg font-bold tracking-wider uppercase">
            Enter Target URL
          </h2>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="flex gap-3">
          {/* Input field */}
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="amazon.com"
              disabled={isTracing}
              className="w-full bg-zinc-900 text-white pl-10 pr-4 py-3 border-2 border-yellow-500/50
                         focus:border-yellow-500 transition-colors font-mono text-base
                         placeholder:text-gray-600 disabled:opacity-50"
            />
          </div>

          {/* Submit button */}
          <button
            type="submit"
            disabled={isTracing || !url.trim()}
            className="bg-yellow-500 text-black px-6 py-3 font-bold text-base
                       border-2 border-yellow-400 hover:bg-yellow-400
                       disabled:opacity-50 disabled:cursor-not-allowed
                       transition-all flex items-center gap-2"
          >
            {isTracing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>TRACING</span>
              </>
            ) : (
              <>
                <Zap className="w-4 h-4" />
                <span>TRACE</span>
              </>
            )}
          </button>
        </form>

        {/* Corner decorations */}
        <div className="absolute top-0 right-0 w-4 h-4 border-t-2 border-r-2 border-yellow-500" />
        <div className="absolute bottom-0 left-0 w-4 h-4 border-b-2 border-l-2 border-yellow-500" />
      </div>
    </div>
  );
}
