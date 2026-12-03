/**
 * Register (or update) the Discord slash commands. Run once after setup and
 * again whenever the commands change:
 *
 *   npm run discord:register
 *
 * Needs DISCORD_APP_ID and DISCORD_BOT_TOKEN (in .env.local / .env).
 * With DISCORD_GUILD_ID the commands are registered for that one server and show
 * up immediately; without it they are global (can take up to an hour to appear).
 * Touches Discord only — never the database.
 */
import "./env";
import { DISCORD_COMMANDS } from "../src/lib/discord/commands";

async function main() {
  const appId = process.env.DISCORD_APP_ID?.trim();
  const token = process.env.DISCORD_BOT_TOKEN?.trim();
  const guildId = process.env.DISCORD_GUILD_ID?.trim() || null;
  if (!appId || !token) throw new Error("Set DISCORD_APP_ID and DISCORD_BOT_TOKEN first (in .env.local or .env).");

  const path = guildId ? `/applications/${appId}/guilds/${guildId}/commands` : `/applications/${appId}/commands`;
  const res = await fetch(`https://discord.com/api/v10${path}`, {
    method: "PUT",
    headers: { Authorization: `Bot ${token}`, "Content-Type": "application/json", "User-Agent": "DiscordBot (store-admin, 1.0)" },
    body: JSON.stringify(DISCORD_COMMANDS),
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`Discord answered ${res.status}: ${body.slice(0, 1000)}`);
  const names = (JSON.parse(body) as { name: string }[]).map((c) => `/${c.name}`).join(", ");
  console.log(`✓ Registered ${guildId ? `for server ${guildId}` : "globally"}: ${names}`);
}

main().catch((e) => {
  console.error("✗", (e as Error).message);
  process.exit(1);
});
