interface ChatRow {
  id: string
  community_id: string
  sender_id: string
  client_id: string | null
}

// The HTTP acknowledgement and the realtime event can arrive in either order.
// Use the sender's request ID for pending rows and the server ID for saved rows.
export function mergeChat<T extends ChatRow>(communityId: string, rows: T[]): T[] {
  const ids = new Set<string>()
  const requests = new Set<string>()
  const saved = new Set(rows.filter(row => row.community_id === communityId &&
    !row.id.startsWith('temp-') && row.client_id).map(row => row.sender_id + ':' + row.client_id))
  return rows.filter(row => {
    if (row.community_id !== communityId || ids.has(row.id)) return false
    const key = row.sender_id + ':' + row.client_id
    if (row.client_id) {
      if (requests.has(key) || (row.id.startsWith('temp-') && saved.has(key))) return false
      requests.add(key)
    }
    ids.add(row.id)
    return true
  })
}
