import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 border border-amber-700 px-3.5 py-2 text-xs font-bold text-white shadow-lg">
      <WifiOff size={14} className="shrink-0" />
      <span>Offline Mode — Showing cached store data</span>
    </div>
  );
};
