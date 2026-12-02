'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { StudyTrack } from '@/types/domain';

interface TrackContextValue {
  tracks: StudyTrack[];
  activeTrackId: string; // 'all' ou id específico (ex: 'ireb-cpre-fl')
  activeTrack: StudyTrack | null;
  loadingTracks: boolean;
  setActiveTrackId: (trackId: string) => void;
  refreshTracks: () => Promise<void>;
}

const STORAGE_KEY = 'cortex_active_track_v1';

const FALLBACK_IREB_TRACK: StudyTrack = {
  id: 'ireb-cpre-fl',
  userId: null,
  slug: 'ireb-cpre-fl',
  title: 'IREB CPRE-FL',
  category: 'certificacao',
  description: 'Certificação internacional IREB CPRE Foundation Level.',
  accentColor: '#4f46e5',
  icon: 'GraduationCap',
  vaultFolder: '10-Trilhas/ireb-cpre-fl',
  tutorPersona: 'Professor especialista em Engenharia de Requisitos.',
  examRules: 'Questões objetivas de resposta única e múltipla.',
  isBuiltin: true,
  createdAt: '',
  updatedAt: '',
};

const TrackContext = createContext<TrackContextValue>({
  tracks: [FALLBACK_IREB_TRACK],
  activeTrackId: 'ireb-cpre-fl',
  activeTrack: FALLBACK_IREB_TRACK,
  loadingTracks: false,
  setActiveTrackId: () => {},
  refreshTracks: async () => {},
});

export function TrackProvider({ children }: { children: React.ReactNode }) {
  const [tracks, setTracks] = useState<StudyTrack[]>([FALLBACK_IREB_TRACK]);
  const [activeTrackId, setActiveTrackIdState] = useState<string>('ireb-cpre-fl');
  const [loadingTracks, setLoadingTracks] = useState(true);

  const refreshTracks = useCallback(async () => {
    setLoadingTracks(true);
    try {
      const res = await fetch('/api/tracks');
      if (!res.ok) return;
      const data = (await res.json()) as { tracks?: StudyTrack[] };
      if (Array.isArray(data.tracks) && data.tracks.length > 0) {
        setTracks(data.tracks);
        setActiveTrackIdState((prev) => {
          if (prev === 'all') return 'all';
          const exists = data.tracks!.some((t) => t.id === prev);
          return exists ? prev : data.tracks![0].id;
        });
      }
    } catch {
      // mantém fallback seguro
    } finally {
      setLoadingTracks(false);
    }
  }, []);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) setActiveTrackIdState(saved);
    } catch {
      // ignora
    }
    void refreshTracks();
  }, [refreshTracks]);

  const setActiveTrackId = useCallback((trackId: string) => {
    setActiveTrackIdState(trackId);
    try {
      window.localStorage.setItem(STORAGE_KEY, trackId);
    } catch {
      // ignora
    }
  }, []);

  const activeTrack = useMemo(() => {
    if (activeTrackId === 'all') return null;
    return tracks.find((t) => t.id === activeTrackId) ?? tracks[0] ?? FALLBACK_IREB_TRACK;
  }, [activeTrackId, tracks]);

  const value = useMemo(
    () => ({
      tracks,
      activeTrackId,
      activeTrack,
      loadingTracks,
      setActiveTrackId,
      refreshTracks,
    }),
    [tracks, activeTrackId, activeTrack, loadingTracks, setActiveTrackId, refreshTracks]
  );

  return <TrackContext.Provider value={value}>{children}</TrackContext.Provider>;
}

export function useTrack() {
  return useContext(TrackContext);
}
