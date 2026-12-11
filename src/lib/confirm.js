/**
 * Marka uyumlu onay penceresi (Alert.alert yerine). Görünüm: components/ConfirmHost.js (kök layout'ta).
 * Web'de de çalışır (Alert.alert web'de hiçbir şey göstermez).
 *
 *   const ok = await confirm({ title: 'Çıkış yap', message: '…', confirmText: 'Çıkış yap', destructive: true });
 */
import { create } from 'zustand';
import { t } from '../i18n';

export const useConfirm = create(() => ({ current: null }));

let resolver = null;

/**
 * @param {{ title: string, message?: string, confirmText?: string, cancelText?: string, destructive?: boolean, icon?: string }} opts
 * @returns {Promise<boolean>}
 */
export function confirm(opts) {
  // Açık bir pencere varsa önceki "vazgeç" sayılır.
  if (resolver) resolver(false);
  return new Promise((resolve) => {
    resolver = resolve;
    useConfirm.setState({ current: { id: Date.now(), confirmText: t('Onayla'), cancelText: t('Vazgeç'), ...opts } });
  });
}

/** ConfirmHost çağırır. */
export function settleConfirm(value) {
  const r = resolver;
  resolver = null;
  useConfirm.setState({ current: null });
  r?.(!!value);
}
