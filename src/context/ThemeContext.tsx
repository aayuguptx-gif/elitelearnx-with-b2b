import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import ThemeTransitionOverlay, { TransitionOrigin } from '../components/ThemeTransitionOverlay';

export type ThemeMode = 'light' | 'dark';

interface ThemeContextType {
  theme: ThemeMode;
  toggleTheme: (origin?: TransitionOrigin | React.MouseEvent | MouseEvent) => void;
  setTheme: (theme: ThemeMode, origin?: TransitionOrigin) => void;
  isTransitioning: boolean;
}

const ThemeContext = createContext<ThemeContextType>({
  theme: 'light',
  toggleTheme: () => {},
  setTheme: () => {},
  isTransitioning: false,
});

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('elitelearnx_theme');
        if (saved === 'dark' || saved === 'light') {
          return saved;
        }
      } catch (e) {
        console.error('Failed to read theme from localStorage:', e);
      }
    }
    return 'light';
  });

  const [transitionState, setTransitionState] = useState<{
    active: boolean;
    targetTheme: ThemeMode | null;
    origin: TransitionOrigin | null;
  }>({
    active: false,
    targetTheme: null,
    origin: null,
  });

  const isTransitioningRef = useRef(false);

  // Synchronize DOM root attributes and CSS variables with current theme
  const applyThemeToDOM = useCallback((themeMode: ThemeMode) => {
    const root = document.documentElement;
    if (themeMode === 'dark') {
      root.classList.add('dark');
      root.setAttribute('data-theme', 'dark');
      root.style.backgroundColor = '#181818';
      root.style.color = '#FFFFFF';
    } else {
      root.classList.remove('dark');
      root.setAttribute('data-theme', 'light');
      root.style.backgroundColor = '#F7F2E9';
      root.style.color = '#171613';
    }
    try {
      localStorage.setItem('elitelearnx_theme', themeMode);
    } catch (e) {
      console.error('Failed to save theme to localStorage:', e);
    }
  }, []);

  // Initial mount synchronization
  useEffect(() => {
    applyThemeToDOM(theme);
  }, []);

  // Parse origin from coordinates, mouse event, or default fallback
  const extractOrigin = (
    origin?: TransitionOrigin | React.MouseEvent | MouseEvent
  ): TransitionOrigin => {
    if (origin && 'clientX' in origin && typeof origin.clientX === 'number') {
      return { x: origin.clientX, y: origin.clientY };
    }
    if (origin && 'x' in origin && typeof (origin as TransitionOrigin).x === 'number') {
      const coord = origin as TransitionOrigin;
      return { x: coord.x, y: coord.y };
    }
    if (typeof window !== 'undefined') {
      return {
        x: window.innerWidth * 0.85,
        y: 36,
      };
    }
    return { x: 500, y: 36 };
  };

  const startThemeTransition = useCallback(
    (nextTheme: ThemeMode, originParam?: TransitionOrigin | React.MouseEvent | MouseEvent) => {
      // Ignore if already the same theme or transition is in progress
      if (nextTheme === theme || isTransitioningRef.current) {
        return;
      }

      // Check user preference for reduced motion
      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (prefersReducedMotion) {
        setThemeState(nextTheme);
        applyThemeToDOM(nextTheme);
        return;
      }

      const origin = extractOrigin(originParam);
      isTransitioningRef.current = true;

      setTransitionState({
        active: true,
        targetTheme: nextTheme,
        origin,
      });
    },
    [theme, applyThemeToDOM]
  );

  const toggleTheme = useCallback(
    (origin?: TransitionOrigin | React.MouseEvent | MouseEvent) => {
      if (isTransitioningRef.current) return;
      const nextTheme: ThemeMode = theme === 'dark' ? 'light' : 'dark';
      startThemeTransition(nextTheme, origin);
    },
    [theme, startThemeTransition]
  );

  const setTheme = useCallback(
    (newTheme: ThemeMode, origin?: TransitionOrigin) => {
      startThemeTransition(newTheme, origin);
    },
    [startThemeTransition]
  );

  // Called at exact synchronization point (t = 540ms on meteor, 520ms on sunrise)
  const handleCommitTheme = useCallback(() => {
    if (!transitionState.targetTheme) return;
    const target = transitionState.targetTheme;
    setThemeState(target);
    applyThemeToDOM(target);
  }, [transitionState.targetTheme, applyThemeToDOM]);

  // Called when transition animation completely finishes
  const handleCompleteTransition = useCallback(() => {
    isTransitioningRef.current = false;
    setTransitionState({
      active: false,
      targetTheme: null,
      origin: null,
    });
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        toggleTheme,
        setTheme,
        isTransitioning: transitionState.active,
      }}
    >
      {children}
      <ThemeTransitionOverlay
        active={transitionState.active}
        targetTheme={transitionState.targetTheme}
        origin={transitionState.origin}
        onCommitTheme={handleCommitTheme}
        onComplete={handleCompleteTransition}
      />
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
