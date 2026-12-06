type Credit = { name?: string; 'given-names'?: string; 'family-names'?: string };
type Notice = { id: string; source: string };

export function authorCredit(authors: Credit[]): string {
  if (!Array.isArray(authors) || authors.length === 0) throw new Error('CITATION.cff: missing authors');
  return authors.map(author => {
    const name = author?.name ?? [author?.['given-names'], author?.['family-names']].filter(Boolean).join(' ');
    if (typeof name !== 'string' || !name.trim()) throw new Error('CITATION.cff: author needs a name');
    return name.trim();
  }).join(', ');
}

export function licenseMap(blobUrl: string, licenseText: string) {
  const license = (id: string): Notice => {
    const path = 'LICENSES/' + id + '.txt';
    if (!licenseText.includes(path)) throw new Error('LICENSE: missing the expected license reference ' + path);
    return { id, source: blobUrl + path };
  };
  return { writing: license('CC-BY-4.0'), code: license('MIT'), data: license('CC0-1.0'), notices: blobUrl + 'THIRD_PARTY_NOTICES.md' };
}
