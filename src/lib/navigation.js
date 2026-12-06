import { matchPath } from 'react-router-dom'

const navigationAliases = [
  ['/inventory/labels', '/inventory/scanner'],
  ['/serial-numbers/:id', '/inventory/serial-numbers'],
  ['/procurement/receipts/:id', '/procurement/receiving']
]

// A section's detail pages retain its highlight, while a more specific menu
// entry takes precedence over its parent (for example warranty claims/assets).
export function currentNavigationItem(pathname, groups) {
  const alias = navigationAliases.find(([route]) => matchPath(route, pathname))
  const activePath = alias?.[1] ?? pathname
  return groups.flatMap(group => group.items).reduce((current, item) => {
    const matches = matchPath({ path: item.path, end: item.path === '/' }, activePath)
    return matches && (!current || item.path.length > current.path.length) ? item : current
  }, undefined)
}
