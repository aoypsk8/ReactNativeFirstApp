import * as ImagePicker from 'expo-image-picker';
import React, {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  forwardRef,
} from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Linking,
  Platform,
  SafeAreaView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  WebView,
  WebViewMessageEvent,
  WebViewNavigation,
} from 'react-native-webview';
import {
  ShouldStartLoadRequest,
  WebViewErrorEvent,
  WebViewHttpErrorEvent,
} from 'react-native-webview/lib/WebViewTypes';

import {
  NetworkType,
  useInternetStability,
} from '../contexts/InternetStabilityContext';

/* ------------------------------------------------------------------ *
 *  React Native port of Flutter's CustomWebView
 *  ----------------------------------------------------------------
 *  Flutter concept                  →  React Native equivalent
 *  ----------------------------------------------------------------
 *  webview_flutter                  →  react-native-webview
 *  WebViewController                →  WebView ref + props
 *  JavaScriptChannel("FlutterBridge") → window.ReactNativeWebView.postMessage
 *  permission_handler               →  expo-image-picker permissions
 *                                       (camera/photo). For mic and full
 *                                       file pickers in WebView, use
 *                                       expo-camera / expo-av in dev builds.
 *  Lottie loading                   →  ActivityIndicator (swap for
 *                                       lottie-react-native if installed)
 *  Provider<InternetStabilityProvider> → InternetStabilityContext
 *  Locales.string(ctx, 'key')       →  STRINGS[key]  (replace with i18n)
 *  Navigator.pop()                  →  props.onClose()
 * ------------------------------------------------------------------ */

// ---------- i18n stub (swap with your own i18n library later) ----------
const STRINGS = {
  open_settings: 'Open Settings',
  camera_permission_required_message:
    'Camera permission is required. Please enable it in Settings.',
  microphone_permission_required_message:
    'Microphone permission is required. Please enable it in Settings.',
  failed_to_initialize_webview: 'Failed to initialize WebView',
  failed_to_load_page: 'Failed to load page',
  no_internet_check_connection: 'No internet. Please check your connection.',
  no_internet: 'No internet',
  internet_not_stable: 'Internet connection is unstable',
  error_loading_page: 'Error loading page',
  retry: 'Retry',
  waiting_for_connection: 'Waiting for connection...',
  auto_reload_when_connected: 'Will auto-reload when connected',
  close: 'Close',
} as const;

const t = (key: keyof typeof STRINGS) => STRINGS[key];

// ---------- Props ----------
export type CustomWebViewHandle = {
  reload: () => void;
  goBack: () => void;
};

export type NavigationDecision = 'navigate' | 'prevent';

export type CustomWebViewProps = {
  initialUrl: string;
  onPageStarted?: (url: string) => void;
  onPageFinished?: (url: string) => void;
  onNavigationRequest?: (url: string) => NavigationDecision;
  /** Custom JS channel: receives whatever the page sends. */
  onJavaScriptMessage?: (msg: string) => void;
  javascriptChannelName?: string;
  /** Called for `EXIT_WEBVIEW` messages or the close button. */
  onClose?: () => void;
};

// ---------- Main component ----------
export const CustomWebView = forwardRef<CustomWebViewHandle, CustomWebViewProps>(
  function CustomWebView(
    {
      initialUrl,
      onPageStarted,
      onPageFinished,
      onNavigationRequest,
      onJavaScriptMessage,
      javascriptChannelName,
      onClose,
    },
    ref,
  ) {
    const webViewRef = useRef<WebView>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [hasError, setHasError] = useState(false);
    const [errorMessage, setErrorMessage] = useState('');
    // Bumping this remounts <WebView> — equivalent to creating a fresh
    // WebViewController in Flutter (and re-clears cache).
    const [reloadKey, setReloadKey] = useState(0);

    const stability = useInternetStability();
    const wasOfflineRef = useRef(false);

    // ---------- Imperative handle (lets parent call reload/goBack) ----------
    useImperativeHandle(ref, () => ({
      reload: () => webViewRef.current?.reload(),
      goBack: () => webViewRef.current?.goBack(),
    }));

    // ---------- Initial permission request (camera + photo library) ----------
    useEffect(() => {
      (async () => {
        try {
          await ImagePicker.requestCameraPermissionsAsync();
          await ImagePicker.requestMediaLibraryPermissionsAsync();
        } catch (e) {
          // Permissions silently fail in Expo Go for some APIs.
          console.warn('[CustomWebView] permission request failed', e);
        }
      })();
    }, []);

    // ---------- Block initial load if we already know we're offline ----------
    useEffect(() => {
      if (stability.isOffline && !hasError) {
        setHasError(true);
        setErrorMessage(t('no_internet_check_connection'));
        setIsLoading(false);
      }
      // We only want this on first render; the auto-reload effect below
      // covers subsequent state transitions.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // ---------- Auto-reload when connection is restored ----------
    useEffect(() => {
      if (wasOfflineRef.current && !stability.isOffline && hasError) {
        const timer = setTimeout(() => {
          if (!stability.isOffline) retry();
        }, 500);
        wasOfflineRef.current = stability.isOffline;
        return () => clearTimeout(timer);
      }
      wasOfflineRef.current = stability.isOffline;
      return undefined;
    }, [stability.isOffline, hasError]);

    // ---------- Hardware back button (Android) ----------
    useEffect(() => {
      if (Platform.OS !== 'android') return;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (hasError) {
          onClose?.();
          return true;
        }
        webViewRef.current?.goBack();
        return true;
      });
      return () => sub.remove();
    }, [hasError, onClose]);

    // ---------- Helpers ----------
    const setError = useCallback((message: string) => {
      setHasError(true);
      setIsLoading(false);
      setErrorMessage(message);
    }, []);

    const retry = useCallback(() => {
      setIsLoading(true);
      setHasError(false);
      setErrorMessage('');
      setReloadKey((k) => k + 1);
    }, []);

    // ---------- Permission dialog → open Settings ----------
    const promptForSettings = useCallback((messageKey: keyof typeof STRINGS) => {
      Alert.alert(
        t('no_internet') /* generic title */,
        t(messageKey),
        [
          { text: t('close'), style: 'cancel' },
          { text: t('open_settings'), onPress: () => Linking.openSettings() },
        ],
        { cancelable: true },
      );
    }, []);

    // ---------- Message bridge (FlutterBridge equivalent) ----------
    const handleMessage = useCallback(
      (event: WebViewMessageEvent) => {
        const data = event.nativeEvent.data;

        // Forward to the user-provided channel callback
        if (javascriptChannelName && onJavaScriptMessage) {
          onJavaScriptMessage(data);
        }

        // EXIT_WEBVIEW: close the screen
        if (data === 'EXIT_WEBVIEW') {
          onClose?.();
          return;
        }

        // JSON payload from web
        if (data.startsWith('{')) {
          try {
            const json = JSON.parse(data);
            if (json.status === 'success') {
              console.log('[CustomWebView] Customer Info:', json.customerInfo);
            }
          } catch (e) {
            console.error('[CustomWebView] JSON parse error:', e);
          }
        }
      },
      [javascriptChannelName, onJavaScriptMessage, onClose],
    );

    // ---------- Navigation gating ----------
    const handleShouldStartLoad = useCallback(
      (req: ShouldStartLoadRequest) => {
        if (!onNavigationRequest) return true;
        return onNavigationRequest(req.url) === 'navigate';
      },
      [onNavigationRequest],
    );

    const handleLoadStart = useCallback(
      (e: { nativeEvent: WebViewNavigation }) => {
        setIsLoading(true);
        setHasError(false);
        onPageStarted?.(e.nativeEvent.url);
      },
      [onPageStarted],
    );

    const handleLoadEnd = useCallback(
      (e: { nativeEvent: WebViewNavigation }) => {
        setIsLoading(false);
        onPageFinished?.(e.nativeEvent.url);
      },
      [onPageFinished],
    );

    const handleError = useCallback(
      (e: WebViewErrorEvent) => {
        const desc = e.nativeEvent.description;
        setError(desc?.length ? desc : t('failed_to_load_page'));
      },
      [setError],
    );

    const handleHttpError = useCallback(
      (e: WebViewHttpErrorEvent) => {
        setError(`HTTP ${e.nativeEvent.statusCode}`);
      },
      [setError],
    );

    // ---------- Injected JavaScript (overscroll fix + bridge polyfill) ----------
    const injectedJavaScript = `
      (function() {
        try {
          document.body.style.overflow = 'auto';
          document.body.style.webkitOverflowScrolling = 'touch';
          document.documentElement.style.overflow = 'auto';
          document.documentElement.style.webkitOverflowScrolling = 'touch';

          var style = document.createElement('style');
          style.textContent =
            'html, body { overscroll-behavior: none !important; -webkit-overflow-scrolling: touch; }' +
            '* { -webkit-tap-highlight-color: transparent; }';
          document.head.appendChild(style);

          // FlutterBridge → ReactNativeWebView polyfill so existing web
          // code calling window.FlutterBridge.postMessage(...) keeps working.
          window.FlutterBridge = {
            postMessage: function(msg) {
              window.ReactNativeWebView.postMessage(String(msg));
            }
          };
          ${
            javascriptChannelName
              ? `window.${javascriptChannelName} = {
                   postMessage: function(msg) {
                     window.ReactNativeWebView.postMessage(String(msg));
                   }
                 };`
              : ''
          }
        } catch (e) { /* ignore */ }
        true; // note: required for iOS
      })();
    `;

    // ---------- Render ----------
    return (
      <SafeAreaView style={styles.container}>
        {hasError ? (
          <ErrorScreen
            errorMessage={errorMessage}
            isOffline={stability.isOffline}
            isConnectionPoor={stability.isConnectionPoor}
            isStatusUnknown={stability.isStatusUnknown}
            latencyMs={stability.latencyMs}
            networkType={stability.networkType}
            onRetry={retry}
            onClose={onClose}
          />
        ) : (
          <>
            <WebView
              key={reloadKey}
              ref={webViewRef}
              source={{ uri: initialUrl }}
              style={styles.webview}
              originWhitelist={['*']}
              javaScriptEnabled
              domStorageEnabled
              allowsInlineMediaPlayback
              mediaPlaybackRequiresUserAction={false}
              mixedContentMode="always"
              scrollEnabled
              bounces={false}
              startInLoadingState={false}
              cacheEnabled={false}
              incognito
              setSupportMultipleWindows={false}
              allowsBackForwardNavigationGestures
              injectedJavaScript={injectedJavaScript}
              onMessage={handleMessage}
              onShouldStartLoadWithRequest={handleShouldStartLoad}
              onLoadStart={handleLoadStart}
              onLoadEnd={handleLoadEnd}
              onError={handleError}
              onHttpError={handleHttpError}
              // iOS hint to prevent zoom on focus, similar to enableZoom(false)
              scalesPageToFit={false}
              // === Camera / Microphone permissions ===
              // iOS 15+: 'grant' = the WebView is allowed to use cam/mic if
              // the app already has the OS permission (NSCameraUsageDescription
              // is shown by the system). Use 'prompt' for stricter UX.
              mediaCapturePermissionGrantType="grantIfSameHostElsePrompt"
              // Android: WebChromeClient.onPermissionRequest. We pre-request
              // OS permissions on the Home screen before opening the WebView,
              // so when the page calls getUserMedia() we can grant directly.
              // The exact API location (event vs event.nativeEvent) varies by
              // RN-WebView version, so we look for both.
              onPermissionRequest={(event: any) => {
                const grant = event?.grant ?? event?.nativeEvent?.grant;
                const deny = event?.deny ?? event?.nativeEvent?.deny;
                const resources: string[] =
                  event?.resources ?? event?.nativeEvent?.resources ?? [];
                console.log('[CustomWebView] WebView asking for:', resources);
                if (typeof grant === 'function') grant(resources);
                else if (typeof deny === 'function') deny();
              }}
              // Allow geolocation requests from web content (iOS only flag).
              geolocationEnabled
              // Make file inputs in the page work on Android via the native
              // chooser. iOS handles <input type="file"> natively.
              allowFileAccess
              allowsFullscreenVideo
            />
            {isLoading && <LoadingWidget />}
            {/* Tiny banner you can swap for your full GlobalConnectionStatusBanner */}
            {stability.isOffline && (
              <View style={styles.offlineBanner}>
                <Text style={styles.offlineBannerText}>{t('no_internet')}</Text>
              </View>
            )}
          </>
        )}
      </SafeAreaView>
    );
  },
);

// =====================================================================
// Sub-components
// =====================================================================

const LoadingWidget = () => (
  <View style={styles.loadingOverlay} pointerEvents="none">
    <ActivityIndicator size="large" color="#274824" />
  </View>
);

type ErrorScreenProps = {
  errorMessage: string;
  isOffline: boolean;
  isConnectionPoor: boolean;
  isStatusUnknown: boolean;
  latencyMs: number;
  networkType: NetworkType;
  onRetry: () => void;
  onClose?: () => void;
};

const ErrorScreen: React.FC<ErrorScreenProps> = ({
  errorMessage,
  isOffline,
  isConnectionPoor,
  isStatusUnknown,
  latencyMs,
  networkType,
  onRetry,
  onClose,
}) => {
  const canRetry = !isOffline && !isStatusUnknown;

  const title = isOffline
    ? t('no_internet')
    : isConnectionPoor
      ? t('internet_not_stable')
      : t('error_loading_page');

  const iconColor = isOffline || isConnectionPoor ? '#FF9800' : '#F44336';
  const iconLabel = isOffline ? '⚡' : isConnectionPoor ? '📶' : '⚠';

  return (
    <View style={styles.errorRoot}>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={t('close')}
        onPress={onClose}
        style={styles.errorClose}
      >
        <Text style={styles.errorCloseText}>✕</Text>
      </TouchableOpacity>

      <View style={styles.errorBody}>
        <Text style={[styles.errorIcon, { color: iconColor }]}>{iconLabel}</Text>
        <Text style={styles.errorTitle}>{title}</Text>
        <Text style={styles.errorMessage}>{errorMessage}</Text>

        <ConnectionInfo latencyMs={latencyMs} networkType={networkType} />

        <TouchableOpacity
          disabled={!canRetry}
          onPress={onRetry}
          style={[
            styles.retryBtn,
            !canRetry && styles.retryBtnDisabled,
          ]}
        >
          <Text style={styles.retryBtnText}>
            {canRetry ? t('retry') : t('waiting_for_connection')}
          </Text>
        </TouchableOpacity>

        {!canRetry && (
          <Text style={styles.autoReloadHint}>
            {t('auto_reload_when_connected')}
          </Text>
        )}
      </View>
    </View>
  );
};

const ConnectionInfo: React.FC<{
  latencyMs: number;
  networkType: NetworkType;
}> = ({ latencyMs, networkType }) => {
  const parts: string[] = [];
  if (latencyMs > 0) parts.push(`Latency: ${latencyMs}ms`);
  if (networkType !== 'unknown' && networkType !== 'none') {
    parts.push(`Network: ${prettyNetworkName(networkType)}`);
  }
  if (parts.length === 0) return null;
  return <Text style={styles.connectionInfo}>{parts.join(' • ')}</Text>;
};

const prettyNetworkName = (t: NetworkType) =>
  ({
    wifi: 'WiFi',
    mobile: 'Mobile Data',
    ethernet: 'Ethernet',
    vpn: 'VPN',
    bluetooth: 'Bluetooth',
    other: 'Other',
    none: 'No Network',
    unknown: 'Unknown',
  })[t];

// =====================================================================
// Styles
// =====================================================================

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  webview: { flex: 1, backgroundColor: 'transparent' },

  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.4)',
  },

  offlineBanner: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingVertical: 8,
    backgroundColor: '#F44336',
  },
  offlineBannerText: {
    color: 'white',
    textAlign: 'center',
    fontWeight: '600',
    fontSize: 13,
  },

  errorRoot: {
    flex: 1,
    backgroundColor: '#1a1a1a',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  errorClose: {
    position: 'absolute',
    top: 16,
    right: 16,
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.4)',
    zIndex: 10,
  },
  errorCloseText: { color: 'white', fontSize: 18 },
  errorBody: { alignItems: 'center', maxWidth: 320 },
  errorIcon: { fontSize: 44, marginBottom: 12 },
  errorTitle: {
    color: 'white',
    fontSize: 18,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 8,
  },
  errorMessage: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 12,
  },
  connectionInfo: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 12,
    textAlign: 'center',
    marginBottom: 16,
  },
  retryBtn: {
    backgroundColor: 'white',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
    marginTop: 8,
  },
  retryBtnDisabled: { backgroundColor: '#888' },
  retryBtnText: {
    color: '#274824',
    fontWeight: '600',
    fontSize: 14,
  },
  autoReloadHint: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 12,
    marginTop: 12,
    textAlign: 'center',
  },
});
