import React from 'react';
import { View, Text, TouchableOpacity, Image, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatShortTime } from '../constants/theme';

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function MessageBubble({
  message,
  isMine,
  theme,
  onLongPress,
  onPressAttachment,
  partnerName,
}) {
  const reactionsList = Object.values(message.reactions || {});
  const groupedReactions = reactionsList.reduce((acc, emoji) => {
    acc[emoji] = (acc[emoji] || 0) + 1;
    return acc;
  }, {});
  const reactionEntries = Object.entries(groupedReactions);

  const isPending = Boolean(message.pending);
  const isRead = Boolean(message.readAt);
  const isImage = message.type === 'image' && message.file?.dataUrl;
  const isFile = message.type === 'file' && message.file?.dataUrl;

  return (
    <View
      style={[
        styles.row,
        isMine ? styles.rowMine : styles.rowPartner,
        reactionEntries.length > 0 && styles.rowWithReaction,
      ]}
    >
      <TouchableOpacity
        activeOpacity={0.86}
        onPress={() => {
          if ((isImage || isFile) && onPressAttachment) {
            onPressAttachment(message);
          }
        }}
        onLongPress={() => onLongPress(message)}
        delayLongPress={220}
        style={[
          styles.bubble,
          isImage && styles.imageBubble,
          isMine
            ? {
                backgroundColor: theme.bubbleMine,
                borderBottomRightRadius: 6,
              }
            : {
                backgroundColor: theme.bubblePartner,
                borderColor: theme.border,
                borderWidth: 1,
                borderBottomLeftRadius: 6,
              },
        ]}
      >
        {message.replyPreview ? (
          <View
            style={[
              styles.replyBox,
              {
                backgroundColor: isMine ? 'rgba(255,255,255,0.16)' : theme.surfaceAlt,
                borderLeftColor: isMine ? '#FFF3EB' : theme.accent,
              },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.replyAuthor,
                { color: isMine ? '#FFE9DC' : theme.accent },
              ]}
            >
              {message.replyPreview.isMine ? 'You' : partnerName || 'Partner'}
            </Text>
            <Text
              numberOfLines={1}
              style={[
                styles.replyText,
                { color: isMine ? 'rgba(255,255,255,0.88)' : theme.textMuted },
              ]}
            >
              {message.replyPreview.text}
            </Text>
          </View>
        ) : null}

        {isImage ? (
          <Image
            source={{ uri: message.file.dataUrl }}
            style={styles.photo}
            resizeMode="cover"
          />
        ) : null}

        {isFile ? (
          <View
            style={[
              styles.fileCard,
              { backgroundColor: isMine ? 'rgba(255,255,255,0.18)' : theme.surfaceAlt },
            ]}
          >
            <View
              style={[
                styles.fileIconWrap,
                { backgroundColor: isMine ? 'rgba(255,255,255,0.22)' : theme.accentSoft },
              ]}
            >
              <Ionicons
                name="document-text-outline"
                size={20}
                color={isMine ? '#FFFFFF' : theme.accent}
              />
            </View>
            <View style={styles.fileMeta}>
              <Text
                numberOfLines={1}
                style={[styles.fileName, { color: isMine ? '#FFFFFF' : theme.text }]}
              >
                {message.file.name || 'Attachment'}
              </Text>
              <Text
                style={[
                  styles.fileSize,
                  { color: isMine ? 'rgba(255,255,255,0.78)' : theme.textMuted },
                ]}
              >
                {formatBytes(message.file.size) || 'Tap to open'}
              </Text>
            </View>
            <Ionicons
              name="download-outline"
              size={18}
              color={isMine ? 'rgba(255,255,255,0.88)' : theme.textMuted}
            />
          </View>
        ) : null}

        {message.text && !isFile ? (
          <Text
            style={[
              styles.messageText,
              isImage && styles.captionText,
              { color: isMine ? theme.bubbleMineText : theme.bubblePartnerText },
            ]}
          >
            {message.text}
          </Text>
        ) : null}

        <View style={[styles.metaRow, isImage && styles.imageMeta]}>
          <Text
            style={[
              styles.time,
              { color: isMine ? 'rgba(255,255,255,0.78)' : theme.textSoft },
            ]}
          >
            {formatShortTime(message.createdAt)}
          </Text>
          {isMine && (
            <Ionicons
              name={isPending ? 'time-outline' : isRead ? 'checkmark-done' : 'checkmark'}
              size={13}
              color={isRead ? '#E6F9EC' : 'rgba(255,255,255,0.75)'}
              style={styles.tick}
            />
          )}
        </View>
      </TouchableOpacity>

      {reactionEntries.length > 0 && (
        <View
          style={[
            styles.reactionsRow,
            isMine ? styles.reactionsMine : styles.reactionsPartner,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
            },
          ]}
        >
          {reactionEntries.map(([emoji, count]) => (
            <Text key={emoji} style={[styles.reactionPill, { color: theme.text }]}>
              {emoji}
              {count > 1 ? ` ${count}` : ''}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    marginVertical: 3,
    paddingHorizontal: 14,
  },
  rowWithReaction: {
    marginBottom: 14,
  },
  rowMine: {
    alignItems: 'flex-end',
  },
  rowPartner: {
    alignItems: 'flex-start',
  },
  bubble: {
    maxWidth: '80%',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 7,
  },
  imageBubble: {
    paddingHorizontal: 6,
    paddingTop: 6,
    paddingBottom: 6,
  },
  photo: {
    width: 224,
    height: 224,
    borderRadius: 15,
  },
  captionText: {
    marginTop: 6,
    paddingHorizontal: 6,
  },
  imageMeta: {
    paddingHorizontal: 6,
  },
  fileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 13,
    paddingHorizontal: 10,
    paddingVertical: 9,
    minWidth: 200,
    maxWidth: 240,
  },
  fileIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fileMeta: {
    flex: 1,
  },
  fileName: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  fileSize: {
    fontSize: 11.5,
    marginTop: 1,
  },
  replyBox: {
    borderLeftWidth: 2.5,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginBottom: 6,
  },
  replyAuthor: {
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 1,
  },
  replyText: {
    fontSize: 12,
  },
  messageText: {
    fontSize: 15.5,
    lineHeight: 21,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: 4,
  },
  time: {
    fontSize: 10.5,
    letterSpacing: 0.2,
  },
  tick: {
    marginLeft: 3,
  },
  reactionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 99,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 2,
    marginTop: -8,
    gap: 4,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  reactionsMine: {
    marginRight: 8,
  },
  reactionsPartner: {
    marginLeft: 8,
  },
  reactionPill: {
    fontSize: 13,
  },
});
