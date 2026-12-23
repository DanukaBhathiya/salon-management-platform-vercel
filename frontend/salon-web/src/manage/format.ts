import type { OpeningPeriod } from './api';

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const formatMoney = (amount: string, currency: string) =>
  new Intl.NumberFormat('en-LK', { style: 'currency', currency, currencyDisplay: 'code' }).format(Number(amount));

export const formatDuration = (minutes: number) => {
  const hours = Math.floor(minutes / 60);
  return [hours && `${hours} h`, minutes % 60 && `${minutes % 60} min`].filter(Boolean).join(' ');
};

export const formatDay = (hours: OpeningPeriod[], weekday: number) =>
  hours
    .filter((h) => h.weekday === weekday)
    .map((h) => `${h.opens}–${h.closes}`)
    .join(', ') || 'Closed';
