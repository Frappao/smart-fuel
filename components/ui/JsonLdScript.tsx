/**
 * JSON per un tag <script type="application/ld+json">.
 *
 * JSON.stringify non protegge l'HTML: un testo che contiene "</script>"
 * (per esempio il nome di un impianto arrivato dal MIMIT) chiuderebbe il tag e
 * il resto verrebbe letto come HTML. `<`, `>` e `&` diventano escape Unicode,
 * che per JSON sono lo stesso carattere; U+2028 e U+2029 per sicurezza nei
 * parser JavaScript vecchi.
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

export function JsonLdScript({ data }: { data: unknown }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  )
}
