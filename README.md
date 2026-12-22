# SAU Mess special dinner administration

Use Node 24, npm ci, npm test and npm run build. Cloudflare Pages serves dist. Deploy the admin application separately from the public form. The default allowed admin origin is https://admin.saumess.in. Set DINNER_ADMIN_ORIGIN in Supabase to the exact HTTPS origin without a trailing slash if different. Use a separate staging project and test inbox before release.

## Configuration

- Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY for the Pages build. VITE_SUPABASE_ANON_KEY is a legacy fallback. Never put server secrets into Vite.
- Apply the two dinner migrations from the web project before the admin migration. The connected project already has all three. Do not run legacy card SQL.
- Deploy dinner-admin with JWT verification enabled. It additionally verifies the user with Auth and checks the active operator role on each request.
- Provision a dedicated, confirmed admin through Supabase Auth. Copy its verified user UUID into dinner_operators.user_id with role admin and active true. Do not grant this role to every new user. Keep public signups disabled if not needed. Deactivate the operator and revoke sessions when access ends.
- Configure DINNER_PASS_SECRET as a securely generated high-entropy server secret of at least 32 random bytes, encoded as hex. Keep it stable across all deployments until passes expire. Rotation breaks reproduction of the original pass. Configure RESEND_API_KEY and DINNER_FROM only after approving Resend and verifying the sender. Store all three as Supabase function secrets. No email is sent by deployment.
- Verify the receiving UPI in dinner_events and in the web project before opening registration. Each switch is independent. Keep scanning off until the scanner is tested.

## Operations

Check identity and the subscriber roster. For a paid booking, compare the amount and UPI reference against settled bank credit. Treat receipt files as untrusted and scan them before opening. Approving records a pass hash. Send pass is a separate action. A successful send means provider acceptance. Check the provider for delivery or bounce status. If a submission times out, reconcile provider activity with dinner_mail_log before retrying. Resend uses the original registered email and reproduces the same unused pass. A close action dismisses a request without sending. Scanner input is the complete SAU1. token, hashed with SHA-256 as lowercase hex server-side before dinner_redeem. Never log raw tokens.

The XLSX file includes the currently filtered records and personal data. Restrict exports to authorized committee members. The dashboard uses memory-only sessions. Refresh the data with the in-app button. Reloading the browser requires another login.

## Staging checklist

Check an unauthorized account and an active operator, a free and paid review, receipt downloads, rejection, an email to a controlled inbox and the original attachment on resend. Test concurrent scans, the wrong counter, and used-pass refusal before enabling student access.
