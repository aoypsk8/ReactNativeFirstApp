import NetInfo, { NetInfoState } from '@react-native-community/netinfo';
import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';

/**
 * React Native equivalent of Flutter's InternetStabilityProvider.
 *
 * Tracks:
 *   - isOffline:         no network or internet unreachable
 *   - isConnectionPoor:  high latency / unstable
 *   - isStatusUnknown:   we haven't determined connectivity yet
 *   - latencyMs:         last measured round-trip in ms
 *   - networkType:       wifi / mobile / ethernet / ...
 */

export type NetworkType =
  | 'wifi'
  | 'mobile'
  | 'ethernet'
  | 'vpn'
  | 'bluetooth'
  | 'other'
  | 'none'
  | 'unknown';

export type InternetStabilityValue = {
  isOffline: boolean;
  isConnectionPoor: boolean;
  isStatusUnknown: boolean;
  latencyMs: number;
  networkType: NetworkType;
};

const defaultValue: InternetStabilityValue = {
  isOffline: false,
  isConnectionPoor: false,
  isStatusUnknown: true,
  latencyMs: 0,
  networkType: 'unknown',
};

const InternetStabilityContext =
  createContext<InternetStabilityValue>(defaultValue);

export const useInternetStability = () => useContext(InternetStabilityContext);

function mapNetworkType(type: string | null | undefined): NetworkType {
  switch (type) {
    case 'wifi':
      return 'wifi';
    case 'cellular':
      return 'mobile';
    case 'ethernet':
      return 'ethernet';
    case 'vpn':
      return 'vpn';
    case 'bluetooth':
      return 'bluetooth';
    case 'none':
      return 'none';
    case 'unknown':
    case null:
    case undefined:
      return 'unknown';
    default:
      return 'other';
  }
}

const LATENCY_POLL_MS = 10_000;
const LATENCY_POOR_THRESHOLD_MS = 2_000;
const LATENCY_PROBE_URL = 'https://www.google.com/generate_204';

export const InternetStabilityProvider: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {
  const [state, setState] = useState<InternetStabilityValue>(defaultValue);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;

    // Connectivity changes
    const unsubscribe = NetInfo.addEventListener((net: NetInfoState) => {
      if (!mountedRef.current) return;
      const isOffline =
        net.isConnected === false || net.isInternetReachable === false;
      const isStatusUnknown = net.isConnected === null;
      const networkType = mapNetworkType(net.type);
      setState((prev) => ({
        ...prev,
        isOffline,
        isStatusUnknown,
        networkType,
      }));
    });

    // Lightweight latency probe (similar to Flutter's stability service)
    const probe = async () => {
      const started = Date.now();
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        await fetch(LATENCY_PROBE_URL, {
          method: 'HEAD',
          signal: controller.signal,
        });
        clearTimeout(timeout);
        const latency = Date.now() - started;
        if (!mountedRef.current) return;
        setState((prev) => ({
          ...prev,
          latencyMs: latency,
          isConnectionPoor: latency > LATENCY_POOR_THRESHOLD_MS,
        }));
      } catch {
        if (!mountedRef.current) return;
        setState((prev) => ({ ...prev, isConnectionPoor: true }));
      }
    };

    probe();
    const interval = setInterval(probe, LATENCY_POLL_MS);

    return () => {
      mountedRef.current = false;
      unsubscribe();
      clearInterval(interval);
    };
  }, []);

  return (
    <InternetStabilityContext.Provider value={state}>
      {children}
    </InternetStabilityContext.Provider>
  );
};
