# ASB Workforce

Single-company workforce management built with Expo/React Native, TypeScript, and Supabase. The responsive browser application lives in `web/` and integrates with the same Supabase project.

- Mobile setup and implementation status: `mobile-app/` and `reports/SYSTEM_IMPLEMENTATION_REPORT.md`.
- Web architecture audit and compatibility matrix: `documentation/WEB_ARCHITECTURE_AUDIT.md`.
- Supabase schema/RPC/Edge Functions: `database/supabase/`.
- Supplied environment template: `.env.example` (mobile) and `web/.env.example` (web hosting configuration reference).

## Run the web application locally

```sh
cd web
npm run dev
```

Open `http://localhost:4173`. To configure another Supabase project, copy `web/.env.example` to `web/.env` and set its public URL and anon/publishable key. `npm run build` reads those variables (or matching shell environment variables) and emits `config.js`. The checked-in configuration has only the public key; never add a service-role key. To build the static web output:

```sh
cd web
npm run build
```

Static files are written to `web/dist/`. Never put a service-role key in browser configuration. Authenticated routes and data are still enforced by Supabase RLS, RPC authorization, and Edge Functions. The current web application is a working implementation in progress, not production-ready; remaining modules and verification limits are listed in the web audit.
