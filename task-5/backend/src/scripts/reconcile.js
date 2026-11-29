import 'dotenv/config';
import { getConfig } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../lib/db.js';
import { OrderModel } from '../modules/payments/order.model.js';
import { reconcileOrders } from '../modules/payments/reconcile.service.js';
import { stripeGateway } from '../modules/payments/stripe.gateway.js';

async function main() {
  const config = getConfig();
  await connectDatabase(config.MONGODB_URI);

  try {
    const dbDocs = await OrderModel.find().exec();
    const dbOrders = dbDocs.map((d) => d.toJSON());
    const gatewayIntents = await stripeGateway.listRecentPaymentIntents(100);

    const report = reconcileOrders({ dbOrders, gatewayIntents });
    console.log(JSON.stringify(report, null, 2));

    process.exitCode = report.isClean ? 0 : 1;
  } finally {
    await disconnectDatabase();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
