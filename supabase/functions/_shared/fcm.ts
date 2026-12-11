// Firebase Cloud Messaging — HTTP v1 API ile doğrudan gönderim.
//
// Kurulum (bir kez):
//   Firebase Console → Proje ayarları → Hizmet hesapları → "Yeni özel anahtar oluştur" (JSON).
//   JSON'un tamamını Supabase'e gizli değişken olarak yükleyin (sohbete/koda yapıştırmayın):
//     supabase secrets set FCM_SERVICE_ACCOUNT="$(cat serenity-firebase-adminsdk.json)"
//   (base64 de kabul edilir: FCM_SERVICE_ACCOUNT=$(base64 -i dosya.json))
//
// Mesaj biçimi: expo-notifications'ın Android'de okuduğu "data-only" yük (Expo Push Service ile aynı):
//   data.title / data.message → görünen metin, data.body → JSON (uygulamaya giden veri), data.channelId.
// Böylece bildirime dokunma, uygulama kapalıyken de mevcut yönlendirme akışıyla (data.href) çalışır.

type ServiceAccount = { project_id: string; client_email: string; private_key: string; token_uri?: string };

let cachedSa: ServiceAccount | null | undefined;
let cachedToken: { value: string; exp: number } | null = null;

function serviceAccount(): ServiceAccount | null {
  if (cachedSa !== undefined) return cachedSa;
  const raw = (Deno.env.get('FCM_SERVICE_ACCOUNT') ?? '').trim();
  cachedSa = null;
  if (!raw) return null;
  for (const text of [raw, safeAtob(raw)]) {
    if (!text) continue;
    try {
      const sa = JSON.parse(text);
      if (sa?.project_id && sa?.client_email && sa?.private_key) {
        cachedSa = { project_id: sa.project_id, client_email: sa.client_email, private_key: sa.private_key, token_uri: sa.token_uri };
        break;
      }
    } catch {
      /* sonraki biçimi dene */
    }
  }
  return cachedSa;
}

function safeAtob(s: string) {
  try {
    return atob(s);
  } catch {
    return '';
  }
}

export const fcmConfigured = () => serviceAccount() !== null;
export const fcmProjectId = () => serviceAccount()?.project_id ?? null;

const b64url = (bytes: Uint8Array | string) => {
  const bin = typeof bytes === 'string' ? bytes : String.fromCharCode(...bytes);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

async function signJwt(sa: ServiceAccount) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: sa.token_uri || 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }),
  );
  const pem = sa.private_key.replace(/\\n/g, '\n').replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${claims}`)));
  return `${header}.${claims}.${b64url(sig)}`;
}

async function accessToken(): Promise<string> {
  const sa = serviceAccount();
  if (!sa) throw new Error('fcm_not_configured');
  if (cachedToken && cachedToken.exp - 60 > Date.now() / 1000) return cachedToken.value;
  const res = await fetch(sa.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: await signJwt(sa) }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.access_token) throw new Error(`fcm_auth_${res.status}`);
  cachedToken = { value: body.access_token, exp: Date.now() / 1000 + Number(body.expires_in || 3600) };
  return cachedToken.value;
}

export type FcmPayload = {
  title: string;
  body: string;
  subtitle?: string | null;
  data: Record<string, unknown>;
  tag?: string;
};

export type FcmResult = 'ok' | 'dead' | 'fail';

function messageFor(token: string, p: FcmPayload) {
  const data: Record<string, string> = {
    title: p.title,
    message: p.body,
    body: JSON.stringify(p.data ?? {}),
    channelId: 'default',
    color: '#2D5925',
  };
  if (p.subtitle) data.subtitle = p.subtitle;
  // Aynı etiketli bildirim bildirim çekmecesinde tekrar etmez (yeniden deneme / çift kayıt).
  if (p.tag) data.tag = p.tag;
  return { message: { token, data, android: { priority: 'HIGH', ttl: '86400s' } } };
}

async function sendOne(token: string, p: FcmPayload, auth: string, projectId: string): Promise<FcmResult> {
  const url = `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${auth}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(messageFor(token, p)),
        signal: AbortSignal.timeout(15_000),
      });
      if (res.ok) return 'ok';
      const err = await res.json().catch(() => null);
      const codes: string[] = (err?.error?.details ?? []).map((d: { errorCode?: string }) => d?.errorCode).filter(Boolean);
      // Uygulama silinmiş / token yenilenmiş: bir daha gönderme.
      if (res.status === 404 || codes.includes('UNREGISTERED')) return 'dead';
      if (codes.includes('INVALID_ARGUMENT') && /registration token/i.test(String(err?.error?.message ?? ''))) return 'dead';
      // Kota / geçici sunucu hatası: bir kez daha dene.
      if (res.status === 429 || res.status >= 500) {
        await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
        continue;
      }
      return 'fail';
    } catch {
      if (attempt === 1) return 'fail';
    }
  }
  return 'fail';
}

/** Token listesine aynı bildirimi gönderir (en fazla `concurrency` istek aynı anda). */
export async function sendFcm(tokens: string[], p: FcmPayload, concurrency = 25): Promise<{ sent: number; failed: number; dead: string[]; error?: string }> {
  const out = { sent: 0, failed: 0, dead: [] as string[] } as { sent: number; failed: number; dead: string[]; error?: string };
  if (!tokens.length) return out;
  let auth: string;
  const projectId = fcmProjectId();
  try {
    auth = await accessToken();
  } catch (e) {
    out.failed = tokens.length;
    out.error = e instanceof Error ? e.message : 'fcm_auth';
    return out;
  }
  let i = 0;
  const worker = async () => {
    while (i < tokens.length) {
      const token = tokens[i++];
      const r = await sendOne(token, p, auth, projectId!);
      if (r === 'ok') out.sent += 1;
      else {
        out.failed += 1;
        if (r === 'dead') out.dead.push(token);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, tokens.length) }, worker));
  return out;
}
