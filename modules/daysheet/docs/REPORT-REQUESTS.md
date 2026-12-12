# Report requests for the Connector agent

What the Daysheet asked the gateway for, in **MULLET156/opendental-claude**:

| Request | State |
|---|---|
| [#19 daysheet_goals](https://github.com/MULLET156/opendental-claude/issues/19) | **Released** in gateway v0.19.0 (2026-11-30) |
| [#20 more columns](https://github.com/MULLET156/opendental-claude/issues/20) | **Released** in gateway v0.19.0 (2026-11-30) |
| [#38 ProvHyg in daysheet](https://github.com/MULLET156/opendental-claude/issues/38) | **Released** in gateway v0.23.1 (2026-11-30) |

The shared demo Open Dental (opendental-claude #42, `npm run demo`) answers all of them with an invented practice; the Daysheet hides what a gateway doesn't send. For a new request, the Connector adds demo answers too (PLAN.md rule 8). The requests as filed are below, for reference.

---

## Report request: daysheet_goals

**What it's for:** the goal cards on the Daysheet's Today page (office plus each provider on the schedule).

**Input:** `date` (required).

**Output, one row per provider with a schedule or scheduled work that day:**

| Column | Meaning |
|---|---|
| `ProvNum` | provider |
| `Provider` | provider Abbr |
| `IsHygienist` | `provider.IsSecondary` |
| `HourlyGoal` | `provider.HourlyProdGoalAmt` |
| `Hours` | that provider's scheduled hours that day (provider schedule rows, `SchedType = 1`, StopTime − StartTime) |
| `Goal` | `HourlyGoal × Hours`, rounded to cents |
| `ScheduledProduction` | office fees (`ProcFee × (UnitQty + BaseUnits)`) of procedures with that ProvNum attached to that day's Scheduled and Complete appointments |

Please add it to the `daysheet` preset.

---

## Report request: more columns on daysheet and insurance_remaining

Both reports already compute these, but the `columns` list trims them before they leave the gateway.

**daysheet**, add:

| Column | Meaning |
|---|---|
| `ScheduledFee` | already in the SQL: production of the procedures on the appointment |
| `ProvNum`, `OpNum` | already in the SQL |
| `OpOrder` | `operatory.ItemOrder` (for the appointment book's column order) |
| `Age` | whole years on the appointment date, from `patient.Birthdate` (null if no birthdate). Age only, no birthdate. |
| `ProcDescript` | `appointment.ProcDescript` (the short procedure description Open Dental shows on the appointment) |

**insurance_remaining**, add `AnnualMax`, `Used` and `BenefitYearStart` (all already in the SQL), so the Daysheet can draw "$932 of $2,000 left". Note for service-year plans: the benefit-year window already follows `MonthRenew`; please keep that.

No new patient fields beyond Age.
