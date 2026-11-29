# Maxx ERP: foundation

## Fresh Supabase project? Use one file
`supabase/00_full_setup.sql` contains everything from every file in this folder, already combined in the
correct order, for a brand new/empty Supabase project. Paste its entire contents into one SQL Editor query
and run it once — no more running files one by one or hitting "missing group/column" errors from a skipped
step. It ends by re-applying the table grants as a safety net.
Use the individual files (like `capital.sql`, `jewellery.sql`, etc.) only when you need to apply ONE new
change to a project that is already running, not for a fresh setup.

## Setup (about 10 minutes, all free)
**Run `supabase/000_grants.sql` first, before anything else**, and again after each new SQL file if you ever see
a "permission denied for table ..." error. Tables created via the SQL Editor don't automatically get the grants
that Supabase's own Table Editor adds, so without this step even the service_role key can be refused access.
1. Create a free project at supabase.com. Open SQL Editor and run `supabase/schema.sql`.
2. In Supabase > Authentication > Users, add your own user (email + password). Copy its UUID.
3. Run the last commented line of schema.sql with your UUID, to become super admin.
4. Copy `.env.example` to `.env.local` and fill the 3 keys (Project Settings > API).
5. `npm install` then `npm run dev`, open http://localhost:3000
6. Sign in as super admin > create a business > sign out > sign in with business code + mobile + password.

## Deploy free
Push to GitHub, import in vercel.com, add the same 3 env vars. Open the URL on a phone and use
"Add to Home Screen" (iOS) or "Install app" (Android / Chrome PC).

## Tenant safety
Every business table must carry `tenant_id` and the RLS policy shown at the bottom of schema.sql.

## Accounting (run `supabase/accounting.sql` after schema.sql)
For businesses created earlier, also run: `select seed_accounts(id) from tenants;`
Gateway: /books. Keys: F5 Payment, F6 Receipt, F7 Journal, Esc back, Ctrl+Enter save, arrows + Enter in menu.
Gold/silver rows appear only when "Gold trade" / "Silver trade" is ticked for that business.

Run `supabase/accounting2.sql` too (adds Contra F4, Sales F8, Purchase F9). Reports: Ledger account, Profit & Loss, Balance sheet.

Run `supabase/accounting3.sql` (voucher edit + GST ledgers). Existing businesses: `select seed_gst(id) from tenants;`

## Girvi & Loan
Run `supabase/girvi.sql`. Create a business with setup type 'Girvi & Loan'; its Loans tile opens /girvi.
Interest: per month, 30-day months, on principal outstanding between payments; compound adds unpaid interest to the base.

## Jewellery (part 1)
Run `supabase/jewellery.sql`, then `npm install` (adds qrcode + jsbarcode). Existing jewellery businesses: `select seed_jewellery(id) from tenants where setup_type='jewellery';`

## Karigar
Run `supabase/karigar.sql` after jewellery.sql. Jewellery > Karigar: issue metal, receive finished goods (creates tags), return metal, pay cash.

Run `supabase/accounting4.sql`: financial-year voucher numbers, closing stock valuation, bank reconciliation, outstanding ageing, GST report, printable invoices, company details, several businesses per login (/companies).

Run `supabase/groups.sql` after accounting4.sql: adds Tally's 28 default account groups (with parent groups), locked against rename/delete, for new and existing businesses.

## Live gold/silver rates
Shown under the top bar for Jewellery and Girvi & Loan businesses. The server (app/api/rates) keeps a SignalR connection to MCX_HUB_URL (default: the hub in the desktop client) and the app polls it every 5 seconds. Run `npm install` for the new packages. In Payment/Receipt, choosing Gold or Silver prefills the rate from the live feed.

Run `supabase/groups2.sql` (group options). Accounts Group screens: Account Info > Accounts Group > Create new / Alter / Delete (Tally-style: type to filter the List of Groups, arrows + Enter, Ctrl+A accept, Esc quit, Ctrl+D delete).

## Keyboard shortcuts (Tally ERP 9 style)
Vouchers: F4 Contra, F5 Payment, F6 Receipt, F7 Journal, F8 Sales, F9 Purchase, Ctrl+F8 Credit Note, Ctrl+F9 Debit Note, Alt+F7 Stock Journal, Alt+F8 Sales Order, Alt+F9 Purchase Order, Alt+F5/F6 Rejection In/Out.
Anywhere: Ctrl+A accept/save, Ctrl+Q back, Alt+N calculator (Ctrl+N is reserved by the browser), F2 / Alt+F2 focus the date, Alt+P print, Alt+E export the table to CSV, Alt+F12 filter box.
Gateway (home or Accounts): F1 / F3 select company, Alt+F1 close company, Alt+F3 company details, F11 company details (businesses without loans).
Voucher screen: Alt+C create ledger (new tab), Ctrl+Enter alter ledger (new tab), Ctrl+R repeat previous narration, Page Up / Page Down previous / next voucher.
Day Book: click a voucher, then Alt+2 duplicate, Alt+D delete, Alt+P print voucher, Alt+A / Alt+I add voucher, Alt+F1 or Shift+Enter expand / condense all.
Tag list: Ctrl+Space select / deselect all.

Run `supabase/ledgers2.sql` for the Tally-style Ledger Creation / Alteration / Deletion screens (Account Info > Ledgers > Add Ledger / Alter Ledger / Delete Ledger).

Run `supabase/capital.sql` (after groups.sql and ledgers2.sql): default Capital ledger, double-entry opening balances in 3 columns (amount, gold fine, silver fine), 3-column Trial Balance.

## Sign-in page
Top half shows your firm logo: put your file at `public/logo.png` (falls back to the built-in icon). Super admin signs in at `/superadmin` (not linked on the public page).
Forgot password: run `supabase/otp.sql`, then set WHATSAPP_API_URL, WHATSAPP_INSTANCE_ID, WHATSAPP_TOKEN in `.env.local`. Without them, in development the code is printed in the terminal running `npm run dev`.

## WhatsApp API settings
Run `supabase/whatsapp.sql`. Settings > WhatsApp API (owner or manager): API URL, instance ID, token, country code, on/off and a test message. The token is stored encrypted on the server. Password reset codes use the business's own settings, else the WHATSAPP_* values in `.env.local`.

## WhatsApp + Email
WhatsApp uses your own server (default http://129.225.86.148:3000): Settings > WhatsApp API > Generate Instance / Token (OTP goes to the administrator), Generate QR to link the phone, Update to save. Run `supabase/whatsapp.sql`.
Email goes through Gmail SMTP: Settings > Email settings (sender Gmail + app password). Run `supabase/email.sql`, then `npm install` (adds nodemailer).

## Live rates on Vercel
Vercel cannot keep a connection open, so on Vercel the server connects for a few seconds, saves the latest ticks in `mcx_rates` (run `supabase/mcx.sql`) and the strip refreshes about every 8 seconds. On localhost or your own server it stays connected and is truly live. Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY (and MCX_HUB_URL if changed) in the Vercel project settings, then redeploy.

## Drafts, approval and audit trail (instead of a hidden "grey" ledger)
Run `supabase/drafts_audit.sql` after capital.sql. Owners and managers still post vouchers directly, exactly as before.
Every other role (salesman, accountant, karigar, operator) now saves a voucher as a **draft**: it gets no voucher number
and does not appear in any report until an owner or manager approves it (Display > Pending Approvals, or directly in
Day Book, which shows a Draft/Rejected badge). Nothing posted can be deleted without a logged record of who deleted it
and what was in it (Display > Audit Log, owner/manager only). A draft's own creator can delete their own unapproved draft.

## Password change
Settings > Update Password. Asks for the current password, re-checks it, then changes it. Same single password used at login.

## Top bar
Calculator, language and Sign out moved behind a single "⋮" menu button at the top right, to keep the bar narrow on
phones. The welcome message now also shows the signed-in user's role (Owner, Manager, Salesman, Accountant, Karigar, Operator).

## Mobile-friendly
Removed horizontal scroll and the three-button crowding that could cut off on narrow phones; wide tables now scroll
inside their own box instead of widening the page.

## Company welcome image (owner only)
Run `supabase/company_welcome.sql`. Account Info > Company details: the owner can upload an image shown at the top of
every user's home screen. Needs a public Storage bucket named `public-assets` (the SQL creates it).

## Unique mobile number + customer self-service
Run `supabase/mobile_unique.sql` then `supabase/customer_portal.sql` (after jewellery.sql and drafts_audit.sql).
A ledger's mobile number must be unique per business. A customer goes to "Are you a customer? Sign in here" on the
login page, enters the business code and their mobile number, and either signs in or sets a password the first time.
They can then see their own ledger statement, browse in-stock items (Jewellery tags; add `tags.image_url` photos for a
nicer look — not built yet is a photo-upload screen for tags), place simple orders, and chat with the owner/manager
(Settings > Customer Chat on the staff side). Order fulfilment, invoicing from an order, and push notifications for
new messages are not built yet.

## Tag photos, orders → sales voucher, chat badges
Run `supabase/chat_notify.sql` (after customer_portal.sql).
- **Tag photos:** Jewellery > Tags now has a small photo per row; staff upload a picture (not customers), stored in the
  same `public-assets` bucket as the welcome image. The customer catalogue shows it instead of the placeholder once set.
- **Orders → Sales Voucher:** new "Customer Orders" screen (Jewellery, owner/manager only) lists orders, lets you move
  them Placed → Confirmed → Fulfilled or Cancel them, and "Open Sales Voucher" opens F8 Sales with the customer already
  selected. Weights, rates and amounts still have to be entered by hand — there's no fixed selling price on an order.
- **Chat badges:** both the staff "Customer Chat" menu item and the customer's own "Chat" tab now show an unread-count
  badge, refreshed every 8 seconds. This is an in-app badge only; there is no push/browser notification when the app
  isn't open.

## Loan Given / Received voucher
Run `supabase/girvi_voucher.sql` (after girvi.sql). F11 Loan Given opens the new two-tab voucher (item grid with live valuation, account lookup); F12 Loan Received opens the same screen in repayment mode against an existing customer's loan. Loan Details tab shows the same summary cards and shortcut bar style as the old desktop screen (Close Loan, Print, WhatsApp). Simplifications: Margin/Valuation come from items you enter, not a live independent valuation feed; 'Pending Mode' and PageUp/PageDown loan navigation from the old screen are not wired yet.

## All Loans List report
The Girvi home screen (/girvi) is now this report: Date, Particular, Vch Type, Account, Vch No., G Wt., Margin, Amt, Int, Balance, a totals row, and bottom tabs (Active, Pending, Less Than 0/5/10% margin, Un-Secure, Closed, Print). Margin = item valuation minus today's outstanding (principal+interest), so it falls as interest accrues. A row with negative margin is tinted as a warning; click a row to highlight it, double-click to open that loan.

## Auto-capitalize the first letter
Name-style fields now capitalize their first letter as you type (both on screen and in what gets saved):
Accounts Group name, Ledger account name, Jewellery category name, Tag item description, Karigar name,
and the customer name on a new Girvi loan. Other fields (addresses, narration, descriptions elsewhere,
mobile numbers, GSTIN/PAN) are left as typed, since auto-capitalizing those wouldn't make sense.

## Users (owner only)
New drawer group "Users" (only the owner sees it): Add New / Update / Delete staff logins (Manager, Salesman,
Accountant, Karigar, Operator). Each login signs in with its own mobile number + password the same way the
original business login does. Limitations: a new login can never be given the Owner role, the owner's own
login cannot be edited or removed here, and you cannot delete the login you're currently signed in as.
