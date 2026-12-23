import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '../shared/app/globals.css';
import { App } from './App';
import { PullToRefresh } from './PullToRefresh';

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[mgt-mobile]', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="auth-wrap">
          <div className="auth-card" style={{ width: 'min(420px, 100%)' }}>
            <div className="auth-brand">MG TAKİP</div>
            <div className="card">
              <div className="form-stack">
                <div className="alert error">Bir hata oluştu. Lütfen uygulamayı yeniden yükleyin.</div>
                <button className="btn" type="button" onClick={() => window.location.reload()}>
                  Yeniden yükle
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <ErrorBoundary>
    <App />
    <PullToRefresh />
  </ErrorBoundary>,
);
