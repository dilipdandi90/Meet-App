import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

// Minimal DER ASN.1 helpers to build a self-signed X.509 v3 cert with SANs in pure Node.js
function derLen(len) {
  if (len < 128) return Buffer.from([len])
  const bytes = []
  let n = len
  while (n > 0) {
    bytes.unshift(n & 0xff)
    n >>= 8
  }
  return Buffer.from([0x80 | bytes.length, ...bytes])
}

function derTag(tag, content) {
  const buf = Buffer.isBuffer(content) ? content : Buffer.concat(content)
  return Buffer.concat([Buffer.from([tag]), derLen(buf.length), buf])
}

const derSeq = (...items) => derTag(0x30, items)
const derSet = (...items) => derTag(0x31, items)
const derInt = (buf) => {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from([buf])
  const padded = b[0] & 0x80 ? Buffer.concat([Buffer.from([0x00]), b]) : b
  return derTag(0x02, padded)
}
const derBitString = (buf) => derTag(0x03, Buffer.concat([Buffer.from([0x00]), buf]))
const derOctet = (buf) => derTag(0x04, buf)
const derOid = (oidStr) => {
  const parts = oidStr.split('.').map(Number)
  const out = [parts[0] * 40 + parts[1]]
  for (let i = 2; i < parts.length; i++) {
    let val = parts[i]
    const enc = [val & 0x7f]
    val >>= 7
    while (val > 0) {
      enc.unshift((val & 0x7f) | 0x80)
      val >>= 7
    }
    out.push(...enc)
  }
  return derTag(0x06, Buffer.from(out))
}
const derUtf8 = (s) => derTag(0x0c, Buffer.from(s, 'utf8'))
const derUtcTime = (date) => {
  const pad = (n) => String(n).padStart(2, '0')
  const str =
    String(date.getUTCFullYear()).slice(-2) +
    pad(date.getUTCMonth() + 1) +
    pad(date.getUTCDate()) +
    pad(date.getUTCHours()) +
    pad(date.getUTCMinutes()) +
    pad(date.getUTCSeconds()) +
    'Z'
  return derTag(0x17, Buffer.from(str, 'ascii'))
}

function ipToBuffer(ip) {
  return Buffer.from(ip.split('.').map(Number))
}

export function ensureDevHttpsCert(lanIps = []) {
  const cacheDir = path.join(process.cwd(), 'node_modules', '.cache', 'velvet-ssl')
  const keyPath = path.join(cacheDir, 'key.pem')
  const certPath = path.join(cacheDir, 'cert.pem')
  const metaPath = path.join(cacheDir, 'ips.json')
  const ipSig = JSON.stringify(lanIps)

  if (fs.existsSync(keyPath) && fs.existsSync(certPath) && fs.existsSync(metaPath)) {
    try {
      if (fs.readFileSync(metaPath, 'utf8') === ipSig) {
        return {
          key: fs.readFileSync(keyPath, 'utf8'),
          cert: fs.readFileSync(certPath, 'utf8'),
        }
      }
    } catch {
      // Regenerate below
    }
  }

  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  })

  const serial = crypto.randomBytes(8)
  serial[0] &= 0x7f

  const now = new Date()
  const nextYear = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000)

  const name = derSeq(derSet(derSeq(derOid('2.5.4.3'), derUtf8('Velvet Local LAN'))))
  const sha256WithRsa = derSeq(derOid('1.2.840.113549.1.1.11'), Buffer.from([0x05, 0x00]))

  const sanEntries = [
    derTag(0x82, Buffer.from('localhost', 'ascii')),
    derTag(0x87, ipToBuffer('127.0.0.1')),
    ...lanIps.map((ip) => derTag(0x87, ipToBuffer(ip))),
  ]
  const sanExt = derSeq(derOid('2.5.29.17'), derOctet(derSeq(...sanEntries)))
  const extensions = derTag(0xa3, derSeq(sanExt))

  const tbs = derSeq(
    derTag(0xa0, derInt(2)), // v3
    derInt(serial),
    sha256WithRsa,
    name,
    derSeq(derUtcTime(now), derUtcTime(nextYear)),
    name,
    publicKey,
    extensions,
  )

  const signer = crypto.createSign('SHA256')
  signer.update(tbs)
  const signature = signer.sign(privateKey)

  const certDer = derSeq(tbs, sha256WithRsa, derBitString(signature))
  const b64 = certDer.toString('base64').match(/.{1,64}/g).join('\n')
  const certPem = `-----BEGIN CERTIFICATE-----\n${b64}\n-----END CERTIFICATE-----\n`

  fs.mkdirSync(cacheDir, { recursive: true })
  fs.writeFileSync(keyPath, privateKey)
  fs.writeFileSync(certPath, certPem)
  fs.writeFileSync(metaPath, ipSig)

  return { key: privateKey, cert: certPem }
}
