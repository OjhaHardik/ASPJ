# Allenhouse Jhansi Admissions 2027-28 landing page

Plain HTML, CSS and JavaScript. No build step, no framework. Same structure, sections
and enquiry form as the Lucknow page (`S:\APSL`); top bar, navbar, footer, links and
contact details are taken from https://allenhousejhansi.com/.

Live at https://www.allenhousejhansiadmissions.com (Vercel). A push to `main` deploys it.

```
index.html            the page
css/styles.css        all styles (mobile-first, responsive)
js/main.js            mobile menu, enquiry form, footer newsletter
api/submit.js         Vercel function: emails each enquiry to the admissions Gmail
google-apps-script/   Code.gs: copies the enquiry emails into the Google Sheet
assets/img/           Jhansi logos and hero photo (from allenhousejhansi.com)
package.json          the email library (nodemailer) Vercel installs for api/submit.js
.vercelignore         files kept off the Vercel deployment
submit.php, data/     old PHP handler that saved to data/enquiries.csv (PHP hosting only)
.htaccess, web.config Apache / IIS settings for PHP hosting; Vercel ignores them
dev-server.js         local testing only (Node); never deployed
```

## How an enquiry flows

1. The form posts to `/api/submit` (`api/submit.js` on Vercel).
2. The function checks the details and emails them from the admissions Gmail
   account to itself, subject `[APSJ Enquiry] Name - Class (Ref)`. Reply-To is the
   parent's email, so replying writes to the parent.
3. `google-apps-script/Code.gs` in the Google Sheet turns every new enquiry email
   into a row in the **Enquiries** tab and labels the email `APSJ-saved`. It runs
   when the owner clicks **APSJ Enquiries > Get new enquiries** (menu bar, next to
   Help) and by itself once an hour. Deleted emails cannot be copied; archived
   ones can.

## Setup

**Gmail App Password** (admissions Gmail account): turn on 2-Step Verification at
myaccount.google.com/security, then create an App Password at
myaccount.google.com/apppasswords. Never put it in the code.

**Vercel** > Project > Settings > Environment Variables (Production and Preview):

```
GMAIL_USER          the admissions Gmail address
GMAIL_APP_PASSWORD  the 16-character App Password
```

Redeploy after changing them; a running deployment keeps the old values.

**Google Sheet**, signed in as the admissions Gmail account: create a Sheet, open
Extensions > Apps Script, replace `Code.gs` with `google-apps-script/Code.gs`, save,
and reload the Sheet. Click **APSJ Enquiries > Get new enquiries**, allow access the
first time, then click it again; that click also switches on the hourly check. The
menu works in a browser, not the Sheets phone app, and only for the Sheet's owner.

## Local testing

```
npm install
node dev-server.js          # http://localhost:5502
```

Without `GMAIL_USER` and `GMAIL_APP_PASSWORD` set in the terminal the form shows
its error message. With them set, it sends a real enquiry email.

## Google Ads tracking

`index.html` loads Google Tag Manager `GTM-ND95JSBT`, which contains the Google Ads
tag `AW-18608439662`. The "Submit lead form" conversion is sent from `js/main.js`
only after `/api/submit` confirms the enquiry email was sent, so failed or invalid
submissions are not counted (`send_to` `AW-18608439662/moIECK_qisUdEO6CmalF`, set in
`gtag_report_conversion()` in `index.html`). Check it on the live site with Google Tag Assistant (tagassistant.google.com).

## Other notes

The canonical and social-share tags point to `https://allenhousejhansi.com/admissions`.
Change those `<head>` URLs if that is not where the page should be indexed.

The footer newsletter posts to `https://allenhousejhansi.com/proxy/newsletter-proxy.php`,
the same endpoint the main site uses. That endpoint does not allow other domains, so
it only works when this page is served from allenhousejhansi.com.

## Still to do before going live

- allenhousejhansi.com has no Privacy Policy page, so the consent text links only to
  Terms and Conditions. Add a privacy link once that page exists. It should mention
  Google Ads tracking and cookies.
