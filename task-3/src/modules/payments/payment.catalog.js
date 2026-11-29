export const PLANS = {
  PRO_MONTHLY: {
    id: 'PRO_MONTHLY',
    name: 'TaskFlow Pro (Monthly)',
    amount: 999, // $9.99 in cents
    currency: 'usd',
  },
  PRO_YEARLY: {
    id: 'PRO_YEARLY',
    name: 'TaskFlow Pro (Yearly)',
    amount: 9900, // $99.00 in cents
    currency: 'usd',
  },
};

export function getPlanOrThrow(planId) {
  const plan = PLANS[planId];
  if (!plan) {
    return null;
  }
  return plan;
}
