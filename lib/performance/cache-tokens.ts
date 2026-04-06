const objectTokenCache = new WeakMap<object, string>();
let objectTokenSequence = 0;

export function getCacheToken(value: unknown, prefix = "value") {
  if (value !== null && (typeof value === "object" || typeof value === "function")) {
    const cached = objectTokenCache.get(value as object);
    if (cached) {
      return cached;
    }

    objectTokenSequence += 1;
    const token = `${prefix}:${objectTokenSequence.toString(36)}`;
    objectTokenCache.set(value as object, token);
    return token;
  }

  return `${prefix}:primitive:${typeof value}:${String(value)}`;
}
