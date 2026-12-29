---
title: Setting up SLA
summary: Business hours, holidays and targets for each company.
category: sla
order: 2
roles: ADMIN
keywords: sla settings, business hours, holidays, targets, 24/7, time zone, turn on
---

Open **Companies** and choose **SLA** on the company. Each company has its own settings, in its own time zone.

1. Tick **SLA is on: new tickets are counted**.
2. Under **Business hours**, tick the working days and set **Opens** and **Closes**. They start as Monday to Friday, 9:00 to 18:00.
3. Under **Targets**, set **First response** and **Resolution** for each priority, in hours or days, and choose **Business hours** or **24/7**.
4. Choose **Save**.

## Starting targets

| Priority | First response | Resolution |
| --- | --- | --- |
| Critical | 1 hour | 8 hours |
| High | 4 hours | 24 hours |
| Medium | 8 hours | 3 days |
| Low | 24 hours | 5 days |

Hours are working hours. A day is one working day, or 24 hours on a 24/7 clock.

## Holidays

Fill in **Date** and **Holiday** and choose **Add holiday**. Nothing counts on those days for priorities that follow business hours.

## What a change affects

- Tickets that already existed when SLA was turned on have none.
- Turning SLA off hides it. Tickets created while it is off never get it.
- New targets, hours and holidays apply to clocks still running. Stopped clocks keep their result.
