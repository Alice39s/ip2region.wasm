import node24 from '../../bench/results/linux-x64-node24.json'
import node26 from '../../bench/results/linux-x64-node26.json'
import scale24 from '../../bench/results/scale-node24.json'
import scale26 from '../../bench/results/scale-node26.json'
import repeat24 from '../../bench/results/repeat-node24.json'
import repeat26 from '../../bench/results/repeat-node26.json'
import messages24 from '../../bench/results/messages-node24.json'
import messages26 from '../../bench/results/messages-node26.json'
import browsers from '../../bench/results/browsers.json'
import chromium from '../../bench/results/workers-chromium.json'
import firefox from '../../bench/results/workers-firefox.json'
import webkit from '../../bench/results/workers-webkit.json'
import { Timings, type Measurement } from './timings'
import { revisions, type Revision } from '@/lib/revisions'
import { focus } from './brand'

const names = new Map([
  ['wasm', 'ip2region.wasm'],
  ['cpp', 'C++'],
  ['go', 'Go'],
])
const singleThreadKeys = [
  'wasm',
  'ip2region',
  'ts-ip2region2',
  'ip2region-ts',
  'ip2region.js',
  'cpp',
  'go',
] as const
const parallel = ['wasm', 'shared', 'cpp', 'go']
const sources = Object.fromEntries(revisions.map((entry) => [entry.name, entry]))
function bindingSource(key: string) {
  const name = key === 'private' || key === 'shared' ? 'wasm' : key
  return sources[names.get(name) ?? name]!.source
}
const modes = ['local', 'send', 'collect', 'roundtrip'] as const
const webModes = ['private', 'shared', 'ip2region']
const engines = new Map([
  ['chromium', 'Chromium'],
  ['firefox', 'Firefox'],
  ['webkit', 'WebKit'],
])

// Send only the values that the reader can select. Raw samples remain downloadable.
function summarize({ family, name, workload, firstPassNs, median, p90 }: Measurement) {
  return { family, workload, name: names.get(name) ?? name, firstPassNs, median, p90 }
}

function middle(values: number[]) {
  values.sort((a, b) => a - b)
  return (values[(values.length - 1) >> 1]! + values[values.length >> 1]!) / 2
}

function summarizeWorkers({ engine, results }: typeof chromium) {
  const cases = browsers.results.filter(
    (row) => row.engine === engine && row.name === 'wasm' && row.workload !== 'hot',
  )
  return cases.flatMap(({ family, workload }) => {
    const group = results.filter((row) => row.family === family && row.workload === workload)
    const rows = [1, 4, 8].map((workers) => {
      const values = webModes.map((mode) => {
        const runs = group.filter((row) => row.width === workers && row.mode === mode)
        if (runs.length !== 3 || new Set(runs.map((row) => row.trial)).size !== 3) {
          throw new Error(
            `Expected three ${engine} trials for IPv${family} ${workload} × ${workers}`,
          )
        }
        return {
          throughput: middle(runs.map((run) => run.mps)),
          aggregate: middle(
            runs.map(
              ({ completed, samples }) =>
                completed / samples.slice(1).reduce((ms, sample) => ms + sample.ms, 0) / 1000,
            ),
          ),
          setup: middle(runs.map((run) => run.setupMs)),
        }
      })
      return { family, workload, workers, values }
    })
    const baseline = rows[0]!.values
    return rows.map((row) => ({
      ...row,
      values: row.values.map((v, i) => ({ ...v, speedup: v.throughput / baseline[i]!.throughput })),
    }))
  })
}

function summarizeMessages({ results, widths }: typeof messages24) {
  return results.flatMap(({ family, workload, records }) =>
    widths.map((workers) => {
      const runs = records.filter((row) => row.workers === workers)
      if (runs.length !== 6 || new Set(runs.map((row) => row.trial)).size !== 6) {
        throw new Error(`Expected six message trials for IPv${family} ${workload} × ${workers}`)
      }
      const values = modes.map((mode) => {
        const samples = runs.map((row) => row.summary[mode])
        return {
          throughput: middle(samples.map((row) => row.lookupsPerSecond)) / 1e6,
          latency: middle(samples.map((row) => row.p90BatchMs)),
          cpu: middle(samples.map((row) => row.cpuUsPerLookup)),
        }
      })
      return { family, workload, workers, values }
    }),
  )
}

function summarizeScaling(cases: Measurement[], results: typeof scale24.results) {
  const inputs = cases.filter((row) => row.name === 'wasm')
  const sizes = [...new Set(results.map((row) => row.workers))].sort((a, b) => a - b)
  if (sizes[0] !== 1) throw new Error('Speedup requires a single-worker baseline')
  return inputs.flatMap(({ family, workload }) => {
    const group = results.filter((row) => row.family === family && row.workload === workload)
    const rows = sizes.map((workers) => {
      const pool = group.filter((row) => row.workers === workers)
      const totals = pool.map(({ warmup, samples }) =>
        samples.reduce((count, sample) => count + sample.count, warmup.count),
      )
      if (new Set(totals).size !== 1) {
        throw new Error(`Inconsistent query counts for IPv${family} ${workload} × ${workers}`)
      }
      const values = parallel.map((name) => {
        const runs = pool.filter((row) => row.name === name)
        if (runs.length !== 4 || new Set(runs.map((row) => row.trial)).size !== 4) {
          throw new Error(`Expected four trials for IPv${family} ${workload} ${name} × ${workers}`)
        }
        const median = (read: (run: (typeof runs)[number]) => number) => middle(runs.map(read))
        return {
          rate: median((run) => run.median),
          aggregate: median(({ samples }) => {
            const count = samples.reduce((total, sample) => total + sample.count, 0)
            const ns = samples.reduce((total, sample) => total + sample.ns, 0)
            return (count * 1000) / ns
          }),
          memory: median((run) => run.peakKiB) / 1024,
          setup: median((run) => run.setupUs) / 1000,
          elapsed:
            median(({ setupUs, warmup, samples }) =>
              samples.reduce((ns, sample) => ns + sample.ns, setupUs * 1000 + warmup.ns),
            ) / 1e6,
        }
      })
      return { workers, completed: totals[0]!, values }
    })
    const baseline = rows[0]!.values
    return rows.map(({ workers, completed, values }) => ({
      family,
      workload,
      workers,
      completed,
      values: values.map(({ rate, aggregate, memory, setup, elapsed }, index) => ({
        throughput: rate / 1e6,
        aggregate,
        speedup: rate / baseline[index]!.rate,
        memory,
        setup,
        elapsed,
      })),
    }))
  })
}

const implementations = ['wasm', 'cpp', 'go']

function singleCore(repeat: typeof repeat26, family: number, workload: string) {
  return implementations.map((name) => {
    const runs = repeat.results.filter(
      (row) => row.family === family && row.workload === workload && row.name === name,
    )
    if (runs.length !== 12 || new Set(runs.map((row) => row.trial)).size !== 12) {
      throw new Error(`Expected twelve trials for ${name} IPv${family} ${workload}`)
    }
    return 1e9 / middle(runs.map((row) => row.median))
  })
}

export type BindingKind = 'wasm' | 'official-ts' | 'third-party-ts' | 'official-native'

export interface HomepageBinding extends Revision {
  key: string
  kind: BindingKind
}

const bindingKinds: Record<string, BindingKind> = {
  wasm: 'wasm',
  'ip2region.js': 'official-ts',
  ip2region: 'third-party-ts',
  'ip2region-ts': 'third-party-ts',
  'ts-ip2region2': 'third-party-ts',
  cpp: 'official-native',
  go: 'official-native',
}

export function homepageBenchmarks() {
  const systems = [
    { report: node26, scale: scale26, repeat: repeat26, host: 'node26' },
    { report: node24, scale: scale24, repeat: repeat24, host: 'node24' },
  ].map(({ report, scale, repeat, host }) => {
    for (const key of ['node', 'cpu', 'wasm'] as const) {
      if (report[key] !== scale[key] || report[key] !== repeat[key]) {
        throw new Error('Inconsistent benchmark reports for ' + host)
      }
    }
    const rows = summarizeScaling(report.results, scale.results).map(
      ({ family, workload, workers, values }) => ({
        family,
        workload,
        workers,
        rates:
          workers === 1
            ? singleCore(repeat, family, workload)
            : implementations.map((name) => {
                const index = parallel.indexOf(name === 'wasm' ? 'shared' : name)
                return values[index]!.throughput * 1e6
              }),
      }),
    )
    const singleThread = [4, 6].flatMap((family) =>
      ['uniform', 'ranges', 'hot'].map((workload) => {
        const entries = report.results
          .filter((row) => row.family === family && row.workload === workload)
          .map((row) => ({
            key: row.name,
            rate: 1e9 / row.median,
            medianNs: row.median,
          }))
        return { family, workload, entries }
      }),
    )
    return { host, cpu: report.cpu, node: report.node, rows, singleThread }
  })
  const comparisons = systems.flatMap((system) => system.rows)
  const leading = comparisons.filter(({ rates }) => rates[0]! > Math.max(...rates.slice(1)))
  const tsComparisons = systems.flatMap((system) => system.singleThread)
  const tsLeading = tsComparisons.filter(({ entries }) => {
    const wasm = entries.find((entry) => entry.key === 'wasm')!
    const tsCompetitors = entries.filter(
      (entry) =>
        bindingKinds[entry.key] === 'official-ts' || bindingKinds[entry.key] === 'third-party-ts',
    )
    return wasm.rate > Math.max(...tsCompetitors.map((entry) => entry.rate))
  })
  const bindings: HomepageBinding[] = singleThreadKeys.map((key) => ({
    ...sources[names.get(key) ?? key]!,
    key,
    kind: bindingKinds[key]!,
  }))
  return {
    systems,
    bindings,
    leading: leading.length,
    total: comparisons.length,
    tsLeading: tsLeading.length,
    tsTotal: tsComparisons.length,
  }
}

export function Benchmarks({ locale }: { locale: string }) {
  if (
    node24.wasm !== node26.wasm ||
    node24.wasm !== browsers.wasm ||
    node24.wasm !== scale24.wasm ||
    node26.wasm !== scale26.wasm ||
    scale24.sharedWasm !== scale26.sharedWasm
  ) {
    throw new Error('Benchmark reports describe different kernels')
  }
  const privateWasm = locale === 'zh' ? 'Wasm 独立' : 'Private Wasm'
  const labels = new Map([
    ...names,
    ['wasm', privateWasm],
    ['private', privateWasm],
    ['ip2region', 'ip2region'],
    ['shared', locale === 'zh' ? 'Wasm 共享' : 'Shared Wasm'],
  ])
  const hosts = [
    { report: node24, scale: scale24, messages: messages24, host: 'node24' },
    { report: node26, scale: scale26, messages: messages26, host: 'node26' },
  ]
  const systems = [
    ...hosts.map(({ report, scale, messages, host }) => {
      for (const key of ['cpu', 'node', 'wasm', 'sharedWasm'] as const) {
        if (scale[key] !== messages[key] || (key !== 'sharedWasm' && report[key] !== scale[key])) {
          throw new Error(`Parallel benchmark for ${host} has a different ${key}`)
        }
      }
      return {
        label: 'Node.js ' + report.node,
        cpu: report.cpu,
        file: `/benchmarks/linux-x64-${host}.json`,
        rows: report.results.map(summarize),
        pools: {
          scaling: {
            file: `/benchmarks/scale-${host}.json`,
            names: parallel.map((name) => labels.get(name)!),
            links: parallel.map(bindingSource),
            rows: summarizeScaling(report.results, scale.results),
          },
          messages: {
            file: `/benchmarks/messages-${host}.json`,
            names:
              locale === 'zh'
                ? ['只计数', '发送地址', '传回结果', '双向传输']
                : ['Count only', 'Send IPs', 'Return rows', 'Both'],
            rows: summarizeMessages(messages),
          },
        },
      }
    }),
    ...[chromium, firefox, webkit].map((workers) => {
      const { engine, version } = workers
      if (
        workers.wasm !== browsers.wasm ||
        workers.sharedWasm !== scale26.sharedWasm ||
        browsers.engines[engine as keyof typeof browsers.engines] !== version
      ) {
        throw new Error(`Worker and single-threaded results differ for ${engine}`)
      }
      return {
        label: engines.get(engine) + ' ' + version,
        cpu: browsers.cpu,
        file: '/benchmarks/browsers.json',
        rows: browsers.results.filter((row) => row.engine === engine).map(summarize),
        web: {
          file: `/benchmarks/workers-${engine}.json`,
          names: webModes.map((name) => labels.get(name)!),
          links: webModes.map(bindingSource),
          rows: summarizeWorkers(workers),
        },
      }
    }),
  ]
  const zh = locale === 'zh'
  const link = focus + ' text-fd-primary underline-offset-4 hover:underline'
  return (
    <>
      <Timings locale={locale} systems={systems} sources={sources} />
      <section className="not-prose mb-8" aria-labelledby="versions">
        <h2 id="versions" className="scroll-mt-24">
          {zh ? '参测版本' : 'Source revisions'}
        </h2>
        <p className="mt-3 text-sm leading-6">
          {zh
            ? 'C++ 和 Go 均为 ip2region 官方绑定，使用上游 v3.19.0 之后第 55 次提交的源码。版本链接列出与标签之间的差异，提交链接指向实测代码。'
            : 'C++ and Go use the official ip2region bindings, 55 commits past v3.19.0. The version links show the changes since that tag. Commit links identify the tested source.'}
        </p>
        <dl className="mt-4 divide-y border-y text-sm" data-revisions>
          {revisions.map(({ name, official, source, version, versionUrl, commit, commitUrl }) => (
            <div
              key={name}
              className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2"
            >
              <dt>
                <a href={source} className={link + ' underline hover:decoration-2'}>
                  {name}
                </a>
                {official && (
                  <span className="ml-2 text-xs text-fd-muted-foreground">
                    {zh ? '官方绑定' : 'Official binding'}
                  </span>
                )}
              </dt>
              <dd className="flex gap-4 font-mono text-[0.8125rem]">
                <a className={link} href={versionUrl}>
                  {version}
                </a>
                <a className={link} href={commitUrl} title={commit}>
                  {commit.slice(0, 8) || (zh ? '记录' : 'History')}
                </a>
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  )
}
