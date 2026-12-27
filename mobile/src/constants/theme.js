export const PALETTES = {
  light: {
    mode: 'light',
    bg: '#FAF4EE',
    surface: '#FFFFFF',
    surfaceAlt: '#F3EAE1',
    headerBg: '#FAF4EE',
    border: '#E8DBD0',
    text: '#2B211C',
    textMuted: '#7E6C62',
    textSoft: '#A49287',
    accent: '#C96F53',
    accentSoft: '#F6E1D9',
    accentText: '#FFFFFF',
    sage: '#6E9B7F',
    sageSoft: '#E3EFE7',
    danger: '#C84B4B',
    dangerSoft: '#FCE8E8',
    bubbleMine: '#C96F53',
    bubbleMineText: '#FFFFFF',
    bubblePartner: '#FFFFFF',
    bubblePartnerText: '#2B211C',
    inputBg: '#FFFFFF',
    overlay: 'rgba(35, 25, 20, 0.45)',
    statusBar: 'dark',
  },
  dark: {
    mode: 'dark',
    bg: '#1A1614',
    surface: '#241F1C',
    surfaceAlt: '#2E2723',
    headerBg: '#1A1614',
    border: '#39302B',
    text: '#F5ECE4',
    textMuted: '#B29F94',
    textSoft: '#847369',
    accent: '#DF8B70',
    accentSoft: '#3B2822',
    accentText: '#1A1614',
    sage: '#82B696',
    sageSoft: '#223128',
    danger: '#E16E6E',
    dangerSoft: '#382222',
    bubbleMine: '#C96F53',
    bubbleMineText: '#FFF9F5',
    bubblePartner: '#2A2320',
    bubblePartnerText: '#F5ECE4',
    inputBg: '#241F1C',
    overlay: 'rgba(0, 0, 0, 0.65)',
    statusBar: 'light',
  },
};

export const AVATARS = [
  { id: 'calico', label: 'Calico', bg: '#F4DFC8', fg: '#9A5A3A', ear: '#C96F53' },
  { id: 'ginger', label: 'Ginger', bg: '#F9D9BD', fg: '#B85D2B', ear: '#E07F4B' },
  { id: 'tuxedo', label: 'Tuxedo', bg: '#E3E3E6', fg: '#2C2C32', ear: '#5A5A64' },
  { id: 'siamese', label: 'Siamese', bg: '#EFE6DC', fg: '#6B5142', ear: '#8E6D5A' },
  { id: 'russian', label: 'Slate', bg: '#DCE4EB', fg: '#465A6E', ear: '#6A8198' },
  { id: 'mocha', label: 'Mocha', bg: '#E6D6C8', fg: '#5D4031', ear: '#805A46' },
];

export const MOODS = [
  { id: 'loving', emoji: '🥰', label: 'Loving' },
  { id: 'clingy', emoji: '🫂', label: 'Clingy' },
  { id: 'miss', emoji: '🥺', label: 'Missing you' },
  { id: 'happy', emoji: '✨', label: 'Happy' },
  { id: 'sleepy', emoji: '😴', label: 'Sleepy' },
  { id: 'angry', emoji: '😤', label: 'Angry' },
];

export const REACTIONS = ['❤️', '😻', '😂', '🥺', '👍', '🐾'];

export const TTL_OPTIONS = [
  { value: 0, label: 'Keep forever', short: 'Off' },
  { value: 86400, label: '24 hours', short: '24h' },
  { value: 604800, label: '7 days', short: '7d' },
];

export function getAvatarMeta(id) {
  return AVATARS.find((a) => a.id === id) || AVATARS[0];
}

export function getMoodMeta(id) {
  return MOODS.find((m) => m.id === id) || MOODS[0];
}

export function formatShortTime(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatLastSeen(iso) {
  if (!iso) return 'Offline';
  const date = new Date(iso);
  const diffMin = Math.floor((Date.now() - date.getTime()) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `Last seen ${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `Last seen ${diffHr}h ago`;
  return `Last seen ${date.toLocaleDateString([], { month: 'short', day: 'numeric' })}`;
}

export function formatDayLabel(iso) {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function daysSince(iso) {
  if (!iso) return 1;
  const diffMs = Math.max(0, Date.now() - new Date(iso).getTime());
  return Math.floor(diffMs / 86400000) + 1;
}
