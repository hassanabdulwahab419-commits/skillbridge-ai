# Put SkillBridge AI online from your phone

You need only a phone browser. This uses **PythonAnywhere**, a free host that keeps files on disk
(your SQLite database survives restarts). Plan on about 20 minutes the first time.

Tips for a phone: PythonAnywhere is easier in your browser's **Desktop site** mode (browser menu).
Typing is the slow part, so the steps below keep commands very short.

## What the free plan gives you (checked against PythonAnywhere's own pages on 13 Dec 2026)

- 1 web app, 1 web worker, 512 MiB of disk and 100 CPU seconds (their page does not say how the CPU allowance resets; see the links below). Your site address is `yourname.pythonanywhere.com`.
- Unused free web apps **expire after 1 month**. Open the **Web** tab regularly and press the button that extends the app
  ([how expiry works](https://blog.pythonanywhere.com/129/)). PythonAnywhere may change these rules, so check their pages:
  [free account features](https://help.pythonanywhere.com/pages/FreeAccountsFeatures/),
  [free account changes](https://blog.pythonanywhere.com/221/).
- Free accounts can only reach websites on an **allowlist** ([how to ask for more](https://help.pythonanywhere.com/pages/RequestingAllowlistAdditions/)).
  Sending email through your own SMTP server and calling the Claude API may therefore be blocked until you upgrade or the host is allowed. The app still works without them (see "Development or production mode").

## Step 1. Get the zip onto PythonAnywhere

1. Download `SkillBridge-AI-Full.zip` from this chat to your phone.
2. Make a free account at pythonanywhere.com. **Your username becomes your web address.**
3. Open the **Files** tab, press **Upload a file**, choose the zip (it lands in your home folder).

## Step 2. Run the setup (one command)

1. Open the **Consoles** tab, then **Bash**.
2. Type these three lines (press Enter after each):

```
unzip SkillBridge-AI-Full.zip
cd skillbridge-ai
bash deploy/pythonanywhere_setup.sh
```

It makes a virtualenv, installs Flask and PyJWT, creates a random secret, creates the database and writes your WSGI file.
At the end it prints three values (Python version, Source code, Virtualenv) and the next commands. Keep that screen open.
If it says Python 3.13 is missing, run it again as `PYV=3.12 bash deploy/pythonanywhere_setup.sh` using a version it lists.

## Step 3. Create the web app

1. **Web** tab, **Add a new web app**, **Next**, choose **Manual configuration** (not Flask), then the **same Python version** the setup printed.
2. On the Web tab fill in:
   - **Source code:** the path printed by the setup (`/home/yourname/skillbridge-ai`)
   - **Virtualenv:** the path printed (`/home/yourname/.virtualenvs/skillbridge`)
3. Run the setup once more so it can write the WSGI file for the app you just made (it keeps the same secret):

```
bash deploy/pythonanywhere_setup.sh
```

   If it says it could not write the file, open the **WSGI configuration file** link on the Web tab, delete everything in it,
   and paste the contents of `skillbridge-data/wsgi_for_web_tab.py` (open it in the Files tab).
4. Press the green **Reload** button.
5. Open `https://yourname.pythonanywhere.com`. You should see the SkillBridge AI landing page.

## Step 4. Make your admin account

In the Bash console, use the command the setup printed (it starts with `cd .../backend`). It asks for your email,
name and a password (typing is hidden). Then log in at `/login.html`; you will see the admin menu.

## Step 5. Try every screen (optional, test data)

The setup also printed a `demo-data` command. It creates a demo customer, a demo worker and three **funded test jobs**
and prints their random passwords once. Log in as each in a normal tab and a private tab to walk through hiring, work,
approval, withdrawal and admin payout. Payments are **test mode**: no real money moves.

## Development or production mode

| | `APP_ENV=development` (default here) | `APP_ENV=production` |
|---|---|---|
| Email links | Shown on screen, so you can verify accounts without email | Only sent by email. **Needs SMTP**, otherwise nobody can verify |
| Payments | Test mode allowed | Test mode blocked until a real provider is built in |
| Safety checks | Relaxed | Refuses the default secret; hides dev-only fields; keeps one-time links out of logs |

Use **development** for your own private testing. **Do not invite the public** while in development mode:
anyone could verify any email address. Before real users: set up SMTP email, connect a real payment provider
(Paystack or Flutterwave are common in Nigeria), get the Terms and Privacy pages reviewed by a lawyer, and switch to production.

To change settings, edit the WSGI file (Web tab link) or re-run the setup with `APP_ENV=production`, then press **Reload**.
All settings are listed in `.env.example`.

## Changing code from your phone

- Open any file in the **Files** tab (pencil icon), edit, save, then press **Reload** on the Web tab.
- To install a newer zip: upload it, unzip it into a **new** folder, change **Source code** on the Web tab to the new folder,
  re-run `bash deploy/pythonanywhere_setup.sh` from there, and Reload. Your data lives in `~/skillbridge-data`, outside the code, so it is kept.
- Back up by downloading `skillbridge-data/skillbridge.db` from the Files tab.

## If something goes wrong

| What you see | What to do |
|---|---|
| "Something went wrong" / 500 | Web tab, **Error log** link, read the last lines |
| `ModuleNotFoundError: flask` or `jwt` | The Virtualenv path on the Web tab is empty or wrong; fix it and Reload |
| 502 / 504 error | The WSGI file has a typo or the Python version does not match; compare with `wsgi_for_web_tab.py` |
| "Refusing to start" | You used production mode with the default secret; re-run the setup |
| Page shows but buttons do nothing | Hard-refresh the browser; check the Error log |
| Everyone got logged out | The secret changed. Do not delete `skillbridge-data/jwt_secret` |
| App stopped after a month | Press the extend button on the Web tab and Reload |

## Other hosts

Render's free plan resets its disk on every restart, which would erase a SQLite database, so it needs PostgreSQL first.
`database/schema.sql` is PostgreSQL-ready, but the Python code uses SQLite today; moving it is a planned next step.
