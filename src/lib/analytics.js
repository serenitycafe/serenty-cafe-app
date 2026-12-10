/**
 * Hafif kullanım analizi: olaylar app_events tablosuna (yalnız oturum açıkken, kişisel içerik olmadan)
 * toplu yazılır. Reklam/izleme SDK'sı yoktur. Uygulama arka plana geçince kuyruk boşaltılır.
 */
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { supabase, isSupabaseConfigured } from './supabase';

const queue = [];
let timer = null;
let uid = null;
const VERSION = String(Constants.expoConfig?.version ?? '').slice(0, 20) || null;

export function setAnalyticsUser(id) {
  uid = id || null;
  if (!uid) queue.length = 0;
}

export function track(name, props = {}) {
  if (!uid || !isSupabaseConfigured || !/^[a-z][a-z0-9_]{1,48}$/.test(name)) return;
  queue.push({ user_id: uid, name, props, platform: Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web', app_version: VERSION });
  if (queue.length >= 20) flushAnalytics();
  else if (!timer) timer = setTimeout(flushAnalytics, 15000);
}

export async function flushAnalytics() {
  clearTimeout(timer);
  timer = null;
  if (!queue.length || !uid) return;
  const batch = queue.splice(0, queue.length);
  try {
    await supabase.from('app_events').insert(batch);
  } catch {
    // analiz kaybı kritik değil
  }
}
