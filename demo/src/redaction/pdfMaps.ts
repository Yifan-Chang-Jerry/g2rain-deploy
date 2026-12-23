// PDF.js normally fetches these character maps. Bundle simplified/traditional Chinese
// CMaps so a document using a CID font can also be read offline.
const maps = import.meta.glob<string>(
  '../../node_modules/pdfjs-dist/cmaps/{*GB*,*CNS*,B5*,ETen*}.bcmap',
  {
    query: '?url&inline',
    eager: true,
    import: 'default',
  },
)
export class LocalMaps {
  async fetch({ kind, filename }: { kind: string; filename: string }) {
    const data = maps['../../node_modules/pdfjs-dist/cmaps/' + filename]
    if (kind !== 'cMapUrl' || !data) throw new Error('未内置此 PDF 资源')
    const bytes = atob(data.slice(data.indexOf(',') + 1))
    return Uint8Array.from(bytes, (c) => c.charCodeAt(0))
  }
}
