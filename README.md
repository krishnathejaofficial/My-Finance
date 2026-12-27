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
  - **Interest only** (v1.5): the customer pays only the interest every month and repays the full
    principal at the end. Interest is a % a month (e.g. 2% of ₹1,00,000 = ₹2,000) or a fixed amount
    a month. The duration is optional: leave it empty when you do not know when they will settle, and
    the interest keeps falling due every month until they do. When recording a payment, choose
    Auto (unpaid interest first, the rest to principal), Interest or Principal. Part of the principal
    can be repaid early; with a % rate the monthly interest goes down from the next month. The loan
    page shows principal left, interest received, interest pending, the monthly interest list and
    "Settle in full". New sheet columns: Interest Only, Monthly Interest, Principal Left, Interest
    Received, Interest Pending, Due Now (Customers) and Towards (Payments).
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
- **Bin**: deleted customers, payments, capital entries, notes, events, money entries and invoices can be restored for 30 days
- **UPI collect** (QR button in the middle of the bottom bar): type any amount and get a UPI QR at once.
  Show it full screen for the payer to scan, or share it by WhatsApp, SMS or email. Link it to a customer
  and record the payment in one tap
- **QR scanner**: camera with flashlight, zoom and photo/screenshot scanning. Checks a UPI QR before you
  pay (UPI ID format, payee name, fixed amount, your own QR) and warns about unusual links
- **Calendar**: Indian public holidays and festivals (free Google holiday calendars), loan dues,
  follow-ups, your events, note reminders and invoice due dates. Events repeat daily, weekly, monthly
  or yearly. Add anything to the phone calendar (Google Calendar or an .ics file with an alert)
- **Calculators**: everyday calculator with +GST / -GST, history and memory, plus GST, TDS, simple and
  compound interest, EMI with schedule, daily/weekly finance true rate, SIP, lumpsum, FD, RD,
  income tax (new regime), CAGR, profit and discount, percentage, days between dates and live
  currency rates
- **Notes** (admin only): text or checklist notes with colours, pins, tags, search, archive, reminders,
  customer links, formatting (**bold**, lists, headings), draft auto-save and export
- **My money** (admin only, personal): income, expenses and transfers across your own accounts,
  income sources, category charts, monthly budgets, regular monthly entries, savings goals, PDF and CSV
  reports and a hide-amounts switch. Completely separate from the business figures
- **Invoices** (admin only): freelance invoices in your own brand: logo (or initials), brand colour
  (8 presets or any custom colour), and a brand name separate from the business name. Colour and logo
  save the moment you pick them, with a live preview. GST
  (CGST + SGST or IGST), discounts, amount in words, a UPI QR for the balance, bank details and signature.
  Share the PDF on WhatsApp, email or SMS, record payments (optionally added to My money as income)
- **Freelance** (admin only, More > Freelance): **quotations** that become an invoice with one tap;
  **recurring invoices** for retainer clients (weekly, monthly, quarterly or yearly), created every
  morning and optionally emailed; a **client list** with each client's invoices, payments, balance and a
  statement PDF; **projects** with milestones, deadlines, budget and payment status (bill a milestone
  with one tap); and a **time tracker** (running timer or manual hours) that turns unbilled hours into
  invoice lines
- **Expense receipts**: attach a photo of the bill to any entry in My money
- **Business cards** (admin only, More > Business cards): take a photo of a card and the name, company,
  designation, phones, email, website and address are read from it on the phone (free, no account). The
  place where you met is saved from the phone's GPS with a Google Maps link you can copy, open or share.
  Cards save automatically while you type (and are kept on the phone if you are offline). Search, tags,
  favourites, colourful card designs, call / WhatsApp / email / directions, and save to phone contacts (.vcf)
- **Smart scan** (optional, free): turn it on in More > Business cards > Smart scan with a free Google
  Gemini API key from aistudio.google.com/apikey. The AI reads any card design, logo, colour or language
  (front and back together) and also picks up GSTIN, fax, extra phones/emails and services into the notes.
  The key stays in Apps Script Script Properties, never in the sheet or the website. Without it, or when the
  free limit is used up, the improved phone reader is used (photo clean-up, dark-card inversion, rotated
  vertical cards, several reading passes)
- **My business card**: your digital card with photo, a QR code that saves your contact (or opens your
  portfolio), contact info with copy buttons, and sharing as an image or a contact file
- **Saved places**: save the current location in one tap or with details (name, category, notes, photo,
  linked business card), adjust the pin on the map, see every place on one map sorted by distance, and get
  Google Maps directions
- **Late fee** (off by default, More > Late fee): a % a month or a fixed amount per late installment,
  with grace days and an optional cap. It only counts days after you turn it on. It can be switched off
  for one loan, and a Waiver payment forgives it
- **Customer rating**: 1 to 5 stars from the payment history (on time, late, unpaid), shown on the
  profile and while typing a mobile number for a new loan, to guide future lending
- **Loan agreement PDF** with the borrower's and guarantor's signature, drawn with a finger, offered
  when a loan is created (or from the customer profile). The terms can be edited. They are a general
  template: have them checked for your state's money-lending rules before relying on them
- **Voice entry**: say "Ramesh paid 2000 cash" (or type it) to open a filled payment for that customer
- **Appearance**: light, dark, same as phone, or dark on a schedule (for example 7 PM to 6 AM),
  and large or extra large text
- **Install as an app**: add to the home screen on Android and iPhone, with shortcuts (record payment,
  voice payment, today's dues, UPI collect); or build an
  Android APK with PWABuilder (steps in **More > Install as mobile app**)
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
| Notes | Your notes and checklists (admin only) |
| Events | Your calendar events (admin only) |
| My Money | Personal income, expenses and transfers (admin only) |
| Invoices | Freelance invoices (admin only) |
| Quotes | Quotations / estimates (admin only) |
| Clients | Freelance clients (admin only) |
| Projects | Projects with milestones (admin only) |
| Time Log | Hours worked per project (admin only) |
| Recurring | Recurring invoice templates (admin only) |
| Business Cards | Business cards of people you meet (admin only) |
| Places | Saved locations (admin only) |
| Files | Signatures, receipt and card photos, stored as text (admin only, data columns hidden) |
| Private | Personal settings: money setup, invoice profile, logo (admin only) |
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
That keeps the same URL. Then run **setup** once more so new sheets and columns are added (your data stays).

Version 1.4 adds the Business Cards and Places sheets. Like 1.3, they are created automatically after
you deploy the new version, and no new permissions are needed.

Version 1.3 adds new sheets and columns (Quotes, Clients, Projects, Time Log, Recurring, Files, the
Customers late fee columns). They are created automatically on the first request after you deploy
the new version, so you do not need to run setup. No new permissions are needed.

Version 1.2 adds the `script.external_request` permission (used to read the free holiday calendars).
Update `appsscript.json` too, and approve the new permission when you run **setup**.

## 2. Website setup

1. Open `js/config.js` and paste the Web app URL:
   ```js
   window.APP_CONFIG = { API_URL: 'https://script.google.com/macros/s/XXXX/exec', APP_NAME: 'FinTrack' };
   ```
2. Push to GitHub and import the repo in Vercel (Framework preset: **Other**, no build command,
   output directory: root). `.vercelignore` keeps the `apps-script` folder off the website.
3. Open the site, log in with **admin@123**, and set a new strong password when asked.
4. In **More > Brand & business profile**, set your **Brand name** (shown in the app, customer
   messages, QR cards, PDFs and emails) and **Website URL** to your Vercel address so customer payment
   links work. In **More > UPI & payments**, add your UPI ID.

## Daily use

- Tap **+ New Loan** on the home screen (or the add icon on Customers) to create a loan profile,
  or open a customer and tap **Add payment**.
- Tap the **QR button** in the middle of the bottom bar to collect any amount by UPI.
- After saving a payment, send the receipt on WhatsApp with one tap.
- **Reminders** tab: tap Remind to send a WhatsApp reminder, or QR to share a payment QR.
- **More > Reports**: generate a PDF, then Share / Email / Download.
- To give staff access, go to **More > Security > Staff access**. Staff can record payments and send reminders.
  Staff can use UPI collect, the scanner, calculators and the calendar, but never see your notes,
  personal money or invoices.
- Set your invoice look and details once in **More > Invoices > Brand & details**: logo, colour,
  brand name, phone, email, address, GSTIN, bank and UPI.

## Recovery

- Forgot the admin password? Open the Google Sheet and use **FinTrack menu > Reset admin password**
  (only the sheet owner can do this).
- Totals look wrong after editing the sheet by hand? Use **FinTrack menu > Recalculate all balances**.

## Free services used

Google Sheets and Apps Script (database, API, email, triggers), Lucide icons, Chart.js,
jsPDF and AutoTable, qrcode-generator, Google Fonts, WhatsApp click-to-chat (`wa.me`),
UPI deep links (`upi://pay`), Google Calendar event links, the Web Share API, Google's public
India holiday and Hindu festival calendars, jsQR (scanner fallback), the browser's BarcodeDetector,
the Frankfurter currency API, OpenStreetMap with Leaflet (maps) and Nominatim (addresses), and Tesseract.js
(reading text from card photos on the phone).
