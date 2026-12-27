import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';

const CHANNEL_ID = 'felis-catus-chat';

// Show notifications nicely even while app is open
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

let configured = false;

export async function initNotifications() {
  if (configured) return true;
  configured = true;

  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: 'Felis Catus',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 220, 140, 220],
        lightColor: '#C96F53',
      });
    }

    const { status: existing } = await Notifications.getPermissionsAsync();
    let finalStatus = existing;
    if (existing !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    return finalStatus === 'granted';
  } catch (_err) {
    return false;
  }
}

export async function getExpoPushToken() {
  try {
    const granted = await initNotifications();
    if (!granted) return null;

    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ||
      Constants.easConfig?.projectId;
    if (!projectId) return null;

    const result = await Notifications.getExpoPushTokenAsync({ projectId });
    return result?.data || null;
  } catch (_err) {
    // Gracefully returns null inside Expo Go on Android where remote push is disabled
    return null;
  }
}

export async function notifyIncoming({ title = 'Felis Catus', body = 'New message' }) {
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: true,
        ...(Platform.OS === 'android' ? { channelId: CHANNEL_ID } : {}),
      },
      trigger: null,
    });
  } catch (_err) {
    // Gracefully skip if permissions denied or unavailable
  }
}
