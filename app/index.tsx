import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import React from "react";
import {
  Alert,
  Linking,
  Platform,
  SafeAreaView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

export default function HomeScreen() {
  const router = useRouter();

  const ensurePermissions = async (): Promise<boolean> => {
    const cam = await ImagePicker.requestCameraPermissionsAsync();
    if (!cam.granted) {
      return showSettingsAlert(
        "Camera permission needed",
        "Please enable camera access in Settings to continue.",
      );
    }
    const lib = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!lib.granted) {
      return showSettingsAlert(
        "Photo permission needed",
        "Please enable photo library access in Settings to continue.",
      );
    }
    return true;
  };

  const showSettingsAlert = (title: string, message: string): boolean => {
    Alert.alert(title, message, [
      { text: "Cancel", style: "cancel" },
      { text: "Open Settings", onPress: () => Linking.openSettings() },
    ]);
    return false;
  };

  const OAS_BASE_URL = "https://ibcorptest.iblaos.com/oas/";
  const OAS_TOKEN =
    "eyJhbGciOiJIUzUxMiJ9.eyJzdWIiOiJJQjEwMDAwMTM4MjY4ODc2OX4yNjRBQkQ0NUQyNEExRTQ1QzcwRUIyNzA3RUU5MjczNH5jNDkxNDAzZWRiMzJkNGQwM2UyMmE5ZjQzMDNmMzI4YjBmMzViMDQ3NTc1MDk3MzYxZTczZGE2MDRlNX5JQkNPT0x-SUJDT09Mfn41NmZhNWMxNy03M2VlLTQzZDUtOGUyZC1lZjNlNDk4NmI1NzgiLCJpYXQiOjE3Nzg3MjEwNjMsImV4cCI6MTc3ODc2NDI2MywianRpIjoiNTAzOTU5ZDYtOGQyNC00NWIyLTg1YmItOTkyZGZjY2RmNmEwIn0.7mSUAaiILTf-Q07b7us-22FnCmlXXrkEgyoePWGia_dc7n3V9I8ONlFmuutlNAosjPHFUPwyyff5v9z1Mp9L4Q";
  const OAS_LANG = "lo";

  function buildOasUrl(): string {
    const q = new URLSearchParams({ token: OAS_TOKEN, lang: OAS_LANG });
    return `${OAS_BASE_URL}?${q.toString()}`;
  }
  const openWebView = async () => {
    const ok = await ensurePermissions();
    if (!ok) return;
    const target = buildOasUrl();
    console.log("target", target);
    router.push({ pathname: "/webview", params: { url: target } });
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <Text style={styles.title}>MyFirstApp</Text>
        <Text style={styles.subtitle}>
          Tap the button to open the in-app browser.
        </Text>

        <TouchableOpacity
          style={styles.button}
          onPress={openWebView}
          activeOpacity={0.8}
        >
          <Text style={styles.buttonText}>Open WebView</Text>
        </TouchableOpacity>

        <Text style={styles.hint}>
          {Platform.OS === "ios"
            ? "iOS Simulator note: camera hardware is not available on the simulator. Permission dialogs work, but getUserMedia() will not return a real video stream. Test on a real device for full camera."
            : "On Android the WebView will ask for camera/mic permission the first time the web page requests it."}
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#fff" },
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    gap: 16,
  },
  title: { fontSize: 32, fontWeight: "700", color: "#222" },
  subtitle: {
    fontSize: 15,
    color: "#666",
    textAlign: "center",
    marginBottom: 16,
  },
  button: {
    backgroundColor: "#274824",
    paddingHorizontal: 32,
    paddingVertical: 14,
    borderRadius: 10,
    minWidth: 220,
    alignItems: "center",
  },
  buttonText: {
    color: "white",
    fontSize: 16,
    fontWeight: "600",
  },
  hint: {
    marginTop: 32,
    fontSize: 12,
    color: "#999",
    textAlign: "center",
    lineHeight: 18,
  },
});
