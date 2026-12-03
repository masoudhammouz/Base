import "server-only";

/**
 * Discord integration (optional). Everything is read from server-only env vars;
 * nothing here is ever sent to the browser. A missing var turns the matching
 * feature off quietly: the store, checkout and admin never depend on Discord.
 *
 *   DISCORD_APP_ID              application id (Developer Portal → General Information)
 *   DISCORD_PUBLIC_KEY          verifies every request Discord sends to /api/discord/interactions
 *   DISCORD_BOT_TOKEN           posts messages to the orders channel
 *   DISCORD_ORDERS_CHANNEL_ID   where new-order and Bosta notifications go
 *   DISCORD_ADMIN_USER_IDS      Discord user ids (comma/space separated) allowed to use the buttons and commands
 *   DISCORD_GUILD_ID            optional: only accept interactions from this server (+ guild commands in the register script)
 *   ANTHROPIC_API_KEY           optional: /import (supplier files) needs it
 */

const env = (k: string) => (process.env[k] ?? "").trim();

const SNOWFLAKE = /^\d{15,25}$/;

/** Allowed Discord user ids (invalid entries ignored). */
export function discordAdminIds(): Set<string> {
  return new Set(
    env("DISCORD_ADMIN_USER_IDS")
      .split(/[\s,;]+/)
      .filter((v) => SNOWFLAKE.test(v)),
  );
}

/** Everything the interactions endpoint needs. Null → the endpoint answers 404. */
export function interactionsConfig() {
  const appId = env("DISCORD_APP_ID");
  const publicKey = env("DISCORD_PUBLIC_KEY");
  if (!SNOWFLAKE.test(appId) || !/^[0-9a-f]{64}$/i.test(publicKey)) return null;
  const guildId = env("DISCORD_GUILD_ID");
  return { appId, publicKey, adminIds: discordAdminIds(), guildId: SNOWFLAKE.test(guildId) ? guildId : null };
}

/** Bot token + channel for notifications. Null → notifications are off. */
export function notifyConfig() {
  const botToken = env("DISCORD_BOT_TOKEN");
  const channelId = env("DISCORD_ORDERS_CHANNEL_ID");
  if (!botToken || !SNOWFLAKE.test(channelId)) return null;
  return { botToken, channelId };
}

export function botToken(): string | null {
  return env("DISCORD_BOT_TOKEN") || null;
}

export function anthropicEnabled(): boolean {
  return !!env("ANTHROPIC_API_KEY");
}
