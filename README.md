# FinTrack - Interest & Finance Collection Manager

A mobile-first web app for money-lending businesses: monthly-interest loans and daily/weekly
collection finance. Google Sheets is the database, Google Apps Script is the backend and the
website is a static site hosted on Vercel.

## Features

- **Loan profiles**: customer details, ID proof, guarantor, notes
  - Monthly interest (e.g. ₹1,00,000 at 2% for 2 months = ₹1,04,000)
  - Daily finance (e.g. give ₹90,000 and collect ₹1,000 a day for 100 days = ₹1,00,000), with an option to skip Sundays
  - Weekly, monthly and one-time repayment
  - Installment amounts and the final due date are calculated automatically, and you can change them
- **Payments**: amount, date, day and time saved automatically, mode (Cash/UPI/Bank/Cheque/Waiver),
  reference. Balance after each payment. Admin can edit or delete payments.
- **Status**: Active / Due Today / Overdue / **Collected** (completed), with colour coding everywhere
- **Installment schedule**: each installment is marked Paid, Partial, Overdue or Upcoming
- **Live dashboard**: total to collect, capital invested, cash in hand, total given, principal
  still with customers, interest expected and earned, collected, overdue, today's and this month's
  collection, 6-month chart, portfolio split
- **Reminders**: overdue / due today / upcoming lists, per-customer on/off switch, follow-up
  reminders, Google Calendar links, daily summary email at 8 AM, optional automatic customer emails
- **Payments by UPI**: the UPI ID is editable by the admin (password needed to change it). Branded
  QR image you can share to WhatsApp, payment-request message, and a public customer page
  (`pay.html`) showing their statement and a "Pay now" button
- **Reports (PDF)**: portfolio, collections by date range, overdue, field due list, customer
  statement, capital ledger. Share them through WhatsApp, email (with the PDF attached), SMS, or
  download them. CSV export too.
- **WhatsApp summaries**: one tap sends today's collections and dues, or a monthly summary, to your WhatsApp
- **Works offline**: the app opens without internet. Payments recorded offline are kept on the phone and
  sync automatically when you are back online, with no duplicates.
- **Customer location**: save the house or shop location (GPS or a Google Maps link) and tap Map for directions
- **Languages**: reminders, receipts and payment requests in English, Telugu, Hindi or Tamil, chosen per customer
  (templates can be edited in Settings)
- **App lock**: 4 or 6-digit PIN, plus fingerprint or face unlock on supported phones. You stay signed in for 30 days
- **Bin**: deleted customers, payments and capital entries can be restored for 30 days
- **Security**: salted, hashed passwords, forced change of the default password, 12-hour sessions,
  lockout after 6 failed attempts, admin vs staff roles, "logout all devices", activity log
- **Google Sheet design**: coloured headers, banded rows, Indian ₹ number format, status colours,
  a dashboard sheet with live formulas and charts

## Sheets (created automatically)

You only need a blank Google Sheet. `setup` creates these tabs with headers and formatting:

| Sheet | Purpose |
|---|---|
| Dashboard | Live formulas, status breakdown, monthly collections, charts |
| Customers | One row per loan profile (balances and statuses are maintained by the app) |
| Payments | Every payment: date, time, day, mode, balance after |
| Capital | Money you invest in / withdraw from the business |
| Reminders | Follow-up reminders |
| Settings | Business name, UPI ID, templates and other options |
| Bin | Deleted items kept for 30 days (data columns are hidden) |
| Activity Log | Every change with time and user |

Do not rename the tabs or reorder the columns. Add new customers and payments through the app,
not by typing into the sheet.

## 1. Backend setup (Google Apps Script)

1. Go to https://sheets.new and name the sheet, for example "FinTrack Data".
2. **Extensions > Apps Script**.
3. Delete everything in `Code.gs` and paste the contents of `apps-script/Code.gs`.
4. Click **Project Settings** (gear icon), tick **Show "appsscript.json" manifest file in editor**,
   go back to the editor, open `appsscript.json` and replace its contents with `apps-script/appsscript.json`.
5. Save. Choose the function **setup** in the toolbar dropdown and click **Run**.
   Approve the permissions (Advanced > Go to project > Allow). This creates all the sheets,
   the dashboard and the daily 8 AM trigger.
6. **Deploy > New deployment** > type **Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Click **Deploy** and copy the **Web app URL** (ends with `/exec`).

After you change `Code.gs` later, use **Deploy > Manage deployments > Edit (pencil) > Version: New version > Deploy**.
That keeps the same URL.

## 2. Website setup

1. Open `js/config.js` and paste the Web app URL:
   ```js
   window.APP_CONFIG = { API_URL: 'https://script.google.com/macros/s/XXXX/exec', APP_NAME: 'FinTrack' };
   ```
2. Push to GitHub and import the repo in Vercel (Framework preset: **Other**, no build command,
   output directory: root). `.vercelignore` keeps the `apps-script` folder off the website.
3. Open the site, log in with **admin@123**, and set a new strong password when asked.
4. In **More > Business profile**, set **Website URL** to your Vercel address so customer payment
   links work. In **More > UPI & payments**, add your UPI ID.

## Daily use

- Tap **+** to create a loan profile, or open a customer and tap **Add payment**.
- After saving a payment, send the receipt on WhatsApp with one tap.
- **Reminders** tab: tap Remind to send a WhatsApp reminder, or QR to share a payment QR.
- **More > Reports**: generate a PDF, then Share / Email / Download.
- To give staff access, go to **More > Security > Staff access**. Staff can record payments and send reminders.

## Recovery

- Forgot the admin password? Open the Google Sheet and use **FinTrack menu > Reset admin password**
  (only the sheet owner can do this).
- Totals look wrong after editing the sheet by hand? Use **FinTrack menu > Recalculate all balances**.

## Free services used

Google Sheets and Apps Script (database, API, email, triggers), Lucide icons, Chart.js,
jsPDF and AutoTable, qrcode-generator, Google Fonts, WhatsApp click-to-chat (`wa.me`),
UPI deep links (`upi://pay`), Google Calendar event links, and the Web Share API.
