/* =====================================================================
 * FinTrack - Interest & Finance Collection Manager
 * Backend : Google Apps Script (bound to a Google Sheet)
 * Version : 1.4.1
 *
 * HOW TO INSTALL (short version - full steps in README.md)
 *  1. Create a blank Google Sheet (any name).
 *  2. Extensions > Apps Script. Delete the sample code, paste this file.
 *  3. Project Settings > tick "Show appsscript.json" and paste the manifest.
 *  4. Select the function "setup" in the toolbar and press Run. Authorize.
 *     All sheets, headers, colours, dashboard and the daily trigger are created.
 *  5. Deploy > New deployment > Web app
 *       Execute as      : Me
 *       Who has access  : Anyone
 *     Copy the Web app URL (ends with /exec) into js/config.js of the website.
 *  6. Default admin password: admin@123  (you are forced to change it on first login)
 * ===================================================================== */

const APP_NAME = 'FinTrack';
const APP_VERSION = '1.5.0';
const SETUP_VERSION = '1.5.0';
const DEFAULT_PASSWORD = 'admin@123';
const SESSION_HOURS = 12;
const REMEMBER_DAYS = 30;
const BIN_DAYS = 30;
const MAX_FAILS = 6;
const LOCK_MINUTES = 15;
const HASH_ROUNDS = 400;

const SH = {
  C: 'Customers', P: 'Payments', K: 'Capital', R: 'Reminders',
  S: 'Settings', D: 'Dashboard', L: 'Activity Log', B: 'Bin',
  N: 'Notes', E: 'Events', M: 'My Money', I: 'Invoices', X: 'Private',
  Q: 'Quotes', CL: 'Clients', PJ: 'Projects', T: 'Time Log', RC: 'Recurring', F: 'Files',
  BC: 'Business Cards', PL: 'Places'
};
const LANGS = ['English', 'Telugu', 'Hindi', 'Tamil'];
const LANG_SUFFIX = { English: '', Telugu: '_TE', Hindi: '_HI', Tamil: '_TA' };

const COLORS = {
  header: '#0F5C4D', headerText: '#FFFFFF', band: '#F0F7F5', title: '#0B3D35',
  label: '#E7F2EF', labelText: '#2F4F48', value: '#0B3D35',
  green: '#E6F4EA', greenText: '#137333', red: '#FCE8E6', redText: '#C5221F',
  amber: '#FEF3D6', amberText: '#A65F00', blue: '#E8F0FE', blueText: '#1967D2', grey: '#F1F3F4'
};

const TAB_COLORS = {
  Dashboard: '#0F5C4D', Customers: '#1967D2', Payments: '#137333', Capital: '#7B1FA2',
  Reminders: '#E37400', Settings: '#5F6368', 'Activity Log': '#9AA0A6', Bin: '#B3261E',
  Notes: '#F9AB00', Events: '#C2185B', 'My Money': '#00897B', Invoices: '#3949AB', Private: '#455A64',
  Quotes: '#5E35B1', Clients: '#0277BD', Projects: '#EF6C00', 'Time Log': '#6D4C41', Recurring: '#00838F', Files: '#78909C',
  'Business Cards': '#AD1457', Places: '#2E7D32'
};

const MONEY_FMT = '[>=10000000]"₹"##\\,##\\,##\\,##0;[>=100000]"₹"##\\,##\\,##0;"₹"##,##0';

/* [key, Header, type, width]   type: text | money | num | int | date | datetime | bool */
const SCHEMA = {
  Customers: [
    ['id', 'Customer ID', 'text', 100],
    ['name', 'Name', 'text', 170],
    ['phone', 'Phone', 'text', 115],
    ['altPhone', 'Alt Phone', 'text', 115],
    ['email', 'Email', 'text', 170],
    ['address', 'Address', 'text', 200],
    ['idProof', 'ID Proof', 'text', 130],
    ['guarantor', 'Guarantor', 'text', 140],
    ['loanType', 'Loan Type', 'text', 130],
    ['principal', 'Principal', 'money', 110],
    ['interestMode', 'Interest Mode', 'text', 105],
    ['rate', 'Rate % / Month', 'num', 100],
    ['months', 'Duration (Months)', 'num', 100],
    ['interest', 'Interest Amount', 'money', 115],
    ['totalPayable', 'Total Payable', 'money', 120],
    ['frequency', 'Frequency', 'text', 95],
    ['installments', 'Installments', 'int', 95],
    ['installmentAmount', 'Installment Amount', 'money', 120],
    ['skipSundays', 'Skip Sundays', 'bool', 90],
    ['startDate', 'Loan Date', 'date', 105],
    ['firstDueDate', 'First Due Date', 'date', 110],
    ['finalDueDate', 'Final Due Date', 'date', 110],
    // ---- derived block (keep these 7 together, in this order) ----
    ['totalPaid', 'Total Paid', 'money', 115],
    ['balance', 'Balance', 'money', 115],
    ['paidInstallments', 'Paid Installments', 'int', 100],
    ['nextDueDate', 'Next Due Date', 'date', 110],
    ['overdueAmount', 'Overdue Amount', 'money', 115],
    ['lastPaymentDate', 'Last Payment', 'date', 110],
    ['status', 'Status', 'text', 100],
    // --------------------------------------------------------------
    ['reminder', 'Reminder', 'bool', 85],
    ['shareKey', 'Share Key', 'text', 110],
    ['notes', 'Notes', 'text', 220],
    ['createdAt', 'Created At', 'datetime', 145],
    ['updatedAt', 'Updated At', 'datetime', 145],
    ['location', 'Location', 'text', 200],
    ['language', 'Language', 'text', 90],
    ['lateFee', 'Late Fee', 'money', 105],
    ['lateFeeOff', 'No Late Fee', 'bool', 90],
    // ---- interest-only loans: interest every month, principal at the end ----
    ['interestOnly', 'Interest Only', 'bool', 95],
    ['monthlyInterest', 'Monthly Interest', 'money', 115],
    ['principalLeft', 'Principal Left', 'money', 115],
    ['interestPaid', 'Interest Received', 'money', 120],
    ['interestPending', 'Interest Pending', 'money', 115],
    ['dueAmount', 'Due Now', 'money', 105]
  ],
  Payments: [
    ['id', 'Payment ID', 'text', 100],
    ['customerId', 'Customer ID', 'text', 100],
    ['customerName', 'Customer Name', 'text', 170],
    ['amount', 'Amount', 'money', 110],
    ['date', 'Payment Date', 'date', 110],
    ['time', 'Time', 'text', 85],
    ['day', 'Day', 'text', 95],
    ['mode', 'Mode', 'text', 85],
    ['reference', 'Reference / UTR', 'text', 140],
    ['note', 'Note', 'text', 200],
    ['balanceAfter', 'Balance After', 'money', 115],
    ['recordedBy', 'Recorded By', 'text', 95],
    ['recordedAt', 'Recorded At', 'datetime', 145],
    ['clientId', 'Device Ref', 'text', 130],
    ['towards', 'Towards', 'text', 95]
  ],
  Capital: [
    ['id', 'Entry ID', 'text', 95],
    ['date', 'Date', 'date', 110],
    ['type', 'Type', 'text', 110],
    ['amount', 'Amount', 'money', 120],
    ['note', 'Note', 'text', 260],
    ['recordedAt', 'Recorded At', 'datetime', 145]
  ],
  Reminders: [
    ['id', 'Reminder ID', 'text', 100],
    ['customerId', 'Customer ID', 'text', 100],
    ['customerName', 'Customer Name', 'text', 170],
    ['date', 'Remind On', 'date', 110],
    ['note', 'Note', 'text', 280],
    ['status', 'Status', 'text', 90],
    ['createdAt', 'Created At', 'datetime', 145]
  ],
  Bin: [
    ['id', 'Bin ID', 'text', 95],
    ['type', 'Type', 'text', 95],
    ['refId', 'Record ID', 'text', 100],
    ['name', 'Name', 'text', 170],
    ['summary', 'Summary', 'text', 300],
    ['deletedAt', 'Deleted At', 'datetime', 150],
    ['deletedBy', 'Deleted By', 'text', 90],
    ['data1', 'Data 1', 'text', 60], ['data2', 'Data 2', 'text', 60], ['data3', 'Data 3', 'text', 60],
    ['data4', 'Data 4', 'text', 60], ['data5', 'Data 5', 'text', 60], ['data6', 'Data 6', 'text', 60]
  ],
  Notes: [
    ['id', 'Note ID', 'text', 90],
    ['title', 'Title', 'text', 200],
    ['body', 'Note', 'text', 360],
    ['kind', 'Kind', 'text', 85],
    ['items', 'Checklist (JSON)', 'text', 160],
    ['color', 'Colour', 'text', 80],
    ['tags', 'Tags', 'text', 140],
    ['pinned', 'Pinned', 'bool', 70],
    ['archived', 'Archived', 'bool', 80],
    ['remindAt', 'Remind At', 'text', 135],
    ['customerId', 'Customer', 'text', 95],
    ['createdAt', 'Created At', 'datetime', 145],
    ['updatedAt', 'Updated At', 'datetime', 145]
  ],
  Events: [
    ['id', 'Event ID', 'text', 90],
    ['title', 'Title', 'text', 220],
    ['date', 'Date', 'date', 110],
    ['endDate', 'End Date', 'date', 110],
    ['allDay', 'All Day', 'bool', 75],
    ['startTime', 'Start', 'text', 75],
    ['endTime', 'End', 'text', 75],
    ['category', 'Category', 'text', 110],
    ['repeat', 'Repeat', 'text', 85],
    ['alert', 'Alert (min before)', 'int', 100],
    ['location', 'Location', 'text', 180],
    ['notes', 'Notes', 'text', 260],
    ['color', 'Colour', 'text', 80],
    ['createdAt', 'Created At', 'datetime', 145],
    ['updatedAt', 'Updated At', 'datetime', 145]
  ],
  'My Money': [
    ['id', 'Entry ID', 'text', 95],
    ['date', 'Date', 'date', 110],
    ['type', 'Type', 'text', 90],
    ['amount', 'Amount', 'money', 115],
    ['category', 'Category', 'text', 130],
    ['account', 'Account', 'text', 120],
    ['toAccount', 'To Account', 'text', 120],
    ['party', 'Source / Paid To', 'text', 160],
    ['method', 'Method', 'text', 90],
    ['note', 'Note', 'text', 240],
    ['tags', 'Tags', 'text', 130],
    ['createdAt', 'Created At', 'datetime', 145],
    ['updatedAt', 'Updated At', 'datetime', 145],
    ['receiptId', 'Receipt File', 'text', 100]
  ],
  Invoices: [
    ['id', 'Record ID', 'text', 90],
    ['number', 'Invoice No', 'text', 120],
    ['date', 'Invoice Date', 'date', 110],
    ['dueDate', 'Due Date', 'date', 110],
    ['status', 'Status', 'text', 95],
    ['clientName', 'Client', 'text', 170],
    ['clientCompany', 'Company', 'text', 160],
    ['clientPhone', 'Phone', 'text', 115],
    ['clientEmail', 'Email', 'text', 170],
    ['clientAddress', 'Address', 'text', 220],
    ['clientGstin', 'Client GSTIN', 'text', 130],
    ['items', 'Items (JSON)', 'text', 220],
    ['taxMode', 'Tax Mode', 'text', 100],
    ['discountType', 'Discount Type', 'text', 90],
    ['discountValue', 'Discount Value', 'num', 100],
    ['subtotal', 'Subtotal', 'money', 115],
    ['discount', 'Discount', 'money', 105],
    ['tax', 'Tax', 'money', 105],
    ['total', 'Total', 'money', 120],
    ['paid', 'Received', 'money', 115],
    ['paidDate', 'Paid On', 'date', 110],
    ['notes', 'Notes', 'text', 220],
    ['terms', 'Terms', 'text', 220],
    ['createdAt', 'Created At', 'datetime', 145],
    ['updatedAt', 'Updated At', 'datetime', 145],
    ['projectId', 'Project', 'text', 90],
    ['quoteId', 'From Quote', 'text', 90],
    ['recurringId', 'Recurring', 'text', 90]
  ],
  Quotes: [
    ['id', 'Record ID', 'text', 90],
    ['number', 'Quote No', 'text', 120],
    ['date', 'Quote Date', 'date', 110],
    ['validUntil', 'Valid Until', 'date', 110],
    ['status', 'Status', 'text', 95],
    ['clientName', 'Client', 'text', 170],
    ['clientCompany', 'Company', 'text', 160],
    ['clientPhone', 'Phone', 'text', 115],
    ['clientEmail', 'Email', 'text', 170],
    ['clientAddress', 'Address', 'text', 220],
    ['clientGstin', 'Client GSTIN', 'text', 130],
    ['items', 'Items (JSON)', 'text', 220],
    ['taxMode', 'Tax Mode', 'text', 100],
    ['discountType', 'Discount Type', 'text', 90],
    ['discountValue', 'Discount Value', 'num', 100],
    ['subtotal', 'Subtotal', 'money', 115],
    ['discount', 'Discount', 'money', 105],
    ['tax', 'Tax', 'money', 105],
    ['total', 'Total', 'money', 120],
    ['notes', 'Notes', 'text', 220],
    ['terms', 'Terms', 'text', 220],
    ['invoiceNo', 'Invoice No', 'text', 120],
    ['projectId', 'Project', 'text', 90],
    ['createdAt', 'Created At', 'datetime', 145],
    ['updatedAt', 'Updated At', 'datetime', 145]
  ],
  Clients: [
    ['id', 'Client ID', 'text', 90],
    ['name', 'Name', 'text', 170],
    ['company', 'Company', 'text', 170],
    ['phone', 'Phone', 'text', 115],
    ['email', 'Email', 'text', 180],
    ['address', 'Address', 'text', 240],
    ['gstin', 'GSTIN', 'text', 130],
    ['notes', 'Notes', 'text', 240],
    ['createdAt', 'Created At', 'datetime', 145],
    ['updatedAt', 'Updated At', 'datetime', 145]
  ],
  Projects: [
    ['id', 'Project ID', 'text', 90],
    ['name', 'Project', 'text', 200],
    ['clientName', 'Client', 'text', 170],
    ['status', 'Status', 'text', 95],
    ['startDate', 'Start', 'date', 110],
    ['deadline', 'Deadline', 'date', 110],
    ['billing', 'Billing', 'text', 85],
    ['budget', 'Budget', 'money', 115],
    ['hourlyRate', 'Hourly Rate', 'money', 105],
    ['milestones', 'Milestones (JSON)', 'text', 260],
    ['notes', 'Notes', 'text', 240],
    ['color', 'Colour', 'text', 80],
    ['createdAt', 'Created At', 'datetime', 145],
    ['updatedAt', 'Updated At', 'datetime', 145]
  ],
  'Time Log': [
    ['id', 'Entry ID', 'text', 95],
    ['projectId', 'Project', 'text', 90],
    ['date', 'Date', 'date', 110],
    ['minutes', 'Minutes', 'int', 85],
    ['description', 'Work Done', 'text', 280],
    ['rate', 'Rate / Hour', 'money', 105],
    ['billable', 'Billable', 'bool', 80],
    ['invoiceId', 'Invoice', 'text', 95],
    ['createdAt', 'Created At', 'datetime', 145],
    ['updatedAt', 'Updated At', 'datetime', 145]
  ],
  Recurring: [
    ['id', 'Recurring ID', 'text', 95],
    ['title', 'Title', 'text', 200],
    ['clientName', 'Client', 'text', 170],
    ['frequency', 'Every', 'text', 90],
    ['nextDate', 'Next Invoice', 'date', 110],
    ['endDate', 'End Date', 'date', 110],
    ['active', 'Active', 'bool', 75],
    ['autoEmail', 'Auto Email', 'bool', 85],
    ['dueDays', 'Due In (days)', 'int', 90],
    ['template', 'Invoice Template (JSON)', 'text', 300],
    ['lastNumber', 'Last Invoice', 'text', 120],
    ['count', 'Invoices Made', 'int', 95],
    ['createdAt', 'Created At', 'datetime', 145],
    ['updatedAt', 'Updated At', 'datetime', 145]
  ],
  Files: [
    ['id', 'File ID', 'text', 95],
    ['kind', 'Kind', 'text', 90],
    ['refId', 'For Record', 'text', 100],
    ['name', 'Name', 'text', 160],
    ['mime', 'Type', 'text', 95],
    ['size', 'Size (chars)', 'int', 95],
    ['createdAt', 'Created At', 'datetime', 145],
    ['data1', 'Data 1', 'text', 60], ['data2', 'Data 2', 'text', 60], ['data3', 'Data 3', 'text', 60],
    ['data4', 'Data 4', 'text', 60], ['data5', 'Data 5', 'text', 60], ['data6', 'Data 6', 'text', 60]
  ],
  'Business Cards': [
    ['id', 'Card ID', 'text', 90],
    ['name', 'Name', 'text', 170],
    ['company', 'Company / Organisation', 'text', 190],
    ['designation', 'Designation', 'text', 150],
    ['phone', 'Phone', 'text', 120],
    ['phone2', 'Other Phone', 'text', 120],
    ['email', 'Email', 'text', 190],
    ['website', 'Website', 'text', 170],
    ['address', 'Office Address', 'text', 240],
    ['location', 'Location (lat,lng)', 'text', 150],
    ['locAddress', 'Location Address', 'text', 240],
    ['mapUrl', 'Google Maps Link', 'text', 220],
    ['metAt', 'Met On', 'date', 105],
    ['event', 'Where Met', 'text', 160],
    ['tags', 'Tags', 'text', 140],
    ['notes', 'Notes', 'text', 240],
    ['color', 'Card Colour', 'text', 85],
    ['favorite', 'Favourite', 'bool', 80],
    ['photoId', 'Front Photo', 'text', 90],
    ['photoBackId', 'Back Photo', 'text', 90],
    ['createdAt', 'Created At', 'datetime', 145],
    ['updatedAt', 'Updated At', 'datetime', 145]
  ],
  Places: [
    ['id', 'Place ID', 'text', 90],
    ['name', 'Name', 'text', 190],
    ['category', 'Category', 'text', 110],
    ['location', 'Location (lat,lng)', 'text', 160],
    ['accuracy', 'Accuracy (m)', 'int', 90],
    ['address', 'Address', 'text', 280],
    ['mapUrl', 'Google Maps Link', 'text', 230],
    ['notes', 'Notes', 'text', 240],
    ['visitedAt', 'Visited On', 'date', 105],
    ['cardId', 'Business Card', 'text', 95],
    ['favorite', 'Favourite', 'bool', 80],
    ['photoId', 'Photo', 'text', 90],
    ['createdAt', 'Created At', 'datetime', 145],
    ['updatedAt', 'Updated At', 'datetime', 145]
  ],
  Private: [
    ['id', 'Key', 'text', 160],
    ['value', 'Value (JSON)', 'text', 600]
  ],
  'Activity Log': [
    ['ts', 'Timestamp', 'datetime', 150],
    ['user', 'User', 'text', 80],
    ['action', 'Action', 'text', 170],
    ['details', 'Details', 'text', 460]
  ]
};

const DERIVED = ['totalPaid', 'balance', 'paidInstallments', 'nextDueDate', 'overdueAmount', 'lastPaymentDate', 'status'];
const FREQUENCIES = ['Daily', 'Weekly', 'Monthly', 'One-time'];
const PAY_MODES = ['Cash', 'UPI', 'Bank', 'Cheque', 'Other', 'Waiver'];
// For interest-only loans a payment can be marked as interest or principal; blank means
// "unpaid interest first, the rest to principal".
const TOWARDS = ['Interest', 'Principal'];
// Columns an interest-only loan recalculates on every load (besides DERIVED).
const IO_COLS = ['interest', 'totalPayable', 'installments', 'installmentAmount', 'finalDueDate', 'principalLeft', 'interestPaid', 'interestPending', 'dueAmount'];

const DEFAULT_SETTINGS = [
  ['BUSINESS_NAME', 'My Finance', 'Business name shown in the app, PDFs and messages'],
  ['OWNER_NAME', '', 'Owner / admin name'],
  ['OWNER_PHONE', '', 'Business contact number'],
  ['BUSINESS_ADDRESS', '', 'Address printed on reports'],
  ['UPI_ID', '', 'UPI ID used to collect payments (example: name@okaxis)'],
  ['UPI_NAME', '', 'Payee name shown inside UPI apps'],
  ['DEFAULT_RATE', '2', 'Default interest rate (% per month) for new loans'],
  ['REMINDER_DAYS', '2', 'Show upcoming dues within these many days'],
  ['LATE_FEE', 'No', 'Yes / No - add a late fee to overdue loans automatically'],
  ['LATE_FEE_TYPE', 'Percent', 'Percent (% a month on the overdue amount) or Fixed (Rs. per late installment)'],
  ['LATE_FEE_VALUE', '2', 'Late fee: % a month (Percent) or Rs. per late installment (Fixed)'],
  ['LATE_FEE_GRACE', '3', 'Days after the due date before a late fee starts'],
  ['LATE_FEE_CAP', '', 'Maximum late fee per loan in Rs. (blank = no limit)'],
  ['LATE_FEE_FROM', '', 'Late fees count only from this date (set when the late fee is switched on)'],
  ['AGREEMENT_TERMS',
    '1. The borrower has received the loan amount in full on the loan date.\n2. The borrower will repay the total amount in the installments and on the dates shown in the schedule.\n3. Every payment is recorded with date and time, and the borrower can check the balance at any time using the statement link.\n4. The borrower may repay the balance early at any time.\n5. {late_fee_clause}\n6. If the borrower does not pay, the lender may recover the balance from the borrower or the guarantor as allowed by law.\n7. The borrower confirms that the details given are true and that they have read and understood this agreement.',
    'Loan agreement terms ({late_fee_clause} is replaced with the late fee rule)'],
  ['PUBLIC_URL', '', 'Your website address, e.g. https://myfinance.vercel.app (used in payment links)'],
  ['DIGEST_EMAIL', '', 'Daily due summary is emailed here (blank = script owner)'],
  ['DAILY_DIGEST', 'Yes', 'Yes / No - send daily due summary email at 8 AM'],
  ['EMAIL_CUSTOMERS', 'No', 'Yes / No - auto email reminders to customers who have an email'],
  ['TPL_REMINDER',
    'Dear {name},\nThis is a gentle reminder from {business}.\n\nAmount due: {due_amount}\nDue date: {due_date}\nTotal paid: {paid} of {total}\nBalance: {balance}\n\nPay by UPI: {upi}\nPay online / view statement: {link}\n\nThank you.',
    'WhatsApp / SMS reminder message'],
  ['TPL_RECEIPT',
    'Dear {name},\nPayment received: {amount}\nDate: {date} ({day}) {time}\nMode: {mode}\n\nTotal paid: {paid} of {total}\nBalance: {balance}\n\nThank you - {business}',
    'Payment receipt message'],
  ['TPL_REQUEST',
    'Dear {name},\nPlease pay {due_amount} to {business}.\nUPI ID: {upi}\nScan the QR or open: {link}\n\nBalance after this payment: {balance_after}',
    'Payment request message sent with the QR code'],

  // ---- Telugu ----
  ['TPL_REMINDER_TE',
    'నమస్కారం {name} గారు,\n{business} నుండి చెల్లింపు రిమైండర్.\n\nచెల్లించవలసిన మొత్తం: {due_amount}\nగడువు తేదీ: {due_date}\nఇప్పటివరకు చెల్లించినది: {paid} / {total}\nమిగిలిన బాకీ: {balance}\n\nUPI ద్వారా చెల్లించండి: {upi}\nఆన్‌లైన్ చెల్లింపు / స్టేట్‌మెంట్: {link}\n\nధన్యవాదాలు.',
    'Reminder message (Telugu)'],
  ['TPL_RECEIPT_TE',
    'నమస్కారం {name} గారు,\nమీ చెల్లింపు అందింది: {amount}\nతేదీ: {date} ({day}) {time}\nవిధానం: {mode}\n\nమొత్తం చెల్లించినది: {paid} / {total}\nమిగిలిన బాకీ: {balance}\n\nధన్యవాదాలు - {business}',
    'Payment receipt (Telugu)'],
  ['TPL_REQUEST_TE',
    'నమస్కారం {name} గారు,\nదయచేసి {due_amount} ను {business} కు చెల్లించండి.\nUPI ID: {upi}\nQR స్కాన్ చేయండి లేదా ఈ లింక్ తెరవండి: {link}\n\nఈ చెల్లింపు తర్వాత బాకీ: {balance_after}',
    'Payment request (Telugu)'],

  // ---- Hindi ----
  ['TPL_REMINDER_HI',
    'नमस्ते {name} जी,\n{business} की ओर से भुगतान अनुस्मारक।\n\nदेय राशि: {due_amount}\nदेय तिथि: {due_date}\nअब तक भुगतान: {total} में से {paid}\nशेष राशि: {balance}\n\nUPI से भुगतान करें: {upi}\nऑनलाइन भुगतान / स्टेटमेंट: {link}\n\nधन्यवाद।',
    'Reminder message (Hindi)'],
  ['TPL_RECEIPT_HI',
    'नमस्ते {name} जी,\nआपका भुगतान प्राप्त हुआ: {amount}\nतिथि: {date} ({day}) {time}\nमाध्यम: {mode}\n\nकुल भुगतान: {total} में से {paid}\nशेष राशि: {balance}\n\nधन्यवाद - {business}',
    'Payment receipt (Hindi)'],
  ['TPL_REQUEST_HI',
    'नमस्ते {name} जी,\nकृपया {business} को {due_amount} का भुगतान करें।\nUPI ID: {upi}\nQR स्कैन करें या यह लिंक खोलें: {link}\n\nइस भुगतान के बाद शेष राशि: {balance_after}',
    'Payment request (Hindi)'],

  // ---- Tamil ----
  ['TPL_REMINDER_TA',
    'வணக்கம் {name},\n{business} சார்பாக கட்டண நினைவூட்டல்.\n\nசெலுத்த வேண்டிய தொகை: {due_amount}\nகடைசி தேதி: {due_date}\nஇதுவரை செலுத்தியது: {paid} / {total}\nமீதமுள்ள தொகை: {balance}\n\nUPI மூலம் செலுத்தவும்: {upi}\nஆன்லைன் கட்டணம் / அறிக்கை: {link}\n\nநன்றி.',
    'Reminder message (Tamil)'],
  ['TPL_RECEIPT_TA',
    'வணக்கம் {name},\nஉங்கள் கட்டணம் பெறப்பட்டது: {amount}\nதேதி: {date} ({day}) {time}\nமுறை: {mode}\n\nமொத்தம் செலுத்தியது: {paid} / {total}\nமீதமுள்ள தொகை: {balance}\n\nநன்றி - {business}',
    'Payment receipt (Tamil)'],
  ['TPL_REQUEST_TA',
    'வணக்கம் {name},\nதயவுசெய்து {due_amount} தொகையை {business} நிறுவனத்திற்கு செலுத்தவும்.\nUPI ID: {upi}\nQR ஐ ஸ்கேன் செய்யவும் அல்லது இந்த இணைப்பைத் திறக்கவும்: {link}\n\nஇந்தக் கட்டணத்திற்குப் பிறகு மீதம்: {balance_after}',
    'Payment request (Tamil)']
];

/* =====================================================================
 * WEB ENTRY POINTS
 * ===================================================================== */
function doGet(e) {
  const p = (e && e.parameter) || {};
  try {
    ensureSetup_();
    if (p.action === 'public') return out_({ ok: true, data: publicStatement_(p.id, p.k) });
    return out_({ ok: true, data: { app: APP_NAME, version: APP_VERSION, status: 'running', time: new Date().toISOString() } });
  } catch (err) {
    return out_({ ok: false, error: msg_(err), code: err.code || 'ERR' });
  }
}

function doPost(e) {
  let req = {};
  try {
    req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (x) {
    return out_({ ok: false, error: 'Invalid request body', code: 'BAD_REQUEST' });
  }
  try {
    ensureSetup_();
    return out_({ ok: true, data: route_(req) });
  } catch (err) {
    return out_({ ok: false, error: msg_(err), code: err.code || 'ERR' });
  }
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function msg_(err) { return String((err && err.message) || err || 'Unknown error'); }
function err_(message, code) { const e = new Error(message); e.code = code || 'ERR'; return e; }

/* =====================================================================
 * ROUTER
 * ===================================================================== */
const ACTIONS = {
  bootstrap:        { role: 'staff', fn: bootstrap_ },
  logout:           { role: 'staff', fn: logout_ },
  emailReport:      { role: 'staff', fn: emailReport_ },
  addPayment:       { role: 'staff', fn: addPayment_, write: true },
  setReminder:      { role: 'staff', fn: setReminder_, write: true },
  saveReminder:     { role: 'staff', fn: saveReminder_, write: true },
  setReminderStatus:{ role: 'staff', fn: setReminderStatus_, write: true },
  deleteReminder:   { role: 'staff', fn: deleteReminder_, write: true },
  saveCustomer:     { role: 'admin', fn: saveCustomer_, write: true },
  deleteCustomer:   { role: 'admin', fn: deleteCustomer_, write: true },
  updatePayment:    { role: 'admin', fn: updatePayment_, write: true },
  deletePayment:    { role: 'admin', fn: deletePayment_, write: true },
  saveCapital:      { role: 'admin', fn: saveCapital_, write: true },
  deleteCapital:    { role: 'admin', fn: deleteCapital_, write: true },
  saveSettings:     { role: 'admin', fn: saveSettings_, write: true },
  recalc:           { role: 'admin', fn: function () { return { done: true }; }, write: true },
  changePassword:   { role: 'admin', fn: changePassword_ },
  setStaffPassword: { role: 'admin', fn: setStaffPassword_ },
  logoutAll:        { role: 'admin', fn: logoutAll_ },
  getLog:           { role: 'admin', fn: getLog_ },
  rememberDevice:   { role: 'staff', fn: rememberDevice_ },
  getBin:           { role: 'admin', fn: getBin_ },
  restoreBin:       { role: 'admin', fn: restoreBin_, write: true },
  purgeBin:         { role: 'admin', fn: purgeBin_, write: true },
  holidays:         { role: 'staff', fn: holidays_ },
  getPrivate:       { role: 'admin', fn: function () { return packPriv_(); } },
  saveItem:         { role: 'admin', fn: saveItem_, priv: true },
  deleteItem:       { role: 'admin', fn: deleteItem_, priv: true },
  savePrivate:      { role: 'admin', fn: savePrivate_, priv: true },
  runRecurring:     { role: 'admin', fn: function () { return runRecurring_(); }, priv: true },
  saveFile:         { role: 'admin', fn: saveFile_, lock: true },
  getFile:          { role: 'admin', fn: getFile_ },
  listFiles:        { role: 'admin', fn: listFiles_ },
  deleteFile:       { role: 'admin', fn: deleteFile_, lock: true },
  readCard:         { role: 'admin', fn: readCard_ },
  setAiKey:         { role: 'admin', fn: setAiKey_ }
};

function route_(req) {
  const action = String(req.action || '');
  if (action === 'ping') return { pong: true, app: APP_NAME, version: APP_VERSION };
  if (action === 'login') return login_(req);
  if (action === 'public') return publicStatement_(req.id, req.k);

  const def = ACTIONS[action];
  if (!def) throw err_('Unknown action: ' + action, 'BAD_REQUEST');
  const sess = session_(req.token);
  if (def.role === 'admin' && sess.role !== 'admin') throw err_('Only the admin can do this.', 'FORBIDDEN');
  const ctx = { role: sess.role, token: req.token };

  if (!def.write && !def.priv && !def.lock) return def.fn(req, ctx);

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const result = def.fn(req, ctx);
    if (def.lock) return result;
    // Personal records (notes, events, money, invoices) only return the private pack.
    if (def.priv) return { result: result, priv: packPriv_() };
    const db = loadDb_();
    writeDerived_(db);
    const out = { result: result, db: pack_(db) };
    if (action === 'restoreBin' && result && result.priv) out.priv = packPriv_();
    return out;
  } finally {
    lock.releaseLock();
  }
}

/* =====================================================================
 * SETUP
 * ===================================================================== */
function setup() {
  const ss = ss_();
  props_().setProperty('SPREADSHEET_ID', ss.getId());
  setupSheets_();
  initAuth_();
  installTriggers_();
  const db = loadDb_();
  writeDerived_(db);
  try {
    SpreadsheetApp.getUi().alert(APP_NAME + ' setup complete.\n\nNow deploy: Deploy > New deployment > Web app\nExecute as: Me | Who has access: Anyone\n\nDefault admin password: ' + DEFAULT_PASSWORD);
  } catch (e) { /* running from editor without UI */ }
  Logger.log('Setup complete. Default admin password: ' + DEFAULT_PASSWORD);
  return 'Setup complete';
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu(APP_NAME)
    .addItem('Setup / repair sheets', 'setup')
    .addItem('Recalculate all balances', 'menuRecalc')
    .addItem('Send due summary email now', 'sendDigestNow')
    .addSeparator()
    .addItem('Reset admin password', 'menuResetPassword')
    .addItem('Log out all devices', 'menuLogoutAll')
    .addToUi();
}

function menuRecalc() {
  const db = loadDb_();
  writeDerived_(db);
  SpreadsheetApp.getUi().alert('All balances and statuses recalculated.');
}

function menuResetPassword() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt('Reset admin password', 'Enter a new admin password (minimum 8 characters, must include a letter and a number):', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  const p = r.getResponseText();
  try { validatePwd_(p); } catch (e) { ui.alert(e.message); return; }
  setPassword_('admin', p);
  props_().deleteProperty('MUST_CHANGE');
  clearSessions_('');
  log_('owner', 'Password reset', 'Admin password reset from the spreadsheet menu');
  ui.alert('Admin password updated. All devices were logged out.');
}

function menuLogoutAll() {
  clearSessions_('');
  SpreadsheetApp.getUi().alert('All devices have been logged out.');
}

function ensureSetup_() {
  if (props_().getProperty('SETUP_VERSION') !== SETUP_VERSION) {
    setupSheets_();
    initAuth_();
  }
}

function setupSheets_() {
  const ss = ss_();
  try { ss.setSpreadsheetTimeZone(tz_()); } catch (e) {}
  try { ss.setSpreadsheetLocale('en_IN'); } catch (e) {}

  [SH.C, SH.P, SH.K, SH.R, SH.N, SH.E, SH.M, SH.I, SH.Q, SH.CL, SH.PJ, SH.T, SH.RC, SH.BC, SH.PL, SH.F, SH.X, SH.B, SH.L].forEach(function (n) { formatTable_(ss, n); });
  setupSettings_(ss);
  setupDashboard_(ss);

  try {
    [SH.D, SH.C, SH.P, SH.K, SH.R, SH.N, SH.E, SH.M, SH.I, SH.Q, SH.CL, SH.PJ, SH.T, SH.RC, SH.BC, SH.PL, SH.S, SH.F, SH.X, SH.B, SH.L].forEach(function (n, i) {
      const s = ss.getSheetByName(n);
      if (s) { ss.setActiveSheet(s); ss.moveActiveSheet(i + 1); }
    });
    ss.setActiveSheet(ss.getSheetByName(SH.D));
  } catch (e) {}

  ['Sheet1', 'Sheet 1'].forEach(function (nm) {
    const def = ss.getSheetByName(nm);
    if (def && def.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(def);
  });
  props_().setProperty('SETUP_VERSION', SETUP_VERSION);
}

function formatTable_(ss, name) {
  const schema = SCHEMA[name];
  const n = schema.length;
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  if (sh.getMaxColumns() < n) sh.insertColumnsAfter(sh.getMaxColumns(), n - sh.getMaxColumns());
  if (sh.getMaxColumns() > n) sh.deleteColumns(n + 1, sh.getMaxColumns() - n);
  if (sh.getMaxRows() < 500) sh.insertRowsAfter(sh.getMaxRows(), 500 - sh.getMaxRows());
  const rows = sh.getMaxRows();

  sh.getRange(1, 1, rows, n).setFontFamily('Roboto').setFontSize(10).setVerticalAlignment('middle');
  sh.getRange(1, 1, 1, n)
    .setValues([schema.map(function (f) { return f[1]; })])
    .setBackground(COLORS.header).setFontColor(COLORS.headerText).setFontWeight('bold')
    .setHorizontalAlignment('center').setWrap(true);
  sh.setRowHeight(1, 42);
  sh.setFrozenRows(1);
  if (name === SH.C || name === SH.P) sh.setFrozenColumns(name === SH.C ? 2 : 1);

  schema.forEach(function (f, i) {
    sh.setColumnWidth(i + 1, f[3] || 120);
    const col = sh.getRange(2, i + 1, rows - 1, 1);
    const fmt = numFmt_(f[2]);
    if (fmt) { try { col.setNumberFormat(fmt); } catch (e) { col.setNumberFormat('"₹"#,##0.00'); } }
    if (f[2] === 'money' || f[2] === 'int' || f[2] === 'num') col.setHorizontalAlignment('right');
    if (f[2] === 'date' || f[2] === 'bool' || f[0] === 'status' || f[0] === 'id') col.setHorizontalAlignment('center');
  });

  sh.getBandings().forEach(function (b) { b.remove(); });
  const band = sh.getRange(1, 1, rows, n).applyRowBanding(SpreadsheetApp.BandingTheme.GREEN, true, false);
  band.setHeaderRowColor(COLORS.header).setFirstRowColor('#FFFFFF').setSecondRowColor(COLORS.band);

  sh.setTabColor(TAB_COLORS[name] || COLORS.header);

  // Conditional formatting
  const rules = [];
  if (name === SH.C) {
    const st = sh.getRange(2, colIdx_(SH.C, 'status'), rows - 1, 1);
    rules.push(cf_(st, 'Completed', COLORS.green, COLORS.greenText));
    rules.push(cf_(st, 'Overdue', COLORS.red, COLORS.redText));
    rules.push(cf_(st, 'Due Today', COLORS.amber, COLORS.amberText));
    rules.push(cf_(st, 'Active', COLORS.blue, COLORS.blueText));
    const od = sh.getRange(2, colIdx_(SH.C, 'overdueAmount'), rows - 1, 1);
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenNumberGreaterThan(0).setFontColor(COLORS.redText).setBold(true).setRanges([od]).build());
    const bal = sh.getRange(2, colIdx_(SH.C, 'balance'), rows - 1, 1);
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenNumberGreaterThan(0).setFontColor('#B3261E').setRanges([bal]).build());
    sh.getRange(2, colIdx_(SH.C, 'name'), rows - 1, 1).setFontWeight('bold');
    try { sh.hideColumns(colIdx_(SH.C, 'shareKey')); } catch (e) {}
  }
  if (name === SH.P) {
    sh.getRange(2, colIdx_(SH.P, 'amount'), rows - 1, 1).setFontWeight('bold').setFontColor(COLORS.greenText);
    const md = sh.getRange(2, colIdx_(SH.P, 'mode'), rows - 1, 1);
    rules.push(cf_(md, 'Waiver', COLORS.amber, COLORS.amberText));
  }
  if (name === SH.K) {
    const tp = sh.getRange(2, colIdx_(SH.K, 'type'), rows - 1, 1);
    rules.push(cf_(tp, 'Investment', COLORS.green, COLORS.greenText));
    rules.push(cf_(tp, 'Withdrawal', COLORS.red, COLORS.redText));
  }
  if (name === SH.R) {
    const rs = sh.getRange(2, colIdx_(SH.R, 'status'), rows - 1, 1);
    rules.push(cf_(rs, 'Pending', COLORS.amber, COLORS.amberText));
    rules.push(cf_(rs, 'Done', COLORS.grey, '#5F6368'));
  }
  if (name === SH.B) {
    const tp = sh.getRange(2, colIdx_(SH.B, 'type'), rows - 1, 1);
    rules.push(cf_(tp, 'Customer', COLORS.red, COLORS.redText));
    rules.push(cf_(tp, 'Payment', COLORS.amber, COLORS.amberText));
    rules.push(cf_(tp, 'Capital', COLORS.blue, COLORS.blueText));
    try { sh.hideColumns(colIdx_(SH.B, 'data1'), 6); } catch (e) {}
    rules.push(cf_(tp, 'Note', COLORS.amber, COLORS.amberText));
    rules.push(cf_(tp, 'Event', COLORS.blue, COLORS.blueText));
    rules.push(cf_(tp, 'Money', COLORS.green, COLORS.greenText));
    rules.push(cf_(tp, 'Invoice', COLORS.blue, COLORS.blueText));
    rules.push(cf_(tp, 'Quote', COLORS.blue, COLORS.blueText));
    rules.push(cf_(tp, 'Project', COLORS.amber, COLORS.amberText));
    rules.push(cf_(tp, 'Client', COLORS.green, COLORS.greenText));
    rules.push(cf_(tp, 'Card', COLORS.blue, COLORS.blueText));
    rules.push(cf_(tp, 'Place', COLORS.green, COLORS.greenText));
  }
  if (name === SH.BC) sh.getRange(2, colIdx_(SH.BC, 'name'), rows - 1, 1).setFontWeight('bold');
  if (name === SH.PL) sh.getRange(2, colIdx_(SH.PL, 'name'), rows - 1, 1).setFontWeight('bold');
  if (name === SH.M) {
    const tp = sh.getRange(2, colIdx_(SH.M, 'type'), rows - 1, 1);
    rules.push(cf_(tp, 'Income', COLORS.green, COLORS.greenText));
    rules.push(cf_(tp, 'Expense', COLORS.red, COLORS.redText));
    rules.push(cf_(tp, 'Transfer', COLORS.blue, COLORS.blueText));
    sh.getRange(2, colIdx_(SH.M, 'amount'), rows - 1, 1).setFontWeight('bold');
  }
  if (name === SH.I) {
    const st = sh.getRange(2, colIdx_(SH.I, 'status'), rows - 1, 1);
    rules.push(cf_(st, 'Paid', COLORS.green, COLORS.greenText));
    rules.push(cf_(st, 'Unpaid', COLORS.amber, COLORS.amberText));
    rules.push(cf_(st, 'Partly paid', COLORS.blue, COLORS.blueText));
    rules.push(cf_(st, 'Draft', COLORS.grey, '#5F6368'));
    rules.push(cf_(st, 'Cancelled', COLORS.red, COLORS.redText));
    sh.getRange(2, colIdx_(SH.I, 'number'), rows - 1, 1).setFontWeight('bold');
  }
  if (name === SH.N) {
    sh.getRange(2, colIdx_(SH.N, 'title'), rows - 1, 1).setFontWeight('bold');
    sh.getRange(2, colIdx_(SH.N, 'body'), rows - 1, 1).setWrap(true);
  }
  if (name === SH.X) {
    sh.getRange(2, 1, rows - 1, 1).setFontWeight('bold');
  }
  if (name === SH.Q) {
    const st = sh.getRange(2, colIdx_(SH.Q, 'status'), rows - 1, 1);
    rules.push(cf_(st, 'Accepted', COLORS.green, COLORS.greenText));
    rules.push(cf_(st, 'Converted', COLORS.blue, COLORS.blueText));
    rules.push(cf_(st, 'Sent', COLORS.amber, COLORS.amberText));
    rules.push(cf_(st, 'Declined', COLORS.red, COLORS.redText));
    rules.push(cf_(st, 'Draft', COLORS.grey, '#5F6368'));
    sh.getRange(2, colIdx_(SH.Q, 'number'), rows - 1, 1).setFontWeight('bold');
  }
  if (name === SH.PJ) {
    const st = sh.getRange(2, colIdx_(SH.PJ, 'status'), rows - 1, 1);
    rules.push(cf_(st, 'Active', COLORS.blue, COLORS.blueText));
    rules.push(cf_(st, 'Completed', COLORS.green, COLORS.greenText));
    rules.push(cf_(st, 'On hold', COLORS.amber, COLORS.amberText));
    rules.push(cf_(st, 'Cancelled', COLORS.red, COLORS.redText));
    sh.getRange(2, colIdx_(SH.PJ, 'name'), rows - 1, 1).setFontWeight('bold');
  }
  if (name === SH.CL) sh.getRange(2, colIdx_(SH.CL, 'name'), rows - 1, 1).setFontWeight('bold');
  if (name === SH.F) { try { sh.hideColumns(colIdx_(SH.F, 'data1'), 6); } catch (e) {} }
  if (name === SH.C) {
    const lf = sh.getRange(2, colIdx_(SH.C, 'lateFee'), rows - 1, 1);
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenNumberGreaterThan(0).setFontColor(COLORS.amberText).setBold(true).setRanges([lf]).build());
  }
  sh.setConditionalFormatRules(rules);
  return sh;
}

function cf_(range, text, bg, fg) {
  return SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(text)
    .setBackground(bg).setFontColor(fg).setBold(true).setRanges([range]).build();
}

function numFmt_(type) {
  switch (type) {
    case 'text': return '@';
    case 'money': return MONEY_FMT;
    case 'int': return '0';
    case 'date': return 'dd-mmm-yyyy';
    case 'datetime': return 'dd-mmm-yyyy hh:mm AM/PM';
    default: return null;
  }
}

function setupSettings_(ss) {
  const sh = ss.getSheetByName(SH.S) || ss.insertSheet(SH.S);
  if (sh.getMaxColumns() > 3) sh.deleteColumns(4, sh.getMaxColumns() - 3);
  sh.getRange(1, 1, 1, 3).setValues([['Key', 'Value', 'Description']])
    .setBackground(COLORS.header).setFontColor('#FFFFFF').setFontWeight('bold').setHorizontalAlignment('center');
  sh.setRowHeight(1, 38);
  sh.setFrozenRows(1);
  sh.setColumnWidth(1, 190); sh.setColumnWidth(2, 420); sh.setColumnWidth(3, 420);
  sh.getRange(2, 2, sh.getMaxRows() - 1, 1).setNumberFormat('@');
  const existing = {};
  const last = sh.getLastRow();
  if (last >= 2) sh.getRange(2, 1, last - 1, 1).getValues().forEach(function (r) { existing[String(r[0])] = true; });
  const add = DEFAULT_SETTINGS.filter(function (d) { return !existing[d[0]]; });
  if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, 3).setValues(add);
  const rows = sh.getLastRow();
  sh.getRange(2, 1, rows - 1, 3).setVerticalAlignment('top').setWrap(true).setFontFamily('Roboto');
  sh.getRange(2, 1, rows - 1, 1).setFontWeight('bold').setFontColor(COLORS.title).setBackground(COLORS.label);
  sh.getRange(2, 3, rows - 1, 1).setFontColor('#5F6368').setFontStyle('italic');
  sh.setTabColor(TAB_COLORS.Settings);
}

function setupDashboard_(ss) {
  const sh = ss.getSheetByName(SH.D) || ss.insertSheet(SH.D);
  sh.getCharts().forEach(function (ch) { sh.removeChart(ch); });
  sh.clear();
  try { sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).breakApart(); } catch (e) {}
  if (sh.getMaxColumns() < 11) sh.insertColumnsAfter(sh.getMaxColumns(), 11 - sh.getMaxColumns());
  sh.setHiddenGridlines(true);
  sh.setTabColor(TAB_COLORS.Dashboard);
  [18, 210, 150, 18, 210, 150, 18, 130, 100, 140, 18].forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
  sh.getRange(1, 1, sh.getMaxRows(), 11).setFontFamily('Roboto').setVerticalAlignment('middle');

  const C = function (k) { return rng_(SH.C, k); };
  const P = function (k) { return rng_(SH.P, k); };
  const K = function (k) { return rng_(SH.K, k); };

  sh.getRange('B1:J1').merge().setValue(APP_NAME + '  |  Business Dashboard')
    .setBackground(COLORS.header).setFontColor('#FFFFFF').setFontSize(16).setFontWeight('bold').setHorizontalAlignment('left');
  sh.setRowHeight(1, 46);
  sh.getRange('B2:F2').merge().setFormula('="Live figures  |  Updated "&TEXT(NOW(),"dd-mmm-yyyy hh:mm AM/PM")')
    .setFontColor('#5F6368').setFontStyle('italic');

  const section = function (a1, text) {
    sh.getRange(a1).merge().setValue(text).setBackground(COLORS.title).setFontColor('#FFFFFF')
      .setFontWeight('bold').setFontSize(10).setHorizontalAlignment('left');
  };
  section('B4:C4', 'PORTFOLIO');
  section('E4:F4', 'INTEREST & CASH');

  const left = [
    ['Capital Invested', '=SUMIF(' + K('type') + ',"Investment",' + K('amount') + ')-SUMIF(' + K('type') + ',"Withdrawal",' + K('amount') + ')'],
    ['Total Disbursed (Principal)', '=SUM(' + C('principal') + ')'],
    ['Principal With Customers', '=C6-(C9-F6)'],
    ['Total Receivable', '=SUM(' + C('totalPayable') + ')'],
    ['Total Collected', '=SUM(' + P('amount') + ')'],
    ['Outstanding Balance', '=SUM(' + C('balance') + ')'],
    ['Overdue Amount', '=SUM(' + C('overdueAmount') + ')']
  ];
  const right = [
    ['Interest Expected', '=SUM(' + C('interest') + ')'],
    ['Interest Earned', '=SUMPRODUCT(ARRAYFORMULA(IFERROR(IF(' + C('totalPaid') + '>' + C('totalPayable') + ',' + C('totalPayable') + ',' + C('totalPaid') + ')*' + C('interest') + '/' + C('totalPayable') + ',0)))'],
    ['Interest Pending', '=F5-F6'],
    ['Cash In Hand', '=C5-C6+C9'],
    ["Today's Collection", '=SUMIF(' + P('date') + ',TODAY(),' + P('amount') + ')'],
    ["This Month's Collection", '=SUMIFS(' + P('amount') + ',' + P('date') + ',">="&(EOMONTH(TODAY(),-1)+1),' + P('date') + ',"<="&EOMONTH(TODAY(),0))'],
    ['Collection Rate', '=IFERROR(C9/C8,0)'],
    ['Late Fees Collected', '=SUMPRODUCT(ARRAYFORMULA(IF(' + C('totalPaid') + '>' + C('totalPayable') + ',' + C('totalPaid') + '-' + C('totalPayable') + ',0)))']
  ];
  left.forEach(function (m, i) { metric_(sh, 5 + i, 2, m[0], m[1], MONEY_FMT); });
  right.forEach(function (m, i) { metric_(sh, 5 + i, 5, m[0], m[1], i === 6 ? '0.0%' : MONEY_FMT); });
  sh.getRange('F12').setFontColor(COLORS.amberText);
  sh.getRange('C11').setFontColor(COLORS.redText);
  sh.getRange('C10').setFontColor('#B3261E');
  sh.getRange('F6').setFontColor(COLORS.greenText);

  section('B13:C13', 'CUSTOMERS');
  const st = C('status');
  [
    ['Total Profiles', '=COUNTA(' + C('id') + ')'],
    ['Active', '=COUNTIF(' + st + ',"Active")'],
    ['Due Today', '=COUNTIF(' + st + ',"Due Today")'],
    ['Overdue', '=COUNTIF(' + st + ',"Overdue")'],
    ['Completed / Collected', '=COUNTIF(' + st + ',"Completed")']
  ].forEach(function (m, i) { metric_(sh, 14 + i, 2, m[0], m[1], '0'); });
  sh.getRange('C17').setFontColor(COLORS.redText);
  sh.getRange('C18').setFontColor(COLORS.greenText);

  section('E13:F13', 'QUICK RATIOS');
  [
    ['Avg Loan Size', '=IFERROR(C6/C14,0)', MONEY_FMT],
    ['Overdue % of Outstanding', '=IFERROR(C11/C10,0)', '0.0%'],
    ['Interest Yield (Expected)', '=IFERROR(F5/C6,0)', '0.0%'],
    ['Capital Deployed', '=IFERROR(C7/C5,0)', '0.0%'],
    ['Payments Recorded', '=COUNTA(' + P('id') + ')', '0']
  ].forEach(function (m, i) { metric_(sh, 14 + i, 5, m[0], m[1], m[2]); });

  section('H4:J4', 'STATUS BREAKDOWN');
  sh.getRange('H5:J5').setValues([['Status', 'Customers', 'Balance']])
    .setBackground(COLORS.label).setFontWeight('bold').setFontColor(COLORS.labelText);
  ['Active', 'Due Today', 'Overdue', 'Completed'].forEach(function (s, i) {
    const r = 6 + i;
    sh.getRange(r, 8).setValue(s).setFontWeight('bold');
    sh.getRange(r, 9).setFormula('=COUNTIF(' + st + ',H' + r + ')').setHorizontalAlignment('center');
    sh.getRange(r, 10).setFormula('=SUMIF(' + st + ',H' + r + ',' + C('balance') + ')').setNumberFormat(MONEY_FMT);
  });
  sh.getRange('H6').setFontColor(COLORS.blueText);
  sh.getRange('H7').setFontColor(COLORS.amberText);
  sh.getRange('H8').setFontColor(COLORS.redText);
  sh.getRange('H9').setFontColor(COLORS.greenText);
  sh.getRange('H5:J9').setBorder(true, true, true, true, true, true, '#D0E3DD', SpreadsheetApp.BorderStyle.SOLID);

  section('B20:F20', 'MONTHLY COLLECTIONS');
  sh.getRange('B21').setFormula(
    '=IFERROR(QUERY({ARRAYFORMULA(IF(' + P('date') + '="","",TEXT(' + P('date') + ',"yyyy-mm"))),' + P('amount') + '},' +
    '"select Col1, sum(Col2), count(Col2) where Col1 <> \'\' group by Col1 order by Col1 label Col1 \'Month\', sum(Col2) \'Collected\', count(Col2) \'Payments\'",0),"No payments yet")');
  sh.getRange('B21:D21').setBackground(COLORS.label).setFontWeight('bold').setFontColor(COLORS.labelText);
  sh.getRange('C22:C80').setNumberFormat(MONEY_FMT);

  try {
    const pie = sh.newChart().setChartType(Charts.ChartType.PIE)
      .addRange(sh.getRange('H5:I9')).setNumHeaders(1)
      .setPosition(11, 8, 0, 0)
      .setOption('title', 'Customers by Status').setOption('pieHole', 0.55)
      .setOption('colors', ['#1967D2', '#F29900', '#D93025', '#1E8E3E'])
      .setOption('legend', { position: 'right' })
      .setOption('width', 400).setOption('height', 250).build();
    sh.insertChart(pie);
    const col = sh.newChart().setChartType(Charts.ChartType.COLUMN)
      .addRange(sh.getRange('B21:C60')).setNumHeaders(1)
      .setPosition(24, 8, 0, 0)
      .setOption('title', 'Monthly Collections').setOption('colors', ['#0F766E'])
      .setOption('legend', { position: 'none' })
      .setOption('width', 400).setOption('height', 260).build();
    sh.insertChart(col);
  } catch (e) { /* charts are optional */ }
}

function metric_(sh, row, col, label, formula, fmt) {
  sh.getRange(row, col).setValue(label).setBackground(COLORS.label).setFontColor(COLORS.labelText).setFontSize(10);
  const v = sh.getRange(row, col + 1).setFormula(formula).setFontWeight('bold').setFontSize(12)
    .setFontColor(COLORS.value).setHorizontalAlignment('right').setBackground('#FFFFFF');
  try { v.setNumberFormat(fmt); } catch (e) { v.setNumberFormat('#,##0'); }
  sh.getRange(row, col, 1, 2).setBorder(true, true, true, true, null, null, '#D0E3DD', SpreadsheetApp.BorderStyle.SOLID);
  sh.setRowHeight(row, 28);
}

function installTriggers_() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'dailyJob') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('dailyJob').timeBased().atHour(8).everyDays(1).create();
}

/* =====================================================================
 * AUTH
 * ===================================================================== */
function initAuth_() {
  const p = props_();
  if (!p.getProperty('ADMIN_HASH')) {
    setPassword_('admin', DEFAULT_PASSWORD);
    p.setProperty('MUST_CHANGE', '1');
  }
}

function setPassword_(role, pwd) {
  const R = role.toUpperCase();
  const salt = Utilities.getUuid() + Utilities.getUuid();
  const obj = {};
  obj[R + '_SALT'] = salt;
  obj[R + '_HASH'] = hash_(pwd, salt);
  props_().setProperties(obj);
}

function hash_(pwd, salt) {
  let h = salt + '|' + pwd;
  for (let i = 0; i < HASH_ROUNDS; i++) {
    h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + '|' + salt, Utilities.Charset.UTF_8));
  }
  return h;
}

function checkPwd_(role, pwd) {
  const R = role.toUpperCase();
  const p = props_();
  const salt = p.getProperty(R + '_SALT'), hh = p.getProperty(R + '_HASH');
  if (!salt || !hh || !pwd) return false;
  return safeEq_(hash_(pwd, salt), hh);
}

function safeEq_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

function validatePwd_(p) {
  p = String(p || '');
  if (p.length < 8) throw err_('Password must be at least 8 characters.');
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) throw err_('Password must include at least one letter and one number.');
  if (p === DEFAULT_PASSWORD) throw err_('Please choose a password different from the default.');
}

function login_(req) {
  const cache = CacheService.getScriptCache();
  const lockedUntil = Number(cache.get('LOCK_UNTIL') || 0);
  if (Date.now() < lockedUntil) {
    throw err_('Too many failed attempts. Try again in ' + Math.ceil((lockedUntil - Date.now()) / 60000) + ' minute(s).', 'LOCKED');
  }
  const pwd = String(req.password || '');
  let role = null;
  if (checkPwd_('admin', pwd)) role = 'admin';
  else if (checkPwd_('staff', pwd)) role = 'staff';

  if (!role) {
    const fails = Number(cache.get('FAILS') || 0) + 1;
    cache.put('FAILS', String(fails), LOCK_MINUTES * 60);
    if (fails >= MAX_FAILS) {
      cache.put('LOCK_UNTIL', String(Date.now() + LOCK_MINUTES * 60000), LOCK_MINUTES * 60);
      cache.remove('FAILS');
      log_('-', 'Login locked', MAX_FAILS + ' failed attempts. Locked for ' + LOCK_MINUTES + ' minutes.');
    }
    Utilities.sleep(1000);
    throw err_('Incorrect password. ' + Math.max(0, MAX_FAILS - fails) + ' attempt(s) left.', 'BAD_LOGIN');
  }
  cache.remove('FAILS');
  cleanSessions_();
  const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  props_().setProperty('S_' + token, JSON.stringify({ role: role, exp: Date.now() + SESSION_HOURS * 3600000 }));
  log_(role, 'Login', 'Signed in');
  return {
    token: token, role: role, expiresInHours: SESSION_HOURS,
    mustChange: role === 'admin' && props_().getProperty('MUST_CHANGE') === '1'
  };
}

function session_(token) {
  if (!token) throw err_('Please login to continue.', 'AUTH');
  const raw = props_().getProperty('S_' + token);
  if (!raw) throw err_('Session expired. Please login again.', 'AUTH');
  const s = JSON.parse(raw);
  if (Date.now() > s.exp) { props_().deleteProperty('S_' + token); throw err_('Session expired. Please login again.', 'AUTH'); }
  return s;
}

function cleanSessions_() {
  const p = props_(), all = p.getProperties(), now = Date.now();
  Object.keys(all).forEach(function (k) {
    if (k.indexOf('S_') === 0) {
      try { if (JSON.parse(all[k]).exp < now) p.deleteProperty(k); } catch (e) { p.deleteProperty(k); }
    }
  });
}

function clearSessions_(exceptToken, onlyRole) {
  const p = props_(), all = p.getProperties();
  Object.keys(all).forEach(function (k) {
    if (k.indexOf('S_') !== 0 || k === 'S_' + exceptToken) return;
    if (onlyRole) { try { if (JSON.parse(all[k]).role !== onlyRole) return; } catch (e) {} }
    p.deleteProperty(k);
  });
}

function logout_(req) { props_().deleteProperty('S_' + req.token); return { done: true }; }

function logoutAll_(req, ctx) {
  clearSessions_(ctx.token);
  log_(ctx.role, 'Logout all', 'All other devices were logged out');
  return { done: true };
}

function changePassword_(req, ctx) {
  if (!checkPwd_('admin', String(req.current || ''))) throw err_('Current password is incorrect.');
  validatePwd_(req.newPassword);
  setPassword_('admin', String(req.newPassword));
  props_().deleteProperty('MUST_CHANGE');
  clearSessions_(ctx.token);
  log_('admin', 'Password changed', 'Admin password changed. Other devices logged out.');
  return { done: true };
}

function setStaffPassword_(req, ctx) {
  if (!checkPwd_('admin', String(req.adminPassword || ''))) throw err_('Admin password is incorrect.');
  const pwd = String(req.password || '');
  if (!pwd) {
    props_().deleteProperty('STAFF_HASH');
    props_().deleteProperty('STAFF_SALT');
    clearSessions_(ctx.token, 'staff');
    log_('admin', 'Staff access removed', '');
    return { staff: false };
  }
  validatePwd_(pwd);
  if (checkPwd_('admin', pwd)) throw err_('Staff password must be different from the admin password.');
  setPassword_('staff', pwd);
  clearSessions_(ctx.token, 'staff');
  log_('admin', 'Staff password set', '');
  return { staff: true };
}

/* =====================================================================
 * DATA LAYER
 * ===================================================================== */
function ss_() {
  let ss = null;
  try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) {}
  if (!ss) {
    const id = props_().getProperty('SPREADSHEET_ID');
    if (id) ss = SpreadsheetApp.openById(id);
  }
  if (!ss) throw err_('Spreadsheet not found. Open Extensions > Apps Script from inside your Google Sheet and run setup.');
  return ss;
}
function props_() { return PropertiesService.getScriptProperties(); }
function tz_() { return Session.getScriptTimeZone() || 'Asia/Kolkata'; }
function sheet_(name) {
  const sh = ss_().getSheetByName(name);
  if (!sh) { setupSheets_(); return ss_().getSheetByName(name); }
  return sh;
}
function colIdx_(name, key) {
  const i = SCHEMA[name].findIndex(function (f) { return f[0] === key; });
  if (i < 0) throw err_('Unknown column ' + key);
  return i + 1;
}
function typeOf_(name, key) { return SCHEMA[name][colIdx_(name, key) - 1][2]; }
function colLetter_(n) { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
function rng_(name, key) { const L = colLetter_(colIdx_(name, key)); return "'" + name + "'!" + L + '2:' + L; }

function fmtDate_(d) { return Utilities.formatDate(d, tz_(), 'yyyy-MM-dd'); }
function parseDate_(v) {
  if (v instanceof Date) return new Date(v.getFullYear(), v.getMonth(), v.getDate());
  const m = String(v || '').match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}
function validDate_(v, label) {
  const d = parseDate_(v);
  if (!d || isNaN(d.getTime())) throw err_((label || 'Date') + ' is not valid.');
  return fmtDate_(d);
}
function addMonths_(d, n) {
  const day = d.getDate();
  const t = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const dim = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  t.setDate(Math.min(day, dim));
  return t;
}
function round2_(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function num_(v) { const n = Number(v); return isFinite(n) ? n : 0; }
function clean_(v, max) { return String(v == null ? '' : v).trim().slice(0, max || 500); }
function cleanPhone_(v) { return String(v || '').replace(/[^\d+]/g, '').slice(0, 15); }
function randKey_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 14); }

function nextId_(prefix, start) {
  const p = props_(), key = 'SEQ_' + prefix;
  const n = Number(p.getProperty(key) || start) + 1;
  p.setProperty(key, String(n));
  return prefix + n;
}

function fromCell_(v, type) {
  switch (type) {
    case 'money': case 'num': case 'int': return v === '' || v == null ? 0 : (Number(v) || 0);
    case 'bool': return v === true || String(v).toUpperCase() === 'TRUE' || String(v).toLowerCase() === 'yes';
    case 'date': return v instanceof Date ? fmtDate_(v) : (v ? String(v) : '');
    case 'datetime': return v instanceof Date ? Utilities.formatDate(v, tz_(), "yyyy-MM-dd'T'HH:mm:ss") : (v ? String(v) : '');
    default: return v == null ? '' : String(v);
  }
}

function toCell_(v, type) {
  switch (type) {
    case 'money': case 'num': return v === '' || v == null ? '' : round2_(v);
    case 'int': return v === '' || v == null ? '' : Math.round(Number(v) || 0);
    case 'bool': return !!v;
    case 'date': { if (!v) return ''; const d = parseDate_(v); return d || ''; }
    case 'datetime': { if (!v) return ''; if (v instanceof Date) return v; const d = new Date(v); return isNaN(d.getTime()) ? '' : d; }
    // Text columns are formatted as plain text (@), so only a leading "=" needs escaping.
    default: { const s = v == null ? '' : String(v); return s.charAt(0) === '=' ? "'" + s : s; }
  }
}

function rowObj_(name, row, rowNum) {
  const o = { _row: rowNum };
  SCHEMA[name].forEach(function (f, j) { o[f[0]] = fromCell_(row[j], f[2]); });
  return o;
}

function readTable_(name) {
  const sh = sheet_(name), n = SCHEMA[name].length, last = sh.getLastRow();
  if (last < 2) return [];
  const vals = sh.getRange(2, 1, last - 1, n).getValues();
  const out = [];
  vals.forEach(function (r, i) { if (r[0] !== '' && r[0] != null) out.push(rowObj_(name, r, i + 2)); });
  return out;
}

function findRow_(sh, id) {
  const last = sh.getLastRow();
  if (last < 2 || !id) return 0;
  const ids = sh.getRange(2, 1, last - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(id)) return i + 2;
  return 0;
}

function getById_(name, id) {
  const sh = sheet_(name), row = findRow_(sh, id);
  if (!row) return null;
  return rowObj_(name, sh.getRange(row, 1, 1, SCHEMA[name].length).getValues()[0], row);
}

function ensureRows_(sh, row) {
  if (row > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), Math.max(200, row - sh.getMaxRows()));
}

function appendObj_(name, obj) {
  const sh = sheet_(name), sc = SCHEMA[name];
  const row = Math.max(sh.getLastRow() + 1, 2);
  ensureRows_(sh, row);
  sh.getRange(row, 1, 1, sc.length).setValues([sc.map(function (f) { return toCell_(obj[f[0]], f[2]); })]);
  return row;
}

function writeObj_(name, obj) {
  const sh = sheet_(name), sc = SCHEMA[name], row = findRow_(sh, obj.id);
  if (!row) throw err_('Record not found: ' + obj.id);
  sh.getRange(row, 1, 1, sc.length).setValues([sc.map(function (f) { return toCell_(obj[f[0]], f[2]); })]);
}

function deleteById_(name, id) {
  const sh = sheet_(name), row = findRow_(sh, id);
  if (!row) throw err_('Record not found: ' + id);
  sh.deleteRow(row);
}

function deleteWhere_(name, pred) {
  const sh = sheet_(name), n = SCHEMA[name].length, last = sh.getLastRow();
  if (last < 2) return 0;
  const rng = sh.getRange(2, 1, last - 1, n);
  const vals = rng.getValues();
  const keep = [];
  let removed = 0;
  vals.forEach(function (r) {
    if (r[0] !== '' && pred(rowObj_(name, r, 0))) removed++;
    else if (r[0] !== '') keep.push(r.map(function (v) { return typeof v === 'string' && v.charAt(0) === '=' ? "'" + v : v; }));
  });
  if (!removed) return 0;
  rng.clearContent();
  if (keep.length) sh.getRange(2, 1, keep.length, n).setValues(keep);
  return removed;
}

function log_(user, action, details) {
  try {
    const sh = sheet_(SH.L);
    const row = Math.max(sh.getLastRow() + 1, 2);
    ensureRows_(sh, row);
    sh.getRange(row, 1, 1, 4).setValues([[new Date(), user, action, String(details || '').slice(0, 1000)]]);
    if (row > 3000) sh.deleteRows(2, 1000);
  } catch (e) {}
}

/* =====================================================================
 * SETTINGS
 * ===================================================================== */
function readSettings_() {
  const out = {};
  DEFAULT_SETTINGS.forEach(function (d) { out[d[0]] = d[1]; });
  const sh = sheet_(SH.S), last = sh.getLastRow();
  if (last >= 2) sh.getRange(2, 1, last - 1, 2).getValues().forEach(function (r) {
    if (r[0]) out[String(r[0])] = r[1] == null ? '' : String(r[1]);
  });
  return out;
}

function saveSettings_(req, ctx) {
  const input = req.settings || {};
  const allowed = {};
  DEFAULT_SETTINGS.forEach(function (d) { allowed[d[0]] = true; });
  const keys = Object.keys(input).filter(function (k) { return allowed[k]; });
  if (!keys.length) throw err_('Nothing to save.');

  if (keys.indexOf('UPI_ID') >= 0 || keys.indexOf('UPI_NAME') >= 0) {
    if (!checkPwd_('admin', String(req.password || ''))) throw err_('Admin password is required to change UPI details.');
    const upi = clean_(input.UPI_ID, 100);
    if (upi && !/^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z0-9.\-]{2,64}$/.test(upi)) throw err_('UPI ID looks invalid. Example: yourname@okaxis');
  }
  if (input.PUBLIC_URL && !/^https?:\/\//i.test(String(input.PUBLIC_URL))) throw err_('Website URL must start with https://');
  // Turning the late fee on never charges for the past: fees count from today.
  if (keys.indexOf('LATE_FEE') >= 0 && yes_(input.LATE_FEE) && !yes_(readSettings_().LATE_FEE)) {
    input.LATE_FEE_FROM = fmtDate_(new Date());
    if (keys.indexOf('LATE_FEE_FROM') < 0) keys.push('LATE_FEE_FROM');
  }
  if (keys.indexOf('LATE_FEE_VALUE') >= 0 && (num_(input.LATE_FEE_VALUE) < 0 || num_(input.LATE_FEE_VALUE) > 100000)) throw err_('Late fee value looks wrong.');

  const sh = sheet_(SH.S);
  const last = sh.getLastRow();
  const keyCol = last >= 2 ? sh.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
  const old = readSettings_();
  keys.forEach(function (k) {
    const v = clean_(input[k], 2000);
    const idx = keyCol.indexOf(k);
    if (idx >= 0) sh.getRange(idx + 2, 2).setValue(v);
    else {
      const desc = (DEFAULT_SETTINGS.filter(function (d) { return d[0] === k; })[0] || [])[2] || '';
      sh.appendRow([k, v, desc]);
    }
    if (k === 'UPI_ID' && old.UPI_ID !== v) log_(ctx.role, 'UPI changed', (old.UPI_ID || '(blank)') + ' -> ' + (v || '(blank)'));
  });
  log_(ctx.role, 'Settings updated', keys.join(', '));
  return { saved: keys };
}

/* =====================================================================
 * LOAN MATHS
 * ===================================================================== */
function schedule_(c) {
  const n = c.frequency === 'One-time' ? 1 : Math.max(1, Math.min(2000, Math.round(Number(c.installments) || 1)));
  const first = parseDate_(c.firstDueDate || c.startDate);
  if (!first) return [];
  const out = [];
  if (c.frequency === 'Daily') {
    const d = new Date(first.getTime());
    let guard = 0;
    while (out.length < n && guard < 6000) {
      if (!(c.skipSundays && d.getDay() === 0)) out.push(fmtDate_(d));
      d.setDate(d.getDate() + 1);
      guard++;
    }
  } else if (c.frequency === 'Weekly') {
    for (let i = 0; i < n; i++) out.push(fmtDate_(new Date(first.getFullYear(), first.getMonth(), first.getDate() + 7 * i)));
  } else if (c.frequency === 'Monthly') {
    for (let i = 0; i < n; i++) out.push(fmtDate_(addMonths_(first, i)));
  } else {
    out.push(fmtDate_(first));
  }
  return out;
}

/* Late fee settings, read once per request. */
function lateCfg_(s) {
  s = s || readSettings_();
  return {
    on: yes_(s.LATE_FEE), fixed: /^fixed$/i.test(String(s.LATE_FEE_TYPE || '').trim()),
    value: Math.max(0, num_(s.LATE_FEE_VALUE)), grace: Math.max(0, Math.round(num_(s.LATE_FEE_GRACE))),
    cap: Math.max(0, num_(s.LATE_FEE_CAP)), from: /^\d{4}-\d{2}-\d{2}$/.test(String(s.LATE_FEE_FROM || '')) ? String(s.LATE_FEE_FROM) : ''
  };
}

function dayNum_(ymd) { const d = parseDate_(ymd); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000); }

/* Late fee for one loan. Payments clear installments in order; an installment that is still
 * unpaid after the grace days is charged either a fixed fee once, or a % a month on its unpaid
 * part for each day it stays unpaid. Only days on or after LATE_FEE_FROM count.
 * The website has the same formula (js/app.js lateFee). */
function lateFee_(c, paysAsc, today, cfg) {
  if (!cfg || !cfg.on || !cfg.value || c.lateFeeOff || !cfg.from) return 0;
  const total = round2_(c.totalPayable), sched = schedule_(c), n = sched.length;
  if (!n || total <= 0) return 0;
  const inst = c.installmentAmount > 0 ? c.installmentAmount : total / n;
  const expBy = function (k) { return k >= n ? total : Math.min(total, k * inst); };
  const pts = []; let cum = 0;
  paysAsc.forEach(function (p) { cum = round2_(cum + (Number(p.amount) || 0)); pts.push({ d: dayNum_(p.date), cum: cum }); });
  const dues = sched.map(function (d, k) { return { d: dayNum_(d), need: expBy(k + 1), amt: expBy(k + 1) - expBy(k) }; });
  return feeCore_(dues, pts, today, cfg);
}

/* dues: [{ d: day number, need: total due by then, amt: this due }], pts: [{ d, cum: total paid by then }]. */
function feeCore_(dues, pts, today, cfg) {
  const cumAt = function (day) { let v = 0; for (let i = 0; i < pts.length && pts[i].d <= day; i++) v = pts[i].cum; return v; };
  const tDay = dayNum_(today), fromDay = dayNum_(cfg.from);
  let fee = 0;
  dues.forEach(function (x) {
    const start = Math.max(x.d + cfg.grace + 1, fromDay);
    if (start > tDay || x.amt <= 0) return;
    const need = x.need, amt = x.amt;
    if (cfg.fixed) {
      let cleared = null;
      for (let i = 0; i < pts.length; i++) if (pts[i].cum + 0.005 >= need) { cleared = pts[i].d; break; }
      if (cleared === null || cleared >= start) fee += cfg.value;
      return;
    }
    // Percent: walk day ranges between payments from start to today (inclusive).
    let day = start;
    const marks = pts.filter(function (p) { return p.d > start && p.d <= tDay; }).map(function (p) { return p.d; });
    marks.push(tDay + 1);
    marks.forEach(function (m) {
      if (m <= day) return;
      const unpaid = Math.max(0, Math.min(amt, need - cumAt(day)));
      fee += unpaid * cfg.value / 100 / 30 * (m - day);
      day = m;
    });
  });
  if (cfg.cap > 0) fee = Math.min(fee, cfg.cap);
  return Math.round(fee);
}

/* Interest-only loan. Interest falls due every month (on the first due date and the same day each
 * month after) while any principal is owed: a fixed amount, or rate % of the principal owed at the
 * start of that month. The principal is due on the last month of the term, or whenever the customer
 * settles when there is no term. A payment marked Interest goes to interest, one marked Principal
 * goes to principal, and an unmarked one clears unpaid interest first and the rest goes to principal.
 * Late fee (if on) applies to unpaid monthly interest only.
 * The website has the same formula (js/app.js ioCalc). */
function ioCalc_(c, pays, today, cfg) {
  const P = round2_(c.principal), fixed = c.interestMode === 'FLAT', rate = num_(c.rate), mi = round2_(c.monthlyInterest);
  const first = parseDate_(c.firstDueDate || c.startDate), term = Math.max(0, Math.round(num_(c.months)));
  const dueDate = function (n) { return fmtDate_(addMonths_(first, n)); };
  const amtFor = function (pr) { return pr <= 0.004 ? 0 : fixed ? mi : Math.round(pr * rate / 100); };
  let prin = P, charged = 0, intPaid = 0, paid = 0, last = '', k = 0;
  let periodStart = fmtDate_(parseDate_(c.startDate) || first), startPrin = P, frozen = false;
  const dues = [], intPts = [], after = [];
  const freeze = function () { if (!frozen) { startPrin = prin; frozen = true; } };
  const charge = function (upTo) {
    while (k < 2400) {
      const d = dueDate(k);
      if (d > upTo || prin <= 0.004) return;
      freeze();
      const a = amtFor(startPrin);
      charged = round2_(charged + a);
      dues.push({ date: d, amount: a, cum: charged });
      periodStart = d; frozen = false; k++;
    }
  };
  pays.forEach(function (p) {
    charge(p.date);
    if (p.date > periodStart) freeze();
    const amt = round2_(num_(p.amount));
    let toPrin = 0;
    if (p.towards !== 'Interest') {
      const pend = p.towards === 'Principal' ? 0 : Math.max(0, round2_(charged - intPaid));
      toPrin = Math.max(0, Math.min(round2_(amt - Math.min(amt, pend)), prin));
    }
    prin = round2_(prin - toPrin); intPaid = round2_(intPaid + amt - toPrin);
    paid = round2_(paid + amt); if (p.date > last) last = p.date;
    intPts.push({ d: dayNum_(p.date), cum: intPaid });
    after.push(Math.max(0, round2_(prin + charged - intPaid)));
  });
  charge(today);
  const feeOn = cfg && cfg.on && cfg.value && !c.lateFeeOff && cfg.from;
  const fee = feeOn ? feeCore_(dues.map(function (x) { return { d: dayNum_(x.date), need: x.cum, amt: x.amount }; }), intPts, today, cfg) : 0;
  const intOwed = Math.max(0, round2_(charged + fee - intPaid));
  const balance = round2_(prin + intOwed);
  const termEnd = term > 0 ? dueDate(term - 1) : '';
  let pastCharged = 0;
  dues.forEach(function (x) { if (x.date < today) pastCharged = x.cum; });
  let overdue = balance > 0 ? Math.max(0, round2_(pastCharged + fee - intPaid)) + (termEnd && termEnd < today ? prin : 0) : 0;
  if (overdue < 1) overdue = 0;
  const paidInst = dues.filter(function (x) { return x.cum <= intPaid + 0.005; }).length;
  // Next date money is due: the first unpaid month, else the next month not already paid in advance.
  let next = '', cum = charged, n = k;
  const unpaid = dues.filter(function (x) { return x.cum > intPaid + 0.005; })[0];
  if (unpaid) next = unpaid.date;
  else if (prin > 0.004) {
    for (let g = 0; g < 600; g++, n++) { cum = round2_(cum + amtFor(prin)); if (cum > intPaid + 0.005) { next = dueDate(n); break; } }
  }
  if (termEnd && prin > 0.004 && (!next || next > termEnd)) next = termEnd;
  if (balance <= 0) next = '';
  // Amount to collect now: interest up to the next due date (or today), plus principal when its date has come.
  let dueAmt = 0;
  if (balance > 0) {
    const target = next && next > today ? next : today;
    let need = 0;
    dues.forEach(function (x) { if (x.date <= target) need = x.cum; });
    for (let j = k, g = 0; g < 600 && prin > 0.004; j++, g++) { const d = dueDate(j); if (d > target) break; need = round2_(need + amtFor(prin)); }
    // Can be more than today's balance: it includes interest for the coming due date.
    dueAmt = round2_(Math.max(0, round2_(need + fee - intPaid)) + (termEnd && termEnd <= target ? prin : 0));
  }
  let status = 'Active';
  if (balance <= 0) status = 'Completed';
  else if (overdue > 0) status = 'Overdue';
  else if (next && next === today) status = 'Due Today';
  return {
    totalPaid: paid, balance: balance, paidInstallments: paidInst, nextDueDate: next, overdueAmount: overdue, lastPaymentDate: last,
    status: status, lateFee: fee, _after: after,
    interest: charged, totalPayable: round2_(P + charged), installments: term || dues.length,
    installmentAmount: prin > 0.004 ? amtFor(prin) : (dues.length ? dues[dues.length - 1].amount : amtFor(P)),
    finalDueDate: termEnd || (prin <= 0.004 ? last : ''), principalLeft: prin, interestPaid: intPaid,
    interestPending: Math.max(0, round2_(charged - intPaid)), dueAmount: dueAmt
  };
}

function computeLoan_(c, pays, today, cfg) {
  if (c.interestOnly) return ioCalc_(c, pays, today, cfg);
  const total = round2_(c.totalPayable);
  let paid = 0, last = '';
  pays.forEach(function (p) { paid += Number(p.amount) || 0; if (p.date > last) last = p.date; });
  paid = round2_(paid);
  const fee = lateFee_(c, pays, today, cfg);
  const feeOut = Math.max(0, round2_(fee - Math.max(0, paid - total)));
  const balance = Math.max(0, round2_(total + fee - paid));
  const sched = schedule_(c);
  const n = sched.length || 1;
  const inst = c.installmentAmount > 0 ? c.installmentAmount : total / n;
  const expBy = function (k) { return k >= n ? total : Math.min(total, k * inst); };
  const pastCount = sched.filter(function (d) { return d < today; }).length;
  let overdue = balance > 0 ? Math.max(0, round2_(expBy(pastCount) - paid)) + feeOut : 0;
  if (overdue < 1) overdue = 0;
  let paidInst = 0;
  for (let k = 1; k <= n; k++) { if (paid + 0.005 >= expBy(k)) paidInst = k; else break; }
  const nextDue = balance > 0 && sched.length ? sched[Math.min(paidInst, sched.length - 1)] : '';
  let status = 'Active';
  if (total > 0 && balance <= 0) status = 'Completed';
  else if (overdue > 0) status = 'Overdue';
  else if (nextDue && nextDue === today) status = 'Due Today';
  return { totalPaid: paid, balance: balance, paidInstallments: paidInst, nextDueDate: nextDue, overdueAmount: overdue, lastPaymentDate: last, status: status, lateFee: fee };
}

function cmpPay_(a, b) {
  const ka = a.date + ' ' + time24_(a.time) + ' ' + a.recordedAt;
  const kb = b.date + ' ' + time24_(b.time) + ' ' + b.recordedAt;
  return ka < kb ? -1 : ka > kb ? 1 : 0;
}

function time24_(t) {
  const m = String(t || '').match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
  if (!m) return '00:00';
  let h = Number(m[1]);
  if (m[3]) { const pm = m[3].toUpperCase() === 'PM'; if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; }
  return ('0' + h).slice(-2) + ':' + m[2];
}

function time12_(t) {
  const m = String(t || '').match(/^(\d{1,2}):(\d{2})/);
  if (!m) return Utilities.formatDate(new Date(), tz_(), 'hh:mm a');
  let h = Number(m[1]);
  const ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12; if (h === 0) h = 12;
  return ('0' + h).slice(-2) + ':' + m[2] + ' ' + ap;
}

function loadDb_() {
  const customers = readTable_(SH.C), payments = readTable_(SH.P);
  const capital = readTable_(SH.K), reminders = readTable_(SH.R);
  const today = fmtDate_(new Date());
  const cfg = lateCfg_();
  const byCust = {};
  payments.forEach(function (p) { (byCust[p.customerId] = byCust[p.customerId] || []).push(p); });
  let dirty = false, paymentsDirty = false;
  customers.forEach(function (c) {
    const list = (byCust[c.id] || []).sort(cmpPay_);
    const d = computeLoan_(c, list, today, cfg);
    let run = round2_(c.totalPayable);
    list.forEach(function (p, i) {
      run = round2_(run - p.amount);
      const nb = d._after ? d._after[i] : Math.max(0, run);
      if (round2_(p.balanceAfter) !== nb) { p.balanceAfter = nb; p._dirty = true; paymentsDirty = true; }
    });
    if (c.interestOnly) IO_COLS.forEach(function (k) {
      if (String(c[k]) !== String(d[k])) { c[k] = d[k]; c._ioDirty = true; dirty = true; }
    });
    DERIVED.forEach(function (k) {
      if (String(c[k]) !== String(d[k])) { c[k] = d[k]; dirty = true; }
    });
    if (round2_(c.lateFee) !== d.lateFee) { c.lateFee = d.lateFee; c._feeDirty = true; dirty = true; }
  });
  return { customers: customers, payments: payments, capital: capital, reminders: reminders, today: today, dirty: dirty, paymentsDirty: paymentsDirty };
}

function writeDerived_(db) {
  if (db.dirty && db.customers.length) {
    const sh = sheet_(SH.C), start = colIdx_(SH.C, DERIVED[0]), last = sh.getLastRow();
    if (last >= 2) {
      const rng = sh.getRange(2, start, last - 1, DERIVED.length);
      const vals = rng.getValues();
      db.customers.forEach(function (c) {
        vals[c._row - 2] = DERIVED.map(function (k) { return toCell_(c[k], typeOf_(SH.C, k)); });
      });
      rng.setValues(vals);
      if (db.customers.some(function (c) { return c._feeDirty; })) {
        const fr = sh.getRange(2, colIdx_(SH.C, 'lateFee'), last - 1, 1), fv = fr.getValues();
        db.customers.forEach(function (c) { if (c._feeDirty) { fv[c._row - 2] = [round2_(c.lateFee)]; c._feeDirty = false; } });
        fr.setValues(fv);
      }
      if (db.customers.some(function (c) { return c._ioDirty; })) {
        IO_COLS.forEach(function (k) {
          const type = typeOf_(SH.C, k), r = sh.getRange(2, colIdx_(SH.C, k), last - 1, 1), v = r.getValues();
          db.customers.forEach(function (c) { if (c._ioDirty) v[c._row - 2] = [toCell_(c[k], type)]; });
          r.setValues(v);
        });
        db.customers.forEach(function (c) { c._ioDirty = false; });
      }
    }
    db.dirty = false;
  }
  if (db.paymentsDirty && db.payments.length) {
    const sh = sheet_(SH.P), col = colIdx_(SH.P, 'balanceAfter'), last = sh.getLastRow();
    if (last >= 2) {
      const rng = sh.getRange(2, col, last - 1, 1);
      const vals = rng.getValues();
      db.payments.forEach(function (p) { if (p._dirty) vals[p._row - 2] = [round2_(p.balanceAfter)]; });
      rng.setValues(vals);
    }
    db.paymentsDirty = false;
  }
}

function strip_(o) { const c = {}; Object.keys(o).forEach(function (k) { if (k.charAt(0) !== '_') c[k] = o[k]; }); return c; }

function pack_(db) {
  return {
    customers: db.customers.map(strip_),
    payments: db.payments.map(strip_),
    capital: db.capital.map(strip_),
    reminders: db.reminders.map(strip_),
    settings: readSettings_(),
    staffEnabled: !!props_().getProperty('STAFF_HASH'),
    today: db.today,
    serverTime: new Date().toISOString(),
    version: APP_VERSION
  };
}

function bootstrap_() {
  const db = loadDb_();
  if (db.dirty || db.paymentsDirty) {
    const lock = LockService.getScriptLock();
    if (lock.tryLock(5000)) { try { writeDerived_(db); } finally { lock.releaseLock(); } }
  }
  return pack_(db);
}

/* =====================================================================
 * CUSTOMERS
 * ===================================================================== */
function saveCustomer_(req, ctx) {
  const c = req.customer || {};
  const name = clean_(c.name, 120);
  const phone = cleanPhone_(c.phone);
  if (!name) throw err_('Customer name is required.');
  if (!/^\+?\d{10,13}$/.test(phone)) throw err_('Enter a valid mobile number (10 digits).');
  const email = clean_(c.email, 150);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw err_('Email address looks invalid.');

  const principal = round2_(num_(c.principal));
  if (principal <= 0) throw err_('Principal amount must be greater than zero.');
  if (c.interestOnly) return saveIoCustomer_(c, ctx, { name: name, phone: phone, email: email, principal: principal });
  const mode = c.interestMode === 'FLAT' ? 'FLAT' : 'PERCENT';
  const rate = round2_(num_(c.rate));
  const months = round2_(num_(c.months));
  let interest;
  if (mode === 'PERCENT') {
    if (rate < 0 || rate > 100) throw err_('Interest rate must be between 0 and 100.');
    if (months <= 0) throw err_('Duration (months) must be greater than zero.');
    interest = round2_(principal * rate * months / 100);
  } else {
    interest = round2_(num_(c.interest));
    if (interest < 0) throw err_('Interest amount cannot be negative.');
  }
  const total = round2_(principal + interest);
  const frequency = FREQUENCIES.indexOf(c.frequency) >= 0 ? c.frequency : 'Monthly';
  const installments = frequency === 'One-time' ? 1 : Math.round(num_(c.installments));
  if (installments < 1 || installments > 2000) throw err_('Number of installments must be between 1 and 2000.');
  let instAmt = round2_(num_(c.installmentAmount));
  if (instAmt <= 0) instAmt = Math.ceil(total / installments);
  if (instAmt > total) instAmt = total;

  const startDate = validDate_(c.startDate, 'Loan date');
  const firstDueDate = validDate_(c.firstDueDate || c.startDate, 'First due date');
  if (firstDueDate < startDate) throw err_('First due date cannot be before the loan date.');

  const rec = {
    name: name, phone: phone, altPhone: cleanPhone_(c.altPhone), email: email,
    address: clean_(c.address, 400), idProof: clean_(c.idProof, 120), guarantor: clean_(c.guarantor, 160),
    loanType: clean_(c.loanType, 40) || 'Custom', principal: principal, interestMode: mode,
    rate: mode === 'PERCENT' ? rate : (months > 0 ? round2_(interest / principal * 100 / months) : 0),
    months: months, interest: interest, totalPayable: total, frequency: frequency,
    installments: installments, installmentAmount: instAmt, skipSundays: frequency === 'Daily' && !!c.skipSundays,
    startDate: startDate, firstDueDate: firstDueDate,
    reminder: c.reminder !== false, notes: clean_(c.notes, 1000), updatedAt: new Date(),
    location: clean_(c.location, 500), language: LANGS.indexOf(c.language) >= 0 ? c.language : 'English',
    lateFeeOff: !!c.lateFeeOff, interestOnly: false, monthlyInterest: 0, principalLeft: '', interestPaid: '', interestPending: '', dueAmount: ''
  };
  const sched = schedule_(rec);
  rec.finalDueDate = sched[sched.length - 1] || firstDueDate;
  return storeCustomer_(c, rec, ctx, total);
}

/* Interest-only loan: interest every month (rate % or a fixed amount), principal at the end.
 * The term in months is optional: 0 means "until the customer settles". */
function saveIoCustomer_(c, ctx, b) {
  const mode = c.interestMode === 'FLAT' ? 'FLAT' : 'PERCENT';
  let rate = round2_(num_(c.rate)), mi;
  if (mode === 'PERCENT') {
    if (rate <= 0 || rate > 100) throw err_('Interest rate must be more than 0 and at most 100.');
    mi = Math.round(b.principal * rate / 100);
  } else {
    mi = round2_(num_(c.monthlyInterest));
    if (mi <= 0) throw err_('Enter the interest amount for each month.');
    if (mi > b.principal) throw err_('Monthly interest cannot be more than the principal.');
    rate = round2_(mi / b.principal * 100);
  }
  const months = Math.round(num_(c.months));
  if (months < 0 || months > 600) throw err_('Duration must be between 0 and 600 months (0 = not fixed).');
  const startDate = validDate_(c.startDate, 'Loan date');
  const firstDueDate = validDate_(c.firstDueDate || fmtDate_(addMonths_(parseDate_(startDate), 1)), 'First due date');
  if (firstDueDate < startDate) throw err_('First due date cannot be before the loan date.');
  const rec = {
    name: b.name, phone: b.phone, altPhone: cleanPhone_(c.altPhone), email: b.email,
    address: clean_(c.address, 400), idProof: clean_(c.idProof, 120), guarantor: clean_(c.guarantor, 160),
    loanType: 'Interest Only', principal: b.principal, interestMode: mode, rate: rate, months: months,
    interest: 0, totalPayable: b.principal, frequency: 'Monthly', installments: months, installmentAmount: mi,
    skipSundays: false, startDate: startDate, firstDueDate: firstDueDate,
    finalDueDate: months > 0 ? fmtDate_(addMonths_(parseDate_(firstDueDate), months - 1)) : '',
    reminder: c.reminder !== false, notes: clean_(c.notes, 1000), updatedAt: new Date(),
    location: clean_(c.location, 500), language: LANGS.indexOf(c.language) >= 0 ? c.language : 'English',
    lateFeeOff: !!c.lateFeeOff, interestOnly: true, monthlyInterest: mode === 'FLAT' ? mi : 0,
    principalLeft: b.principal, interestPaid: 0, interestPending: 0, dueAmount: 0
  };
  return storeCustomer_(c, rec, ctx, b.principal);
}

function storeCustomer_(c, rec, ctx, total) {
  const name = rec.name;

  if (c.id) {
    const cur = getById_(SH.C, c.id);
    if (!cur) throw err_('Customer not found.');
    const merged = Object.assign({}, cur, rec, { id: cur.id, shareKey: cur.shareKey || randKey_(), createdAt: cur.createdAt });
    writeObj_(SH.C, merged);
    if (cur.name !== name) {
      const sh = sheet_(SH.P), last = sh.getLastRow();
      if (last >= 2) {
        const idCol = sh.getRange(2, colIdx_(SH.P, 'customerId'), last - 1, 2).getValues();
        idCol.forEach(function (r, i) { if (String(r[0]) === cur.id) sh.getRange(i + 2, colIdx_(SH.P, 'customerName')).setValue(name); });
      }
    }
    log_(ctx.role, 'Customer updated', cur.id + ' ' + name + ' | Total ' + inr_(total));
    return { id: cur.id };
  }
  const id = nextId_('C', 1000);
  const obj = Object.assign({ id: id, shareKey: randKey_(), createdAt: new Date(), totalPaid: 0, balance: total, status: 'Active' }, rec);
  appendObj_(SH.C, obj);
  log_(ctx.role, 'Customer created', id + ' ' + name + ' | Principal ' + inr_(rec.principal) + (rec.interestOnly ? ' | Interest only ' + inr_(rec.installmentAmount) + '/month' : ' | Total ' + inr_(total)));
  return { id: id };
}

function deleteCustomer_(req, ctx) {
  const cur = getById_(SH.C, req.id);
  if (!cur) throw err_('Customer not found.');
  const pays = readTable_(SH.P).filter(function (p) { return p.customerId === cur.id; }).map(strip_);
  const rems = readTable_(SH.R).filter(function (r) { return r.customerId === cur.id; }).map(strip_);
  toBin_('Customer', cur.id, cur.name,
    'Total ' + inr_(cur.totalPayable) + ' | Paid ' + inr_(cur.totalPaid) + ' | ' + pays.length + ' payment(s)',
    { customer: strip_(cur), payments: pays, reminders: rems }, ctx);
  const np = deleteWhere_(SH.P, function (p) { return p.customerId === cur.id; });
  deleteWhere_(SH.R, function (r) { return r.customerId === cur.id; });
  deleteById_(SH.C, cur.id);
  log_(ctx.role, 'Customer moved to Bin', cur.id + ' ' + cur.name + ' | ' + np + ' payment(s) | Paid ' + inr_(cur.totalPaid));
  return { id: cur.id };
}

function setReminder_(req, ctx) {
  const cur = getById_(SH.C, req.id);
  if (!cur) throw err_('Customer not found.');
  cur.reminder = !!req.on;
  cur.updatedAt = new Date();
  writeObj_(SH.C, cur);
  return { id: cur.id, reminder: cur.reminder };
}

/* =====================================================================
 * PAYMENTS
 * ===================================================================== */
function paymentFields_(p) {
  const amount = round2_(num_(p.amount));
  if (amount <= 0) throw err_('Payment amount must be greater than zero.');
  const date = validDate_(p.date || fmtDate_(new Date()), 'Payment date');
  if (date > fmtDate_(new Date(Date.now() + 86400000))) throw err_('Payment date cannot be in the future.');
  const mode = PAY_MODES.indexOf(p.mode) >= 0 ? p.mode : 'Cash';
  return {
    amount: amount, date: date, time: time12_(p.time),
    day: Utilities.formatDate(parseDate_(date), tz_(), 'EEEE'),
    mode: mode, reference: clean_(p.reference, 80), note: clean_(p.note, 300),
    towards: pick_(p.towards, TOWARDS, '')
  };
}

function addPayment_(req, ctx) {
  const p = req.payment || {};
  const db = loadDb_();
  const c = db.customers.filter(function (x) { return x.id === p.customerId; })[0];
  if (!c) throw err_('Customer not found.');
  const clientId = clean_(p.clientId, 60);
  if (clientId) {
    // Offline sync safety: the same device payment is never saved twice.
    const dup = db.payments.filter(function (x) { return x.clientId === clientId; })[0];
    if (dup) return { id: dup.id, customerId: dup.customerId, duplicate: true };
  }
  const f = paymentFields_(p);
  // Interest-only: the customer may also pay the coming month's interest.
  const limit = c.interestOnly ? Math.max(c.balance, c.dueAmount) + c.installmentAmount : c.balance;
  if (f.amount > limit + 0.5 && !req.allowExcess) throw err_('Amount is more than the balance (' + inr_(c.balance) + ').');
  const id = nextId_('P', 100000);
  appendObj_(SH.P, Object.assign({
    id: id, customerId: c.id, customerName: c.name, clientId: clientId,
    balanceAfter: Math.max(0, round2_(c.balance - f.amount)), recordedBy: ctx.role, recordedAt: new Date()
  }, f));
  log_(ctx.role, req.offline ? 'Payment synced (offline)' : 'Payment added', id + ' | ' + c.id + ' ' + c.name + ' | ' + inr_(f.amount) + ' ' + f.mode + ' on ' + f.date + ' ' + f.time);
  return { id: id, customerId: c.id };
}

function updatePayment_(req, ctx) {
  const p = req.payment || {};
  const cur = getById_(SH.P, p.id);
  if (!cur) throw err_('Payment not found.');
  const f = paymentFields_(p);
  writeObj_(SH.P, Object.assign({}, cur, f));
  log_(ctx.role, 'Payment edited', cur.id + ' | ' + cur.customerName + ' | ' + inr_(cur.amount) + ' -> ' + inr_(f.amount));
  return { id: cur.id, customerId: cur.customerId };
}

function deletePayment_(req, ctx) {
  const cur = getById_(SH.P, req.id);
  if (!cur) throw err_('Payment not found.');
  toBin_('Payment', cur.id, cur.customerName, inr_(cur.amount) + ' on ' + cur.date + ' ' + cur.time + ' (' + cur.mode + ')', { payment: strip_(cur) }, ctx);
  deleteById_(SH.P, cur.id);
  log_(ctx.role, 'Payment moved to Bin', cur.id + ' | ' + cur.customerName + ' | ' + inr_(cur.amount) + ' on ' + cur.date);
  return { id: cur.id, customerId: cur.customerId };
}

/* =====================================================================
 * CAPITAL & REMINDERS
 * ===================================================================== */
function saveCapital_(req, ctx) {
  const e = req.entry || {};
  const amount = round2_(num_(e.amount));
  if (amount <= 0) throw err_('Amount must be greater than zero.');
  const rec = {
    date: validDate_(e.date || fmtDate_(new Date()), 'Date'),
    type: e.type === 'Withdrawal' ? 'Withdrawal' : 'Investment',
    amount: amount, note: clean_(e.note, 300)
  };
  if (e.id) {
    const cur = getById_(SH.K, e.id);
    if (!cur) throw err_('Entry not found.');
    writeObj_(SH.K, Object.assign({}, cur, rec));
    log_(ctx.role, 'Capital edited', cur.id + ' ' + rec.type + ' ' + inr_(amount));
    return { id: cur.id };
  }
  const id = nextId_('K', 1000);
  appendObj_(SH.K, Object.assign({ id: id, recordedAt: new Date() }, rec));
  log_(ctx.role, 'Capital ' + rec.type, id + ' ' + inr_(amount) + ' ' + rec.note);
  return { id: id };
}

function deleteCapital_(req, ctx) {
  const cur = getById_(SH.K, req.id);
  if (!cur) throw err_('Entry not found.');
  toBin_('Capital', cur.id, cur.type, inr_(cur.amount) + ' on ' + cur.date + (cur.note ? ' | ' + cur.note : ''), { entry: strip_(cur) }, ctx);
  deleteById_(SH.K, cur.id);
  log_(ctx.role, 'Capital moved to Bin', cur.id + ' ' + cur.type + ' ' + inr_(cur.amount));
  return { id: cur.id };
}

/* =====================================================================
 * BIN (soft delete, kept for BIN_DAYS days)
 * ===================================================================== */
const BIN_CHUNK = 45000;

function toBin_(type, refId, name, summary, data, ctx) {
  const json = Utilities.base64Encode(JSON.stringify(data), Utilities.Charset.UTF_8);
  if (json.length > BIN_CHUNK * 6) throw err_('This record is too large to move to the Bin. Export a statement first, then contact support.');
  const obj = { id: nextId_('B', 1000), type: type, refId: refId, name: name, summary: summary, deletedAt: new Date(), deletedBy: ctx.role };
  for (let i = 0; i < 6; i++) obj['data' + (i + 1)] = json.slice(i * BIN_CHUNK, (i + 1) * BIN_CHUNK);
  appendObj_(SH.B, obj);
}

function binData_(b) {
  let s = '';
  for (let i = 1; i <= 6; i++) s += b['data' + i] || '';
  return JSON.parse(Utilities.newBlob(Utilities.base64Decode(s)).getDataAsString('UTF-8'));
}

function daysLeft_(deletedAt) {
  const t = new Date(deletedAt).getTime();
  return Math.max(0, Math.ceil((t + BIN_DAYS * 86400000 - Date.now()) / 86400000));
}

function getBin_() {
  purgeExpiredBin_();
  return readTable_(SH.B).map(function (b) {
    return { id: b.id, type: b.type, refId: b.refId, name: b.name, summary: b.summary, deletedAt: b.deletedAt, deletedBy: b.deletedBy, daysLeft: daysLeft_(b.deletedAt) };
  }).reverse();
}

function appendMany_(name, objs) {
  if (!objs.length) return;
  const sh = sheet_(name), sc = SCHEMA[name];
  const row = Math.max(sh.getLastRow() + 1, 2);
  ensureRows_(sh, row + objs.length);
  sh.getRange(row, 1, objs.length, sc.length).setValues(objs.map(function (o) {
    return sc.map(function (f) { return toCell_(o[f[0]], f[2]); });
  }));
}

function restoreBin_(req, ctx) {
  const b = getById_(SH.B, req.id);
  if (!b) throw err_('Item not found in the Bin.');
  const d = binData_(b);
  if (b.type === 'Customer') {
    if (getById_(SH.C, d.customer.id)) throw err_('A customer with ID ' + d.customer.id + ' already exists.');
    appendObj_(SH.C, d.customer);
    const existing = {};
    readTable_(SH.P).forEach(function (p) { existing[p.id] = true; });
    appendMany_(SH.P, (d.payments || []).filter(function (p) { return !existing[p.id]; }));
    appendMany_(SH.R, d.reminders || []);
  } else if (b.type === 'Payment') {
    if (!getById_(SH.C, d.payment.customerId)) throw err_('The customer for this payment no longer exists. Restore the customer first.');
    if (getById_(SH.P, d.payment.id)) throw err_('This payment already exists.');
    appendObj_(SH.P, d.payment);
  } else if (b.type === 'Capital') {
    if (getById_(SH.K, d.entry.id)) throw err_('This entry already exists.');
    appendObj_(SH.K, d.entry);
  } else if (d.kind && KINDS[d.kind]) {
    const k = KINDS[d.kind];
    if (getById_(k.sheet, d.rec.id)) throw err_('This ' + k.label.toLowerCase() + ' already exists.');
    appendObj_(k.sheet, d.rec);
  }
  deleteById_(SH.B, b.id);
  log_(ctx.role, 'Restored from Bin', b.type + ' ' + b.refId + ' ' + b.name);
  return { type: b.type, refId: b.refId, priv: !!d.kind };
}

function purgeBin_(req, ctx) {
  const b = getById_(SH.B, req.id);
  if (!b) throw err_('Item not found in the Bin.');
  deleteById_(SH.B, b.id);
  log_(ctx.role, 'Deleted forever', b.type + ' ' + b.refId + ' ' + b.name);
  return { id: b.id };
}

function purgeExpiredBin_() {
  const cutoff = Date.now() - BIN_DAYS * 86400000;
  const n = deleteWhere_(SH.B, function (b) { return b.deletedAt && new Date(b.deletedAt).getTime() < cutoff; });
  if (n) log_('system', 'Bin cleaned', n + ' item(s) older than ' + BIN_DAYS + ' days removed');
}

/* =====================================================================
 * REMEMBER DEVICE (used by the app's PIN / fingerprint lock)
 * ===================================================================== */
function rememberDevice_(req, ctx) {
  if (!checkPwd_(ctx.role, String(req.password || ''))) throw err_('Password is incorrect.');
  const key = 'S_' + ctx.token;
  const s = JSON.parse(props_().getProperty(key));
  s.exp = Date.now() + REMEMBER_DAYS * 86400000;
  s.remember = true;
  props_().setProperty(key, JSON.stringify(s));
  log_(ctx.role, 'Device lock enabled', 'Session extended to ' + REMEMBER_DAYS + ' days');
  return { days: REMEMBER_DAYS };
}

function saveReminder_(req, ctx) {
  const r = req.reminder || {};
  const c = getById_(SH.C, r.customerId);
  if (!c) throw err_('Customer not found.');
  const rec = { customerId: c.id, customerName: c.name, date: validDate_(r.date, 'Reminder date'), note: clean_(r.note, 400) || 'Follow up' };
  if (r.id) {
    const cur = getById_(SH.R, r.id);
    if (!cur) throw err_('Reminder not found.');
    writeObj_(SH.R, Object.assign({}, cur, rec));
    return { id: cur.id };
  }
  const id = nextId_('R', 1000);
  appendObj_(SH.R, Object.assign({ id: id, status: 'Pending', createdAt: new Date() }, rec));
  log_(ctx.role, 'Reminder added', id + ' ' + c.name + ' on ' + rec.date);
  return { id: id };
}

function setReminderStatus_(req) {
  const cur = getById_(SH.R, req.id);
  if (!cur) throw err_('Reminder not found.');
  cur.status = req.status === 'Done' ? 'Done' : 'Pending';
  writeObj_(SH.R, cur);
  return { id: cur.id };
}

function deleteReminder_(req) {
  deleteById_(SH.R, req.id);
  return { id: req.id };
}

/* =====================================================================
 * PUBLIC CUSTOMER STATEMENT (no login, needs secret share key)
 * ===================================================================== */
function publicStatement_(id, key) {
  if (!id || !key) throw err_('Invalid link.', 'NOT_FOUND');
  const db = loadDb_();
  const c = db.customers.filter(function (x) { return x.id === String(id); })[0];
  if (!c || !c.shareKey || !safeEq_(c.shareKey, String(key))) throw err_('This link is invalid or has expired.', 'NOT_FOUND');
  const s = readSettings_();
  const pays = db.payments.filter(function (p) { return p.customerId === c.id; }).sort(cmpPay_).reverse().slice(0, 40)
    .map(function (p) { return { date: p.date, time: p.time, day: p.day, amount: p.amount, mode: p.mode, balanceAfter: p.balanceAfter, towards: p.towards }; });
  const pick = ['id', 'name', 'loanType', 'principal', 'interest', 'totalPayable', 'totalPaid', 'balance', 'installmentAmount',
    'frequency', 'installments', 'paidInstallments', 'startDate', 'firstDueDate', 'finalDueDate', 'nextDueDate',
    'overdueAmount', 'status', 'skipSundays', 'lateFee', 'interestOnly', 'interestMode', 'rate', 'months', 'monthlyInterest',
    'principalLeft', 'interestPaid', 'interestPending', 'dueAmount'];
  const cust = {};
  pick.forEach(function (k) { cust[k] = c[k]; });
  return {
    business: s.BUSINESS_NAME, phone: s.OWNER_PHONE, address: s.BUSINESS_ADDRESS,
    upiId: s.UPI_ID, upiName: s.UPI_NAME || s.BUSINESS_NAME,
    customer: cust, payments: pays, today: db.today
  };
}

/* =====================================================================
 * EMAIL
 * ===================================================================== */
function emailReport_(req, ctx) {
  const to = clean_(req.to, 500);
  const list = to.split(/[,;\s]+/).filter(String);
  if (!list.length || list.some(function (e) { return !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e); })) throw err_('Enter valid email address(es).');
  if (MailApp.getRemainingDailyQuota() < list.length) throw err_('Daily email limit reached. Try tomorrow.');
  const s = readSettings_();
  // Invoices go out under the invoice brand; everything else under the business brand.
  const from = ctx.role === 'admin' ? clean_(req.fromName, 60).replace(/[<>"@]/g, '') : '';
  const opts = { name: from || s.BUSINESS_NAME || APP_NAME };
  if (req.base64) {
    const bytes = Utilities.base64Decode(String(req.base64));
    if (bytes.length > 20 * 1024 * 1024) throw err_('Attachment is too large.');
    const mime = req.mime === 'image/png' ? 'image/png' : 'application/pdf';
    opts.attachments = [Utilities.newBlob(bytes, mime, clean_(req.filename, 120) || (mime === 'image/png' ? 'qr.png' : 'report.pdf'))];
  }
  MailApp.sendEmail(list.join(','), clean_(req.subject, 200) || (s.BUSINESS_NAME + ' report'), clean_(req.message, 5000) || 'Please find the report attached.', opts);
  log_(ctx.role, 'Report emailed', list.join(', ') + ' | ' + (req.filename || ''));
  return { sent: true, remaining: MailApp.getRemainingDailyQuota() };
}

function getLog_() {
  const sh = sheet_(SH.L), last = sh.getLastRow();
  if (last < 2) return [];
  const start = Math.max(2, last - 299);
  return sh.getRange(start, 1, last - start + 1, 4).getValues().reverse().map(function (r) {
    return { ts: r[0] instanceof Date ? Utilities.formatDate(r[0], tz_(), "yyyy-MM-dd'T'HH:mm:ss") : String(r[0]), user: String(r[1]), action: String(r[2]), details: String(r[3]) };
  });
}

/* =====================================================================
 * DAILY JOB (time trigger, 8 AM)
 * ===================================================================== */
function dailyJob() {
  const db = loadDb_();
  writeDerived_(db);
  const s = readSettings_();
  if (yes_(s.DAILY_DIGEST)) sendDigest_(db, s);
  if (yes_(s.EMAIL_CUSTOMERS)) emailCustomers_(db, s);
  try { runRecurring_(); } catch (e) { log_('system', 'Recurring invoices failed', msg_(e)); }
  cleanSessions_();
  purgeExpiredBin_();
}

function sendDigestNow() {
  const db = loadDb_();
  writeDerived_(db);
  sendDigest_(db, readSettings_());
  try { SpreadsheetApp.getUi().alert('Due summary email sent.'); } catch (e) {}
}

function yes_(v) { return /^(yes|y|true|1|on)$/i.test(String(v || '').trim()); }

function inr_(n) {
  n = Math.round(Number(n) || 0);
  const neg = n < 0;
  const s = String(Math.abs(n));
  let last3 = s.slice(-3);
  let rest = s.slice(0, -3);
  if (rest) last3 = ',' + last3;
  rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return (neg ? '-' : '') + 'Rs. ' + rest + last3;
}

function fill_(tpl, v) { return String(tpl || '').replace(/\{(\w+)\}/g, function (m, k) { return v[k] != null ? v[k] : m; }); }

function niceDate_(s) { const d = parseDate_(s); return d ? Utilities.formatDate(d, tz_(), 'dd MMM yyyy') : '-'; }

function sendDigest_(db, s) {
  const to = s.DIGEST_EMAIL || Session.getEffectiveUser().getEmail();
  if (!to) return;
  const today = db.today;
  const days = Number(s.REMINDER_DAYS) || 2;
  const until = fmtDate_(new Date(parseDate_(today).getTime() + days * 86400000));
  const open = db.customers.filter(function (c) { return c.balance > 0; });
  const overdue = open.filter(function (c) { return c.status === 'Overdue'; }).sort(function (a, b) { return b.overdueAmount - a.overdueAmount; });
  const dueToday = open.filter(function (c) { return c.status === 'Due Today'; });
  const upcoming = open.filter(function (c) { return c.nextDueDate > today && c.nextDueDate <= until; });
  const follow = db.reminders.filter(function (r) { return r.status !== 'Done' && r.date <= today; });
  const sum = function (arr, k) { return arr.reduce(function (a, c) { return a + (Number(c[k]) || 0); }, 0); };

  const table = function (title, rows, color, cols) {
    if (!rows.length) return '';
    let h = '<h3 style="margin:22px 0 8px;color:' + color + ';font-family:Arial">' + title + ' (' + rows.length + ')</h3>' +
      '<table style="border-collapse:collapse;width:100%;font-family:Arial;font-size:13px"><tr>';
    cols.forEach(function (c) { h += '<th style="background:#0F5C4D;color:#fff;padding:8px;text-align:left">' + c[0] + '</th>'; });
    h += '</tr>';
    rows.forEach(function (r, i) {
      h += '<tr style="background:' + (i % 2 ? '#F0F7F5' : '#fff') + '">';
      cols.forEach(function (c) { h += '<td style="padding:8px;border-bottom:1px solid #e5e5e5">' + c[1](r) + '</td>'; });
      h += '</tr>';
    });
    return h + '</table>';
  };
  const custCols = [
    ['Customer', function (c) { return c.name + '<br><span style="color:#777">' + c.phone + '</span>'; }],
    ['Due Date', function (c) { return niceDate_(c.nextDueDate); }],
    ['Overdue', function (c) { return inr_(c.overdueAmount); }],
    ['Installment', function (c) { return inr_(c.installmentAmount); }],
    ['Balance', function (c) { return inr_(c.balance); }]
  ];
  const html =
    '<div style="max-width:720px;margin:auto;font-family:Arial">' +
    '<div style="background:#0F5C4D;color:#fff;padding:18px 20px;border-radius:10px 10px 0 0">' +
    '<div style="font-size:20px;font-weight:bold">' + (s.BUSINESS_NAME || APP_NAME) + '</div>' +
    '<div style="opacity:.85">Daily collection summary - ' + niceDate_(today) + '</div></div>' +
    '<div style="padding:16px 20px;background:#F7FAF9;border:1px solid #e3ece9">' +
    '<p style="margin:4px 0"><b>Outstanding:</b> ' + inr_(sum(open, 'balance')) + ' across ' + open.length + ' active loan(s)</p>' +
    '<p style="margin:4px 0;color:#C5221F"><b>Overdue:</b> ' + inr_(sum(overdue, 'overdueAmount')) + ' from ' + overdue.length + ' customer(s)</p>' +
    '<p style="margin:4px 0;color:#A65F00"><b>Due today:</b> ' + dueToday.length + ' customer(s)</p>' +
    table('Overdue', overdue, '#C5221F', custCols) +
    table('Due Today', dueToday, '#A65F00', custCols) +
    table('Upcoming (next ' + days + ' days)', upcoming, '#1967D2', custCols) +
    table('Follow-up Reminders', follow, '#7B1FA2', [
      ['Customer', function (r) { return r.customerName; }],
      ['Date', function (r) { return niceDate_(r.date); }],
      ['Note', function (r) { return r.note; }]
    ]) +
    (s.PUBLIC_URL ? '<p style="margin-top:20px"><a href="' + s.PUBLIC_URL + '" style="background:#0F766E;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Open ' + APP_NAME + '</a></p>' : '') +
    '</div></div>';
  MailApp.sendEmail({ to: to, subject: (s.BUSINESS_NAME || APP_NAME) + ' - Dues for ' + niceDate_(today), htmlBody: html, name: s.BUSINESS_NAME || APP_NAME });
}

function emailCustomers_(db, s) {
  const today = db.today;
  const days = Number(s.REMINDER_DAYS) || 2;
  const until = fmtDate_(new Date(parseDate_(today).getTime() + days * 86400000));
  db.customers.forEach(function (c) {
    if (!c.reminder || !c.email || c.balance <= 0) return;
    if (!(c.status === 'Overdue' || (c.nextDueDate && c.nextDueDate <= until))) return;
    if (MailApp.getRemainingDailyQuota() < 5) return;
    const link = s.PUBLIC_URL ? String(s.PUBLIC_URL).replace(/\/$/, '') + '/pay.html?id=' + encodeURIComponent(c.id) + '&k=' + encodeURIComponent(c.shareKey) : '';
    const sched = schedule_(c);
    const target = c.nextDueDate > today ? c.nextDueDate : today;
    const k = sched.filter(function (d) { return d <= target; }).length;
    const dueNow = c.interestOnly ? round2_(c.dueAmount) : Math.max(0, Math.min(c.balance, round2_((k >= sched.length ? c.totalPayable : Math.min(c.totalPayable, k * c.installmentAmount)) - c.totalPaid)));
    const body = fill_(s['TPL_REMINDER' + (LANG_SUFFIX[c.language] || '')] || s.TPL_REMINDER, {
      name: c.name, business: s.BUSINESS_NAME, due_amount: inr_(dueNow), due_date: niceDate_(c.nextDueDate),
      paid: inr_(c.totalPaid), total: inr_(c.totalPayable), balance: inr_(c.balance), overdue: inr_(c.overdueAmount),
      installment: inr_(c.installmentAmount), upi: s.UPI_ID || '-', link: link, id: c.id, phone: s.OWNER_PHONE,
      late_fee: inr_(c.lateFee || 0)
    });
    try {
      MailApp.sendEmail(c.email, (s.BUSINESS_NAME || APP_NAME) + ' - Payment reminder', body, { name: s.BUSINESS_NAME || APP_NAME });
    } catch (e) {}
  });
}

/* =====================================================================
 * PERSONAL SPACE (admin only): notes, calendar events, personal money,
 * invoices. Never included in the business data that staff receive.
 * ===================================================================== */
const NOTE_COLORS = ['default', 'yellow', 'green', 'blue', 'purple', 'pink', 'orange', 'grey'];
const EVENT_REPEAT = ['None', 'Daily', 'Weekly', 'Monthly', 'Yearly'];
const MONEY_TYPES = ['Income', 'Expense', 'Transfer'];
const INVOICE_STATUS = ['Draft', 'Unpaid', 'Partly paid', 'Paid', 'Cancelled'];
const TAX_MODES = ['None', 'CGST+SGST', 'IGST'];
const PRIVATE_KEYS = { PF_CONFIG: 20000, INV_PROFILE: 8000, INV_LOGO: 48000, MY_CARD: 8000, MY_PHOTO: 60000 };

const KINDS = {
  note:    { sheet: SH.N, prefix: 'N', start: 1000, label: 'Note', clean: cleanNote_ },
  event:   { sheet: SH.E, prefix: 'E', start: 1000, label: 'Event', clean: cleanEvent_ },
  txn:     { sheet: SH.M, prefix: 'T', start: 100000, label: 'Money', clean: cleanTxn_ },
  invoice: { sheet: SH.I, prefix: 'I', start: 1000, label: 'Invoice', clean: cleanInvoice_ },
  quote:   { sheet: SH.Q, prefix: 'Q', start: 1000, label: 'Quote', clean: cleanQuote_ },
  client:  { sheet: SH.CL, prefix: 'CL', start: 1000, label: 'Client', clean: cleanClient_ },
  project: { sheet: SH.PJ, prefix: 'PJ', start: 1000, label: 'Project', clean: cleanProject_ },
  time:    { sheet: SH.T, prefix: 'TL', start: 100000, label: 'Time', clean: cleanTime_ },
  recurring: { sheet: SH.RC, prefix: 'RC', start: 1000, label: 'Recurring', clean: cleanRecurring_ },
  card:    { sheet: SH.BC, prefix: 'BC', start: 1000, label: 'Card', clean: cleanCard_ },
  place:   { sheet: SH.PL, prefix: 'PL', start: 1000, label: 'Place', clean: cleanPlace_ }
};
const PLACE_CATS = ['Home', 'Office', 'Client', 'Shop', 'Bank', 'Hospital', 'Food', 'Hotel', 'Temple', 'Travel', 'Other'];
const QUOTE_STATUS = ['Draft', 'Sent', 'Accepted', 'Declined', 'Converted'];
const PROJECT_STATUS = ['Planned', 'Active', 'On hold', 'Completed', 'Cancelled'];
const RECUR_FREQ = ['Weekly', 'Monthly', 'Quarterly', 'Yearly'];

const DEFAULT_INV_PROFILE = {
  name: 'Krishna Teja', brand: '', tagline: 'Freelance Services', phone: '', email: '', address: '',
  gstin: '', pan: '', bankName: '', accountName: '', accountNo: '', ifsc: '', upi: '',
  prefix: 'INV-', color: '#0F766E', terms: 'Payment due within 7 days. Thank you for your business.',
  showQr: true, signature: 'Krishna Teja'
};

function readPrivate_() {
  const out = {};
  readTable_(SH.X).forEach(function (r) { out[r.id] = r.value; });
  return out;
}

function parseJson_(s, def) { try { return s ? JSON.parse(s) : def; } catch (e) { return def; } }

function packPriv_() {
  const p = readPrivate_();
  return {
    notes: readTable_(SH.N).map(strip_),
    events: readTable_(SH.E).map(strip_),
    money: readTable_(SH.M).map(strip_),
    invoices: readTable_(SH.I).map(strip_),
    quotes: readTable_(SH.Q).map(strip_),
    clients: readTable_(SH.CL).map(strip_),
    projects: readTable_(SH.PJ).map(strip_),
    timelog: readTable_(SH.T).map(strip_),
    recurring: readTable_(SH.RC).map(strip_),
    cards: readTable_(SH.BC).map(strip_),
    places: readTable_(SH.PL).map(strip_),
    myCard: parseJson_(p.MY_CARD, null),
    myPhoto: p.MY_PHOTO || '',
    aiScan: aiInfo_(),
    pfConfig: parseJson_(p.PF_CONFIG, null),
    invProfile: Object.assign({}, DEFAULT_INV_PROFILE, parseJson_(p.INV_PROFILE, {})),
    invLogo: p.INV_LOGO || '',
    serverTime: new Date().toISOString()
  };
}

function savePrivate_(req, ctx) {
  const key = String(req.key || '');
  if (!PRIVATE_KEYS[key]) throw err_('Unknown setting.');
  const val = typeof req.value === 'string' ? req.value : JSON.stringify(req.value || {});
  if (val.length > PRIVATE_KEYS[key]) throw err_('This is too large to save. ' + (key === 'INV_LOGO' ? 'Use a smaller logo image.' : ''));
  if ((key === 'INV_LOGO' || key === 'MY_PHOTO') && val && !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(val)) throw err_('Image must be a PNG or JPG.');
  const sh = sheet_(SH.X), row = findRow_(sh, key);
  if (row) sh.getRange(row, 2).setValue(val);
  else appendObj_(SH.X, { id: key, value: val });
  log_(ctx.role, 'Private setting saved', key);
  return { key: key };
}

function saveItem_(req, ctx) {
  const k = KINDS[req.kind];
  if (!k) throw err_('Unknown item type.');
  const rec = k.clean(req.item || {});
  const id = clean_((req.item || {}).id, 30);
  if (id) {
    const cur = getById_(k.sheet, id);
    if (!cur) throw err_(k.label + ' not found.');
    writeObj_(k.sheet, Object.assign({}, cur, rec, { id: cur.id, createdAt: cur.createdAt, updatedAt: new Date() }));
    return { id: cur.id };
  }
  if (req.kind === 'invoice' && !rec.number) rec.number = nextInvoiceNo_(rec.date);
  if (req.kind === 'quote' && !rec.number) rec.number = nextDocNo_('QT-', 'SEQ_QTNO_', rec.date);
  const nid = nextId_(k.prefix, k.start);
  appendObj_(k.sheet, Object.assign({ id: nid, createdAt: new Date(), updatedAt: new Date() }, rec));
  if (req.kind === 'invoice') {
    log_(ctx.role, 'Invoice created', rec.number + ' ' + rec.clientName + ' ' + inr_(rec.total));
    afterInvoice_(req, nid, rec);
  }
  return { id: nid, number: rec.number };
}

/* After a new invoice: mark the time entries it bills and the quote it came from. */
function afterInvoice_(req, invId, rec) {
  const ids = Array.isArray(req.billTime) ? req.billTime.map(String).slice(0, 500) : [];
  if (ids.length) {
    const sh = sheet_(SH.T), last = sh.getLastRow();
    if (last >= 2) {
      const col = colIdx_(SH.T, 'invoiceId'), idv = sh.getRange(2, 1, last - 1, 1).getValues(), rng = sh.getRange(2, col, last - 1, 1), vals = rng.getValues();
      idv.forEach(function (r, i) { if (ids.indexOf(String(r[0])) >= 0) vals[i] = [invId]; });
      rng.setValues(vals);
    }
  }
  if (rec.quoteId) {
    const q = getById_(SH.Q, rec.quoteId);
    if (q) { q.status = 'Converted'; q.invoiceNo = rec.number; q.updatedAt = new Date(); writeObj_(SH.Q, q); }
  }
}

function nextDocNo_(prefix, seqKey, date) {
  const y = String(date || fmtDate_(new Date())).slice(0, 4), key = seqKey + y;
  const n = Number(props_().getProperty(key) || 0) + 1;
  props_().setProperty(key, String(n));
  return prefix + y + '-' + ('00' + n).slice(-3);
}

function docCore_(v) {
  const clientName = clean_(v.clientName, 150);
  if (!clientName) throw err_('Client name is required.');
  const raw = Array.isArray(v.items) ? v.items : parseJson_(v.items, []);
  const items = raw.slice(0, 100).map(function (i) {
    return { d: clean_(i.d, 300), h: clean_(i.h, 20), q: round2_(num_(i.q)), u: clean_(i.u, 15), r: round2_(num_(i.r)), t: Math.max(0, Math.min(100, round2_(num_(i.t)))) };
  }).filter(function (i) { return i.d && i.q > 0; });
  if (!items.length) throw err_('Add at least one item with a description and quantity.');
  const taxMode = pick_(v.taxMode, TAX_MODES, 'None');
  const discountType = v.discountType === '%' ? '%' : 'Rs';
  const email = clean_(v.clientEmail, 150);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw err_('Client email looks invalid.');
  return Object.assign({
    clientName: clientName, clientCompany: clean_(v.clientCompany, 150), clientPhone: cleanPhone_(v.clientPhone),
    clientEmail: email, clientAddress: clean_(v.clientAddress, 400), clientGstin: clean_(v.clientGstin, 20).toUpperCase(),
    items: JSON.stringify(items), taxMode: taxMode, discountType: discountType, discountValue: round2_(num_(v.discountValue)),
    notes: clean_(v.notes, 1000), terms: clean_(v.terms, 1000)
  }, invoiceTotals_(items, taxMode, discountType, v.discountValue));
}

function cleanQuote_(v) {
  const core = docCore_(v);
  const date = validDate_(v.date || fmtDate_(new Date()), 'Quote date');
  const validUntil = optDate_(v.validUntil, 'Valid until');
  if (validUntil && validUntil < date) throw err_('Valid-until date cannot be before the quote date.');
  return Object.assign(core, {
    number: clean_(v.number, 40), date: date, validUntil: validUntil, status: pick_(v.status, QUOTE_STATUS, 'Draft'),
    invoiceNo: clean_(v.invoiceNo, 40), projectId: clean_(v.projectId, 20)
  });
}

function cleanClient_(c) {
  const name = clean_(c.name, 150);
  if (!name) throw err_('Client name is required.');
  const email = clean_(c.email, 150);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw err_('Client email looks invalid.');
  return { name: name, company: clean_(c.company, 150), phone: cleanPhone_(c.phone), email: email, address: clean_(c.address, 400), gstin: clean_(c.gstin, 20).toUpperCase(), notes: clean_(c.notes, 2000) };
}

function cleanProject_(p) {
  const name = clean_(p.name, 150);
  if (!name) throw err_('Project name is required.');
  const startDate = optDate_(p.startDate, 'Start date'), deadline = optDate_(p.deadline, 'Deadline');
  if (startDate && deadline && deadline < startDate) throw err_('Deadline cannot be before the start date.');
  const raw = Array.isArray(p.milestones) ? p.milestones : parseJson_(p.milestones, []);
  const ms = raw.slice(0, 50).map(function (m) {
    return { t: clean_(m.t, 200), due: /^\d{4}-\d{2}-\d{2}$/.test(String(m.due || '')) ? String(m.due) : '', amt: Math.max(0, round2_(num_(m.amt))), done: !!m.done, inv: clean_(m.inv, 40) };
  }).filter(function (m) { return m.t; });
  return {
    name: name, clientName: clean_(p.clientName, 150), status: pick_(p.status, PROJECT_STATUS, 'Active'),
    startDate: startDate, deadline: deadline, billing: p.billing === 'Hourly' ? 'Hourly' : 'Fixed',
    budget: Math.max(0, round2_(num_(p.budget))), hourlyRate: Math.max(0, round2_(num_(p.hourlyRate))),
    milestones: ms.length ? JSON.stringify(ms) : '', notes: clean_(p.notes, 3000), color: clean_(p.color, 20)
  };
}

function cleanTime_(t) {
  const minutes = Math.round(num_(t.minutes));
  if (minutes <= 0 || minutes > 24 * 60) throw err_('Time must be between 1 minute and 24 hours.');
  return {
    projectId: clean_(t.projectId, 20), date: validDate_(t.date || fmtDate_(new Date()), 'Date'), minutes: minutes,
    description: clean_(t.description, 300), rate: Math.max(0, round2_(num_(t.rate))), billable: t.billable !== false, invoiceId: clean_(t.invoiceId, 20)
  };
}

function cleanRecurring_(r) {
  const title = clean_(r.title, 150) || 'Monthly invoice';
  const tpl = typeof r.template === 'object' && r.template ? r.template : parseJson_(r.template, null);
  if (!tpl) throw err_('Invoice details are missing.');
  const core = docCore_(tpl);
  const nextDate = validDate_(r.nextDate, 'Next invoice date');
  const endDate = optDate_(r.endDate, 'End date');
  if (endDate && endDate < nextDate) throw err_('End date cannot be before the next invoice date.');
  return {
    title: title, clientName: core.clientName, frequency: pick_(r.frequency, RECUR_FREQ, 'Monthly'), nextDate: nextDate, endDate: endDate,
    active: r.active !== false, autoEmail: !!r.autoEmail && !!core.clientEmail, dueDays: Math.max(0, Math.min(120, Math.round(num_(r.dueDays == null ? 7 : r.dueDays)))),
    template: JSON.stringify(Object.assign({}, core, { items: JSON.parse(core.items), projectId: clean_(tpl.projectId, 20) })),
    lastNumber: clean_(r.lastNumber, 40), count: Math.max(0, Math.round(num_(r.count)))
  };
}

function stepDate_(ymd, freq) {
  const d = parseDate_(ymd);
  if (freq === 'Weekly') return fmtDate_(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7));
  return fmtDate_(addMonths_(d, freq === 'Quarterly' ? 3 : freq === 'Yearly' ? 12 : 1));
}

/* Creates every recurring invoice that has fallen due (runs daily at 8 AM and when the app opens Invoices). */
function runRecurring_() {
  const today = fmtDate_(new Date()), made = [];
  readTable_(SH.RC).forEach(function (r) {
    if (!r.active || !r.nextDate) return;
    let guard = 0;
    while (r.nextDate <= today && (!r.endDate || r.nextDate <= r.endDate) && guard++ < 12) {
      const tpl = parseJson_(r.template, null);
      if (!tpl) break;
      const inv = cleanInvoice_(Object.assign({}, tpl, { date: r.nextDate, dueDate: r.dueDays ? fmtDate_(new Date(parseDate_(r.nextDate).getTime() + r.dueDays * 86400000)) : '', status: 'Unpaid', paid: 0 }));
      inv.number = nextInvoiceNo_(inv.date);
      inv.recurringId = r.id; inv.projectId = clean_(tpl.projectId, 20);
      const id = nextId_('I', 1000);
      appendObj_(SH.I, Object.assign({ id: id, createdAt: new Date(), updatedAt: new Date() }, inv));
      if (r.autoEmail && inv.clientEmail) { try { emailInvoice_(inv); } catch (e) { log_('system', 'Recurring invoice email failed', inv.number + ' ' + msg_(e)); } }
      log_('system', 'Recurring invoice created', inv.number + ' ' + inv.clientName + ' ' + inr_(inv.total));
      made.push(inv.number);
      r.lastNumber = inv.number; r.count = (Number(r.count) || 0) + 1; r.nextDate = stepDate_(r.nextDate, r.frequency);
    }
    if (r.endDate && r.nextDate > r.endDate) r.active = false;
    if (guard) { r.updatedAt = new Date(); writeObj_(SH.RC, r); }
  });
  return { created: made };
}

/* Plain HTML invoice email for automatic recurring invoices (the PDF is made in the app). */
function emailInvoice_(inv) {
  if (MailApp.getRemainingDailyQuota() < 2) return;
  const p = Object.assign({}, DEFAULT_INV_PROFILE, parseJson_(readPrivate_().INV_PROFILE, {}));
  const brand = String(p.brand || '').trim() || p.name, col = /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : '#0F766E';
  const esc = function (t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  const items = parseJson_(inv.items, []);
  let rows = '';
  items.forEach(function (i, n) { rows += '<tr><td style="padding:8px;border-bottom:1px solid #eee">' + (n + 1) + '. ' + esc(i.d) + '</td><td style="padding:8px;border-bottom:1px solid #eee;text-align:right">' + i.q + ' x ' + inr_(i.r) + '</td><td style="padding:8px;border-bottom:1px solid #eee;text-align:right">' + inr_(i.q * i.r) + '</td></tr>'; });
  const pay = [p.upi || readSettings_().UPI_ID ? 'UPI: ' + esc(p.upi || readSettings_().UPI_ID) : '', p.bankName ? 'Bank: ' + esc(p.bankName) + ' | A/c ' + esc(p.accountNo) + ' | IFSC ' + esc(p.ifsc) : ''].filter(String).join('<br>');
  const html = '<div style="max-width:640px;margin:auto;font-family:Arial;color:#0F172A">' +
    '<div style="background:' + col + ';color:#fff;padding:18px 20px;border-radius:10px 10px 0 0"><div style="font-size:22px;font-weight:bold">' + esc(brand) + '</div><div style="opacity:.9">' + esc(p.tagline || '') + '</div></div>' +
    '<div style="border:1px solid #e5e7eb;border-top:0;padding:18px 20px;border-radius:0 0 10px 10px">' +
    '<p>Dear ' + esc(inv.clientName) + ',</p><p>Please find invoice <b>' + esc(inv.number) + '</b> dated ' + niceDate_(inv.date) + (inv.dueDate ? ', due on <b>' + niceDate_(inv.dueDate) + '</b>' : '') + '.</p>' +
    '<table style="width:100%;border-collapse:collapse;font-size:14px"><tr style="background:' + col + ';color:#fff"><th style="padding:8px;text-align:left">Item</th><th style="padding:8px;text-align:right">Qty x Rate</th><th style="padding:8px;text-align:right">Amount</th></tr>' + rows + '</table>' +
    '<p style="text-align:right;margin:8px 0">Subtotal: ' + inr_(inv.subtotal) + (inv.discount ? '<br>Discount: - ' + inr_(inv.discount) : '') + (inv.tax ? '<br>' + esc(inv.taxMode) + ': ' + inr_(inv.tax) : '') + '</p>' +
    '<p style="text-align:right;font-size:18px;font-weight:bold;color:' + col + '">Total: ' + inr_(inv.total) + '</p>' +
    (pay ? '<p style="background:#F8FAFC;padding:12px;border-radius:8px"><b>Payment details</b><br>' + pay + '</p>' : '') +
    (inv.terms ? '<p style="color:#64748B;font-size:12px">' + esc(inv.terms) + '</p>' : '') +
    '<p>Thank you,<br>' + esc(p.name) + (brand !== p.name ? '<br>' + esc(brand) : '') + (p.phone ? '<br>' + esc(p.phone) : '') + '</p></div></div>';
  MailApp.sendEmail({ to: inv.clientEmail, subject: 'Invoice ' + inv.number + ' from ' + brand, htmlBody: html, name: brand, replyTo: p.email || undefined });
}

/* =====================================================================
 * FILES (signatures, expense receipts) stored as text in the Files sheet,
 * never sent to staff and only fetched one at a time.
 * ===================================================================== */
const FILE_CHUNK = 45000;
const FILE_KINDS = { sign: 30000, receipt: 6 * FILE_CHUNK, card: 6 * FILE_CHUNK, place: 6 * FILE_CHUNK };

function saveFile_(req, ctx) {
  const kind = String(req.kind || '');
  if (!FILE_KINDS[kind]) throw err_('Unknown file type.');
  const data = String(req.data || '');
  const m = data.match(/^data:(image\/(?:png|jpeg));base64,[A-Za-z0-9+/=]+$/);
  if (!m) throw err_('Only PNG or JPG images can be saved.');
  if (data.length > FILE_KINDS[kind]) throw err_('This image is too large. Try again with a smaller photo.');
  const refId = clean_(req.refId, 30), name = clean_(req.name, 60) || kind;
  // Signatures: one per customer and role, replaced when signed again.
  if (kind === 'sign') deleteWhere_(SH.F, function (f) { return f.kind === 'sign' && f.refId === refId && f.name === name; });
  const obj = { id: nextId_('F', 1000), kind: kind, refId: refId, name: name, mime: m[1], size: data.length, createdAt: new Date() };
  for (let i = 0; i < 6; i++) obj['data' + (i + 1)] = data.slice(i * FILE_CHUNK, (i + 1) * FILE_CHUNK);
  appendObj_(SH.F, obj);
  log_(ctx.role, 'File saved', kind + ' ' + refId + ' ' + name);
  return { id: obj.id, kind: kind, refId: refId, name: name };
}

function getFile_(req) {
  const f = getById_(SH.F, req.id);
  if (!f) throw err_('File not found.');
  let data = '';
  for (let i = 1; i <= 6; i++) data += f['data' + i] || '';
  return { id: f.id, kind: f.kind, refId: f.refId, name: f.name, mime: f.mime, data: data };
}

function listFiles_(req) {
  const ref = clean_(req.refId, 30), kind = String(req.kind || '');
  const sh = sheet_(SH.F), last = sh.getLastRow();
  if (last < 2) return [];
  const out = [];
  sh.getRange(2, 1, last - 1, 7).getValues().forEach(function (r) {
    if (String(r[2]) === ref && (!kind || r[1] === kind)) {
      const f = { id: String(r[0]), kind: String(r[1]), refId: String(r[2]), name: String(r[3]), mime: String(r[4]) };
      if (req.withData) f.data = getFile_({ id: f.id }).data;
      out.push(f);
    }
  });
  return out;
}

function deleteFile_(req, ctx) {
  const f = getById_(SH.F, req.id);
  if (!f) return { id: req.id };
  deleteById_(SH.F, f.id);
  log_(ctx.role, 'File deleted', f.kind + ' ' + f.refId + ' ' + f.name);
  return { id: f.id };
}

function deleteItem_(req, ctx) {
  const k = KINDS[req.kind];
  if (!k) throw err_('Unknown item type.');
  const cur = getById_(k.sheet, req.id);
  if (!cur) throw err_(k.label + ' not found.');
  const rec = strip_(cur);
  let name = '', summary = '';
  if (req.kind === 'note') { name = rec.title || 'Note'; summary = String(rec.body || '').slice(0, 120); }
  if (req.kind === 'event') { name = rec.title; summary = rec.date + (rec.startTime ? ' ' + rec.startTime : '') + (rec.category ? ' | ' + rec.category : ''); }
  if (req.kind === 'txn') { name = rec.type + ' ' + inr_(rec.amount); summary = rec.date + ' | ' + rec.category + (rec.party ? ' | ' + rec.party : ''); }
  if (req.kind === 'invoice') { name = rec.number + ' ' + rec.clientName; summary = inr_(rec.total) + ' | ' + rec.status + ' | ' + rec.date; }
  if (req.kind === 'quote') { name = rec.number + ' ' + rec.clientName; summary = inr_(rec.total) + ' | ' + rec.status + ' | ' + rec.date; }
  if (req.kind === 'client') { name = rec.name; summary = [rec.company, rec.phone, rec.email].filter(String).join(' | '); }
  if (req.kind === 'project') { name = rec.name; summary = (rec.clientName || '') + ' | ' + rec.status; }
  if (req.kind === 'time') { name = Math.round(rec.minutes / 6) / 10 + ' h ' + (rec.description || ''); summary = rec.date + ' | ' + rec.projectId; }
  if (req.kind === 'recurring') { name = rec.title; summary = rec.clientName + ' | every ' + rec.frequency; }
  if (req.kind === 'card') { name = rec.name || rec.company; summary = [rec.company, rec.phone, rec.email].filter(String).join(' | '); }
  if (req.kind === 'place') { name = rec.name; summary = rec.category + ' | ' + (rec.address || rec.location); }
  toBin_(k.label, rec.id, name, summary, { kind: req.kind, rec: rec }, ctx);
  deleteById_(k.sheet, rec.id);
  log_(ctx.role, k.label + ' moved to Bin', rec.id + ' ' + name);
  return { id: rec.id };
}

/* Business cards collected from people you meet, and saved places. */
function latLng_(v) {
  const m = String(v || '').replace(/\s+/g, '').match(/^(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/);
  if (!m || Math.abs(+m[1]) > 90 || Math.abs(+m[2]) > 180) return '';
  return (+m[1]).toFixed(6) + ',' + (+m[2]).toFixed(6);
}
function webUrl_(v, max) { const s = clean_(v, max || 300); return /^https:\/\//i.test(s) ? s : ''; }

function cleanCard_(c) {
  const name = clean_(c.name, 150), company = clean_(c.company, 150);
  if (!name && !company) throw err_('Enter the name or the company.');
  const email = clean_(c.email, 150);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw err_('Email looks invalid.');
  return {
    name: name, company: company, designation: clean_(c.designation, 120), phone: cleanPhone_(c.phone), phone2: cleanPhone_(c.phone2),
    email: email, website: clean_(c.website, 200), address: clean_(c.address, 500), location: latLng_(c.location),
    locAddress: clean_(c.locAddress, 500), mapUrl: webUrl_(c.mapUrl), metAt: optDate_(c.metAt, 'Met on'), event: clean_(c.event, 150),
    tags: clean_(c.tags, 200), notes: clean_(c.notes, 3000), color: clean_(c.color, 20), favorite: !!c.favorite,
    photoId: clean_(c.photoId, 20), photoBackId: clean_(c.photoBackId, 20)
  };
}

function cleanPlace_(p) {
  const name = clean_(p.name, 150);
  if (!name) throw err_('Give the place a name.');
  const location = latLng_(p.location), mapUrl = webUrl_(p.mapUrl), address = clean_(p.address, 500);
  if (!location && !mapUrl && !address) throw err_('Add the location: use your current location, a Maps link or an address.');
  return {
    name: name, category: pick_(p.category, PLACE_CATS, 'Other'), location: location, accuracy: Math.max(0, Math.round(num_(p.accuracy))),
    address: address, mapUrl: mapUrl, notes: clean_(p.notes, 3000), visitedAt: optDate_(p.visitedAt, 'Visited on'),
    cardId: clean_(p.cardId, 20), favorite: !!p.favorite, photoId: clean_(p.photoId, 20)
  };
}

function optDate_(v, label) { return v ? validDate_(v, label) : ''; }
function hhmm_(v) { const m = String(v || '').match(/^(\d{1,2}):(\d{2})/); if (!m || +m[1] > 23 || +m[2] > 59) return ''; return ('0' + m[1]).slice(-2) + ':' + m[2]; }
function pick_(v, list, def) { return list.indexOf(v) >= 0 ? v : def; }

function cleanNote_(n) {
  let items = [];
  if (Array.isArray(n.items)) items = n.items.slice(0, 200).map(function (i) { return { t: clean_(i && i.t, 300), d: !!(i && i.d) }; }).filter(function (i) { return i.t; });
  const rec = {
    title: clean_(n.title, 200), body: clean_(n.body, 20000), kind: n.kind === 'checklist' ? 'checklist' : 'text',
    items: items.length ? JSON.stringify(items) : '', color: pick_(n.color, NOTE_COLORS, 'default'),
    tags: clean_(n.tags, 300), pinned: !!n.pinned, archived: !!n.archived,
    remindAt: /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(String(n.remindAt || '')) ? String(n.remindAt) : '',
    customerId: clean_(n.customerId, 20)
  };
  if (!rec.title && !rec.body && !items.length) throw err_('Write something in the note first.');
  return rec;
}

function cleanEvent_(e) {
  const title = clean_(e.title, 150);
  if (!title) throw err_('Event title is required.');
  const date = validDate_(e.date, 'Event date');
  const endDate = optDate_(e.endDate, 'End date');
  if (endDate && endDate < date) throw err_('End date cannot be before the start date.');
  const allDay = !(e.allDay === false && hhmm_(e.startTime));
  return {
    title: title, date: date, endDate: endDate, allDay: allDay,
    startTime: allDay ? '' : hhmm_(e.startTime), endTime: allDay ? '' : hhmm_(e.endTime),
    category: clean_(e.category, 40) || 'Personal', repeat: pick_(e.repeat, EVENT_REPEAT, 'None'),
    alert: Math.max(-1, Math.min(20160, Math.round(num_(e.alert == null ? -1 : e.alert)))),
    location: clean_(e.location, 300), notes: clean_(e.notes, 2000), color: clean_(e.color, 20)
  };
}

function cleanTxn_(t) {
  const amount = round2_(num_(t.amount));
  if (amount <= 0) throw err_('Amount must be greater than zero.');
  const type = pick_(t.type, MONEY_TYPES, 'Expense');
  const account = clean_(t.account, 60) || 'Cash';
  const toAccount = type === 'Transfer' ? clean_(t.toAccount, 60) : '';
  if (type === 'Transfer' && (!toAccount || toAccount === account)) throw err_('Choose a different account to transfer to.');
  return {
    date: validDate_(t.date || fmtDate_(new Date()), 'Date'), type: type, amount: amount,
    category: type === 'Transfer' ? 'Transfer' : (clean_(t.category, 60) || 'Other'),
    account: account, toAccount: toAccount, party: clean_(t.party, 120), method: clean_(t.method, 40),
    note: clean_(t.note, 500), tags: clean_(t.tags, 200)
  };
}

/* Invoice totals. The website uses the same formula (js/personal.js invTotals). */
function invoiceTotals_(items, taxMode, discountType, discountValue) {
  let sub = 0;
  items.forEach(function (i) { sub += i.q * i.r; });
  sub = round2_(sub);
  const dv = Math.max(0, num_(discountValue));
  const disc = round2_(Math.min(sub, discountType === '%' ? sub * Math.min(dv, 100) / 100 : dv));
  const ratio = sub ? (sub - disc) / sub : 0;
  let tax = 0;
  if (taxMode !== 'None') items.forEach(function (i) { tax += i.q * i.r * ratio * i.t / 100; });
  tax = round2_(tax);
  return { subtotal: sub, discount: disc, tax: tax, total: round2_(sub - disc + tax) };
}

function cleanInvoice_(v) {
  const clientName = clean_(v.clientName, 150);
  if (!clientName) throw err_('Client name is required.');
  const raw = Array.isArray(v.items) ? v.items : parseJson_(v.items, []);
  const items = raw.slice(0, 100).map(function (i) {
    return { d: clean_(i.d, 300), h: clean_(i.h, 20), q: round2_(num_(i.q)), u: clean_(i.u, 15), r: round2_(num_(i.r)), t: Math.max(0, Math.min(100, round2_(num_(i.t)))) };
  }).filter(function (i) { return i.d && i.q > 0; });
  if (!items.length) throw err_('Add at least one item with a description and quantity.');
  const taxMode = pick_(v.taxMode, TAX_MODES, 'None');
  const discountType = v.discountType === '%' ? '%' : 'Rs';
  const tot = invoiceTotals_(items, taxMode, discountType, v.discountValue);
  const date = validDate_(v.date || fmtDate_(new Date()), 'Invoice date');
  const dueDate = optDate_(v.dueDate, 'Due date');
  if (dueDate && dueDate < date) throw err_('Due date cannot be before the invoice date.');
  const paid = Math.max(0, round2_(num_(v.paid)));
  if (paid > tot.total + 0.5) throw err_('Received amount is more than the invoice total.');
  let status = pick_(v.status, INVOICE_STATUS, 'Unpaid');
  if (status !== 'Draft' && status !== 'Cancelled') status = paid >= tot.total - 0.005 ? 'Paid' : paid > 0 ? 'Partly paid' : 'Unpaid';
  const email = clean_(v.clientEmail, 150);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw err_('Client email looks invalid.');
  return Object.assign({
    number: clean_(v.number, 40), date: date, dueDate: dueDate, status: status,
    clientName: clientName, clientCompany: clean_(v.clientCompany, 150), clientPhone: cleanPhone_(v.clientPhone),
    clientEmail: email, clientAddress: clean_(v.clientAddress, 400), clientGstin: clean_(v.clientGstin, 20).toUpperCase(),
    items: JSON.stringify(items), taxMode: taxMode, discountType: discountType, discountValue: round2_(num_(v.discountValue)),
    paid: paid, paidDate: paid > 0 ? (optDate_(v.paidDate, 'Paid date') || fmtDate_(new Date())) : '',
    notes: clean_(v.notes, 1000), terms: clean_(v.terms, 1000),
    projectId: clean_(v.projectId, 20), quoteId: clean_(v.quoteId, 20), recurringId: clean_(v.recurringId, 20)
  }, tot);
}

function nextInvoiceNo_(date) {
  const prof = Object.assign({}, DEFAULT_INV_PROFILE, parseJson_(readPrivate_().INV_PROFILE, {}));
  const y = String(date || fmtDate_(new Date())).slice(0, 4);
  const key = 'SEQ_INVNO_' + y;
  const n = Number(props_().getProperty(key) || 0) + 1;
  props_().setProperty(key, String(n));
  return (prof.prefix || 'INV-') + y + '-' + ('00' + n).slice(-3);
}

/* =====================================================================
 * SMART CARD SCAN (Google Gemini, free key from aistudio.google.com)
 * The key stays in Script Properties: it is never sent to the website.
 * ===================================================================== */
// Fast, reliable models first (tested Dec 2026: 2-4 seconds per card); newer ones as backup.
const AI_MODELS = ['gemini-2.5-flash', 'gemini-flash-lite-latest', 'gemini-3.8-flash', 'gemini-flash-latest'];
// "Thinking" makes these models slow; card reading does not need it.
function thinkCfg_(model) {
  if (/lite/.test(model)) return null;
  if (/2\.5/.test(model)) return { thinkingBudget: 0 };
  return { thinkingLevel: 'low' };
}

function aiInfo_() {
  const k = props_().getProperty('GEMINI_KEY');
  return k ? { on: true, key: k.slice(0, 4) + '...' + k.slice(-4), model: props_().getProperty('GEMINI_MODEL') || '' } : { on: false };
}

function setAiKey_(req, ctx) {
  const key = String(req.key || '').trim();
  if (!key) { props_().deleteProperty('GEMINI_KEY'); props_().deleteProperty('GEMINI_MODEL'); log_(ctx.role, 'Smart scan turned off', ''); return aiInfo_(); }
  // Both key styles work: the older AIza... keys and the newer AQ.... keys.
  if (!/^[A-Za-z0-9_.\-]{30,200}$/.test(key)) throw err_('This does not look like a Gemini API key. Copy it again from aistudio.google.com.');
  // Check the key with a tiny request before saving it.
  const r = gemini_(key, [{ text: 'Reply with the word OK.' }], null);
  props_().setProperty('GEMINI_KEY', key);
  if (r.model) props_().setProperty('GEMINI_MODEL', r.model);
  log_(ctx.role, 'Smart scan turned on', 'Model ' + r.model);
  return aiInfo_();
}

function gemini_(key, parts, schema) {
  const saved = props_().getProperty('GEMINI_MODEL');
  const models = (saved ? [saved] : []).concat(AI_MODELS.filter(function (m) { return m !== saved; }));
  let last = '';
  for (let i = 0; i < models.length; i++) {
    const body = { contents: [{ role: 'user', parts: parts }], generationConfig: { temperature: 0 } };
    if (schema) { body.generationConfig.responseMimeType = 'application/json'; body.generationConfig.responseSchema = schema; }
    const th = thinkCfg_(models[i]);
    if (th) body.generationConfig.thinkingConfig = th;
    const call = function () {
      return UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + models[i] + ':generateContent', {
        method: 'post', contentType: 'application/json', headers: { 'x-goog-api-key': key }, payload: JSON.stringify(body), muteHttpExceptions: true
      });
    };
    let res = call(), code = res.getResponseCode(), txt = res.getContentText();
    // A model that does not accept the thinking setting: ask again without it.
    if (code === 400 && th && /thinking/i.test(txt)) { delete body.generationConfig.thinkingConfig; res = call(); code = res.getResponseCode(); txt = res.getContentText(); }
    if (code === 200) {
      const j = JSON.parse(txt), c = j.candidates && j.candidates[0];
      const out = c && c.content && c.content.parts ? c.content.parts.map(function (x) { return x.text || ''; }).join('') : '';
      if (!out) throw err_('The AI could not read this photo. Try a clearer photo.');
      return { text: out, model: models[i] };
    }
    if (code === 400 && /API key not valid|API_KEY_INVALID/i.test(txt)) throw err_('The Gemini API key is not valid. Check it in More > Business cards > Smart scan.');
    if (code === 403) throw err_('This Gemini key is not allowed. Create a new key at aistudio.google.com.');
    if (code === 429) { last = '429 limit'; if (i < models.length - 1) continue; throw err_('AI_LIMIT: The free AI limit is used up for now. Try again in a minute.'); }
    last = code + ' ' + txt.slice(0, 160);
    // Try the next model when one is busy (500/503), retired (404) or not supported for this key.
    if (code !== 404 && code !== 500 && code !== 503 && code !== 504 && !(code === 400 && /model|not found|not supported/i.test(txt))) break;
  }
  if (/^50/.test(last)) throw err_('AI_BUSY: Google AI is busy right now. Try again in a minute.');
  throw err_('AI scan failed (' + last + ')');
}

const CARD_PROMPT = 'You read business cards (visiting cards) from photos. Cards can have any design: logos, dark or coloured backgrounds, vertical layouts, several languages (English, Telugu, Hindi, Tamil and others). ' +
  'Read every piece of text carefully and return the details as JSON. Rules: ' +
  'name = the person on the card (not the company); if several people are printed, use the most prominent one and list the others in otherText. Keep titles like Dr. in the name. ' +
  'company = the business / organisation / shop name. designation = job title or role. ' +
  'phones = every phone number; for Indian numbers write +91 followed by 10 digits for mobiles, and keep the STD code for landlines (+91 416 2223344); type is mobile, landline, whatsapp, fax or toll-free. ' +
  'emails = every email address in lower case. website = main website without spaces. address = full postal address in one line with city, state and PIN code. ' +
  'gstin = GST number if printed. social = social media handles or links. services = a short summary of products / services printed on the card. ' +
  'otherText = any other useful text (other names, licence numbers, timings, text in other languages). If text is not in English, write name, company, designation and address in English letters and keep the original in otherText. ' +
  'Never guess or invent: leave a field empty if it is not printed. If two photos are given they are the front and the back of the same card.';
const CARD_SCHEMA = {
  type: 'OBJECT', properties: {
    name: { type: 'STRING' }, company: { type: 'STRING' }, designation: { type: 'STRING' },
    phones: { type: 'ARRAY', items: { type: 'OBJECT', properties: { number: { type: 'STRING' }, type: { type: 'STRING' } }, required: ['number'] } },
    emails: { type: 'ARRAY', items: { type: 'STRING' } }, website: { type: 'STRING' }, address: { type: 'STRING' },
    gstin: { type: 'STRING' }, social: { type: 'ARRAY', items: { type: 'STRING' } }, services: { type: 'STRING' }, otherText: { type: 'STRING' }
  },
  required: ['name', 'company', 'designation', 'phones', 'emails', 'website', 'address']
};

function readCard_(req) {
  const key = props_().getProperty('GEMINI_KEY');
  if (!key) throw err_('AI_OFF: Smart scan is not turned on.');
  const parts = [{ text: CARD_PROMPT }];
  [req.image, req.back].forEach(function (img) {
    if (!img) return;
    const m = String(img).match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!m) throw err_('Only JPG or PNG photos can be scanned.');
    if (m[2].length > 4000000) throw err_('This photo is too large.');
    parts.push({ inline_data: { mime_type: m[1], data: m[2] } });
  });
  if (parts.length < 2) throw err_('No photo to scan.');
  const r = gemini_(key, parts, CARD_SCHEMA);
  let d;
  try { d = JSON.parse(r.text.replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch (e) { throw err_('The AI reply could not be read. Try again.'); }
  const str = function (v, n) { return clean_(v, n || 300); };
  const phones = (Array.isArray(d.phones) ? d.phones : []).slice(0, 8).map(function (p) {
    return { number: String((p && p.number) || p || '').replace(/[^\d+]/g, '').slice(0, 16), type: str(p && p.type, 20).toLowerCase() };
  }).filter(function (p) { return p.number.replace(/\D/g, '').length >= 6; });
  return {
    name: str(d.name, 150), company: str(d.company, 150), designation: str(d.designation, 120), phones: phones,
    emails: (Array.isArray(d.emails) ? d.emails : []).map(function (e) { return str(e, 150).toLowerCase().replace(/\s+/g, ''); }).filter(function (e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e); }).slice(0, 4),
    website: str(d.website, 200).replace(/\s+/g, ''), address: str(d.address, 500), gstin: str(d.gstin, 20).toUpperCase(),
    social: (Array.isArray(d.social) ? d.social : []).map(function (x) { return str(x, 150); }).filter(String).slice(0, 6),
    services: str(d.services, 400), otherText: str(d.otherText, 800), model: r.model
  };
}

/* =====================================================================
 * HOLIDAYS & FESTIVALS (free Google public calendars, no API key)
 * ===================================================================== */
const HOLIDAY_FEEDS = [
  ['https://calendar.google.com/calendar/ical/en.indian%23holiday%40group.v.calendar.google.com/public/basic.ics', 'india'],
  ['https://calendar.google.com/calendar/ical/en.hinduism%23holiday%40group.v.calendar.google.com/public/basic.ics', 'hindu']
];

function holidays_(req) {
  const year = Math.round(num_(req.year)) || new Date().getFullYear();
  if (year < 2000 || year > 2100) throw err_('Year is not valid.');
  const cache = CacheService.getScriptCache();
  const hit = cache.get('HOL_' + year);
  if (hit) return JSON.parse(hit);
  const seen = {}, out = [];
  let complete = true;
  const resp = UrlFetchApp.fetchAll(HOLIDAY_FEEDS.map(function (f) { return { url: f[0], muteHttpExceptions: true }; }));
  resp.forEach(function (r, i) {
    // One retry for a feed that failed, so a passing hiccup does not drop all public holidays.
    if (r.getResponseCode() !== 200) { try { r = UrlFetchApp.fetch(HOLIDAY_FEEDS[i][0], { muteHttpExceptions: true }); } catch (e) {} }
    if (r.getResponseCode() !== 200) { complete = false; return; }
    const text = r.getContentText().replace(/\r?\n[ \t]/g, '');
    text.split('BEGIN:VEVENT').slice(1).forEach(function (ev) {
      const d = (ev.match(/DTSTART;VALUE=DATE:(\d{8})/) || [])[1];
      if (!d || d.slice(0, 4) !== String(year)) return;
      const name = ((ev.match(/\nSUMMARY:(.*)/) || [])[1] || '').replace(/\\([,;\\])/g, '$1').trim();
      if (!name) return;
      const desc = (ev.match(/\nDESCRIPTION:(.*)/) || [])[1] || '';
      const kind = HOLIDAY_FEEDS[i][1] === 'hindu' ? 'festival' : /Public holiday/i.test(desc) ? 'holiday' : 'observance';
      const date = d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6, 8);
      const key = date + '|' + name.toLowerCase().replace(/[^a-z]/g, '');
      // Public holiday wins; a festival from the Hindu calendar beats a plain observance.
      if (seen[key]) { if (kind === 'holiday' || (kind === 'festival' && seen[key].kind === 'observance')) seen[key].kind = kind; return; }
      seen[key] = { date: date, name: name, kind: kind, tentative: /tentative/i.test(desc) };
      out.push(seen[key]);
    });
  });
  out.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  // A partial list is cached only briefly so the next request tries again.
  if (out.length) cache.put('HOL_' + year, JSON.stringify(out), complete ? 21600 : 600);
  return out;
}
