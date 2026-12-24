import { brand } from '../lib/brand'

/** "ITQAAN ACADEMY" with the first word strong, for the dark panels. */
export function SchoolName() {
  const [first, ...rest] = brand.name.toUpperCase().split(/\s+/)
  return (
    <>
      {first} <span className="font-medium text-amberGold-400">{rest.join(' ')}</span>
    </>
  )
}
