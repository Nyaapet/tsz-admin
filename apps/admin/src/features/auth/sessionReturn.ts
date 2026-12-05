const returnKey = "tsz:admin:return-to";

type AdminSessionReturn = { accountId: string | null; path: string };

export function readAdminSessionReturn(): AdminSessionReturn | null {
  try {
    const stored = sessionStorage.getItem(returnKey);
    if (!stored) return null;
    const value = JSON.parse(stored) as Partial<AdminSessionReturn> | null;
    if (
      value &&
      typeof value.path === "string" &&
      (value.accountId === null || typeof value.accountId === "string")
    ) {
      return { path: value.path, accountId: value.accountId };
    }
  } catch {
    // 无法读本地存储时，登录页仍可使用 URL 里的回跳地址。
  }
  return null;
}

export function rememberAdminSessionReturn(
  path: string,
  accountId: string | undefined
) {
  try {
    const previous = accountId ? null : readAdminSessionReturn();
    sessionStorage.setItem(
      returnKey,
      JSON.stringify({
        path,
        accountId:
          accountId ?? (previous?.path === path ? previous.accountId : null)
      } satisfies AdminSessionReturn)
    );
  } catch {
    // 无法写本地存储时，登录页仍可使用 URL 里的回跳地址。
  }
}

export function clearAdminSessionReturn() {
  sessionStorage.removeItem(returnKey);
}
