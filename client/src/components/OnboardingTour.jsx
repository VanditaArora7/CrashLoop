import { useState, useEffect } from 'react';
import { X, ChevronRight, ChevronLeft, Sparkles } from 'lucide-react';

const TOUR_STEPS = [
  {
    title: 'Welcome to CrashLoop',
    description: 'An interactive playground for distributed systems concepts. Simulate real-world reliability patterns like load balancing, circuit breakers, and message queues.',
    target: null
  },
  {
    title: 'Scenario Playgrounds',
    description: 'Switch between pre-built scenarios using the header tabs. Each scenario teaches a different distributed systems pattern.',
    target: 'header'
  },
  {
    title: 'Architecture Canvas',
    description: 'The center area is your interactive topology. Drag nodes from the sidebar, connect them with edges, and watch traffic flow in real-time.',
    target: 'canvas'
  },
  {
    title: 'Live Telemetry',
    description: 'The bottom dashboard shows real-time metrics — throughput, latency percentiles, failures, cache hits, and queue depth.',
    target: 'dashboard'
  },
  {
    title: 'Event Logs',
    description: 'The right panel streams every simulation event. Click any log to trace a request through the system.',
    target: 'logs'
  },
  {
    title: 'Node Controls',
    description: 'Select any node to adjust its latency, failure rate, cache hit ratio, or circuit breaker settings. Crash and repair nodes to test resilience.',
    target: 'inspector'
  }
];

export default function OnboardingTour() {
  const [show, setShow] = useState(false);
  const [step, setStep] = useState(0);

  useEffect(() => {
    const seen = localStorage.getItem('crashloop:tour:seen');
    if (!seen) {
      // Small delay so UI is rendered first
      const t = setTimeout(() => setShow(true), 800);
      return () => clearTimeout(t);
    }
  }, []);

  const handleClose = () => {
    setShow(false);
    localStorage.setItem('crashloop:tour:seen', 'true');
  };

  const handleNext = () => {
    if (step < TOUR_STEPS.length - 1) {
      setStep(step + 1);
    } else {
      handleClose();
    }
  };

  const handlePrev = () => {
    if (step > 0) setStep(step - 1);
  };

  if (!show) return null;

  const current = TOUR_STEPS[step];

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="bg-zinc-950 border border-zinc-800 rounded-xl shadow-2xl w-full max-w-sm mx-4 flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-5 pb-2">
          <div className="flex items-center gap-2">
            <Sparkles size={14} className="text-indigo-400" />
            <span className="text-[10px] font-bold text-indigo-400 uppercase tracking-wider">
              Tour {step + 1} / {TOUR_STEPS.length}
            </span>
          </div>
          <button
            onClick={handleClose}
            className="p-1 rounded-lg hover:bg-zinc-800 text-zinc-500 hover:text-zinc-200 transition-colors"
          >
            <X size={14} />
          </button>
        </div>

        {/* Content */}
        <div className="px-5 py-4">
          <h3 className="text-sm font-bold text-zinc-100 mb-2">{current.title}</h3>
          <p className="text-[11px] text-zinc-400 leading-relaxed">{current.description}</p>
        </div>

        {/* Progress */}
        <div className="px-5 mb-4 flex gap-1">
          {TOUR_STEPS.map((_, i) => (
            <div
              key={i}
              className={`h-1 rounded-full flex-1 transition-colors ${
                i <= step ? 'bg-indigo-500' : 'bg-zinc-800'
              }`}
            />
          ))}
        </div>

        {/* Actions */}
        <div className="px-5 pb-5 flex items-center justify-between">
          <button
            onClick={handleClose}
            className="text-[11px] text-zinc-500 hover:text-zinc-300 font-medium transition-colors"
          >
            Skip tour
          </button>
          <div className="flex items-center gap-2">
            {step > 0 && (
              <button
                onClick={handlePrev}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-zinc-800 hover:bg-zinc-800 text-[11px] text-zinc-300 font-medium transition-colors"
              >
                <ChevronLeft size={12} />
                Back
              </button>
            )}
            <button
              onClick={handleNext}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold transition-colors"
            >
              {step === TOUR_STEPS.length - 1 ? 'Finish' : 'Next'}
              <ChevronRight size={12} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
