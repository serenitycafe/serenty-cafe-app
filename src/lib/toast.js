/** Basit uygulama içi bildirim (toast) kuyruğu. Görünüm: components/Toast.js */
import { create } from 'zustand';

export const useToast = create(() => ({ current: null }));

let timer = null;
function show(kind, title, body, ms = 3200) {
  clearTimeout(timer);
  useToast.setState({ current: { id: Date.now(), kind, title, body } });
  timer = setTimeout(() => useToast.setState({ current: null }), ms);
}

export const toast = {
  success: (title, body) => show('success', title, body),
  info: (title, body) => show('info', title, body),
  error: (title, body) => show('error', title, body, 4200),
  hide: () => useToast.setState({ current: null }),
};
