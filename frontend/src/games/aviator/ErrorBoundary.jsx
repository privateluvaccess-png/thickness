import React from 'react';

// Stops one broken part of the game from blanking the whole app, and shows what went wrong.
export default class ErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error) { console.error('[aviator] UI error:', error); }
  render() {
    if (!this.state.error) return this.props.children;
    const msg = String(this.state.error?.message || this.state.error);
    return (
      <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-3 flex flex-col gap-2">
        <p className="text-red-300 text-sm font-semibold">{this.props.title || 'Something went wrong.'}</p>
        <p className="text-red-200/80 text-[11px] break-all">{msg}</p>
        <div className="flex gap-2">
          <button onClick={() => this.setState({ error: null })} className="flex-1 py-2 rounded-lg bg-zinc-800 text-white text-xs font-bold">Try again</button>
          <button onClick={() => window.location.reload()} className="flex-1 py-2 rounded-lg bg-amber-500 text-black text-xs font-bold">Reload app</button>
        </div>
      </div>
    );
  }
}
