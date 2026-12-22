import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { JsonLdScript, serializeJsonLd } from './JsonLdScript'

describe('serializeJsonLd', () => {
  it('non lascia chiudere il tag script a un testo dei dati', () => {
    const data = { name: 'Q8 </script><script>alert(1)</script> & Co' }
    const json = serializeJsonLd(data)

    expect(json).not.toContain('<')
    expect(json).not.toContain('>')
    expect(json).not.toContain('&')
    expect(JSON.parse(json)).toEqual(data)
  })

  it('fa escape dei separatori di riga Unicode', () => {
    const data = { name: 'riga\u2028riga\u2029riga' }
    const json = serializeJsonLd(data)

    expect(json).not.toMatch(/[\u2028\u2029]/)
    expect(JSON.parse(json)).toEqual(data)
  })
})

describe('JsonLdScript', () => {
  it("nell'HTML del server chiude lo script una volta sola e conserva i dati", () => {
    const data = { '@type': 'GasStation', name: 'IP </script> Roma' }
    const html = renderToStaticMarkup(<JsonLdScript data={data} />)

    expect(html.startsWith('<script type="application/ld+json">')).toBe(true)
    expect(html.match(/<\/script>/g)).toHaveLength(1)
    const json = html.slice(html.indexOf('>') + 1, html.lastIndexOf('</script>'))
    expect(JSON.parse(json)).toEqual(data)
  })
})
