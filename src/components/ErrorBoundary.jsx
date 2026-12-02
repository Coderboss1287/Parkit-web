import React from "react";
import ParkitLogo from "./ParkitLogo";

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    if (!import.meta.env.PROD) {
      console.error("PARKIT Uncaught Render Error:", error, errorInfo);
    }
    this.setState({ errorInfo });
  }

  handleReload = () => {
    window.location.reload();
  };

  handleResetState = () => {
    try {
      localStorage.clear();
      sessionStorage.clear();
    } catch {}
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col items-center justify-center p-6 text-center">
          <div className="max-w-md w-full bg-white rounded-xl p-8 border border-slate-200 shadow-sm">
            <div className="w-12 h-12 mx-auto mb-4 bg-slate-50 border border-slate-200 p-2.5 rounded-lg flex items-center justify-center">
              <ParkitLogo className="w-full h-full object-contain" />
            </div>

            <h1 className="text-xl font-semibold text-slate-900 mb-2">PARKIT</h1>

            <p className="text-sm text-slate-600 mb-6">
              An unexpected error occurred while rendering this view.
            </p>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={this.handleReload}
                className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors duration-150 cursor-pointer"
              >
                Reload Page
              </button>

              <button
                type="button"
                onClick={this.handleResetState}
                className="w-full py-2.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-medium rounded-lg transition-colors duration-150 cursor-pointer"
              >
                Reset Local State & Reload
              </button>
            </div>

            {!import.meta.env.PROD && this.state.error && (
              <details className="mt-6 text-left text-xs text-slate-500 bg-slate-50 border border-slate-200 p-3 rounded-lg overflow-auto max-h-32">
                <summary className="cursor-pointer font-medium text-slate-700 mb-1">
                  Technical Details
                </summary>
                <p className="font-mono text-[11px] text-rose-700">
                  {this.state.error.toString()}
                </p>
              </details>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
