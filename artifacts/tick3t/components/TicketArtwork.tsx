import React, { useState } from 'react';
import { Image } from 'react-native';
import { TICK3T_API_URL } from '@/constants/api';

export function TicketArtwork({ path }: { path?: string | null }) {
  const [failed, setFailed] = useState<string>();
  if (!path || path === failed || !/^\/events\/[\w-]+\/ticket-artwork\.png$/.test(path)) return null;
  return (
    <Image
      accessibilityLabel="Organizer ticket artwork"
      source={{ uri: TICK3T_API_URL + path }}
      resizeMode="contain"
      style={{ width: '100%', aspectRatio: 7 / 3 }}
      onError={() => setFailed(path)}
    />
  );
}
