import os from 'node:os'

/**
 * Returns non-internal IPv4 addresses on this machine, prioritizing typical Wi-Fi / LAN ranges.
 */
export function getLanIps() {
  const nets = os.networkInterfaces()
  const candidates = []

  for (const [name, addrs] of Object.entries(nets)) {
    if (!addrs) continue
    for (const addr of addrs) {
      if (addr.family !== 'IPv4' || addr.internal) continue
      const ip = addr.address
      // Skip link-local 169.254.x.x
      if (ip.startsWith('169.254.')) continue
      let score = 0
      if (ip.startsWith('192.168.')) score += 30
      else if (ip.startsWith('10.')) score += 20
      else if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) score += 15
      if (/wi-fi|wifi|wlan|ethernet/i.test(name)) score += 10
      if (/vethernet|wsl|docker|virtual|vmware|vbox/i.test(name)) score -= 20
      candidates.push({ ip, score })
    }
  }

  candidates.sort((a, b) => b.score - a.score)
  return [...new Set(candidates.map((c) => c.ip))]
}

export function handleHostInfoRequest(req, res, portFallback = '') {
  const lanIps = getLanIps()
  const hostHeader = req.headers.host || ''
  const headerPort = hostHeader.includes(':') ? hostHeader.split(':')[1] : portFallback
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(
    JSON.stringify({
      lanIps,
      primaryIp: lanIps[0] || null,
      port: headerPort || '',
    }),
  )
}
