import 'server-only';

/** Prototype: the API sees one visitor, this server. Lab 18 says who is behind it, and proves it. */
export async function visitorHeaders(): Promise<Record<string, string>> {
  return {};
}
