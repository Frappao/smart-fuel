import Link from 'next/link'
import type { ReactNode } from 'react'

export interface BreadcrumbItem {
  name: string
  /** Percorso assoluto, es. "/prezzi-carburanti". L'ultima voce (pagina corrente) può ometterlo. */
  href?: string
}

const SITE_URL = 'https://rifornio.it'

export function breadcrumbJsonLd(items: BreadcrumbItem[], currentPath: string) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: `${SITE_URL}${item.href ?? currentPath}`,
    })),
  }
}

interface PriceDirectoryShellProps {
  breadcrumbs: BreadcrumbItem[]
  /** Nodi JSON-LD aggiuntivi oltre al BreadcrumbList. */
  jsonLd?: Record<string, unknown>[]
  currentPath: string
  children: ReactNode
}

/** Struttura comune delle pagine prezzi: header, breadcrumb, dati strutturati, footer. */
export function PriceDirectoryShell({ breadcrumbs, jsonLd = [], currentPath, children }: PriceDirectoryShellProps) {
  const structuredData = {
    '@context': 'https://schema.org',
    '@graph': [breadcrumbJsonLd(breadcrumbs, currentPath), ...jsonLd],
  }

  return (
    <div className="flex min-h-screen flex-col bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-zinc-50/80 backdrop-blur-xl saturate-150 dark:border-zinc-800/80 dark:bg-zinc-950/80">
        <nav aria-label="Navigazione principale" className="mx-auto flex h-20 w-full max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <Link href="/" className="text-xl font-semibold tracking-tight text-emerald-700 dark:text-emerald-400">
            Rifornio
          </Link>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:bg-emerald-500 dark:text-zinc-950 dark:hover:bg-emerald-400"
          >
            Apri Calcolatore
          </Link>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
        <nav aria-label="Breadcrumb" className="mb-6 text-sm text-zinc-500 dark:text-zinc-400">
          <ol className="flex flex-wrap items-center gap-2">
            {breadcrumbs.map((item, index) => {
              const isLast = index === breadcrumbs.length - 1
              return (
                <li key={`${item.name}-${index}`} className="flex items-center gap-2">
                  {index > 0 && <span aria-hidden="true">/</span>}
                  {isLast || !item.href ? (
                    <span aria-current={isLast ? 'page' : undefined} className="font-semibold text-zinc-800 dark:text-zinc-200">
                      {item.name}
                    </span>
                  ) : (
                    <Link href={item.href} className="hover:underline">
                      {item.name}
                    </Link>
                  )}
                </li>
              )
            })}
          </ol>
        </nav>

        {children}
      </main>

      <footer className="border-t border-zinc-200 py-6 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
        <p>Rifornio — Dati ufficiali MIMIT (Ministero delle Imprese e del Made in Italy). Licenza IODL 2.0.</p>
      </footer>
    </div>
  )
}
