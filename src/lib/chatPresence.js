// =============================================================================
// Anlık durum: "çevrimiçi" + sohbette "yazıyor…" (Supabase Realtime)
// =============================================================================
// Veritabanına HİÇ yazmaz — Realtime Presence (kim bağlı) + Broadcast (geçici
// sinyal). Yönetim paneli (serentycafe-landing panel/src/lib/chatPresence.js)
// AYNI kanal adlarını ve olay biçimini kullanır; ikisini birlikte değiştirin.
//
//   online:<user_id>   kullanıcı uygulamadayken presence "track" eder.
//                      Panel yalnız AÇIK sohbetteki kişinin kanalına bakar.
//   fbchat:<thread_id>  görüş sohbeti açıkken iki taraf da bağlı:
//                      presence anahtarı "user" / "admin" (karşı taraf
//                      sohbette mi) + broadcast "typing" { role, typing }.
//
// GİZLİLİK: kanal adları tahmin edilemeyen UUID'lerden oluşur ve bu id'ler
// başka kullanıcılara gösterilmez → kanala yalnız kullanıcı ve panel girer.
// Ortak bir "kimler çevrimiçi" kanalı BİLEREK yok.
//
// ⚠️ realtime-js aynı adlı kanalı GERİ DÖNDÜRÜR; zaten abone olunmuş kanala
// .on() eklemek hata fırlatır. Bu yüzden açmadan önce aynı adlı eski kanal
// kaldırılır (bkz. freshChannel).
// -----------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { isSupabaseConfigured, supabase } from "./supabase";

const TYPING_THROTTLE_MS = 2000; // "yazıyor" sinyali en fazla 2 sn'de bir
const TYPING_TTL_MS = 4000; // son sinyalden bu kadar sonra gösterge söner

// ⚠️ removeChannel EŞZAMANSIZ: kanal listeden ancak "leave" cevabı gelince
// çıkar. O arada aynı adla supabase.channel() çağrılırsa realtime-js ESKİ
// (abone) kanalı döndürür, .on() hata fırlatır ve abonelik sessizce kopar.
// Bu yüzden kanalı listeden HEMEN çıkarıyoruz (çıkış mesajı yine gönderilir).
function dropChannel(ch) {
  if (!ch) return;
  try {
    ch.unsubscribe();
  } catch {
    // zaten kapalı
  }
  const rt = supabase.realtime;
  if (rt && Array.isArray(rt.channels)) rt.channels = rt.channels.filter((c) => c !== ch);
}

function freshChannel(topic, opts) {
  supabase
    .getChannels()
    .filter((c) => c.topic === `realtime:${topic}`)
    .forEach(dropChannel);
  return supabase.channel(topic, opts);
}

/**
 * Uygulama ön plandayken kullanıcının kendi "online:<id>" kanalında görünmesi.
 * Giriş yapmış alanın kökünde (sekme düzeni) bir kez çağrılır; oturumu
 * kendisi dinler (çıkış yapınca kanaldan ayrılır).
 */
export function useOnlinePresence() {
  const [userId, setUserId] = useState(null);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(({ data }) => {
      if (alive) setUserId(data?.session?.user?.id || null);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      setUserId(session?.user?.id || null);
    });
    return () => {
      alive = false;
      sub?.subscription?.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!userId || !isSupabaseConfigured) return undefined;
    let ch = null;
    let tracked = false;

    const join = () => {
      if (ch) return;
      ch = freshChannel(`online:${userId}`, { config: { presence: { key: userId } } });
      ch.subscribe((status) => {
        if (status === "SUBSCRIBED" && !tracked) {
          tracked = true;
          ch.track({ at: new Date().toISOString() }).catch(() => {});
        }
      });
    };
    const leave = () => {
      if (!ch) return;
      const c = ch;
      ch = null;
      tracked = false;
      c.untrack().catch(() => {});
      dropChannel(c);
    };

    if (AppState.currentState === "active") join();
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "active") join();
      else leave();
    });
    return () => {
      sub.remove();
      leave();
    };
  }, [userId]);
}

/**
 * Sohbet ekranı: karşı tarafın sohbette olup olmadığı + "yazıyor".
 * role: bu cihazın rolü ("user"); karşı taraf "admin".
 * Dönüş: { peerHere, peerTyping, onDraftChange(text), stopTyping() }
 */
export function useChatPresence(feedbackId, role = "user") {
  const peer = role === "user" ? "admin" : "user";
  const [peerHere, setPeerHere] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);
  const chRef = useRef(null);
  const lastSent = useRef(0);
  const typingTimer = useRef(null);

  useEffect(() => {
    if (!feedbackId || !isSupabaseConfigured) return undefined;
    const ch = freshChannel(`fbchat:${feedbackId}`, {
      config: { broadcast: { self: false }, presence: { key: role } },
    });
    chRef.current = ch;

    const syncPresence = () => {
      const state = ch.presenceState();
      setPeerHere(Array.isArray(state[peer]) && state[peer].length > 0);
    };
    ch.on("presence", { event: "sync" }, syncPresence)
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        if (!payload || payload.role !== peer) return;
        clearTimeout(typingTimer.current);
        if (payload.typing) {
          setPeerTyping(true);
          typingTimer.current = setTimeout(() => setPeerTyping(false), TYPING_TTL_MS);
        } else {
          setPeerTyping(false);
        }
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") ch.track({ at: new Date().toISOString() }).catch(() => {});
      });

    return () => {
      clearTimeout(typingTimer.current);
      chRef.current = null;
      setPeerHere(false);
      setPeerTyping(false);
      ch.untrack().catch(() => {});
      dropChannel(ch);
    };
  }, [feedbackId, role, peer]);

  const send = useCallback(
    (typing) => {
      const ch = chRef.current;
      if (!ch) return;
      ch.send({ type: "broadcast", event: "typing", payload: { role, typing } }).catch(() => {});
    },
    [role],
  );

  const onDraftChange = useCallback(
    (text) => {
      if (!text || !text.trim()) {
        if (lastSent.current) {
          lastSent.current = 0;
          send(false);
        }
        return;
      }
      const now = Date.now();
      if (now - lastSent.current >= TYPING_THROTTLE_MS) {
        lastSent.current = now;
        send(true);
      }
    },
    [send],
  );

  const stopTyping = useCallback(() => {
    if (!lastSent.current) return;
    lastSent.current = 0;
    send(false);
  }, [send]);

  return { peerHere, peerTyping, onDraftChange, stopTyping };
}
