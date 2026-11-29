import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import Lenis from 'lenis';
import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { LandingPage } from './pages/Landing';

// G7: /app and /check/:address load lazily so the landing's first chunk
// stays small; the check page (with the ethers helpers) is fetched only
// when the visitor opens it.
const AppPage = lazy(() =>
  import('./pages/AppPage').then((m) => ({ default: m.AppPage })),
);

function AppPageFallback() {
  return (
    <main className="rk-app" id="top">
      <div className="rk-wrap">
        <p>Loading the checker…</p>
      </div>
    </main>
  );
}

const queryClient = new QueryClient();

export default function App() {
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || location.search.includes('nolenis')) return;
    const lenis = new Lenis({ lerp: 0.1 });
    let r = 0;
    const raf = (t: number) => { lenis.raf(t); r = requestAnimationFrame(raf); };
    r = requestAnimationFrame(raf);
    return () => { cancelAnimationFrame(r); lenis.destroy(); };
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <a className="rk-skip" href="#top">Skip to content</a>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route
              path="/app"
              element={
                <Suspense fallback={<AppPageFallback />}>
                  <AppPage />
                </Suspense>
              }
            />
            <Route
              path="/check/:address"
              element={
                <Suspense fallback={<AppPageFallback />}>
                  <AppPage />
                </Suspense>
              }
            />
            <Route path="/about" element={<Navigate to="/" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </QueryClientProvider>
    </MotionConfig>
  );
}
