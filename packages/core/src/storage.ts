export type Saved<T> = { id: string; updatedAt: string; value: T };

export function readRecords<T>(key: string): Saved<T>[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed)
      ? parsed.filter(
          (item): item is Saved<T> =>
            !!item &&
            typeof item === "object" &&
            typeof item.id === "string" &&
            typeof item.updatedAt === "string" &&
            !!item.value &&
            typeof item.value === "object",
        )
      : [];
  } catch {
    return [];
  }
}

export function saveRecord<T>(
  key: string,
  value: T & { bidId: string },
): Saved<T>[] {
  const id = value.bidId || crypto.randomUUID();
  const nextValue = { ...value, bidId: id };
  const next = [
    { id, updatedAt: new Date().toISOString(), value: nextValue },
    ...readRecords<T>(key).filter((item) => item.id !== id),
  ];
  localStorage.setItem(key, JSON.stringify(next));
  return next;
}

export function upsertEntity<T extends { id: string }>(
  key: string,
  value: T,
): T[] {
  const next = [
    value,
    ...readEntities<T>(key).filter((item) => item.id !== value.id),
  ];
  localStorage.setItem(key, JSON.stringify(next));
  return next;
}

export function readEntities<T extends { id: string }>(key: string): T[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed)
      ? parsed.filter(
          (item): item is T =>
            !!item && typeof item === "object" && typeof item.id === "string",
        )
      : [];
  } catch {
    return [];
  }
}
