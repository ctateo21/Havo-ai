import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { loadPushToken, savePushToken } from "./storage";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function registerForPushNotifications(): Promise<{ token: string | null; status: string }> {
  if (Platform.OS === "web") {
    return { token: null, status: "Push notifications run on a device, not Expo web." };
  }
  if (!Device.isDevice && Platform.OS !== "ios") {
    // Simulators can still receive local notifications.
  }
  const existing = await Notifications.getPermissionsAsync();
  let status = existing.status;
  if (status !== "granted") {
    const asked = await Notifications.requestPermissionsAsync();
    status = asked.status;
  }
  if (status !== "granted") {
    return { token: null, status: "Notification permission was not granted." };
  }
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("rate-drops", {
      name: "Rate-drop alerts",
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  try {
    const token = (await Notifications.getExpoPushTokenAsync()).data;
    await savePushToken(token);
    return { token, status: "Registered for future rate-drop alerts." };
  } catch (error) {
    const stored = await loadPushToken();
    return {
      token: stored,
      status:
        error instanceof Error
          ? `Local notifications are ready. Remote push needs an Expo project ID: ${error.message}`
          : "Local notifications are ready. Remote push needs an Expo project ID.",
    };
  }
}

export async function sendTestRateDropNotification(address?: string) {
  await Notifications.scheduleNotificationAsync({
    content: {
      title: "Havo rate check",
      body: address
        ? `Test alert for ${address}. Live rate-drop alerts will use this path.`
        : "Test alert. Live rate-drop alerts for saved homes will use this path.",
      data: { type: "rate-drop-test" },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: 2,
    },
  });
}
