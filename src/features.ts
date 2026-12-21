import { Bot } from "grammy";
import { registerAnalyticsHandlers } from "./features/analytics";
import { registerPlanningHandlers } from "./features/planning";
import { registerStatsHandlers } from "./features/stats";
import { registerDashboardHandlers } from "./features/dashboard";
import { registerTrendHandlers } from "./features/trend";
import { registerSettingsHandlers } from "./features/settings";
import { registerPaymentsHandlers } from "./features/payments";
import { registerGoalsHandlers } from "./features/goals";
import { registerHealthHandlers } from "./features/health";
import { registerProgressHandlers } from "./features/progress";
import { registerFeedbackHandlers } from "./features/feedback";
import { registerReminderHandlers } from "./features/reminders";
import { registerLoanHandlers } from "./features/loans";
import { registerFeeHandlers } from "./features/fee";

export function registerFeatureHandlers(bot: Bot): void {
  registerAnalyticsHandlers(bot);
  registerPlanningHandlers(bot);
  registerStatsHandlers(bot);
  registerDashboardHandlers(bot);
  registerTrendHandlers(bot);
  registerSettingsHandlers(bot);
  registerPaymentsHandlers(bot);
  registerGoalsHandlers(bot);
  registerHealthHandlers(bot);
  registerProgressHandlers(bot);
  registerFeedbackHandlers(bot);
  registerReminderHandlers(bot);
  registerLoanHandlers(bot);
  registerFeeHandlers(bot);
}
