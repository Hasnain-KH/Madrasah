import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useI18n } from '../context/I18nContext.jsx';
import { EmptyState } from './Ui.jsx';

const palette = ['#22996d', '#3287d8', '#e9a406', '#c32b43', '#7c6bd6', '#64776e'];
const gridStroke = '#e3ebe6';
const axisTick = { fontSize: 11, fill: '#64776e' };
const tooltipStyle = {
  borderRadius: 14,
  border: `1px solid ${gridStroke}`,
  background: '#ffffff',
  boxShadow: '0 18px 38px -20px rgba(13,21,17,.45)',
  fontSize: 12,
  padding: '8px 10px',
};
const legendStyle = { fontSize: 12, color: '#4d5f57', paddingTop: 8 };

const isPositive = (value) => Number.isFinite(Number(value)) && Number(value) > 0;

function hasValues(data, keys) {
  if (!Array.isArray(data)) return false;
  return data.some((row) => keys.some((key) => isPositive(row?.[key])));
}

export function AttendanceBar({ data = [] }) {
  const { t, isUrdu } = useI18n();
  if (!hasValues(data, ['present', 'absent', 'late'])) {
    return <EmptyState title={t('noData')} hint={t('noDataHint')} />;
  }

  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart
        data={data}
        margin={{ top: 8, right: 8, left: isUrdu ? 4 : -12, bottom: 0 }}
        barGap={4}
      >
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
        <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} reversed={isUrdu} />
        <YAxis
          allowDecimals={false}
          tick={axisTick}
          axisLine={false}
          tickLine={false}
          width={34}
          orientation={isUrdu ? 'right' : 'left'}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          cursor={{ fill: 'rgba(34,153,109,.06)' }}
          formatter={(value, name) => [value, t(String(name))]}
        />
        <Legend iconType="circle" wrapperStyle={legendStyle} />
        <Bar dataKey="present" name={t('present')} fill={palette[0]} radius={[6, 6, 0, 0]} maxBarSize={32} />
        <Bar dataKey="absent" name={t('absent')} fill={palette[3]} radius={[6, 6, 0, 0]} maxBarSize={32} />
        <Bar dataKey="late" name={t('late')} fill={palette[2]} radius={[6, 6, 0, 0]} maxBarSize={32} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function PerformanceArea({ data = [] }) {
  const { t, isUrdu } = useI18n();
  if (!hasValues(data, ['average'])) {
    return <EmptyState title={t('noData')} hint={t('noDataHint')} />;
  }

  return (
    <ResponsiveContainer width="100%" height={260}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: isUrdu ? 4 : -12, bottom: 0 }}>
        <defs>
          <linearGradient id="ratingFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={palette[0]} stopOpacity={0.32} />
            <stop offset="100%" stopColor={palette[0]} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
        <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} reversed={isUrdu} />
        <YAxis
          domain={[0, 5]}
          tick={axisTick}
          axisLine={false}
          tickLine={false}
          width={34}
          orientation={isUrdu ? 'right' : 'left'}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          cursor={{ stroke: palette[0], strokeDasharray: '4 4' }}
          formatter={(value) => [value, t('rating')]}
        />
        <Area
          type="monotone"
          dataKey="average"
          name={t('rating')}
          stroke={palette[0]}
          strokeWidth={2.5}
          fill="url(#ratingFill)"
          dot={{ r: 3, fill: palette[0], strokeWidth: 0 }}
          activeDot={{ r: 5, stroke: '#ffffff', strokeWidth: 2 }}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function StatusPie({ data = {} }) {
  const { t } = useI18n();
  const entries = Array.isArray(data)
    ? data.map((item) => [item?.name ?? item?._id ?? '', item?.value ?? item?.count])
    : Object.entries(data || {});
  const chartData = entries
    .filter(([, value]) => isPositive(value))
    .map(([name, value]) => ({
      name: t(String(name)) === String(name) ? String(name).replaceAll('_', ' ') : t(String(name)),
      value: Number(value),
    }));

  if (!chartData.length) return <EmptyState title={t('noData')} hint={t('noDataHint')} />;

  return (
    <ResponsiveContainer width="100%" height={240}>
      <PieChart>
        <Pie
          data={chartData}
          dataKey="value"
          nameKey="name"
          innerRadius={55}
          outerRadius={85}
          paddingAngle={3}
          stroke="#ffffff"
          strokeWidth={2}
        >
          {chartData.map((entry, index) => (
            <Cell key={entry.name} fill={palette[index % palette.length]} />
          ))}
        </Pie>
        <Legend iconType="circle" wrapperStyle={legendStyle} />
        <Tooltip contentStyle={tooltipStyle} />
      </PieChart>
    </ResponsiveContainer>
  );
}

export function MiniBars({ data = [], dataKey = 'value' }) {
  const { t, isUrdu } = useI18n();
  if (!hasValues(data, [dataKey])) {
    return <EmptyState title={t('noData')} hint={t('noDataHint')} />;
  }

  return (
    <ResponsiveContainer width="100%" height={180}>
      <BarChart data={data} margin={{ top: 6, right: 6, left: isUrdu ? 0 : -16, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
        <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} reversed={isUrdu} />
        <YAxis
          allowDecimals={false}
          tick={axisTick}
          axisLine={false}
          tickLine={false}
          width={32}
          orientation={isUrdu ? 'right' : 'left'}
        />
        <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'rgba(34,153,109,.06)' }} />
        <Bar dataKey={dataKey} fill={palette[1]} radius={[6, 6, 0, 0]} maxBarSize={34} />
      </BarChart>
    </ResponsiveContainer>
  );
}
