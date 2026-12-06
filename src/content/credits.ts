type Credit = { name?: string; 'given-names'?: string; 'name-particle'?: string; 'family-names'?: string; 'name-suffix'?: string; alias?: string };
type Notice = { id: string; label: string; source: string };

export function authorCredit(authors: Credit[]): string {
  if (!Array.isArray(authors) || authors.length === 0) throw new Error('CITATION.cff: missing authors');
  return authors.map(author => {
    const personal = [author?.['given-names'], author?.['name-particle'], author?.['family-names'], author?.['name-suffix']]
      .filter(value => typeof value === 'string' && value.trim()).map(value => value!.trim()).join(' ');
    const name = author?.name?.trim() || personal || author?.alias?.trim();
    if (!name) throw new Error('CITATION.cff: author needs a name');
    return name;
  }).join(', ');
}

export function licenseMap(blobUrl: string, licenseText: string) {
  // Match the operative grant in its own bullet. Historical references
  // elsewhere in LICENSE do not establish the scope of an active grant.
  const bullets = licenseText.match(/^\* [^\n]+(?:\n[ \t]+[^\n]+)*/gm) ?? [];
  const license = (id: string, label: string, scope: RegExp): Notice => {
    const path = 'LICENSES/' + id + '.txt';
    const matches = bullets.map(b => b.replace(/\s+/g, ' ')).filter(b => b.includes('(' + path + ')'));
    if (matches.length !== 1 || !scope.test(matches[0].split('(' + path + ')')[1].trimStart())) {
      throw new Error('LICENSE: expected active grant for ' + path);
    }
    return { id, label, source: blobUrl + path };
  };
  return {
    writing: license('CC-BY-4.0', 'CC BY 4.0', /^covers original research writing\b/i),
    code: license('MIT', 'MIT', /^covers original software\b/i),
    data: license('CC0-1.0', 'CC0 1.0', /^applies to original experimental datasets\b/i),
    scope: blobUrl + 'LICENSE', notices: blobUrl + 'THIRD_PARTY_NOTICES.md',
  };
}
