import { useState, useEffect, useCallback } from 'react';
import './index.css';

// ─── Custom Hooks ─────────────────────────────────────────

function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on  = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return isOnline;
}

function useSWUpdate() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  useEffect(() => {
    const handler = () => setUpdateAvailable(true);
    window.addEventListener('sw-update-available', handler);
    return () => window.removeEventListener('sw-update-available', handler);
  }, []);
  return updateAvailable;
}

// ─── Dashboard Tab ────────────────────────────────────────

function DashboardTab({ isOnline }) {
  const [cacheInfo, setCacheInfo] = useState([]);
  const [swStatus, setSwStatus] = useState('Checking…');

  useEffect(() => {
    // Check SW status
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready.then(() => setSwStatus('Activated & Running'));
    } else {
      setSwStatus('Not Supported');
    }

    // List cache storage buckets & entry counts
    if ('caches' in window) {
      caches.keys().then(async (keys) => {
        const info = await Promise.all(
          keys.map(async (name) => {
            const cache = await caches.open(name);
            const entries = await cache.keys();
            return { name, count: entries.length };
          })
        );
        setCacheInfo(info);
      });
    }
  }, []);

  // Auto-refresh cache info every 3 seconds
  useEffect(() => {
    const id = setInterval(() => {
      if ('caches' in window) {
        caches.keys().then(async (keys) => {
          const info = await Promise.all(
            keys.map(async (name) => {
              const cache = await caches.open(name);
              const entries = await cache.keys();
              return { name, count: entries.length };
            })
          );
          setCacheInfo(info);
        });
      }
    }, 3000);
    return () => clearInterval(id);
  }, []);

  return (
    <div>
      {/* Stat cards */}
      <div className="card-grid mb-4">
        <div className="stat-card">
          <span className="stat-label">Network</span>
          <span className={`stat-value ${isOnline ? 'stat-green' : 'stat-pink'}`}>
            {isOnline ? 'Online' : 'Offline'}
          </span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Service Worker</span>
          <span className="stat-value stat-accent" style={{ fontSize: '0.85rem', marginTop: '0.2rem' }}>
            {swStatus}
          </span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Cache Buckets</span>
          <span className="stat-value stat-teal">{cacheInfo.length}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Total Cached Entries</span>
          <span className="stat-value stat-accent">
            {cacheInfo.reduce((a, c) => a + c.count, 0)}
          </span>
        </div>
      </div>

      {/* Cache table */}
      <div className="card mb-3">
        <div className="section-header">
          <div className="section-icon">🗄️</div>
          <span className="section-title">Cache Storage</span>
        </div>
        {cacheInfo.length === 0 ? (
          <p className="text-sm text-muted">No caches detected yet. Visit the Posts tab to populate API cache.</p>
        ) : (
          <table className="cache-table">
            <thead>
              <tr>
                <th>Cache Name</th>
                <th>Entries</th>
                <th>Strategy</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {cacheInfo.map(({ name, count }) => (
                <tr key={name}>
                  <td>{name}</td>
                  <td>{count}</td>
                  <td>
                    {name.includes('api') ? 'Network-First' :
                     name.includes('runtime') ? 'Cache-First' : 'Pre-cache'}
                  </td>
                  <td>
                    <span className={`cache-badge ${count > 0 ? 'active' : ''}`}>
                      {count > 0 ? '● Active' : '○ Empty'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* PWA Install hint */}
      <div className="card">
        <div className="section-header">
          <div className="section-icon">📲</div>
          <span className="section-title">PWA Installability</span>
        </div>
        <p className="text-sm" style={{ color: 'var(--text-secondary)', marginBottom: '0.75rem' }}>
          This app meets all PWA criteria: HTTPS (or localhost), a valid <code style={{ color: 'var(--accent-3)' }}>manifest.json</code>,
          and a registered service worker. Look for the <strong>Install</strong> button in your browser's address bar.
        </p>
        <div className="strategy-row">
          <span className="strategy-label">Manifest</span>
          <span className="strategy-value">✓ Linked</span>
        </div>
        <div className="strategy-row">
          <span className="strategy-label">Service Worker</span>
          <span className="strategy-value">✓ Registered</span>
        </div>
        <div className="strategy-row">
          <span className="strategy-label">HTTPS / Localhost</span>
          <span className="strategy-value">✓ Secure Context</span>
        </div>
        <div className="strategy-row">
          <span className="strategy-label">Offline Support</span>
          <span className="strategy-value">✓ Cache-First</span>
        </div>
      </div>
    </div>
  );
}

// ─── Posts Tab ────────────────────────────────────────────
// Fetches from JSONPlaceholder. Service Worker intercepts
// the fetch and applies Network-First + Cache fallback.

function PostsTab({ isOnline }) {
  const [posts, setPosts]     = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [fromCache, setFromCache] = useState(false);

  const fetchPosts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('https://jsonplaceholder.typicode.com/posts?_limit=12');
      const data = await res.json();
      if (data.offline) {
        setError(data.message);
        setFromCache(false);
      } else {
        setPosts(data);
        // If we were offline and got data, it came from cache
        setFromCache(!isOnline);
      }
    } catch (e) {
      setError('Failed to load posts. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [isOnline]);

  useEffect(() => { fetchPosts(); }, [fetchPosts]);

  if (loading) {
    return (
      <div className="posts-grid">
        {Array.from({ length: 6 }).map((_, i) => (
          <div className="post-card" key={i}>
            <div className="skeleton skeleton-line" style={{ width: '40%' }} />
            <div className="skeleton skeleton-line" style={{ width: '80%' }} />
            <div className="skeleton skeleton-line" style={{ width: '95%' }} />
            <div className="skeleton skeleton-line" style={{ width: '70%' }} />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div>
      {!isOnline && (
        <div className="offline-card mb-3">
          <div className="offline-icon">📡</div>
          <div className="offline-title">You're Offline</div>
          <div className="offline-text">
            {posts.length > 0
              ? 'Showing cached data from your last online session.'
              : 'No cached data found. Connect to the internet and reload.'}
          </div>
        </div>
      )}

      {fromCache && isOnline === false && posts.length > 0 && (
        <div className="flex items-center gap-1 mb-2" style={{ justifyContent: 'flex-end' }}>
          <span className="cache-badge active">● Served from cache</span>
        </div>
      )}

      {error ? (
        <div className="card">
          <p style={{ color: 'var(--accent-2)', fontSize: '0.9rem' }}>{error}</p>
          <button className="btn btn-outline mt-2" onClick={fetchPosts}>Retry</button>
        </div>
      ) : (
        <>
          <div className="flex justify-between items-center mb-3">
            <div className="section-header" style={{ marginBottom: 0 }}>
              <div className="section-icon">📰</div>
              <span className="section-title">Posts ({posts.length})</span>
            </div>
            <button className="btn btn-outline" onClick={fetchPosts} style={{ fontSize: '0.78rem', padding: '0.4rem 0.9rem' }}>
              Refresh
            </button>
          </div>
          <div className="posts-grid">
            {posts.map((post) => (
              <div className="post-card" key={post.id}>
                <div className="post-id">POST #{post.id}</div>
                <div className="post-title">{post.title}</div>
                <div className="post-body">{post.body}</div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ─── About Tab ────────────────────────────────────────────

function AboutTab() {
  return (
    <div>
      <div className="card mb-3">
        <div className="section-header">
          <div className="section-icon">📋</div>
          <span className="section-title">Experiment 3 – React PWA</span>
        </div>
        <div className="info-row">
          <div className="info-icon">🅰️</div>
          <div>
            <div className="info-label">Part a – Web App Manifest</div>
            <div className="info-value">
              <code style={{ color: 'var(--accent-3)', fontSize: '0.78rem' }}>public/manifest.json</code> links app name,
              8 icon sizes (72–512px), theme color <code style={{ color: 'var(--accent-3)', fontSize: '0.78rem' }}>#6C63FF</code>,
              background <code style={{ color: 'var(--accent-3)', fontSize: '0.78rem' }}>#0d0d1a</code>, and standalone display.
              The browser shows an "Install App" prompt automatically.
            </div>
          </div>
        </div>
        <div className="info-row">
          <div className="info-icon">🅱️</div>
          <div>
            <div className="info-label">Part b – Static Asset Caching</div>
            <div className="info-value">
              <code style={{ color: 'var(--accent-3)', fontSize: '0.78rem' }}>public/sw.js</code> pre-caches the app shell
              (HTML, manifest, icons) on <strong>install</strong>. A <em>Cache-First</em> strategy serves static assets
              from <code style={{ color: 'var(--accent-3)', fontSize: '0.78rem' }}>pwa-static-v1</code> when offline.
            </div>
          </div>
        </div>
        <div className="info-row">
          <div className="info-icon">🆑</div>
          <div>
            <div className="info-label">Part c – Runtime API Caching</div>
            <div className="info-value">
              API calls to <code style={{ color: 'var(--accent-3)', fontSize: '0.78rem' }}>jsonplaceholder.typicode.com</code> are
              intercepted and cached in <code style={{ color: 'var(--accent-3)', fontSize: '0.78rem' }}>pwa-api-v1</code> using
              a <em>Network-First</em> strategy. On offline, cached data is served. If uncached, a structured 503 JSON
              response is returned.
            </div>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="section-header">
          <div className="section-icon">⚡</div>
          <span className="section-title">Caching Strategies</span>
        </div>
        <div className="strategy-row">
          <span className="strategy-label">Static assets (HTML, CSS, JS, icons)</span>
          <span className="strategy-value">Cache-First</span>
        </div>
        <div className="strategy-row">
          <span className="strategy-label">API responses (JSONPlaceholder)</span>
          <span className="strategy-value">Network-First</span>
        </div>
        <div className="strategy-row">
          <span className="strategy-label">Navigation fallback</span>
          <span className="strategy-value">index.html</span>
        </div>
        <div className="strategy-row">
          <span className="strategy-label">Uncached offline API</span>
          <span className="strategy-value">503 JSON</span>
        </div>
        <div className="strategy-row">
          <span className="strategy-label">Old cache cleanup</span>
          <span className="strategy-value">On activate</span>
        </div>
      </div>
    </div>
  );
}

// ─── App Root ──────────────────────────────────────────────

const TABS = [
  { id: 'dashboard', label: 'Dashboard', icon: '◈' },
  { id: 'posts',     label: 'Posts',     icon: '◉' },
  { id: 'about',     label: 'About',     icon: '◎' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const isOnline     = useOnlineStatus();
  const swUpdate     = useSWUpdate();

  return (
    <div className="app-shell">
      {swUpdate && (
        <div className="update-banner">
          🎉 A new version is available!
          <button onClick={() => window.location.reload()}>Update Now</button>
        </div>
      )}

      <header className="app-header">
        <div className="header-inner">
          <div className="logo">
            <div className="logo-icon">⚡</div>
            <span className="logo-text">React PWA · Exp 3</span>
          </div>
          <div className={`status-badge ${isOnline ? 'online' : 'offline'}`}>
            <span className="status-dot" />
            {isOnline ? 'Online' : 'Offline'}
          </div>
        </div>
      </header>

      <nav style={{ background: 'var(--bg-surface)', borderBottom: '1px solid var(--border)' }}>
        <div className="nav-tabs">
          {TABS.map(({ id, label, icon }) => (
            <button
              key={id}
              className={`nav-tab ${activeTab === id ? 'active' : ''}`}
              onClick={() => setActiveTab(id)}
            >
              <span>{icon}</span>
              {label}
            </button>
          ))}
        </div>
      </nav>

      <main className="main-content">
        {activeTab === 'dashboard' && <DashboardTab isOnline={isOnline} />}
        {activeTab === 'posts'     && <PostsTab isOnline={isOnline} />}
        {activeTab === 'about'     && <AboutTab />}
      </main>
    </div>
  );
}
