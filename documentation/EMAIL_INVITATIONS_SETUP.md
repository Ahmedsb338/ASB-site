# Invitation emails through Gmail (owner action required)
Edge Function `invite-user` sends invitations over Gmail SMTP (smtp.gmail.com:465). Secrets cannot be set by the assistant; set them yourself.
1. Use a dedicated Gmail account for the company. Turn on 2-Step Verification, then create an **App Password** (Google Account -> Security -> App passwords).
2. Supabase Dashboard -> Edge Functions -> Secrets (or `supabase secrets set --project-ref ksxyvuxjnrmyyigwdbdh ...`):
   - `GMAIL_USER` = the Gmail address
   - `GMAIL_APP_PASSWORD` = the 16-character app password
   - `APP_INVITE_URL` = link that opens the app's accept screen, e.g. `asbworkforce://auth/accept-invite`
3. Until all three exist the function answers `email_delivery: "not_configured"` and nothing is sent.
Limits: Gmail caps sending (roughly 500 recipients/day for personal accounts) and custom-scheme links are often not clickable in Gmail, so each email also carries the invitation code, which the app's accept screen accepts by paste. A hosted https link that redirects into the app is the recommended follow-up.
Status: SMTP delivery code DEPLOYED but NOT EXECUTED (no credentials, no network).
