import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Modal,
  Pressable,
  Alert,
  Animated,
  Image,
  ImageBackground,
  ActivityIndicator,
  AppState,
  Keyboard,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Ionicons } from '@expo/vector-icons';

import AvatarBadge from '../components/AvatarBadge';
import CatMark from '../components/CatMark';
import MessageBubble from '../components/MessageBubble';
import MoodPickerModal from '../components/MoodPickerModal';
import RoomInfoModal from '../components/RoomInfoModal';
import {
  REACTIONS,
  getMoodMeta,
  formatLastSeen,
  formatDayLabel,
} from '../constants/theme';
import { api } from '../services/api';
import { encryptMessage, decryptMessage } from '../services/crypto';
import { connectSocket, disconnectSocket } from '../services/socket';
import { loadChatBg, saveChatBg } from '../services/storage';
import { playSound } from '../services/sounds';
import { notifyIncoming } from '../services/notifications';

export default function ChatScreen({
  theme,
  themeMode,
  session,
  hasPin,
  onCycleTheme,
  onTogglePin,
  onChangeServerUrl,
  onSessionDestroyed,
  onLogout,
  onBack,
  onUpdateRoomState,
}) {
  const { token, secretKey, serverUrl } = session;
  const [room, setRoom] = useState(session.room);
  const [me, setMe] = useState(session.me);
  const [partner, setPartner] = useState(session.partner);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState(null);
  const [selectedMessage, setSelectedMessage] = useState(null);
  const [showMoodPicker, setShowMoodPicker] = useState(false);
  const [showRoomInfo, setShowRoomInfo] = useState(false);
  const [showAttachSheet, setShowAttachSheet] = useState(false);
  const [previewImageUri, setPreviewImageUri] = useState(null);
  const [previewImageMeta, setPreviewImageMeta] = useState(null);
  const [chatBgUri, setChatBgUri] = useState(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [connectionState, setConnectionState] = useState('connecting'); // 'connected' | 'connecting'
  const [nudgeBanner, setNudgeBanner] = useState(null);

  const socketRef = useRef(null);
  const flatListRef = useRef(null);
  const typingTimerRef = useRef(null);
  const isTypingSentRef = useRef(false);
  const bannerAnim = useRef(new Animated.Value(0)).current;

  const hydrateMessage = useCallback(
    (raw) => {
      const dec = decryptMessage(raw.encryptedPayload, secretKey);
      return {
        ...raw,
        text: dec.text,
        type: dec.type || 'text',
        file: dec.file || null,
        replyPreview: dec.replyPreview || null,
        decryptError: dec.error,
        pending: false,
      };
    },
    [secretKey]
  );

  const showToastBanner = useCallback(
    (text) => {
      setNudgeBanner(text);
      bannerAnim.setValue(0);
      Animated.sequence([
        Animated.timing(bannerAnim, { toValue: 1, duration: 220, useNativeDriver: true }),
        Animated.delay(2400),
        Animated.timing(bannerAnim, { toValue: 0, duration: 220, useNativeDriver: true }),
      ]).start(() => setNudgeBanner(null));
    },
    [bannerAnim]
  );

  // Fetch room snapshot + encrypted history
  const refreshData = useCallback(async () => {
    try {
      const [snapshot, hist] = await Promise.all([
        api.getMyRoom(serverUrl, token),
        api.getMessages(serverUrl, token, 100),
      ]);
      setRoom(snapshot.room);
      setMe(snapshot.me);
      setPartner(snapshot.partner);
      onUpdateRoomState({ room: snapshot.room, me: snapshot.me, partner: snapshot.partner });

      const decrypted = (hist.messages || []).map(hydrateMessage);
      setMessages(decrypted);

      if (socketRef.current?.connected) {
        socketRef.current.emit('message:read');
      }
    } catch (err) {
      if (err.status === 401) {
        Alert.alert('Room unavailable', 'This private room was closed or your session expired.');
        onSessionDestroyed();
      }
    }
  }, [serverUrl, token, hydrateMessage, onSessionDestroyed, onUpdateRoomState]);

  useEffect(() => {
    refreshData();
    loadChatBg().then((saved) => {
      if (saved) setChatBgUri(saved);
    });
  }, [refreshData]);

  // Track exact keyboard height so the input bar ALWAYS sits right above the keyboard on Android & iOS
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, (e) => {
      const h = e?.endCoordinates?.height || 0;
      setKeyboardHeight(h);
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 100);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  // Connect Socket.IO
  useEffect(() => {
    const socket = connectSocket(serverUrl, token);
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnectionState('connected');
      socket.emit('message:read');
      refreshData();
    });

    socket.on('disconnect', () => {
      setConnectionState('connecting');
    });

    socket.on('connect_error', () => {
      setConnectionState('connecting');
    });

    socket.on('partner:joined', ({ partner: joinedPartner }) => {
      setPartner(joinedPartner);
      setRoom((prev) => (prev ? { ...prev, memberCount: 2, isFull: true } : prev));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showToastBanner(`🐾 ${joinedPartner.displayName} joined your private space`);
    });

    socket.on('partner:left', ({ memberId }) => {
      setPartner((prev) => (prev && prev.id === memberId ? null : prev));
      setPartnerTyping(false);
      setRoom((prev) => (prev ? { ...prev, memberCount: 1, isFull: false } : prev));
      showToastBanner('Your partner logged out (slot is now open)');
    });

    socket.on('presence:update', ({ memberId, online, lastSeenAt }) => {
      setPartner((prev) => {
        if (!prev || prev.id !== memberId) return prev;
        return { ...prev, online, lastSeenAt };
      });
    });

    socket.on('typing:update', ({ memberId, isTyping }) => {
      if (memberId !== me?.id) {
        setPartnerTyping(Boolean(isTyping));
      }
    });

    socket.on('mood:update', ({ memberId, mood }) => {
      setMe((prev) => (prev && prev.id === memberId ? { ...prev, mood } : prev));
      setPartner((prev) => (prev && prev.id === memberId ? { ...prev, mood } : prev));
    });

    socket.on('profile:update', ({ member }) => {
      if (!member) return;
      setMe((prev) => (prev && prev.id === member.id ? { ...prev, ...member } : prev));
      setPartner((prev) => (prev && prev.id === member.id ? { ...prev, ...member } : prev));
    });

    socket.on('room:settings', ({ room: updatedRoom }) => {
      setRoom((prev) => (prev ? { ...prev, ...updatedRoom } : updatedRoom));
    });

    socket.on('message:new', (rawMsg) => {
      const hydrated = hydrateMessage(rawMsg);
      setMessages((prev) => {
        const idx = prev.findIndex(
          (m) => m.id === hydrated.id || (rawMsg.clientId && m.clientId === rawMsg.clientId)
        );
        if (idx !== -1) {
          const copy = [...prev];
          copy[idx] = hydrated;
          return copy;
        }
        return [...prev, hydrated];
      });

      if (rawMsg.senderId !== me?.id) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        playSound('purr');
        socket.emit('message:read');

        if (AppState.currentState !== 'active') {
          const preview =
            hydrated.type === 'image'
              ? 'Sent a photo'
              : hydrated.type === 'file'
                ? `Sent a file: ${hydrated.file?.name || 'Attachment'}`
                : 'New encrypted message';
          notifyIncoming({
            title: partner?.displayName || 'Felis Catus',
            body: preview,
          });
        }
      }
    });

    socket.on('message:read', ({ messageIds, readAt }) => {
      const idSet = new Set(messageIds || []);
      setMessages((prev) =>
        prev.map((m) => (idSet.has(m.id) ? { ...m, readAt } : m))
      );
    });

    socket.on('message:reaction', ({ messageId, reactions }) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, reactions } : m))
      );
    });

    socket.on('message:deleted', ({ messageId }) => {
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
    });

    socket.on('nudge:receive', ({ kind }) => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      playSound('meow');
      const senderName = partner?.displayName || 'Your partner';
      const bannerText =
        kind === 'purr'
          ? `🤍 ${senderName} is thinking of you`
          : `🐾 Meow! ${senderName} nudged you`;
      showToastBanner(bannerText);
      notifyIncoming({
        title: senderName,
        body: kind === 'purr' ? '🤍 Thinking of you' : '🐾 Meow! Nudged you',
      });
    });

    socket.on('room:wiped', () => {
      setMessages([]);
      showToastBanner('🧹 Chat history was cleared for both of you');
    });

    socket.on('room:destroyed', () => {
      Alert.alert('Room destroyed', 'This private room has been permanently deleted.');
      onSessionDestroyed();
    });

    return () => {
      disconnectSocket();
      socketRef.current = null;
    };
  }, [serverUrl, token, me?.id, partner?.displayName, hydrateMessage, refreshData, showToastBanner, onSessionDestroyed]);

  // Typing debounce
  const handleChangeText = (text) => {
    setDraft(text);
    const socket = socketRef.current;
    if (!socket?.connected) return;

    if (text.trim().length > 0 && !isTypingSentRef.current) {
      isTypingSentRef.current = true;
      socket.emit('typing:start');
    }
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      if (isTypingSentRef.current) {
        isTypingSentRef.current = false;
        socket.emit('typing:stop');
      }
    }, 1500);
  };

  const handleSend = async () => {
    const text = draft.trim();
    if (!text) return;

    const clientId = `c_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const replyPreview = replyTo
      ? {
          isMine: replyTo.senderId === me?.id,
          text: replyTo.text.slice(0, 90),
        }
      : null;

    setDraft('');
    setReplyTo(null);
    if (isTypingSentRef.current && socketRef.current) {
      isTypingSentRef.current = false;
      socketRef.current.emit('typing:stop');
    }

    const optimistic = {
      id: clientId,
      clientId,
      senderId: me?.id,
      text,
      replyPreview,
      reactions: {},
      createdAt: new Date().toISOString(),
      pending: true,
    };
    setMessages((prev) => [...prev, optimistic]);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    playSound('send');

    try {
      const encryptedPayload = await encryptMessage({ text, replyPreview, type: 'text' }, secretKey);
      const socket = socketRef.current;
      if (!socket?.connected) {
        throw new Error('Reconnecting...');
      }
      socket.emit(
        'message:send',
        {
          clientId,
          encryptedPayload,
          replyToId: replyTo?.id || null,
        },
        (ack) => {
          if (ack?.ok && ack.message) {
            const hydrated = hydrateMessage(ack.message);
            setMessages((prev) =>
              prev.map((m) => (m.clientId === clientId ? hydrated : m))
            );
          } else {
            showToastBanner('Could not deliver message — try again');
            setMessages((prev) => prev.filter((m) => m.clientId !== clientId));
          }
        }
      );
    } catch (_err) {
      showToastBanner('Waiting for connection to send...');
      setMessages((prev) => prev.filter((m) => m.clientId !== clientId));
      setDraft(text);
    }
  };

  const handleSendNudge = () => {
    const socket = socketRef.current;
    if (!socket?.connected) return;
    socket.emit('nudge:send', { kind: 'purr' });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    playSound('meow');
    showToastBanner('🤍 Sent a warm nudge');
  };

  const handleUpdateMood = async (moodId) => {
    setShowMoodPicker(false);
    setMe((prev) => (prev ? { ...prev, mood: moodId } : prev));
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    try {
      if (socketRef.current?.connected) {
        socketRef.current.emit('mood:update', { mood: moodId });
      } else {
        await api.updateMood(serverUrl, token, moodId);
      }
    } catch (_err) {
      // Ignore transient error
    }
  };

  const handleReact = (emoji) => {
    const target = selectedMessage;
    setSelectedMessage(null);
    if (!target || target.pending) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    playSound('pop');
    socketRef.current?.emit('message:react', { messageId: target.id, emoji });
  };

  const handleDeleteMessage = () => {
    const target = selectedMessage;
    setSelectedMessage(null);
    if (!target || target.pending || target.senderId !== me?.id) return;
    socketRef.current?.emit('message:delete', { messageId: target.id });
  };

  const handleCopyMessage = async () => {
    const target = selectedMessage;
    setSelectedMessage(null);
    if (!target?.text) return;
    await Clipboard.setStringAsync(target.text);
    showToastBanner('Copied to clipboard');
  };

  const handleChangeTtl = async (ttlSeconds) => {
    try {
      const data = await api.updateSettings(serverUrl, token, { messageTtlSeconds: ttlSeconds });
      setRoom((prev) => (prev ? { ...prev, ...data.room } : data.room));
      Haptics.selectionAsync().catch(() => {});
    } catch (_err) {
      Alert.alert('Error', 'Could not update disappearing timer.');
    }
  };

  const sendEncryptedAttachment = async ({ type, name, mimeType, size, base64 }) => {
    const dataUrl = `data:${mimeType};base64,${base64}`;
    const clientId = `f_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const fileObj = { name, mimeType, size, dataUrl };
    const optimistic = {
      id: clientId,
      clientId,
      senderId: me?.id,
      type,
      text: type === 'image' ? '' : name,
      file: fileObj,
      reactions: {},
      createdAt: new Date().toISOString(),
      pending: true,
    };

    setUploadingFile(true);
    setMessages((prev) => [...prev, optimistic]);
    try {
      const encryptedPayload = await encryptMessage(
        { type, text: type === 'image' ? '' : name, file: fileObj },
        secretKey
      );
      const res = await api.uploadMessage(serverUrl, token, {
        encryptedPayload,
        clientId,
      });
      if (res?.message) {
        const hydrated = hydrateMessage(res.message);
        setMessages((prev) => {
          const exists = prev.some((m) => m.id === hydrated.id);
          if (exists) return prev.filter((m) => m.clientId !== clientId);
          return prev.map((m) => (m.clientId === clientId ? hydrated : m));
        });
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.clientId !== clientId));
      Alert.alert('Upload failed', err.message || 'Could not send file. Try a smaller file.');
    } finally {
      setUploadingFile(false);
    }
  };

  const handlePickPhoto = async () => {
    setShowAttachSheet(false);
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission needed', 'Allow photo library access to share images.');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.45,
        base64: true,
      });
      if (res.canceled || !res.assets?.[0]?.base64) return;
      const asset = res.assets[0];
      if (asset.base64.length > 2600000) {
        Alert.alert('Photo too large', 'Please pick a photo smaller than ~1.8 MB.');
        return;
      }
      await sendEncryptedAttachment({
        type: 'image',
        name: asset.fileName || 'photo.jpg',
        mimeType: asset.mimeType || 'image/jpeg',
        size: asset.fileSize || Math.round(asset.base64.length * 0.75),
        base64: asset.base64,
      });
    } catch (_err) {
      Alert.alert('Error', 'Could not open photos.');
    }
  };

  const handlePickFile = async () => {
    setShowAttachSheet(false);
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      if (asset.size && asset.size > 1800000) {
        Alert.alert('File too large', 'Please pick a file under 1.8 MB.');
        return;
      }
      const base64 = await FileSystem.readAsStringAsync(asset.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      if (base64.length > 2600000) {
        Alert.alert('File too large', 'Please pick a file under 1.8 MB.');
        return;
      }
      await sendEncryptedAttachment({
        type: 'file',
        name: asset.name || 'file',
        mimeType: asset.mimeType || 'application/octet-stream',
        size: asset.size || Math.round(base64.length * 0.75),
        base64,
      });
    } catch (_err) {
      Alert.alert('Error', 'Could not read selected file.');
    }
  };

  const handleDownloadAttachment = async (msg) => {
    if (!msg?.file?.dataUrl) return;
    try {
      const base64 = msg.file.dataUrl.split(',')[1];
      if (!base64) {
        Alert.alert('Error', 'File data is unavailable.');
        return;
      }
      const fallbackName = msg.type === 'image' ? `felis_photo_${Date.now()}.jpg` : `felis_file_${Date.now()}`;
      const safeName = (msg.file.name || fallbackName).replace(/[^a-zA-Z0-9._-]/g, '_');
      const targetUri = `${FileSystem.cacheDirectory}${safeName}`;
      await FileSystem.writeAsStringAsync(targetUri, base64, {
        encoding: FileSystem.EncodingType.Base64,
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(targetUri, {
          mimeType: msg.file.mimeType || (msg.type === 'image' ? 'image/jpeg' : 'application/octet-stream'),
          dialogTitle: `Save ${safeName}`,
        });
      } else {
        Alert.alert('Saved', `Saved ${safeName}`);
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (_err) {
      Alert.alert('Error', 'Could not download this file.');
    }
  };

  const handlePressAttachment = async (msg) => {
    if (msg.type === 'image' && msg.file?.dataUrl) {
      setPreviewImageUri(msg.file.dataUrl);
      setPreviewImageMeta(msg);
      return;
    }
    if (msg.type === 'file' && msg.file?.dataUrl) {
      await handleDownloadAttachment(msg);
    }
  };

  const handlePickChatBg = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission needed', 'Allow photo access to set a chat background.');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.65,
      });
      if (res.canceled || !res.assets?.[0]?.uri) return;
      const asset = res.assets[0];
      const targetUri = `${FileSystem.documentDirectory}felis_chat_bg_${Date.now()}.jpg`;
      await FileSystem.copyAsync({ from: asset.uri, to: targetUri });
      // Clean up previous saved wallpaper file if present
      if (chatBgUri && chatBgUri.startsWith(FileSystem.documentDirectory)) {
        FileSystem.deleteAsync(chatBgUri, { idempotent: true }).catch(() => {});
      }
      await saveChatBg(targetUri);
      setChatBgUri(targetUri);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (_err) {
      Alert.alert('Error', 'Could not set chat background.');
    }
  };

  const handleRemoveChatBg = async () => {
    if (chatBgUri && chatBgUri.startsWith(FileSystem.documentDirectory)) {
      FileSystem.deleteAsync(chatBgUri, { idempotent: true }).catch(() => {});
    }
    await saveChatBg(null);
    setChatBgUri(null);
    Haptics.selectionAsync().catch(() => {});
  };

  const handlePickProfilePhoto = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission needed', 'Allow photo access to set your profile picture.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.45,
        base64: true,
      });
      if (result.canceled || !result.assets?.[0]?.base64) return;
      const asset = result.assets[0];
      const mime = asset.mimeType || 'image/jpeg';
      const dataUrl = `data:${mime};base64,${asset.base64}`;
      if (dataUrl.length > 780000) {
        Alert.alert('Image too large', 'Please pick a smaller photo.');
        return;
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      await handleSaveProfile({
        displayName: me?.displayName || 'Me',
        avatar: me?.avatar || 'calico',
        avatarUrl: dataUrl,
      });
    } catch (_err) {
      Alert.alert('Error', 'Could not pick profile image.');
    }
  };

  const handleSaveProfile = async ({ displayName, avatar, avatarUrl }) => {
    try {
      const payload = { displayName, avatar };
      if (avatarUrl !== undefined) payload.avatarUrl = avatarUrl;
      const data = await api.updateProfile(serverUrl, token, payload);
      if (data?.me) {
        setMe((prev) => ({ ...prev, ...data.me }));
        onUpdateRoomState({ me: data.me });
      }
    } catch (err) {
      Alert.alert('Error', err.message || 'Could not update profile.');
    }
  };

  const handleClearMessages = async () => {
    setShowRoomInfo(false);
    try {
      await api.clearMessages(serverUrl, token);
      setMessages([]);
    } catch (_err) {
      Alert.alert('Error', 'Could not clear messages.');
    }
  };

  const handleDestroyRoom = async () => {
    setShowRoomInfo(false);
    try {
      await api.destroyRoom(serverUrl, token);
    } catch (_err) {
      // Still clear locally
    }
    onSessionDestroyed();
  };

  // Build flat list with day separators in natural chronological order
  // (Avoids Android FlatList `inverted` mirroring bugs)
  const listItems = useMemo(() => {
    const items = [];
    let lastDay = '';
    for (const msg of messages) {
      const day = formatDayLabel(msg.createdAt);
      if (day !== lastDay) {
        items.push({ kind: 'day', id: `day_${day}_${msg.id}`, label: day });
        lastDay = day;
      }
      items.push({ kind: 'msg', id: msg.id, message: msg });
    }
    return items;
  }, [messages]);

  const partnerMood = partner ? getMoodMeta(partner.mood) : null;
  const myMood = getMoodMeta(me?.mood);

  const statusText = partnerTyping
    ? 'typing...'
    : partner
      ? partner.online
        ? `Online • ${partnerMood.emoji} ${partnerMood.label}`
        : formatLastSeen(partner.lastSeenAt)
      : 'Waiting for your partner...';

  return (
    <SafeAreaView
      edges={keyboardHeight > 0 ? ['top'] : ['top', 'bottom']}
      style={[styles.safe, { backgroundColor: theme.headerBg }]}
    >
      {/* Header */}
      <View style={[styles.header, { backgroundColor: theme.headerBg, borderBottomColor: theme.border }]}>
        {onBack ? (
          <TouchableOpacity onPress={onBack} style={styles.backBtn} accessibilityLabel="Back to hub">
            <Ionicons name="chevron-back" size={23} color={theme.text} />
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          style={styles.headerLeft}
          activeOpacity={0.75}
          onPress={() => setShowRoomInfo(true)}
        >
          <AvatarBadge
            avatar={partner?.avatar || me?.avatar}
            imageUri={partner ? partner.avatarUrl : me?.avatarUrl}
            name={partner?.displayName || room?.name || 'F'}
            size={40}
            online={partner ? partner.online : null}
            onlineBorderColor={theme.headerBg}
            onlineColor={theme.sage}
          />
          <View style={styles.headerTitles}>
            <Text numberOfLines={1} style={[styles.headerName, { color: theme.text }]}>
              {partner?.displayName || room?.name || 'Felis Catus'}
            </Text>
            <Text
              numberOfLines={1}
              style={[
                styles.headerStatus,
                {
                  color: partnerTyping || partner?.online ? theme.sage : theme.textMuted,
                },
              ]}
            >
              {statusText}
            </Text>
          </View>
        </TouchableOpacity>

        <View style={styles.headerActions}>
          <TouchableOpacity
            onPress={() => setShowMoodPicker(true)}
            style={[styles.iconBtn, { backgroundColor: theme.surfaceAlt }]}
            accessibilityLabel="Set mood"
          >
            <Text style={styles.moodEmojiBtn}>{myMood.emoji}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleSendNudge}
            style={[styles.iconBtn, { backgroundColor: theme.accentSoft }]}
            accessibilityLabel="Send warm nudge"
          >
            <Ionicons name="paw" size={18} color={theme.accent} />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setShowRoomInfo(true)}
            style={styles.moreBtn}
            accessibilityLabel="Privacy settings"
          >
            <Ionicons name="shield-checkmark-outline" size={21} color={theme.textMuted} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Connection banner (helpful during Render free-tier cold start) */}
      {connectionState !== 'connected' && (
        <View style={[styles.connBar, { backgroundColor: theme.surfaceAlt }]}>
          <Text style={[styles.connText, { color: theme.textMuted }]}>
            Waking up private server & reconnecting...
          </Text>
        </View>
      )}

      {/* Floating toast / nudge banner */}
      {nudgeBanner ? (
        <Animated.View
          style={[
            styles.toast,
            {
              backgroundColor: theme.text,
              opacity: bannerAnim,
              transform: [
                {
                  translateY: bannerAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [-12, 0],
                  }),
                },
              ],
            },
          ]}
        >
          <Text style={[styles.toastText, { color: theme.bg }]}>{nudgeBanner}</Text>
        </Animated.View>
      ) : null}

      {/* Main chat area */}
      <KeyboardAvoidingView
        style={[
          styles.chatWrap,
          {
            backgroundColor: theme.bg,
            paddingBottom: Platform.OS === 'android' ? keyboardHeight : 0,
          },
        ]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={0}
      >
        <ImageBackground
          source={chatBgUri ? { uri: chatBgUri } : undefined}
          resizeMode="cover"
          style={styles.chatBg}
        >
          <View
            style={[
              styles.chatBgOverlay,
              {
                backgroundColor: chatBgUri
                  ? theme.mode === 'dark'
                    ? 'rgba(26, 22, 20, 0.55)'
                    : 'rgba(250, 244, 238, 0.35)'
                  : 'transparent',
              },
            ]}
          >
            <FlatList
          ref={flatListRef}
          data={listItems}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          keyboardDismissMode="interactive"
          onContentSizeChange={() => {
            if (listItems.length > 0) {
              flatListRef.current?.scrollToEnd({ animated: true });
            }
          }}
          renderItem={({ item }) => {
            if (item.kind === 'day') {
              return (
                <View style={styles.dayWrap}>
                  <Text
                    style={[
                      styles.dayText,
                      { color: theme.textSoft, backgroundColor: theme.surfaceAlt },
                    ]}
                  >
                    {item.label}
                  </Text>
                </View>
              );
            }
            const msg = item.message;
            return (
              <MessageBubble
                message={msg}
                isMine={msg.senderId === me?.id}
                partnerName={partner?.displayName}
                theme={theme}
                onLongPress={setSelectedMessage}
                onPressAttachment={handlePressAttachment}
              />
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <CatMark size={64} color={theme.accent} />
              <Text style={[styles.emptyTitle, { color: theme.text }]}>
                {partner ? 'Say hello' : 'Felis Catus'}
              </Text>
              <Text style={[styles.emptySub, { color: theme.textMuted }]}>
                {partner
                  ? 'Every message here is encrypted between you two.'
                  : 'Waiting for your partner to open the app.'}
              </Text>
            </View>
            }
          />
          </View>
        </ImageBackground>

        {/* Reply preview bar */}
        {replyTo ? (
          <View
            style={[
              styles.replyBar,
              { backgroundColor: theme.surface, borderTopColor: theme.border },
            ]}
          >
            <View style={[styles.replyAccent, { backgroundColor: theme.accent }]} />
            <View style={styles.replyContent}>
              <Text style={[styles.replyTitle, { color: theme.accent }]}>
                Replying to {replyTo.senderId === me?.id ? 'yourself' : partner?.displayName || 'partner'}
              </Text>
              <Text numberOfLines={1} style={[styles.replyBody, { color: theme.textMuted }]}>
                {replyTo.text}
              </Text>
            </View>
            <TouchableOpacity onPress={() => setReplyTo(null)} style={styles.replyClose}>
              <Ionicons name="close" size={20} color={theme.textMuted} />
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Composer */}
        <View
          style={[
            styles.composer,
            { backgroundColor: theme.headerBg, borderTopColor: theme.border },
          ]}
        >
          <TouchableOpacity
            onPress={() => setShowAttachSheet(true)}
            disabled={uploadingFile}
            style={[styles.attachBtn, { backgroundColor: theme.surfaceAlt }]}
            accessibilityLabel="Attach photo or file"
          >
            {uploadingFile ? (
              <ActivityIndicator size="small" color={theme.accent} />
            ) : (
              <Ionicons name="add" size={22} color={theme.text} />
            )}
          </TouchableOpacity>
          <TextInput
            value={draft}
            onChangeText={handleChangeText}
            placeholder="Write a message..."
            placeholderTextColor={theme.textSoft}
            multiline
            maxLength={2000}
            style={[
              styles.input,
              {
                backgroundColor: theme.inputBg,
                borderColor: theme.border,
                color: theme.text,
              },
            ]}
          />
          <TouchableOpacity
            onPress={handleSend}
            disabled={!draft.trim()}
            activeOpacity={0.82}
            style={[
              styles.sendBtn,
              {
                backgroundColor: draft.trim() ? theme.accent : theme.surfaceAlt,
              },
            ]}
          >
            <Ionicons
              name="arrow-up"
              size={20}
              color={draft.trim() ? theme.accentText : theme.textSoft}
            />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      {/* Long-press Message Action Sheet */}
      <Modal
        visible={Boolean(selectedMessage)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedMessage(null)}
      >
        <Pressable
          style={[styles.modalBackdrop, { backgroundColor: theme.overlay }]}
          onPress={() => setSelectedMessage(null)}
        >
          <Pressable
            style={[styles.actionSheet, { backgroundColor: theme.surface }]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.reactionsBar}>
              {REACTIONS.map((emoji) => (
                <TouchableOpacity
                  key={emoji}
                  onPress={() => handleReact(emoji)}
                  style={[styles.reactionBtn, { backgroundColor: theme.surfaceAlt }]}
                >
                  <Text style={styles.reactionEmoji}>{emoji}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity
              style={styles.actionRow}
              onPress={() => {
                setReplyTo(selectedMessage);
                setSelectedMessage(null);
              }}
            >
              <Ionicons name="return-up-back-outline" size={20} color={theme.text} />
              <Text style={[styles.actionText, { color: theme.text }]}>Reply</Text>
            </TouchableOpacity>

            {selectedMessage?.file?.dataUrl ? (
              <TouchableOpacity
                style={styles.actionRow}
                onPress={() => {
                  const target = selectedMessage;
                  setSelectedMessage(null);
                  handleDownloadAttachment(target);
                }}
              >
                <Ionicons name="download-outline" size={20} color={theme.accent} />
                <Text style={[styles.actionText, { color: theme.accent }]}>
                  Download {selectedMessage.type === 'image' ? 'photo' : 'file'}
                </Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity style={styles.actionRow} onPress={handleCopyMessage}>
              <Ionicons name="copy-outline" size={20} color={theme.text} />
              <Text style={[styles.actionText, { color: theme.text }]}>Copy text</Text>
            </TouchableOpacity>

            {selectedMessage?.senderId === me?.id && (
              <TouchableOpacity style={styles.actionRow} onPress={handleDeleteMessage}>
                <Ionicons name="trash-outline" size={20} color={theme.danger} />
                <Text style={[styles.actionText, { color: theme.danger }]}>Unsend for both</Text>
              </TouchableOpacity>
            )}
          </Pressable>
        </Pressable>
      </Modal>

      <MoodPickerModal
        visible={showMoodPicker}
        currentMood={me?.mood}
        theme={theme}
        onSelect={handleUpdateMood}
        onClose={() => setShowMoodPicker(false)}
      />

      {/* Attachment picker sheet */}
      <Modal
        visible={showAttachSheet}
        transparent
        animationType="fade"
        onRequestClose={() => setShowAttachSheet(false)}
      >
        <Pressable
          style={[styles.modalBackdrop, { backgroundColor: theme.overlay }]}
          onPress={() => setShowAttachSheet(false)}
        >
          <Pressable
            style={[styles.actionSheet, { backgroundColor: theme.surface }]}
            onPress={(e) => e.stopPropagation()}
          >
            <TouchableOpacity style={styles.actionRow} onPress={handlePickPhoto}>
              <Ionicons name="image-outline" size={22} color={theme.accent} />
              <Text style={[styles.actionText, { color: theme.text }]}>Send photo</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.actionRow} onPress={handlePickFile}>
              <Ionicons name="document-outline" size={22} color={theme.accent} />
              <Text style={[styles.actionText, { color: theme.text }]}>Send file</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Fullscreen photo preview */}
      <Modal
        visible={Boolean(previewImageUri)}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setPreviewImageUri(null);
          setPreviewImageMeta(null);
        }}
      >
        <View style={styles.previewWrap}>
          {previewImageMeta ? (
            <TouchableOpacity
              onPress={() => handleDownloadAttachment(previewImageMeta)}
              style={styles.previewDownload}
            >
              <Ionicons name="download-outline" size={24} color="#FFFFFF" />
              <Text style={styles.previewDownloadText}>Save</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            onPress={() => {
              setPreviewImageUri(null);
              setPreviewImageMeta(null);
            }}
            style={styles.previewClose}
          >
            <Ionicons name="close" size={28} color="#FFFFFF" />
          </TouchableOpacity>
          {previewImageUri ? (
            <Image
              source={{ uri: previewImageUri }}
              style={styles.previewImage}
              resizeMode="contain"
            />
          ) : null}
        </View>
      </Modal>

      <RoomInfoModal
        visible={showRoomInfo}
        theme={theme}
        themeMode={themeMode}
        room={room}
        me={me}
        partner={partner}
        hasPin={hasPin}
        hasChatBg={Boolean(chatBgUri)}
        serverUrl={serverUrl}
        onClose={() => setShowRoomInfo(false)}
        onSaveProfile={handleSaveProfile}
        onPickProfilePhoto={handlePickProfilePhoto}
        onChangeTtl={handleChangeTtl}
        onCycleTheme={onCycleTheme}
        onTogglePin={onTogglePin}
        onPickChatBg={handlePickChatBg}
        onRemoveChatBg={handleRemoveChatBg}
        onChangeServerUrl={onChangeServerUrl}
        onClearMessages={handleClearMessages}
        onLogout={() => {
          setShowRoomInfo(false);
          onLogout();
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  headerTitles: {
    flex: 1,
  },
  headerName: {
    fontSize: 16.5,
    fontWeight: '700',
  },
  headerStatus: {
    fontSize: 12,
    marginTop: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moodEmojiBtn: {
    fontSize: 16,
  },
  moreBtn: {
    padding: 6,
  },
  backBtn: {
    paddingRight: 6,
    paddingVertical: 4,
  },
  connBar: {
    paddingVertical: 5,
    alignItems: 'center',
  },
  connText: {
    fontSize: 12,
    fontWeight: '500',
  },
  toast: {
    position: 'absolute',
    top: 72,
    alignSelf: 'center',
    zIndex: 20,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 99,
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  toastText: {
    fontSize: 13,
    fontWeight: '600',
  },
  chatWrap: {
    flex: 1,
  },
  chatBg: {
    flex: 1,
  },
  chatBgOverlay: {
    flex: 1,
  },
  listContent: {
    paddingVertical: 12,
    flexGrow: 1,
  },
  dayWrap: {
    alignItems: 'center',
    marginVertical: 10,
  },
  dayText: {
    fontSize: 11.5,
    fontWeight: '600',
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: 99,
    overflow: 'hidden',
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 38,
    paddingVertical: 48,
  },
  emptyEmoji: {
    fontSize: 34,
    marginBottom: 10,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 6,
  },
  emptySub: {
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 19,
  },
  replyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: 1,
    gap: 10,
  },
  replyAccent: {
    width: 3,
    height: 30,
    borderRadius: 2,
  },
  replyContent: {
    flex: 1,
  },
  replyTitle: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  replyBody: {
    fontSize: 12.5,
    marginTop: 1,
  },
  replyClose: {
    padding: 4,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    minHeight: 42,
    maxHeight: 120,
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'ios' ? 11 : 9,
    paddingBottom: Platform.OS === 'ios' ? 10 : 9,
    fontSize: 15.5,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewWrap: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.94)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewClose: {
    position: 'absolute',
    top: 52,
    right: 20,
    zIndex: 10,
    padding: 8,
  },
  previewDownload: {
    position: 'absolute',
    top: 54,
    left: 20,
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 99,
  },
  previewDownloadText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  previewImage: {
    width: '94%',
    height: '80%',
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  actionSheet: {
    borderRadius: 24,
    padding: 16,
  },
  reactionsBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  reactionBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reactionEmoji: {
    fontSize: 20,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 6,
  },
  actionText: {
    fontSize: 15.5,
    fontWeight: '600',
  },
});
