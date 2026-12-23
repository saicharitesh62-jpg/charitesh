import React from 'react';
import { ShieldAlert, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('SafePin ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      let friendly = 'Something went wrong while syncing with Firestore.';
      if (this.state.message.includes('Quota exceeded')) {
        friendly = 'Daily Firestore usage quota reached. It resets at midnight Pacific time.';
      } else if (this.state.message.includes('Missing or insufficient permissions')) {
        friendly = 'Access denied by security rules. Please verify you are signed in with the right Google account.';
      }

      return (
        <div className="min-h-screen bg-[#f4f7fb] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-7 text-center space-y-4 shadow-sm">
            <ShieldAlert className="w-10 h-10 text-red-600 mx-auto" aria-hidden="true" />
            <h1 className="text-lg font-bold text-slate-900">Unable to load view</h1>
            <p className="text-sm text-slate-600 leading-relaxed">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="py-2.5 px-5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Reload App</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
