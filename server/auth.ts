import {
  scryptSync,
  randomBytes,
  timingSafeEqual,
  createHmac,
} from "node:crypto";
import type { Manager } from "../shared/types.js";

export const SESSION_COOKIE = "unichess_session";
export const LEGACY_SESSION_COOKIE = "itu_session";

export interface AuthenticatedManager extends Manager {
  clubSlug: string;
}

export function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

export function verifyPassword(password: string, hash: string) {
  const [salt, expected] = hash.split(":");
  if (!salt || !expected) return false;
  const actual = scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expected, "hex");
  return (
    actual.length === expectedBuf.length &&
    timingSafeEqual(actual, expectedBuf)
  );
}

const fingerprint = (m: Pick<Manager, "id" | "passwordHash">) =>
  createHmac("sha256", m.passwordHash).update(m.id).digest("hex").slice(0, 20);

export function tokenFor(
  manager: Manager,
  secret: string,
  clubSlug = "itu",
) {
  const scope = manager.isSuperadmin ? "*" : clubSlug;
  const data = Buffer.from(
    JSON.stringify({
      id: manager.id,
      clubSlug: scope,
      expires: Date.now() + 12 * 60 * 60 * 1000,
      fp: fingerprint(manager),
    }),
  ).toString("base64url");
  return `${data}.${createHmac("sha256", secret).update(data).digest("base64url")}`;
}

function parseSession(
  cookie: string | undefined,
  secret: string,
): { id: string; clubSlug?: string; expires: number; fp: string } | null {
  try {
    const pairs = cookie?.split(";").map((x) => x.trim()) ?? [];
    const token =
      pairs
        .find((x) => x.startsWith(`${SESSION_COOKIE}=`))
        ?.slice(SESSION_COOKIE.length + 1) ??
      pairs
        .find((x) => x.startsWith(`${LEGACY_SESSION_COOKIE}=`))
        ?.slice(LEGACY_SESSION_COOKIE.length + 1);
    if (!token) return null;
    const [data, sig] = token.split(".");
    if (!data || !sig) return null;
    const expected = createHmac("sha256", secret).update(data).digest();
    const supplied = Buffer.from(sig, "base64url");
    if (
      supplied.length !== expected.length ||
      !timingSafeEqual(supplied, expected)
    )
      return null;
    const session = JSON.parse(Buffer.from(data, "base64url").toString());
    if (!session || typeof session.expires !== "number" || session.expires <= Date.now())
      return null;
    return session;
  } catch {
    return null;
  }
}

export function authenticate(
  cookie: string | undefined,
  managers: Manager[],
  secret: string,
  expectedClubSlug = "itu",
  superadmins: Manager[] = [],
): AuthenticatedManager | null {
  const session = parseSession(cookie, secret);
  if (!session) return null;

  // Platform superadmin session ("*") is valid across all clubs.
  if (session.clubSlug === "*") {
    const admin = superadmins.find((m) => m.id === session.id && m.isSuperadmin);
    if (admin && fingerprint(admin) === session.fp) {
      return { ...admin, role: "owner", isSuperadmin: true, clubSlug: "*" };
    }
    return null;
  }

  // Strictly bind club manager sessions to their own club slug.
  const tokenClub = session.clubSlug ?? "itu";
  if (tokenClub !== expectedClubSlug) return null;

  const manager = managers.find((m) => m.id === session.id);
  if (!manager || fingerprint(manager) !== session.fp) return null;
  return { ...manager, clubSlug: expectedClubSlug };
}

export function authenticateSuperadmin(
  cookie: string | undefined,
  secret: string,
  superadmins: Manager[],
): AuthenticatedManager | null {
  const session = parseSession(cookie, secret);
  if (!session || session.clubSlug !== "*") return null;
  const admin = superadmins.find((m) => m.id === session.id && m.isSuperadmin);
  if (!admin || fingerprint(admin) !== session.fp) return null;
  return { ...admin, role: "owner", isSuperadmin: true, clubSlug: "*" };
}
