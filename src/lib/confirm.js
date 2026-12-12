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

/**
 * Seçenekli pencere: kullanıcı bir seçeneğe dokunursa onun key'i, vazgeçerse null döner.
 *
 *   const reason = await choose({ title: 'Neden?', options: [{ key: 'spam', label: 'Spam' }] });
 *
 * @param {{ title: string, message?: string, cancelText?: string, icon?: string, options: { key: string, label: string }[] }} opts
 * @returns {Promise<string|null>}
 */
export function choose(opts) {
  if (resolver) resolver(null);
  return new Promise((resolve) => {
    resolver = resolve;
    useConfirm.setState({ current: { id: Date.now(), cancelText: t('Vazgeç'), ...opts } });
  });
}

/** ConfirmHost çağırır. Onay penceresinde true/false, seçenekli pencerede seçilen key ya da null. */
export function settleConfirm(value) {
  const r = resolver;
  const isChoice = !!useConfirm.getState().current?.options;
  resolver = null;
  useConfirm.setState({ current: null });
  r?.(isChoice ? (typeof value === 'string' ? value : null) : !!value);
}
