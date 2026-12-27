/** Fields in the five-column datasets distributed with upstream ip2region. */
export interface Region {
  readonly country: string
  readonly province: string
  readonly city: string
  readonly isp: string
  readonly countryCode: string
}

/** Preserve empty strings, "0" and "Reserved". Custom schemas should use the raw result. */
export function parseRegion(raw: string): Region {
  const fields = raw.split('|')
  if (fields.length !== 5) throw new TypeError('Expected five pipe-separated region fields')
  return {
    country: fields[0]!,
    province: fields[1]!,
    city: fields[2]!,
    isp: fields[3]!,
    countryCode: fields[4]!,
  }
}
