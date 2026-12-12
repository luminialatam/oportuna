export type SettledWorkspacePart<T> = {
  value: T | null;
  error: unknown | null;
};

function settlePart<T>(result: PromiseSettledResult<T>): SettledWorkspacePart<T> {
  return result.status === 'fulfilled'
    ? { value: result.value, error: null }
    : { value: null, error: result.reason };
}

/** Keep successful profile/catalog reads available when the other endpoint fails. */
export async function loadCompanyWorkspaceParts<TProfile, TCatalog>(
  loadProfile: () => Promise<TProfile>,
  loadCatalog: () => Promise<TCatalog>,
) {
  const [profileResult, catalogResult] = await Promise.allSettled([loadProfile(), loadCatalog()]);
  return {
    profile: settlePart(profileResult),
    catalog: settlePart(catalogResult),
  };
}
