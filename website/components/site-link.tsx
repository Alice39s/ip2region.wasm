'use client'

import { default as Link } from 'next/link'
import { useState, type ComponentProps } from 'react'

type SiteLinkProps = ComponentProps<'a'> & { prefetch?: boolean }

// The full sidebar is visible on desktop. Fetch only the destinations
// the reader points to or focuses, including when navigating by keyboard.
export function SiteLink({ href = '#', prefetch, onMouseEnter, onFocus, ...props }: SiteLinkProps) {
  const [target, setTarget] = useState<string>()
  return (
    <Link
      {...props}
      href={href}
      prefetch={prefetch ?? (target === href ? null : false)}
      onMouseEnter={(event) => {
        onMouseEnter?.(event)
        setTarget(href)
      }}
      onFocus={(event) => {
        onFocus?.(event)
        setTarget(href)
      }}
    />
  )
}
