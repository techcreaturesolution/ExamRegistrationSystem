# ExamRegistrationSystem

Online candidate registration for recruitment examinations, modelled on Gujarat's OJAS (ojas.gujarat.gov.in) flow. MERN stack: Express 5 + MongoDB (Mongoose) API, React 19 + Vite + Tailwind web app.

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

## Admin
Dashboard counts, advertisement CRUD (draft → published → closed), application list with filters, search and CSV export. Admins can view full applications and marksheets, mark the fee paid (bank/challan ref.), verify or reject with remarks, assign roll numbers in bulk (verified applications, in confirmation order, centre = preferred centre), edit the centre/reporting time, release call letters, and enable/disable candidate logins.

## Run locally
```bash
npm run install:all
cp server/.env.example server/.env        # edit JWT_SECRET etc.
npm run seed                               # wipes DB, adds demo data
npm run dev:server                         # API :5000
npm run dev:client                         # web :5173 (proxies /api)
```
Demo logins (password `Demo@1234`): `admin@exam.test`, `candidate@exam.test` (complete profile). Create a real admin with `npm --prefix server run create:admin -- you@org.in 'StrongPass1' "Name"`.

Checks: `npm run lint`, `npm test` (needs a local MongoDB on 27017), `npm run build`.

## Deploy
`JWT_SECRET=... docker compose up --build` serves API + built web app on :5000. Files (photo/sign/thumb/marksheets, all KB-sized) are stored in MongoDB, so no shared disk is needed.

## Not included
- Online payment gateway: the fee is paid by challan and an admin marks it paid.
- SMS/OTP verification.
- Email sending without `SMTP_*` set: mail is logged to the console.
