/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { useState, type ReactNode } from 'react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Label,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from 'recharts'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { TabMessage } from '@/pages/loans/loans-view/loan-view-components'
import {
  formatAmount,
  useLoanView,
} from '@/pages/loans/loans-view/loan-view-shared'
import { cn } from '@/lib/utils'

import { loanDashboardMetrics, type DashboardLoan } from './dashboard-metrics'

import {
  faChartBar,
  faChartLine,
  faChartPie,
  faCheckCircle,
  faClock,
  faExclamationTriangle,
  faMoneyBillWave,
  faPercent,
  type IconDefinition,
} from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'

const COLORS = {
  repaid: '#10b981',
  overdue: '#ef4444',
  outstanding: '#2563eb',
  principal: '#2563eb',
  interest: '#f59e0b',
}

const MetricCard = ({
  label,
  value,
  icon,
  tone,
  children,
}: {
  label: string
  value: string
  icon: IconDefinition
  tone?: 'success' | 'warning' | 'danger'
  children?: ReactNode
}) => (
  <Card
    className={cn(
      'gap-2 py-4 shadow-none',
      tone === 'danger' && 'border-red-300 dark:border-red-800'
    )}
  >
    <CardContent className="space-y-2 px-4">
      <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>{label}</span>
        <FontAwesomeIcon
          icon={icon}
          className={cn(
            tone === 'success' && 'text-emerald-500',
            tone === 'warning' && 'text-amber-500',
            tone === 'danger' && 'text-red-500'
          )}
        />
      </div>
      <p
        className={cn(
          'text-xl font-semibold tabular-nums',
          tone === 'success' && 'text-emerald-600 dark:text-emerald-400',
          tone === 'warning' && 'text-amber-600 dark:text-amber-400',
          tone === 'danger' && 'text-red-600 dark:text-red-400'
        )}
      >
        {value}
      </p>
      {children}
    </CardContent>
  </Card>
)

/** Two icon buttons that switch a chart between two kinds */
const ChartTypeToggle = <T extends string>({
  value,
  onChange,
  options,
}: {
  value: T
  onChange: (value: T) => void
  options: { value: T; label: string; icon: ReactNode }[]
}) => (
  <ToggleGroup
    type="single"
    value={value}
    onValueChange={v => v && onChange(v as T)}
    className="w-fit rounded-lg border bg-muted/40 p-1"
  >
    {options.map(option => (
      <ToggleGroupItem
        key={option.value}
        value={option.value}
        aria-label={option.label}
        title={option.label}
        className="h-7 rounded-md px-3 data-[state=on]:bg-background data-[state=on]:shadow-sm"
      >
        {option.icon}
      </ToggleGroupItem>
    ))}
  </ToggleGroup>
)

/**
 * Loan account > Dashboard tab: the loan's main figures, its repayment
 * progress and its payment schedule as charts, as in the Angular web app.
 */
const LoansDashboardTab = () => {
  const { loan } = useLoanView()
  const [statusChart, setStatusChart] = useState<'doughnut' | 'pie'>('doughnut')
  const [paymentsChart, setPaymentsChart] = useState<'line' | 'bar'>('line')

  if (!loan) return <TabMessage>Loading...</TabMessage>

  const m = loanDashboardMetrics(loan as DashboardLoan)
  const symbol = loan.currency?.displaySymbol ?? ''
  const money = (value: number) => `${symbol}${formatAmount(value)}`

  const statusData = [
    { key: 'repaid', name: 'Total Repaid', value: m.repaidPercent },
    { key: 'overdue', name: 'Over Due', value: m.overduePercent },
    { key: 'outstanding', name: 'Outstanding', value: m.outstandingPercent },
  ] as const
  const statusConfig: ChartConfig = {
    repaid: { label: 'Total Repaid', color: COLORS.repaid },
    overdue: { label: 'Over Due', color: COLORS.overdue },
    outstanding: { label: 'Outstanding', color: COLORS.outstanding },
  }
  const paymentsConfig: ChartConfig = {
    principal: { label: 'Principal', color: COLORS.principal },
    interest: { label: 'Interest', color: COLORS.interest },
  }

  return (
    <div className="space-y-6">
      <h3 className="text-lg font-semibold">Loan Dashboard</h3>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <MetricCard
          label="Principal Amount"
          value={money(m.principal)}
          icon={faMoneyBillWave}
        />
        <MetricCard
          label="Total Repaid"
          value={money(m.totalRepaid)}
          icon={faCheckCircle}
          tone="success"
        >
          <div
            className="h-1.5 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-label="Repaid"
            aria-valuenow={Math.round(m.repaidPercent)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full bg-emerald-500"
              style={{ width: `${m.repaidPercent}%` }}
            />
          </div>
        </MetricCard>
        <MetricCard
          label="Outstanding Balance"
          value={money(m.outstanding)}
          icon={faClock}
          tone="warning"
        />
        <MetricCard
          label="Interest Charged"
          value={money(m.interestCharged)}
          icon={faPercent}
        />
        <MetricCard
          label="Over Due"
          value={money(m.totalOverdue)}
          icon={faExclamationTriangle}
          tone={m.totalOverdue > 0 ? 'danger' : undefined}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="gap-2 shadow-none">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-base">Repayment Progress</CardTitle>
            <ChartTypeToggle
              value={statusChart}
              onChange={setStatusChart}
              options={[
                {
                  value: 'doughnut',
                  label: 'Ring Chart',
                  icon: (
                    <svg
                      viewBox="0 0 24 24"
                      width="14"
                      height="14"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3.5"
                      aria-hidden="true"
                    >
                      <circle cx="12" cy="12" r="7" />
                    </svg>
                  ),
                },
                {
                  value: 'pie',
                  label: 'Pie Chart',
                  icon: <FontAwesomeIcon icon={faChartPie} />,
                },
              ]}
            />
          </CardHeader>
          <CardContent>
            <ChartContainer
              config={statusConfig}
              className="mx-auto aspect-auto h-[300px] w-full"
            >
              <PieChart>
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      hideLabel
                      nameKey="key"
                      formatter={(value, _name, item) => (
                        <span className="flex w-full justify-between gap-4">
                          <span className="text-muted-foreground">
                            {item.payload?.name}
                          </span>
                          <span className="font-mono tabular-nums">
                            {Number(value).toFixed(1)}%
                          </span>
                        </span>
                      )}
                    />
                  }
                />
                <Pie
                  data={[...statusData]}
                  dataKey="value"
                  nameKey="key"
                  innerRadius={statusChart === 'doughnut' ? '65%' : 0}
                  outerRadius="85%"
                  strokeWidth={0}
                  isAnimationActive={false}
                >
                  {statusData.map(d => (
                    <Cell key={d.key} fill={COLORS[d.key]} />
                  ))}
                  {statusChart === 'doughnut' && (
                    <Label
                      content={({ viewBox }) => {
                        if (!viewBox || !('cx' in viewBox)) return null
                        const { cx, cy } = viewBox
                        return (
                          <text x={cx} y={cy} textAnchor="middle">
                            <tspan
                              x={cx}
                              dy="-0.1em"
                              className="fill-foreground text-2xl font-semibold"
                            >
                              {m.repaidPercent.toFixed(1)}%
                            </tspan>
                            <tspan
                              x={cx}
                              dy="1.6em"
                              className="fill-muted-foreground text-xs font-bold"
                            >
                              REPAID
                            </tspan>
                          </text>
                        )
                      }}
                    />
                  )}
                </Pie>
              </PieChart>
            </ChartContainer>
            {/* legend with each share, as in the Angular web app */}
            <ul className="mt-2 flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm font-medium text-muted-foreground">
              {statusData.map(d => (
                <li key={d.key} className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: COLORS[d.key] }}
                  />
                  {d.name}: {d.value.toFixed(1)}%
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card className="gap-2 shadow-none">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-base">Payment Schedule</CardTitle>
            <ChartTypeToggle
              value={paymentsChart}
              onChange={setPaymentsChart}
              options={[
                {
                  value: 'line',
                  label: 'Line Trend',
                  icon: <FontAwesomeIcon icon={faChartLine} />,
                },
                {
                  value: 'bar',
                  label: 'Bar Chart',
                  icon: <FontAwesomeIcon icon={faChartBar} />,
                },
              ]}
            />
          </CardHeader>
          <CardContent>
            {m.periods.length === 0 ? (
              <TabMessage>No repayment schedule available.</TabMessage>
            ) : (
              <ChartContainer
                config={paymentsConfig}
                className="aspect-auto h-[300px] w-full"
              >
                {paymentsChart === 'bar' ? (
                  <BarChart data={m.periods} margin={{ top: 8 }}>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis
                      dataKey="label"
                      tickLine={false}
                      axisLine={false}
                      minTickGap={8}
                    />
                    <YAxis tickLine={false} axisLine={false} width={56} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <ChartLegend content={<ChartLegendContent />} />
                    <Bar
                      dataKey="principal"
                      stackId="due"
                      fill={COLORS.principal}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="interest"
                      stackId="due"
                      fill={COLORS.interest}
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                ) : (
                  <AreaChart data={m.periods} margin={{ top: 8 }}>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis
                      dataKey="label"
                      tickLine={false}
                      axisLine={false}
                      minTickGap={8}
                    />
                    <YAxis tickLine={false} axisLine={false} width={56} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <ChartLegend content={<ChartLegendContent />} />
                    <Area
                      dataKey="principal"
                      stackId="due"
                      type="monotone"
                      stroke={COLORS.principal}
                      fill={COLORS.principal}
                      fillOpacity={0.15}
                      strokeWidth={2.5}
                      dot={m.periods.length <= 20}
                      isAnimationActive={false}
                    />
                    <Area
                      dataKey="interest"
                      stackId="due"
                      type="monotone"
                      stroke={COLORS.interest}
                      fill={COLORS.interest}
                      fillOpacity={0.12}
                      strokeWidth={2.5}
                      dot={m.periods.length <= 20}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                )}
              </ChartContainer>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

export default LoansDashboardTab
