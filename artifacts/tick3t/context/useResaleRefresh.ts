import { useCallback, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';

// Only run while this tab is visible. Recheck immediately after a hosted
// checkout, screen switch or resume, and at the first known deadline.
export function useResaleRefresh(refresh: () => void, deadline: number) {
  const [clock, setClock] = useState(Date.now);
  useFocusEffect(useCallback(() => {
    const tick = () => {
      if (AppState.currentState === 'background' || AppState.currentState === 'inactive') return;
      setClock(Date.now());
      refresh();
    };
    tick();
    const timer = setInterval(tick, 30000);
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') tick(); });
    return () => { clearInterval(timer); subscription.remove(); };
  }, [refresh]));
  useFocusEffect(useCallback(() => {
    if (!Number.isFinite(deadline)) return;
    const timer = setTimeout(() => {
      setClock(Date.now());
      refresh();
    }, Math.max(1, Math.min(2147483647, deadline - Date.now() + 1)));
    return () => clearTimeout(timer);
  }, [deadline, refresh]));
  return Math.max(Date.now(), clock);
}
