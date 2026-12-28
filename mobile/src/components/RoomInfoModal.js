import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { AVATARS, TTL_OPTIONS, daysSince } from '../constants/theme';
import AvatarBadge from './AvatarBadge';

export default function RoomInfoModal({
  visible,
  theme,
  themeMode,
  room,
  me,
  partner,
  hasPin,
  hasChatBg,
  serverUrl,
  onClose,
  onSaveProfile,
  onPickProfilePhoto,
  onChangeTtl,
  onCycleTheme,
  onTogglePin,
  onPickChatBg,
  onRemoveChatBg,
  onChangeServerUrl,
  onClearMessages,
  onLogout,
}) {
  const [nameDraft, setNameDraft] = useState(me?.displayName || '');
  const [avatarDraft, setAvatarDraft] = useState(me?.avatar || 'calico');
  const [urlDraft, setUrlDraft] = useState(serverUrl || '');
  const [showServer, setShowServer] = useState(false);

  useEffect(() => {
    if (visible) {
      setNameDraft(me?.displayName || '');
      setAvatarDraft(me?.avatar || 'calico');
      setUrlDraft(serverUrl || '');
    }
  }, [visible, me?.displayName, me?.avatar, serverUrl]);

  const handlePickProfilePhoto = () => {
    onClose();
    setTimeout(() => {
      onPickProfilePhoto?.();
    }, 320);
  };

  const handleRemoveProfilePhoto = () => {
    onSaveProfile({
      displayName: nameDraft.trim() || me?.displayName || 'Me',
      avatar: avatarDraft,
      avatarUrl: null,
    });
  };

  const handleSaveProfile = () => {
    const clean = nameDraft.trim();
    if (!clean) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    onSaveProfile({ displayName: clean, avatar: avatarDraft });
  };

  const handleSaveUrl = () => {
    if (!urlDraft.trim()) return;
    onChangeServerUrl(urlDraft.trim());
    setShowServer(false);
    Alert.alert('Saved', 'Server URL updated. Reconnecting...');
  };

  const confirmLogout = () => {
    Alert.alert(
      'Log out of this space?',
      'This frees up your slot so another device can join. Messages stay saved.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Log out', style: 'destructive', onPress: onLogout },
      ]
    );
  };

  const confirmClear = () => {
    Alert.alert(
      'Clear chat for both?',
      'This permanently wipes every message for both of you.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Wipe messages', style: 'destructive', onPress: onClearMessages },
      ]
    );
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: theme.overlay }]}>
        <View style={[styles.sheet, { backgroundColor: theme.bg }]}>
          <View style={styles.header}>
            <Text style={[styles.headerTitle, { color: theme.text }]}>Privacy & Space</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={24} color={theme.text} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            {/* Stats card */}
            <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <View style={styles.statsRow}>
                <View style={styles.statBox}>
                  <Text style={[styles.statValue, { color: theme.accent }]}>
                    {daysSince(room?.createdAt)}
                  </Text>
                  <Text style={[styles.statLabel, { color: theme.textMuted }]}>
                    {daysSince(room?.createdAt) === 1 ? 'Day together' : 'Days together'}
                  </Text>
                </View>
                <View style={[styles.dividerV, { backgroundColor: theme.border }]} />
                <View style={styles.statBox}>
                  <Text style={[styles.statValue, { color: theme.accent }]}>
                    {room?.memberCount || 1}/2
                  </Text>
                  <Text style={[styles.statLabel, { color: theme.textMuted }]}>
                    {partner ? 'Both here' : 'Waiting'}
                  </Text>
                </View>
              </View>
            </View>

            {/* E2EE badge */}
            <View style={[styles.e2eeBanner, { backgroundColor: theme.sageSoft }]}>
              <Ionicons name="shield-checkmark" size={18} color={theme.sage} />
              <Text style={[styles.e2eeText, { color: theme.text }]}>
               Private 2-person chat. Only you and the bot can access these messages. Messages are end-to-end encrypted.
              </Text>
            </View>

            {/* Profile photo + nickname */}
            <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.sectionTitle, { color: theme.textMuted }]}>
                YOUR PROFILE
              </Text>
              <View style={styles.photoRow}>
                <TouchableOpacity onPress={handlePickProfilePhoto} activeOpacity={0.82}>
                  <AvatarBadge
                    avatar={avatarDraft}
                    imageUri={me?.avatarUrl || null}
                    name={nameDraft || me?.displayName || 'Me'}
                    size={58}
                    accentColor={theme.accent}
                  />
                </TouchableOpacity>
                <View style={styles.photoActions}>
                  <TouchableOpacity
                    onPress={handlePickProfilePhoto}
                    style={[styles.photoBtn, { backgroundColor: theme.accentSoft }]}
                  >
                    <Ionicons name="camera-outline" size={16} color={theme.accent} />
                    <Text style={[styles.photoBtnText, { color: theme.accent }]}>
                      {me?.avatarUrl ? 'Change photo' : 'Add photo'}
                    </Text>
                  </TouchableOpacity>
                  {me?.avatarUrl ? (
                    <TouchableOpacity onPress={handleRemoveProfilePhoto}>
                      <Text style={[styles.removePhotoText, { color: theme.textSoft }]}>
                        Remove
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>

              <View style={styles.nameRow}>
                <TextInput
                  value={nameDraft}
                  onChangeText={setNameDraft}
                  placeholder="Your name"
                  placeholderTextColor={theme.textSoft}
                  maxLength={28}
                  style={[
                    styles.nameInput,
                    { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border },
                  ]}
                />
                <TouchableOpacity
                  onPress={handleSaveProfile}
                  style={[styles.saveBtn, { backgroundColor: theme.accent }]}
                >
                  <Text style={[styles.saveBtnText, { color: theme.accentText }]}>Save</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.avatarRow}>
                {AVATARS.map((a) => (
                  <TouchableOpacity
                    key={a.id}
                    onPress={() => {
                      setAvatarDraft(a.id);
                      onSaveProfile({ displayName: nameDraft.trim() || me?.displayName || 'Me', avatar: a.id });
                    }}
                  >
                    <AvatarBadge
                      avatar={a.id}
                      name={nameDraft || a.label}
                      size={38}
                      selected={avatarDraft === a.id}
                      accentColor={theme.accent}
                    />
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* Disappearing messages */}
            <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.sectionTitle, { color: theme.textMuted }]}>
                DISAPPEARING MESSAGES
              </Text>
              <View style={styles.ttlRow}>
                {TTL_OPTIONS.map((opt) => {
                  const active = (room?.messageTtlSeconds || 0) === opt.value;
                  return (
                    <TouchableOpacity
                      key={opt.value}
                      onPress={() => onChangeTtl(opt.value)}
                      style={[
                        styles.ttlChip,
                        {
                          backgroundColor: active ? theme.accent : theme.surfaceAlt,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.ttlLabel,
                          { color: active ? theme.accentText : theme.text },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Preferences */}
            <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <TouchableOpacity style={styles.rowItem} onPress={onTogglePin}>
                <View style={styles.rowLeft}>
                  <Ionicons name="lock-closed-outline" size={20} color={theme.accent} />
                  <Text style={[styles.rowText, { color: theme.text }]}>4-digit App Lock</Text>
                </View>
                <Text style={[styles.rowMeta, { color: hasPin ? theme.sage : theme.textSoft }]}>
                  {hasPin ? 'On' : 'Off'}
                </Text>
              </TouchableOpacity>

              <View style={[styles.rowDivider, { backgroundColor: theme.border }]} />

              <TouchableOpacity style={styles.rowItem} onPress={onCycleTheme}>
                <View style={styles.rowLeft}>
                  <Ionicons name="contrast-outline" size={20} color={theme.accent} />
                  <Text style={[styles.rowText, { color: theme.text }]}>Appearance</Text>
                </View>
                <Text style={[styles.rowMeta, { color: theme.textMuted }]}>
                  {themeMode === 'system' ? 'System' : themeMode === 'dark' ? 'Dark' : 'Light'}
                </Text>
              </TouchableOpacity>

              <View style={[styles.rowDivider, { backgroundColor: theme.border }]} />

              <TouchableOpacity
                style={styles.rowItem}
                onPress={() => {
                  onClose();
                  setTimeout(() => {
                    onPickChatBg?.();
                  }, 320);
                }}
              >
                <View style={styles.rowLeft}>
                  <Ionicons name="image-outline" size={20} color={theme.accent} />
                  <Text style={[styles.rowText, { color: theme.text }]}>Chat background</Text>
                </View>
                <View style={styles.rowRightActions}>
                  {hasChatBg ? (
                    <TouchableOpacity onPress={onRemoveChatBg}>
                      <Text style={[styles.rowMeta, { color: theme.danger, marginRight: 10 }]}>
                        Remove
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                  <Text style={[styles.rowMeta, { color: theme.accent }]}>
                    {hasChatBg ? 'Change' : 'Set'}
                  </Text>
                </View>
              </TouchableOpacity>
            </View>

            {/* Log out & Clear chat */}
            <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <TouchableOpacity style={styles.rowItem} onPress={confirmLogout}>
                <View style={styles.rowLeft}>
                  <Ionicons name="log-out-outline" size={20} color={theme.accent} />
                  <Text style={[styles.rowText, { color: theme.text }]}>Log out (free up slot)</Text>
                </View>
              </TouchableOpacity>

              <View style={[styles.rowDivider, { backgroundColor: theme.border }]} />

              <TouchableOpacity style={styles.rowItem} onPress={confirmClear}>
                <View style={styles.rowLeft}>
                  <Ionicons name="trash-outline" size={20} color={theme.danger} />
                  <Text style={[styles.rowText, { color: theme.danger }]}>Clear chat for both</Text>
                </View>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '88%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    paddingBottom: 12,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
  },
  closeBtn: {
    padding: 4,
  },
  content: {
    paddingHorizontal: 18,
    paddingBottom: 38,
    gap: 12,
  },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 15,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statBox: {
    flex: 1,
    alignItems: 'center',
  },
  statValue: {
    fontSize: 24,
    fontWeight: '700',
  },
  statLabel: {
    fontSize: 12,
    marginTop: 2,
  },
  dividerV: {
    width: 1,
    height: 36,
  },
  e2eeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    padding: 12,
  },
  e2eeText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 17,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
    marginBottom: 8,
  },
  photoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 14,
  },
  photoActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  photoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
  },
  photoBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  removePhotoText: {
    fontSize: 13,
    fontWeight: '500',
  },
  nameRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  serverBox: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  nameInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14.5,
  },
  saveBtn: {
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  avatarRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  ttlRow: {
    flexDirection: 'row',
    gap: 8,
  },
  ttlChip: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 12,
    alignItems: 'center',
  },
  ttlLabel: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  rowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rowText: {
    fontSize: 15,
    fontWeight: '500',
  },
  rowMeta: {
    fontSize: 13,
    fontWeight: '600',
  },
  rowRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  rowDivider: {
    height: 1,
    marginVertical: 2,
  },
});
