# DAWRA TN — API Reference

Base URL: `http://127.0.0.1:4000` (development: `http://localhost:5173` proxies `/api` here)

All endpoints are JSON. Protected routes expect:

```
Authorization: Bearer <token>     # from POST /api/auth/login
```

**Roles** — `admin` > `manager` > `operator`. Marked below as *auth* (any
logged-in user), *manager* (manager or admin), or *admin*.

**Honesty rules that apply to every response**

- Savings, distance and duration figures derived from the road model are
  labelled `estimate` or `source: road_model` — they are not measurements.
- Predictions state their `source`: `ai_service` (live scikit-learn model)
  or `heuristic-fallback-v1` (labelled offline fallback, thresholds
  0.35 / 0.65).
- Workspace figures are computed live from the application database; derived savings are labelled estimates.

---

## Health & config

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/health` | public | Server status, uptime, version |
| GET | `/api/config` | public | Public config: maps mode (`google` / `demo`), whether a `GOOGLE_MAPS_API_KEY` is set, AI mode |

## Auth & users

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/api/auth/login` | public | `{ email, password }` → `{ token, user }` |
| POST | `/api/auth/register` | public | Create business + admin user (one workspace per business) |
| GET | `/api/auth/me` | auth | Current user + role + workspace |
| POST | `/api/auth/change-password` | auth | `{ current_password, new_password }` |
| PATCH | `/api/auth/profile` | auth | Update display name |
| GET | `/api/users` | manager | List workspace users |
| POST | `/api/users` | admin | Invite/create user |
| PATCH | `/api/users/:id` | admin | Change role, name, active flag |
| DELETE | `/api/users/:id` | admin | Deactivate user |

## Dashboard

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/dashboard/summary` | auth | KPIs: totals, on-time %, delayed, risk counts, distance-saved estimate, status/risk splits, 8-week trend, savings breakdown with `disclaimer` |
| GET | `/api/dashboard/activity` | auth | Recent order/route/prediction events (`kind`, `ref`, `label`, `status`, `at`) |

## Orders (module 3)

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/orders` | auth | Filterable list: `status`, `risk`, `district`, `search`, `sort`, `page`, `page_size` |
| GET | `/api/orders/stats` | auth | Counts by status for the list header |
| POST | `/api/orders` | manager | Create order (customer, address, promise window, items…) |
| GET | `/api/orders/:id` | auth | Full order + customer + prediction + route/stops + events |
| PATCH | `/api/orders/:id` | manager | Edit fields |
| POST | `/api/orders/:id/status` | auth | Controlled workflow: `pending → scheduled → in_progress → delivered` (also `delayed`, `cancelled`) — operator-scoped |
| DELETE | `/api/orders/:id` | manager | Remove order |

## AI delay prediction (module 4)

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/predictions/status` | auth | Live model reachable? metrics, trained-at, fallback info |
| GET | `/api/predictions/model` | auth | Model info card (algorithm, metrics, feature names) |
| GET | `/api/predictions/eda` | auth | Dataset analysis figures from the Python service |
| POST | `/api/predictions/predict` | auth | What-if: order attributes → probability, risk band, top factors, `source` |
| GET | `/api/predictions` | auth | Stored prediction log (filterable, paged) |
| GET | `/api/predictions/latest` | auth | Latest prediction per open order |
| POST | `/api/predictions/order/:id` | manager | Score one order and persist |
| POST | `/api/predictions/backfill` | manager | Score all open orders in one run |
| GET | `/api/predictions/insights` | auth | Aggregate risk distribution + dominant factors (describes what the model was asked, not audited outcomes) |

## Route optimisation (module 5)

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/routes/candidates` | auth | Orders eligible as stops (has coordinates, not yet routed) |
| POST | `/api/routes/optimize` | manager | `{ origin, stops[], method, route_date, persist }` → comparison (manual vs optimised), sequence, savings (estimate). `method`: `auto` \| `brute_force` \| `nearest_neighbour` \| `two_opt` |
| GET | `/api/routes` | auth | Saved routes list |
| GET | `/api/routes/:id` | auth | Route + ordered stops |
| PATCH | `/api/routes/:id` | manager | Reorder metadata / date |
| PATCH | `/api/routes/:id/stops/:stopId` | auth | Move stop in sequence (manual adjust) |
| DELETE | `/api/routes/:id` | manager | Delete route |
| POST | `/api/routes/benchmark` | manager | Run all three algorithms on the same input and return the comparison table |

Algorithm (independent of the ML model): nearest-neighbour construction →
2-opt improvement → exact brute force when n ≤ 8 (falls back to 2-opt above).

## Scheduling (module 6)

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/schedule` | auth | Deliveries for `?date=` with operator assignments |
| GET | `/api/schedule/week` | auth | 7-day load overview |
| GET | `/api/schedule/conflicts` | auth | Capacity / double-booking warnings |
| POST | `/api/schedule/assign` | manager | Assign delivery → operator (+ optional route) |
| DELETE | `/api/schedule/:deliveryId` | manager | Unassign |
| POST | `/api/schedule/suggest` | manager | Rule-based assignment suggestions (load + capacity aware) |

## Tracking (module 7)

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/tracking/overview` | auth | Today's active, delivered, delayed sets |
| GET | `/api/tracking/mine` | auth | Operator's own run (role-scoped) |
| GET | `/api/tracking/history` | auth | Completed deliveries |
| GET | `/api/tracking/events` | auth | Event feed (`?limit=`) |
| POST | `/api/tracking/:orderId/status` | auth | Status transition with timestamped event append |

## Historical data (module 8)

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/history` | auth | Paged historical rows (filters: year, month, district, outcome) |
| GET | `/api/history/stats` | desc | Overview: row counts, date range, delay rate, district/outcome splits, before/after cleaning |
| POST | `/api/history/validate` | manager | Validate a CSV payload without writing |
| POST | `/api/history/import` | manager | Import CSV → row-level report (accepted / rejected + reasons) |
| POST | `/api/history/clean` | manager | Apply cleaning rules (dupes, impossible values) → report |
| GET | `/api/history/export` | auth | CSV export |
| DELETE | `/api/history` | manager | Clear workspace history |

## Analytics (module 9)

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/analytics/overview` | auth | Success rate, duration and distance distributions, monthly trend, district ranking |
| GET | `/api/analytics/kpis` | auth | Headline KPI block for the page |
| GET | `/api/analytics/dataset` | auth | Dataset summary for charts |

## Admin, business & project (module 1)

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/business` | auth | Workspace profile + counts |
| PATCH | `/api/business` | manager | Update profile |
| GET | `/api/settings` | auth | Workspace settings |
| PUT | `/api/settings` | manager | Update settings |
| GET | `/api/notifications` | auth | Notification feed |
| POST | `/api/notifications/:id/read` | auth | Mark one read |
| POST | `/api/notifications/read-all` | auth | Mark all read |
| GET | `/api/pitstops` | auth | Four pitstops + items + progress (**Dawra Development Journey**) |
| PATCH | `/api/pitstops/:id` | admin | Update pitstop status/progress |
| PATCH | `/api/pitstops/:id/items/:itemId` | admin | Update item status |

---

## Error shape

```json
{ "error": "message", "code": "OPTIONAL_CODE" }
```

| HTTP | Meaning |
|---|---|
| 400 | Validation / bad request |
| 401 | Missing or invalid token |
| 403 | Role not sufficient (e.g. operator editing methodology data) |
| 404 | Not found |
| 409 | Conflict (duplicate reference, unique constraint) |
| 500 | Server error (details in server log, never leaked to client) |

## AI service (internal, port 5001)

The backend proxies these through `aiClient.js`; they are not exposed to the
browser directly.

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Liveness |
| GET | `/model/info` | Algorithm, metrics, features, trained-at |
| GET | `/eda` | Dataset analysis figures |
| POST | `/predict` | Score one row |
| POST | `/predict/batch` | Score many rows |
| POST | `/retrain` | Retrain from the cleaned CSV |

If the service is unreachable the backend answers with
`source: "heuristic-fallback-v1"` — the UI always displays which source
produced a score.
