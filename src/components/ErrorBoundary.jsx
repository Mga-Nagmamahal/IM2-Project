import { Component } from 'react';

/**
 * React error boundary with fallback UI and retry/reset support.
 */
export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    if (typeof this.props.onError === 'function') {
      this.props.onError(error, errorInfo);
    }
  }

  handleReset = () => {
    if (typeof this.props.onReset === 'function') {
      this.props.onReset();
    }
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    if (typeof this.props.fallback === 'function') {
      return this.props.fallback({
        error: this.state.error,
        reset: this.handleReset,
      });
    }

    if (this.props.fallback !== undefined && this.props.fallback !== null) {
      return this.props.fallback;
    }

    const errorMessage =
      this.state.error && typeof this.state.error.message === 'string'
        ? this.state.error.message
        : '';

    return (
      <div
        role="alert"
        className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-8 text-slate-900"
      >
        <div className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-wider text-red-600">
            Application Error
          </p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-900">
            Something went wrong
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            An unexpected error occurred while rendering this page. Please try again.
          </p>
          {errorMessage && (
            <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-left text-xs font-medium text-red-800 break-words">
              {errorMessage}
            </p>
          )}
          <div className="mt-6">
            <button
              type="button"
              onClick={this.handleReset}
              className="inline-flex items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-2"
            >
              Try Again
            </button>
          </div>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
