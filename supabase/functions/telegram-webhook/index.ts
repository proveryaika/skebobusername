import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { TelegramClient, MemoryStorage } from "jsr:@mtcute/deno@0.32.8";
import QRCode from "npm:qrcode@1.5.4";
import { PNG } from "npm:pngjs@7.0.0";

const BOT_TOKEN = Deno.env.get("BOT_TOKEN") ?? "";
const WEBHOOK_SECRET = Deno.env.get("TELEGRAM_WEBHOOK_SECRET") ?? "";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const TONCENTER_API_KEY = Deno.env.get("TONCENTER_API_KEY") ?? "";
const TELEGRAM_API_ID = Number(Deno.env.get("TELEGRAM_API_ID") ?? "0");
const TELEGRAM_API_HASH = Deno.env.get("TELEGRAM_API_HASH") ?? "";
const TELEGRAM_SESSION_ENCRYPTION_KEY = Deno.env.get("TELEGRAM_SESSION_ENCRYPTION_KEY") ?? "";
const MTLOGIN_PASSWORD = Deno.env.get("MTLOGIN_PASSWORD") ?? "";
const GRAM_RECEIVE_ADDRESS = "UQDVnyA5v_uLgb7lh_JRe5RfPVhj0MebqrRt0LdlJkavsQuP";

const BOT_OWNER_ID = 8032877285;
const VIP_BADGE_STICKER_SET = "usernamehunt_vip_badge_by_usernamehunt1_bot";
const VIP_BADGE_IMAGE_URL = "https://raw.githubusercontent.com/proveryaika/skebobusername/main/IMG_20261129_161207_169.png";
let vipBadgeCustomEmojiIdCache: string | null | undefined;
// The owner is the only administrator currently configured for this bot.
const BOT_ADMIN_IDS = new Set<number>([BOT_OWNER_ID]);
function isBotAdmin(userId: number) { return BOT_ADMIN_IDS.has(userId); }
const baseMainKeyboard = [
  [{ text: "🔍 Поиск", callback_data: "menu:search" }],
  [{ text: "👤 Профиль", callback_data: "menu:profile" }],
  [{ text: "🏆 Рейтинг недели", callback_data: "menu:leaderboard" }],
  [{ text: "👑 Премиум", callback_data: "menu:premium" }, { text: "💬 Поддержка", callback_data: "menu:support" }],
];
function mainKeyboardFor(userId: number) {
  return { inline_keyboard: [
    ...baseMainKeyboard,
    ...(isBotAdmin(userId) ? [
      [{ text: "👥 Пользователи", callback_data: "admin:users:0" }],
      [{ text: "🛠 Выдать премиум по ID", callback_data: "admin:premium" }],
      [{ text: "🔎 Узнать ID", callback_data: "admin:lookup_username" }],
      [{ text: "🧹 Забрать Premium", callback_data: "admin:revoke_premium" }],
      [{ text: "🎟 Создать промокод", callback_data: "admin:promo:create" }],
      [{ text: "📊 Аналитика продаж", callback_data: "admin:analytics" }],
      [{ text: "🎁 Персональная скидка −10%", callback_data: "admin:personal_offer" }],
      [{ text: "🏷 Скидка на Premium", callback_data: "admin:discount" }]
    ] : []),
  ] };
}
const backMain = [[{ text: "Главное меню", callback_data: "menu:home" }]];
const searchKeyboard = { inline_keyboard: [
  [{ text: "5 букв", callback_data: "mode:five" }, { text: "6 букв", callback_data: "mode:six" }],
  [{ text: "По маске", callback_data: "mode:mask" }, { text: "По слову", callback_data: "mode:word" }],
  [{ text: "Ловушка", callback_data: "mode:trap" }, { text: "Настройки", callback_data: "menu:settings" }],
  [{ text: "💎 Оценить редкость ника", callback_data: "rarity:check" }],
  ...backMain,
]};

const HOLIDAY_HEADER = "🎄❄️ НОВОГОДНИЙ USERNAMEHUNT ❄️🎄\n\n";
const HOLIDAY_BUTTON_DECORATIONS = ["❄️", "🎁", "🔔", "✨", "🦌", "⭐", "⛄", "🎅", "🍬", "🕯️", "🌟", "🧦"];
function withHolidayTheme(method: string, original: Record<string, unknown>) {
  if (!["sendMessage", "editMessageText", "sendPhoto", "editMessageCaption"].includes(method)) return original;
  const body = { ...original };
  for (const [field, entitiesField] of [["text", "entities"], ["caption", "caption_entities"]] as const) {
    const value = body[field];
    if (typeof value !== "string" || value.startsWith(HOLIDAY_HEADER.trim())) continue;
    const decorated = HOLIDAY_HEADER + value;
    const limit = field === "caption" ? 1024 : 4096;
    if (decorated.length <= limit) {
      body[field] = decorated;
      const entities = body[entitiesField];
      if (Array.isArray(entities)) {
        body[entitiesField] = entities.map((entity: any) => ({
          ...entity,
          offset: Number(entity.offset ?? 0) + HOLIDAY_HEADER.length,
        }));
      }
    }
  }
  const markup = body.reply_markup as any;
  if (markup && Array.isArray(markup.inline_keyboard)) {
    let buttonIndex = 0;
    body.reply_markup = {
      ...markup,
      inline_keyboard: markup.inline_keyboard.map((row: any[]) => row.map((button: any) => {
        if (!button || typeof button.text !== "string") return button;
        const decoration = HOLIDAY_BUTTON_DECORATIONS[buttonIndex++ % HOLIDAY_BUTTON_DECORATIONS.length];
        if (HOLIDAY_BUTTON_DECORATIONS.some((emoji) => button.text.endsWith(" " + emoji))) return button;
        const label = button.text + " " + decoration;
        return label.length <= 64 ? { ...button, text: label } : button;
      })),
    };
  }
  return body;
}

async function telegram(method: string, body: Record<string, unknown>) {
  let response: Response | null = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      response = await fetch("https://api.telegram.org/bot" + BOT_TOKEN + "/" + method, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(withHolidayTheme(method, body)),
      });
      if (response.status < 500 && response.status !== 429) break;
      if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
    } catch (error) {
      if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }
  if (!response) throw new Error("Telegram transport error in " + method + ": temporary connection failure");
  const data = await response.json();
  if (!response.ok || !data.ok) {
    const description = String(data?.description ?? "");
    if (method === "answerCallbackQuery" && (description.includes("query is too old") || description.includes("query ID is invalid"))) return null;
    throw new Error("Telegram API " + method + ": " + JSON.stringify(data));
  }
  return data.result;
}



async function telegramMultipart(method: string, form: FormData) {
  const response = await fetch("https://api.telegram.org/bot" + BOT_TOKEN + "/" + method, {
    method: "POST",
    body: form,
  });
  const data = await response.json();
  if (!response.ok || !data.ok) {
    throw new Error("Telegram API " + method + ": " + JSON.stringify(data));
  }
  return data.result;
}

async function ensureVipBadgeCustomEmojiId(): Promise<string | null> {
  if (vipBadgeCustomEmojiIdCache !== undefined) return vipBadgeCustomEmojiIdCache;
  try {
    let stickerSet: any;
    try {
      stickerSet = await telegram("getStickerSet", { name: VIP_BADGE_STICKER_SET });
    } catch (error) {
      if (!String(error).includes("STICKERSET_INVALID")) throw error;

      const imageResponse = await fetch(VIP_BADGE_IMAGE_URL);
      if (!imageResponse.ok) throw new Error("Не удалось загрузить VIP badge из GitHub: " + imageResponse.status);
      const source = PNG.sync.read(new Uint8Array(await imageResponse.arrayBuffer()));
      const size = 100;
      const scale = Math.min(size / source.width, size / source.height);
      const drawWidth = Math.max(1, Math.round(source.width * scale));
      const drawHeight = Math.max(1, Math.round(source.height * scale));
      const offsetX = Math.floor((size - drawWidth) / 2);
      const offsetY = Math.floor((size - drawHeight) / 2);
      const output = new PNG({ width: size, height: size });
      for (let y = 0; y < drawHeight; y++) {
        for (let x = 0; x < drawWidth; x++) {
          const sourceX = Math.min(source.width - 1, Math.floor(x / scale));
          const sourceY = Math.min(source.height - 1, Math.floor(y / scale));
          const sourceIndex = (sourceY * source.width + sourceX) * 4;
          const targetIndex = ((offsetY + y) * size + offsetX + x) * 4;
          output.data[targetIndex] = source.data[sourceIndex];
          output.data[targetIndex + 1] = source.data[sourceIndex + 1];
          output.data[targetIndex + 2] = source.data[sourceIndex + 2];
          output.data[targetIndex + 3] = source.data[sourceIndex + 3];
        }
      }
      const stickerBytes = PNG.sync.write(output, { deflateLevel: 9, deflateStrategy: 3 });
      if (stickerBytes.length > 64 * 1024) {
        throw new Error("VIP badge после уменьшения превышает лимит 64 КБ для статического custom emoji.");
      }

      const form = new FormData();
      form.append("user_id", String(BOT_OWNER_ID));
      form.append("name", VIP_BADGE_STICKER_SET);
      form.append("title", "UsernameHunt VIP Badge");
      form.append("sticker_type", "custom_emoji");
      form.append("needs_repainting", "false");
      form.append("stickers", JSON.stringify([{
        sticker: "attach://vip_badge",
        format: "static",
        emoji_list: ["☑️"],
      }]));
      form.append("vip_badge", new Blob([stickerBytes], { type: "image/png" }), "vip_badge.png");
      await telegramMultipart("createNewStickerSet", form);
      stickerSet = await telegram("getStickerSet", { name: VIP_BADGE_STICKER_SET });
    }

    const sticker = Array.isArray(stickerSet?.stickers)
      ? stickerSet.stickers.find((item: any) => typeof item.custom_emoji_id === "string")
      : null;
    if (!sticker?.custom_emoji_id) throw new Error("Telegram не вернул custom_emoji_id для VIP badge.");
    vipBadgeCustomEmojiIdCache = String(sticker.custom_emoji_id);
    console.info("VIP badge custom emoji ready");
    return vipBadgeCustomEmojiIdCache;
  } catch (error) {
    vipBadgeCustomEmojiIdCache = null;
    console.warn("VIP badge custom emoji unavailable; using Unicode fallback:", String((error as Error)?.message ?? error).slice(0, 220));
    return null;
  }
}

async function sendQrPhoto(chatId: number, url: string, oldMessageId?: number) {
  const png = await QRCode.toBuffer(url, { type: "png", width: 512, margin: 2 });
  const form = new FormData();
  form.append("chat_id", String(chatId));
  form.append("photo", new Blob([png], { type: "image/png" }), "telegram-login-qr.png");
  form.append("caption", "🔐 QR для входа в Telegram\n\nОткрой Telegram на втором устройстве → Настройки → Устройства → Подключить устройство и отсканируй этот QR. Код обновляется автоматически.");
  form.append("reply_markup", JSON.stringify({ inline_keyboard: [[{ text: "Отмена", callback_data: "mtproto:cancel" }]] }));
  const response = await fetch("https://api.telegram.org/bot" + BOT_TOKEN + "/sendPhoto", { method: "POST", body: form });
  const data = await response.json();
  if (!response.ok || !data.ok) throw new Error("Telegram sendPhoto failed: " + String(data.description ?? response.status));
  if (oldMessageId) await telegram("deleteMessage", { chat_id: chatId, message_id: oldMessageId }).catch(() => null);
  return Number(data.result?.message_id ?? 0);
}
async function runMtprotoQrLogin(chatId: number, telegramId: number) {
  const tg = newMtprotoClient();
  const controller = new AbortController();
  // Supabase Free background tasks have a 150s wall-clock ceiling; leave headroom for startup and cleanup.
  const deadline = Date.now() + 130000;
  const timeout = setTimeout(() => controller.abort(), 135000);
  let qrMessageId = 0;
  try {
    await tg.signInQr({
      abortSignal: controller.signal,
      onUrlUpdated: async (url: string, expires: Date) => {
        const current = await getUserMtprotoState(telegramId);
        if (current?.auth_stage === "disconnected") throw new Error("QR_LOGIN_CANCELLED");
        qrMessageId = await sendQrPhoto(chatId, url, qrMessageId || undefined);
        console.info("MTProto QR refreshed", { expiresAt: expires.toISOString() });
      },
      onQrScanned: async () => {
        console.info("MTProto QR scanned; waiting for Telegram authorization");
        await show(chatId, "📲 QR отсканирован. Telegram подтверждает вход…", { inline_keyboard: [[{ text: "Отмена", callback_data: "mtproto:cancel" }]] });
      },
      invalidPasswordCallback: async () => {
        await saveUserMtprotoState(telegramId, "await_qr_password", await encryptMtprotoPayload({ qrPassword: null }));
        await show(chatId, "❌ Telegram не принял пароль 2FA. Попробуй ввести пароль ещё раз в этом личном чате с ботом.", { inline_keyboard: [[{ text: "Отмена", callback_data: "mtproto:cancel" }]] });
      },
      password: async () => {
        await saveUserMtprotoState(telegramId, "await_qr_password", await encryptMtprotoPayload({ qrPassword: null }));
        await show(chatId, "🔐 QR подтверждён. У аккаунта включена двухэтапная защита — введи пароль 2FA в этом личном чате с ботом. Не присылай его сюда, в ChatGPT или кому-либо ещё.", { inline_keyboard: [[{ text: "Отмена", callback_data: "mtproto:cancel" }]] });
        while (Date.now() < deadline) {
          const state = await getUserMtprotoState(telegramId);
          if (state?.auth_stage !== "await_qr_password") throw new Error("QR_LOGIN_CANCELLED");
          if (state.session_ciphertext) {
            const payload = await decryptMtprotoPayload(state.session_ciphertext);
            if (typeof payload.qrPassword === "string" && payload.qrPassword.length) return payload.qrPassword;
          }
          await new Promise((resolve) => setTimeout(resolve, 1200));
        }
        throw new Error("QR_LOGIN_TIMEOUT");
      },
    });
    console.info("MTProto QR authorization completed; persisting session");
    const state = await getUserMtprotoState(telegramId);
    if (state?.auth_stage === "disconnected") {
      await show(chatId, "Подключение отменено. Повтори /mtlogin, если захочешь начать заново.", mainKeyboardFor(telegramId));
      return;
    }
    await finishUserMtprotoAuthorization(tg, chatId, telegramId);
  } catch (error) {
    const state = await getUserMtprotoState(telegramId).catch(() => null);
    if (state?.auth_stage !== "authorized" && state?.auth_stage !== "disconnected") {
      await saveUserMtprotoState(telegramId, "disconnected", null).catch(() => null);
      const message = String((error as Error)?.message ?? error);
      const reason = message.includes("QR_LOGIN_TIMEOUT") || message.includes("AbortError") || message.includes("signal has been aborted")
        ? "Время ожидания QR истекло. Запусти /mtlogin ещё раз."
        : "Не удалось завершить QR-вход. Запусти /mtlogin ещё раз.";
      await show(chatId, "⚠️ " + reason, mainKeyboardFor(telegramId)).catch(() => null);
      console.error("MTProto QR login failed:", message.slice(0, 180));
    }
  } finally {
    clearTimeout(timeout);
    if (qrMessageId) await telegram("deleteMessage", { chat_id: chatId, message_id: qrMessageId }).catch(() => null);
    await tg.disconnect().catch(() => {});
  }
}
async function db(path: string, method = "GET", body?: unknown) {
  const response = await fetch(SUPABASE_URL + "/rest/v1/" + path, {
    method,
    headers: {
      apikey: SERVICE_KEY, authorization: "Bearer " + SERVICE_KEY,
      "content-type": "application/json", prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new Error("Database request failed: " + response.status + " " + await response.text());
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}
function assertMtprotoConfig() {
  if (!Number.isSafeInteger(TELEGRAM_API_ID) || TELEGRAM_API_ID <= 0 ||
      !TELEGRAM_API_HASH || !TELEGRAM_SESSION_ENCRYPTION_KEY ||
      TELEGRAM_SESSION_ENCRYPTION_KEY.length < 32) {
    throw new Error("Не настроены секреты MTProto.");
  }
}
async function mtprotoCryptoKey() {
  assertMtprotoConfig();
  const material = new TextEncoder().encode("skebob-telegram-session-v1:" + TELEGRAM_SESSION_ENCRYPTION_KEY);
  const digest = await crypto.subtle.digest("SHA-256", material);
  return await crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}
async function encryptMtprotoPayload(payload: Record<string, unknown>): Promise<string> {
  const key = await mtprotoCryptoKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const clear = new TextEncoder().encode(JSON.stringify(payload));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, clear));
  const combined = new Uint8Array(iv.length + encrypted.length);
  combined.set(iv, 0);
  combined.set(encrypted, iv.length);
  let binary = "";
  for (const byte of combined) binary += String.fromCharCode(byte);
  return btoa(binary);
}
async function decryptMtprotoPayload(ciphertext: string): Promise<Record<string, unknown>> {
  const key = await mtprotoCryptoKey();
  const raw = Uint8Array.from(atob(ciphertext), (ch) => ch.charCodeAt(0));
  const iv = raw.slice(0, 12);
  const encrypted = raw.slice(12);
  const clear = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, encrypted);
  return JSON.parse(new TextDecoder().decode(clear));
}
async function deleteSensitiveTelegramMessage(chatId: number, messageId: number): Promise<boolean> {
  try {
    await telegram("deleteMessage", { chat_id: chatId, message_id: messageId });
    return true;
  } catch {
    return false;
  }
}
async function getUserMtprotoState(telegramId: number): Promise<any | null> {
  const rows = await db("telegram_mtproto_user_sessions?select=telegram_id,auth_stage,session_ciphertext,updated_at,failed_password_attempts,password_blocked_until&telegram_id=eq." + telegramId + "&limit=1");
  return Array.isArray(rows) && rows.length ? rows[0] : null;
}
async function saveUserMtprotoState(telegramId: number, auth_stage: string, session_ciphertext: string | null) {
  await db("telegram_mtproto_user_sessions?on_conflict=telegram_id", "POST", {
    telegram_id: telegramId, auth_stage, session_ciphertext, updated_at: new Date().toISOString(),
  });
}
async function getMtprotoState(): Promise<any | null> {
  const rows = await db("telegram_mtproto_state?select=auth_stage,session_ciphertext,updated_at&id=eq.true&limit=1");
  return Array.isArray(rows) && rows.length ? rows[0] : null;
}
async function saveMtprotoState(auth_stage: string, session_ciphertext: string | null) {
  await db("telegram_mtproto_state?on_conflict=id", "POST", {
    id: true, auth_stage, session_ciphertext, updated_at: new Date().toISOString(),
  });
}
function newMtprotoClient() {
  assertMtprotoConfig();
  return new TelegramClient({
    apiId: TELEGRAM_API_ID,
    apiHash: TELEGRAM_API_HASH,
    storage: new MemoryStorage(),
  });
}
async function loadMtprotoClient(ciphertext: string) {
  const tg = newMtprotoClient();
  const payload = await decryptMtprotoPayload(ciphertext);
  if (typeof payload.session !== "string" || !payload.session) throw new Error("Сессия Telegram повреждена.");
  await tg.importSession(payload.session);
  return { tg, payload };
}
async function finishUserMtprotoAuthorization(tg: any, chatId: number, telegramId: number) {
  const me = await tg.getMe();
  if (me.isBot || Number(me.id) !== telegramId) {
    await saveUserMtprotoState(telegramId, "disconnected", null);
    await show(chatId, "⛔ Telegram вернул другой аккаунт. Подключение отменено — повтори /mtlogin и отсканируй QR именно своим аккаунтом.", mainKeyboardFor(telegramId));
    return;
  }
  const session = await tg.exportSession();
  const ciphertext = await encryptMtprotoPayload({ session });
  await saveUserMtprotoState(telegramId, "authorized", ciphertext);
  await show(chatId, "✅ Твой Telegram-аккаунт подключён. Он будет использоваться только для твоих поисков. Сессия хранится в Supabase в зашифрованном виде.", mainKeyboardFor(telegramId));
}
async function finishMtprotoAuthorization(tg: any, chatId: number) {
  const me = await tg.getMe();
  if (me.isBot || Number(me.id) !== BOT_OWNER_ID) {
    await saveMtprotoState("disconnected", null);
    await show(chatId, "⛔ Авторизован не тот Telegram-аккаунт. Подключи аккаунт владельца бота и начни заново командой /mtlogin.", mainKeyboardFor(BOT_OWNER_ID));
    return;
  }
  const session = await tg.exportSession();
  const ciphertext = await encryptMtprotoPayload({ session });
  await saveMtprotoState("authorized", ciphertext);
  await show(chatId, "✅ Telegram-аккаунт подключён. Теперь поиск будет проверять доступность через официальный метод Telegram. Сессию сохранил в Supabase в зашифрованном виде.", mainKeyboardFor(BOT_OWNER_ID));
}
async function handleUserMtprotoAuthMessage(chatId: number, text: string, state: any, telegramId: number) {
  if (state.auth_stage !== "await_qr_password") return;
  if (!text || text.length > 256) {
    await show(chatId, "Введи пароль 2FA (до 256 символов) или нажми «Отмена».", { inline_keyboard: [[{ text: "Отмена", callback_data: "mtproto:cancel" }]] });
    return;
  }
  const payload = state.session_ciphertext ? await decryptMtprotoPayload(state.session_ciphertext) : {};
  payload.qrPassword = text;
  await saveUserMtprotoState(telegramId, "await_qr_password", await encryptMtprotoPayload(payload));
  await show(chatId, "🔐 Пароль 2FA передан на проверку Telegram. Сообщение удалено из чата; значение хранится временно в зашифрованном виде.", { inline_keyboard: [[{ text: "Отмена", callback_data: "mtproto:cancel" }]] });
}
async function handleMtprotoAuthMessage(chatId: number, text: string, state: any) {
  if (state.auth_stage === "await_qr_password") {
    if (!text || text.length > 256) {
      await show(chatId, "Введи пароль 2FA (до 256 символов) или нажми «Отмена».", { inline_keyboard: [[{ text: "Отмена", callback_data: "mtproto:cancel" }]] });
      return;
    }
    const payload = state.session_ciphertext ? await decryptMtprotoPayload(state.session_ciphertext) : {};
    payload.qrPassword = text;
    await saveMtprotoState("await_qr_password", await encryptMtprotoPayload(payload));
    await show(chatId, "🔐 Пароль передан для проверки Telegram. Подожди завершения подключения.", { inline_keyboard: [[{ text: "Отмена", callback_data: "mtproto:cancel" }]] });
    return;
  }

  if (state.auth_stage === "await_phone") {
    const phone = text.replace(/[\s()-]/g, "");
    if (!/^\+?[0-9]{7,15}$/.test(phone)) {
      await show(chatId, "Введи номер телефона в международном формате, например +491234567890.", { inline_keyboard: [[{ text: "Отмена", callback_data: "mtproto:cancel" }], ...backMain] });
      return;
    }
    const tg = newMtprotoClient();
    try {
      const sent = await tg.sendCode({ phone });
      if (!("phoneCodeHash" in sent)) {
        await finishMtprotoAuthorization(tg, chatId);
        return;
      }
      // Log only Telegram's delivery metadata; never log phone numbers, codes or session data.
      console.info("MTProto sendCode delivery", {
        type: String((sent as any).type ?? "unknown"),
        nextType: String((sent as any).nextType ?? "unknown"),
        timeout: Number((sent as any).timeout ?? 0),
      });
      const session = await tg.exportSession();
      const ciphertext = await encryptMtprotoPayload({ session, phone, phoneCodeHash: sent.phoneCodeHash });
      await saveMtprotoState("await_code", ciphertext);
      await show(chatId,
        "📩 Telegram принял запрос на вход. Способ и место доставки выбирает сам Telegram — бот не может назначить отправителя или принудительно выбрать чат.\n\nПроверь официальные уведомления Telegram внутри приложения. Не ориентируйся только на имя или номер отправителя. Если код не появился, напиши /mtstatus и сообщи мне.",
        { inline_keyboard: [[{ text: "Отмена", callback_data: "mtproto:cancel" }], ...backMain] });
    } catch (error) {
      const raw = String((error as Error)?.message ?? error);
      const safe = raw.match(/PHONE_NUMBER_INVALID|PHONE_NUMBER_BANNED|PHONE_PASSWORD_FLOOD|PHONE_NUMBER_FLOOD|API_ID_INVALID|API_HASH_INVALID|FLOOD_WAIT_\d+|NETWORK_MIGRATE_\d+|PHONE_CODE_EXPIRED|AUTH_RESTART|CONNECTION\\w*/)?.[0] ?? "UNKNOWN_ERROR";
      console.error("MTProto sendCode failed:", safe);
      await show(chatId, "⚠️ Telegram не смог отправить запрос на код. Причина: " + safe + ". Не запрашивай код многократно; попробуй позже или пришли мне этот текст ошибки.", mainKeyboardFor(BOT_OWNER_ID));
    } finally {
      await tg.disconnect().catch(() => {});
    }
    return;
  }
  if (state.auth_stage === "await_code") {
    if (!/^[0-9]{4,8}$/.test(text)) {
      await show(chatId, "Введи код из сообщения Telegram от 777000 — только цифры.", { inline_keyboard: [[{ text: "Отмена", callback_data: "mtproto:cancel" }], ...backMain] });
      return;
    }
    const loaded = await loadMtprotoClient(state.session_ciphertext);
    const tg = loaded.tg;
    try {
      try {
        await tg.signIn({
          phone: String(loaded.payload.phone ?? ""),
          phoneCodeHash: String(loaded.payload.phoneCodeHash ?? ""),
          phoneCode: text,
        });
        await finishMtprotoAuthorization(tg, chatId);
      } catch (error) {
        const message = String((error as Error)?.message ?? error);
        if (message.includes("SESSION_PASSWORD_NEEDED")) {
          const session = await tg.exportSession();
          const ciphertext = await encryptMtprotoPayload({ session });
          await saveMtprotoState("await_password", ciphertext);
          await show(chatId, "🔐 У аккаунта включена двухэтапная защита. Введи пароль 2FA в этом личном чате с ботом. Не присылай его сюда, в ChatGPT или кому-либо ещё.", { inline_keyboard: [[{ text: "Отмена", callback_data: "mtproto:cancel" }], ...backMain] });
        } else if (message.includes("PHONE_CODE_INVALID")) {
          await show(chatId, "❌ Код неверный. Проверь сообщение от 777000 и введи код ещё раз.", { inline_keyboard: [[{ text: "Отмена", callback_data: "mtproto:cancel" }], ...backMain] });
        } else if (message.includes("PHONE_CODE_EXPIRED")) {
          await saveMtprotoState("await_phone", null);
          await show(chatId, "⌛ Код устарел. Начни подключение заново командой /mtlogin.", mainKeyboardFor(BOT_OWNER_ID));
        } else {
          await show(chatId, "⚠️ Telegram не принял код. Попробуй ещё раз или начни заново через /mtlogin.", { inline_keyboard: [[{ text: "Отмена", callback_data: "mtproto:cancel" }], ...backMain] });
        }
      }
    } finally {
      await tg.disconnect().catch(() => {});
    }
    return;
  }
  if (state.auth_stage === "await_password") {
    const loaded = await loadMtprotoClient(state.session_ciphertext);
    const tg = loaded.tg;
    try {
      try {
        await tg.checkPassword(text);
        await finishMtprotoAuthorization(tg, chatId);
      } catch (_error) {
        await show(chatId, "❌ Не удалось подтвердить пароль 2FA. Проверь его и попробуй ещё раз.", { inline_keyboard: [[{ text: "Отмена", callback_data: "mtproto:cancel" }], ...backMain] });
      }
    } finally {
      await tg.disconnect().catch(() => {});
    }
  }
}


function screen(text: string, reply_markup: unknown = { inline_keyboard: backMain }) {
  return { text, reply_markup };
}
async function show(chatId: number, text: string, reply_markup: unknown, entities?: unknown[]) {
  return await telegram("sendMessage", {
    chat_id: chatId, text, reply_markup,
    ...(entities?.length ? { entities } : {}),
  });
}

async function processWeeklyAwardNotifications() {
  const helsinkiDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Helsinki", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  const [year, month, day] = helsinkiDate.split("-").map(Number);
  const localDate = new Date(Date.UTC(year, month - 1, day));
  const weekday = localDate.getUTCDay();
  localDate.setUTCDate(localDate.getUTCDate() - ((weekday + 6) % 7));
  const monday = localDate.toISOString().slice(0, 10);
  const rows = await db(
    "weekly_leaderboard?select=period_start,telegram_id,premium_awarded,awarded_duration_seconds&notification_sent_at=is.null&period_start=gte." + monday + "&order=period_start.asc&limit=50"
  );
  for (const row of Array.isArray(rows) ? rows : []) {
    const targetId = Number(row.telegram_id);
    if (!Number.isSafeInteger(targetId) || targetId <= 0) continue;
    const message = row.premium_awarded === true
      ? "🏆 ПОЗДРАВЛЯЕМ!\n━━━━━━━━━━━━━━\n\nТы занял 1-е место в рейтинге недели!\n\n👑 Тебе начислен Premium Classic на 1 день. Если Classic уже был активен, его срок продлён. Спасибо за активность!"
      : "💎 РЕЗУЛЬТАТ РЕЙТИНГА\n━━━━━━━━━━━━━━\n\nТы показал лучший результат недели, но у тебя активен Premium VIP. VIP не получает дополнительную награду Premium Classic.\n\n🎁 Награда передана следующему участнику без активного VIP. Спасибо за участие!";
    try {
      await show(targetId, message, mainKeyboardFor(targetId));
      await db(
        "weekly_leaderboard?period_start=eq." + encodeURIComponent(String(row.period_start)) +
        "&telegram_id=eq." + targetId + "&notification_sent_at=is.null",
        "PATCH",
        { notification_sent_at: new Date().toISOString() }
      );
    } catch (error) {
      console.error("Weekly award notification failed", targetId, String((error as Error)?.message ?? error).slice(0, 160));
    }
  }
}

async function copyBroadcastMessage(chatId: number, sourceChatId: number, sourceMessageId: number): Promise<number | null> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const response = await fetch("https://api.telegram.org/bot" + BOT_TOKEN + "/copyMessage", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, from_chat_id: sourceChatId, message_id: sourceMessageId }),
    });
    const data = await response.json();
    if (response.ok && data.ok) return Number(data.result?.message_id ?? 0) || null;
    const errorCode = Number(data?.error_code ?? response.status);
    if (errorCode === 429) {
      const retryAfter = Math.max(1, Math.min(60, Number(data?.parameters?.retry_after ?? 2)));
      await new Promise((resolve) => setTimeout(resolve, retryAfter * 1000 + 250));
      continue;
    }
    if (errorCode === 400 || errorCode === 403) return null;
    console.warn("Broadcast copy failed", { errorCode });
    return false;
  }
  return null;
}

async function deleteLastBroadcast(chatId: number) {
  const runs = await db("broadcast_runs?select=id,status,sent,failed,deleted&order=created_at.desc&limit=1");
  if (!Array.isArray(runs) || !runs.length) {
    await show(chatId, "ℹ️ Пока нет рассылок, отправленных с сохранением ID сообщений.", mainKeyboardFor(BOT_OWNER_ID));
    return;
  }
  const run = runs[0];
  if (run.status === "running" || run.status === "deleting") {
    await show(chatId, "⏳ Последняя рассылка ещё выполняется. Удаление пока недоступно.", mainKeyboardFor(BOT_OWNER_ID));
    return;
  }
  const runId = String(run.id);
  await db("broadcast_runs?id=eq." + encodeURIComponent(runId), "PATCH", { status: "deleting" });
  let deleted = 0, failed = 0;
  try {
    while (true) {
      const rows = await db("broadcast_deliveries?select=id,chat_id,message_id&run_id=eq." + encodeURIComponent(runId) + "&deleted_at=is.null&order=id.asc&limit=100");
      if (!Array.isArray(rows) || !rows.length) break;
      for (const row of rows) {
        try {
          await telegram("deleteMessage", { chat_id: Number(row.chat_id), message_id: Number(row.message_id) });
          await db("broadcast_deliveries?id=eq." + row.id, "PATCH", { deleted_at: new Date().toISOString() });
          deleted++;
        } catch (_error) {
          failed++;
        }
      }
    }
    await db("broadcast_runs?id=eq." + encodeURIComponent(runId), "PATCH", { status: failed ? "partially_deleted" : "deleted", deleted });
    await show(chatId, "🗑 УДАЛЕНИЕ РАССЫЛКИ ЗАВЕРШЕНО\n━━━━━━━━━━━━━━\n\n✅ Удалено: " + deleted + "\n⚠️ Не удалось удалить: " + failed + "\n\nTelegram может запрещать удаление старых сообщений (старше 48 часов).", mainKeyboardFor(BOT_OWNER_ID));
  } catch (error) {
    await db("broadcast_runs?id=eq." + encodeURIComponent(runId), "PATCH", { status: "partially_deleted", deleted }).catch(() => null);
    await show(chatId, "⚠️ Удаление остановилось из-за ошибки. Удалено: " + deleted + ". Попробуй ещё раз.", mainKeyboardFor(BOT_OWNER_ID));
  }
}

async function runBroadcastBatch(job: any) {
  const sourceChatId = Number(job.source_chat_id);
  const sourceMessageId = Number(job.source_message_id);
  let lastId = Number(job.last_id ?? 0);
  let sent = Number(job.sent ?? 0);
  let failed = Number(job.failed ?? 0);
  const runId = String(job.run_id ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(runId)) throw new Error("Не указан ID рассылки.");
  if (!Number.isSafeInteger(sourceChatId) || !Number.isSafeInteger(sourceMessageId) ||
      !Number.isSafeInteger(lastId) || !Number.isSafeInteger(sent) || !Number.isSafeInteger(failed)) {
    throw new Error("Некорректные параметры глобальной рассылки.");
  }
  try {
    const users = await db("profiles?select=telegram_id&telegram_id=gt." + lastId + "&order=telegram_id.asc&limit=250");
    const rows = Array.isArray(users) ? users : [];
    for (const row of rows) {
      const targetId = Number(row.telegram_id);
      lastId = targetId;
      if (!Number.isSafeInteger(targetId) || targetId <= 0 || targetId === BOT_OWNER_ID) continue;
      const copiedMessageId = await copyBroadcastMessage(targetId, sourceChatId, sourceMessageId);
      if (copiedMessageId) {
        sent++;
        await db("broadcast_deliveries", "POST", { run_id: runId, chat_id: targetId, message_id: copiedMessageId });
      } else failed++;
      await db("broadcast_runs?id=eq." + encodeURIComponent(runId), "PATCH", { sent, failed });
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    if (rows.length === 250) {
      await show(sourceChatId, "📢 Рассылка продолжается…\n\nУже доставлено: " + sent + "\nНе доставлено: " + failed, mainKeyboardFor(BOT_OWNER_ID));
      const response = await fetch(SUPABASE_URL + "/functions/v1/telegram-webhook?forceFunctionRegion=eu-west-2", {
        method: "POST",
        headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": WEBHOOK_SECRET },
        body: JSON.stringify({
          __broadcast_worker: true, source_chat_id: sourceChatId, source_message_id: sourceMessageId,
          run_id: runId, last_id: lastId, sent, failed,
        }),
      });
      if (!response.ok) throw new Error("Не удалось запустить следующий пакет рассылки: HTTP " + response.status);
      return;
    }
    await db("broadcast_runs?id=eq." + encodeURIComponent(runId), "PATCH", { status: "completed", sent, failed });
    await show(sourceChatId,
      "✅ ГЛОБАЛЬНАЯ РАССЫЛКА ЗАВЕРШЕНА\n━━━━━━━━━━━━━━\n\n📨 Доставлено: " + sent + "\n⚠️ Не доставлено: " + failed,
      mainKeyboardFor(BOT_OWNER_ID));
  } catch (error) {
    await db("broadcast_runs?id=eq." + encodeURIComponent(runId), "PATCH", { status: "failed", sent, failed }).catch(() => null);
    console.error("Global broadcast failed:", String((error as Error)?.message ?? error).slice(0, 250));
    await show(sourceChatId,
      "⚠️ Рассылка остановилась из-за технической ошибки.\n\nУже доставлено: " + sent + "\nНе доставлено: " + failed + "\nПоследний обработанный ID: " + lastId,
      mainKeyboardFor(BOT_OWNER_ID)).catch(() => null);
  }
}
function pick(chars: string) { return chars[Math.floor(Math.random() * chars.length)]; }
function randomTail(length: number, chars: string) {
  let out = "";
  for (let i = 0; i < length; i++) out += pick(chars);
  return out;
}
function unique(items: string[]) { return [...new Set(items)]; }

function calculateUsernameRarity(input: string) {
  const username = input.toLowerCase();
  const commonWords = new Set([
    "admin", "angel", "apple", "baby", "black", "blue", "boss", "crypto", "dark",
    "dream", "elite", "fire", "game", "ghost", "gold", "happy", "king", "love",
    "moon", "music", "nova", "official", "pro", "queen", "real", "star", "storm",
    "super", "vip", "wave", "world", "zero",
  ]);
  let score = 45;
  const reasons: string[] = [];
  if (username.length <= 5) { score += 25; reasons.push("очень короткий ник"); }
  else if (username.length === 6) { score += 20; reasons.push("короткий ник"); }
  else if (username.length === 7) { score += 14; reasons.push("компактная длина"); }
  else if (username.length === 8) { score += 9; reasons.push("умеренная длина"); }
  else if (username.length <= 10) { score += 4; reasons.push("удобная длина"); }
  else if (username.length > 14) { score -= 8; reasons.push("длинная комбинация"); }

  if (/^[a-z]+$/.test(username)) { score += 8; reasons.push("только буквы"); }
  if (/\d/.test(username)) { score -= 9; reasons.push("есть цифры"); }
  if (/_/.test(username)) { score -= 12; reasons.push("есть подчёркивание"); }
  if (/(.)\1\1/.test(username)) { score -= 6; reasons.push("есть тройные повторы"); }
  else if (/(.)\1/.test(username)) { score -= 2; reasons.push("есть повтор символа"); }

  const letters = username.replace(/[^a-z]/g, "");
  const vowels = (letters.match(/[aeiou]/g) ?? []).length;
  const vowelRatio = letters.length ? vowels / letters.length : 0;
  const hasHardCluster = /[bcdfghjklmnpqrstvwxyz]{4,}/.test(letters) || /[aeiou]{3,}/.test(letters);
  if (letters.length >= 4 && vowelRatio >= 0.2 && vowelRatio <= 0.6 && !hasHardCluster) {
    score += 8;
    reasons.push("легко произносится");
  } else if (letters.length >= 4 && hasHardCluster) {
    score -= 5;
    reasons.push("сложно произнести");
  }

  if (commonWords.has(username)) {
    score += 12;
    reasons.push("узнаваемое словарное слово");
  }
  if (username.length >= 5 && username === [...username].reverse().join("")) {
    score += 5;
    reasons.push("палиндром");
  }

  score = Math.max(1, Math.min(100, Math.round(score)));
  const category = score >= 90 ? "Экстремально редкий"
    : score >= 80 ? "Очень редкий"
    : score >= 65 ? "Редкий"
    : score >= 50 ? "Выше среднего"
    : score >= 35 ? "Обычный"
    : "Сложная комбинация";
  return {
    score,
    category,
    reasons: reasons.slice(0, 4),
    note: "Оценка основана на длине и структуре символов. Это не проверка рыночной стоимости и не гарантия доступности.",
  };
}

function generateReadable(length: number): string {
  const consonants = "bcdfghjklmnpqrstvwxz", vowels = "aeiou";
  let value = pick("abcdefghijklmnopqrstuvwxyz");
  for (let i = 1; i < length; i++) value += pick(vowels.includes(value[value.length - 1]) ? consonants : vowels);
  return value;
}
async function getSearchMode(userId: number): Promise<"readable" | "random"> {
  const rows = await db("profiles?select=search_mode&telegram_id=eq." + userId + "&limit=1");
  return rows?.[0]?.search_mode === "random" ? "random" : "readable";
}
async function setSearchMode(userId: number, mode: "readable" | "random") {
  await db("profiles?telegram_id=eq." + userId, "PATCH", { search_mode: mode });
}
async function showSearchSettings(userId: number, chatId: number, messageId?: number) {
  const mode = await getSearchMode(userId), readable = mode === "readable";
  const text = "⚙️ Настройки поиска\n━━━━━━━━━━━━━━\n\n📋 Режим · " + (readable ? "Читабельный" : "Рандомный") +
    "\n\n" + (readable ? "✅ Читабельный — ищет произносимые ники\nРандомный — любые случайные комбинации" : "Читабельный — ищет произносимые ники\n✅ Рандомный — любые случайные комбинации") +
    "\n\n💡 Нажми на режим, чтобы переключить";
  const markup = { inline_keyboard: [
    [{ text: (readable ? "✅ " : "") + "Читабельный", callback_data: "settings:mode:readable" }],
    [{ text: (!readable ? "✅ " : "") + "Рандомный", callback_data: "settings:mode:random" }],
    [{ text: "⬅️ В меню поиска", callback_data: "menu:search" }], ...backMain
  ]};
  if (messageId) await telegram("editMessageText", { chat_id: chatId, message_id: messageId, text, reply_markup: markup });
  else await show(chatId, text, markup);
}

function generateByLength(length: number, digits: boolean, count = 1): string[] {
  const letters = "abcdefghijklmnopqrstuvwxyz";
  const rest = digits ? letters + "0123456789" : letters;
  const results: string[] = [];
  while (results.length < count) results.push(pick(letters) + randomTail(length - 1, rest));
  return unique(results).slice(0, count);
}
function generateFromWord(input: string, count = 1): string[] {
  const word = input.toLowerCase().replace(/[^a-z0-9_]/g, "").replace(/^\d+/, "").slice(0, 20);
  if (word.length < 2) throw new Error("Введи слово минимум из 2 латинских букв или цифр.");
  const suffixes = ["_", "x", "tv", "hub", "pro", "one", "777", "01", "hq", "go", "it", "lab"];
  const results: string[] = [];
  for (const suffix of suffixes) {
    const candidate = (word + suffix).slice(0, 32);
    if (candidate.length >= 5 && /^[a-z]/.test(candidate)) results.push(candidate);
  }
  while (results.length < count) {
    results.push((word.slice(0, Math.min(word.length, 8)) + randomTail(5, "abcdefghijklmnopqrstuvwxyz0123456789")).slice(0, 32));
  }
  return unique(results).slice(0, count);
}
function generateFromMask(maskInput: string, count = 1): string[] {
  const mask = maskInput.toLowerCase().replace(/\s/g, "");
  if (mask.length < 5 || mask.length > 32 || !/^[a-z][a-z0-9_?]*$/.test(mask)) {
    throw new Error("Маска должна быть длиной 5–32 символа, начинаться с буквы и содержать только a-z, 0-9, _ и ?.");
  }
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  const results: string[] = [];
  for (let i = 0; i < count * 4 && results.length < count; i++) {
    let value = "";
    for (const ch of mask) value += ch === "?" ? pick(chars) : ch;
    results.push(value);
  }
  return unique(results).slice(0, count);
}
function generateTrap(count = 1): string[] {
  const parts = ["ghost", "vibe", "dark", "wave", "flex", "nova", "byte", "zero", "void", "echo", "rare", "moon"];
  const results: string[] = [];
  while (results.length < count) {
    const part = pick(parts);
    const suffix = pick("abcdefghijklmnopqrstuvwxyz") + pick("0123456789");
    results.push((part + suffix).slice(0, 7));
  }
  return unique(results).slice(0, count);
}

async function setSession(userId: number, state: string, payload: Record<string, unknown> = {}) {
  await db("bot_sessions?on_conflict=telegram_id", "POST", { telegram_id: userId, state, payload, updated_at: new Date().toISOString() });
}
async function getSession(userId: number) {
  const rows = await db("bot_sessions?select=state,payload&telegram_id=eq." + userId + "&limit=1");
  return Array.isArray(rows) && rows.length ? rows[0] : null;
}
async function clearSession(userId: number) {
  await db("bot_sessions?telegram_id=eq." + userId, "DELETE");
}

async function grantPremiumMinutes(targetUserId: number, minutes: number, tier: "classic" | "vip") {
  const rows = await db("profiles?select=premium_until,premium_type&telegram_id=eq." + targetUserId + "&limit=1");
  if (!Array.isArray(rows) || !rows.length) throw new Error("Профиль с таким ID не найден. Проверь ID и отправь его ещё раз.");
  const now = Date.now();
  const current = rows[0].premium_until ? new Date(rows[0].premium_until).getTime() : 0;
  const base = Number.isFinite(current) ? Math.max(now, current) : now;
  const until = new Date(base + minutes * 60_000).toISOString();
  const premium_type = current > now && rows[0].premium_type === "vip" ? "vip" : tier;
  await db("profiles?telegram_id=eq." + targetUserId, "PATCH", { premium_until: until, premium_type, updated_at: new Date().toISOString() });
  return { until, premium_type };
}

async function notifyOwnerPromoAttempt(user: any, code: string, status: string, details: { durationMinutes?: number; premiumUntil?: string } = {}) {
  const name = [user?.first_name, user?.last_name].filter(Boolean).join(" ") || "Не указано";
  const username = user?.username ? "@" + user.username : "не указан";
  const statusLabels: Record<string, string> = {
    ok: "✅ УСПЕШНО АКТИВИРОВАН",
    not_found: "❌ ПРОМОКОД НЕ НАЙДЕН ИЛИ ОТКЛЮЧЁН",
    already_used: "⚠️ ПОЛЬЗОВАТЕЛЬ УЖЕ АКТИВИРОВАЛ ЭТОТ КОД",
    exhausted: "⚠️ ЛИМИТ АКТИВАЦИЙ ИСЧЕРПАН",
    invalid_format: "⚠️ НЕВЕРНЫЙ ФОРМАТ ПРОМОКОДА",
    error: "❌ ОШИБКА ПРИ ОБРАБОТКЕ",
  };
  const duration = Number(details.durationMinutes ?? 0);
  const durationLabel = duration > 0
    ? (duration % 1440 === 0 ? (duration / 1440) + " дн." : duration + " мин.")
    : "не начислен";
  const lines = [
    "🎟 ПОПЫТКА ВВОДА ПРОМОКОДА",
    "━━━━━━━━━━━━━━━━━━",
    "👤 Имя: " + name,
    "🔗 Username: " + username,
    "🆔 Telegram ID: " + String(user?.id ?? "неизвестен"),
    "🎫 Промокод: " + code,
    "📌 Результат: " + (statusLabels[status] ?? status),
    "👑 Premium начислено: " + durationLabel,
    "🕒 Время: " + new Date().toLocaleString("ru-RU", { timeZone: "Europe/Moscow" }),
  ];
  if (details.premiumUntil) lines.push("📅 Premium действует до: " + new Date(details.premiumUntil).toLocaleString("ru-RU", { timeZone: "Europe/Moscow" }));
  await show(BOT_OWNER_ID, lines.join("\n"), mainKeyboardFor(BOT_OWNER_ID)).catch((error) => {
    console.error("Could not notify owner about promo attempt:", String((error as Error)?.message ?? error).slice(0, 180));
  });
}

async function handleStart(message: any) {
  const user = message.from;
  const chatId = message.chat.id;
  await db("profiles?on_conflict=telegram_id", "POST", {
    telegram_id: user.id, telegram_username: user.username ?? null,
    first_name: user.first_name ?? null, last_name: user.last_name ?? null,
    language_code: user.language_code ?? null,
  });
  // Passive registration-spike detection: notify the owner, never auto-ban.
  try {
    const rows = await db("rpc/check_bot_registration_spike", "POST", {});
    const spike = Array.isArray(rows) ? rows[0] : rows;
    if (spike?.alerted === true) {
      const count2 = Number(spike.registrations_2m ?? 0);
      const count10 = Number(spike.registrations_10m ?? 0);
      const count60 = Number(spike.registrations_1h ?? 0);
      await show(BOT_OWNER_ID,
        "🚨 ПОДОЗРИТЕЛЬНЫЙ ВСПЛЕСК РЕГИСТРАЦИЙ\n━━━━━━━━━━━━━━\n\n" +
        "За последние 2 минуты: " + count2 + "\n" +
        "За последние 10 минут: " + count10 + "\n" +
        "За последний час: " + count60 + "\n\n" +
        "Порог: 8 регистраций за 2 минуты или 20 за 10 минут.\n" +
        "Повторное уведомление — не чаще раза в 15 минут.\n\n" +
        "⚠️ Это сигнал подозрительной активности, а не доказательство накрутки. Автоматической блокировки нет.",
        mainKeyboardFor(BOT_OWNER_ID));
    }
  } catch (error) {
    console.warn("Registration spike monitor failed:", String((error as Error)?.message ?? error).slice(0, 180));
  }
  await clearSession(user.id);
  await show(chatId, "🔍 UsernameHunt — главное меню\n━━━━━━━━━━━━━━\n\nВыберите раздел 👇", mainKeyboardFor(user.id));
}

async function getMtprotoFloodCooldown(): Promise<number> {
  const rows = await db("mtproto_flood_cooldown?select=blocked_until&id=eq.true&limit=1").catch(() => []);
  const until = Array.isArray(rows) && rows[0]?.blocked_until ? new Date(rows[0].blocked_until).getTime() : 0;
  return Math.max(0, Math.ceil((until - Date.now()) / 1000));
}
async function setMtprotoFloodCooldown(seconds: number) {
  const until = new Date(Date.now() + seconds * 1000).toISOString();
  await db("mtproto_flood_cooldown?on_conflict=id", "POST", { id: true, blocked_until: until, updated_at: new Date().toISOString() });
}
async function findFreeUsername(candidates: string[], telegramId: number): Promise<string | null> {
  // A connected personal account is used only for searches initiated by that same Telegram user.
  // If the user has not connected one, preserve the existing owner service session.
  const personalState = await getUserMtprotoState(telegramId);
  const usingPersonal = personalState?.auth_stage === "authorized" && !!personalState.session_ciphertext;
  const state = usingPersonal ? personalState : await getMtprotoState();
  const expectedAccountId = usingPersonal ? telegramId : BOT_OWNER_ID;
  if (!state || state.auth_stage !== "authorized" || !state.session_ciphertext) {
    throw new Error("Нет подключённого Telegram-аккаунта для проверки. Выполни /mtlogin в личном чате с ботом.");
  }
  const loaded = await loadMtprotoClient(state.session_ciphertext);
  const tg = loaded.tg;
  try {
    const me = await tg.getMe();
    if (me.isBot || Number(me.id) !== expectedAccountId) {
      if (usingPersonal) await saveUserMtprotoState(telegramId, "disconnected", null);
      else await saveMtprotoState("disconnected", null);
      throw new Error("Подключённый Telegram-аккаунт не совпадает с ожидаемым. Повтори /mtlogin.");
    }
    // Reuse recent negative checks so repeated searches do not hit Telegram again.
    const validCandidates = unique(candidates.filter((username) => /^[a-z][a-z0-9_]{4,31}$/.test(username)));
    let cachedUnavailable = new Set<string>();
    try {
      const filter = validCandidates.map((username) => encodeURIComponent(username)).join(",");
      if (filter) {
        const cached = await db(
          "username_check_cache?select=username&username=in.(" + filter + ")&expires_at=gt." + encodeURIComponent(new Date().toISOString())
        );
        cachedUnavailable = new Set((Array.isArray(cached) ? cached : []).map((row: any) => String(row.username)));
      }
    } catch (error) {
      console.warn("Username negative cache read failed; continuing without cache:", String(error).slice(0, 160));
    }

    const newlyUnavailable: string[] = [];
    let found: string | null = null;
    let attempts = 0;
    // Four checks with a ten-second gap reduce sustained MTProto request pressure.
    for (const username of validCandidates) {
      if (cachedUnavailable.has(username)) continue;
      if (attempts >= 4) break;
      attempts++;
      try {
        const available = await tg.call({ _: "account.checkUsername", username });
        if (available === true) {
          // Require a second independent Telegram check before reporting a free name.
          // If resolveUsername returns a peer, the username already resolves to an account/channel.
          // USERNAME_NOT_OCCUPIED is the expected confirmation that no public peer exists.
          try {
            await tg.call({ _: "contacts.resolveUsername", username });
            newlyUnavailable.push(username);
            continue;
          } catch (resolveError) {
            const resolveMessage = String((resolveError as Error)?.message ?? resolveError);
            if (!/USERNAME_NOT_OCCUPIED/.test(resolveMessage)) throw resolveError;
          }
          found = username;
          break;
        }
        newlyUnavailable.push(username);
      } catch (error) {
        const message = String((error as Error)?.message ?? error);
        if (!/USERNAME_(?:INVALID|OCCUPIED|PURCHASE_AVAILABLE)/.test(message)) throw error;
        newlyUnavailable.push(username);
      }
      if (attempts < 4) await new Promise((resolve) => setTimeout(resolve, 10000));
    }

    if (newlyUnavailable.length) {
      try {
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
        await db("username_check_cache?on_conflict=username", "POST", newlyUnavailable.map((username) => ({
          username, checked_at: new Date().toISOString(), expires_at: expiresAt,
        })));
      } catch (error) {
        console.warn("Username negative cache write failed:", String(error).slice(0, 160));
      }
    }
    return found;
  } finally {
    await tg.disconnect().catch(() => {});
  }
}

function againSearchCallback(mode: string, digits: boolean): string {
  if (mode === "word") return "search:again:word:0";
  if (mode === "mask") return "search:again:mask:0";
  return "search:again:" + mode + ":" + (digits ? "1" : "0");
}

async function generateSearchCandidates(userId: number, mode: string, options: { digits?: boolean; query?: string } = {}): Promise<string[]> {
  const searchMode = await getSearchMode(userId);
  // One queued turn checks exactly one username; each search is capped at 40 candidates.
  if (mode === "length_5") return searchMode === "readable" && !options.digits
    ? unique(Array.from({ length: 40 }, () => generateReadable(5))) : generateByLength(5, options.digits ?? false, 40);
  if (mode === "length_6") return searchMode === "readable" && !options.digits
    ? unique(Array.from({ length: 40 }, () => generateReadable(6))) : generateByLength(6, options.digits ?? false, 40);
  if (mode === "word") return generateFromWord(options.query ?? "", 40);
  if (mode === "mask") return generateFromMask(options.query ?? "", 40);
  return searchMode === "readable"
    ? unique(Array.from({ length: 40 }, () => generateReadable(6))) : generateTrap(40);
}

async function sendPublicUsernameFallback(job: any): Promise<{ message: string; candidates: string[] }> {
  const candidates = await generateSearchCandidates(
    Number(job.telegram_id),
    String(job.mode),
    job.options && typeof job.options === "object" ? job.options : {},
  );
  if (!candidates.length) return { message: "🧪 Дополнительный публичный источник не получил вариантов для проверки.", candidates: [] };
  const publicCandidates = candidates.slice(0, 15);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch("https://tg-username-api.vercel.app/api/v1/check/bulk", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ usernames: publicCandidates }),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error("public username API HTTP " + response.status);
    const data = await response.json();
    if (data?.success !== true || !Array.isArray(data?.results)) {
      throw new Error("public username API returned an unexpected response");
    }
    const candidateSet = new Set(publicCandidates);
    const potential = data.results
      .filter((item: any) => item?.success === true &&
        candidateSet.has(String(item.username ?? "").toLowerCase()) &&
        item?.result?.status === "available")
      .map((item: any) => String(item.username).toLowerCase())
      .filter((username: string, index: number, list: string[]) => list.indexOf(username) === index)
      .slice(0, 3);
    const orderedCandidates = unique([...potential, ...candidates.filter((username) => !potential.includes(username))]);
    if (!potential.length) {
      return {
        message: [
          "🧪 ДОПОЛНИТЕЛЬНАЯ ПРОВЕРКА",
          "━━━━━━━━━━━━━━",
          "",
          "Публичный источник Telegram + Fragment не подтвердил свободных вариантов среди первых 15 кандидатов. Это не означает, что свободных имён нет.",
          "",
          "Официальный поиск через Telegram сохранён в очереди и продолжится после окончания ограничения.",
        ].join("\n"),
        candidates: orderedCandidates,
      };
    }
    return {
      message: [
        "🧪 ПРЕДВАРИТЕЛЬНЫЕ КАНДИДАТЫ",
        "━━━━━━━━━━━━━━",
        "",
        "Публичная проверка Telegram + Fragment не обнаружила публичный профиль или collectible для этих вариантов:",
        "",
        ...potential.map((username: string) => "🟡 @" + username),
        "",
        "⚠️ Это предварительный сигнал, а не подтверждение свободного имени. Не устанавливай его как гарантированно свободное: состояние может быть скрытым, зарезервированным или уже измениться.",
        "",
        "Официальная проверка твоего поиска остаётся в очереди и выполнится после паузы Telegram.",
      ].join("\n"),
      candidates: orderedCandidates,
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function executeQueuedSearch(userId: number, chatId: number, mode: string, options: { digits?: boolean; query?: string; public_fallback_candidates?: string[]; search_candidates?: string[]; search_offset?: number } = {}, jobId?: number, savedQuota?: any) {
  const savedCandidates = Array.isArray(options.public_fallback_candidates)
    ? unique(options.public_fallback_candidates.filter((username) => /^[a-z][a-z0-9_]{4,31}$/.test(username)))
    : [];
  const persistedCandidates = Array.isArray(options.search_candidates)
    ? unique(options.search_candidates.filter((username) => /^[a-z][a-z0-9_]{4,31}$/.test(username)))
    : [];
  const candidates = (persistedCandidates.length
    ? persistedCandidates
    : savedCandidates.length ? savedCandidates : await generateSearchCandidates(userId, mode, options)).slice(0, 40);
  const searchOffset = Math.max(0, Math.min(candidates.length, Number(options.search_offset ?? 0)));
  const batch = candidates.slice(searchOffset, searchOffset + 1);
  if (jobId && !persistedCandidates.length) {
    await db("username_search_jobs?id=eq." + encodeURIComponent(String(jobId)), "PATCH", {
      options: { ...options, search_candidates: candidates, search_offset: searchOffset },
    });
  }

  let quota = savedQuota ?? await db("rpc/consume_daily_search", "POST", {
    p_telegram_id: userId, p_mode: mode, p_include_digits: options.digits ?? null,
  });
  if (jobId && !savedQuota) {
    await db("username_search_jobs?id=eq." + encodeURIComponent(String(jobId)), "PATCH", { quota_data: quota });
  }
  if (!quota?.allowed) {
    await clearSession(userId);
    await show(chatId, "⛔ Дневной лимит исчерпан.\n\n" + (quota?.premium_type === "classic" ? "Premium Classic: 100 запросов в сутки." : "Бесплатно доступно 5 поисковых запросов в сутки.") + " Завтра лимит обновится.", {
      inline_keyboard: [[{ text: "К режимам поиска", callback_data: "menu:search" }], ...backMain],
    });
    return;
  }

  if (searchOffset === 0) {
    await show(chatId, "🔎 Проверяю варианты через официальный метод Telegram…", {
      inline_keyboard: [[{ text: "Отмена", callback_data: "menu:search" }], ...backMain],
    });
  }
  const checked: string[] = [];
  try {
    const found = await findFreeUsername(batch, userId);
    if (found) checked.push(found);
    else if (searchOffset + batch.length < candidates.length) {
      const nextOffset = searchOffset + batch.length;
      await db("username_search_jobs?id=eq." + encodeURIComponent(String(jobId)), "PATCH", {
        options: { ...options, search_candidates: candidates, search_offset: nextOffset },
      });
      if (nextOffset % 5 === 0 || nextOffset === candidates.length) {
        await show(chatId,
          "🔎 Поиск продолжается автоматически. Проверено кандидатов: " + nextOffset + " из " + candidates.length + ". Следующая партия будет обработана очередью.",
          { inline_keyboard: [...backMain] }
        ).catch(() => null);
      }
      throw new Error("QUEUE_SEARCH_CONTINUE:" + nextOffset);
    }
  } catch (error) {
    await clearSession(userId);
    const rawError = String((error as Error)?.message ?? error);
    if (rawError.startsWith("QUEUE_SEARCH_CONTINUE:")) throw error;
    const floodWait = rawError.match(/FLOOD_WAIT_(\d+)/i);
    const waitSeconds = floodWait ? Number(floodWait[1]) : 0;
    if (waitSeconds > 0) {
      await setMtprotoFloodCooldown(waitSeconds).catch((e) => console.error("Could not persist MTProto cooldown:", String(e)));
      // Keep this job in the persistent FIFO queue. Its quota result is saved,
      // so retrying after Telegram's cooldown will not charge the user twice.
      throw new Error("QUEUE_FLOOD_WAIT_" + waitSeconds);
    }
    if (/TIMEOUT|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EPIPE|NETWORK|CONNECT(?:ION)?[^\\n]{0,80}(?:CLOSED|RESET|LOST)|temporarily unavailable|fetch failed|502|503|504/i.test(rawError)) {
      throw new Error("QUEUE_TRANSIENT_RETRY:" + rawError.slice(0, 350));
    }
    await show(chatId,
      "⚠️ ПРОВЕРКА TELEGRAM НЕ УДАЛАСЬ\n\n" + rawError +
      "\n\nЗапрос не потерян. Если ошибка временная, попробуй позже.",
      { inline_keyboard: [[{ text: "🔄 Повторить", callback_data: againSearchCallback(mode, options.digits ?? false) }], ...backMain] }
    );
    return;
  } finally {
    // The queue worker owns the global lock and releases it after this job.
  }

  const queryText = options.query ?? (mode === "length_5" || mode === "length_6" ? (options.digits ? "с цифрами" : "только буквы") : mode);
  const latestSearch = await db("search_history?select=id&telegram_id=eq." + userId + "&order=created_at.desc&limit=1");
  if (Array.isArray(latestSearch) && latestSearch.length) {
    await db("search_history?id=eq." + latestSearch[0].id, "PATCH", {
      query_text: queryText, results_count: checked.length,
    });
  }
  await clearSession(userId);

  let remaining = quota.premium_type === "vip"
    ? "👑 Premium VIP · без дневного лимита"
    : quota.premium_type === "classic"
      ? "👑 Premium Classic · осталось " + quota.remaining + " из 100 запросов сегодня"
      : "🎟 Осталось сегодня · " + quota.remaining + " из 5" +
        (quota.bonus_remaining > 0 ? "\n🎁 Бонусных запросов · " + quota.bonus_remaining : "");
  const againCallback = mode === "word" ? "search:again:word:0" : mode === "mask" ? "search:again:mask:0" : "search:again:" + mode + ":" + (options.digits ? "1" : "0");
  if (!checked.length) {
    let refunded = false;
    if (Array.isArray(latestSearch) && latestSearch.length) {
      try {
        refunded = await db("rpc/refund_unproductive_search", "POST", {
          p_telegram_id: userId,
          p_search_history_id: Number(latestSearch[0].id),
          p_restore_bonus: Number(quota.bonus_used ?? 0) > 0,
        }) === true;
      } catch (error) {
        console.error("Could not refund unproductive search:", String((error as Error)?.message ?? error).slice(0, 180));
      }
    }
    if (refunded) {
      if (Number(quota.bonus_used ?? 0) > 0) {
        quota = { ...quota, bonus_remaining: Number(quota.bonus_remaining ?? 0) + 1 };
      } else if (quota.remaining !== null && quota.remaining !== undefined) {
        quota = { ...quota, remaining: Number(quota.remaining) + 1 };
      }
      remaining = quota.premium_type === "vip"
        ? "👑 Premium VIP · без дневного лимита"
        : quota.premium_type === "classic"
          ? "👑 Premium Classic · осталось " + quota.remaining + " из 100 запросов сегодня"
          : "🎟 Осталось сегодня · " + quota.remaining + " из 5" +
            (quota.bonus_remaining > 0 ? "\\n🎁 Бонусных запросов · " + quota.bonus_remaining : "");
    }
    const refundNote = refunded
      ? "\n\n↩️ Запрос возвращён — дневной лимит не потрачен."
      : "\n\nПопробуй новый поиск с другими вариантами.";
    await show(chatId,
      "😕 Среди проверенных вариантов Telegram не подтвердил ни одного свободного имени. Непроверенные варианты я не показываю." + refundNote + "\n\n" + remaining,
      { inline_keyboard: [[{ text: "🔄 Проверить ещё", callback_data: againCallback }], [{ text: "🔎 В меню поиска", callback_data: "menu:search" }], ...backMain] }
    );
    return;
  }
  const username = checked[0];
  const rarity = calculateUsernameRarity(username);
  const keyboard: any[] = [[
    { text: "@" + username, url: "https://t.me/" + username },
    { text: "⭐ В избранное", callback_data: "fav:add:" + username },
  ]];
  keyboard.push([{ text: "🔄 Найти ещё", callback_data: againCallback }], [{ text: "🔎 В меню поиска", callback_data: "menu:search" }], ...backMain);
  await show(chatId,
    "✅ НАЙДЕН ОДИН КАНДИДАТ\n━━━━━━━━━━━━━━\n\n" +
    "🟢 @" + username + " · " + username.length + " симв." +
    "\n💎 Редкость · " + rarity.score + "/100 — " + rarity.category +
    "\n📌 " + rarity.reasons.join(" · ") +
    "\n\n✅ Telegram подтвердил, что имя свободно на момент проверки. Доступность может измениться, поэтому попробуй сразу установить его в Telegram.\n\n" +
    remaining,
    { inline_keyboard: keyboard }
  );
}
async function showPromoMenu(userId: number, chatId: number, messageId?: number) {
  const text = "🎟 ПРОМОКОДЫ\n━━━━━━━━━━━━━━\n\nВведи промокод, чтобы получить Premium. Каждый код можно активировать только один раз на аккаунт, а общее число активаций ограничено создателем.";
  const markup = { inline_keyboard: [
    [{ text: "🎁 Активировать промокод", callback_data: "promo:redeem" }],
    ...(userId === BOT_OWNER_ID ? [[{ text: "➕ Создать промокод", callback_data: "admin:promo:create" }]] : []),
    [{ text: "⬅️ В профиль", callback_data: "menu:profile" }], ...backMain,
  ]};
  if (messageId) await editScreen(chatId, messageId, text, markup);
  else await show(chatId, text, markup);
}
async function profileScreen(userId: number, chatId: number) {
  const [profiles, history, favorites] = await Promise.all([
    db("profiles?select=telegram_username,first_name,created_at,premium_until,premium_type,bonus_searches&telegram_id=eq." + userId + "&limit=1"),
    db("search_history?select=mode,query_text,results_count,created_at&telegram_id=eq." + userId + "&order=created_at.desc&limit=500"),
    db("favorites?select=id&telegram_id=eq." + userId),
  ]);
  const p = profiles?.[0] ?? {};
  const h = Array.isArray(history) ? history : [];
  const favCount = Array.isArray(favorites) ? favorites.length : 0;
  const today = new Date().toISOString().slice(0, 10);
  const todayCount = h.filter((x: any) => String(x.created_at ?? "").slice(0, 10) === today).length;
  const premium = p.premium_until && new Date(p.premium_until).getTime() > Date.now();
  const premiumText = premium ? (p.premium_type === "vip" ? "VIP · безлимит · до " : "Classic · 100 запросов/день · до ") + new Date(p.premium_until).toLocaleDateString("ru-RU") : "Не активен";
  const name = p.first_name ?? p.telegram_username ?? "Пользователь";
  const text = "👤 МОЙ ПРОФИЛЬ\n━━━━━━━━━━━━━━\n\n" +
    "Имя: " + name + (p.telegram_username ? " (@" + p.telegram_username + ")" : "") + "\n" +
    "🆔 ID профиля: " + userId + "\n" +
    "Дата регистрации: " + (p.created_at ? new Date(p.created_at).toLocaleDateString("ru-RU") : "—") + "\n\n" +
    "📊 СТАТИСТИКА\nВсего запросов: " + h.length + "\nСегодня: " + todayCount + " / " + (premium ? (p.premium_type === "vip" ? "∞" : "100") : String(5 + Number(p.bonus_searches ?? 0))) + "\nБонусных запросов: " + Number(p.bonus_searches ?? 0) + "\nИзбранное: " + favCount + "\n\n" +
    "👑 Премиум: " + premiumText;
  await show(chatId, text, { inline_keyboard: [
    ...(isBotAdmin(userId) ? [[{ text: "👥 Все пользователи бота", callback_data: "admin:users:0" }]] : []),
    [{ text: "📜 История поиска", callback_data: "profile:history" }, { text: "⭐ Избранное", callback_data: "profile:favorites" }],
    [{ text: "🏆 Рейтинг недели", callback_data: "menu:leaderboard" }],
    [{ text: "🎟 Промокоды", callback_data: "promo:menu" }],
    ...(isBotAdmin(userId) ? [
      [{ text: "📢 Глобальное сообщение", callback_data: "admin:broadcast" }],
      [{ text: "🗑 Удалить последнюю рассылку", callback_data: "admin:broadcast:delete_last" }],
      [{ text: "🔎 Узнать ID", callback_data: "admin:lookup_username" }, { text: "🧹 Забрать Premium", callback_data: "admin:revoke_premium" }],
      [{ text: "➕ Создать промокод", callback_data: "admin:promo:create" }]
    ] : []),
    ...backMain,
  ]});
}

async function showHistory(userId: number, chatId: number) {
  const rows = await db("search_history?select=mode,query_text,results_count,created_at&telegram_id=eq." + userId + "&order=created_at.desc&limit=10");
  const lines = (Array.isArray(rows) ? rows : []).map((x: any, i: number) =>
    (i + 1) + ". " + (x.mode ?? "поиск") + " — " + (x.results_count ?? 0) + " вариантов — " + new Date(x.created_at).toLocaleString("ru-RU")
  );
  await show(chatId, "📜 ПОСЛЕДНИЕ ПОИСКИ\n\n" + (lines.length ? lines.join("\n") : "Пока поисков не было."), {
    inline_keyboard: [[{ text: "⬅️ В профиль", callback_data: "menu:profile" }], ...backMain],
  });
}

async function showFavorites(userId: number, chatId: number) {
  const rows = await db("favorites?select=username,created_at&telegram_id=eq." + userId + "&order=created_at.desc&limit=20");
  const list = Array.isArray(rows) ? rows : [];
  const buttons = list.map((x: any) => [
    { text: "@" + x.username, url: "https://t.me/" + x.username },
    { text: "✖ Удалить", callback_data: "fav:remove:" + x.username },
  ]);
  await show(chatId, "⭐ ИЗБРАННОЕ\n━━━━━━━━━━━━━━\n\n" + (list.length ? "Сохранённые юзернеймы (" + list.length + "):" : "Пока ничего не сохранено. Добавляй ники кнопкой «⭐ В избранное» после успешного поиска."), {
    inline_keyboard: [...buttons, [{ text: "⬅️ В профиль", callback_data: "menu:profile" }], ...backMain],
  });
}

async function showAdminUsers(userId: number, chatId: number, page = 0) {
  if (userId !== BOT_OWNER_ID) return;
  const pageSize = 10;
  const offset = Math.max(0, page) * pageSize;
  const result = await db("rpc/admin_list_bot_users", "POST", { p_limit: pageSize, p_offset: offset });
  const users = Array.isArray(result?.users) ? result.users : [];
  const total = Number(result?.total_users ?? 0);
  const lines = users.map((u: any, i: number) => {
    const name = [u.first_name, u.last_name].filter(Boolean).join(" ").trim() ||
      (u.telegram_username ? "@" + u.telegram_username : "Пользователь");
    const username = u.telegram_username ? " · @" + u.telegram_username : "";
    const registered = u.created_at
      ? new Date(u.created_at).toLocaleString("ru-RU", { timeZone: "Europe/Moscow" })
      : "дата неизвестна";
    const premium = u.premium_active
      ? (u.premium_type === "vip" ? "VIP" : "Classic")
      : "нет";
    return (offset + i + 1) + ". " + name + username +
      "\\n🆔 ID: " + u.telegram_id +
      "\\n🗓 Регистрация: " + registered +
      "\\n🔍 Поисков: " + Number(u.requests ?? 0) + " · Premium: " + premium;
  });
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const buttons: any[] = [];
  if (page > 0) buttons.push({ text: "⬅️ Назад", callback_data: "admin:users:" + (page - 1) });
  if (page + 1 < pages) buttons.push({ text: "Вперёд ➡️", callback_data: "admin:users:" + (page + 1) });
  const recent10m = Number(result?.new_10m ?? 0);
  const recent1h = Number(result?.new_1h ?? 0);
  await show(chatId,
    "👥 ВСЕ ПОЛЬЗОВАТЕЛИ БОТА\\n━━━━━━━━━━━━━━\\n\\nВсего: " + total +
    " · За 10 минут: " + recent10m + " · За час: " + recent1h +
    "\\n\\n" + (lines.length ? lines.join("\\n\\n") : "Пользователей пока нет.") +
    "\\n\\nНовые регистрации сверху · время МСК\\nСтраница " + (page + 1) + " из " + pages,
    { inline_keyboard: [...(buttons.length ? [buttons] : []), [{ text: "🔄 Обновить", callback_data: "admin:users:" + page }], [{ text: "⬅️ В профиль", callback_data: "menu:profile" }], ...backMain] }
  );
}

async function showAdminSalesAnalytics(userId: number, chatId: number) {
  if (userId !== BOT_OWNER_ID) return;
  const stats = await db("rpc/admin_sales_analytics", "POST", {});
  if (!stats || typeof stats !== "object") {
    await show(chatId, "⚠️ Не удалось загрузить аналитику. Попробуй обновить позже.", { inline_keyboard: [[{ text: "🔄 Повторить", callback_data: "admin:analytics" }], ...backMain] });
    return;
  }
  const money = (value: unknown) => Number(value ?? 0).toLocaleString("ru-RU");
  const text = "📊 АНАЛИТИКА ПРОДАЖ И ПОДПИСОК\n━━━━━━━━━━━━━━\n\n" +
    "👥 Пользователей всего · " + money(stats.users_total) + "\n" +
    "👑 Активных Premium · " + money(stats.active_subscriptions) + "\n" +
    "🆕 Новых за 7 дней · " + money(stats.new_users_7d) + "\n" +
    "🆕 Новых за 30 дней · " + money(stats.new_users_30d) + "\n\n" +
    "💳 Оплаченных заказов · " + money(stats.paid_orders_total) + "\n" +
    "🟦 Classic · " + money(stats.classic_orders) + " покупок\n" +
    "💎 VIP · " + money(stats.vip_orders) + " покупок\n\n" +
    "⭐ Stars получено всего · " + money(stats.stars_total) + "\n" +
    "⭐ За 7 дней · " + money(stats.stars_7d) + "\n" +
    "⭐ За 30 дней · " + money(stats.stars_30d) + "\n\n" +
    "💵 Крипто-оплаты всего · $" + Number(stats.usd_total ?? 0).toFixed(2) + "\n" +
    "💵 За 7 дней · $" + Number(stats.usd_7d ?? 0).toFixed(2) + "\n" +
    "💵 За 30 дней · $" + Number(stats.usd_30d ?? 0).toFixed(2);
  await show(chatId, text, { inline_keyboard: [[{ text: "🔄 Обновить", callback_data: "admin:analytics" }], ...backMain] });
}

async function showWeeklyLeaderboard(userId: number, chatId: number) {
  const result = await db("rpc/get_weekly_leaderboard", "POST", {});
  const leaders = Array.isArray(result?.leaders) ? result.leaders : [];
  const medals = ["🥇", "🥈", "🥉"];
  const vipEmojiId = leaders.some((entry: any) => entry.is_vip === true)
    ? await ensureVipBadgeCustomEmojiId()
    : null;
  const header = "🏆 РЕЙТИНГ НЕДЕЛИ\n━━━━━━━━━━━━━━\n\n";
  const lines: string[] = [];
  const entities: any[] = [];
  let textOffset = header.length;

  leaders.forEach((entry: any, index: number) => {
    const prefix = (medals[index] ?? (String(index + 1) + ".")) + " ";
    let line = prefix + String(entry.name ?? "Пользователь");
    if (entry.is_vip === true) {
      line += " ☑️";
      if (vipEmojiId) {
        entities.push({
          type: "custom_emoji",
          offset: textOffset + line.length - 2,
          length: 2,
          custom_emoji_id: vipEmojiId,
        });
      }
    }
    if (entry.username) line += " (@" + entry.username + ")";
    line += " — " + Number(entry.found_count ?? 0) + " найдено";
    if (Number(entry.telegram_id) === userId) line += "  ← ты";
    lines.push(line);
    textOffset += line.length + (index < leaders.length - 1 ? 1 : 0);
  });

  const myPlace = leaders.findIndex((entry: any) => Number(entry.telegram_id) === userId);
  const text = header +
    (lines.length ? lines.join("\n") : "На этой неделе пока нет подтверждённых находок.") +
    "\n\n🎁 За 1-е место — 1 день Premium Classic. Если лидер уже использует VIP, награда переходит следующему участнику без активного VIP." +
    "\n🕛 Новый сезон начинается каждый понедельник в 00:00 по Хельсинки." +
    (myPlace < 0 ? "\n\nТебя пока нет в топ-10. Продолжай искать!" : "");

  if (entities.length) {
    try {
      await show(chatId, text, { inline_keyboard: [[{ text: "🔄 Обновить рейтинг", callback_data: "menu:leaderboard" }], ...backMain] }, entities);
      return;
    } catch (error) {
      console.warn("Telegram rejected VIP custom emoji; sending fallback check mark:", String((error as Error)?.message ?? error).slice(0, 180));
    }
  }
  await show(chatId, text, { inline_keyboard: [[{ text: "🔄 Обновить рейтинг", callback_data: "menu:leaderboard" }], ...backMain] });
}
async function editScreen(chatId: number, messageId: number, text: string, reply_markup: unknown) {
  try {
    await telegram("editMessageText", { chat_id: chatId, message_id: messageId, text, reply_markup });
  } catch (error) {
    const message = String(error);
    // Telegram returns 400 when the requested screen is already identical.
    if (message.includes("message is not modified")) return;
    // Some callback buttons are attached to photo/media messages, which have a caption,
    // not text. In that case editMessageText always fails; send a normal text screen instead.
    if (message.includes("there is no text in the message to edit")) {
      await telegram("sendMessage", { chat_id: chatId, text, reply_markup });
      await telegram("deleteMessage", { chat_id: chatId, message_id: messageId }).catch(() => null);
      return;
    }
    throw error;
  }
}

async function getPremiumPrice(tier: "classic" | "vip", userId?: number) {
  const rows = await db("premium_discounts?select=stars_per_day,usd_per_day,expires_at&premium_type=eq." + tier + "&expires_at=gt." + encodeURIComponent(new Date().toISOString()) + "&limit=1");
  const row = rows?.[0];
  const base = {
    stars: row ? Number(row.stars_per_day) : tier === "vip" ? 52 : 30,
    usd: row ? Number(row.usd_per_day) : tier === "vip" ? 0.714 : 0.42,
    expiresAt: row ? String(row.expires_at) : "",
    discounted: Boolean(row),
    personalDiscounted: false,
    personalOfferId: "",
    personalExpiresAt: "",
  };
  if (!userId) return base;
  const nowIso = new Date().toISOString();
  await db("personal_premium_offers?telegram_id=eq." + userId + "&status=eq.reserved&reserved_until=lte." + encodeURIComponent(nowIso), "PATCH", { status: "active", reserved_until: null });
  const offers = await db("personal_premium_offers?select=id,discount_percent,expires_at&telegram_id=eq." + userId + "&status=eq.active&expires_at=gt." + encodeURIComponent(nowIso) + "&order=created_at.desc&limit=1");
  const offer = offers?.[0];
  if (!offer) return base;
  const percent = Number(offer.discount_percent);
  return {
    ...base,
    stars: Math.max(1, Math.round(base.stars * (1 - percent / 100))),
    usd: Math.round(base.usd * (1 - percent / 100) * 100) / 100,
    personalDiscounted: true,
    personalOfferId: String(offer.id),
    personalExpiresAt: String(offer.expires_at),
  };
}
async function reservePersonalOffer(userId: number, expectedOfferId: string) {
  const result = await db("rpc/reserve_personal_premium_offer", "POST", { p_telegram_id: userId });
  if (result?.status === "already_reserved") {
    throw new Error("У тебя уже есть счёт с персональной скидкой. Заверши его оплату или дождись окончания срока счёта.");
  }
  if (result?.status !== "reserved" || String(result.offer_id) !== expectedOfferId) {
    throw new Error("Срок персонального предложения истёк. Открой раздел Premium заново.");
  }
  return expectedOfferId;
}
function priceLabel(price: number) { return "$" + price.toFixed(2); }

async function showPremium(userId: number, chatId: number, messageId: number) {
  const [rows, classicPrice, vipPrice] = await Promise.all([
    db("profiles?select=premium_until,premium_type&telegram_id=eq." + userId + "&limit=1"),
    getPremiumPrice("classic", userId), getPremiumPrice("vip", userId),
  ]);
  const until = rows?.[0]?.premium_until;
  const tier = rows?.[0]?.premium_type ?? "classic";
  const active = until && new Date(until).getTime() > Date.now();
  const status = active ? "✅ " + (tier === "vip" ? "Premium VIP" : "Premium Classic") + " до " + new Date(until).toLocaleDateString("ru-RU") : "❌ Не активен";
  const classicText = classicPrice.personalDiscounted
    ? "🎁 −10% · " + classicPrice.stars + " ⭐ / " + priceLabel(classicPrice.usd) + " за день"
    : classicPrice.discounted ? "🏷 СКИДКА · " + classicPrice.stars + " ⭐ / " + priceLabel(classicPrice.usd) + " за день" : "⭐ 30 звёзд / 💵 $0.42 за день";
  const vipText = vipPrice.personalDiscounted
    ? "🎁 −10% · " + vipPrice.stars + " ⭐ / " + priceLabel(vipPrice.usd) + " за день"
    : vipPrice.discounted ? "🏷 СКИДКА · " + vipPrice.stars + " ⭐ / " + priceLabel(vipPrice.usd) + " за день" : "⭐ 52 звезды / 💵 $0.71 за день";
  const personalOfferText = classicPrice.personalDiscounted || vipPrice.personalDiscounted
    ? "🎁 ТВОЯ ПЕРСОНАЛЬНАЯ СКИДКА −10% · до " + new Date(String(classicPrice.personalExpiresAt ?? vipPrice.personalExpiresAt)).toLocaleString("ru-RU") + "\n\n"
    : "";
  const text = "⭐ Премиум\n━━━━━━━━━━━━━━\n\n" +
    "💡 Статус · " + status + "\n\n" + personalOfferText +
    "🟦 Premium Classic — 100 запросов в сутки\n" + classicText + "\n\n" +
    "💎 Premium VIP — безлимитные запросы\n" + vipText + "\n\n👇 Выбери тариф";
  await editScreen(chatId, messageId, text, { inline_keyboard: [
    [{ text: "🟦 Premium Classic", callback_data: "premium:tier:classic" }, { text: "💎 Premium VIP", callback_data: "premium:tier:vip" }],
    [{ text: "🎁 Подарить другу", callback_data: "premium:gift" }],
    ...backMain,
  ]});
}

async function showStars(userId: number, chatId: number, messageId: number, tier: "classic" | "vip") {
  const price = await getPremiumPrice(tier, userId);
  await editScreen(chatId, messageId,
    "⭐ ОПЛАТА ЗВЁЗДАМИ · " + (tier === "vip" ? "VIP" : "CLASSIC") + "\n━━━━━━━━━━━━━━\n\n" +
    (price.personalDiscounted ? "🎁 ПЕРСОНАЛЬНАЯ СКИДКА −10% · до " + new Date(String(price.personalExpiresAt)).toLocaleString("ru-RU") + "\n" : price.discounted ? "🏷 СКИДКА! Цена действует до " + new Date(price.expiresAt).toLocaleString("ru-RU") + "\n" : "") +
    (tier === "vip" ? "⭐ " + price.stars + " звёзд = 1 день Premium VIP (безлимит)\n" : "⭐ " + price.stars + " звёзд = 1 день Premium Classic (100 запросов/день)\n") +
    "Чем больше звёзд — тем дольше срок.\n\n" +
    "Выбери пакет:",
    { inline_keyboard: [
      [{ text: String(price.stars) + " ⭐ · 1 день", callback_data: "stars:plan:" + tier + ":1" }, { text: String(price.stars * 2) + " ⭐ · 2 дня", callback_data: "stars:plan:" + tier + ":2" }],
      [{ text: String(price.stars * 4) + " ⭐ · 4 дня", callback_data: "stars:plan:" + tier + ":4" }],
      [{ text: "⬅️ Назад", callback_data: "menu:premium" }],
      ...backMain,
    ]}
  );
}

async function createStarsInvoice(userId: number, chatId: number, days: number, tier: "classic" | "vip") {
  if (!Number.isInteger(days) || days < 1 || days > 365) throw new Error("Некорректный срок Premium.");
  const price = await getPremiumPrice(tier, userId);
  const offerId = price.personalOfferId ? await reservePersonalOffer(userId, price.personalOfferId) : null;
  const stars = Math.max(1, Math.round(days * price.stars));
  const payload = "skb-stars-" + crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  await db("star_payments", "POST", {
    telegram_id: userId, days, stars, payload, premium_type: tier, status: "pending",
    expires_at: expiresAt, personal_offer_id: offerId,
  });
  await telegram("sendInvoice", {
    chat_id: chatId,
    title: "Skebob Username · Premium",
    description: days + " дн. " + (tier === "vip" ? "Premium VIP безлимит" : "Premium Classic · 100 запросов/день"),
    payload,
    currency: "XTR",
    prices: [{ label: (tier === "vip" ? "Premium VIP · " : "Premium Classic · ") + days + " дн.", amount: stars }],
  });
}

async function handlePreCheckout(query: any) {
  const payload = String(query.invoice_payload ?? "");
  const rows = await db("star_payments?select=telegram_id,stars,status,expires_at&payload=eq." + encodeURIComponent(payload) + "&limit=1");
  const payment = rows?.[0];
  const valid = payment &&
    Number(payment.telegram_id) === Number(query.from?.id) &&
    Number(payment.stars) === Number(query.total_amount) &&
    query.currency === "XTR" &&
    payment.status === "pending" &&
    (!payment.expires_at || new Date(payment.expires_at).getTime() > Date.now());
  await telegram("answerPreCheckoutQuery", {
    pre_checkout_query_id: query.id,
    ok: Boolean(valid),
    ...(!valid ? { error_message: "Счёт не найден или устарел. Вернись в Premium и создай новый." } : {}),
  });
}

async function handleSuccessfulStarsPayment(message: any) {
  const payment = message.successful_payment;
  if (!payment || payment.currency !== "XTR") return;
  const payload = String(payment.invoice_payload ?? "");
  const rows = await db("star_payments?select=telegram_id,stars,days,status&payload=eq." + encodeURIComponent(payload) + "&limit=1");
  const order = rows?.[0];
  if (!order || Number(order.telegram_id) !== Number(message.from?.id) ||
      Number(order.stars) !== Number(payment.total_amount)) {
    console.error("Unmatched Telegram Stars payment", { payload, userId: message.from?.id, amount: payment.total_amount });
    await show(message.chat.id, "⚠️ Платёж получен, но заказ не удалось сопоставить автоматически. Не оплачивай повторно — напиши в поддержку.", mainKeyboardFor(Number(message.from?.id)));
    return;
  }
  const result = await db("rpc/credit_star_payment", "POST", {
    p_payload: payload,
    p_charge_id: payment.telegram_payment_charge_id,
  });
  if (result?.credited) {
    await show(message.chat.id, "🎉 Оплата получена!\n\n⭐ Списано · " + payment.total_amount + " Stars\n👑 Начислено · " + result.days + " дн. " + (result.premium_type === "vip" ? "Premium VIP (безлимит)" : "Premium Classic (100 запросов/день)") + "\n\nСпасибо за поддержку!", mainKeyboardFor(Number(message.from?.id)));
  } else if (result?.reason === "already_paid") {
    await show(message.chat.id, "✅ Этот платёж уже обработан. Premium активен.", mainKeyboardFor(Number(message.from?.id)));
  } else {
    await show(message.chat.id, "⚠️ Telegram подтвердил оплату, но Premium не начислен автоматически. Не оплачивай повторно — напиши в поддержку.", mainKeyboardFor(Number(message.from?.id)));
    console.error("Stars credit failed", result);
  }
}

async function showCrypto(userId: number, chatId: number, messageId: number, tier: "classic" | "vip") {
  const price = await getPremiumPrice(tier, userId);
  await editScreen(chatId, messageId,
    "💵 ОПЛАТА КРИПТОВАЛЮТОЙ · " + (tier === "vip" ? "VIP" : "CLASSIC") + "\n━━━━━━━━━━━━━━\n\n" +
    (price.personalDiscounted ? "🎁 ПЕРСОНАЛЬНАЯ СКИДКА −10% · до " + new Date(String(price.personalExpiresAt)).toLocaleString("ru-RU") + "\n" : price.discounted ? "🏷 СКИДКА! Цена действует до " + new Date(price.expiresAt).toLocaleString("ru-RU") + "\n" : "") +
    (tier === "vip" ? "💵 " + priceLabel(price.usd) + " = 1 день Premium VIP (безлимит)\n\n" : "💵 " + priceLabel(price.usd) + " = 1 день Premium Classic (100 запросов/день)\n\n") +
    "1️⃣ Выбери срок\n2️⃣ После подключения оплаты получишь счёт\n3️⃣ Премиум включится после подтверждения платежа\n\nНа сколько дней?",
    { inline_keyboard: [
      [{ text: "1 день · " + priceLabel(price.usd), callback_data: "crypto:plan:" + tier + ":1" }, { text: "3 дня · " + priceLabel(price.usd * 3), callback_data: "crypto:plan:" + tier + ":3" }],
      [{ text: "7 дней · " + priceLabel(price.usd * 7), callback_data: "crypto:plan:" + tier + ":7" }, { text: "30 дней · " + priceLabel(price.usd * 30), callback_data: "crypto:plan:" + tier + ":30" }],
      [{ text: "✍️ Своё число дней", callback_data: "crypto:custom:" + tier }],
      [{ text: "⬅️ Назад", callback_data: "menu:premium" }],
      ...backMain,
    ]}
  );
}

async function showPaymentPending(chatId: number, messageId: number, title: string, detail: string, back: string) {
  await editScreen(chatId, messageId,
    title + "\n━━━━━━━━━━━━━━\n\n" + detail +
    "\n\n🔧 Экран и выбор тарифа готовы. Подключение реального приёма платежей сделаем следующим этапом. Сейчас оплата не списывается, Премиум не начисляется.",
    { inline_keyboard: [
      [{ text: "⬅️ Назад", callback_data: back }],
      ...backMain,
    ]}
  );
}

async function showGift(userId: number, chatId: number, messageId: number) {
  await editScreen(chatId, messageId,
    "🎁 ПОДАРИТЬ ПРЕМИУМ ДРУГУ\n━━━━━━━━━━━━━━\n\n" +
    "1️⃣ Выбери срок и способ оплаты\n" +
    "2️⃣ После оплаты получишь ссылку-подарок\n" +
    "3️⃣ Отправь её другу — он откроет бота и получит Премиум\n\n" +
    "🎁 Другу не нужно заранее знать бота — просто отправь ему ссылку-подарок после оформления.",
    { inline_keyboard: [
      [{ text: "3 дня · $1.26", callback_data: "gift:plan:3" }, { text: "7 дней · $2.94", callback_data: "gift:plan:7" }],
      [{ text: "30 дней · $12.60", callback_data: "gift:plan:30" }],
      [{ text: "⭐ Оплатить звёздами", callback_data: "gift:stars" }],
      [{ text: "🎁 Мои подарки", callback_data: "gift:list" }],
      [{ text: "⬅️ Назад", callback_data: "menu:premium" }],
      ...backMain,
    ]}
  );
}

async function showGiftStars(chatId: number, messageId: number) {
  await editScreen(chatId, messageId,
    "⭐ ПОДАРОК ЗВЁЗДАМИ\n━━━━━━━━━━━━━━\n\n" +
    "Выбери количество звёзд для подарка.\n" +
    "30 ⭐ = 1 день Премиума. Подарок будет предназначен другу, а не твоему аккаунту.",
    { inline_keyboard: [
      [{ text: "30 ⭐ · 1 день", callback_data: "gift:stars:30" }, { text: "60 ⭐ · 2 дня", callback_data: "gift:stars:60" }],
      [{ text: "120 ⭐ · 4 дня", callback_data: "gift:stars:120" }],
      [{ text: "⬅️ Назад", callback_data: "premium:gift" }],
      ...backMain,
    ]}
  );
}

async function showMyGifts(chatId: number, messageId: number) {
  await editScreen(chatId, messageId,
    "🎁 МОИ ПОДАРКИ\n━━━━━━━━━━━━━━\n\n" +
    "Пока подарков нет. После подключения оплаты здесь будут отображаться созданные подарки, их статус и ссылки для отправки друзьям.",
    { inline_keyboard: [
      [{ text: "🎁 Создать подарок", callback_data: "premium:gift" }],
      [{ text: "⬅️ Назад", callback_data: "premium:gift" }],
      ...backMain,
    ]}
  );
}



async function createGramPayment(userId: number, days: number, chatId: number, messageId: number | undefined, tier: "classic" | "vip") {
  if (!TONCENTER_API_KEY) {
    await show(chatId, "⚠️ Проверка платежей пока не настроена. Напиши в поддержку.", { inline_keyboard: [[{ text: "⬅️ К крипто-тарифам", callback_data: "menu:premium" }], ...backMain] });
    return;
  }
  const price = await getPremiumPrice(tier, userId);
  const offerId = price.personalOfferId ? await reservePersonalOffer(userId, price.personalOfferId) : null;
  const usdAmount = Number((days * price.usd).toFixed(2));
  const priceResponse = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=the-open-network&vs_currencies=usd&include_last_updated_at=true");
  if (!priceResponse.ok) throw new Error("Не удалось получить актуальный курс GRAM. Попробуй позже.");
  const priceData = await priceResponse.json();
  const gramUsd = Number(priceData?.["the-open-network"]?.usd);
  const updatedAt = Number(priceData?.["the-open-network"]?.last_updated_at ?? 0);
  if (!Number.isFinite(gramUsd) || gramUsd <= 0 || !updatedAt || Date.now() / 1000 - updatedAt > 600) {
    throw new Error("Курс GRAM сейчас недоступен или устарел. Попробуй позже.");
  }
  const nanoAmount = Math.round((usdAmount / gramUsd) * 1e9);
  const gramAmount = nanoAmount / 1e9;
  const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase();
  const paymentComment = "SKB-" + suffix;
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  const response = await fetch(SUPABASE_URL + "/rest/v1/gram_payments", {
    method: "POST",
    headers: {
      apikey: SERVICE_KEY, authorization: "Bearer " + SERVICE_KEY,
      "content-type": "application/json", prefer: "return=representation",
    },
    body: JSON.stringify({
      telegram_id: userId, days, usd_amount: usdAmount, gram_amount: gramAmount, premium_type: tier,
      nano_amount: String(nanoAmount), payment_comment: paymentComment, expires_at: expiresAt,
      personal_offer_id: offerId,
    }),
  });
  if (!response.ok) throw new Error("Не удалось создать платёж: " + await response.text());
  const rows = await response.json();
  const paymentId = rows?.[0]?.id;
  if (!paymentId) throw new Error("Не удалось сохранить платёж. Попробуй ещё раз.");
  const text = "💎 ОПЛАТА GRAM\n━━━━━━━━━━━━━━\n\n" +
    "👑 " + (tier === "vip" ? "Premium VIP" : "Premium Classic") + " · " + days + " дн.\n" +
    "💵 Стоимость · $" + usdAmount.toFixed(2) + "\n" +
    "💎 К оплате · " + gramAmount.toFixed(9) + " GRAM\n\n" +
    "📥 Адрес получения:\n" + GRAM_RECEIVE_ADDRESS + "\n\n" +
    "📝 Комментарий к переводу (обязательно):\n" + paymentComment + "\n\n" +
    "⏳ Счёт действует 30 минут. Переведи точную сумму и обязательно добавь комментарий. Premium начислится только после проверки подтверждённой транзакции.";
  const markup = { inline_keyboard: [
    [{ text: "🔄 Проверить оплату", callback_data: "gram:check:" + paymentId }],
    [{ text: "⬅️ К тарифам", callback_data: "menu:premium" }],
    ...backMain,
  ]};
  if (messageId) await editScreen(chatId, messageId, text, markup);
  else await show(chatId, text, markup);
}

async function checkGramPayment(userId: number, paymentId: string, chatId: number) {
  const rows = await db("gram_payments?select=id,days,premium_type,nano_amount,payment_comment,status,expires_at,telegram_id&id=eq." + encodeURIComponent(paymentId) + "&limit=1");
  const payment = rows?.[0];
  if (!payment || Number(payment.telegram_id) !== userId) {
    await show(chatId, "Платёж не найден.", mainKeyboardFor(userId));
    return;
  }
  if (payment.status === "paid") {
    await show(chatId, "✅ Этот платёж уже подтверждён. Premium начислен.", mainKeyboardFor(userId));
    return;
  }
  if (payment.status !== "pending" || new Date(payment.expires_at).getTime() < Date.now()) {
    await db("gram_payments?id=eq." + encodeURIComponent(paymentId), "PATCH", { status: "expired" });
    await show(chatId, "⌛ Срок счёта истёк. Создай новый платёж в разделе Premium.", { inline_keyboard: [[{ text: "Новый счёт", callback_data: "menu:premium" }], ...backMain] });
    return;
  }
  const params = new URLSearchParams({ account: GRAM_RECEIVE_ADDRESS, limit: "100", sort: "desc" });
  const response = await fetch("https://toncenter.com/api/v3/transactions?" + params.toString(), {
    headers: { "X-API-Key": TONCENTER_API_KEY },
  });
  if (response.status === 401 || response.status === 403) {
    throw new Error("TON Center отклонил API-ключ (ошибка " + response.status + "). Проверь секрет TONCENTER_API_KEY в Supabase: нужен действующий API key из личного кабинета TON Center, без пробелов и без кавычек.");
  }
  if (!response.ok) throw new Error("TON Center временно недоступен (" + response.status + "). Попробуй проверить ещё раз.");
  const data = await response.json();
  const txs = Array.isArray(data?.transactions) ? data.transactions : [];
  const expectedNano = BigInt(String(payment.nano_amount));
  const expectedComment = String(payment.payment_comment);
  const found = txs.find((tx: any) => {
    const msg = tx?.in_msg;
    const decoded = msg?.message_content?.decoded;
    const comment = decoded?.comment ?? decoded?.text ?? msg?.decoded_comment ?? "";
    const value = BigInt(String(msg?.value ?? "0"));
    value === expectedNano && String(comment) === expectedComment &&
      tx?.description?.aborted === false && tx?.description?.compute_ph?.success === true;
  });
  if (!found) {
    await show(chatId, "⏳ Пока не вижу подтверждённый перевод с нужной суммой и комментарием. Если ты уже оплатил, подожди немного и проверь снова.", {
      inline_keyboard: [[{ text: "🔄 Проверить ещё раз", callback_data: "gram:check:" + paymentId }], ...backMain],
    });
    return;
  }
  const txHash = String(found.hash ?? "");
  if (!txHash) throw new Error("В транзакции отсутствует hash. Обратись в поддержку.");
  const result = await db("rpc/credit_gram_payment", "POST", { p_payment_id: paymentId, p_tx_hash: txHash });
  if (result?.credited) {
    await show(chatId, "🎉 Оплата подтверждена!\n\n👑 Тебе начислено " + result.days + " дн. " + (result.premium_type === "vip" ? "Premium VIP (безлимит)" : "Premium Classic (100 запросов/день)") + ". Спасибо за поддержку!", mainKeyboardFor(userId));
  } else if (result?.reason === "already_paid") {
    await show(chatId, "✅ Этот платёж уже был обработан. Premium начислен.", mainKeyboardFor(userId));
  } else {
    await show(chatId, "⚠️ Не удалось начислить Premium автоматически. Не отправляй повторный платёж — обратись в поддержку.", mainKeyboardFor(userId));
  }
}

async function showTrapMenu(chatId: number, messageId?: number) {
  const text = "🎯 Ловушка для юзернейма\n━━━━━━━━━━━━━━\n\n💡 Нашёл занятый ник, который хочешь отслеживать?\nПоставь ловушку — бот сохранит его и будет проверять доступность.\n\n⏳ До 3 активных ловушек · срок 7 дней\n\n👇 Выбери действие";
  const markup = { inline_keyboard: [
    [{ text: "🎯 Поставить ловушку", callback_data: "trap:add" }],
    [{ text: "📋 Мои ловушки", callback_data: "trap:list" }],
    [{ text: "⬅️ В меню поиска", callback_data: "menu:search" }],
    ...backMain,
  ]};
  if (messageId) await editScreen(chatId, messageId, text, markup);
  else await show(chatId, text, markup);
}

async function showMyTraps(userId: number, chatId: number) {
  await db("username_traps?status=eq.waiting&expires_at=lte." + encodeURIComponent(new Date().toISOString()) + "&telegram_id=eq." + userId, "PATCH", { status: "expired" });
  const rows = await db("username_traps?select=id,username,created_at,expires_at,status&telegram_id=eq." + userId + "&status=eq.waiting&expires_at=gt." + encodeURIComponent(new Date().toISOString()) + "&order=created_at.desc&limit=3");
  const traps = Array.isArray(rows) ? rows : [];
  if (!traps.length) {
    await show(chatId, "🎯 Мои ловушки\n━━━━━━━━━━━━━━\n\nℹ️ Пока пусто. Поставь первую ловушку на занятый ник.", {
      inline_keyboard: [[{ text: "🎯 Поставить ловушку", callback_data: "trap:add" }], [{ text: "⬅️ Назад", callback_data: "mode:trap" }], ...backMain],
    });
    return;
  }
  const lines = traps.map((t: any) => "🟢 @" + t.username + " · ждёт");
  const buttons = traps.map((t: any) => [{ text: "✖️ Удалить @" + t.username, callback_data: "trap:delete:" + t.id }]);
  await show(chatId, "🎯 Мои ловушки\n━━━━━━━━━━━━━━\n\n" + lines.join("\n") +
    "\n\n⏳ Ловушка действует 7 дней с момента создания.", {
    inline_keyboard: [...buttons, [{ text: "🎯 Поставить ещё", callback_data: "trap:add" }], [{ text: "⬅️ Назад", callback_data: "mode:trap" }], ...backMain],
  });
}

async function createTrapFromInput(userId: number, chatId: number, raw: string) {
  const username = raw.trim().replace(/^@/, "").toLowerCase();
  if (!/^[a-z][a-z0-9_]{4,31}$/.test(username)) {
    await show(chatId, "⚠️ Неверный формат. Введи ник от 5 до 32 символов: английские буквы, цифры и _. Ник должен начинаться с буквы.", {
      inline_keyboard: [[{ text: "Отмена", callback_data: "mode:trap" }], ...backMain],
    });
    return;
  }
  const result = await db("rpc/create_username_trap", "POST", { p_telegram_id: userId, p_username: username });
  await clearSession(userId);
  if (result?.ok) {
    await show(chatId, "🎯 Ловушка поставлена!\n━━━━━━━━━━━━━━\n\n🟢 @" + username + " · ждёт\n⏳ Срок · 7 дней\n\nПосмотреть список можно в разделе «Мои ловушки».", {
      inline_keyboard: [[{ text: "📋 Мои ловушки", callback_data: "trap:list" }], [{ text: "🎯 Поставить ещё", callback_data: "trap:add" }], ...backMain],
    });
  } else if (result?.reason === "limit") {
    await show(chatId, "⛔ Уже есть 3 активные ловушки. Удали одну из списка или дождись окончания срока.", {
      inline_keyboard: [[{ text: "📋 Мои ловушки", callback_data: "trap:list" }], ...backMain],
    });
  } else if (result?.reason === "duplicate") {
    await show(chatId, "ℹ️ Ловушка на @" + username + " уже активна.", {
      inline_keyboard: [[{ text: "📋 Мои ловушки", callback_data: "trap:list" }], ...backMain],
    });
  } else {
    await show(chatId, "⚠️ Не удалось поставить ловушку. Проверь ник и попробуй ещё раз.", {
      inline_keyboard: [[{ text: "🎯 Повторить", callback_data: "trap:add" }], ...backMain],
    });
  }
}

async function syncTelegramUsername(user: any) {
  if (!user?.id) return;
  await db("profiles?on_conflict=telegram_id", "POST", {
    telegram_id: user.id,
    telegram_username: user.username ?? null,
    first_name: user.first_name ?? null,
    last_name: user.last_name ?? null,
    language_code: user.language_code ?? null,
  });
}

function formatAwardDuration(totalSeconds: number): string {
  const seconds = Math.max(1, Math.floor(totalSeconds));
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const parts: string[] = [];
  if (days) parts.push(days + " " + (days === 1 ? "день" : days < 5 ? "дня" : "дней"));
  if (hours) parts.push(hours + " " + (hours === 1 ? "час" : hours < 5 ? "часа" : "часов"));
  if (minutes && days === 0) parts.push(minutes + " " + (minutes === 1 ? "минута" : minutes < 5 ? "минуты" : "минут"));
  return parts.join(" ") || "меньше минуты";
}

async function notifyPendingWeeklyAward(userId: number, chatId: number) {
  const rows = await db(
    "weekly_leaderboard?select=period_start,found_count,awarded_duration_seconds&telegram_id=eq." + userId +
    "&premium_awarded=eq.true&notification_sent_at=is.null&order=period_start.desc&limit=1"
  );
  if (!Array.isArray(rows) || !rows.length) return;
  const award = rows[0];
  try {
    await telegram("sendMessage", {
      chat_id: chatId,
      text: "🏆 Вы за эту неделю показали лучший результат в поиске и получаете Premium на " + formatAwardDuration(Number(award.awarded_duration_seconds ?? 86400)) + "!\\n\\n👑 Premium уже начислен на ваш аккаунт. Спасибо за активность!",
      reply_markup: mainKeyboardFor(userId),
    });
    await db(
      "weekly_leaderboard?telegram_id=eq." + userId + "&period_start=eq." + encodeURIComponent(String(award.period_start)),
      "PATCH",
      { notification_sent_at: new Date().toISOString() }
    );
  } catch (error) {
    console.error("Could not send weekly leaderboard award notification:", String((error as Error)?.message ?? error).slice(0, 180));
  }
}

async function handleMessage(message: any) {
  const userId = message.from.id;
  const chatId = message.chat.id;
  await syncTelegramUsername(message.from);
  await notifyPendingWeeklyAward(userId, chatId);
  const text = String(message.text ?? "").trim();
  if (message.successful_payment) return await handleSuccessfulStarsPayment(message);
  if (text === "/refreshwebhook") {
    if (userId !== BOT_OWNER_ID) {
      await show(chatId, "⛔ Нет доступа.", mainKeyboardFor(userId));
      return;
    }
    await telegram("setWebhook", {
      url: SUPABASE_URL + "/functions/v1/telegram-webhook?forceFunctionRegion=eu-west-2",
      secret_token: WEBHOOK_SECRET,
      allowed_updates: ["message", "callback_query", "pre_checkout_query"],
      drop_pending_updates: false,
      max_connections: 40,
    });
    await show(chatId, "✅ Webhook обновлён. Бот принимает несколько обновлений одновременно для более быстрой реакции.", mainKeyboardFor(userId));
    return;
  }
  if (text === "/mtlogin") {
    if (message.chat.type !== "private") {
      await show(chatId, "⛔ /mtlogin работает только в личном чате с ботом.", mainKeyboardFor(userId));
      return;
    }
    if (!MTLOGIN_PASSWORD) {
      await show(chatId, "⚠️ Авторизация временно недоступна: пароль не настроен на сервере.", mainKeyboardFor(userId));
      return;
    }
    const current = await getUserMtprotoState(userId);
    if (current?.auth_stage === "authorized") {
      await show(chatId, "✅ Твой Telegram-аккаунт уже подключён. Чтобы подключить другой, сначала используй /mtcancel.", mainKeyboardFor(userId));
      return;
    }
    await setSession(userId, "await_mtlogin_password");
    await show(chatId, "🔐 Введи общий пароль доступа к подключению аккаунта. Сообщение с паролем будет удалено после получения.", { inline_keyboard: [[{ text: "Отмена", callback_data: "mtproto:cancel" }], ...backMain] });
    return;
  }
  if (text === "/mtstatus") {
    if (message.chat.type !== "private") return;
    const personal = await getUserMtprotoState(userId);
    const state = personal?.auth_stage === "authorized" || personal?.auth_stage === "qr_pending" || personal?.auth_stage === "await_qr_password" ? personal : (userId === BOT_OWNER_ID ? await getMtprotoState() : personal);
    const status = state?.auth_stage === "authorized" ? "✅ Аккаунт подключён"
      : state?.auth_stage === "qr_pending" ? "⏳ Подготавливается QR"
      : state?.auth_stage === "await_qr_password" ? "⏳ Ожидается пароль 2FA после QR"
      : state?.auth_stage === "await_code" ? "⏳ Ожидается код Telegram"
      : state?.auth_stage === "await_password" ? "⏳ Ожидается пароль 2FA"
      : state?.auth_stage === "await_phone" ? "⏳ Ожидается номер телефона"
      : "❌ Аккаунт не подключён";
    await show(chatId, "Статус проверки: " + status, mainKeyboardFor(userId));
    return;
  }
  if (text === "/mtcancel") {
    if (message.chat.type !== "private") return;
    await saveUserMtprotoState(userId, "disconnected", null);
    await clearSession(userId);
    await show(chatId, "Твоя копия сессии удалена из Supabase. Для полного выхода отзови устройство в Telegram: Настройки → Устройства.", mainKeyboardFor(userId));
    return;
  }
  if (text.startsWith("/start")) return await handleStart(message);
  if (message.chat.type === "private") {
    const botSession = await getSession(userId);
    if (botSession?.state === "await_mtlogin_password") {
      if (message.message_id && !(await deleteSensitiveTelegramMessage(chatId, message.message_id))) {
        await clearSession(userId);
        await show(chatId, "⚠️ Не удалось удалить сообщение с паролем. Я не буду его проверять. Подключение отменено — попробуй ещё раз позже.", mainKeyboardFor(userId));
        return;
      }
      const configured = MTLOGIN_PASSWORD;
      const a = new TextEncoder().encode(text);
      const b = new TextEncoder().encode(configured);
      let diff = a.length ^ b.length;
      for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
      const current = await getUserMtprotoState(userId);
      const blockedUntil = current?.password_blocked_until ? new Date(current.password_blocked_until).getTime() : 0;
      if (blockedUntil > Date.now()) {
        await clearSession(userId);
        await show(chatId, "⛔ Слишком много неверных попыток. Попробуй позже.", mainKeyboardFor(userId));
        return;
      }
      if (!text || diff !== 0) {
        const attempts = Number(current?.failed_password_attempts ?? 0) + 1;
        const blocked = attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
        await saveUserMtprotoState(userId, current?.auth_stage ?? "disconnected", current?.session_ciphertext ?? null);
        await db("telegram_mtproto_user_sessions?telegram_id=eq." + userId, "PATCH", { failed_password_attempts: attempts, password_blocked_until: blocked });
        await clearSession(userId);
        await show(chatId, blocked ? "⛔ Слишком много неверных попыток. Доступ заблокирован на 15 минут." : "❌ Неверный пароль. Запусти /mtlogin и попробуй ещё раз.", mainKeyboardFor(userId));
        return;
      }
      await db("telegram_mtproto_user_sessions?telegram_id=eq." + userId, "PATCH", { failed_password_attempts: 0, password_blocked_until: null }).catch(() => null);
      await setSession(userId, "await_mtlogin_connect");
      await show(chatId, "✅ Пароль принят. Теперь можно подключить личный Telegram-аккаунт.", { inline_keyboard: [[{ text: "🔗 Подключить аккаунт", callback_data: "mtproto:connect" }], [{ text: "Отмена", callback_data: "mtproto:cancel" }], ...backMain] });
      return;
    }
    const mtState = await getUserMtprotoState(userId);
    if (mtState?.auth_stage === "await_qr_password") {
      if (message.message_id && !(await deleteSensitiveTelegramMessage(chatId, message.message_id))) {
        await saveUserMtprotoState(userId, "disconnected", null);
        await show(chatId, "⚠️ Не удалось удалить сообщение. Пароль 2FA не был обработан, подключение отменено. Отзови QR-вход в Telegram → Настройки → Устройства, если он уже подтверждён.", mainKeyboardFor(userId));
        return;
      }
      await handleUserMtprotoAuthMessage(chatId, text, mtState, userId);
      return;
    }
  }
  if (userId === BOT_OWNER_ID && message.chat.type === "private") {
    const mtState = await getMtprotoState();
    if (mtState && ["await_phone", "await_code", "await_password", "await_qr_password"].includes(mtState.auth_stage)) {
      if (["await_code", "await_password", "await_qr_password"].includes(mtState.auth_stage) && message.message_id) {
        await telegram("deleteMessage", { chat_id: chatId, message_id: message.message_id }).catch(() => null);
      }
      await handleMtprotoAuthMessage(chatId, text, mtState);
      return;
    }
  }
  const session = await getSession(userId);
  if (!session) {
    await show(chatId, "Выбери режим в меню поиска, чтобы начать 👇", mainKeyboardFor(userId));
    return;
  }
  if (session.state.startsWith("await_admin_") && userId !== BOT_OWNER_ID) {
    await clearSession(userId);
    await show(chatId, "⛔ Нет доступа.", mainKeyboardFor(userId));
    return;
  }
  try {
    if (session.state === "await_admin_lookup_username") {
      const username = text.replace(/^@/, "").toLowerCase();
      if (!/^[a-z][a-z0-9_]{4,31}$/.test(username)) {
        await show(chatId, "Введи корректный Telegram username: от 5 до 32 символов, латинские буквы, цифры и _. Можно с @.", { inline_keyboard: [[{ text: "Отмена", callback_data: "admin:cancel" }], ...backMain] });
        return;
      }
      const matches = await db("profiles?select=telegram_id,telegram_username,first_name,last_name&telegram_username=ilike." + encodeURIComponent(username) + "&limit=1");
      if (!Array.isArray(matches) || !matches.length) {
        await show(chatId, "❌ Пользователь @" + username + " не найден среди пользователей бота. ID можно узнать, если человек уже запускал UsernameHunt и его username сохранён в профиле.", { inline_keyboard: [[{ text: "🔎 Проверить другой username", callback_data: "admin:lookup_username" }], ...backMain] });
        return;
      }
      const target = matches[0];
      await clearSession(userId);
      const fullName = [target.first_name, target.last_name].filter(Boolean).join(" ") || "Пользователь";
      const targetUsername = target.telegram_username ? "@" + target.telegram_username : "username не указан";
      const targetId = String(target.telegram_id);
      await show(chatId, "✅ ПОЛЬЗОВАТЕЛЬ НАЙДЕН\n━━━━━━━━━━━━━━\n\n👤 " + fullName + "\n🔗 " + targetUsername + "\n🆔 Telegram ID: " + targetId + "\n\nНажми кнопку ниже — ID скопируется.", {
        inline_keyboard: [
          [{ text: "📋 Скопировать ID · " + targetId, copy_text: { text: targetId } }],
          [{ text: "🔎 Узнать другой ID", callback_data: "admin:lookup_username" }],
          ...backMain
        ]
      });
      return;
    }
    else if (session.state === "await_admin_revoke_premium_id") {
      const targetId = Number(text);
      if (!/^\d+$/.test(text) || !Number.isSafeInteger(targetId) || targetId <= 0) {
        await show(chatId, "Введи корректный числовой Telegram ID.", { inline_keyboard: [[{ text: "Отмена", callback_data: "admin:cancel" }], ...backMain] });
        return;
      }
      const target = await db("profiles?select=telegram_id,premium_until&telegram_id=eq." + targetId + "&limit=1");
      if (!Array.isArray(target) || !target.length) {
        await show(chatId, "Профиль с ID " + targetId + " не найден. Отправь другой ID.", { inline_keyboard: [[{ text: "Отмена", callback_data: "admin:cancel" }], ...backMain] });
        return;
      }
      await db("profiles?telegram_id=eq." + targetId, "PATCH", { premium_until: null, updated_at: new Date().toISOString() });
      await clearSession(userId);
      const wasActive = target[0].premium_until && new Date(target[0].premium_until).getTime() > Date.now();
      await show(chatId, (wasActive ? "✅ Premium пользователя обнулён." : "ℹ️ У пользователя Premium уже не был активен.") + "\n\n🆔 Telegram ID · " + targetId + "\n👑 Новый статус · Не активен", {
        inline_keyboard: [[{ text: "🧹 Забрать ещё", callback_data: "admin:revoke_premium" }], ...backMain]
      });
      return;
    }
    else if (session.state === "await_admin_broadcast_message") {
      if (userId !== BOT_OWNER_ID || message.chat.type !== "private") {
        await clearSession(userId);
        await show(chatId, "⛔ Нет доступа.", mainKeyboardFor(userId));
        return;
      }
      if (!message.message_id) {
        await show(chatId, "Не удалось прочитать сообщение. Отправь текст или медиа ещё раз.", {
          inline_keyboard: [[{ text: "Отмена", callback_data: "admin:broadcast:cancel" }], ...backMain],
        });
        return;
      }
      await clearSession(userId);
      const runId = crypto.randomUUID();
      await db("broadcast_runs", "POST", { id: runId, status: "running", sent: 0, failed: 0 });
      EdgeRuntime.waitUntil(runBroadcastBatch({
        run_id: runId, source_chat_id: chatId, source_message_id: message.message_id, last_id: 0, sent: 0, failed: 0,
      }));
      await show(chatId, "🚀 Глобальная рассылка запущена!\n\nСообщение отправляется пользователям бота. Я пришлю итоговую статистику после завершения.", mainKeyboardFor(userId));
      return;
    }
    else if (session.state === "await_admin_premium_user_id") {
      const targetId = Number(text);
      if (!/^\d+$/.test(text) || !Number.isSafeInteger(targetId) || targetId <= 0) {
        await show(chatId, "Введи корректный числовой ID профиля.", { inline_keyboard: [[{ text: "Отмена", callback_data: "admin:cancel" }], ...backMain] });
        return;
      }
      const target = await db("profiles?select=telegram_id&telegram_id=eq." + targetId + "&limit=1");
      if (!Array.isArray(target) || !target.length) {
        await show(chatId, "Профиль с ID " + targetId + " не найден. Отправь другой ID.", { inline_keyboard: [[{ text: "Отмена", callback_data: "admin:cancel" }], ...backMain] });
        return;
      }
      await setSession(userId, "await_admin_premium_user_id", { target_telegram_id: targetId });
      await show(chatId, "👑 Какой Premium выдать пользователю " + targetId + "?", { inline_keyboard: [
        [{ text: "🟦 Premium Classic · 100/день", callback_data: "admin:granttier:classic" }],
        [{ text: "💎 Premium VIP · безлимит", callback_data: "admin:granttier:vip" }],
        [{ text: "Отмена", callback_data: "admin:cancel" }], ...backMain,
      ]});
      return;
    }
    else if (session.state === "await_admin_premium_minutes") {
      const minutes = Number(text);
      const targetId = Number(session.payload?.target_telegram_id);
      if (!/^\d+$/.test(text) || !Number.isSafeInteger(minutes) || minutes < 1 || minutes > 525600) {
        await show(chatId, "Введи целое число минут от 1 до 525600.", { inline_keyboard: [[{ text: "Отмена", callback_data: "admin:cancel" }], ...backMain] });
        return;
      }
      if (!Number.isSafeInteger(targetId) || targetId <= 0) throw new Error("Сессия выдачи Premium повреждена. Начни заново.");
      const tier = session.payload?.premium_type === "vip" ? "vip" : "classic";
      const granted = await grantPremiumMinutes(targetId, minutes, tier);
      const until = granted.until;
      await clearSession(userId);
      const durationLabel = minutes >= 1440 && minutes % 1440 === 0
        ? (minutes / 1440) + " дн."
        : minutes >= 60 && minutes % 60 === 0
          ? (minutes / 60) + " ч."
          : minutes + " мин.";
      await show(targetId, "👑 Владелец бота выдал вам " + (granted.premium_type === "vip" ? "Premium VIP" : "Premium Classic") + " на " + durationLabel + "!\n" + (granted.premium_type === "vip" ? "Безлимитные запросы." : "Лимит — 100 запросов в сутки.") + "\n📅 Действует до: " + new Date(until).toLocaleString("ru-RU"), mainKeyboardFor(targetId)).catch((error) => {
        console.error("Could not notify user about owner-granted Premium:", String((error as Error)?.message ?? error).slice(0, 180));
      });
      await show(chatId, "✅ " + (granted.premium_type === "vip" ? "Premium VIP" : "Premium Classic") + " выдан!\n\n🆔 ID профиля · " + targetId + "\n⏱ Добавлено · " + durationLabel + "\n👑 Действует до · " + new Date(until).toLocaleString("ru-RU"), {
        inline_keyboard: [[{ text: "Выдать ещё", callback_data: "admin:premium" }], ...backMain],
      });
      return;
    }
    else if (session.state === "await_admin_personal_offer_user_id") {
      const targetId = Number(text);
      if (!/^\d+$/.test(text) || !Number.isSafeInteger(targetId) || targetId <= 0) {
        await show(chatId, "Введи корректный числовой Telegram ID.", { inline_keyboard: [[{ text: "Отмена", callback_data: "admin:cancel" }], ...backMain] });
        return;
      }
      const target = await db("profiles?select=telegram_id,first_name,telegram_username&telegram_id=eq." + targetId + "&limit=1");
      if (!Array.isArray(target) || !target.length) {
        await show(chatId, "Пользователь с ID " + targetId + " не найден. Он должен хотя бы раз запустить бота.", { inline_keyboard: [[{ text: "Повторить", callback_data: "admin:personal_offer" }], ...backMain] });
        return;
      }
      const pendingOffer = await db("personal_premium_offers?select=id&telegram_id=eq." + targetId + "&status=eq.reserved&reserved_until=gt." + encodeURIComponent(new Date().toISOString()) + "&limit=1");
      if (Array.isArray(pendingOffer) && pendingOffer.length) {
        await show(chatId, "У пользователя уже есть неоплаченный счёт с персональной скидкой. Дождись его завершения или окончания 30 минут и повтори отправку.", { inline_keyboard: [[{ text: "Повторить позже", callback_data: "admin:personal_offer" }], ...backMain] });
        return;
      }
      await db("personal_premium_offers?telegram_id=eq." + targetId + "&status=eq.active", "PATCH", { status: "expired" });
      const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
      await db("personal_premium_offers", "POST", {
        telegram_id: targetId, discount_percent: 10, status: "active",
        expires_at: expiresAt, created_by: BOT_OWNER_ID,
      });
      await clearSession(userId);
      const fullName = [target[0].first_name, target[0].telegram_username ? "@" + target[0].telegram_username : ""].filter(Boolean).join(" ") || "пользователь";
      await show(targetId, "🎁 СПЕЦИАЛЬНО ДЛЯ ТЕБЯ!\n━━━━━━━━━━━━━━\n\nПолучил персональную скидку −10% на Premium UsernameHunt.\n\n⏳ Предложение действует 48 часов — до " + new Date(expiresAt).toLocaleString("ru-RU") + ".\n\nСкидка применится к следующей покупке Classic или VIP.", {
        inline_keyboard: [[{ text: "🎁 Забрать скидку −10%", callback_data: "personal_offer:open" }], ...backMain],
      }).catch((error) => console.warn("Could not deliver personal offer:", String((error as Error)?.message ?? error).slice(0, 160)));
      await show(chatId, "✅ ПЕРСОНАЛЬНОЕ ПРЕДЛОЖЕНИЕ ОТПРАВЛЕНО\n\n👤 " + fullName + "\n🆔 ID · " + targetId + "\n🎁 Скидка · 10% на следующую покупку\n⏳ Срок · 48 часов", {
        inline_keyboard: [[{ text: "🎁 Отправить ещё", callback_data: "admin:personal_offer" }], ...backMain],
      });
      return;
    }
    else if (session.state === "await_admin_discount_duration") {
      const amount = Number(text);
      const unit = String(session.payload?.unit ?? "");
      const max = unit === "days" ? 365 : 525600;
      if (!/^\d+$/.test(text) || !Number.isSafeInteger(amount) || amount < 1 || amount > max) {
        await show(chatId, "Введи целое число от 1 до " + max + ".", { inline_keyboard: [[{ text: "Отмена", callback_data: "admin:discount:cancel" }], ...backMain] });
        return;
      }
      const minutes = unit === "days" ? amount * 1440 : amount;
      await setSession(userId, "await_admin_discount_stars", { ...session.payload, duration_minutes: minutes });
      await show(chatId, "⭐ Введи новую цену за 1 день в Stars (целое число от 1 до 100000).", { inline_keyboard: [[{ text: "Отмена", callback_data: "admin:discount:cancel" }], ...backMain] });
      return;
    }
    else if (session.state === "await_admin_discount_stars") {
      const stars = Number(text);
      if (!/^\d+$/.test(text) || !Number.isSafeInteger(stars) || stars < 1 || stars > 100000) {
        await show(chatId, "Цена в Stars должна быть целым числом от 1 до 100000.", { inline_keyboard: [[{ text: "Отмена", callback_data: "admin:discount:cancel" }], ...backMain] });
        return;
      }
      await setSession(userId, "await_admin_discount_usd", { ...session.payload, stars_per_day: stars });
      await show(chatId, "💵 Введи новую цену за 1 день в долларах (например, 0.25).", { inline_keyboard: [[{ text: "Отмена", callback_data: "admin:discount:cancel" }], ...backMain] });
      return;
    }
    else if (session.state === "await_admin_discount_usd") {
      const usd = Number(text.replace(",", "."));
      if (!/^\d+(?:[.,]\d{1,2})?$/.test(text) || !Number.isFinite(usd) || usd < 0.01 || usd > 10000) {
        await show(chatId, "Введи цену в формате 0.25 (от 0.01 до 10000 долларов).", { inline_keyboard: [[{ text: "Отмена", callback_data: "admin:discount:cancel" }], ...backMain] });
        return;
      }
      const tier = session.payload?.premium_type === "vip" ? "vip" : "classic";
      const duration = Number(session.payload?.duration_minutes);
      const stars = Number(session.payload?.stars_per_day);
      if (!Number.isSafeInteger(duration) || duration < 1 || !Number.isSafeInteger(stars) || stars < 1) throw new Error("Настройки скидки повреждены. Начни заново.");
      const expiresAt = new Date(Date.now() + duration * 60000).toISOString();
      await db("premium_discounts?on_conflict=premium_type", "POST", {
        premium_type: tier, stars_per_day: stars, usd_per_day: Number(usd.toFixed(2)),
        expires_at: expiresAt, updated_by: BOT_OWNER_ID, updated_at: new Date().toISOString(),
      });
      await clearSession(userId);
      const oldStars = tier === "vip" ? 52 : 30;
      const oldUsd = tier === "vip" ? 0.71 : 0.42;
      const durationLabel = duration % 1440 === 0 ? (duration / 1440) + " дн." : duration + " мин.";
      await show(chatId, "✅ СКИДКА УСТАНОВЛЕНА\n\n👑 " + (tier === "vip" ? "Premium VIP" : "Premium Classic") +
        "\n⭐ Цена: " + oldStars + " → " + stars + " Stars/день" +
        "\n💵 Цена: $" + oldUsd.toFixed(2) + " → $" + Number(usd).toFixed(2) + "/день" +
        "\n⏳ Действует: " + durationLabel + "\n📅 До: " + new Date(expiresAt).toLocaleString("ru-RU"),
        { inline_keyboard: [[{ text: "🏷 Настроить ещё", callback_data: "admin:discount" }], ...backMain] });
      return;
    }
    else if (session.state === "await_admin_promo_uses") {
      const uses = Number(text);
      if (!/^\d+$/.test(text) || !Number.isSafeInteger(uses) || uses < 1 || uses > 100000) {
        await show(chatId, "Введи целое число активаций от 1 до 100000.", { inline_keyboard: [[{ text: "Отмена", callback_data: "admin:promo:cancel" }], ...backMain] });
        return;
      }
      await setSession(userId, "await_admin_promo_unit", { max_uses: uses });
      await show(chatId, "⏱ Выбери, в чём указать длительность Premium:", { inline_keyboard: [
        [{ text: "📅 В днях", callback_data: "admin:promo:unit:days" }, { text: "⏱ В минутах", callback_data: "admin:promo:unit:minutes" }],
        [{ text: "Отмена", callback_data: "admin:promo:cancel" }], ...backMain,
      ]});
      return;
    }
    else if (session.state === "await_admin_promo_duration") {
      const amount = Number(text);
      const unit = String(session.payload?.unit ?? "");
      const maxUses = Number(session.payload?.max_uses);
      const maxAmount = unit === "days" ? 365 : 525600;
      if (!/^\d+$/.test(text) || !Number.isSafeInteger(amount) || amount < 1 || amount > maxAmount || !Number.isSafeInteger(maxUses) || maxUses < 1) {
        await show(chatId, "Введи целое число от 1 до " + maxAmount + ".", { inline_keyboard: [[{ text: "Отмена", callback_data: "admin:promo:cancel" }], ...backMain] });
        return;
      }
      const durationMinutes = unit === "days" ? amount * 1440 : amount;
      await setSession(userId, "await_admin_promo_code", { max_uses: maxUses, duration_minutes: durationMinutes });
      await show(chatId, "👑 Какой тип Premium будет выдавать промокод?", { inline_keyboard: [
        [{ text: "🟦 Classic · 100 запросов/день", callback_data: "admin:promo:tier:classic" }],
        [{ text: "💎 VIP · безлимит", callback_data: "admin:promo:tier:vip" }],
        [{ text: "Отмена", callback_data: "admin:promo:cancel" }], ...backMain,
      ]});
      return;
    }
    else if (session.state === "await_admin_promo_code") {
      const code = text.toUpperCase();
      const maxUses = Number(session.payload?.max_uses);
      const durationMinutes = Number(session.payload?.duration_minutes);
      const premiumType = session.payload?.premium_type === "vip" ? "vip" : "classic";
      if (!/^[A-Z0-9_-]{3,32}$/.test(code) || !Number.isSafeInteger(maxUses) || !Number.isSafeInteger(durationMinutes)) {
        await show(chatId, "Название должно быть 3–32 символа: латинские буквы, цифры, _ или -.", { inline_keyboard: [[{ text: "Отмена", callback_data: "admin:promo:cancel" }], ...backMain] });
        return;
      }
      const existing = await db("promo_codes?select=code&code=eq." + encodeURIComponent(code) + "&limit=1");
      if (Array.isArray(existing) && existing.length) {
        await show(chatId, "Такой промокод уже существует. Введи другое название.", { inline_keyboard: [[{ text: "Отмена", callback_data: "admin:promo:cancel" }], ...backMain] });
        return;
      }
      await db("promo_codes", "POST", { code, max_uses: maxUses, duration_minutes: durationMinutes, premium_type: premiumType, created_by: BOT_OWNER_ID });
      await clearSession(userId);
      const durationLabel = durationMinutes % 1440 === 0 ? (durationMinutes / 1440) + " дн." : durationMinutes + " мин.";
      await show(chatId, "✅ ПРОМОКОД СОЗДАН\n\n🎟 " + code + "\n👥 Активаций: " + maxUses + "\n👑 Premium " + (premiumType === "vip" ? "VIP" : "Classic") + ": " + durationLabel, {
        inline_keyboard: [[{ text: "➕ Создать ещё", callback_data: "admin:promo:create" }], [{ text: "🎟 Промокоды", callback_data: "promo:menu" }], ...backMain],
      });
      return;
    }
    else if (session.state === "await_promo_redeem_code") {
      const code = text.toUpperCase();
      if (!/^[A-Z0-9_-]{3,32}$/.test(code)) {
        await notifyOwnerPromoAttempt(message.from, code.slice(0, 64) || "(пустое значение)", "invalid_format");
        await show(chatId, "Промокод должен содержать 3–32 символа: латинские буквы, цифры, _ или -.", { inline_keyboard: [[{ text: "🎟 Ввести ещё раз", callback_data: "promo:redeem" }], ...backMain] });
        return;
      }
      const result = await db("rpc/redeem_promo_code", "POST", { p_code: code, p_telegram_id: userId });
      await clearSession(userId);
      const status = result?.status;
      await notifyOwnerPromoAttempt(message.from, code, status ?? "error", {
        durationMinutes: status === "ok" ? Number(result.duration_minutes) : 0,
        premiumUntil: status === "ok" ? String(result.premium_until ?? "") : undefined,
      });
      if (status === "ok") {
        const duration = Number(result.duration_minutes);
        const durationLabel = duration % 1440 === 0 ? (duration / 1440) + " дн." : duration + " мин.";
        await show(chatId, "🎉 ПРОМОКОД АКТИВИРОВАН!\n\n👑 " + (result.premium_type === "vip" ? "Premium VIP" : "Premium Classic") + " добавлен: " + durationLabel + "\n📅 Действует до: " + new Date(result.premium_until).toLocaleString("ru-RU"), { inline_keyboard: [[{ text: "👤 Мой профиль", callback_data: "menu:profile" }], ...backMain] });
      } else {
        const errorText = status === "not_found" ? "Такого промокода нет или он отключён."
          : status === "already_used" ? "Ты уже активировал этот промокод."
          : status === "exhausted" ? "Все активации этого промокода уже использованы."
          : "Не удалось активировать промокод. Попробуй позже.";
        await show(chatId, "❌ " + errorText, { inline_keyboard: [[{ text: "🎟 Попробовать ещё", callback_data: "promo:redeem" }], ...backMain] });
      }
      return;
    }
    else if (session.state === "await_support_reply") {
      if (userId !== BOT_OWNER_ID) {
        await clearSession(userId);
        await show(chatId, "⛔ Нет доступа.", mainKeyboardFor(userId));
        return;
      }
      const ticketId = Number(session.payload?.ticket_id ?? 0);
      if (!Number.isSafeInteger(ticketId) || ticketId <= 0 || !text) {
        await show(chatId, "Не удалось определить обращение или ответ пуст. Отправь ответ ещё раз.", mainKeyboardFor(userId));
        return;
      }
      const tickets = await db("support_tickets?select=id,telegram_id,status&id=eq." + ticketId + "&limit=1");
      const ticket = Array.isArray(tickets) ? tickets[0] : null;
      if (!ticket || ticket.status !== "open") {
        await clearSession(userId);
        await show(chatId, "Обращение уже закрыто или не найдено.", mainKeyboardFor(userId));
        return;
      }
      await show(Number(ticket.telegram_id),
        "💬 ОТВЕТ ПОДДЕРЖКИ\n━━━━━━━━━━━━━━\n\n" + text.slice(0, 3500) + "\n\nТвоё обращение рассмотрено. Если появится другой вопрос, можешь написать в поддержку снова.",
        { inline_keyboard: [[{ text: "💬 Поддержка", callback_data: "menu:support" }], ...backMain] }
      );
      await db("support_tickets?id=eq." + ticketId, "PATCH", {
        status: "answered", admin_reply: text.slice(0, 3500), answered_at: new Date().toISOString(),
      });
      await clearSession(userId);
      await show(chatId, "✅ Ответ отправлен. Обращение #" + ticketId + " отмечено как рассмотренное.", mainKeyboardFor(userId));
      return;
    }
    else if (session.state === "await_trap_username") {
      if (session.payload?.purpose === "support") {
        if (!text || text.length < 5) {
          await show(chatId, "Опиши проблему или вопрос подробнее (не менее 5 символов).", {
            inline_keyboard: [[{ text: "✖ Отмена", callback_data: "support:cancel" }], ...backMain],
          });
          return;
        }
        const pending = await db("support_tickets?select=id&telegram_id=eq." + userId + "&status=eq.open&limit=1");
        if (Array.isArray(pending) && pending.length) {
          await clearSession(userId);
          await show(chatId, "У тебя уже есть обращение, которое ожидает рассмотрения. Второе отправить можно будет после ответа администрации.", mainKeyboardFor(userId));
          return;
        }
        await db("support_tickets", "POST", {
          telegram_id: userId,
          username: message.from.username ?? null,
          first_name: [message.from.first_name, message.from.last_name].filter(Boolean).join(" ") || null,
          message: text.slice(0, 3500),
          status: "open",
        });
        const created = await db("support_tickets?select=id&telegram_id=eq." + userId + "&status=eq.open&order=created_at.desc&limit=1");
        const ticketId = Number(created?.[0]?.id ?? 0);
        await clearSession(userId);
        const usernameLabel = message.from.username ? "@" + message.from.username : "не указан";
        await show(BOT_OWNER_ID,
          "📩 НОВОЕ ОБРАЩЕНИЕ В ПОДДЕРЖКУ\n━━━━━━━━━━━━━━\n\n" +
          "👤 Имя: " + ([message.from.first_name, message.from.last_name].filter(Boolean).join(" ") || "не указано") + "\n" +
          "🔗 Username: " + usernameLabel + "\n" +
          "🆔 Telegram ID: " + userId + "\n" +
          "📝 Обращение #" + ticketId + "\n\n" + text.slice(0, 3500),
          { inline_keyboard: [[{ text: "↩️ Ответить", callback_data: "support:reply:" + ticketId }]] }
        );
        await show(chatId, "✅ Обращение отправлено владельцу бота. Оно ожидает рассмотрения администрацией.\n\nПока мы не ответим, новое обращение отправить нельзя.", mainKeyboardFor(userId));
        return;
      }
      if (session.payload?.purpose === "rarity") {
        const username = text.replace(/^https?:\/\/t\.me\//i, "").replace(/^@/, "").replace(/\/$/, "").toLowerCase();
        if (!/^[a-z][a-z0-9_]{4,31}$/.test(username)) {
          await show(chatId, "❌ Неверный формат. Введи ник длиной 5–32 символа: латинские буквы, цифры и _. Например @username.", {
            inline_keyboard: [[{ text: "Отмена", callback_data: "menu:search" }], ...backMain],
          });
          return;
        }
        await clearSession(userId);
        const rating = calculateUsernameRarity(username);
        await show(chatId,
          "💎 РЕЙТИНГ РЕДКОСТИ НИКА\n━━━━━━━━━━━━━━\n\n" +
          "🔎 @" + username + "\n" +
          "⭐ Оценка · " + rating.score + "/100\n" +
          "🏷 Категория · " + rating.category + "\n\n" +
          "📊 Почему такая оценка:\n" + rating.reasons.map((reason: string) => "• " + reason).join("\n") +
          "\n\nℹ️ " + rating.note,
          { inline_keyboard: [
            [{ text: "🔗 Открыть ник", url: "https://t.me/" + username }],
            [{ text: "💎 Оценить другой ник", callback_data: "rarity:check" }],
            [{ text: "⬅️ К поиску", callback_data: "menu:search" }],
            ...backMain,
          ] });
      } else {
        await createTrapFromInput(userId, chatId, text);
      }
    }
    else if (session.state === "await_premium_days") {
      const days = Number(text);
      await clearSession(userId);
      if (!Number.isInteger(days) || days < 1 || days > 365) {
        await show(chatId, "Введи целое число от 1 до 365.", {
          inline_keyboard: [[{ text: "⬅️ К тарифам", callback_data: "menu:premium" }], ...backMain],
        });
        return;
      }
      const tier = session.payload?.premium_type === "vip" ? "vip" : "classic";
      await createGramPayment(userId, days, chatId, undefined, tier);
    }
    else if (session.state === "await_word") await runSearch(userId, chatId, "word", { query: text });
    else if (session.state === "await_mask") await runSearch(userId, chatId, "mask", { query: text });
  } catch (error) {
    const retryCallback = session.state.startsWith("await_admin_discount_") ? "admin:discount"
      : session.state === "await_admin_personal_offer_user_id" ? "admin:personal_offer"
      : session.state === "await_word" ? "mode:word"
      : session.state === "await_mask" ? "mode:mask"
      : session.state === "await_trap_username" ? "trap:add"
      : session.state === "await_promo_redeem_code" ? "promo:redeem"
      : session.state === "await_admin_lookup_username" ? "admin:lookup_username"
      : session.state === "await_admin_revoke_premium_id" ? "admin:revoke_premium"
      : session.state.startsWith("await_admin_promo_") ? "admin:promo:create"
      : session.state.startsWith("await_admin_") ? "admin:premium"
      : "menu:premium";
    await show(chatId, (error as Error).message + "\n\nПопробуй ещё раз или вернись в меню.", {
      inline_keyboard: [[{ text: "Повторить ввод", callback_data: retryCallback }], ...backMain],
    });
  }
}

async function handleCallback(callback: any) {
  const data = String(callback.data ?? "");
  const chatId = callback.message?.chat?.id;
  const messageId = callback.message?.message_id;
  const userId = callback.from.id;
  if (!chatId || !messageId) return;
  // Acknowledge the tap immediately so Telegram stops showing the loading spinner.
  await telegram("answerCallbackQuery", { callback_query_id: callback.id }).catch((error) => {
    console.warn("Could not acknowledge Telegram callback; continuing action:", String((error as Error)?.message ?? error).slice(0, 180));
  });
  // Keep profile sync and award notifications off the critical path for button response.
  EdgeRuntime.waitUntil(syncTelegramUsername(callback.from).catch((error) => {
    console.warn("Username sync failed:", String((error as Error)?.message ?? error).slice(0, 180));
  }));
  EdgeRuntime.waitUntil(notifyPendingWeeklyAward(userId, chatId).catch((error) => {
    console.warn("Pending award notification failed:", String((error as Error)?.message ?? error).slice(0, 180));
  }));

  if (data === "mtproto:connect") {
    if (callback.message?.chat?.type !== "private") return;
    const session = await getSession(userId);
    if (session?.state !== "await_mtlogin_connect") return;
    try {
      assertMtprotoConfig();
      await saveUserMtprotoState(userId, "qr_pending", null);
      await clearSession(userId);
      await editScreen(chatId, messageId, "🔐 Готовлю QR для подключения. Отсканируй его в Telegram → Настройки → Устройства → Подключить устройство.", { inline_keyboard: [[{ text: "Отмена", callback_data: "mtproto:cancel" }]] });
      EdgeRuntime.waitUntil(runMtprotoQrLogin(chatId, userId));
    } catch (_error) {
      await editScreen(chatId, messageId, "⚠️ Не настроены секреты MTProto или ключ шифрования. Проверь TELEGRAM_API_ID, TELEGRAM_API_HASH и TELEGRAM_SESSION_ENCRYPTION_KEY в Supabase Secrets.", mainKeyboardFor(userId));
    }
    return;
  }
  if (data === "mtproto:cancel") {
    if (callback.message?.chat?.type !== "private") return;
    await saveUserMtprotoState(userId, "disconnected", null);
    await clearSession(userId);
    await editScreen(chatId, messageId, "Подключение отменено. Если аккаунт уже авторизован в Telegram, отзови его в Настройки → Устройства.", { inline_keyboard: [[{ text: "В меню", callback_data: "menu:home" }], ...backMain] });
    return;
  }
  if (data === "promo:menu") { await showPromoMenu(userId, chatId, messageId); return; }
  if (data === "promo:redeem") {
    await setSession(userId, "await_promo_redeem_code");
    await editScreen(chatId, messageId, "🎟 ВВОД ПРОМОКОДА\n\nОтправь название промокода одним сообщением.", { inline_keyboard: [[{ text: "Отмена", callback_data: "promo:menu" }], ...backMain] });
    return;
  }
  if (data === "admin:analytics") {
    if (userId !== BOT_OWNER_ID) return;
    await showAdminSalesAnalytics(userId, chatId);
    return;
  }
  if (data === "admin:personal_offer") {
    if (userId !== BOT_OWNER_ID) return;
    await setSession(userId, "await_admin_personal_offer_user_id");
    await editScreen(chatId, messageId, "🎁 ПЕРСОНАЛЬНАЯ СКИДКА −10%\n━━━━━━━━━━━━━━\n\nОтправь Telegram ID пользователя. Я отправлю ему предложение, которое действует 48 часов и применяется к одной следующей покупке Premium.", {
      inline_keyboard: [[{ text: "Отмена", callback_data: "admin:cancel" }], ...backMain],
    });
    return;
  }
  if (data === "personal_offer:open") {
    await showPremium(userId, chatId, messageId);
    return;
  }
  if (data.startsWith("admin:users:")) {
    if (userId !== BOT_OWNER_ID) {
      await telegram("answerCallbackQuery", { callback_query_id: callback.id, text: "Нет доступа", show_alert: true }).catch(() => null);
      return;
    }
    const requestedPage = Number(data.slice("admin:users:".length));
    const page = Number.isSafeInteger(requestedPage) && requestedPage >= 0 ? requestedPage : 0;
    await showAdminUsers(userId, chatId, page);
    return;
  }
  if (data === "admin:broadcast") {
    if (userId !== BOT_OWNER_ID) {
      await telegram("answerCallbackQuery", { callback_query_id: callback.id, text: "Нет доступа", show_alert: true }).catch(() => null);
      return;
    }
    await setSession(userId, "await_admin_broadcast_message");
    await editScreen(chatId, messageId,
      "📢 ГЛОБАЛЬНОЕ СООБЩЕНИЕ\n━━━━━━━━━━━━━━\n\nОтправь одним сообщением текст, фото, видео или другой материал — я скопирую его всем пользователям бота.\n\nДля отмены нажми кнопку ниже.",
      { inline_keyboard: [[{ text: "✖ Отменить рассылку", callback_data: "admin:broadcast:cancel" }], ...backMain] });
    return;
  }
  if (data === "admin:broadcast:delete_last") {
    if (userId !== BOT_OWNER_ID) return;
    await deleteLastBroadcast(chatId);
    return;
  }
  if (data === "admin:broadcast:cancel") {
    if (userId !== BOT_OWNER_ID) return;
    await clearSession(userId);
    await editScreen(chatId, messageId, "Рассылка отменена. Ничего не отправлено.", { inline_keyboard: [[{ text: "⬅️ В профиль", callback_data: "menu:profile" }], ...backMain] });
    return;
  }
  if (data === "admin:discount") {
    if (userId !== BOT_OWNER_ID) return;
    await show(chatId, "🏷 СКИДКА НА PREMIUM\n\nВыбери тариф, на который установить скидку:", { inline_keyboard: [
      [{ text: "🟦 Premium Classic", callback_data: "admin:discount:tier:classic" }],
      [{ text: "💎 Premium VIP", callback_data: "admin:discount:tier:vip" }],
      [{ text: "Отмена", callback_data: "admin:cancel" }], ...backMain,
    ]});
    return;
  }
  if (data.startsWith("admin:discount:tier:")) {
    if (userId !== BOT_OWNER_ID) return;
    const tier = data.endsWith(":vip") ? "vip" : "classic";
    await setSession(userId, "await_admin_discount_unit", { premium_type: tier });
    await show(chatId, "⏳ На какой срок включить скидку для " + (tier === "vip" ? "Premium VIP" : "Premium Classic") + "?", { inline_keyboard: [
      [{ text: "📅 В днях", callback_data: "admin:discount:unit:days" }, { text: "⏱ В минутах", callback_data: "admin:discount:unit:minutes" }],
      [{ text: "Отмена", callback_data: "admin:discount:cancel" }], ...backMain,
    ]});
    return;
  }
  if (data.startsWith("admin:discount:unit:")) {
    if (userId !== BOT_OWNER_ID) return;
    const session = await getSession(userId);
    if (session?.state !== "await_admin_discount_unit") return;
    const unit = data.endsWith(":days") ? "days" : "minutes";
    await setSession(userId, "await_admin_discount_duration", { ...session.payload, unit });
    await show(chatId, unit === "days" ? "📅 Сколько дней действует скидка? (1–365)" : "⏱ Сколько минут действует скидка? (1–525600)", { inline_keyboard: [[{ text: "Отмена", callback_data: "admin:discount:cancel" }], ...backMain] });
    return;
  }
  if (data === "admin:discount:cancel") {
    if (userId !== BOT_OWNER_ID) return;
    await clearSession(userId);
    await show(chatId, "Настройка скидки отменена.", { inline_keyboard: [[{ text: "🏷 Скидка на Premium", callback_data: "admin:discount" }], ...backMain] });
    return;
  }
  if (data === "admin:promo:create") {
    if (userId !== BOT_OWNER_ID) return;
    await setSession(userId, "await_admin_promo_uses");
    await editScreen(chatId, messageId, "🎟 СОЗДАНИЕ ПРОМОКОДА\n\nСколько раз его можно будет активировать? Введи число от 1 до 100000.", { inline_keyboard: [[{ text: "Отмена", callback_data: "admin:promo:cancel" }], ...backMain] });
    return;
  }
  if (data.startsWith("admin:promo:tier:")) {
    if (userId !== BOT_OWNER_ID) return;
    const session = await getSession(userId);
    if (session?.state !== "await_admin_promo_code") return;
    const tier = data.endsWith(":vip") ? "vip" : "classic";
    await setSession(userId, "await_admin_promo_code", { ...session.payload, premium_type: tier });
    await editScreen(chatId, messageId, "🏷 Выбран " + (tier === "vip" ? "Premium VIP" : "Premium Classic") + ". Теперь придумай промокод (3–32 символа: латинские буквы, цифры, _ или -).", { inline_keyboard: [[{ text: "Отмена", callback_data: "admin:promo:cancel" }], ...backMain] });
    return;
  }
  if (data.startsWith("admin:promo:unit:")) {
    if (userId !== BOT_OWNER_ID) return;
    const session = await getSession(userId);
    if (session?.state !== "await_admin_promo_unit") return;
    const unit = data.endsWith(":days") ? "days" : "minutes";
    await setSession(userId, "await_admin_promo_duration", { max_uses: Number(session.payload?.max_uses), unit });
    await editScreen(chatId, messageId, unit === "days" ? "📅 На сколько дней Premium будет выдаваться? Введи число от 1 до 365." : "⏱ На сколько минут Premium будет выдаваться? Введи число от 1 до 525600.", { inline_keyboard: [[{ text: "Отмена", callback_data: "admin:promo:cancel" }], ...backMain] });
    return;
  }
  if (data === "admin:promo:cancel") {
    if (userId !== BOT_OWNER_ID) return;
    await clearSession(userId);
    await editScreen(chatId, messageId, "Создание промокода отменено.", { inline_keyboard: [[{ text: "🎟 Промокоды", callback_data: "promo:menu" }], ...backMain] });
    return;
  }
  if (data === "admin:lookup_username") {
    if (!isBotAdmin(userId)) {
      await telegram("answerCallbackQuery", { callback_query_id: callback.id, text: "Нет доступа", show_alert: true }).catch(() => null);
      return;
    }
    await setSession(userId, "await_admin_lookup_username");
    await editScreen(chatId, messageId, "🔎 УЗНАТЬ ID ПОЛЬЗОВАТЕЛЯ\n━━━━━━━━━━━━━━\n\nОтправь username пользователя Telegram с @ или без.\n\nПользователь должен хотя бы один раз запустить UsernameHunt, чтобы его профиль был известен боту.", {
      inline_keyboard: [[{ text: "Отмена", callback_data: "admin:cancel" }], ...backMain]
    });
    return;
  }
  if (data === "admin:revoke_premium") {
    if (!isBotAdmin(userId)) {
      await telegram("answerCallbackQuery", { callback_query_id: callback.id, text: "Нет доступа", show_alert: true }).catch(() => null);
      return;
    }
    await setSession(userId, "await_admin_revoke_premium_id");
    await editScreen(chatId, messageId, "🧹 ЗАБРАТЬ PREMIUM\n━━━━━━━━━━━━━━\n\nОтправь Telegram ID пользователя. Его Premium будет полностью обнулён.", {
      inline_keyboard: [[{ text: "Отмена", callback_data: "admin:cancel" }], ...backMain]
    });
    return;
  }
  if (data.startsWith("leaderboard:admin:")) {
    const targetId = Number(data.slice("leaderboard:admin:".length));
    if (!Number.isSafeInteger(targetId) || !isBotAdmin(targetId)) {
      await telegram("answerCallbackQuery", { callback_query_id: callback.id, text: "Администратор не найден", show_alert: true }).catch(() => null);
      return;
    }
    await show(chatId, "☑️ Это администратор бота.\n\nАдминистраторы отображаются в рейтинге, но не получают Premium за призовые места.", mainKeyboardFor(userId));
    return;
  }
  if (data === "admin:premium") {
    if (userId !== BOT_OWNER_ID) {
      await telegram("answerCallbackQuery", { callback_query_id: callback.id, text: "Нет доступа", show_alert: true });
      return;
    }
    await setSession(userId, "await_admin_premium_user_id");
    await editScreen(chatId, messageId, "🛠 Выдача Premium по ID\n━━━━━━━━━━━━━━\n\nОтправь Telegram ID профиля, которому нужно выдать Premium.", {
      inline_keyboard: [[{ text: "Отмена", callback_data: "admin:cancel" }], ...backMain],
    });
    return;
  }
  if (data.startsWith("admin:granttier:")) {
    if (userId !== BOT_OWNER_ID) return;
    const session = await getSession(userId);
    if (session?.state !== "await_admin_premium_user_id") return;
    const tier = data.endsWith(":vip") ? "vip" : "classic";
    const targetId = Number(session.payload?.target_telegram_id);
    await setSession(userId, "await_admin_premium_minutes", { target_telegram_id: targetId, premium_type: tier });
    await editScreen(chatId, messageId, "⏱ Выбран " + (tier === "vip" ? "Premium VIP" : "Premium Classic") + ". На сколько минут выдать его профилю " + targetId + "?\nВведи целое число от 1 до 525600.", {
      inline_keyboard: [[{ text: "Отмена", callback_data: "admin:cancel" }], ...backMain],
    });
    return;
  }
  if (data === "admin:cancel") {
    if (userId !== BOT_OWNER_ID) return;
    await clearSession(userId);
    await editScreen(chatId, messageId, "Действие отменено.", { inline_keyboard: [[{ text: "В меню", callback_data: "menu:home" }], ...backMain] });
    return;
  }

  if (data === "rarity:check") {
    await setSession(userId, "await_trap_username", { purpose: "rarity" });
    await editScreen(chatId, messageId,
      "💎 ОЦЕНКА РЕДКОСТИ НИКА\n━━━━━━━━━━━━━━\n\nОтправь Telegram-ник с @ или без него. Например: @username\n\nЯ оценю длину, читаемость и структуру символов. Проверка не показывает рыночную цену и не проверяет доступность.",
      { inline_keyboard: [[{ text: "Отмена", callback_data: "menu:search" }], ...backMain] });
    return;
  }
  if (data === "trap:add") {
    await setSession(userId, "await_trap_username");
    await editScreen(chatId, messageId, "📝 Какой ник ловим?\n━━━━━━━━━━━━━━\n\n✍️ Отправь юзернейм с @ или без — только английские буквы, цифры и _.", {
      inline_keyboard: [[{ text: "Отмена", callback_data: "mode:trap" }], ...backMain],
    });
    return;
  }
  if (data === "trap:list") { await showMyTraps(userId, chatId); return; }
  if (data.startsWith("trap:delete:")) {
    const trapId = data.slice("trap:delete:".length);
    await db("username_traps?id=eq." + encodeURIComponent(trapId) + "&telegram_id=eq." + userId, "PATCH", { status: "cancelled" });
    await showMyTraps(userId, chatId);
    return;
  }
  if (data === "menu:leaderboard") { await showWeeklyLeaderboard(userId, chatId); return; }
  if (data === "menu:support") {
    const pending = await db("support_tickets?select=id,created_at&telegram_id=eq." + userId + "&status=eq.open&limit=1");
    if (Array.isArray(pending) && pending.length) {
      await editScreen(chatId, messageId,
        "💬 ПОДДЕРЖКА\n━━━━━━━━━━━━━━\n\nУ тебя уже есть обращение, которое ожидает рассмотрения администрацией.\n\nПока мы не ответим на него, новое обращение отправить нельзя. Спасибо за понимание!",
        { inline_keyboard: [[{ text: "⬅️ В главное меню", callback_data: "menu:home" }]] }
      );
      return;
    }
    await setSession(userId, "await_trap_username", { purpose: "support" });
    await editScreen(chatId, messageId,
      "💬 ПОДДЕРЖКА\n━━━━━━━━━━━━━━\n\nОпиши свою проблему или вопрос полностью одним сообщением.\n\nОбращение напрямую поступит владельцу бота. Пожалуйста, дождись рассмотрения администрацией. Пока предыдущее обращение не рассмотрено, отправить второе нельзя.",
      { inline_keyboard: [[{ text: "✖ Отмена", callback_data: "support:cancel" }], ...backMain] }
    );
    return;
  }
  if (data === "support:cancel") {
    const current = await getSession(userId);
    if (current?.state === "await_trap_username" && current?.payload?.purpose === "support") await clearSession(userId);
    await editScreen(chatId, messageId, "Отправка обращения отменена.", { inline_keyboard: [[{ text: "💬 Поддержка", callback_data: "menu:support" }], ...backMain] });
    return;
  }
  if (data.startsWith("support:reply:")) {
    if (!isBotAdmin(userId)) return;
    const ticketId = Number(data.slice("support:reply:".length));
    if (!Number.isSafeInteger(ticketId) || ticketId <= 0) return;
    const tickets = await db("support_tickets?select=id,telegram_id,status&id=eq." + ticketId + "&limit=1");
    const ticket = Array.isArray(tickets) ? tickets[0] : null;
    if (!ticket || ticket.status !== "open") {
      await show(chatId, "Это обращение уже закрыто или не найдено.", mainKeyboardFor(userId));
      return;
    }
    await setSession(userId, "await_support_reply", { ticket_id: ticketId });
    await editScreen(chatId, messageId,
      "✍️ ОТВЕТ НА ОБРАЩЕНИЕ #" + ticketId + "\n\nОтправь ответ пользователю одним сообщением. После успешной отправки обращение будет отмечено как рассмотренное.",
      { inline_keyboard: [[{ text: "✖ Отмена", callback_data: "support:reply_cancel" }], ...backMain] }
    );
    return;
  }
  if (data === "support:reply_cancel") {
    if (isBotAdmin(userId)) await clearSession(userId);
    await editScreen(chatId, messageId, "Ответ отменён. Обращение остаётся открытым.", mainKeyboardFor(userId));
    return;
  }
  if (data.startsWith("premium:tier:")) {
    const tier = data.endsWith(":vip") ? "vip" : "classic";
    await editScreen(chatId, messageId, "👑 " + (tier === "vip" ? "Premium VIP" : "Premium Classic") + "\n\nВыбери способ оплаты:", { inline_keyboard: [
      [{ text: "⭐ Звёзды", callback_data: "premium:stars:" + tier }, { text: "💵 Криптовалюта", callback_data: "premium:crypto:" + tier }],
      [{ text: "⬅️ Назад", callback_data: "menu:premium" }], ...backMain,
    ]}); return;
  }
  if (data.startsWith("premium:stars:")) { await showStars(userId, chatId, messageId, data.endsWith(":vip") ? "vip" : "classic"); return; }
  if (data.startsWith("premium:crypto:")) { await showCrypto(userId, chatId, messageId, data.endsWith(":vip") ? "vip" : "classic"); return; }
  if (data === "premium:gift") { await showGift(userId, chatId, messageId); return; }
  if (data === "gift:stars") { await showGiftStars(chatId, messageId); return; }
  if (data === "gift:list") { await showMyGifts(chatId, messageId); return; }
  if (data.startsWith("stars:plan:")) {
    const parts = data.split(":");
    const tier = parts[2] === "vip" ? "vip" : "classic";
    const days = Number(parts[3] ?? parts[2]);
    if ([1,2,4].includes(days)) await createStarsInvoice(userId, chatId, days, tier);
    return;
  }
  if (data.startsWith("crypto:plan:")) {
    const parts = data.split(":");
    const tier = parts[2] === "vip" ? "vip" : "classic";
    const days = Number(parts[3] ?? parts[2]);
    if ([1,3,7,30].includes(days)) await createGramPayment(userId, days, chatId, messageId, tier);
    return;
  }
  if (data.startsWith("gram:check:")) {
    try {
      await checkGramPayment(userId, data.slice("gram:check:".length), chatId);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Не удалось проверить платёж.";
      await editScreen(chatId, messageId, "⚠️ ПРОВЕРКА ОПЛАТЫ\n━━━━━━━━━━━━━━\n\n" + message, {
        inline_keyboard: [[{ text: "🔄 Повторить проверку", callback_data: data }], [{ text: "⬅️ К тарифам", callback_data: "menu:premium" }], ...backMain],
      });
    }
    return;
  }
  if (data.startsWith("crypto:custom:")) {
    const tier = data.endsWith(":vip") ? "vip" : "classic";
    await setSession(userId, "await_premium_days", { kind: "crypto_custom_days", premium_type: tier });
    await editScreen(chatId, messageId, "✍️ Введи количество дней " + (tier === "vip" ? "Premium VIP" : "Premium Classic") + " числом (от 1 до 365).\n\nVIP — $0.714 за день до округления; Classic — $0.42.", {
      inline_keyboard: [[{ text: "⬅️ Назад", callback_data: "premium:crypto:" + tier }], ...backMain],
    });
    return;
  }
  if (data.startsWith("gift:plan:")) {
    const days = Number(data.split(":")[2]);
    if ([3,7,30].includes(days)) await showPaymentPending(chatId, messageId, "🎁 Подарок выбран", days + " дн. Премиума · $" + (0.42 * days).toFixed(2), "premium:gift");
    return;
  }
  if (data.startsWith("gift:stars:")) {
    const stars = Number(data.split(":")[2]);
    if ([30,60,120].includes(stars)) await showPaymentPending(chatId, messageId, "🎁 Подарок звёздами выбран", stars + " ⭐ · " + (stars/30) + " дн. Премиума", "gift:stars");
    return;
  }
  if (data.startsWith("fav:add:")) {
    const username = data.slice("fav:add:".length);
    await db("favorites?on_conflict=telegram_id,username", "POST", { telegram_id: userId, username, source: "search" });
    await show(chatId, "⭐ @" + username + " добавлен в избранное.", { inline_keyboard: [[{ text: "Открыть избранное", callback_data: "profile:favorites" }], ...backMain] });
    return;
  }
  if (data.startsWith("fav:remove:")) {
    const username = data.slice("fav:remove:".length);
    await db("favorites?telegram_id=eq." + userId + "&username=eq." + encodeURIComponent(username), "DELETE");
    await showFavorites(userId, chatId);
    return;
  }
  let view: { text: string; reply_markup: unknown } | null = null;
  switch (data) {
    case "menu:home":
      view = screen("🔍 UsernameHunt — главное меню\n━━━━━━━━━━━━━━\n\nВыберите раздел 👇", mainKeyboardFor(userId)); break;
    case "menu:search":
      view = screen("🔍 Поиск юзернеймов\n━━━━━━━━━━━━━━\n\n🚀 Твой юзернейм уже ждёт.\n🎯 Выбери, как его искать.\n\n👇 Режимы поиска", searchKeyboard); break;
    case "mode:five":
      view = screen("📝 Ник из 5 символов\n━━━━━━━━━━━━━━\n\n🔢 С цифрами — например ab1cd\n🔤 Без цифр — только буквы\n\n👇 Выбери формат", { inline_keyboard: [
        [{ text: "🔢 С цифрами", callback_data: "format:five:digits" }, { text: "🔤 Только буквы", callback_data: "format:five:letters" }],
        [{ text: "Назад", callback_data: "menu:search" }], ...backMain,
      ]}); break;
    case "mode:six":
      view = screen("📝 Ник из 6 символов\n━━━━━━━━━━━━━━\n\n🔢 С цифрами — например ab12cd\n🔤 Без цифр — только буквы\n\n👇 Выбери формат", { inline_keyboard: [
        [{ text: "🔢 С цифрами", callback_data: "format:six:digits" }, { text: "🔤 Только буквы", callback_data: "format:six:letters" }],
        [{ text: "Назад", callback_data: "menu:search" }], ...backMain,
      ]}); break;
    case "format:five:digits":
    case "format:five:letters":
      await telegram("editMessageText", { chat_id: chatId, message_id: messageId, text: "⏳ Подбираю варианты..." });
      return await runSearch(userId, chatId, "length_5", { digits: data.endsWith("digits") });
    case "format:six:digits":
    case "format:six:letters":
      await telegram("editMessageText", { chat_id: chatId, message_id: messageId, text: "⏳ Подбираю варианты..." });
      return await runSearch(userId, chatId, "length_6", { digits: data.endsWith("digits") });
    case "mode:word":
      await setSession(userId, "await_word");
      view = screen("✍️ Поиск по слову\n━━━━━━━━━━━━━━\n\n🔤 Напиши слово или основу ника латиницей.\n✨ Подберу варианты с окончаниями.\n\n👇 Отправь слово одним сообщением.", { inline_keyboard: [[{ text: "Отмена", callback_data: "menu:search" }], ...backMain]}); break;
    case "mode:mask":
      await setSession(userId, "await_mask");
      view = screen("🎭 Поиск по маске\n━━━━━━━━━━━━━━\n\n🔎 Символ ? заменяет любую букву или цифру.\n📝 Длина маски — от 5 до 32 символов.\n\nПример: ab??_ или ?cool7\n\n👇 Отправь маску одним сообщением.", { inline_keyboard: [[{ text: "Отмена", callback_data: "menu:search" }], ...backMain]}); break;
    case "mode:trap":
      await showTrapMenu(chatId, messageId); return;
    case "search:again:length_5:1":
    case "search:again:length_5:0":
      return await runSearch(userId, chatId, "length_5", { digits: data.endsWith(":1") });
    case "search:again:length_6:1":
    case "search:again:length_6:0":
      return await runSearch(userId, chatId, "length_6", { digits: data.endsWith(":1") });
    case "search:again:trap:0":
      return await runSearch(userId, chatId, "trap");
    case "search:again:word:0":
      await setSession(userId, "await_word");
      return await show(chatId, "Отправь новое слово латиницей:", { inline_keyboard: [[{ text: "Отмена", callback_data: "menu:search" }], ...backMain] });
    case "search:again:mask:0":
      await setSession(userId, "await_mask");
      return await show(chatId, "Отправь новую маску (например ab??_):", { inline_keyboard: [[{ text: "Отмена", callback_data: "menu:search" }], ...backMain] });
    case "menu:premium":
      await showPremium(userId, chatId, messageId); return;
    case "menu:profile":
      await profileScreen(userId, chatId); return;
    case "profile:history":
      await showHistory(userId, chatId); return;
    case "profile:favorites":
      await showFavorites(userId, chatId); return;
    case "menu:settings":
      await showSearchSettings(userId, chatId, messageId); return;
    case "settings:mode:readable":
      await setSearchMode(userId, "readable");
      await showSearchSettings(userId, chatId, messageId); return;
    case "settings:mode:random":
      await setSearchMode(userId, "random");
      await showSearchSettings(userId, chatId, messageId); return;
    default:
      view = screen("Неизвестная команда. Вернись в меню.", mainKeyboardFor(userId));
  }
  if (view) await telegram("editMessageText", { chat_id: chatId, message_id: messageId, text: view.text, reply_markup: view.reply_markup });
}


async function runSearch(userId: number, chatId: number, mode: string, options: { digits?: boolean; query?: string } = {}) {
  await clearSession(userId);
  try {
    await db("username_search_jobs", "POST", {
      telegram_id: userId,
      chat_id: chatId,
      mode,
      options,
      status: "queued",
      next_attempt_at: new Date().toISOString(),
    });
    const inserted = await db("username_search_jobs?select=id&telegram_id=eq." + userId + "&order=created_at.desc,id.desc&limit=1");
    const job = Array.isArray(inserted) ? inserted[0] : null;
    const queued = await db("username_search_jobs?select=id&status=in.(queued,running)&order=created_at.asc,id.asc");
    const position = Array.isArray(queued) && job
      ? Math.max(1, queued.findIndex((item: any) => Number(item.id) === Number(job.id)) + 1)
      : 1;
    const queueMessage = await show(chatId,
      "📥 ПОИСК ДОБАВЛЕН В ОЧЕРЕДЬ\n━━━━━━━━━━━━━━\n\n" +
      "⏳ Перед тобой запросов: " + (position - 1) + "\n" +
      "🔢 Твоя позиция: " + position + "\n\n" +
      "🔄 Позиция обновляется автоматически примерно раз в 30 секунд. Поиски выполняются по одному.",
      { inline_keyboard: [[{ text: "🔎 В меню поиска", callback_data: "menu:search" }], ...backMain] }
    );
    if (job?.id && queueMessage?.message_id) {
      await db("username_search_jobs?id=eq." + encodeURIComponent(String(job.id)), "PATCH", {
        options: { ...options, progress_message_id: Number(queueMessage.message_id) },
      });
    }
  } catch (error) {
    const message = String((error as Error)?.message ?? error);
    if (message.includes("username_search_jobs_one_active_per_user") || message.includes("duplicate key")) {
      await show(chatId, "⏳ У тебя уже есть поиск в очереди. Сначала дождись его завершения — второй запрос пока не добавлял.", { inline_keyboard: [...backMain] });
      return;
    }
    console.error("Could not enqueue username search:", message.slice(0, 220));
    await show(chatId, "⚠️ Не получилось добавить поиск в очередь. Попробуй ещё раз чуть позже.", { inline_keyboard: [...backMain] });
  }
}

async function refreshQueuePositions(): Promise<void> {
  const rows = await db("rpc/get_username_search_queue_positions", "POST", {}).catch(() => []);
  for (const row of Array.isArray(rows) ? rows : []) {
    const messageId = Number(row.progress_message_id ?? 0);
    if (!messageId) continue;
    const position = Number(row.position_no ?? 0);
    const total = Number(row.total ?? 0);
    const text = position === 1
      ? "🔎 ТВОЯ ОЧЕРЕДЬ СЛЕДУЮЩАЯ\n━━━━━━━━━━━━━━\n\n⏳ Запрос ожидает запуска проверки Telegram.\n\n📊 Всего активных запросов: " + total + "\n🔄 Обновление автоматически примерно раз в 30 секунд."
      : "📥 ПОИСК В ОЧЕРЕДИ\n━━━━━━━━━━━━━━\n\n⏳ Перед тобой запросов: " + (position - 1) + "\n🔢 Твоя позиция: " + position + "\n📊 Всего активных запросов: " + total + "\n\n🔄 Позиция обновляется автоматически примерно раз в 30 секунд.";
    await telegram("editMessageText", {
      chat_id: Number(row.chat_id), message_id: messageId, text,
      reply_markup: { inline_keyboard: [[{ text: "🔎 В меню поиска", callback_data: "menu:search" }], ...backMain] },
    }).catch(() => null);
  }
}

async function processNextQueuedUsernameSearch(): Promise<boolean> {
  const claimed = await db("rpc/claim_next_username_search_job", "POST", {});
  const job = claimed && typeof claimed === "object" && !Array.isArray(claimed)
    ? claimed
    : Array.isArray(claimed) ? claimed[0] : null;
  if (!job || !job.id) return false;

  const releaseWorker = async () => {
    await db("rpc/release_username_search_worker", "POST", {}).catch((e) => console.error("Queue worker unlock failed:", String(e)));
  };
  try {
    const cooldownSeconds = await getMtprotoFloodCooldown();
    if (cooldownSeconds > 0) {
      let lastError = String(job.last_error ?? "");
      if (!lastError.startsWith("PUBLIC_FALLBACK_DONE")) {
        // Do not call the former third-party provider: it consistently returned HTTP 402.
        // Keep the original generated search intact for official Telegram verification.
        lastError = "PUBLIC_FALLBACK_DONE: unreliable_provider_disabled";
        await show(Number(job.chat_id),
          "❄️ Telegram попросил немного подождать с проверками.\n\n💾 Твой поиск сохранён — ничего заново запускать не нужно.\n🔄 Как только ограничение снимется, я автоматически продолжу проверку с того же места.\n\nСпасибо за терпение! 🎁",
          { inline_keyboard: [...backMain] }
        ).catch(() => null);
      }
      await db("username_search_jobs?id=eq." + encodeURIComponent(String(job.id)), "PATCH", {
        status: "queued",
        started_at: null,
        next_attempt_at: new Date(Date.now() + cooldownSeconds * 1000).toISOString(),
        last_error: lastError,
      });
      return false;
    }

    const lock = await db("rpc/acquire_mtproto_check_lock", "POST", {});
    if (lock !== true && !(Array.isArray(lock) && lock.length > 0)) {
      await db("username_search_jobs?id=eq." + encodeURIComponent(String(job.id)), "PATCH", {
        status: "queued",
        started_at: null,
        next_attempt_at: new Date(Date.now() + 15000).toISOString(),
        last_error: "MTProto account is busy",
      });
      return false;
    }

    try {
      const options = job.options && typeof job.options === "object" ? job.options : {};
      await executeQueuedSearch(Number(job.telegram_id), Number(job.chat_id), String(job.mode), options, Number(job.id), job.quota_data ?? null);
      await db("username_search_jobs?id=eq." + encodeURIComponent(String(job.id)), "PATCH", {
        status: "completed",
        finished_at: new Date().toISOString(),
        last_error: null,
      });
    } catch (error) {
      const message = String((error as Error)?.message ?? error).slice(0, 500);
      const continueSearch = message.match(/^QUEUE_SEARCH_CONTINUE:(\d+)$/);
      if (continueSearch) {
        await db("username_search_jobs?id=eq." + encodeURIComponent(String(job.id)), "PATCH", {
          status: "queued",
          started_at: null,
          next_attempt_at: new Date(Date.now() + 10000).toISOString(),
          last_error: "SEARCH_PROGRESS_" + continueSearch[1],
        });
        console.info("Queued username search continues with next candidate batch", { jobId: job.id, offset: Number(continueSearch[1]) });
        return true;
      }
      const floodWait = message.match(/QUEUE_FLOOD_WAIT_(\d+)/i);
      const waitSeconds = floodWait ? Number(floodWait[1]) : 0;
      if (waitSeconds > 0) {
        await db("username_search_jobs?id=eq." + encodeURIComponent(String(job.id)), "PATCH", {
          status: "queued",
          started_at: null,
          next_attempt_at: new Date(Date.now() + waitSeconds * 1000).toISOString(),
          last_error: "Telegram FLOOD_WAIT_" + waitSeconds,
        });
        await show(Number(job.chat_id),
          "⏳ Telegram временно поставил проверки на паузу примерно на " + Math.ceil(waitSeconds / 60) +
          " мин. Твой запрос сохранён на прежнем месте в очереди. Ничего нажимать не нужно — когда пауза закончится, бот автоматически продолжит именно твой поиск.",
          { inline_keyboard: [...backMain] }
        ).catch(() => null);
        console.warn("Queued search paused by Telegram FloodWait", { jobId: job.id, waitSeconds });
        return false;
      }
      const transient = message.match(/^QUEUE_TRANSIENT_RETRY:(.*)$/s);
      if (transient) {
        const previousAttempt = Number(String(job.last_error ?? "").match(/TRANSIENT_RETRY_(\d+)/)?.[1] ?? 0);
        const attempt = previousAttempt + 1;
        if (attempt <= 5) {
          const delaySeconds = Math.min(15 * 60, 30 * (2 ** (attempt - 1)));
          await db("username_search_jobs?id=eq." + encodeURIComponent(String(job.id)), "PATCH", {
            status: "queued",
            started_at: null,
            next_attempt_at: new Date(Date.now() + delaySeconds * 1000).toISOString(),
            last_error: "TRANSIENT_RETRY_" + attempt + ": " + transient[1].slice(0, 350),
          });
          await show(Number(job.chat_id), "⚠️ Временная ошибка соединения. Поиск сохранён в очереди; повторю автоматически через " + delaySeconds + " сек. Попытка " + attempt + " из 5.", { inline_keyboard: [...backMain] }).catch(() => null);
          console.warn("Queued search deferred after transient error", { jobId: job.id, attempt, delaySeconds });
          return false;
        }
      }
      await db("username_search_jobs?id=eq." + encodeURIComponent(String(job.id)), "PATCH", {
        status: "failed",
        finished_at: new Date().toISOString(),
        last_error: message,
      }).catch(() => null);
      await show(Number(job.chat_id), "⚠️ Не удалось выполнить поиск из очереди. Попробуй отправить запрос ещё раз позже.", { inline_keyboard: [...backMain] }).catch(() => null);
      console.error("Queued username search failed:", message);
    } finally {
      await db("rpc/release_mtproto_check_lock", "POST", {}).catch((e) => console.error("MTProto lock release failed:", String(e)));
    }
    return true;
  } finally {
    await releaseWorker();
  }
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("ok");
  if (!BOT_TOKEN || !WEBHOOK_SECRET || !SUPABASE_URL || !SERVICE_KEY) return new Response("Function secrets are not configured", { status: 500 });
  const requestUrl = new URL(req.url);
  if (requestUrl.searchParams.get("queue_worker") === "1") {
    const token = req.headers.get("x-queue-worker-token") ?? "";
    const verified = await db("rpc/verify_username_queue_worker_token", "POST", { p_token: token }).catch(() => false);
    if (verified !== true) return new Response("Unauthorized", { status: 401 });
    EdgeRuntime.waitUntil((async () => {
      await refreshQueuePositions().catch((error) => console.warn("Queue position refresh failed:", String(error).slice(0, 160)));
      const processed = await processNextQueuedUsernameSearch();
      if (processed) {
        await fetch(SUPABASE_URL + "/functions/v1/telegram-webhook?queue_worker=1", {
          method: "POST",
          headers: { "content-type": "application/json", "x-queue-worker-token": token },
          body: "{}",
        }).catch((error) => console.error("Could not start next queued search:", String(error).slice(0, 180)));
      }
    })());
    return Response.json({ ok: true, worker: "started" });
  }
  if (req.headers.get("x-telegram-bot-api-secret-token") !== WEBHOOK_SECRET) return new Response("Unauthorized", { status: 401 });

  if (requestUrl.searchParams.get("setup") === "1") {
    const response = await fetch("https://api.telegram.org/bot" + BOT_TOKEN + "/setWebhook", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: SUPABASE_URL + "/functions/v1/telegram-webhook?forceFunctionRegion=eu-west-2", secret_token: WEBHOOK_SECRET,
        allowed_updates: ["message", "callback_query", "pre_checkout_query"], drop_pending_updates: false,
        max_connections: 40,
      }),
    });
    const result = await response.json();
    return Response.json(result, { status: response.ok ? 200 : 502 });
  }

  try {
    const update = await req.json();
    if (update.__broadcast_worker === true) {
      EdgeRuntime.waitUntil(runBroadcastBatch(update));
      return Response.json({ ok: true, queued: true });
    }
    await processWeeklyAwardNotifications().catch((error) => {
      console.error("Weekly award notification sweep failed:", String((error as Error)?.message ?? error).slice(0, 180));
    });
    if (update.pre_checkout_query) await handlePreCheckout(update.pre_checkout_query);
    else if (update.message) await handleMessage(update.message);
    else if (update.callback_query) await handleCallback(update.callback_query);
    return Response.json({ ok: true });
  } catch (error) {
    console.error(error);
    return Response.json({ ok: false, error: (error as Error).message }, { status: 500 });
  }
});
