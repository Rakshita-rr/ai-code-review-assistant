
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
  Legend,
} from 'recharts';

const COLORS = ['#6366f1', '#8b5cf6', '#06b6d4', '#f59e0b'];

function Analytics({ history = [] }) {
  // Reviews grouped by month
  const monthlyData = (() => {
    const months = [];

    for (let i = 5; i >= 0; i--) {
      const date = new Date();
      date.setDate(1);
      date.setMonth(date.getMonth() - i);

      const key = `${date.getFullYear()}-${date.getMonth()}`;

      months.push({
        key,
        month: date.toLocaleString('en-US', { month: 'short' }),
        reviews: 0,
        qualityTotal: 0,
        qualityCount: 0,
      });
    }

    history.forEach((entry) => {
      const date = new Date(entry.createdAt || entry.date);
      if (Number.isNaN(date.getTime())) return;

      const key = `${date.getFullYear()}-${date.getMonth()}`;
      const month = months.find((item) => item.key === key);

      if (month) {
        month.reviews += 1;
        month.qualityTotal += Number(entry.result?.qualityScore) || 0;
        month.qualityCount += 1;
      }
    });

    return months.map((item) => ({
      ...item,
      averageQuality: item.qualityCount
        ? Math.round(item.qualityTotal / item.qualityCount)
        : 0,
    }));
  })();

  // Language distribution
  const languageCounts = {};

  history.forEach((entry) => {
    const language = (
      entry.result?.language || 'Unknown'
    ).toLowerCase();

    languageCounts[language] = (languageCounts[language] || 0) + 1;
  });

  const languageData = Object.entries(languageCounts).map(
    ([name, value]) => ({
      name: name.charAt(0).toUpperCase() + name.slice(1),
      value,
    })
  );

  // Issue severity distribution
  const severityCounts = {
    High: 0,
    Medium: 0,
    Low: 0,
  };

  history.forEach((entry) => {
    const issues = entry.result?.issues || [];

    issues.forEach((issue) => {
      const severity = String(issue.severity || '').toLowerCase();

      if (
        severity.includes('error') ||
        severity.includes('high')
      ) {
        severityCounts.High += 1;
      } else if (
        severity.includes('warning') ||
        severity.includes('medium')
      ) {
        severityCounts.Medium += 1;
      } else {
        severityCounts.Low += 1;
      }
    });
  });

  const severityData = [
    { name: 'High', value: severityCounts.High, color: '#ef4444' },
    { name: 'Medium', value: severityCounts.Medium, color: '#f59e0b' },
    { name: 'Low', value: severityCounts.Low, color: '#10b981' },
  ];

  // Quality score distribution
  const qualityData = [
    { name: '90–100', value: 0 },
    { name: '70–89', value: 0 },
    { name: '50–69', value: 0 },
    { name: 'Below 50', value: 0 },
  ];

  history.forEach((entry) => {
    const score = Number(entry.result?.qualityScore) || 0;

    if (score >= 90) qualityData[0].value += 1;
    else if (score >= 70) qualityData[1].value += 1;
    else if (score >= 50) qualityData[2].value += 1;
    else qualityData[3].value += 1;
  });

  const averageQuality = history.length
    ? Math.round(
        history.reduce(
          (total, entry) =>
            total + (Number(entry.result?.qualityScore) || 0),
          0
        ) / history.length
      )
    : 0;

  const totalIssues = history.reduce(
    (total, entry) =>
      total + (entry.result?.issues?.length || 0),
    0
  );

  return (
    <section className="space-y-6">
      <div>
        <span className="text-xs font-bold uppercase tracking-widest text-indigo-600">
          Performance overview
        </span>
        <h2 className="mt-1 text-2xl font-bold text-slate-900">
          Analytics Dashboard
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Visual insights from your saved code reviews.
        </p>
      </div>

      {/* Analytics summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-semibold text-slate-500">
            Total Reviews
          </p>
          <h3 className="mt-3 text-3xl font-bold text-indigo-600">
            {history.length}
          </h3>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-semibold text-slate-500">
            Average Quality
          </p>
          <h3 className="mt-3 text-3xl font-bold text-emerald-600">
            {averageQuality}%
          </h3>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-semibold text-slate-500">
            Total Issues
          </p>
          <h3 className="mt-3 text-3xl font-bold text-amber-600">
            {totalIssues}
          </h3>
        </div>
      </div>

      {history.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <h3 className="font-bold text-slate-800">
            No analytics data yet
          </h3>
          <p className="mt-2 text-sm text-slate-500">
            Complete a code review to see your analytics charts.
          </p>
        </div>
      ) : (
        <>
          {/* Review activity */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h3 className="mb-5 text-lg font-bold text-slate-900">
              Review Activity
            </h3>

            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={monthlyData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="month" />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="reviews"
                    name="Reviews"
                    stroke="#6366f1"
                    strokeWidth={3}
                    activeDot={{ r: 7 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Quality and language */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h3 className="mb-5 text-lg font-bold text-slate-900">
                Quality Score Distribution
              </h3>

              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={qualityData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Bar
                      dataKey="value"
                      name="Reviews"
                      fill="#8b5cf6"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h3 className="mb-5 text-lg font-bold text-slate-900">
                Programming Language Distribution
              </h3>

              {languageData.length > 0 ? (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={languageData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        outerRadius={95}
                        label
                      >
                        {languageData.map((entry, index) => (
                          <Cell
                            key={entry.name}
                            fill={COLORS[index % COLORS.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="py-20 text-center text-sm text-slate-500">
                  No language data available.
                </p>
              )}
            </div>
          </div>

          {/* Severity */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h3 className="mb-5 text-lg font-bold text-slate-900">
              Issues by Severity
            </h3>

            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={severityData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="name" />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Bar
                    dataKey="value"
                    name="Issues"
                    radius={[6, 6, 0, 0]}
                  >
                    {severityData.map((entry) => (
                      <Cell
                        key={entry.name}
                        fill={entry.color}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

export default Analytics;
