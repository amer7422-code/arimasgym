import { apiRequest } from '../../api/client';

export type CounterPage = 'subscriptions' | 'packages';
export type CounterCardSetting = {
  key: string;
  visible: boolean;
  label?: string;
  color: string;
  size: string;
  shape: string;
  sortOrder: number;
  period?: string;
};
export type CounterSettings = { cards: CounterCardSetting[]; period: string; dataScope: string; periodFrom?: string; periodTo?: string };
export type CounterCustomizationResponse = {
  page: CounterPage;
  settings: CounterSettings;
  updatedAt: string | null;
  canCustomize: boolean;
};

export const counterCustomizationApi = {
  get: (page: CounterPage) => apiRequest<CounterCustomizationResponse>(`/counter-customization/${page}`),
  save: (page: CounterPage, settings: CounterSettings) =>
    apiRequest<CounterCustomizationResponse>('/counter-customization', { method: 'PUT', body: { page, settings } }),
};
