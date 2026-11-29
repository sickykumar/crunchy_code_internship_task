export function createMetricsTracker() {
  let totalRequests = 0;
  let error5xxCount = 0;

  function middleware(req, res, next) {
    totalRequests += 1;
    res.on('finish', () => {
      if (res.statusCode >= 500) {
        error5xxCount += 1;
      }
    });
    next();
  }

  function snapshot() {
    const errorRatePercent =
      totalRequests === 0
        ? 0
        : Math.round((error5xxCount / totalRequests) * 10000) / 100;

    return {
      totalRequests,
      error5xxCount,
      errorRatePercent,
      uptimeSeconds: Math.round(process.uptime() * 100) / 100,
    };
  }

  return { middleware, snapshot };
}
