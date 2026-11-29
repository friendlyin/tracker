import { and, eq } from "drizzle-orm";
import type { WhoopPage } from "../../shared/whoop/types";
import type { Db } from "../db";
import { whoopConnection } from "../db/schema";
import { decrypt, encrypt } from "./crypto";

// The WHOOP API v2 as an OAuth client: authorisation code, rotating refresh tokens, paged reads.
// https://developer.whoop.com/docs/developing/oauth

const AUTH_URL = "https://api.prod.whoop.com/oauth/oauth2/auth";
const TOKEN_URL = "https://api.prod.whoop.com/oauth/oauth2/token";
const API = "https://api.prod.whoop.com/developer";
export const WHOOP_SCOPES =
  "read:recovery read:sleep read:cycles read:workout read:profile offline";
/** Pages per collection in one sync (25 records each). */
const MAX_PAGES = 8;

export interface WhoopEnv {
  WHOOP_CLIENT_ID?: string;
  WHOOP_CLIENT_SECRET?: string;
  WHOOP_TOKEN_KEY?: string;
}

export type WhoopConfig = Required<WhoopEnv>;

/** The deployment's WHOOP app, or null when its secrets are not set (WHOOP is then off). */
export function whoopConfig(env: WhoopEnv): WhoopConfig | null {
  const { WHOOP_CLIENT_ID, WHOOP_CLIENT_SECRET, WHOOP_TOKEN_KEY } = env;
  return WHOOP_CLIENT_ID && WHOOP_CLIENT_SECRET && WHOOP_TOKEN_KEY
    ? { WHOOP_CLIENT_ID, WHOOP_CLIENT_SECRET, WHOOP_TOKEN_KEY }
    : null;
}

export class WhoopError extends Error {
  constructor(
    message: string,
    readonly status = 502,
  ) {
    super(message);
  }
}

export function authorizeUrl(cfg: WhoopConfig, redirectUri: string, state: string) {
  const q = new URLSearchParams({
    response_type: "code",
    client_id: cfg.WHOOP_CLIENT_ID,
    redirect_uri: redirectUri,
    scope: WHOOP_SCOPES,
    state,
  });
  return `${AUTH_URL}?${q}`;
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  scope: string;
}

async function tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
  });
  if (!res.ok) throw new WhoopError(`WHOOP token request failed (${res.status})`, 502);
  return res.json();
}

export const exchangeCode = (cfg: WhoopConfig, code: string, redirectUri: string) =>
  tokenRequest({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    client_id: cfg.WHOOP_CLIENT_ID,
    client_secret: cfg.WHOOP_CLIENT_SECRET,
  });

/** Stores (or replaces) the user's tokens, encrypted. */
export async function saveTokens(
  db: Db,
  cfg: WhoopConfig,
  userId: string,
  t: TokenResponse,
  whoopUserId: string | null,
) {
  const now = Date.now();
  const row = {
    accessToken: await encrypt(cfg.WHOOP_TOKEN_KEY, t.access_token),
    refreshToken: await encrypt(cfg.WHOOP_TOKEN_KEY, t.refresh_token),
    expiresAt: now + t.expires_in * 1000,
    scope: t.scope ?? WHOOP_SCOPES,
    updatedAt: now,
  };
  await db
    .insert(whoopConnection)
    .values({ userId, whoopUserId, ...row, createdAt: now })
    .onConflictDoUpdate({ target: whoopConnection.userId, set: { ...row, whoopUserId } });
}

/** Reads for one user; refreshes the access token when it is about to expire or is refused. */
export class WhoopClient {
  constructor(
    private db: Db,
    private cfg: WhoopConfig,
    private userId: string,
  ) {}

  private conn() {
    return this.db.query.whoopConnection.findFirst({
      where: eq(whoopConnection.userId, this.userId),
    });
  }

  /**
   * WHOOP refresh tokens are single-use: the update only applies if the stored refresh token is
   * still the one used, so two syncs at once don't lose the connection (the second reuses the
   * first's new token).
   */
  private async refresh(stored: string): Promise<string> {
    const t = await tokenRequest({
      grant_type: "refresh_token",
      refresh_token: await decrypt(this.cfg.WHOOP_TOKEN_KEY, stored),
      client_id: this.cfg.WHOOP_CLIENT_ID,
      client_secret: this.cfg.WHOOP_CLIENT_SECRET,
      scope: "offline",
    }).catch(async (e) => {
      const now = await this.conn();
      if (now && now.refreshToken !== stored) return null; // refreshed meanwhile by another request
      throw e;
    });
    if (!t) {
      const c = await this.conn();
      if (!c) throw new WhoopError("WHOOP is not connected", 409);
      return decrypt(this.cfg.WHOOP_TOKEN_KEY, c.accessToken);
    }
    const now = Date.now();
    await this.db
      .update(whoopConnection)
      .set({
        accessToken: await encrypt(this.cfg.WHOOP_TOKEN_KEY, t.access_token),
        refreshToken: await encrypt(this.cfg.WHOOP_TOKEN_KEY, t.refresh_token),
        expiresAt: now + t.expires_in * 1000,
        updatedAt: now,
      })
      .where(
        and(eq(whoopConnection.userId, this.userId), eq(whoopConnection.refreshToken, stored)),
      );
    return t.access_token;
  }

  private async token(force = false): Promise<string> {
    const c = await this.conn();
    if (!c) throw new WhoopError("WHOOP is not connected", 409);
    if (force || c.expiresAt < Date.now() + 60_000) return this.refresh(c.refreshToken);
    return decrypt(this.cfg.WHOOP_TOKEN_KEY, c.accessToken);
  }

  async get<T>(path: string, query: Record<string, string> = {}): Promise<T> {
    const url = `${API}${path}${Object.keys(query).length ? `?${new URLSearchParams(query)}` : ""}`;
    let res = await fetch(url, { headers: { authorization: `Bearer ${await this.token()}` } });
    if (res.status === 401)
      res = await fetch(url, { headers: { authorization: `Bearer ${await this.token(true)}` } });
    if (res.status === 429) throw new WhoopError("WHOOP rate limit, try again in a minute", 429);
    if (!res.ok) throw new WhoopError(`WHOOP ${path} failed (${res.status})`);
    return res.json();
  }

  /** Every record of a collection from `start` (ISO), following `next_token`. */
  async collect<T>(path: string, start: string): Promise<T[]> {
    const out: T[] = [];
    let next: string | null | undefined;
    for (let i = 0; i < MAX_PAGES; i++) {
      const page = await this.get<WhoopPage<T>>(path, {
        start,
        limit: "25",
        ...(next ? { nextToken: next } : {}),
      });
      out.push(...page.records);
      next = page.next_token;
      if (!next) break;
    }
    return out;
  }

  /** Revokes the app's access (best effort). */
  async revoke() {
    const token = await this.token().catch(() => null);
    if (!token) return;
    await fetch(`${API}/v2/user/access`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${token}` },
    }).catch(() => undefined);
  }
}
