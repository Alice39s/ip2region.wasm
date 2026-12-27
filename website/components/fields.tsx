import { parseRegion } from '../../dist/region.mjs'

const zh = ['国家或地区', '省 / 州', '城市', '运营商', '国家代码']
const en = ['Country or region', 'Province', 'City', 'ISP', 'Country code']

export function Fields({ raw, locale }: { raw: string; locale: string }) {
  if (raw.split('|').length !== 5) return null
  const region = parseRegion(raw)
  const labels = locale === 'zh' ? zh : en
  const values = [region.country, region.province, region.city, region.isp, region.countryCode]

  return (
    <details className="mt-4 border-y" open>
      <summary className="cursor-pointer py-3 text-sm font-medium hover:text-fd-primary">
        {locale === 'zh' ? '按默认字段查看' : 'View with the default schema'}
      </summary>
      <dl className="grid gap-x-4 gap-y-3 pb-4 sm:grid-cols-3 xl:grid-cols-5">
        {labels.map((label, index) => (
          <div key={label} className="flex min-w-0 flex-wrap justify-between gap-x-2 sm:block">
            <dt className="text-sm text-fd-muted-foreground">{label}</dt>
            <dd className="wrap-anywhere">{values[index]}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}
