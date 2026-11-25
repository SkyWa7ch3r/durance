function prismaCode(e: unknown): string | undefined {
  return typeof e === "object" && e !== null && "code" in e && typeof e.code === "string"
    ? e.code
    : undefined;
}

export const isUniqueViolation = (e: unknown) => prismaCode(e) === "P2002";
export const isForeignKeyViolation = (e: unknown) => prismaCode(e) === "P2003";
export const isNotFound = (e: unknown) => prismaCode(e) === "P2025";
