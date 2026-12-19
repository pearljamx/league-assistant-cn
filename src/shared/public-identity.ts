import type { Summoner } from "./types";

/** 只有非占位的公开 ID 可作为本机记录和来源之间的关联键。 */
export function publicPuuid(value: unknown): string | null {
  return typeof value === "string" &&
    /^[\w-]{1,128}$/.test(value) &&
    /[1-9a-z]/i.test(value) &&
    !Object.hasOwn(Object.prototype, value)
    ? value
    : null;
}

export function completeRiotId(value: unknown): string | null {
  if (
    typeof value !== "string" ||
    value.length > 100 ||
    /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/.test(value)
  )
    return null;
  const [name, tag, ...rest] = value.normalize("NFC").trim().split("#");
  if (!name?.trim() || !tag?.trim() || rest.length) return null;
  return name.trim() + "#" + tag.trim();
}

export function sameRiotId(first: unknown, second: unknown): boolean {
  const left = completeRiotId(first);
  return !!left && left.toLowerCase() === completeRiotId(second)?.toLowerCase();
}
/** 名字相同且标签相同才可接纳查询结果。 */
export function verifiedPuuid(
  id: string,
  player: Pick<Summoner, "gameName" | "tagLine" | "puuid"> | null | undefined,
) {
  return player?.gameName &&
    player.tagLine &&
    sameRiotId(id, player.gameName + "#" + player.tagLine)
    ? publicPuuid(player.puuid)
    : null;
}
