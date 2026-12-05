# Next milestones

## 1. Live routing validation

Configure a user-owned TomTom key. Verify supported locations, route geometry, ETA behavior, rejected/expired key behavior and quota limits. Record provider latency and failure rates. Add ongoing recalculation only with a defined refresh/billing policy; current route views are timestamped snapshots.

## 2. Actual AI/ML contribution

Agree with the project guide on a measurable research question, such as predicting pickup travel time better than the distance baseline. Collect permissioned, de-identified trips with departure time, road distance, provider traffic features, actual pickup arrival time and relevant operating conditions. Do not use names, phone numbers or raw notes as model features.

Split data chronologically into training, validation and held-out test sets. Compare a simple baseline, a regression model and a suitable tree model using MAE and percentile error. Prevent leakage from post-arrival information. Report dataset size, geography, time span, missingness and limitations. Do not invent an accuracy percentage or call synthetic-data evaluation real-world performance.

Integrate the evaluated model behind a versioned ETA interface only after establishing how uncertainty, provider failures and distribution shifts are handled. Keep human review of clinical suitability. Current heuristic dispatch is the working baseline for this evaluation, not the final trained AI claim.

## 3. Product completeness

Password reset, verified phone/OTP, driver rejection/reassignment, manual assignment review, hospital specialty matching under human control, paginated history, exports, richer audit history and accessible notifications. Dispatch waiting cases with an explicit background worker and notifications with durable retries.

## 4. Deployment and reliability

User-approved hosting, managed MySQL, HTTPS, backups, secrets management, privacy/retention decisions, real organizational authorization and monitoring. Replace single-process sessions/rate limiting if running multiple replicas. Move routing calls outside coarse database locks with atomic revalidation. Load-test dispatch contention and provider outages.

No deployment, paid account, messaging subscription, real hospital integration or live emergency dispatch has been created by this first implementation.
