import { Component } from 'react';
import mosskip from './assets/mosskip-cast/classic/worried.webp';

/**
 * Catches any render/runtime error below it and shows a friendly, on-theme
 * fallback with a reload — so a stray bug is a soft landing on a frog, not a
 * blank white screen. Styles are inline so the fallback stands on its own even
 * if the stylesheet is the thing that failed.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // surface it for logs / error reporters; never rethrow
    // eslint-disable-next-line no-console
    console.error('Domino Path hit an error:', error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div
        role="alert"
        style={{
          minHeight: '100dvh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '10px',
          padding: '24px',
          textAlign: 'center',
          fontFamily:
            'ui-rounded, "SF Pro Rounded", "Segoe UI", system-ui, sans-serif',
          color: '#0F3D33',
          background:
            'radial-gradient(900px 600px at 50% 0%, #CFF6EC 0%, #86DCCE 60%, #5FC9BE 100%)',
        }}
      >
        <img src={mosskip} style={{ width: 96, height: 96, objectFit: 'contain' }} alt="" aria-hidden="true" />
        <h1 style={{ margin: '6px 0 0', fontSize: '22px' }}>A lilypad slipped</h1>
        <p style={{ margin: 0, maxWidth: '22rem', color: '#3E6B60', lineHeight: 1.5 }}>
          Something hopped out of place. Reloading usually sets the pond right.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{
            marginTop: '10px',
            border: 'none',
            borderRadius: '14px',
            padding: '12px 22px',
            font: 'inherit',
            fontWeight: 700,
            color: '#fff',
            background: '#12A582',
            boxShadow: '0 6px 16px rgba(8,107,84,0.35)',
            cursor: 'pointer',
          }}
        >
          Reload the pond
        </button>
      </div>
    );
  }
}
