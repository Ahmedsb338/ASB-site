# Known limitations / deferred items (2026-11-10)
- DEFERRED: Leaked-password protection needs Supabase Pro (documented by Supabase); project stays on Free. Server-side minimum length 12 is enforced by accept-invitation and reset-password. Re-evaluate before onboarding real users.
- GPS cannot be proven genuine by any device-based check; server distance/accuracy checks plus a client mock-location refusal are deterrents, not guarantees.
- Attendance policy defaults (accuracy 50 m, check-in opens 60 min before shift, check-out window 240 min) are PROVISIONAL until HR approves them; 'no schedule = no attendance' is an assumption.
- Passkey / SMTP / Edge Function HTTP behaviour / mobile build: never executed in the authoring environment.
- Schedule upload: blank cell = no entry (assumption); any month can be uploaded (assumption); original file not retained; staged rows of expired previews are not purged automatically; reader untested with desktop-Excel-saved files.
- Not implemented yet: attendance corrections and missed-punch handling, leave and approvals, notifications, dashboards, reports/exports, AI analytics, session-revocation UI.
