import React from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { getAvatarMeta } from '../constants/theme';

export default function AvatarBadge({
  avatar = 'calico',
  imageUri = null,
  name = '',
  size = 42,
  online = null,
  onlineBorderColor = '#FAF4EE',
  onlineColor = '#6E9B7F',
  selected = false,
  accentColor = '#C96F53',
}) {
  const meta = getAvatarMeta(avatar);
  const initial = (name || '?').trim().charAt(0).toUpperCase();
  const earSize = Math.round(size * 0.34);

  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      <View
        style={[
          styles.circle,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: meta.bg,
            borderColor: selected ? accentColor : 'transparent',
            borderWidth: selected ? 2.5 : 0,
          },
        ]}
      >
        {imageUri ? (
          <Image
            source={{ uri: imageUri }}
            style={{ width: size, height: size, borderRadius: size / 2 }}
            resizeMode="cover"
          />
        ) : (
          <>
            <Svg
              width={size * 0.68}
              height={size * 0.68}
              viewBox="0 0 48 48"
              style={styles.ears}
            >
              <Path
                d="M9 28L12 10L22 20H26L36 10L39 28C39 36.28 32.28 42 24 42C15.72 42 9 36.28 9 28Z"
                fill={meta.ear}
                opacity={0.18}
              />
            </Svg>
            <Text
              style={[
                styles.initial,
                {
                  color: meta.fg,
                  fontSize: Math.round(size * 0.42),
                },
              ]}
            >
              {initial}
            </Text>
          </>
        )}
      </View>

      {online !== null && (
        <View
          style={[
            styles.statusDot,
            {
              width: Math.max(10, Math.round(earSize * 0.78)),
              height: Math.max(10, Math.round(earSize * 0.78)),
              borderRadius: 99,
              backgroundColor: online ? onlineColor : '#B4A79E',
              borderColor: onlineBorderColor,
            },
          ]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  ears: {
    position: 'absolute',
  },
  initial: {
    fontWeight: '700',
  },
  statusDot: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    borderWidth: 2,
  },
});
