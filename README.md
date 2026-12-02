# ExamRegistrationSystem

Online candidate registration for recruitment examinations, modelled on Gujarat's OJAS (ojas.gujarat.gov.in) flow. Written in TypeScript end to end: Express 5 + MongoDB (Mongoose) API on Node, React 19 + Vite + Tailwind web app.

## Candidate flow
1. **One Time Registration (OTR)**: name as per SSC, DOB, mobile, email, password, which gives an `OTR…` number. Sign in with the OTR number, email or mobile.
2. **Profile** (reused for every application):
   - Personal: name, father/husband, mother, gender, DOB, marital status, category (GEN/SC/ST/SEBC/EWS + certificate no.), PwD, ex-serviceman, domicile, ID proof.
   - Correspondence and permanent address.
   - Education rows from SSC up (board, seat no., passing month/year, marks or CGPA or grade; % computed), each with an uploaded **marksheet** (JPG/PNG/PDF).
   - Optional experience.
   - **Photograph, signature and left-thumb impression**: cropped, resized and compressed in the browser; the server checks file type (magic bytes), size and dimensions/aspect ratio.
   - Declaration.
3. **Apply** for an open advertisement and pick a preferred centre. Eligibility is checked: age as on a date with category/female/PwD/ex-serviceman relaxation, minimum qualification and %, and domicile.
4. **Confirm**: locks a snapshot of the profile and files, and issues an 8-digit confirmation number. Fee is by category (PwD/female exemption optional).
5. **Print**: A4 application form with photo/sign/thumb, 3-part fee challan, and call letter once roll numbers are released. **Status check** works without login (application/confirmation no. + DOB).

## Application forms (OJAS-style)

- **Posts and extra questions:** an advertisement can list several posts (the candidate picks one) and its own questions (yes/no, text, number or list), shown on the application form and printed on it.
- **Gujarat details:** SEBC non-creamy-layer certificate, widow, government employee and sportsperson, with age relaxation for widows and government employees. Aadhaar is checked (12 digits, Verhoeff check digit); only the last 4 digits are stored, plus a keyed hash so one Aadhaar has one OTR. "Certificates valid from" rejects older caste/EWS/NCL certificates.
- **Correction window:** confirmed (not yet verified) applications can be corrected until "Corrections allowed until" (default: last date to apply). The current profile is copied in again; the confirmation number stays.
- **Withdrawal:** candidates can withdraw a confirmed application until call letters are released.
- **Late fee:** after the fee last date and until the late-fee last date, the late fee is added once when the candidate pays online or prints the challan.
- **Exam medium and consent:** candidates pick an exam medium; with consent required, they confirm before the consent date that they will appear, and roll numbers go only to those who did.
- **Lost numbers:** `/recover` sends a lost OTR, confirmation or roll number to the registered mobile and email.
- **CAPTCHA:** image code on login, registration, password reset, status check and lookups (`CAPTCHA_ENABLED`).
- **Accessibility:** ગુજરાતી / English switch for the menus and public pages, and A- / A / A+ text size.

## Admin
Dashboard counts, advertisement CRUD (draft → published → closed), application list with filters, search and CSV export. Admins can view full applications and marksheets, mark the fee paid (bank/challan ref.), verify or reject with remarks, assign roll numbers in bulk (verified applications, in confirmation order, centre = preferred centre), edit the centre/reporting time, release call letters, and enable/disable candidate logins.

**Centres and hall tickets.** Under **Centres**, admins keep a centre master (code, name, address, city, district, seats). "Assign roll nos." gives each verified candidate, in confirmation order, a seat in the preferred city; when that city is full it moves to another city of the same district, then any other centre of the advertisement. Candidates left without a seat get no roll number until capacity is added. Seat counts are atomic, so two admins or candidates can never overfill a centre. An advertisement can open a centre-change window: candidates pick a new city with seats left until hall tickets are released. The **Seating** page per advertisement shows demand vs seats and gives each centre's attendance sheet (photo, signature, blanks for sign and thumb), seating CSV and bulk hall tickets. Candidates download the hall ticket PDF with centre, seat, exam/reporting/gate times, photo, signature and thumb.

**Answer key, objections and results.** Each advertisement's **Results** page (super admin) runs the post-exam steps:
1. Marking scheme (questions, marks, negative marks), objection window and fee, normalisation, category cut-offs and vacancies.
2. Provisional key (`ABCDA` or `A,B,C/D,X`; `A/C` accepts either, `X` drops a question) → publish. Candidates with a roll number object per question inside the window and pay the objection fee online (Razorpay/PayU/CCAvenue); unpaid objections are ignored.
3. Decide objections per question (accept with a revised answer, or reject with a response); accepted revisions go into the final key draft. The final key can be published only after the window closes and every paid objection is decided.
4. Upload a scores CSV (`rollNo` + `responses` scored against the final key, or `score`; optional `shift`, `absent`). Check the file first; errors are listed by line.
5. Compute: raw score, optional z-score normalisation across shifts, overall and category ranks, qualified against the category cut-off (General cut-off when a category has none). "Suggest" fills cut-offs at N × vacancies per category.
6. Publish the result. The marking scheme, scores and cut-offs are locked until it is withdrawn.

Candidates download the provisional/final answer key, their result card and the merit list from the application page. The public **Results** page lists published keys and merit lists and looks up a result by roll number + date of birth (with CAPTCHA), returning a 30-minute signed score-card PDF link.

**Staff roles.** Every admin has a staff role; the server enforces it on each admin API and the web app hides actions the role can't use.

| Role | Can do |
|---|---|
| Super admin | Everything: advertisements, roll numbers, centres, candidate logins, staff accounts and the audit log |
| Verifier | Verify or reject applications |
| Accounts | Mark fees paid/pending, payment re-check, refunds, bank challan import, fee reports |

All roles can view advertisements, applications and candidates. Admins created before roles existed are super admins. Super admins add staff and change roles under **Staff**; the last active super admin can't be demoted or disabled.

**Audit log.** Each staff change (advertisements, status, roll numbers, reviews, fees, refunds, imports, centres, candidate logins, staff accounts) records who, when, from which IP and the before → after values. Super admins see it under **Audit log** and as a History panel on each application.

**Abuse limits.** `LOGIN_MAX_FAILURES` (default 5) wrong passwords lock the account for `LOGIN_LOCK_MINUTES` (15); a password reset unlocks it. Each mobile/email gets at most `OTP_MAX_PER_HOUR` (5) OTPs per purpose per hour, on top of the resend cooldown.

## Run locally
```bash
npm run install:all
cp server/.env.example server/.env        # edit JWT_SECRET etc.
npm run seed                               # wipes DB, adds demo data
npm run dev:server                         # API :5000
npm run dev:client                         # web :5173 (proxies /api)
```
Demo logins (password `Demo@1234`): `admin@exam.test` (super admin), `verifier@exam.test`, `accounts@exam.test`, `candidate@exam.test` (complete profile). Create a real admin with `npm --prefix server run create:admin -- you@org.in 'StrongPass1' "Name" --role=super` (or `verifier` / `accounts`).

Checks: `npm run typecheck`, `npm run lint`, `npm test` (needs a local MongoDB on 27017), `npm run build`. The server runs TypeScript directly with `tsx` in development; `npm run build` compiles it to `server/dist` for `npm start`.

## Deploy
`JWT_SECRET=... docker compose up --build` serves API + built web app on :5000. In the container (or after `npm run build`), create an admin from `server/` with `npm run create:admin:dist -- you@org.in 'StrongPass1' "Name"`. Files (photo/sign/thumb/marksheets, all KB-sized) are stored in MongoDB, so no shared disk is needed.

## Payments, OTP, email and SMS
| Feature | Provider (set in `server/.env`) | Without keys (demo mode) |
|---|---|---|
| Online fee payment | Razorpay: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`. Set `RAZORPAY_WEBHOOK_SECRET` and point the webhook to `/api/webhooks/razorpay` (events `payment.captured`, `order.paid`, `payment.failed`, `refund.processed`) | Simulated gateway; challan payment still works |
| PayU | `PAYU_KEY`, `PAYU_SALT` (`PAYU_TEST_MODE=false` for live). Return URL `/api/payments/payu/return` | Not offered |
| CCAvenue | `CCAVENUE_MERCHANT_ID`, `CCAVENUE_ACCESS_CODE`, `CCAVENUE_WORKING_KEY` (`CCAVENUE_TEST_MODE=false` for live). Return URL `/api/payments/ccavenue/return` | Not offered |
| OTP at registration (mobile + email) and password reset | SMS: `SMS_PROVIDER=msg91` (DLT flow templates) or `twilio`. Email: as below | OTP is printed in the server log and shown on screen |
| Email (OTR number, OTP, confirmation, fee receipt) | `SMTP_*`, or `MAIL_PROVIDER=brevo` / `sendgrid` with an API key | Mail is printed in the server log |

Demo mode is on by default outside `NODE_ENV=production`. In production without a provider, OTP requests return 503 and only challan payment is offered. Card, UPI and net-banking checkout is handled by Razorpay. The server creates the order, then checks the checkout signature and the webhook HMAC before marking the fee paid.

## Prints, verification and fee administration

- **PDF downloads** (server-generated, A4): application form, 3-part challan, fee receipt and call letter from the candidate's application page; admins can also download them and a bulk call-letter PDF per advertisement (optionally per centre).
- **QR verification**: every PDF carries a QR code and code that opens `/verify/<code>` and shows the board's current record, so altered prints can be spotted.
- **Payments**: candidates choose among the configured gateways; open or failed orders can be re-checked with the gateway. Admins can re-check and refund payments from the application page.
- **Fees page** (admin): collection by status, mode, category, day and advertisement; gateway transaction totals; reconciliation lists (duplicate/unmatched gateway payments, online fees without a captured transaction); CSV export; and bank challan file import (`challanNo,amount,bankRef,paidDate`) with a dry-run check.

PayU and CCAvenue are implemented from their public integration docs and have not been tested against live merchant accounts.
