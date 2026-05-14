import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';

import { CustomWebView } from '@/components/CustomWebView';

/**
 * Demo route: open with router.push('/webview?url=https://example.com')
 * or just navigate to /webview to load the default URL.
 */
export default function WebViewScreen() {
  const router = useRouter();
  const { url } = useLocalSearchParams<{ url?: string }>();

  const initialUrl = url ?? 'https://expo.dev';

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <CustomWebView
        initialUrl={initialUrl}
        onClose={() => router.back()}
        onPageStarted={(u) => console.log('[WebView] started:', u)}
        onPageFinished={(u) => console.log('[WebView] finished:', u)}
        onNavigationRequest={(u) => {
          // Example: block navigating to external auth pages
          // if (u.includes('auth.example.com')) return 'prevent';
          console.log('[WebView] requesting:', u);
          return 'navigate';
        }}
        javascriptChannelName="AppBridge"
        onJavaScriptMessage={(msg) => {
          console.log('[WebView] JS message:', msg);
        }}
      />
    </>
  );
}
