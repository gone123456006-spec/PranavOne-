import { lazy, Suspense } from 'react'

const Jobs = lazy(() => import('./Jobs.jsx'))

export default function LazyJobsRoute() {
  return (
    <Suspense fallback={<main role="status" aria-busy="true">Loading jobs…</main>}>
      <Jobs />
    </Suspense>
  )
}
