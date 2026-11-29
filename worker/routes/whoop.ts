import { zValidator } from "@hono/zod-validator";
import { type Context, Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../auth";
import { dayUser } from "../services/levels";
import { disconnectWhoop, syncWhoop, whoopStatus } from "../services/whoop";
import { authorizeUrl, exchangeCode, saveTokens, WhoopClient, whoopConfig } from "../whoop/client";

// Connecting WHOOP: /whoop/connect sends the browser to WHOOP, which returns to /whoop/callback. Both
// stay behind Cloudflare Access (it is the user's own browser). The `state` ties the return to the
// user who started it; WHOOP wants exactly 8 characters.

const STATE_TTL_S = 600;
const ALPHABET = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

const newState = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => ALPHABET[b % ALPHABET.length]).join(
    "",
  );
const stateKey = (s: string) => `whoop:state:${s}`;
/** Built from the request, so the deployment's host is never configured or committed. */
const redirectUri = (c: Context<AppEnv>) => `${new URL(c.req.url).origin}/api/whoop/callback`;
const back = (c: Context<AppEnv>, result: string) => c.redirect(`/settings?whoop=${result}`);

export const whoopRoutes = new Hono<AppEnv>()
  .get("/whoop/status", async (c) =>
    c.json(await whoopStatus(c.var.db, whoopConfig(c.env), c.var.user.id)),
  )
  .get("/whoop/connect", async (c) => {
    const cfg = whoopConfig(c.env);
    if (!cfg) return c.json({ error: "whoop_not_configured" }, 404);
    const state = newState();
    await c.env.OAUTH_KV.put(stateKey(state), c.var.user.id, { expirationTtl: STATE_TTL_S });
    return c.redirect(authorizeUrl(cfg, redirectUri(c), state));
  })
  .get(
    "/whoop/callback",
    zValidator(
      "query",
      z.object({
        code: z.string().optional(),
        state: z.string().optional(),
        error: z.string().optional(),
        error_hint: z.string().optional(),
      }),
    ),
    async (c) => {
      const cfg = whoopConfig(c.env);
      const { code, state = "", error, error_hint } = c.req.valid("query");
      // WHOOP refused (e.g. a scope the WHOOP app doesn't allow) or the user declined.
      if (error) {
        console.warn("whoop connect refused:", error, error_hint ?? "");
        return back(c, error === "access_denied" ? "cancelled" : "failed");
      }
      const owner = await c.env.OAUTH_KV.get(stateKey(state));
      await c.env.OAUTH_KV.delete(stateKey(state));
      if (!cfg || owner !== c.var.user.id) return back(c, "failed");
      if (error || !code) return back(c, "cancelled");
      try {
        const tokens = await exchangeCode(cfg, code, redirectUri(c));
        await saveTokens(c.var.db, cfg, c.var.user.id, tokens, null);
        const profile = await new WhoopClient(c.var.db, cfg, c.var.user.id)
          .get<{ user_id: number | string }>("/v2/user/profile/basic")
          .catch(() => null);
        if (profile)
          await saveTokens(c.var.db, cfg, c.var.user.id, tokens, String(profile.user_id));
        return back(c, "connected");
      } catch (e) {
        console.error("whoop connect", e);
        return back(c, "failed");
      }
    },
  )
  .post("/whoop/sync", async (c) => {
    const cfg = whoopConfig(c.env);
    if (!cfg) return c.json({ error: "whoop_not_configured" }, 404);
    try {
      return c.json(await syncWhoop(c.var.db, cfg, dayUser(c.var.user, c.var.tz)));
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status === 409 || status === 429 || status === 502)
        return c.json({ error: "whoop", message: (e as Error).message }, status);
      throw e;
    }
  })
  .delete("/whoop", async (c) => {
    await disconnectWhoop(c.var.db, whoopConfig(c.env), c.var.user.id);
    return c.json({ ok: true });
  });
