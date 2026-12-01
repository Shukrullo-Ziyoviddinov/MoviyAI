'use client';
import { useEffect } from 'react';
import { installAppHistory } from '@/utils/app-history';
export function AppNavigationHistory() {
  useEffect(() => installAppHistory(window.history), []);
  return null;
}
