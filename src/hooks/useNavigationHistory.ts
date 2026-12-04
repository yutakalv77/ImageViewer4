import { useState, useCallback, useMemo, useRef } from "react";

export function useNavigationHistory() {
  const [backStack, setBackStack] = useState<string[]>([]);
  const [forwardStack, setForwardStack] = useState<string[]>([]);
  const backStackRef = useRef<string[]>([]);
  const forwardStackRef = useRef<string[]>([]);

  const pushToHistory = useCallback((path: string) => {
    const prev = backStackRef.current;
    if (prev.length === 0 || prev[prev.length - 1] !== path) {
      const nextBack = [...prev, path];
      backStackRef.current = nextBack;
      setBackStack(nextBack);
    }
    forwardStackRef.current = [];
    setForwardStack([]);
  }, []);

  const popBack = useCallback((currentPath: string) => {
    const currentBack = backStackRef.current;
    if (currentBack.length === 0) return null;
    const previous = currentBack[currentBack.length - 1];
    const nextBack = currentBack.slice(0, -1);
    backStackRef.current = nextBack;
    setBackStack(nextBack);
    if (currentPath) {
      const nextForward = [...forwardStackRef.current, currentPath];
      forwardStackRef.current = nextForward;
      setForwardStack(nextForward);
    }
    return previous;
  }, []);

  const popForward = useCallback((currentPath: string) => {
    const currentForward = forwardStackRef.current;
    if (currentForward.length === 0) return null;
    const next = currentForward[currentForward.length - 1];
    const nextForward = currentForward.slice(0, -1);
    forwardStackRef.current = nextForward;
    setForwardStack(nextForward);
    if (currentPath) {
      const nextBack = [...backStackRef.current, currentPath];
      backStackRef.current = nextBack;
      setBackStack(nextBack);
    }
    return next;
  }, []);

  return useMemo(() => ({
    backStack,
    forwardStack,
    canGoBack: backStack.length > 0,
    canGoForward: forwardStack.length > 0,
    pushToHistory,
    popBack,
    popForward
  }), [backStack, forwardStack, pushToHistory, popBack, popForward]);
}
